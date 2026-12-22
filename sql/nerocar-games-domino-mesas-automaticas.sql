begin;
alter table nerocar_games_private.domino_group_seats drop constraint domino_group_seats_seat_check,add constraint domino_group_seats_seat_check check(seat between 1 and 32);
alter table nerocar_games_private.domino_group_matches drop constraint domino_group_matches_table_no_check,add constraint domino_group_matches_table_no_check check(table_no between 1 and 8);
create table nerocar_games_private.domino_group_countdowns(table_no smallint primary key check(table_no between 1 and 8),starts_at timestamptz not null);
alter table nerocar_games_private.domino_group_countdowns enable row level security;
revoke all on nerocar_games_private.domino_group_countdowns from public,anon,authenticated;
create or replace function nerocar_games_private.group_action(me uuid,action text,target uuid,cell int,revision int) returns jsonb language plpgsql set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype; seat_no int; tab int; pp uuid[];r jsonb;
begin
 select * into g from nerocar_games_private.domino_group_matches where status in('invited','playing','paused') and participants@>array[me] limit 1;
 if action in('group_sit','group_stand','group_start') then
  if g.id is not null then return jsonb_build_object('ok',false,'message','Você já tem uma partida de Dominó em grupo.');end if;
  if action='group_stand' then delete from nerocar_games_private.domino_group_seats where member_id=me;return jsonb_build_object('ok',true);end if;
  if nerocar_games_private.has_suspension_lock(me) or exists(select 1 from nerocar_games_private.matches where status in('invited','playing') and me in(x_id,o_id)) then return jsonb_build_object('ok',false,'message','Resolva a outra partida primeiro.');end if;
  if not exists(select 1 from nerocar_games_private.players where driver_id=me and nickname is not null) then return jsonb_build_object('ok',false,'message','Escolha seu apelido primeiro.');end if;
  if action='group_sit' then
   if cell is null or cell not between 1 and 32 or exists(select 1 from nerocar_games_private.domino_group_seats where seat=cell and member_id<>me) then return jsonb_build_object('ok',false,'message','Cadeira indisponível.');end if;
   delete from nerocar_games_private.seats where driver_id=me;
   insert into nerocar_games_private.domino_group_seats(seat,member_id) values(cell,me) on conflict(member_id) do update set seat=excluded.seat;
  else
   return jsonb_build_object('ok',false,'message','A partida começa automaticamente 30 segundos após o segundo jogador sentar.');
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if g.id is null or g.id is distinct from target then return jsonb_build_object('ok',false,'message','A mesa mudou. Atualize a sala.');end if;
 if action='group_accept' and g.status='invited' then
  if not me=any(g.accepted) then
   g.accepted:=array_append(g.accepted,me);
   update nerocar_games_private.domino_group_matches set accepted=g.accepted,status=case when cardinality(g.accepted)=cardinality(g.participants) then 'playing' else 'invited' end where id=g.id;
  end if;
 elsif action='group_cancel' and g.status in('invited','paused') then
  update nerocar_games_private.domino_group_matches set status='cancelled' where id=g.id;
 elsif action='group_move' then
  if revision is not null and revision<>g.clock_revision then return jsonb_build_object('ok',true);end if;
  if g.status<>'playing' or g.participants[g.turn_no]<>me or g.clock_deadline<=clock_timestamp() then return jsonb_build_object('ok',false,'message','Aguarde sua próxima vez.');end if;
  r:=nerocar_games_private.group_step(g.state,g.turn_no,cardinality(g.participants),cell);
  if not coalesce((r->>'ok')::boolean,false) then return r;end if;
  perform nerocar_games_private.group_apply(g,r,false);
 else return jsonb_build_object('ok',false,'message','Ação indisponível nesta etapa.');end if;
 return jsonb_build_object('ok',true);
end $$;;

