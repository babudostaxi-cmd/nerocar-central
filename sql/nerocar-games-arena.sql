begin;
create table nerocar_games_private.match_reactions (
 match_id uuid not null references nerocar_games_private.matches(id) on delete cascade,
 sender_id uuid not null references nerocar_games_private.members(id) on delete cascade,
 code text not null check (code in ('gps','turbo','calma','recalculando','quase','respeita','boa','revanche')),
 sent_at timestamptz not null default now(),
 primary key (match_id,sender_id)
);
alter table nerocar_games_private.match_reactions enable row level security;
revoke all on nerocar_games_private.match_reactions from public,anon,authenticated;
create index ng_match_reactions_sender on nerocar_games_private.match_reactions(sender_id);

create function nerocar_games_private.arena(p_match uuid,p_reaction text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; m nerocar_games_private.matches%rowtype; other_id uuid; xs bigint; os bigint; ds bigint; reactions jsonb; accepted boolean:=true;
begin
 if auth.uid() is null then return jsonb_build_object('ok',false,'message','Entre na sua conta.'); end if;
 select id into me from nerocar_games_private.members where user_id=auth.uid();
 if me is null or not nerocar_games_private.eligible(me) then return jsonb_build_object('ok',false,'message','Sala indisponível.'); end if;
 select * into m from nerocar_games_private.matches where id=p_match and me in(x_id,o_id) and status in('invited','playing','finished');
 if not found then return jsonb_build_object('ok',false,'message','Partida indisponível.'); end if;
 other_id:=case when m.x_id=me then m.o_id else m.x_id end;
 if p_reaction is not null then
  if p_reaction not in ('gps','turbo','calma','recalculando','quase','respeita','boa','revanche') then return jsonb_build_object('ok',false,'message','Reação inválida.'); end if;
  if m.status not in ('playing','finished') or not nerocar_games_private.ready(me) or not nerocar_games_private.ready(other_id) or (m.status='finished' and m.finished_at<now()-interval '2 minutes') then
   return jsonb_build_object('ok',false,'message','Reações disponíveis durante a partida e logo após o resultado.');
  end if;
  insert into nerocar_games_private.match_reactions as r(match_id,sender_id,code,sent_at) values(m.id,me,p_reaction,clock_timestamp())
  on conflict(match_id,sender_id) do update set code=excluded.code,sent_at=excluded.sent_at
  where r.sent_at<=clock_timestamp()-interval '5 seconds';
  accepted:=found;
 end if;
 select count(*) filter(where winner=m.x_id),count(*) filter(where winner=m.o_id),count(*) filter(where winner is null)
 into xs,os,ds
 from nerocar_games_private.matches
 where game=m.game and status='finished' and ((x_id=m.x_id and o_id=m.o_id) or (x_id=m.o_id and o_id=m.x_id));
 select coalesce(jsonb_agg(jsonb_build_object('sender',r.sender_id,'code',r.code,'at',r.sent_at) order by r.sent_at),'[]'::jsonb)
 into reactions from nerocar_games_private.match_reactions r where r.match_id=m.id and r.sent_at>clock_timestamp()-interval '12 seconds';
 return jsonb_build_object('ok',true,'score',jsonb_build_object('x',xs,'o',os,'draws',ds),'reactions',reactions,'accepted',accepted);
end $$;
revoke all on function nerocar_games_private.arena(uuid,text) from public,anon,authenticated;
grant execute on function nerocar_games_private.arena(uuid,text) to authenticated;
create function public.nerocar_games_arena(p_match uuid,p_reaction text default null)
returns jsonb language sql security invoker set search_path='' as $$select nerocar_games_private.arena(p_match,p_reaction)$$;
revoke all on function public.nerocar_games_arena(uuid,text) from public,anon,authenticated;
grant execute on function public.nerocar_games_arena(uuid,text) to authenticated;
commit;