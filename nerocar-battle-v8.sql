-- Battle: infinite-range projectiles stop at opposing safe-base shield; faster movement.
alter table nerocar_battle_private.shots drop constraint if exists shots_steps_check,
 add constraint shots_steps_check check(steps between 1 and 40);
create or replace function nerocar_battle_private.own_base(p_team int,p_x int)
returns boolean language sql immutable set search_path='' as $$select (p_team=1 and p_x between 0 and 2) or (p_team=2 and p_x between 21 and 23)$$;
revoke all on function nerocar_battle_private.own_base(int,int) from public,anon,authenticated;
create or replace function nerocar_battle_private.advance_shots(p_room int,tnow timestamptz)
returns void language plpgsql set search_path='' as $$
declare s nerocar_battle_private.shots%rowtype; enemy nerocar_battle_private.fighters%rowtype; n int; k int; px int;py int; hpnow int; stopped boolean;
begin
 delete from nerocar_battle_private.shots where room=p_room and (impact_at<tnow-interval '1.8 seconds' or not exists(select 1 from nerocar_battle_private.fighters f where f.member_id=shooter and f.room=p_room));
 for s in select * from nerocar_battle_private.shots where room=p_room and impact_at is null and fired_at+((progressed+1)*step_ms)*interval '1 millisecond'<=tnow order by fired_at,id loop
  n:=least(s.steps,greatest(0,floor(extract(epoch from (tnow-s.fired_at))*1000/s.step_ms)::int));
  if n<=s.progressed then continue; end if;
  stopped:=false;
  for k in (s.progressed+1)..n loop
   px:=round(s.x0+s.vx*k)::int;py:=round(s.y0+s.vy*k)::int;
   if px between 0 and 23 and py between 0 and 13 and nerocar_battle_private.own_base(3-s.team,px) then
    update nerocar_battle_private.shots set progressed=k,impact_at=tnow,impact_x=px,impact_y=py,impact_kind='shield' where id=s.id;
    stopped:=true;exit;
   end if;
   if nerocar_battle_private.wall(px,py) then
    update nerocar_battle_private.shots set progressed=k,impact_at=tnow,impact_x=greatest(0,least(23,px)),impact_y=greatest(0,least(13,py)),impact_kind='wall' where id=s.id;
    stopped:=true;exit;
   end if;
   select * into enemy from nerocar_battle_private.fighters f where f.room=p_room and f.team<>s.team and f.hp>0 and not nerocar_battle_private.own_base(f.team,f.x) and f.x=px and f.y=py order by f.slot limit 1;
   if enemy.member_id is not null then
    hpnow:=greatest(0,enemy.hp-s.damage);
    update nerocar_battle_private.fighters set hp=hpnow,revive=case when hpnow=0 then tnow+interval '4 seconds' else null end where member_id=enemy.member_id;
    if hpnow=0 then
     update nerocar_battle_private.fighters set kills=kills+1 where member_id=s.shooter;
     update nerocar_battle_private.rooms set blue=blue+case when s.team=1 then 1 else 0 end,red=red+case when s.team=2 then 1 else 0 end where id=p_room;
    end if;
    update nerocar_battle_private.shots set progressed=k,impact_at=tnow,impact_x=px,impact_y=py,impact_kind='hit',hit_damage=least(enemy.hp,s.damage) where id=s.id;
    stopped:=true;exit;
   end if;
  end loop;
  if not stopped then
   update nerocar_battle_private.shots set progressed=n,impact_at=case when n=s.steps then tnow else null end,
    impact_x=case when n=s.steps then px else null end,impact_y=case when n=s.steps then py else null end,
    impact_kind=case when n=s.steps then 'expire' else null end where id=s.id;
  end if;
 end loop;