create or replace function nerocar_games_private.group_tick() returns void language plpgsql set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype;everyone boolean;s jsonb;r jsonb;le int;ri int;p int;i int;tab int;pp uuid[];start_at timestamptz;new_id uuid;
begin
 for g in select * from nerocar_games_private.domino_group_matches where status in('invited','playing','paused') for update loop
  select bool_and(nerocar_games_private.ready(u)) into everyone from unnest(g.participants) u;
  if g.status='invited' and (not everyone or g.created_at<now()-interval '90 seconds') then
   update nerocar_games_private.domino_group_matches set status='cancelled' where id=g.id;
  elsif g.status='playing' and not everyone then update nerocar_games_private.domino_group_matches set status='paused' where id=g.id;
  elsif g.status='paused' and everyone then update nerocar_games_private.domino_group_matches set status='playing' where id=g.id;
  elsif g.status='playing' and everyone and g.clock_deadline<=clock_timestamp() then
   s:=g.state;
   for i in 1..30 loop
    le:=(s->>'left')::int;ri:=(s->>'right')::int;
    select v::int*2+side into p from jsonb_array_elements_text(s->'hands'->(g.turn_no-1)) v cross join generate_series(1,2) side
    where le=-1 or (side=1 and (v::int/7=le or v::int%7=le)) or (side=2 and (v::int/7=ri or v::int%7=ri)) order by random() limit 1;
    if p is null then p:=case when jsonb_array_length(s->'pile')>0 then 1000 else 1001 end;end if;
    r:=nerocar_games_private.group_step(s,g.turn_no,cardinality(g.participants),p);
    exit when not coalesce((r->>'ok')::boolean,false);
    s:=r->'state';exit when r->>'result' is not null or (r->>'turn')::int<>g.turn_no;p:=null;
   end loop;
   if coalesce((r->>'ok')::boolean,false) then perform nerocar_games_private.group_apply(g,r,true);end if;
  end if;
 end loop;
 delete from nerocar_games_private.domino_group_seats s where not nerocar_games_private.group_has_active(s.member_id) and (not nerocar_games_private.ready(s.member_id) or nerocar_games_private.has_suspension_lock(s.member_id) or exists(select 1 from nerocar_games_private.matches m where m.status in('invited','playing') and s.member_id in(m.x_id,m.o_id)));
 for tab in 1..8 loop
  if exists(select 1 from nerocar_games_private.domino_group_matches where table_no=tab and status in('invited','playing','paused')) then
   delete from nerocar_games_private.domino_group_countdowns where table_no=tab;
   continue;
  end if;
  select array_agg(member_id order by seat) into pp from nerocar_games_private.domino_group_seats where (seat-1)/4+1=tab and nerocar_games_private.ready(member_id) and not nerocar_games_private.group_has_active(member_id);
  if coalesce(cardinality(pp),0)<2 then delete from nerocar_games_private.domino_group_countdowns where table_no=tab;continue;end if;
  select starts_at into start_at from nerocar_games_private.domino_group_countdowns where table_no=tab;
  if start_at is null then
   insert into nerocar_games_private.domino_group_countdowns(table_no,starts_at) values(tab,clock_timestamp()+interval '30 seconds') on conflict(table_no) do nothing;
  elsif start_at<=clock_timestamp() then
   insert into nerocar_games_private.domino_group_matches(table_no,participants,accepted,state) values(tab,pp,pp,nerocar_games_private.group_initial(cardinality(pp))) returning id into new_id;
   update nerocar_games_private.domino_group_matches set status='playing' where id=new_id;
   delete from nerocar_games_private.domino_group_countdowns where table_no=tab;
  end if;
 end loop;
end $$;;

create or replace function nerocar_games_private.group_rooms() returns jsonb language sql volatile set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',t,'status',coalesce(g.status,case when c.starts_at is not null then 'countdown' else 'free' end),
 'start_ms',case when c.starts_at is not null then greatest(0,(extract(epoch from c.starts_at-clock_timestamp())*1000)::bigint) else null end,'seats',(
 select jsonb_agg(jsonb_build_object('id',i,'player',nerocar_games_private.player(s.member_id),'ready',coalesce(nerocar_games_private.ready(s.member_id),false),'spectator',coalesce(g.id is not null and s.member_id is not null and not(s.member_id=any(g.participants)),false)) order by i)
 from generate_series((t-1)*4+1,t*4) i left join nerocar_games_private.domino_group_seats s on s.seat=i)) order by t),'[]'::jsonb)
 from generate_series(1,8) t left join nerocar_games_private.domino_group_matches g on g.table_no=t and g.status in('invited','playing','paused')
 left join nerocar_games_private.domino_group_countdowns c on c.table_no=t
$$;;

