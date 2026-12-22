begin;
alter table nerocar_games_private.matches
 add column clock_deadline timestamptz,
 add column clock_started timestamptz,
 add column clock_remaining integer,
 add column clock_elapsed bigint not null default 0,
 add column clock_revision integer not null default 0,
 add column clock_auto text;
create function nerocar_games_private.clock_limit(g text) returns integer language sql immutable set search_path='' as $$
 select case g when 'velha' then 20000 when 'damas' then 45000 when 'domino' then 40000 when 'conecta4' then 30000 else 30000 end
$$;
create function nerocar_games_private.match_clock_trigger() returns trigger language plpgsql set search_path='' as $$
declare t timestamptz:=clock_timestamp(); changed boolean;
begin
 if tg_op='INSERT' then
  if new.status='playing' then new.clock_started:=t;new.clock_remaining:=nerocar_games_private.clock_limit(new.game);new.clock_deadline:=t+new.clock_remaining*interval '1 millisecond';new.clock_revision:=1;end if;
  return new;
 end if;
 changed:=new.turn is distinct from old.turn or new.board is distinct from old.board or new.game_state is distinct from old.game_state or new.clock_revision is distinct from old.clock_revision;
 if old.status='playing' and old.clock_started is not null and (changed or new.status<>'playing') then
  new.clock_elapsed:=old.clock_elapsed+greatest(0,(extract(epoch from t-old.clock_started)*1000)::bigint);
 end if;
 if new.status='playing' and (old.status<>'playing' or old.clock_started is null or changed) then
  new.clock_started:=t;
  new.clock_remaining:=case when old.status='suspended' then greatest(1000,coalesce(old.clock_remaining,nerocar_games_private.clock_limit(new.game))) else nerocar_games_private.clock_limit(new.game) end;
  new.clock_deadline:=t+new.clock_remaining*interval '1 millisecond';
  new.clock_revision:=old.clock_revision+1;
  if new.clock_auto is not distinct from old.clock_auto and new.clock_revision is not distinct from old.clock_revision+1 and not (new.clock_auto is not null and new.clock_auto like '%#'||new.clock_revision::text) then new.clock_auto:=null;end if;
 elsif old.status='playing' and new.status<>'playing' then
  new.clock_remaining:=case when new.status='suspended' then greatest(0,coalesce((extract(epoch from old.clock_deadline-t)*1000)::integer,nerocar_games_private.clock_limit(new.game))) else 0 end;
  new.clock_started:=null;new.clock_deadline:=null;new.clock_revision:=old.clock_revision+1;
 end if;
 return new;
end $$;
create trigger ng_match_clock before insert or update on nerocar_games_private.matches for each row execute function nerocar_games_private.match_clock_trigger();
update nerocar_games_private.matches set clock_remaining=nerocar_games_private.clock_limit(game) where status='playing';
update nerocar_games_private.matches set clock_remaining=nerocar_games_private.clock_limit(game) where status='suspended';
create function nerocar_games_private.clock_pack(g nerocar_games_private.matches) returns jsonb language sql volatile set search_path='' as $$
 select jsonb_build_object('revision',g.clock_revision,'limit_ms',nerocar_games_private.clock_limit(g.game),
 'remaining_ms',case when g.status='playing' and g.clock_deadline is not null then greatest(0,(extract(epoch from g.clock_deadline-clock_timestamp())*1000)::bigint) else coalesce(g.clock_remaining,0) end,
 'elapsed_ms',g.clock_elapsed+case when g.status='playing' and g.clock_started is not null then greatest(0,(extract(epoch from clock_timestamp()-g.clock_started)*1000)::bigint) else 0 end,
 'auto',split_part(g.clock_auto,'#',1),'auto_revision',g.clock_revision,'running',g.status='playing' and g.clock_deadline is not null)
$$;
create function nerocar_games_private.clock_expire(p_match uuid) returns boolean language plpgsql set search_path='' as $$
declare m nerocar_games_private.matches%rowtype; mark text; other_mark text; s jsonb; r jsonb; legal integer[]; choice integer; result_mark text; next_mark text; le int; ri int; notice text; i int;
begin
 select * into m from nerocar_games_private.matches where id=p_match for update;
 if not found or m.status<>'playing' or m.clock_deadline is null or m.clock_deadline>clock_timestamp()
 or not nerocar_games_private.ready(m.x_id) or not nerocar_games_private.ready(m.o_id) then return false;end if;
 mark:=m.turn;other_mark:=case when mark='X' then 'O' else 'X' end;
 notice:=case when m.game='velha' then 'pass' else 'automatic' end;
 if m.game='velha' then
  update nerocar_games_private.matches set turn=other_mark,clock_revision=clock_revision+1,clock_auto='pass#'||(clock_revision+1)::text,updated_at=now() where id=m.id;
  return true;
 end if;
 s:=m.game_state;next_mark:=mark;
 for i in 1..30 loop
  if m.game='damas' then
   legal:=nerocar_games_private.damas_moves(s->>'board',mark,coalesce((s->>'forced')::int,0));
   select v into choice from unnest(legal) v order by random() limit 1;
  elsif m.game='conecta4' then
   select n into choice from generate_series(1,7) n where substr(s->>'board',n,1)='-' order by random() limit 1;
  elsif m.game='domino' then
   le:=coalesce((s->>'left')::int,-1);ri:=coalesce((s->>'right')::int,-1);
   select (v::int*2+side) into choice from jsonb_array_elements_text(s->lower(mark)) v cross join generate_series(1,2) side
   where le=-1 or (side=1 and (v::int/7=le or v::int%7=le)) or (side=2 and (v::int/7=ri or v::int%7=ri)) order by random() limit 1;
   if choice is null then choice:=case when jsonb_array_length(s->'pile')>0 then 1000 else 1001 end;end if;
  end if;
  if choice is null then return false;end if;
  r:=nerocar_games_private.arcade_move(m.game,s,mark,choice);
  if not coalesce((r->>'ok')::boolean,false) then return false;end if;
  s:=r->'state';result_mark:=r->>'result';next_mark:=r->>'turn';
  exit when result_mark is not null or next_mark<>mark or m.game='conecta4';
  choice:=null;
 end loop;
 update nerocar_games_private.matches set game_state=s,turn=next_mark,status=case when result_mark is null then 'playing' else 'finished' end,
 winner=case when result_mark='X' then m.x_id when result_mark='O' then m.o_id else null end,
 finished_reason=case when result_mark='draw' then 'draw' when result_mark is not null then 'line' else null end,
 finished_at=case when result_mark is not null then now() else null end,clock_revision=clock_revision+1,clock_auto=notice||'#'||(clock_revision+1)::text,updated_at=now() where id=m.id;
 return true;