end
$$;
revoke all on function nerocar_battle_private.advance_shots(int,timestamptz) from public,anon,authenticated;
create or replace function nerocar_battle_private.command(p_action text,p_room int,p_hero int,p_dx int,p_dy int,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; tnow timestamptz:=clock_timestamp(); r nerocar_battle_private.rooms%rowtype;
 f nerocar_battle_private.fighters%rowtype; rival nerocar_battle_private.fighters%rowtype; capturer nerocar_battle_private.fighters%rowtype;
 tm int; sl int; nx int; ny int; reach int; dmg int; is_super boolean; hits jsonb:='[]'; hpnow int; nblue int; nred int; list jsonb; playerinfo jsonb; eventkind text; aimx double precision; aimy double precision; norm double precision; shotsteps int; shots_data jsonb;
begin
 me:=nerocar_games_private.member_for_auth();
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Entre com sua conta Nerocar.'); end if;
 if p_action is null or p_action not in ('list','join','state','move','attack','super','leave','rematch') then return jsonb_build_object('ok',false,'message','Ação inválida.');end if;
 -- Only Battle tables are locked; never modify ride, queue, repasse or ranking.
 perform pg_advisory_xact_lock(783492,231); tnow:=clock_timestamp();
 select * into f from nerocar_battle_private.fighters where member_id=me;
 if p_action='leave' or not nerocar_games_private.eligible(me) then
  delete from nerocar_battle_private.shots where shooter=me;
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
 delete from nerocar_battle_private.shots s where not exists(select 1 from nerocar_battle_private.rooms q where q.id=s.room and q.phase='playing');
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
   if p_hero is null or p_hero not between 1 and 10 then return jsonb_build_object('ok',false,'message','Escolha seu personagem.');end if;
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
 if r.phase='playing' then perform nerocar_battle_private.advance_shots(p_room,tnow); end if;
 update nerocar_battle_private.fighters set hp=100,x=case when team=1 then 1 else 22 end,y=slot*3-1,revive=null where room=p_room and hp=0 and revive<=tnow;
 select * into f from nerocar_battle_private.fighters where member_id=me;
 select * into r from nerocar_battle_private.rooms where id=p_room;
 if r.phase='playing' and f.hp>0 then
  if p_action='move' and p_dx between -1 and 1 and p_dy between -1 and 1 and abs(p_dx)+abs(p_dy)=1 and f.last_move<=tnow-(case when f.boost>tnow then interval '55 milliseconds' else interval '90 milliseconds' end) then
   nx:=f.x+p_dx;ny:=f.y+p_dy;
   if not nerocar_battle_private.wall(nx,ny) then update nerocar_battle_private.fighters set x=nx,y=ny,last_move=tnow where member_id=me;end if;
  elsif p_action in ('attack','super') then
   is_super:=p_action='super';
   if (is_super and f.last_super<=tnow-interval '8 seconds') or (not is_super and f.last_attack<=tnow-interval '300 milliseconds') then
    if is_super then update nerocar_battle_private.fighters set last_super=tnow where member_id=me;else update nerocar_battle_private.fighters set last_attack=tnow where member_id=me;end if;
    eventkind:=case when is_super then 'super' else 'attack' end; reach:=0;
    if not is_super then
      reach:=40; dmg:=(array[12,8,9,9,9,13,10,12,11,10])[f.hero];
      select * into rival from nerocar_battle_private.fighters a where a.room=p_room and a.team<>f.team and a.hp>0
       order by case when a.member_id=p_target then 0 else 1 end,nerocar_battle_private.own_base(a.team,a.x),abs(a.x-f.x)+abs(a.y-f.y),a.slot limit 1;
      aimx:=coalesce(rival.x-f.x,case when f.team=1 then 1 else -1 end);aimy:=coalesce(rival.y-f.y,0);
      norm:=greatest(abs(aimx),abs(aimy));if norm=0 then aimx:=case when f.team=1 then 1 else -1 end;aimy:=0;norm:=1;end if;
      aimx:=aimx/norm;aimy:=aimy/norm;
      shotsteps:=32;
      insert into nerocar_battle_private.shots(room,shooter,team,hero,x0,y0,vx,vy,steps,fired_at,damage)
       values(p_room,me,f.team,f.hero,f.x,f.y,aimx,aimy,shotsteps,tnow,dmg);
      eventkind:='shot';
    elsif f.hero=2 then
     update nerocar_battle_private.fighters set boost=tnow+interval '7 seconds' where member_id=me;
    else
     reach:=(array[5,0,12,7,9,5,18,15,6,12])[f.hero];
     dmg:=case when is_super then (array[55,25,38,36,30,55,55,48,40,30])[f.hero] else (array[24,14,16,16,17,25,19,22,22,20])[f.hero] end;
     for rival in select a.* from nerocar_battle_private.fighters a where a.room=p_room and a.team<>f.team and a.hp>0
      and not nerocar_battle_private.own_base(a.team,a.x) and abs(a.x-f.x)+abs(a.y-f.y)<=reach and (a.member_id=p_target or p_target is null or (is_super and f.hero in (4,5,8,9,10)))
      and nerocar_battle_private.clear_line(f.x,f.y,a.x,a.y)
      order by case when a.member_id=p_target then 0 else 1 end,abs(a.x-f.x)+abs(a.y-f.y),a.slot
      limit (case when is_super and f.hero=10 then 2 when is_super and f.hero in (4,5,8,9) then 4 else 1 end)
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
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'team',team,'hero',hero,'x',x0,'y',y0,'vx',vx,'vy',vy,'steps',steps,'progressed',progressed,'fired_at',fired_at,'step_ms',step_ms,'impact_at',impact_at,'impact_x',impact_x,'impact_y',impact_y,'impact_kind',impact_kind,'damage',hit_damage) order by id),'[]'::jsonb) into shots_data from nerocar_battle_private.shots where room=p_room;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.member_id,'team',a.team,'hero',a.hero,'name',a.nickname,'x',a.x,'y',a.y,'hp',a.hp,'kills',a.kills,'online',a.seen>=tnow-interval '12 seconds','super_ready',a.last_super<=tnow-interval '8 seconds','boosted',coalesce(a.boost>tnow,false),'protected',nerocar_battle_private.own_base(a.team,a.x)) order by a.team,a.slot),'[]'::jsonb) into list from nerocar_battle_private.fighters a where a.room=p_room;
 return jsonb_build_object('ok',true,'me',me,'room',r.id,'phase',r.phase,'blue',r.blue,'red',r.red,'blue_wins',r.blue_wins,'red_wins',r.red_wins,'draws',r.draws,'winner_team',r.winner_team,'finish_reason',r.finish_reason,'captured_by',r.captured_by,'starts_at',r.starts_at,'ends_at',r.ends_at,'now',tnow,'fighters',list,'event',r.event,'shots',shots_data);
end
$$;
revoke all on function nerocar_battle_private.command(text,int,int,int,int,uuid) from public,anon;
grant execute on function nerocar_battle_private.command(text,int,int,int,int,uuid) to authenticated;