create or replace function nerocar_games_private.group_payload(me uuid) returns jsonb language plpgsql volatile set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype;pos int;players jsonb;ownseat int;
begin
 select seat into ownseat from nerocar_games_private.domino_group_seats where member_id=me;
 select * into g from nerocar_games_private.domino_group_matches where (participants@>array[me] and status in('invited','playing','paused')) or (ownseat is not null and table_no=(ownseat-1)/4+1 and status in('invited','playing','paused','finished','cancelled')) order by (status in('invited','playing','paused')) desc,created_at desc limit 1;
 if not found then return null;end if;
 pos:=coalesce(array_position(g.participants,me),0);
 select jsonb_agg(nerocar_games_private.player(u)||jsonb_build_object('slot',i,'accepted',u=any(g.accepted),'ready',nerocar_games_private.ready(u),'count',case when g.status='invited' then 7 else jsonb_array_length(g.state->'hands'->(i::int-1)) end) order by i) into players from unnest(g.participants) with ordinality p(u,i);
 return jsonb_build_object('id',g.id,'game','domino','status',g.status,'paused',g.status='paused','table',g.table_no,'players',players,'turn',g.turn_no,'my_slot',pos,'spectator',pos=0,'winner',g.winner,
 'accepted',me=any(g.accepted),'hand',case when pos=0 or g.status='invited' then '[]'::jsonb else g.state->'hands'->(pos-1) end,
 'chain',g.state->'chain','left',g.state->'left','right',g.state->'right','pile_count',jsonb_array_length(g.state->'pile'),
 'clock',jsonb_build_object('revision',g.clock_revision,'limit_ms',40000,'remaining_ms',case when g.status='playing' then greatest(0,(extract(epoch from g.clock_deadline-clock_timestamp())*1000)::bigint) else g.clock_remaining end,'elapsed_ms',g.clock_elapsed+case when g.status='playing' then greatest(0,(extract(epoch from clock_timestamp()-g.clock_started)*1000)::bigint) else 0 end,'auto',split_part(g.clock_auto,'#',1),'auto_revision',g.clock_revision,'running',g.status='playing'));
end $$;;

CREATE OR REPLACE FUNCTION nerocar_games_private.online_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(pg_catalog.jsonb_agg(
  nerocar_games_private.player(p.driver_id)||pg_catalog.jsonb_build_object(
   'status',coalesce(m.status,g.status,case when nerocar_games_private.has_suspension_lock(p.driver_id) then 'suspended' else 'available' end),'table_id',case when s.seat is not null then (s.seat+1)/2 when gs.seat is not null then (gs.seat-1)/4+1 else null end,'table_game',case when gs.seat is not null then 'domino' else null end)
  order by case coalesce(m.status,g.status,case when nerocar_games_private.has_suspension_lock(p.driver_id) then 'suspended' else 'available' end) when 'available' then 0 when 'invited' then 1 when 'playing' then 2 else 3 end, lower(p.nickname),p.driver_id),'[]'::jsonb)
 from nerocar_games_private.players p
 left join nerocar_games_private.seats s on s.driver_id=p.driver_id
 left join lateral (select a.status from nerocar_games_private.matches a where p.driver_id in(a.x_id,a.o_id) and a.status in ('invited','playing') order by a.created_at desc limit 1) m on true
 left join nerocar_games_private.domino_group_seats gs on gs.member_id=p.driver_id
 left join lateral (select case when a.status='paused' then 'suspended' else a.status end status from nerocar_games_private.domino_group_matches a where a.participants@>array[p.driver_id] and a.status in('invited','playing','paused') limit 1) g on true
 where p.nickname is not null and nerocar_games_private.ready(p.driver_id)
$function$
;

