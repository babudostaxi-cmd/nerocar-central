begin;
alter table nerocar_games_private.matches add column game text not null default 'velha' check(game in ('velha','damas','domino','conecta4')), add column game_state jsonb not null default '{}'::jsonb;
create function nerocar_games_private.arcade_initial(g text) returns jsonb language plpgsql volatile set search_path='' as $$
declare b text:=''; r integer;c integer; tiles integer[];
begin
 if g='conecta4' then return jsonb_build_object('board',repeat('-',42)); end if;
 if g='damas' then
  for r in 0..7 loop for c in 0..7 loop b:=b||case when (r+c)%2=1 and r<3 then 'o' when (r+c)%2=1 and r>4 then 'x' else '-' end;end loop;end loop;
  return jsonb_build_object('board',b,'forced',0,'quiet',0);
 end if;
 if g='domino' then
  select array_agg(u.a*7+v.n order by random()) into tiles from generate_series(0,6) u(a) cross join generate_series(0,6) v(n) where u.a<=v.n;
  return jsonb_build_object('x',to_jsonb(tiles[1:7]),'o',to_jsonb(tiles[8:14]),'pile',to_jsonb(tiles[15:28]),'chain','[]'::jsonb,'left',-1,'right',-1,'passes',0);
 end if;
 return '{}'::jsonb;
end $$;
create function nerocar_games_private.damas_moves(b text,mark text,forced integer default 0) returns integer[] language plpgsql immutable set search_path='' as $$
declare i integer;r integer;c integer;dr integer;dc integer;j integer;k integer;nr integer;nc integer;piece text;other text;caps integer[]:='{}';steps integer[]:='{}';
begin
 other:=case when mark='X' then 'o' else 'x' end;
 for i in 1..64 loop
  if forced<>0 and forced<>i then continue;end if;
  piece:=substr(b,i,1);if lower(piece)<>lower(mark) then continue;end if;
  r:=(i-1)/8;c:=(i-1)%8;
  foreach dr in array array[-1,1] loop foreach dc in array array[-1,1] loop
   nr:=r+dr;nc:=c+dc;if nr not between 0 and 7 or nc not between 0 and 7 then continue;end if;
   j:=nr*8+nc+1;
   if substr(b,j,1)='-' then
    if forced=0 and (piece=upper(piece) or (mark='X' and dr=-1) or (mark='O' and dr=1)) then steps:=array_append(steps,i*100+j);end if;
   elsif lower(substr(b,j,1))=other and r+2*dr between 0 and 7 and c+2*dc between 0 and 7 then
    k:=(r+2*dr)*8+c+2*dc+1;if substr(b,k,1)='-' then caps:=array_append(caps,i*100+k);end if;
   end if;
  end loop;end loop;
 end loop;
 return case when cardinality(caps)>0 or forced<>0 then caps else steps end;
end $$;
create function nerocar_games_private.arcade_view(g text,s jsonb,mark text,turn text) returns jsonb language plpgsql stable set search_path='' as $$
declare hand jsonb; rival jsonb; moves integer[];
begin
 if g='domino' then
  hand:=s->lower(mark);rival:=s->(case when mark='X' then 'o' else 'x' end);
  return jsonb_build_object('hand',hand,'other_count',jsonb_array_length(rival),'pile_count',jsonb_array_length(s->'pile'),'chain',s->'chain','left',s->'left','right',s->'right');
 elsif g='damas' then
  moves:=case when mark=turn then nerocar_games_private.damas_moves(s->>'board',mark,coalesce((s->>'forced')::int,0)) else '{}'::integer[] end;
  return s||jsonb_build_object('legal',to_jsonb(moves));
 else return s;
 end if;
