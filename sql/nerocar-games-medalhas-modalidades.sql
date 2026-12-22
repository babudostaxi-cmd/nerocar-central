begin;
create table nerocar_games_private.modality_medal_seen (
 member_id uuid not null references nerocar_games_private.members(id) on delete cascade,
 game text not null check (game in ('velha','damas','domino','conecta4')),
 threshold smallint not null check (threshold in (1,5,10,50,100)),
 seen_at timestamptz not null default now(),
 primary key(member_id,game,threshold)
);
alter table nerocar_games_private.modality_medal_seen enable row level security;
revoke all on nerocar_games_private.modality_medal_seen from public,anon,authenticated;
-- Existing achievements remain visible in every profile; do not replay old notifications on release.
insert into nerocar_games_private.modality_medal_seen(member_id,game,threshold)
select w.winner,w.game,t.threshold
from (select winner,game,count(*) wins from nerocar_games_private.matches where status='finished' and winner is not null group by winner,game) w
cross join (values(1),(5),(10),(50),(100)) t(threshold)
where w.wins>=t.threshold
on conflict do nothing;
create function nerocar_games_private.modality_medals(p_game text default null,p_threshold integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; stats jsonb; pending_medals jsonb;
begin
 if auth.uid() is null then return jsonb_build_object('ok',false,'message','Entre na sua conta.'); end if;
 select id into me from nerocar_games_private.members where user_id=auth.uid();
 if me is null or not nerocar_games_private.eligible(me) then return jsonb_build_object('ok',false,'message','Sala indisponível.'); end if;
 stats:=nerocar_games_private.arcade_stats(me);
 if p_game is not null or p_threshold is not null then
  if p_game is null or p_threshold is null or p_game not in('velha','damas','domino','conecta4') or p_threshold not in(1,5,10,50,100) or coalesce((stats->p_game->>'wins')::bigint,0)<p_threshold then
   return jsonb_build_object('ok',false,'message','Medalha não conquistada ou inválida.');
  end if;
  insert into nerocar_games_private.modality_medal_seen(member_id,game,threshold)
  values(me,p_game,p_threshold) on conflict do nothing;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('game',g.game,'threshold',t.threshold) order by g.game,t.threshold),'[]'::jsonb) into pending_medals
 from (values('velha'),('damas'),('domino'),('conecta4')) g(game)
 cross join (values(1),(5),(10),(50),(100)) t(threshold)
 where coalesce((stats->g.game->>'wins')::bigint,0)>=t.threshold
 and not exists(select 1 from nerocar_games_private.modality_medal_seen s where s.member_id=me and s.game=g.game and s.threshold=t.threshold);
 return jsonb_build_object('ok',true,'stats',stats,'pending',pending_medals);
end $$;
revoke all on function nerocar_games_private.modality_medals(text,integer) from public,anon,authenticated;
grant execute on function nerocar_games_private.modality_medals(text,integer) to authenticated;
create function public.nerocar_games_medalhas_modalidades(p_game text default null,p_threshold integer default null)
returns jsonb language sql security invoker set search_path='' as $$select nerocar_games_private.modality_medals(p_game,p_threshold)$$;
revoke all on function public.nerocar_games_medalhas_modalidades(text,integer) from public,anon,authenticated;
grant execute on function public.nerocar_games_medalhas_modalidades(text,integer) to authenticated;
commit;