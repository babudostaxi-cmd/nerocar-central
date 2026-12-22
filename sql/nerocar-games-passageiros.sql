begin;
CREATE OR REPLACE FUNCTION nerocar_games_private.member_role(p_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case
  when exists(select 1 from public.drivers d where d.user_id=g.user_id and d.approved and d.active and d.rejected is false) then 'official'
  when not exists(select 1 from public.drivers d where d.user_id=g.user_id)
   and exists(select 1 from public.nerocar_motoristas_reservas r where r.user_id=g.user_id and r.status='aprovado') then 'reserve'
  when not exists(select 1 from public.drivers d where d.user_id=g.user_id)
   and not exists(select 1 from public.nerocar_motoristas_reservas r where r.user_id=g.user_id)
   and exists(select 1 from public.passengers p where p.user_id=g.user_id and not coalesce(p.is_blocked,false)) then 'passenger'
  else null end
 from nerocar_games_private.members g where g.id=p_id
$function$;
CREATE OR REPLACE FUNCTION nerocar_games_private.eligible(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from nerocar_games_private.members g
  join public.drivers d on d.user_id=g.user_id
  where g.id=p_id and d.approved and d.active and d.rejected is false and nerocar_fin_private.liberado(d.id)
   and not exists(select 1 from public.nerocar_ocupacao_motoristas o where o.motorista_id=d.id)
   and not exists(select 1 from public.rides r where r.driver_id=d.id and r.status in ('pending','accepted'))
   and not exists(select 1 from public.driver_queue q where q.driver_id=d.id and q.status='busy')
 )
 or exists(
  select 1 from nerocar_games_private.members g
  join public.nerocar_motoristas_reservas r on r.user_id=g.user_id
  where g.id=p_id and r.status='aprovado'
   and not exists(select 1 from public.drivers d where d.user_id=g.user_id)
   and not exists(
     select 1 from public.nerocar_repasse_tentativas_reserva t join public.nerocar_repasses rp on rp.id=t.repasse_id
     where t.reserva_id=r.id and rp.motorista_id is null and
     ((t.status='pending' and rp.status='pending' and t.prazo_aceite_em>now()) or (t.status='accepted' and rp.status='accepted'))
   )
 )
 or exists(select 1 from nerocar_games_private.members g where g.id=p_id and nerocar_games_private.member_role(g.id)='passenger')
$function$;
CREATE OR REPLACE FUNCTION nerocar_games_private.member_for_auth()
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); src uuid; result uuid;
begin
 if uid is null then return null;end if;
 -- Same rules as Conecta Drives: a driver record takes precedence.
 if exists(select 1 from public.drivers d where d.user_id=uid) then
  select d.id into src from public.drivers d where d.user_id=uid and d.approved and d.active and d.rejected is false;
 else
  select r.id into src from public.nerocar_motoristas_reservas r where r.user_id=uid and r.status='aprovado';
 end if;
 if src is null and not exists(select 1 from public.drivers d where d.user_id=uid)
 and not exists(select 1 from public.nerocar_motoristas_reservas r where r.user_id=uid)
 and exists(select 1 from public.passengers p where p.user_id=uid and not coalesce(p.is_blocked,false)) then
  select id into src from nerocar_games_private.members where user_id=uid;
  if src is null then src:=gen_random_uuid();end if;
 end if;
 if src is null then return null;end if;
 insert into nerocar_games_private.members(id,user_id) values(src,uid) on conflict(user_id) do nothing;
 select id into result from nerocar_games_private.members where user_id=uid;
 return result;
