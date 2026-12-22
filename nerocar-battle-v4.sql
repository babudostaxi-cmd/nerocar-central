-- Base invasion mode: preserve per-round abates and store the real winner separately.
alter table nerocar_battle_private.rooms
 add column if not exists winner_team integer check(winner_team in (0,1,2)),
 add column if not exists finish_reason text check(finish_reason in ('capture','time')),
 add column if not exists captured_by text;
create or replace function nerocar_battle_private.command(p_action text,p_room int,p_hero int,p_dx int,p_dy int,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; tnow timestamptz:=clock_timestamp(); r nerocar_battle_private.rooms%rowtype;
 f nerocar_battle_private.fighters%rowtype; rival nerocar_battle_private.fighters%rowtype; capturer nerocar_battle_private.fighters%rowtype;
 tm int; sl int; nx int; ny int; reach int; dmg int; is_super boolean; hits jsonb:='[]'; hpnow int; nblue int; nred int; list jsonb; playerinfo jsonb; eventkind text;
begin
 me:=nerocar_games_private.member_for_auth();
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Entre com sua conta Nerocar.'); end if;
 if p_action is null or p_action not in ('list','join','state','move','attack','super','leave','rematch') then return jsonb_build_object('ok',false,'message','Ação inválida.');end if;
 -- Only Battle tables are locked; never modify ride, queue, repasse or ranking.
 perform pg_advisory_xact_lock(783492,231); tnow:=clock_timestamp();
 select * into f from nerocar_battle_private.fighters where member_id=me;
 if p_action='leave' or not nerocar_games_private.eligible(me) then
  delete from nerocar_battle_private.fighters where member_id=me;
  return jsonb_build_object('ok',p_action='leave','blocked',p_action<>'leave','message','Priorize as corridas e volte quando estiver disponível.');
 end if;
 delete from nerocar_battle_private.fighters where seen<tnow-interval '60 seconds';
 update nerocar_battle_private.rooms a set phase='lobby',starts_at=null,ends_at=null,blue=0,red=0,blue_wins=0,red_wins=0,draws=0,winner_team=null,finish_reason=null,captured_by=null,event=null,revision=revision+1
 where (phase<>'lobby' or blue_wins<>0 or red_wins<>0 or draws<>0) and not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id);
 update nerocar_battle_private.rooms a set phase='lobby',starts_at=null where phase='countdown' and
 (not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id and b.team=1) or not exists(select 1 from nerocar_battle_private.fighters b where b.room=a.id and b.team=2));
 update nerocar_battle_private.rooms set phase='finished',winner_team=case when blue>red then 1 when red>blue then 2 else 0 end,finish_reason='time',captured_by=null,blue_wins=blue_wins+case when blue>red then 1 else 0 end,red_wins=red_wins+case when red>blue then 1 else 0 end,draws=draws+case when red=blue then 1 else 0 end where phase='playing' and ends_at<=tnow;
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
 if p_action='rematch' and r.phase='finished' then
   if not exists(select 1 from nerocar_battle_private.fighters where room=p_room and team=1) or not exists(select 1 from nerocar_battle_private.fighters where room=p_room and team=2) then
      return jsonb_build_object('ok',false,'message','A revanche precisa de jogadores nos dois times.');
   end if;
   update nerocar_battle_private.rooms set phase='countdown',starts_at=tnow+interval '30 seconds',ends_at=null,blue=0,red=0,winner_team=null,finish_reason=null,captured_by=null,event=null,revision=revision+1 where id=p_room;
   update nerocar_battle_private.fighters set hp=100,x=case when team=1 then 1 else 22 end,y=slot*3-1,kills=0,revive=null,boost=null,last_move='-infinity',last_attack='-infinity',last_super='-infinity' where room=p_room;
 end if;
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
    eventkind:=case when is_super then 'super' else 'attack' end; reach:=0;
    if is_super and f.hero=2 then
     update nerocar_battle_private.fighters set boost=tnow+interval '7 seconds' where member_id=me;
    else
     reach:=case when is_super then (array[5,0,12,7,9,5,18,15])[f.hero] else (array[4,7,7,7,7,4,8,10])[f.hero] end;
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
    update nerocar_battle_private.rooms set revision=revision+1,event=jsonb_build_object('id',revision+1,'hero',f.hero,'kind',eventkind,'range',reach,'x',f.x,'y',f.y,'hits',hits,'at',tnow) where id=p_room;
   end if;
  end if;
 end if;
 -- A living fighter reaching the enemy's colored 3-column zone wins immediately.
 select * into r from nerocar_battle_private.rooms where id=p_room;
 if r.phase='playing' then
  select * into capturer from nerocar_battle_private.fighters
   where room=p_room and hp>0 and ((team=1 and x>=21) or (team=2 and x<=2))
   order by seen desc,member_id limit 1;
  if capturer.member_id is not null then
   update nerocar_battle_private.rooms set phase='finished',ends_at=tnow,winner_team=capturer.team,finish_reason='capture',captured_by=capturer.nickname,
    blue_wins=blue_wins+case when capturer.team=1 then 1 else 0 end,
    red_wins=red_wins+case when capturer.team=2 then 1 else 0 end
   where id=p_room and phase='playing';
  end if;
 end if;
 select * into r from nerocar_battle_private.rooms where id=p_room;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.member_id,'team',a.team,'hero',a.hero,'name',a.nickname,'x',a.x,'y',a.y,'hp',a.hp,'kills',a.kills,'online',a.seen>=tnow-interval '12 seconds','super_ready',a.last_super<=tnow-interval '8 seconds') order by a.team,a.slot),'[]'::jsonb) into list from nerocar_battle_private.fighters a where a.room=p_room;
 return jsonb_build_object('ok',true,'me',me,'room',r.id,'phase',r.phase,'blue',r.blue,'red',r.red,'blue_wins',r.blue_wins,'red_wins',r.red_wins,'draws',r.draws,'winner_team',r.winner_team,'finish_reason',r.finish_reason,'captured_by',r.captured_by,'starts_at',r.starts_at,'ends_at',r.ends_at,'now',tnow,'fighters',list,'event',r.event);
end
$$;
revoke all on function nerocar_battle_private.command(text,int,int,int,int,uuid) from public,anon;
grant execute on function nerocar_battle_private.command(text,int,int,int,int,uuid) to authenticated;
