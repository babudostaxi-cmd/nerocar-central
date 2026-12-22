begin;
create table nerocar_games_private.domino_group_seats (
 seat smallint primary key check(seat between 1 and 8),
 member_id uuid not null unique references nerocar_games_private.members(id) on delete cascade
);
create table nerocar_games_private.domino_group_matches (
 id uuid primary key default gen_random_uuid(), table_no smallint not null check(table_no in (1,2)),
 participants uuid[] not null check(cardinality(participants) between 2 and 4),
 accepted uuid[] not null default '{}',
 status text not null default 'invited' check(status in('invited','playing','paused','finished','cancelled')),
 state jsonb not null, turn_no integer not null default 1 check(turn_no between 1 and 4), winner uuid,
 created_at timestamptz not null default now(), finished_at timestamptz,
 clock_deadline timestamptz,clock_started timestamptz,clock_remaining integer not null default 40000,
 clock_elapsed bigint not null default 0,clock_revision integer not null default 0,clock_auto text,
 check(winner is null or winner=any(participants)),check(turn_no<=cardinality(participants))
);
create unique index ng_domino_group_active_table on nerocar_games_private.domino_group_matches(table_no) where status in('invited','playing','paused');
create index ng_domino_group_participants on nerocar_games_private.domino_group_matches using gin(participants);
alter table nerocar_games_private.domino_group_seats enable row level security;
alter table nerocar_games_private.domino_group_matches enable row level security;
revoke all on nerocar_games_private.domino_group_seats,nerocar_games_private.domino_group_matches from public,anon,authenticated;
create function nerocar_games_private.group_has_active(p uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from nerocar_games_private.domino_group_matches where status in('invited','playing','paused') and participants@>array[p])
$$;
create function nerocar_games_private.group_clock_trigger() returns trigger language plpgsql set search_path='' as $$
declare t timestamptz:=clock_timestamp(); changed boolean;
begin
 if tg_op='INSERT' then return new;end if;
 changed:=new.state is distinct from old.state or new.turn_no is distinct from old.turn_no or new.clock_revision is distinct from old.clock_revision;
 if old.status='playing' and old.clock_started is not null and (changed or new.status<>'playing') then new.clock_elapsed:=old.clock_elapsed+greatest(0,(extract(epoch from t-old.clock_started)*1000)::bigint);end if;
 if new.status='playing' and (old.status<>'playing' or old.clock_started is null or changed) then
  new.clock_started:=t;new.clock_remaining:=case when old.status='paused' then greatest(1000,old.clock_remaining) else 40000 end;
  new.clock_deadline:=t+new.clock_remaining*interval '1 millisecond';new.clock_revision:=old.clock_revision+1;
  if new.clock_auto is not null and new.clock_auto not like '%#'||new.clock_revision::text then new.clock_auto:=null;end if;
 elsif old.status='playing' and new.status<>'playing' then
  new.clock_remaining:=case when new.status='paused' then greatest(0,coalesce((extract(epoch from old.clock_deadline-t)*1000)::integer,40000)) else 0 end;
  new.clock_started:=null;new.clock_deadline:=null;new.clock_revision:=old.clock_revision+1;
 end if;
 return new;
end $$;
create trigger ng_domino_group_clock before update on nerocar_games_private.domino_group_matches for each row execute function nerocar_games_private.group_clock_trigger();
create function nerocar_games_private.group_initial(n int) returns jsonb language plpgsql volatile set search_path='' as $$
declare tiles int[]; hands jsonb:='[]'::jsonb;i int;
begin
 if n not between 2 and 4 then raise exception 'Número inválido de jogadores';end if;
 select array_agg(a*7+b order by random()) into tiles from generate_series(0,6) a cross join generate_series(0,6) b where a<=b;
 for i in 1..n loop hands:=hands||jsonb_build_array(to_jsonb(tiles[(i-1)*7+1:i*7]));end loop;
 return jsonb_build_object('hands',hands,'pile',to_jsonb(coalesce(tiles[n*7+1:28],'{}'::int[])),'chain','[]'::jsonb,'left',-1,'right',-1,'passes',0);