end
$function$;
CREATE OR REPLACE FUNCTION nerocar_games_private.player(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',g.id,'name',coalesce(p.nickname,'Jogador'),'avatar',coalesce(p.avatar,1),'nickname',p.nickname,'role',nerocar_games_private.member_role(g.id))
 from nerocar_games_private.members g left join nerocar_games_private.players p on p.driver_id=g.id where g.id=p_id
$function$;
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
  current_match:=jsonb_build_object('id',m.id,'status',m.status,'game',m.game,'game_state',nerocar_games_private.arcade_view(m.game,m.game_state,case when m.x_id=me then 'X' else 'O' end,m.turn),'board',m.board,'turn',m.turn,'x',nerocar_games_private.player(m.x_id),'o',nerocar_games_private.player(m.o_id),'winner',m.winner,'reason',m.finished_reason,'winning_line',m.winning_line,'paused',m.status='playing' and not nerocar_games_private.ready(other_id),'created_at',m.created_at);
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
$function$;
CREATE OR REPLACE FUNCTION nerocar_games_private.set_nickname(p_nickname text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid; v text;
begin
 me:=nerocar_games_private.member_for_auth();
 if me is null then
  return pg_catalog.jsonb_build_object('ok',false,'message','Disponível para motoristas e passageiros cadastrados e habilitados.');
 end if;
 v := pg_catalog.regexp_replace(pg_catalog.btrim(normalize(p_nickname, NFC)), ' +', ' ', 'g');
 if v is null or pg_catalog.char_length(v) not between 2 and 20 or v !~ '^[[:alnum:] _-]+$' or v !~ '[[:alnum:]]' then
  return pg_catalog.jsonb_build_object('ok',false,'message','Use de 2 a 20 caracteres: letras, números, espaços, hífen ou sublinhado.');
 end if;
 perform pg_catalog.pg_advisory_xact_lock(783492,120);
 if not nerocar_games_private.eligible(me) then
  return pg_catalog.jsonb_build_object('ok',false,'blocked',true,'message','Jogo pausado. Priorize as corridas e volte quando estiver disponível.');
 end if;
 insert into nerocar_games_private.players(driver_id,nickname) values(me,v)
 on conflict(driver_id) do update set nickname=excluded.nickname;
 return nerocar_games_private.command('ranking',null,null,null);
end
$function$;
CREATE OR REPLACE FUNCTION nerocar_chat_private.command(p_action text, p_id uuid, p_kind text, p_body text, p_mime text, p_media text, p_lat numeric, p_lon numeric, p_reply uuid, p_before timestamp with time zone, p_emoji text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); member uuid; player jsonb; me text; a boolean:=false; m nerocar_chat_private.messages%rowtype; v bytea; sz int; max_bytes int; exp timestamptz; sent timestamptz; result jsonb;
begin
 if u is null then raise exception 'Sessão inválida.';end if;
 select exists(select 1 from public.admins x where x.user_id=u and x.nivel='super_admin' and x.ativo and not x.alterar_senha) into a;
 if p_action in ('admin_list','review','admin_media') then
  if not a then raise exception 'Acesso exclusivo do Super ADM.';end if;
 else
  member:=nerocar_games_private.member_for_auth();
  if member is null or coalesce(nerocar_games_private.member_role(member),'') not in ('official','reserve') or not nerocar_games_private.eligible(member) then raise exception 'Chat disponível apenas para motoristas habilitados e sem corrida em andamento.';end if;
  player:=nerocar_games_private.player(member);me:=player->>'nickname';
  if coalesce(me,'')='' then raise exception 'Defina seu apelido no Nerocar Games.';end if;
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(nerocar_chat_private.pack(q,u,false) order by q.created_at),'[]'::jsonb) into result from (select * from nerocar_chat_private.messages where expires_at>now() and (p_before is null or created_at<p_before) order by created_at desc limit 60) q;
  return jsonb_build_object('rows',result,'clear_at',nerocar_chat_private.next_clear(now()),'server_now',now());
 elsif p_action='admin_list' then
  select coalesce(jsonb_agg(nerocar_chat_private.pack(q,u,true) order by q.deleted_at desc),'[]'::jsonb) into result from (select * from nerocar_chat_private.messages where expires_at>now() and deleted_at is not null order by deleted_at desc limit 200) q;
  return jsonb_build_object('rows',result,'clear_at',nerocar_chat_private.next_clear(now()));
 elsif p_action='send' then
  perform pg_advisory_xact_lock(hashtextextended(u::text,429920));
  if (select count(*) from nerocar_chat_private.messages where sender=u and created_at>now()-interval '1 minute')>=10 then raise exception 'Aguarde um momento antes de enviar outra mensagem.';end if;
  if coalesce(length(p_body),0)>1000 then raise exception 'Mensagem de até 1000 caracteres.';end if;
  if p_kind not in ('text','location','photo','audio','video') or p_kind is null then raise exception 'Tipo inválido.';end if;
  if p_kind='text' and coalesce(btrim(p_body),'')='' then raise exception 'Digite uma mensagem.';end if;
  if p_kind='location' and (p_lat is null or p_lon is null or not(p_lat between -90 and 90 and p_lon between -180 and 180)) then raise exception 'Localização inválida.';end if;
  if p_reply is not null and not exists(select 1 from nerocar_chat_private.messages where id=p_reply and expires_at>now() and (deleted_at is null or verdict='injusta')) then raise exception 'A mensagem respondida já não está disponível.';end if;
  if p_kind in ('photo','audio','video') then
   max_bytes:=case p_kind when 'photo' then 524288 when 'audio' then 2097152 else 4194304 end;
   if p_media is null or length(p_media)>((max_bytes+2)/3)*4+4 or p_media !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Arquivo inválido ou muito grande.';end if;
   v:=decode(p_media,'base64');sz:=octet_length(v);
   if sz<16 or sz>max_bytes then raise exception 'Arquivo inválido ou muito grande.';end if;
   if not (
    (p_kind='photo' and p_mime='image/jpeg' and substring(v from 1 for 3)=decode('ffd8ff','hex') and substring(v from sz-1 for 2)=decode('ffd9','hex')) or
    (p_kind in ('audio','video') and p_mime in ('audio/webm','video/webm') and substring(v from 1 for 4)=decode('1a45dfa3','hex') and p_mime like p_kind||'/%') or
    (p_kind in ('audio','video') and p_mime in ('audio/mp4','video/mp4') and substring(v from 5 for 4)=convert_to('ftyp','UTF8') and p_mime like p_kind||'/%') or
    (p_kind='audio' and p_mime='audio/ogg' and substring(v from 1 for 4)=convert_to('OggS','UTF8')) or
    (p_kind='audio' and p_mime='audio/mpeg' and (substring(v from 1 for 3)=convert_to('ID3','UTF8') or (get_byte(v,0)=255 and (get_byte(v,1)&224)=224))) or
    (p_kind='audio' and p_mime='audio/wav' and substring(v from 1 for 4)=convert_to('RIFF','UTF8') and substring(v from 9 for 4)=convert_to('WAVE','UTF8'))
   ) then raise exception 'Formato de mídia não aceito.';end if;
   if coalesce((select sum(media_bytes) from nerocar_chat_private.messages where sender=u and expires_at>now()),0)+sz>16777216 then raise exception 'Limite diário de mídias de 16 MB atingido.';end if;
   perform pg_advisory_xact_lock(429922::bigint);
   if coalesce((select sum(media_bytes) from nerocar_chat_private.messages where expires_at>now()),0)+sz>67108864 then raise exception 'Limite diário de mídias do chat atingido. Mensagens de texto continuam disponíveis.';end if;
  else p_mime:=null;p_media:=null;sz:=null;end if;
  sent:=clock_timestamp();exp:=least(nerocar_chat_private.next_clear(sent),sent+interval '24 hours');
  insert into nerocar_chat_private.messages(sender,sender_name,member_id,avatar,kind,body,mime,media_bytes,lat,lon,reply_id,created_at,expires_at)
  values(u,me,member,coalesce((player->>'avatar')::int,1),p_kind,btrim(coalesce(p_body,'')),p_mime,sz,case when p_kind='location' then p_lat end,case when p_kind='location' then p_lon end,p_reply,sent,exp) returning * into m;
  if v is not null then insert into nerocar_chat_private.media values(m.id,v);end if;
  return jsonb_build_object('ok',true,'id',m.id);
 end if;
 if p_id is null then raise exception 'Mensagem inválida.';end if;
 select * into m from nerocar_chat_private.messages where id=p_id and expires_at>now() for update;
 if not found then raise exception 'A mensagem expirou.';end if;
 if p_action in ('media','admin_media') then
  if p_action='admin_media' and m.deleted_at is null then raise exception 'Mensagem não está em revisão.';end if;
  if p_action='media' and m.deleted_at is not null and m.verdict is distinct from 'injusta' then raise exception 'Mensagem excluída.';end if;
  select content into v from nerocar_chat_private.media where message_id=m.id;
  if v is null then raise exception 'Mídia não disponível.';end if;
  return jsonb_build_object('mime',m.mime,'data',replace(encode(v,'base64'),E'\n',''));
 elsif p_action='delete' then
  if m.deleted_at is not null then raise exception 'Mensagem já excluída ou julgada pelo Super ADM.';end if;
  if m.sender<>u and coalesce(length(btrim(p_body)),0)<3 then raise exception 'Informe o motivo da exclusão.';end if;
  if length(coalesce(p_body,''))>180 then raise exception 'Motivo de até 180 caracteres.';end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,429921));
  if (select count(*) from nerocar_chat_private.messages where deleted_by=u and deleted_at>now()-interval '1 minute')>=6 then raise exception 'Aguarde um momento antes de excluir outra mensagem.';end if;
  update nerocar_chat_private.messages set deleted_at=clock_timestamp(),deleted_by=u,deleted_name=me,delete_reason=coalesce(nullif(btrim(p_body),''),'Exclusão pelo autor') where id=m.id;
 elsif p_action='appeal' then
  if m.sender<>u or m.deleted_by=u or m.deleted_at is null or m.verdict is not null then raise exception 'Esta exclusão não pode ser contestada.';end if;
  update nerocar_chat_private.messages set appealed_at=coalesce(appealed_at,clock_timestamp()) where id=m.id;
 elsif p_action='review' then
  if m.deleted_at is null or m.verdict is not null or p_kind not in ('justa','injusta') or p_kind is null then raise exception 'Exclusão já julgada ou inválida.';end if;
  if coalesce(length(p_body),0)>500 then raise exception 'Observação de até 500 caracteres.';end if;
  update nerocar_chat_private.messages set verdict=p_kind,reviewed_at=clock_timestamp(),review_note=btrim(coalesce(p_body,'')) where id=m.id;
 elsif p_action='react' then
  if m.deleted_at is not null and m.verdict is distinct from 'injusta' then raise exception 'Mensagem excluída.';end if;
  if p_emoji not in ('👍','😂','❤️','🔥','👏') or p_emoji is null then raise exception 'Reação inválida.';end if;
  if exists(select 1 from nerocar_chat_private.reactions where message_id=m.id and user_id=u and emoji=p_emoji) then delete from nerocar_chat_private.reactions where message_id=m.id and user_id=u;
  else insert into nerocar_chat_private.reactions values(m.id,u,p_emoji) on conflict(message_id,user_id) do update set emoji=excluded.emoji;end if;
 else raise exception 'Ação inválida.';end if;
 return jsonb_build_object('ok',true);
