-- Baús Nerocar: contagem independente, somente repasses efetivamente creditados.
create schema if not exists nerocar_baus_private;
revoke all on schema nerocar_baus_private from public, anon, authenticated;
grant usage on schema nerocar_baus_private to authenticated;

create table if not exists nerocar_baus_private.conquistas (
  repasse_id uuid primary key,
  motorista_id uuid not null,
  mes date not null check (extract(day from mes)=1),
  confirmado_em timestamptz not null
);
alter table nerocar_baus_private.conquistas enable row level security;
revoke all on nerocar_baus_private.conquistas from public, anon, authenticated;
create index if not exists nr_baus_motorista_mes_idx on nerocar_baus_private.conquistas(motorista_id,mes);
create index if not exists nr_baus_mes_motorista_idx on nerocar_baus_private.conquistas(mes,motorista_id);

-- A origem é o crédito efetivo de cada repasse, não o número de pontos ou ajustes de ranking.
create or replace function nerocar_baus_private.registrar_credito()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into nerocar_baus_private.conquistas(repasse_id,motorista_id,mes,confirmado_em)
  select r.id,r.remetente_id,public.nerocar_mes_repasse(r.confirmado_em),r.confirmado_em
  from public.nerocar_repasses r
  where r.id=new.repasse_id and r.remetente_id=new.motorista_id
    and r.status='completed' and r.confirmado_em is not null
    and (r.reserva_executor_id is not null or (r.motorista_id is not null and r.motorista_id<>r.remetente_id))
  on conflict(repasse_id) do nothing;
  return new;
end $$;
revoke all on function nerocar_baus_private.registrar_credito() from public, anon, authenticated;
create trigger nr_baus_registrar_credito after insert on public.nerocar_repasse_pontos
for each row execute function nerocar_baus_private.registrar_credito();

-- Reaproveita os repasses confirmados existentes sem modificar os dados originais.
insert into nerocar_baus_private.conquistas(repasse_id,motorista_id,mes,confirmado_em)
select distinct r.id,r.remetente_id,public.nerocar_mes_repasse(r.confirmado_em),r.confirmado_em
from public.nerocar_repasses r join public.nerocar_repasse_pontos p on p.repasse_id=r.id and p.motorista_id=r.remetente_id
where r.status='completed' and r.confirmado_em is not null
and (r.reserva_executor_id is not null or (r.motorista_id is not null and r.motorista_id<>r.remetente_id))
on conflict(repasse_id) do nothing;

create or replace function nerocar_baus_private.nivel(n bigint)
returns text language sql immutable set search_path='' as $$
select case when n>=300 then 'rei' when n>=150 then 'ouro' when n>=100 then 'prata' when n>=80 then 'bronze' when n>=50 then 'platina' when n>=10 then 'junior' else 'novato' end
$$;
revoke all on function nerocar_baus_private.nivel(bigint) from public, anon, authenticated;

create or replace function nerocar_baus_private.perfil(p_motorista uuid)
returns jsonb language sql stable set search_path='' as $$
with meses as (select mes,count(*) as total from nerocar_baus_private.conquistas where motorista_id=p_motorista group by mes),
atual as (select public.nerocar_mes_repasse(now()) as mes),
contagem as (
select coalesce((select total from meses where meses.mes=atual.mes),0) corrente,
coalesce((select total from meses where meses.mes=(atual.mes-interval '1 month')::date),0) anterior,
atual.mes as mes_corrente, (atual.mes-interval '1 month')::date as mes_anterior
from atual)
select jsonb_build_object('current_count',corrente,'current_level',nerocar_baus_private.nivel(corrente),
'profile_level',nerocar_baus_private.nivel(anterior),'profile_month',mes_anterior,'current_month',mes_corrente,
'king',exists(select 1 from meses where total>=300),
'history',coalesce((select jsonb_agg(jsonb_build_object('month',mes,'count',total,'level',nerocar_baus_private.nivel(total)) order by mes desc) from meses where mes<mes_corrente),'[]'::jsonb))
from contagem
$$;
revoke all on function nerocar_baus_private.perfil(uuid) from public, anon, authenticated;

create or replace function nerocar_baus_private.motorista_api()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_id uuid; v_mes date:=public.nerocar_mes_repasse(now()); v_top jsonb;
begin
  select d.id into v_id from public.drivers d where d.user_id=auth.uid() and d.approved is true and d.rejected is not true;
  if auth.uid() is null or v_id is null then return '{}'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name',name,'count',total,'level',nerocar_baus_private.nivel(total),'me',id=v_id) order by total desc,id),'[]'::jsonb) into v_top
  from (select d.id,d.name,count(*) total from nerocar_baus_private.conquistas c join public.drivers d on d.id=c.motorista_id
  where c.mes=v_mes and d.approved is true and d.active is true and d.rejected is not true
  group by d.id,d.name order by total desc,d.id limit 10) top10;
  return nerocar_baus_private.perfil(v_id)||jsonb_build_object('ranking',v_top);
end $$;
revoke all on function nerocar_baus_private.motorista_api() from public, anon, authenticated;
grant execute on function nerocar_baus_private.motorista_api() to authenticated;

-- Passageiros recebem exclusivamente o distintivo do motorista da própria corrida.
create or replace function nerocar_baus_private.passageiro_api(p_ride uuid,p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
select coalesce((select jsonb_build_object('profile_level',p->>'profile_level','king',(p->>'king')::boolean,'profile_month',p->>'profile_month')
from public.rides r cross join lateral (select nerocar_baus_private.perfil(r.driver_id) p) x
where auth.uid() is not null and r.passenger_user_id=auth.uid() and r.id=p_ride and r.passenger_token=p_token and r.driver_id is not null and r.status in ('accepted','completed')),'{}'::jsonb)
$$;
revoke all on function nerocar_baus_private.passageiro_api(uuid,text) from public, anon, authenticated;
grant execute on function nerocar_baus_private.passageiro_api(uuid,text) to authenticated;

create or replace function public.nerocar_baus_motorista() returns jsonb
language sql stable security invoker set search_path='' as $$ select nerocar_baus_private.motorista_api() $$;
revoke all on function public.nerocar_baus_motorista() from public, anon, authenticated;
grant execute on function public.nerocar_baus_motorista() to authenticated;
create or replace function public.nerocar_baus_passageiro(p_ride uuid,p_token text) returns jsonb
language sql stable security invoker set search_path='' as $$ select nerocar_baus_private.passageiro_api(p_ride,p_token) $$;
revoke all on function public.nerocar_baus_passageiro(uuid,text) from public, anon, authenticated;
grant execute on function public.nerocar_baus_passageiro(uuid,text) to authenticated;
notify pgrst,'reload schema';