end $$;
create function nerocar_games_private.group_step(s jsonb,turn_no int,n int,p int) returns jsonb language plpgsql immutable set search_path='' as $$
declare h int[];pile int[];chain int[];le int;ri int;passes int;tile int;side int;a int;b int;canplay boolean;next_turn int:=turn_no%n+1;result int:=null;lowest int;score int;i int;ties int:=0;
begin
 if p is null or n not between 2 and 4 or turn_no not between 1 and n then return jsonb_build_object('ok',false,'message','Jogada inválida.');end if;
 select coalesce(array_agg(value::int order by ord),'{}') into h from jsonb_array_elements_text(s->'hands'->(turn_no-1)) with ordinality q(value,ord);
 select coalesce(array_agg(value::int order by ord),'{}') into pile from jsonb_array_elements_text(s->'pile') with ordinality q(value,ord);
 select coalesce(array_agg(value::int order by ord),'{}') into chain from jsonb_array_elements_text(s->'chain') with ordinality q(value,ord);
 le:=(s->>'left')::int;ri:=(s->>'right')::int;passes:=coalesce((s->>'passes')::int,0);
 select exists(select 1 from unnest(h) t where le=-1 or t/7 in(le,ri) or t%7 in(le,ri)) into canplay;
 if p=1000 then
  if canplay or cardinality(pile)=0 then return jsonb_build_object('ok',false,'message','Compre apenas quando não houver encaixe.');end if;
  h:=array_append(h,pile[1]);pile:=coalesce(pile[2:cardinality(pile)],'{}');next_turn:=turn_no;
 elsif p=1001 then
  if canplay or cardinality(pile)>0 then return jsonb_build_object('ok',false,'message','Primeiro jogue ou compre.');end if;
  passes:=passes+1;
  if passes>=n then
   for i in 1..n loop
    select coalesce(sum(v::int/7+v::int%7),0) into score from jsonb_array_elements_text(s->'hands'->(i-1)) v;
    if lowest is null or score<lowest then lowest:=score;result:=i;ties:=1;elsif score=lowest then ties:=ties+1;end if;
   end loop;
   if ties>1 then result:=0;end if;
  end if;
 else
  if p not between 1 and 98 then return jsonb_build_object('ok',false,'message','Pedra inválida.');end if;
  tile:=(p-1)/2;side:=(p-1)%2;
  if not tile=any(h) then return jsonb_build_object('ok',false,'message','Pedra indisponível.');end if;
  a:=tile/7;b:=tile%7;
  if le=-1 then chain:=array[tile];le:=a;ri:=b;
  elsif side=0 and b=le then chain:=array_prepend(tile,chain);le:=a;
  elsif side=0 and a=le then chain:=array_prepend(b*7+a,chain);le:=b;
  elsif side=1 and a=ri then chain:=array_append(chain,tile);ri:=b;
  elsif side=1 and b=ri then chain:=array_append(chain,b*7+a);ri:=a;
  else return jsonb_build_object('ok',false,'message','Essa pedra não encaixa nessa ponta.');end if;
  h:=array_remove(h,tile);passes:=0;if cardinality(h)=0 then result:=turn_no;end if;
 end if;
 s:=jsonb_set(s,array['hands',(turn_no-1)::text],to_jsonb(h))||jsonb_build_object('pile',to_jsonb(pile),'chain',to_jsonb(chain),'left',le,'right',ri,'passes',passes);
 return jsonb_build_object('ok',true,'state',s,'turn',next_turn,'result',result);
end $$;
create function nerocar_games_private.group_apply(g nerocar_games_private.domino_group_matches,r jsonb,automatic boolean) returns void language plpgsql set search_path='' as $$
declare result int:=(r->>'result')::int;
begin
 update nerocar_games_private.domino_group_matches set state=r->'state',turn_no=(r->>'turn')::int,
 status=case when result is not null then 'finished' else 'playing' end,
 winner=case when result>0 then g.participants[result] else null end,
 finished_at=case when result is not null then now() else null end,
 clock_revision=clock_revision+1,clock_auto=case when automatic then 'automatic#'||(clock_revision+1)::text else null end where id=g.id;
end $$;
create function nerocar_games_private.group_tick() returns void language plpgsql set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype;everyone boolean;s jsonb;r jsonb;le int;ri int;p int;i int;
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
 delete from nerocar_games_private.domino_group_seats s where not nerocar_games_private.ready(s.member_id) and not nerocar_games_private.group_has_active(s.member_id);
