-- Estatísticas reais do aplicativo: não contabiliza cancelamentos, repasses, taxímetro ou registros manuais.
-- Mantém as autorizações das duas RPCs existentes e acrescenta somente um campo ao JSON.
begin;
create index if not exists idx_rides_driver_completed on public.rides(driver_id) where status='completed';

create or replace function public.minha_reputacao()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_uid uuid := auth.uid();
    v_resultado jsonb;
    v_concluidas bigint;
begin
    if v_uid is null then
        raise exception 'Faça login para continuar.';
    end if;

    select jsonb_build_object(
        'media', round(avg(rating)::numeric, 1),
        'total', count(*),
        'avaliacoes', coalesce(jsonb_agg(jsonb_build_object('nota', rating, 'comentario', comment)), '[]'::jsonb)
    ) into v_resultado
    from public.ride_ratings
    where rated_user_id = v_uid;

    select count(*) into v_concluidas
    from public.rides r
    join public.drivers d on d.id = r.driver_id
    where d.user_id = v_uid and r.status = 'completed';

    return v_resultado || jsonb_build_object('corridas_concluidas', v_concluidas);
end;
$function$;

create or replace function public.reputacao_participante_corrida(p_corrida_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_uid uuid := auth.uid();
    v_passageiro uuid;
    v_motorista uuid;
    v_driver_id uuid;
    v_avaliado uuid;
    v_role text;
    v_concluidas bigint;
begin
    if v_uid is null then
        raise exception 'Faça login para continuar.';
    end if;

    select r.passenger_user_id, d.user_id, r.driver_id
    into v_passageiro, v_motorista, v_driver_id
    from public.rides r
    left join public.drivers d on d.id = r.driver_id
    where r.id = p_corrida_id;

    if not found then
        raise exception 'Corrida não encontrada.';
    end if;

    if v_uid = v_passageiro then
        v_avaliado := v_motorista;
        v_role := 'passenger';
        if v_driver_id is not null then
            select count(*) into v_concluidas
            from public.rides r
            where r.driver_id = v_driver_id and r.status = 'completed';
        end if;
    elsif v_uid = v_motorista then
        v_avaliado := v_passageiro;
        v_role := 'driver';
    else
        raise exception 'Acesso não autorizado.';
    end if;

    return (
        select jsonb_build_object(
            'success', true,
            'media', round(avg(rating)::numeric, 1),
            'total', count(*),
            'corridas_concluidas', v_concluidas
        )
        from public.ride_ratings
        where rated_user_id = v_avaliado and rater_role = v_role
    );
end;
$function$;

revoke execute on function public.minha_reputacao() from public, anon;
revoke execute on function public.reputacao_participante_corrida(uuid) from public, anon;
grant execute on function public.minha_reputacao() to authenticated;
grant execute on function public.reputacao_participante_corrida(uuid) to authenticated;
commit;
