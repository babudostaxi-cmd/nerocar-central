create schema if not exists nerocar_battle_private;
revoke all on schema nerocar_battle_private from public,anon,authenticated;
create table if not exists nerocar_battle_private.rooms(
 id integer primary key check(id between 1 and 4),
 phase text not null default 'lobby' check(phase in ('lobby','countdown','playing','finished')),
 starts_at timestamptz, ends_at timestamptz, blue integer not null default 0, red integer not null default 0,
 event jsonb, revision bigint not null default 0
);
insert into nerocar_battle_private.rooms(id) select generate_series(1,4) on conflict do nothing;
create table if not exists nerocar_battle_private.fighters(
 member_id uuid primary key, room integer not null references nerocar_battle_private.rooms(id),
 team integer not null check(team in(1,2)), slot integer not null check(slot between 1 and 4),
 hero integer not null check(hero between 1 and 8), nickname text not null,
 x integer not null, y integer not null,hp integer not null default 100,
 seen timestamptz not null default now(), last_move timestamptz not null default '-infinity',
 last_attack timestamptz not null default '-infinity', last_super timestamptz not null default '-infinity',
 revive timestamptz, boost timestamptz, kills integer not null default 0,
 unique(room,team,slot)
);
alter table nerocar_battle_private.rooms enable row level security;
alter table nerocar_battle_private.fighters enable row level security;
revoke all on all tables in schema nerocar_battle_private from public,anon,authenticated;
create or replace function nerocar_battle_private.wall(px int,py int) returns boolean
language sql immutable set search_path='' as $$
select px<0 or px>23 or py<0 or py>13 or
 (px in(6,7,16,17) and py in(3,4,9,10)) or
 (px in(11,12) and py in(0,1,6,7,12,13)) or
 (px in(4,19) and py in(6,7))
$$;
create or replace function nerocar_battle_private.clear_line(ax int,ay int,bx int,by int) returns boolean
language sql immutable set search_path='' as $$
select not exists(select 1 from generate_series(1, greatest(abs(bx-ax),abs(by-ay),1)) s
 where nerocar_battle_private.wall(round(ax+(bx-ax)*s::numeric/greatest(abs(bx-ax),abs(by-ay),1))::int,
 round(ay+(by-ay)*s::numeric/greatest(abs(bx-ax),abs(by-ay),1))::int))