end $$;
create function nerocar_games_private.group_action(me uuid,action text,target uuid,cell int,revision int) returns jsonb language plpgsql set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype; seat_no int; tab int; pp uuid[];r jsonb;
begin
 select * into g from nerocar_games_private.domino_group_matches where status in('invited','playing','paused') and participants@>array[me] limit 1;
 if action in('group_sit','group_stand','group_start') then
  if g.id is not null then return jsonb_build_object('ok',false,'message','Você já tem uma partida de Dominó em grupo.');end if;
  if action='group_stand' then delete from nerocar_games_private.domino_group_seats where member_id=me;return jsonb_build_object('ok',true);end if;
  if nerocar_games_private.has_suspension_lock(me) or exists(select 1 from nerocar_games_private.matches where status in('invited','playing') and me in(x_id,o_id)) then return jsonb_build_object('ok',false,'message','Resolva a outra partida primeiro.');end if;
  if not exists(select 1 from nerocar_games_private.players where driver_id=me and nickname is not null) then return jsonb_build_object('ok',false,'message','Escolha seu apelido primeiro.');end if;
  if action='group_sit' then
   if cell is null or cell not between 1 and 8 or exists(select 1 from nerocar_games_private.domino_group_seats where seat=cell and member_id<>me) or exists(select 1 from nerocar_games_private.domino_group_matches where table_no=(cell-1)/4+1 and status in('invited','playing','paused')) then return jsonb_build_object('ok',false,'message','Cadeira indisponível.');end if;
   delete from nerocar_games_private.seats where driver_id=me;
   insert into nerocar_games_private.domino_group_seats(seat,member_id) values(cell,me) on conflict(member_id) do update set seat=excluded.seat;
  else
   select seat into seat_no from nerocar_games_private.domino_group_seats where member_id=me;
   if seat_no is null then return jsonb_build_object('ok',false,'message','Sente em uma mesa.');end if;
   tab:=(seat_no-1)/4+1;
   if exists(select 1 from nerocar_games_private.domino_group_matches where table_no=tab and status in('invited','playing','paused')) then return jsonb_build_object('ok',false,'message','Mesa ocupada.');end if;
   select array_agg(member_id order by seat) into pp from nerocar_games_private.domino_group_seats where (seat-1)/4+1=tab;
   if cardinality(pp)<2 or pp[1]<>me then return jsonb_build_object('ok',false,'message','O primeiro jogador da mesa pode convidar quando houver pelo menos dois.');end if;
   if exists(select 1 from unnest(pp) u where not nerocar_games_private.ready(u) or nerocar_games_private.group_has_active(u) or nerocar_games_private.has_suspension_lock(u) or exists(select 1 from nerocar_games_private.matches m where status in('invited','playing') and u in(m.x_id,m.o_id))) then return jsonb_build_object('ok',false,'message','Um jogador ficou indisponível.');end if;
   insert into nerocar_games_private.domino_group_matches(table_no,participants,accepted,state) values(tab,pp,array[me],nerocar_games_private.group_initial(cardinality(pp)));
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
end $$;
create function nerocar_games_private.group_rooms() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',t+6,'status',coalesce(g.status,'free'),'seats',(
 select jsonb_agg(jsonb_build_object('id',i,'player',nerocar_games_private.player(s.member_id),'ready',coalesce(nerocar_games_private.ready(s.member_id),false)) order by i)
 from generate_series((t-1)*4+1,t*4) i left join nerocar_games_private.domino_group_seats s on s.seat=i)) order by t),'[]'::jsonb)
 from generate_series(1,2) t left join nerocar_games_private.domino_group_matches g on g.table_no=t and g.status in('invited','playing','paused')