end $$;
revoke all on function nerocar_games_private.clock_limit(text),nerocar_games_private.match_clock_trigger(),nerocar_games_private.clock_pack(nerocar_games_private.matches),nerocar_games_private.clock_expire(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION nerocar_games_private.command(p_action text, p_target uuid, p_cell integer, p_avatar integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid; m nerocar_games_private.matches%rowtype; other_id uuid; mark text; new_board text;
 line integer[]; won integer[]; i integer; allowed boolean; action_result text; payload jsonb; current_match jsonb; lobby jsonb; hist jsonb; seat_id integer; rival_seat integer; game_kind text:='velha'; move_result jsonb; result_mark text; 
begin
 me:=nerocar_games_private.member_for_auth();
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Disponível para motoristas e passageiros cadastrados e habilitados.'); end if;
 if p_action in ('invite_damas','invite_domino','invite_conecta4') then game_kind:=substring(p_action from 8);p_action:='invite';end if;
 if p_action is null or p_action not in ('state','leave','avatar','invite','accept','decline','cancel','move','resign','ranking','history','sit','stand','rematch','resume','resign_suspended') then return jsonb_build_object('ok',false,'message','Ação inválida.'); end if;
 -- Serializa apenas as operações deste jogo. Nunca adquire locks na fila ou nas corridas.
 perform pg_advisory_xact_lock(783492,120);
 allowed:=nerocar_games_private.eligible(me);
 if p_action='leave' then
  update nerocar_games_private.players set online=false where driver_id=me;
  perform nerocar_games_private.suspend_for(me);
  update nerocar_games_private.matches set status='cancelled',updated_at=now() where status='invited' and me in(x_id,o_id);
  delete from nerocar_games_private.seats where driver_id=me;
  return jsonb_build_object('ok',true);
 end if;
 if not allowed then
  update nerocar_games_private.players set online=false where driver_id=me;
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
   if not nerocar_games_private.can_resume(m.id,me,other_id) then return jsonb_build_object('ok',false,'message','Aguarde o adversário ficar disponível para retomar.');end if;
   -- A retomada usa o tabuleiro e a vez originais; se houver uma mesa livre, os dois se sentam nela.
   delete from nerocar_games_private.seats where driver_id in(me,other_id);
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
 and not exists(select 1 from nerocar_games_private.matches t where t.status in ('invited','playing') and p.driver_id in (t.x_id,t.o_id));
 payload:=jsonb_build_object('ok',true,'me',nerocar_games_private.player(me),'match',current_match,'lobby',lobby,'tables',nerocar_games_private.room(),'online_players',nerocar_games_private.online_list(),'my_progress',nerocar_games_private.profile_progress(me),'pending_matches',nerocar_games_private.pending_matches(me),'must_resume',nerocar_games_private.has_suspension_lock(me));
 if p_action in ('ranking','history') then
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'game',h.game,'other',nerocar_games_private.player(case when h.x_id=me then h.o_id else h.x_id end),'result',case when h.winner=me then 'win' when h.winner is null then 'draw' else 'loss' end,'reason',h.finished_reason,'at',h.finished_at) order by h.finished_at desc),'[]'::jsonb) into hist
  from (select * from nerocar_games_private.matches where status='finished' and me in (x_id,o_id) order by finished_at desc limit 15) h;
  payload:=payload||jsonb_build_object('weekly',nerocar_games_private.leaderboard(true,me),'overall',nerocar_games_private.leaderboard(false,me),'monthly',nerocar_games_private.rank_period('month',me),'month_label',to_char(now() at time zone 'America/Sao_Paulo','MM/YYYY'),'my_medals',coalesce((select stats from nerocar_games_private.medal_book() where driver_id=me),nerocar_games_private.empty_medals()),'history',hist,'arcade_rank',nerocar_games_private.arcade_rank());
 end if;
 return payload;
end
$function$
;
commit;