$$;
create or replace function nerocar_battle_private.command(p_action text,p_room int,p_hero int,p_dx int,p_dy int,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; tnow timestamptz:=clock_timestamp(); r nerocar_battle_private.rooms%rowtype;
 f nerocar_battle_private.fighters%rowtype; rival nerocar_battle_private.fighters%rowtype;
 tm int; sl int; nx int; ny int; reach int; dmg int; is_super boolean; hits jsonb:='[]'; hpnow int; nblue int; nred int; list jsonb; playerinfo jsonb; eventkind text;
begin
 me:=nerocar_games_private.member_for_auth();
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Entre com sua conta Nerocar.'); end if;
 if p_action is null or p_action not in ('list','join','state','move','attack','super','leave') then return jsonb_build_object('ok',false,'message','Ação inválida.');end if;
 -- Only Battle tables are locked; never modify ride, queue, repasse or ranking.
 perform pg_advisory_xact_lock(783492,231); tnow:=clock_timestamp();
 select * into f from nerocar_battle_private.fighters where member_id=me;
 if p_action='leave' or not nerocar_games_private.eligible(me) then
  delete from nerocar_battle_private.fighters where member_id=me;
  return jsonb_build_object('ok',p_action='leave','blocked',p_action<>'leave','message','Priorize as corridas e volte quando estiver disponível.');
 end if;
 delete from nerocar_battle_private.fighters where seen<tnow-interval '60 seconds';
 update nerocar_battle_private.rooms a set phase='lobby',starts_at=null,ends_at=null,blue=0,red=0,event=null,revision=revision+1
 where phase<>'lobby' and not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id);
 update nerocar_battle_private.rooms a set phase='lobby',starts_at=null where phase='countdown' and
 (not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id and b.team=1) or not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id and b.team=2));
 update nerocar_battle_private.rooms set phase='finished' where phase='playing' and ends_at<=tnow;
 update nerocar_battle_private.rooms set phase='playing',ends_at=tnow+interval '3 minutes' where phase='countdown' and starts_at<=tnow;
 if p_action='list' then
  return jsonb_build_object('ok',true,'me',me,'active_room',(select room from nerocar_battle_private.fighters where member_id=me),
   'rooms',(select jsonb_agg(jsonb_build_object('id',a.id,'phase',a.phase,'blue',(select count(*) from nerocar_battle_private.fighters where room=a.id and team=1),'red',(select count(*) from nerocar_battle_private.fighters where room=a.id and team=2)) order by a.id) from nerocar_battle_private.rooms a));
 end if;
 if p_room is null or p_room not between 1 and 4 then return jsonb_build_object('ok',false,'message','Sala inválida.');end if;
 select * into r from nerocar_battle_private.rooms where id=p_room for update;
 select * into f from nerocar_battle_private.fighters where member_id=me;
 if p_action='join' then
  if f.member_id is not null and f.room<>p_room then return jsonb_build_object('ok',false,'message','Saia da outra arena primeiro.');end if;
  if f.member_id is null then
   if r.phase not in ('lobby','countdown') then return jsonb_build_object('ok',false,'message','Aguarde o fim da batalha.');end if;
   if p_hero is null or p_hero not between 1 and 8 then return jsonb_build_object('ok',false,'message','Escolha seu personagem.');end if;
   if exists(select 1 from nerocar_games_private.matches m where m.status in ('playing','invited') and me in(m.x_id,m.o_id)) or nerocar_games_private.group_has_active(me) then return jsonb_build_object('ok',false,'message','Finalize sua outra partida primeiro.');end if;
   select count(*) filter(where team=1),count(*) filter(where team=2) into nblue,nred from nerocar_battle_private.fighters where room=p_room;
   tm:=case when nblue<=nred then 1 else 2 end;
   if greatest(nblue,nred)>=4 and least(nblue,nred)>=4 then return jsonb_build_object('ok',false,'message','Arena cheia.');end if;
   select s into sl from generate_series(1,4) s where not exists(select 1 from nerocar_battle_private.fighters where room=p_room and team=tm and slot=s) order by s limit 1;
   playerinfo:=nerocar_games_private.player(me);
   insert into nerocar_battle_private.fighters(member_id,room,team,slot,hero,nickname,x,y,seen)
   values(me,p_room,tm,sl,p_hero,left(coalesce(playerinfo->>'name','Jogador'),32),case when tm=1 then 1 else 22 end,sl*3-1,tnow) returning * into f;
   if r.phase='lobby' and exists(select 1 from nerocar_battle_private.fighters where room=p_room and team<>tm) then
    update nerocar_battle_private.rooms set phase='countdown',starts_at=tnow+interval '30 seconds' where id=p_room;
   end if;
  end if;
 end if;
 if f.member_id is null or f.room<>p_room then return jsonb_build_object('ok',false,'message','Entre na arena primeiro.');end if;
 update nerocar_battle_private.fighters set seen=tnow where member_id=me;
 update nerocar_battle_private.fighters set hp=100,x=case when team=1 then 1 else 22 end,y=slot*3-1,revive=null where room=p_room and hp=0 and revive<=tnow;
 select * into f from nerocar_battle_private.fighters where member_id=me;
 select * into r from nerocar_battle_private.rooms where id=p_room;
 if r.phase='playing' and f.hp>0 then
  if p_action='move' and p_dx between -1 and 1 and p_dy between -1 and 1 and abs(p_dx)+abs(p_dy)=1 and f.last_move<=tnow-(case when f.boost>tnow then interval '110 milliseconds' else interval '210 milliseconds' end) then
   nx:=f.x+p_dx;ny:=f.y+p_dy;
   if not nerocar_battle_private.wall(nx,ny) then update nerocar_battle_private.fighters set x=nx,y=ny,last_move=tnow where member_id=me;end if;
  elsif p_action in ('attack','super') then
   is_super:=p_action='super';
   if (is_super and f.last_super<=tnow-interval '8 seconds') or (not is_super and f.last_attack<=tnow-interval '650 milliseconds') then
    if is_super then update nerocar_battle_private.fighters set last_super=tnow where member_id=me;else update nerocar_battle_private.fighters set last_attack=tnow where member_id=me;end if;
    eventkind:=case when is_super then 'super' else 'attack' end;
    if is_super and f.hero=2 then
     update nerocar_battle_private.fighters set boost=tnow+interval '5 seconds' where member_id=me;
    else
     reach:=case when is_super then (array[3,5,8,4,6,3,13,10])[f.hero] else (array[3,5,5,5,5,3,6,8])[f.hero] end;
     dmg:=case when is_super then (array[55,25,38,36,30,55,55,48])[f.hero] else (array[24,14,16,16,17,25,19,22])[f.hero] end;
     for rival in select a.* from nerocar_battle_private.fighters a where a.room=p_room and a.team<>f.team and a.hp>0
      and abs(a.x-f.x)+abs(a.y-f.y)<=reach and (a.member_id=p_target or p_target is null or (is_super and f.hero in (4,5,8)))
      and nerocar_battle_private.clear_line(f.x,f.y,a.x,a.y)
      order by case when a.member_id=p_target then 0 else 1 end,abs(a.x-f.x)+abs(a.y-f.y),a.slot
      limit (case when is_super and f.hero in (4,5,8) then 4 else 1 end)
     loop
      hpnow:=greatest(0,rival.hp-dmg);
      update nerocar_battle_private.fighters set hp=hpnow,revive=case when hpnow=0 then tnow+interval '4 seconds' else null end where member_id=rival.member_id;
      if is_super and f.hero=3 and hpnow>0 then
       nx:=rival.x+sign(f.x-rival.x)::int;ny:=rival.y;
       if not nerocar_battle_private.wall(nx,ny) then update nerocar_battle_private.fighters set x=nx where member_id=rival.member_id;end if;
      end if;
      if hpnow=0 then
       update nerocar_battle_private.fighters set kills=kills+1 where member_id=me;
       update nerocar_battle_private.rooms set blue=blue+case when f.team=1 then 1 else 0 end,red=red+case when f.team=2 then 1 else 0 end where id=p_room;
      end if;
      hits:=hits||jsonb_build_array(jsonb_build_object('id',rival.member_id,'x',rival.x,'y',rival.y,'damage',dmg));
     end loop;
    end if;
    update nerocar_battle_private.rooms set revision=revision+1,event=jsonb_build_object('id',revision+1,'hero',f.hero,'kind',eventkind,'x',f.x,'y',f.y,'hits',hits,'at',tnow) where id=p_room;
   end if;
  end if;
 end if;
 select * into r from nerocar_battle_private.rooms where id=p_room;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.member_id,'team',a.team,'hero',a.hero,'name',a.nickname,'x',a.x,'y',a.y,'hp',a.hp,'kills',a.kills,'online',a.seen>=tnow-interval '12 seconds','super_ready',a.last_super<=tnow-interval '8 seconds') order by a.team,a.slot),'[]'::jsonb) into list from nerocar_battle_private.fighters a where a.room=p_room;
 return jsonb_build_object('ok',true,'me',me,'room',r.id,'phase',r.phase,'blue',r.blue,'red',r.red,'starts_at',r.starts_at,'ends_at',r.ends_at,'now',tnow,'fighters',list,'event',r.event);
end
$$;
revoke all on function nerocar_battle_private.command(text,int,int,int,int,uuid) from public,anon,authenticated;
grant usage on schema nerocar_battle_private to authenticated;
grant execute on function nerocar_battle_private.command(text,int,int,int,int,uuid) to authenticated;
create or replace function public.nerocar_battle(p_action text,p_room int default null,p_hero int default null,p_dx int default null,p_dy int default null,p_target uuid default null)
returns jsonb language sql set search_path='' as $$select nerocar_battle_private.command(p_action,p_room,p_hero,p_dx,p_dy,p_target)$$;
revoke all on function public.nerocar_battle(text,int,int,int,int,uuid) from public,anon;
grant execute on function public.nerocar_battle(text,int,int,int,int,uuid) to authenticated;