$$;
create function nerocar_games_private.group_payload(me uuid) returns jsonb language plpgsql volatile set search_path='' as $$
declare g nerocar_games_private.domino_group_matches%rowtype;pos int;players jsonb;ownseat int;
begin
 select seat into ownseat from nerocar_games_private.domino_group_seats where member_id=me;
 select * into g from nerocar_games_private.domino_group_matches where participants@>array[me] and (status in('invited','playing','paused') or (ownseat is not null and table_no=(ownseat-1)/4+1 and status in('finished','cancelled'))) order by (status in('invited','playing','paused')) desc,created_at desc limit 1;
 if not found then return null;end if;
 pos:=array_position(g.participants,me);
 select jsonb_agg(nerocar_games_private.player(u)||jsonb_build_object('slot',i,'accepted',u=any(g.accepted),'ready',nerocar_games_private.ready(u),'count',case when g.status='invited' then 7 else jsonb_array_length(g.state->'hands'->(i::int-1)) end) order by i) into players from unnest(g.participants) with ordinality p(u,i);
 return jsonb_build_object('id',g.id,'game','domino','status',g.status,'paused',g.status='paused','table',g.table_no+6,'players',players,'turn',g.turn_no,'my_slot',pos,'winner',g.winner,
 'accepted',me=any(g.accepted),'hand',case when g.status='invited' then '[]'::jsonb else g.state->'hands'->(pos-1) end,
 'chain',g.state->'chain','left',g.state->'left','right',g.state->'right','pile_count',jsonb_array_length(g.state->'pile'),
 'clock',jsonb_build_object('revision',g.clock_revision,'limit_ms',40000,'remaining_ms',case when g.status='playing' then greatest(0,(extract(epoch from g.clock_deadline-clock_timestamp())*1000)::bigint) else g.clock_remaining end,'elapsed_ms',g.clock_elapsed+case when g.status='playing' then greatest(0,(extract(epoch from clock_timestamp()-g.clock_started)*1000)::bigint) else 0 end,'auto',split_part(g.clock_auto,'#',1),'auto_revision',g.clock_revision,'running',g.status='playing'));