end
$function$;
CREATE OR REPLACE FUNCTION nerocar_chat_private.people(p_search text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); me uuid; result jsonb;
begin
 if u is null then raise exception 'Sessão inválida.';end if;
 me:=nerocar_games_private.member_for_auth();
 if me is null or coalesce(nerocar_games_private.member_role(me),'') not in ('official','reserve') or not nerocar_games_private.eligible(me) or not exists(select 1 from nerocar_games_private.players p where p.driver_id=me and p.nickname is not null) then raise exception 'Chat indisponível.';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.driver_id,'name',q.nickname,'avatar',q.avatar,'online',q.online) order by q.online desc,lower(q.nickname),q.driver_id),'[]'::jsonb) into result
 from (select p.driver_id,p.nickname,p.avatar,nerocar_games_private.ready(p.driver_id) online from nerocar_games_private.players p
 where p.driver_id<>me and p.nickname is not null and nerocar_games_private.member_role(p.driver_id) in ('official','reserve')
 and (coalesce(btrim(p_search),'')='' or strpos(lower(p.nickname),lower(left(btrim(p_search),40)))>0)
 order by online desc,lower(p.nickname),p.driver_id limit 100) q;
 return result;
end $function$;
CREATE OR REPLACE FUNCTION nerocar_chat_private.send_marked(p_mentions uuid[], p_kind text, p_body text, p_mime text, p_media text, p_lat numeric, p_lon numeric, p_reply uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); me uuid; tags jsonb; n integer; r jsonb;
begin
 if u is null then raise exception 'Sessão inválida.';end if;
 me:=nerocar_games_private.member_for_auth();
 if me is null or coalesce(nerocar_games_private.member_role(me),'') not in ('official','reserve') or not nerocar_games_private.eligible(me) then raise exception 'Chat indisponível.';end if;
 if coalesce(cardinality(p_mentions),0) not between 1 and 5 then raise exception 'Selecione de 1 a 5 motoristas.';end if;
 select count(distinct x),coalesce(jsonb_agg(jsonb_build_object('id',p.driver_id,'name',p.nickname) order by ord),'[]'::jsonb) into n,tags
 from unnest(p_mentions) with ordinality t(x,ord) join nerocar_games_private.players p on p.driver_id=t.x
 where p.driver_id<>me and p.nickname is not null and nerocar_games_private.member_role(p.driver_id) in ('official','reserve');
 if n<>cardinality(p_mentions) then raise exception 'Uma das pessoas marcadas não está mais disponível. Escolha novamente.';end if;
 if p_kind='text' and coalesce(btrim(p_body),'')='' then
  select string_agg('@'||(j.value->>'name'),' ' order by j.ord) into p_body from jsonb_array_elements(tags) with ordinality j(value,ord);
 end if;
 r:=nerocar_chat_private.command('send',null,p_kind,p_body,p_mime,p_media,p_lat,p_lon,p_reply,null,null);
 update nerocar_chat_private.messages set mentions=tags where id=(r->>'id')::uuid and sender=u;
 return r;