CREATE OR REPLACE FUNCTION nerocar_games_private.command(p_action text, p_target uuid, p_cell integer, p_avatar integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid; m nerocar_games_private.matches%rowtype; other_id uuid; mark text; new_board text;
 line integer[]; won integer[]; i integer; allowed boolean; action_result text; payload jsonb; current_match jsonb; lobby jsonb; hist jsonb; seat_id integer; rival_seat integer; game_kind text:='velha'; move_result jsonb; result_mark text; group_response jsonb; 
begin
 me:=nerocar_games_private.member_for_auth();
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Disponível para motoristas e passageiros cadastrados e habilitados.'); end if;
 if p_action in ('invite_damas','invite_domino','invite_conecta4') then game_kind:=substring(p_action from 8);p_action:='invite';end if;
 if p_action is null or p_action not in ('state','leave','avatar','invite','accept','decline','cancel','move','resign','ranking','history','sit','stand','rematch','resume','resign_suspended','group_sit','group_stand','group_start','group_accept','group_cancel','group_move') then return jsonb_build_object('ok',false,'message','Ação inválida.'); end if;
 -- Serializa apenas as operações deste jogo. Nunca adquire locks na fila ou nas corridas.
 perform pg_advisory_xact_lock(783492,120);
 allowed:=nerocar_games_private.eligible(me);
 if p_action='leave' then
  update nerocar_games_private.players set online=false where driver_id=me;
  perform nerocar_games_private.group_tick();
  perform nerocar_games_private.suspend_for(me);
  update nerocar_games_private.matches set status='cancelled',updated_at=now() where status='invited' and me in(x_id,o_id);
  delete from nerocar_games_private.seats where driver_id=me;
  return jsonb_build_object('ok',true);
 end if;
 if not allowed then
  update nerocar_games_private.players set online=false where driver_id=me;
  perform nerocar_games_private.group_tick();
  perform nerocar_games_private.suspend_for(me);
  update nerocar_games_private.matches set status='cancelled',updated_at=now() where status='invited' and me in(x_id,o_id);
  delete from nerocar_games_private.seats where driver_id=me;
  return jsonb_build_object('ok',false,'blocked',true,'message','Jogo pausado. Priorize as corridas e volte quando estiver disponível.');
 end if;
 -- Detecta desconexões antes de renovar a presença de quem está retornando.
 perform nerocar_games_private.suspend_absent();
 -- Presença é renovada apenas por uma tela aberta e confirmada pelo motorista.
 insert into nerocar_games_private.players(driver_id,online,seen_at) values(me,true,now())
 on conflict(driver_id) do update set online=true,seen_at=now();
 perform nerocar_games_private.group_tick();
 if p_action in('group_sit','group_stand','group_start','group_accept','group_cancel','group_move') then
  -- Revision check discards taps from an expired turn. The clock already advanced in group_tick.
  group_response:=nerocar_games_private.group_action(me,p_action,p_target,p_cell,p_avatar);
  if not coalesce((group_response->>'ok')::boolean,false) then return group_response;end if;
  perform nerocar_games_private.group_tick();
  p_action:='state';
 elsif p_action in('sit','stand','invite','rematch','resume','resign_suspended','accept','decline','cancel','move','resign') and nerocar_games_private.group_has_active(me) then
  return jsonb_build_object('ok',false,'message','Termine a partida de Dominó em grupo primeiro.');
 end if;
 if p_action='sit' then delete from nerocar_games_private.domino_group_seats where member_id=me;end if;
 update nerocar_games_private.matches set status='expired',updated_at=now()
 where status='invited' and created_at<now()-interval '90 seconds';
 -- Partidas iniciadas não expiram. Uma suspensão não altera resultado nem pontuação.
 delete from nerocar_games_private.seats s
 where not nerocar_games_private.ready(s.driver_id)
 and not exists(select 1 from nerocar_games_private.matches a where a.status in ('playing','invited') and s.driver_id in(a.x_id,a.o_id));
 select * into m from nerocar_games_private.matches
 where status in ('invited','playing') and me in (x_id,o_id) order by created_at desc limit 1;
 if m.id is not null and m.status='playing' and nerocar_games_private.clock_expire(m.id) then
  select * into m from nerocar_games_private.matches where id=m.id;
  if p_action='move' then p_action:='state';end if;
 end if;
 if p_action='move' and p_avatar is not null and m.id is not null and p_avatar<>m.clock_revision then p_action:='state';end if;
 if p_action in ('sit','stand') then
  if m.id is not null then return jsonb_build_object('ok',false,'message','Termine a partida ou o convite antes de trocar de mesa.'); end if;
  if p_action='stand' then
   delete from nerocar_games_private.seats where driver_id=me;
  else
   if nerocar_games_private.has_suspension_lock(me) then return jsonb_build_object('ok',false,'message','Retome ou encerre sua partida pendente antes de sentar em outra mesa.');end if;
   if not exists(select 1 from nerocar_games_private.players where driver_id=me and nickname is not null) then return jsonb_build_object('ok',false,'message','Escolha seu apelido antes de sentar.');end if;
   if p_cell is null or p_cell not between 1 and 12 then return jsonb_build_object('ok',false,'message','Lugar inválido.');end if;
   if exists(select 1 from nerocar_games_private.seats s where s.seat=p_cell and s.driver_id<>me) then return jsonb_build_object('ok',false,'message','Esse lugar acabou de ser ocupado. Escolha outro.');end if;
   if exists(select 1 from nerocar_games_private.seats s join nerocar_games_private.matches a on s.driver_id in(a.x_id,a.o_id) where (s.seat-1)/2=(p_cell-1)/2 and a.status in ('invited','playing')) then
    return jsonb_build_object('ok',false,'message','Mesa indisponível durante um desafio. Escolha outra.');end if;
   insert into nerocar_games_private.seats(driver_id,seat) values(me,p_cell)
   on conflict(driver_id) do update set seat=excluded.seat;
  end if;
 elsif p_action='avatar' then
  if p_avatar is null or p_avatar not between 1 and 8 then return jsonb_build_object('ok',false,'message','Escolha um personagem válido.'); end if;
  update nerocar_games_private.players set avatar=p_avatar where driver_id=me;
 elsif p_action in ('invite','rematch') then
  if m.id is not null then return jsonb_build_object('ok',false,'message','Você já possui uma partida ou um convite.'); end if;
  if nerocar_games_private.has_suspension_lock(me) then return jsonb_build_object('ok',false,'message','Você precisa resolver sua partida pendente antes de aceitar outro desafio.');end if;
  other_id:=p_target;
  if p_action='rematch' then
   select case when x_id=me then o_id else x_id end,game into other_id,game_kind
   from nerocar_games_private.matches where id=p_target and status='finished' and me in(x_id,o_id);
  end if;
  if other_id is null or other_id=me or not nerocar_games_private.ready(other_id) then return jsonb_build_object('ok',false,'message','Esse motorista não está mais disponível.'); end if;
  if nerocar_games_private.group_has_active(other_id) or exists(select 1 from nerocar_games_private.domino_group_seats where member_id=other_id) then return jsonb_build_object('ok',false,'message','Esse jogador está em uma mesa de Dominó em grupo.');end if;
  if nerocar_games_private.has_suspension_lock(other_id) then return jsonb_build_object('ok',false,'message','Esse motorista tem uma partida pendente para resolver.');end if;
  if exists(select 1 from nerocar_games_private.matches where status in ('invited','playing') and other_id in (x_id,o_id)) then return jsonb_build_object('ok',false,'message','Esse motorista já tem uma partida.'); end if;
  select seat into seat_id from nerocar_games_private.seats where driver_id=me;
  select seat into rival_seat from nerocar_games_private.seats where driver_id=other_id;
  if seat_id is null or rival_seat is null or (seat_id-1)/2<>(rival_seat-1)/2 then
   return jsonb_build_object('ok',false,'message','Os dois motoristas precisam estar sentados na mesma mesa.');end if;
  if (select count(*) from nerocar_games_private.matches where x_id=me and created_at>now()-interval '1 minute')>=4 then return jsonb_build_object('ok',false,'message','Aguarde um pouco antes de enviar outro convite.'); end if;
  insert into nerocar_games_private.matches(x_id,o_id,game,game_state) values(me,other_id,game_kind,nerocar_games_private.arcade_initial(game_kind)) returning * into m;
 elsif p_action in ('resume','resign_suspended') then
  if m.id is not null then return jsonb_build_object('ok',false,'message','Termine a partida ou convite atual primeiro.');end if;
  select * into m from nerocar_games_private.matches where id=p_target and status='suspended' and me in(x_id,o_id);
  if m.id is null then return jsonb_build_object('ok',false,'message','Essa partida pendente já mudou. Atualize a sala.');end if;
  other_id:=case when m.x_id=me then m.o_id else m.x_id end;
  if p_action='resume' then
   if nerocar_games_private.group_has_active(other_id) or not nerocar_games_private.can_resume(m.id,me,other_id) then return jsonb_build_object('ok',false,'message','Aguarde o adversário ficar disponível para retomar.');end if;
   -- A retomada usa o tabuleiro e a vez originais; se houver uma mesa livre, os dois se sentam nela.
   delete from nerocar_games_private.seats where driver_id in(me,other_id);
   delete from nerocar_games_private.domino_group_seats where member_id in(me,other_id);
   select (t.n-1)*2+1 into seat_id from generate_series(1,6) t(n)
   where not exists(select 1 from nerocar_games_private.seats s where (s.seat+1)/2=t.n) order by t.n limit 1;
   if seat_id is not null then
    insert into nerocar_games_private.seats(driver_id,seat) values(m.x_id,seat_id),(m.o_id,seat_id+1);
   end if;
   update nerocar_games_private.matches set status='playing',suspended_by=null,suspended_at=null,updated_at=now() where id=m.id returning * into m;
  else
   update nerocar_games_private.matches set status='finished',winner=other_id,finished_reason='resigned',finished_at=now(),updated_at=now(),suspended_by=null,suspended_at=null where id=m.id returning * into m;
  end if;
 elsif p_action in ('accept','decline','cancel','move','resign') then
  if m.id is null or p_target is distinct from m.id then return jsonb_build_object('ok',false,'message','A partida mudou. Atualize e tente novamente.'); end if;
  other_id:=case when m.x_id=me then m.o_id else m.x_id end;
  if p_action='accept' then
   if m.status<>'invited' or m.o_id<>me then return jsonb_build_object('ok',false,'message','Convite inválido.'); end if;
   if nerocar_games_private.has_suspension_lock(me) or nerocar_games_private.has_suspension_lock(other_id) then return jsonb_build_object('ok',false,'message','Resolva a partida pendente primeiro.');end if;
   if not nerocar_games_private.ready(other_id) then return jsonb_build_object('ok',false,'message','O adversário está indisponível. Aguarde.'); end if;
   update nerocar_games_private.matches set status='playing',updated_at=now() where id=m.id returning * into m;
  elsif p_action='decline' or p_action='cancel' then
   if m.status<>'invited' or (p_action='decline' and m.o_id<>me) or (p_action='cancel' and m.x_id<>me) then return jsonb_build_object('ok',false,'message','Convite inválido.'); end if;
   update nerocar_games_private.matches set status=case when p_action='decline' then 'declined' else 'cancelled' end,updated_at=now() where id=m.id returning * into m;
  elsif p_action='resign' then
   if m.status<>'playing' then return jsonb_build_object('ok',false,'message','Não há partida em andamento.'); end if;
   update nerocar_games_private.matches set status='finished',winner=other_id,finished_reason='resigned',finished_at=now(),updated_at=now() where id=m.id returning * into m;
  elsif p_action='move' then
   if m.status<>'playing' then return jsonb_build_object('ok',false,'message','A partida não está em andamento.'); end if;
   if not nerocar_games_private.ready(other_id) then return jsonb_build_object('ok',false,'message','Partida pausada. Aguarde o adversário.'); end if;
   mark:=case when m.x_id=me then 'X' else 'O' end;
   if m.turn<>mark then return jsonb_build_object('ok',false,'message','Aguarde sua vez.'); end if;
   if m.game<>'velha' then
    move_result:=nerocar_games_private.arcade_move(m.game,m.game_state,mark,p_cell);
    if not coalesce((move_result->>'ok')::boolean,false) then return move_result;end if;
    result_mark:=move_result->>'result';
    update nerocar_games_private.matches set game_state=move_result->'state',turn=move_result->>'turn',status=case when result_mark is null then 'playing' else 'finished' end,winner=case when result_mark='X' then m.x_id when result_mark='O' then m.o_id else null end,finished_reason=case when result_mark='draw' then 'draw' when result_mark is not null then 'line' else null end,finished_at=case when result_mark is not null then now() else null end,updated_at=now() where id=m.id returning * into m;
   else
   if p_cell is null or p_cell not between 1 and 9 or substr(m.board,p_cell,1)<>'-' then return jsonb_build_object('ok',false,'message','Casa indisponível.'); end if;
   new_board:=overlay(m.board placing mark from p_cell for 1);
   foreach line slice 1 in array ARRAY[[1,2,3],[4,5,6],[7,8,9],[1,4,7],[2,5,8],[3,6,9],[1,5,9],[3,5,7]] loop
    if substr(new_board,line[1],1)=mark and substr(new_board,line[2],1)=mark and substr(new_board,line[3],1)=mark then won:=line; exit; end if;
   end loop;
   if won is not null then
    update nerocar_games_private.matches set board=new_board,status='finished',winner=me,winning_line=won,finished_reason='line',finished_at=now(),updated_at=now() where id=m.id returning * into m;
   elsif strpos(new_board,'-')=0 then
    update nerocar_games_private.matches set board=new_board,status='finished',finished_reason='draw',finished_at=now(),updated_at=now() where id=m.id returning * into m;
   else
    update nerocar_games_private.matches set board=new_board,turn=case when mark='X' then 'O' else 'X' end,updated_at=now() where id=m.id returning * into m;
   end if;
   end if;
  end if;
 end if;
 -- Último resultado também permanece visível ao recarregar a tela.
 if m.id is null then
  select * into m from nerocar_games_private.matches where me in (x_id,o_id) and status='finished' order by finished_at desc limit 1;
 end if;
 if m.id is not null and m.status in ('invited','playing','finished') then
  other_id:=case when m.x_id=me then m.o_id else m.x_id end;
  current_match:=jsonb_build_object('id',m.id,'status',m.status,'game',m.game,'game_state',nerocar_games_private.arcade_view(m.game,m.game_state,case when m.x_id=me then 'X' else 'O' end,m.turn),'board',m.board,'turn',m.turn,'x',nerocar_games_private.player(m.x_id),'o',nerocar_games_private.player(m.o_id),'winner',m.winner,'reason',m.finished_reason,'winning_line',m.winning_line,'paused',m.status='playing' and not nerocar_games_private.ready(other_id),'created_at',m.created_at,'clock',nerocar_games_private.clock_pack(m));
 end if;
 select coalesce(jsonb_agg(nerocar_games_private.player(p.driver_id) order by p.seen_at desc),'[]'::jsonb) into lobby
 from nerocar_games_private.players p where p.driver_id<>me and p.online and p.seen_at>now()-interval '20 seconds'
 and nerocar_games_private.eligible(p.driver_id)
 and not nerocar_games_private.has_suspension_lock(p.driver_id)
 and not nerocar_games_private.group_has_active(p.driver_id)
 and not exists(select 1 from nerocar_games_private.domino_group_seats s where s.member_id=p.driver_id)
 and not exists(select 1 from nerocar_games_private.matches t where t.status in ('invited','playing') and p.driver_id in (t.x_id,t.o_id));
 payload:=jsonb_build_object('ok',true,'me',nerocar_games_private.player(me),'match',current_match,'lobby',lobby,'tables',nerocar_games_private.room(),'online_players',nerocar_games_private.online_list(),'my_progress',nerocar_games_private.profile_progress(me),'pending_matches',nerocar_games_private.pending_matches(me),'must_resume',nerocar_games_private.has_suspension_lock(me),'group_tables',nerocar_games_private.group_rooms(),'group_match',nerocar_games_private.group_payload(me));
 if p_action in ('ranking','history') then
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'game',h.game,'other',nerocar_games_private.player(h.other_id),'result',h.result,'reason',h.reason,'at',h.finished_at,'participant_count',h.participant_count) order by h.finished_at desc),'[]'::jsonb) into hist
  from (select * from (
   select a.id,a.game,case when a.x_id=me then a.o_id else a.x_id end other_id,case when a.winner=me then 'win' when a.winner is null then 'draw' else 'loss' end result,a.finished_reason reason,a.finished_at,2 participant_count from nerocar_games_private.matches a where a.status='finished' and me in(a.x_id,a.o_id)
   union all select g.id,'domino', (select u from unnest(g.participants) u where u<>me limit 1),case when g.winner=me then 'win' when g.winner is null then 'draw' else 'loss' end,'group',g.finished_at,cardinality(g.participants)
   from nerocar_games_private.domino_group_matches g where g.status='finished' and g.participants@>array[me]
  ) combined order by finished_at desc limit 15) h;
  payload:=payload||jsonb_build_object('weekly',nerocar_games_private.leaderboard(true,me),'overall',nerocar_games_private.leaderboard(false,me),'monthly',nerocar_games_private.rank_period('month',me),'month_label',to_char(now() at time zone 'America/Sao_Paulo','MM/YYYY'),'my_medals',coalesce((select stats from nerocar_games_private.medal_book() where driver_id=me),nerocar_games_private.empty_medals()),'history',hist,'arcade_rank',nerocar_games_private.arcade_rank());
 end if;
 return payload;
end
$function$
;
commit;