end $$;
revoke all on function nerocar_games_private.group_has_active(uuid),nerocar_games_private.group_clock_trigger(),nerocar_games_private.group_initial(integer),nerocar_games_private.group_step(jsonb,integer,integer,integer),nerocar_games_private.group_apply(nerocar_games_private.domino_group_matches,jsonb,boolean),nerocar_games_private.group_tick(),nerocar_games_private.group_action(uuid,text,uuid,integer,integer),nerocar_games_private.group_rooms(),nerocar_games_private.group_payload(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION nerocar_games_private.results()
 RETURNS TABLE(driver_id uuid, match_id uuid, finished_at timestamp with time zone, outcome text, points integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select m.x_id,m.id,m.finished_at,case when m.winner=m.x_id then 'win' when m.winner is null then 'draw' else 'loss' end,
 case when m.winner=m.x_id then 3 when m.winner is null then 1 else 0 end
 from nerocar_games_private.matches m where m.status='finished'
 union all
 select m.o_id,m.id,m.finished_at,case when m.winner=m.o_id then 'win' when m.winner is null then 'draw' else 'loss' end,
 case when m.winner=m.o_id then 3 when m.winner is null then 1 else 0 end
 from nerocar_games_private.matches m where m.status='finished'
 union all
 select u,g.id,g.finished_at,case when g.winner=u then 'win' when g.winner is null then 'draw' else 'loss' end,case when g.winner=u then 3 when g.winner is null then 1 else 0 end from nerocar_games_private.domino_group_matches g cross join lateral unnest(g.participants) u where g.status='finished'
$function$
;

create or replace function nerocar_games_private.arcade_stats(p uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_object_agg(g.game,jsonb_build_object('games',g.games,'wins',g.wins,'draws',g.draws,'losses',g.losses,'points',g.points)),'{}'::jsonb) from (
 select coalesce(m.game,'domino') game,count(*) games,count(*) filter(where r.outcome='win') wins,count(*) filter(where r.outcome='draw') draws,count(*) filter(where r.outcome='loss') losses,sum(r.points) points
 from nerocar_games_private.results() r left join nerocar_games_private.matches m on m.id=r.match_id where r.driver_id=p group by coalesce(m.game,'domino')) g
$$;;

CREATE OR REPLACE FUNCTION nerocar_games_private.arcade_rank()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with r as (select coalesce(m.game,'domino') game,r.driver_id id,r.points from nerocar_games_private.results() r left join nerocar_games_private.matches m on m.id=r.match_id),
 t as (select game,id,count(*) games,sum(points) points,count(*) filter(where points=3) wins from r group by game,id),
 ranked as (select *,row_number() over(partition by game order by points desc,wins desc,games asc,id) pos from t)
 select coalesce(jsonb_object_agg(game,rows),'{}'::jsonb) from (select game,jsonb_agg(jsonb_build_object('player',nerocar_games_private.player(id),'games',games,'points',points,'wins',wins,'position',pos) order by pos) rows from ranked where pos<=20 group by game) x
$function$
;

CREATE OR REPLACE FUNCTION nerocar_games_private.medal_book()
 RETURNS TABLE(driver_id uuid, stats jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with results as materialized (select * from nerocar_games_private.rated_results()),
 ordered as (
  select r.*,count(*) filter(where r.outcome='loss') over w as loss_group,count(*) filter(where r.outcome<>'win') over w as win_group
  from results r window w as (partition by r.driver_id order by r.finished_at,r.match_id rows unbounded preceding)
 ), groups as (
  select o.driver_id,o.loss_group,count(*) filter(where o.outcome<>'loss') as streak
  from ordered o group by o.driver_id,o.loss_group
 ), streaks as (
  select g.driver_id,max(g.streak) as best_streak,(array_agg(g.streak order by g.loss_group desc))[1] as current_streak
  from groups g group by g.driver_id
 ), win_groups as (
  select o.driver_id,o.win_group,count(*) filter(where o.outcome='win') as streak from ordered o group by o.driver_id,o.win_group
 ), win_streaks as (
  select w.driver_id,max(w.streak) as best_win_streak from win_groups w group by w.driver_id
 ), rivals as (
  select id,count(distinct other) as n from (
   select x_id id,o_id other from nerocar_games_private.matches where status='finished'
   union all select o_id,x_id from nerocar_games_private.matches where status='finished'
   union all select p,q from nerocar_games_private.domino_group_matches g cross join lateral unnest(g.participants) p cross join lateral unnest(g.participants) q where g.status='finished' and p<>q
  ) t group by id
 ), profile as (
  select r.driver_id,count(*) games,sum(r.points) points,count(*) filter(where r.outcome='win') wins,
  count(*) filter(where r.outcome='draw') draws,count(*) filter(where r.outcome='loss') losses,
  count(*) filter(where r.finished_at>=(date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')) month_games,
  coalesce(sum(r.points) filter(where r.finished_at>=(date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')),0) month_points,
  bool_or(r.game_no>=500 and nerocar_games_private.ovr(r.game_no,r.career_points)=100) nerocar_achieved,
  coalesce(max(rv.n),0) rivals
  from results r left join rivals rv on rv.id=r.driver_id group by r.driver_id
 ), monthly as (
  select r.driver_id,date_trunc('month',r.finished_at at time zone 'America/Sao_Paulo') as month,
   sum(r.points) as points,count(*) filter(where r.outcome='win') as wins,count(*) filter(where r.outcome='loss') as losses
  from results r where r.game_no>30 and r.finished_at<(date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
  group by r.driver_id,date_trunc('month',r.finished_at at time zone 'America/Sao_Paulo')
 ), ranked as (
  select m.*,dense_rank() over(partition by m.month order by m.points desc,m.wins desc,m.losses asc) as position from monthly m
 ), podium as (
  select r.driver_id,count(*) filter(where r.position=1) as titles,count(*) filter(where r.position=2) as seconds,count(*) filter(where r.position=3) as thirds,max(r.month) filter(where r.position=1) as last_title from ranked r group by r.driver_id
 )
 select p.driver_id,nerocar_games_private.progress_pack(p.games,p.points,p.month_games,p.month_points)||
 jsonb_build_object('best_streak',s.best_streak,'current_streak',s.current_streak,'best_win_streak',w.best_win_streak,
 'monthly_titles',coalesce(c.titles,0),'monthly_seconds',coalesce(c.seconds,0),'monthly_thirds',coalesce(c.thirds,0),
 'last_title',to_char(c.last_title,'MM/YYYY'),'wins',p.wins,'draws',p.draws,'losses',p.losses,'rivals',p.rivals,'nerocar_achieved',p.nerocar_achieved)
 from profile p join streaks s on s.driver_id=p.driver_id join win_streaks w on w.driver_id=p.driver_id left join podium c on c.driver_id=p.driver_id
$function$
;

CREATE OR REPLACE FUNCTION nerocar_games_private.online_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(pg_catalog.jsonb_agg(
  nerocar_games_private.player(p.driver_id)||pg_catalog.jsonb_build_object(
   'status',coalesce(m.status,g.status,case when nerocar_games_private.has_suspension_lock(p.driver_id) then 'suspended' else 'available' end),'table_id',case when s.seat is not null then (s.seat+1)/2 when gs.seat is not null then (gs.seat-1)/4+7 else null end)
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