end $function$;create function nerocar_games_private.people(p_search text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; result jsonb;
begin
 if auth.uid() is null then raise exception 'Sessão inválida.';end if;
 me:=nerocar_games_private.member_for_auth();
 if me is null or not nerocar_games_private.eligible(me) or not exists(select 1 from nerocar_games_private.players p where p.driver_id=me and p.nickname is not null) then raise exception 'Sala indisponível.';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.driver_id,'name',q.nickname,'avatar',q.avatar,'online',q.online,'role',q.role) order by q.online desc,lower(q.nickname),q.driver_id),'[]'::jsonb) into result
 from (select p.driver_id,p.nickname,p.avatar,nerocar_games_private.ready(p.driver_id) online,nerocar_games_private.member_role(p.driver_id) role from nerocar_games_private.players p
 where p.driver_id<>me and p.nickname is not null and nerocar_games_private.member_role(p.driver_id) is not null and (coalesce(btrim(p_search),'')='' or strpos(lower(p.nickname),lower(left(btrim(p_search),40)))>0)
 order by online desc,lower(p.nickname),p.driver_id limit 100) q;
 return result;
end $$;
revoke all on function nerocar_games_private.people(text) from public,anon,authenticated;
grant execute on function nerocar_games_private.people(text) to authenticated;
create function public.nerocar_games_people(p_search text default '') returns jsonb language sql set search_path='' as $$select nerocar_games_private.people(p_search)$$;
revoke all on function public.nerocar_games_people(text) from public,anon,authenticated;
grant execute on function public.nerocar_games_people(text) to authenticated;

commit;