end $$;
create function nerocar_games_private.arcade_move(g text,s jsonb,mark text,p integer) returns jsonb language plpgsql set search_path='' as $$
declare b text;other text:=case when mark='X' then 'O' else 'X' end; nextmark text:=other; result text:=null; r integer;c integer;i integer;j integer;k integer;dr integer;dc integer;cnt integer;z integer;rr integer;cc integer;piece text;captured boolean;forced integer:=0;quiet integer; legal integer[];h integer[];oh integer[];pile integer[]; chain integer[];tile integer;a integer;v integer;side integer;le integer;ri integer;canplay boolean;passes integer;score1 integer;score2 integer;win integer[]:='{}';
begin
 if p is null then return jsonb_build_object('ok',false,'message','Jogada inválida.');end if;
 if g='conecta4' then
  b:=s->>'board';if p not between 1 and 7 then return jsonb_build_object('ok',false,'message','Escolha uma coluna.');end if;
  c:=p-1;for r in reverse 5..0 loop if substr(b,r*7+c+1,1)='-' then i:=r*7+c+1;exit;end if;end loop;
  if i is null then return jsonb_build_object('ok',false,'message','Coluna cheia.');end if;
  r:=(i-1)/7;b:=overlay(b placing mark from i for 1);
  for k in 1..4 loop
   dr:=case when k=1 then 0 else 1 end;dc:=case when k=2 then 0 when k=4 then -1 else 1 end;cnt:=1;win:=array[i];
   foreach z in array array[-1,1] loop
    rr:=r+dr*z;cc:=c+dc*z;
    while rr between 0 and 5 and cc between 0 and 6 and substr(b,rr*7+cc+1,1)=mark loop cnt:=cnt+1;win:=array_append(win,rr*7+cc+1);rr:=rr+dr*z;cc:=cc+dc*z;end loop;
   end loop;
   if cnt>=4 then result:=mark;exit;end if;
  end loop;
  if result is null and strpos(b,'-')=0 then result:='draw';end if;
  s:=jsonb_build_object('board',b,'winning',case when result=mark then to_jsonb(win) else '[]'::jsonb end);
 elsif g='damas' then
  b:=s->>'board';legal:=nerocar_games_private.damas_moves(b,mark,coalesce((s->>'forced')::int,0));
  if not p=any(legal) then return jsonb_build_object('ok',false,'message','Jogada inválida. Capture quando possível.');end if;
  i:=p/100;j:=p%100;piece:=substr(b,i,1);r:=(i-1)/8;c:=(i-1)%8;rr:=(j-1)/8;cc:=(j-1)%8;
  captured:=abs(r-rr)=2;b:=overlay(b placing '-' from i for 1);b:=overlay(b placing piece from j for 1);
  if captured then k:=((r+rr)/2)*8+(c+cc)/2+1;b:=overlay(b placing '-' from k for 1);
   if cardinality(nerocar_games_private.damas_moves(b,mark,j))>0 then forced:=j;nextmark:=mark;end if;
  end if;
  quiet:=case when captured then 0 else coalesce((s->>'quiet')::int,0)+1 end;
  if forced=0 then
   if (mark='X' and rr=0) or (mark='O' and rr=7) then b:=overlay(b placing upper(piece) from j for 1);end if;
   if cardinality(nerocar_games_private.damas_moves(b,other,0))=0 then result:=mark;elsif quiet>=80 then result:='draw';end if;
  end if;
  s:=jsonb_build_object('board',b,'forced',forced,'quiet',quiet);
 elsif g='domino' then
  select coalesce(array_agg(value::int order by ord),'{}') into h from jsonb_array_elements_text(s->lower(mark)) with ordinality q(value,ord);
  select coalesce(array_agg(value::int order by ord),'{}') into oh from jsonb_array_elements_text(s->lower(other)) with ordinality q(value,ord);
  select coalesce(array_agg(value::int order by ord),'{}') into pile from jsonb_array_elements_text(s->'pile') with ordinality q(value,ord);
  select coalesce(array_agg(value::int order by ord),'{}') into chain from jsonb_array_elements_text(s->'chain') with ordinality q(value,ord);
  le:=(s->>'left')::int;ri:=(s->>'right')::int;passes:=coalesce((s->>'passes')::int,0);
  select exists(select 1 from unnest(h) t where le=-1 or t/7 in(le,ri) or t%7 in(le,ri)) into canplay;
  if p=1000 then
   if canplay or cardinality(pile)=0 then return jsonb_build_object('ok',false,'message','Compre somente se não houver peça jogável.');end if;
   h:=array_append(h,pile[1]);pile:=coalesce(pile[2:cardinality(pile)],'{}');nextmark:=mark;
  elsif p=1001 then
   if canplay or cardinality(pile)>0 then return jsonb_build_object('ok',false,'message','Você precisa jogar ou comprar.');end if;
   passes:=passes+1;
   if passes>=2 then select coalesce(sum(t/7+t%7),0) into score1 from unnest(h) t;select coalesce(sum(t/7+t%7),0) into score2 from unnest(oh) t;
    result:=case when score1<score2 then mark when score2<score1 then other else 'draw' end;
   end if;
  else
   if p not between 1 and 98 then return jsonb_build_object('ok',false,'message','Peça inválida.');end if;
   tile:=(p-1)/2;side:=(p-1)%2;
   if not tile=any(h) then return jsonb_build_object('ok',false,'message','Peça indisponível.');end if;
   a:=tile/7;v:=tile%7;
   if le=-1 then chain:=array[tile];le:=a;ri:=v;
   elsif side=0 and v=le then chain:=array_prepend(tile,chain);le:=a;
   elsif side=0 and a=le then chain:=array_prepend(v*7+a,chain);le:=v;
   elsif side=1 and a=ri then chain:=array_append(chain,tile);ri:=v;
   elsif side=1 and v=ri then chain:=array_append(chain,v*7+a);ri:=a;
   else return jsonb_build_object('ok',false,'message','Essa peça não encaixa nessa ponta.');end if;
   h:=array_remove(h,tile);passes:=0;if cardinality(h)=0 then result:=mark;end if;
  end if;
  s:=jsonb_set(s,array[lower(mark)],to_jsonb(h))||jsonb_build_object('pile',to_jsonb(pile),'chain',to_jsonb(chain),'left',le,'right',ri,'passes',passes);
 else return jsonb_build_object('ok',false,'message','Modalidade inválida.');end if;
 return jsonb_build_object('ok',true,'state',s,'turn',nextmark,'result',result);
