-- Nova meta de Rei Nerocar: 300 repasses confirmados em um único mês.
-- Não havia nenhuma coroa conquistada pela regra anterior quando a meta foi alterada.
begin;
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

notify pgrst,'reload schema';
commit;
