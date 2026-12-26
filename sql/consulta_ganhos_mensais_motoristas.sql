-- Consulta mensal: mesmas regras de titularidade e contabilização do painel diário.
CREATE OR REPLACE FUNCTION nerocar_ganhos_private.meus_ganhos_mes(p_mes date, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_oficial uuid;
  v_tem_oficial boolean;
  v_reserva uuid;
  v_reserva_status text;
  v_hoje date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_mes date := pg_catalog.date_trunc('month',coalesce(p_mes,v_hoje)::timestamp)::date;
  v_fim_dia date;
  v_inicio timestamptz;
  v_fim timestamptz;
  v_resultado jsonb;
begin
  if v_uid is null then raise exception 'Sessão necessária' using errcode='42501'; end if;
  select exists (select 1 from public.drivers d where d.user_id=v_uid) into v_tem_oficial;
  select d.id into v_oficial
  from public.drivers d
  where d.user_id=v_uid and d.approved is true and d.rejected is not true and d.active is true;

  select r.id,r.status into v_reserva,v_reserva_status
  from public.nerocar_motoristas_reservas r where r.user_id=v_uid;

  -- Um reserva promovido pode consultar o próprio histórico pelo perfil oficial.
  if v_oficial is null and (v_tem_oficial or v_reserva_status is distinct from 'aprovado') then
    raise exception 'Motorista não autorizado' using errcode='42501';
  end if;
  if v_oficial is not null and v_reserva_status not in ('aprovado','promovido') then
    v_reserva := null;
  end if;
  if not pg_catalog.isfinite(v_mes) or v_mes > v_hoje or v_mes < date '2000-01-01'
      or p_offset is null or p_offset < 0 or p_offset > 100000 then
    raise exception 'Data ou página inválida' using errcode='22023';
  end if;
  v_fim_dia := least((v_mes + interval '1 month')::date,v_hoje+1);
  v_inicio := v_mes::timestamp at time zone 'America/Sao_Paulo';
  v_fim := v_fim_dia::timestamp at time zone 'America/Sao_Paulo';

  with normais as (
    select r.id, 'normal'::text as tipo, r.vehicle_type as modalidade,
           coalesce(r.completed_at, a.fim, r.created_at) as data_hora,
           case when r.completed_at is null and a.fim is null then 'solicitacao' else 'conclusao' end as fonte_data,
           r.fare::numeric as valor, 'confirmado'::text as situacao
    from public.rides r
    left join lateral (
      select max(t.finished_at) as fim from public.ride_dispatch_attempts t
      where t.ride_id=r.id and t.driver_id=r.driver_id and t.status='Concluída'
        and t.finished_at >= r.created_at
    ) a on r.completed_at is null
    where v_oficial is not null and r.driver_id=v_oficial and r.status='completed'
      and r.fare is not null and r.fare >= 0
  ), repasses as (
    select r.id, 'repasse'::text as tipo, r.modalidade as modalidade,
           r.finalizado_em as data_hora, 'conclusao'::text as fonte_data,
           r.valor_final::numeric as valor,
           case r.status when 'completed' then 'confirmado'
                         when 'awaiting_confirmation' then 'pendente'
                         else 'divergencia' end as situacao
    from public.nerocar_repasses r
    where ((v_oficial is not null and r.motorista_id=v_oficial and r.reserva_executor_id is null)
        or (v_reserva is not null and r.reserva_executor_id=v_reserva and r.motorista_id is null))
      and r.status in ('completed','awaiting_confirmation','disputed')
      and r.finalizado_em is not null and r.valor_final > 0
  ), particulares as (
    select c.id,'particular'::text as tipo,'particular'::text as modalidade,
      case when (c.criado_em at time zone 'America/Sao_Paulo')::date=c.dia then c.criado_em
           else c.dia::timestamp at time zone 'America/Sao_Paulo' end as data_hora,
      case when (c.criado_em at time zone 'America/Sao_Paulo')::date=c.dia then 'registro' else 'registro_sem_hora' end as fonte_data,
      c.valor::numeric as valor,'confirmado'::text as situacao
    from nerocar_ganhos_private.corridas_particulares c
    where c.user_id=v_uid and c.dia>=v_mes and c.dia<v_fim_dia and c.cancelado_em is null
  ), dados as materialized (
    select * from normais n where n.data_hora >= v_inicio and n.data_hora < v_fim
    union all
    select * from repasses r where r.data_hora >= v_inicio and r.data_hora < v_fim
    union all
    select * from particulares
  ), totais as (
    select coalesce(sum(valor) filter(where situacao='confirmado'),0) as confirmado,
      coalesce(sum(valor) filter(where situacao='confirmado' and tipo='normal'),0) as normal,
      coalesce(sum(valor) filter(where situacao='confirmado' and tipo='repasse'),0) as repasse,
      coalesce(sum(valor) filter(where tipo='particular'),0) as particular,
      coalesce(sum(valor) filter(where situacao='pendente'),0) as pendente,
      coalesce(sum(valor) filter(where situacao='divergencia'),0) as divergencia,
      count(*) filter(where situacao='confirmado') as quantidade_confirmada,
      count(*) filter(where situacao='confirmado' and tipo='normal') as quantidade_normal,
      count(*) filter(where situacao='confirmado' and tipo='repasse') as quantidade_repasse,
      count(*) filter(where tipo='particular') as quantidade_particular,
      count(*) filter(where situacao='pendente') as quantidade_pendente,
      count(*) filter(where situacao='divergencia') as quantidade_divergencia,
      count(*) filter(where fonte_data='solicitacao') as quantidade_data_estimada,
      count(*) as quantidade_registros
    from dados
  ), pagina as (
    select * from dados order by data_hora desc,tipo,id desc limit 50 offset p_offset
  )
  select jsonb_build_object('success',true,'mes',v_mes,'hoje',v_hoje,'fim_periodo',v_fim_dia-1,
    'totais',to_jsonb(t),'offset',p_offset,'limite',50,
    'itens',coalesce((select jsonb_agg(to_jsonb(p) order by p.data_hora desc,p.tipo,p.id desc) from pagina p),'[]'::jsonb)
  ) into v_resultado from totais t;
  return v_resultado;
end;
$function$;
CREATE OR REPLACE FUNCTION nerocar_ganhos_private.minhas_despesas_mes(p_mes date, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 u uuid:=nerocar_ganhos_private.autorizar_particular();
 hoje date:=(pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
 mes_consulta date:=pg_catalog.date_trunc('month',coalesce(p_mes,hoje)::timestamp)::date;
 fim_dia date;
 resultado jsonb;
begin
 if not pg_catalog.isfinite(mes_consulta) or mes_consulta>hoje or mes_consulta<date '2000-01-01'
    or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'Data ou página inválida' using errcode='22023'; end if;
 fim_dia:=least((mes_consulta+interval '1 month')::date,hoje+1);
 with dados as materialized (
  select d.id,d.categoria,d.descricao,d.valor,
    case when (d.criado_em at time zone 'America/Sao_Paulo')::date=d.dia then d.criado_em else d.dia::timestamp at time zone 'America/Sao_Paulo' end as data_hora,
    case when (d.criado_em at time zone 'America/Sao_Paulo')::date=d.dia then 'registro' else 'registro_sem_hora' end as fonte_data
  from nerocar_ganhos_private.despesas_motorista d where d.user_id=u and d.dia>=mes_consulta and d.dia<fim_dia and d.cancelado_em is null
 ), pagina as (
  select * from dados order by data_hora desc,id desc limit 50 offset p_offset
 ), totais as (
  select coalesce(sum(valor),0) as total,count(*) as quantidade from dados
 )
 select jsonb_build_object('total',t.total,'quantidade',t.quantidade,'offset',p_offset,
  'itens',coalesce((select jsonb_agg(to_jsonb(p) order by p.data_hora desc,p.id desc) from pagina p),'[]'::jsonb))
 into resultado from totais t;
 return resultado;
end;
$function$;
CREATE OR REPLACE FUNCTION public.nerocar_meus_ganhos_mensais(p_mes date,p_offset integer DEFAULT 0,p_offset_despesas integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE receitas jsonb; despesas jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária' USING errcode='42501'; END IF;
 receitas:=nerocar_ganhos_private.meus_ganhos_mes(p_mes,p_offset);
 despesas:=nerocar_ganhos_private.minhas_despesas_mes(p_mes,p_offset_despesas);
 RETURN receitas || jsonb_build_object('despesas',despesas,'saldo',(receitas->'totais'->>'confirmado')::numeric-(despesas->>'total')::numeric);
END;
$function$;
REVOKE ALL ON FUNCTION nerocar_ganhos_private.meus_ganhos_mes(date,integer), nerocar_ganhos_private.minhas_despesas_mes(date,integer), public.nerocar_meus_ganhos_mensais(date,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nerocar_ganhos_private.meus_ganhos_mes(date,integer), nerocar_ganhos_private.minhas_despesas_mes(date,integer), public.nerocar_meus_ganhos_mensais(date,integer,integer) TO authenticated;
NOTIFY pgrst,'reload schema';