end $$;
revoke all on function nerocar_games_private.arcade_initial(text),nerocar_games_private.damas_moves(text,text,integer),nerocar_games_private.arcade_view(text,jsonb,text,text),nerocar_games_private.arcade_move(text,jsonb,text,integer) from public,anon,authenticated;
create function nerocar_games_private.arcade_stats(p uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_object_agg(g.game,jsonb_build_object('games',g.games,'wins',g.wins,'draws',g.draws,'losses',g.losses,'points',g.wins*3+g.draws)),'{}'::jsonb) from (
 select m.game,count(*) games,count(*) filter(where m.winner=p) wins,count(*) filter(where m.winner is null) draws,count(*) filter(where m.winner is not null and m.winner<>p) losses
 from nerocar_games_private.matches m where m.status='finished' and p in(m.x_id,m.o_id) group by m.game) g
$$;
create function nerocar_games_private.arcade_rank() returns jsonb language sql stable set search_path='' as $$
 with r as (select m.game,m.x_id id,case when m.winner=m.x_id then 3 when m.winner is null then 1 else 0 end points from nerocar_games_private.matches m where status='finished'
 union all select m.game,m.o_id,case when m.winner=m.o_id then 3 when m.winner is null then 1 else 0 end from nerocar_games_private.matches m where status='finished'),
 t as (select game,id,count(*) games,sum(points) points,count(*) filter(where points=3) wins from r group by game,id),
 ranked as (select *,row_number() over(partition by game order by points desc,wins desc,games asc,id) pos from t)
 select coalesce(jsonb_object_agg(game,rows),'{}'::jsonb) from (select game,jsonb_agg(jsonb_build_object('player',nerocar_games_private.player(id),'games',games,'points',points,'wins',wins,'position',pos) order by pos) rows from ranked where pos<=20 group by game) x
$$;
revoke all on function nerocar_games_private.arcade_stats(uuid),nerocar_games_private.arcade_rank() from public,anon,authenticated;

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
 if auth.uid() is null or me is null then return jsonb_build_object('ok',false,'message','Disponível apenas para motoristas oficiais ou reservas aprovados.'); end if;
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
$function$
;
CREATE OR REPLACE FUNCTION nerocar_games_private.pending_matches(p_me uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'game',m.game,'board',m.board,'turn',m.turn,
 'x',nerocar_games_private.player(m.x_id),'o',nerocar_games_private.player(m.o_id),
 'locked',m.suspended_by=p_me,'since',m.suspended_at,
 'can_resume',nerocar_games_private.can_resume(m.id,p_me,case when m.x_id=p_me then m.o_id else m.x_id end),
 'can_resign',not exists(select 1 from nerocar_games_private.matches a where a.status in ('playing','invited') and p_me in(a.x_id,a.o_id)))
 order by (m.suspended_by=p_me) desc,m.suspended_at desc),'[]'::jsonb)
 from nerocar_games_private.matches m where m.status='suspended' and p_me in(m.x_id,m.o_id)
$function$
;
CREATE OR REPLACE FUNCTION nerocar_games_private.public_profile(p_target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 caller uuid;
 target_profile jsonb;
 stats jsonb;
begin
 if auth.uid() is null then
  return jsonb_build_object('ok',false,'message','Sessão inválida.');
 end if;
 select g.id into caller from nerocar_games_private.members g where g.user_id=auth.uid();
 if caller is null or not nerocar_games_private.eligible(caller)
  or not exists(select 1 from nerocar_games_private.players p where p.driver_id=caller and p.nickname is not null) then
  return jsonb_build_object('ok',false,'message','Perfil disponível apenas para jogadores autorizados do Nerocar Games.');
 end if;
 if p_target is null or nerocar_games_private.member_role(p_target) is null
  or not exists(select 1 from nerocar_games_private.players p where p.driver_id=p_target and p.nickname is not null) then
  return jsonb_build_object('ok',false,'message','Perfil não disponível.');
 end if;
 target_profile:=nerocar_games_private.player(p_target);
 select b.stats into stats from nerocar_games_private.medal_book() b where b.driver_id=p_target;
 stats:=coalesce(stats,nerocar_games_private.empty_medals())||nerocar_games_private.profile_progress(p_target)||jsonb_build_object('by_game',nerocar_games_private.arcade_stats(p_target));
 -- Exibe somente identidade do jogo e estatísticas esportivas, nunca dados cadastrais.
 return jsonb_build_object('ok',true,'player',jsonb_build_object(
  'id',target_profile->'id','name',target_profile->'name','avatar',target_profile->'avatar','role',target_profile->'role'
 ),'stats',stats);
end
$function$
;
commit;