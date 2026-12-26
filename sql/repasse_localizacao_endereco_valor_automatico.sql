-- Migração do Supabase: repasse com localização e conclusão automática pelo valor original.
-- Aplicada no projeto Nerocar. Use como referência para futuras instalações.
ALTER TABLE public.nerocar_repasses ADD COLUMN IF NOT EXISTS localizacao text, ADD COLUMN IF NOT EXISTS endereco_escrito text;
CREATE OR REPLACE FUNCTION public.nerocar_solicitar_repasse_local(p_solicitacao_id uuid, p_tipo_endereco text, p_valor numeric, p_setor text DEFAULT NULL::text, p_rua text DEFAULT NULL::text, p_referencia text DEFAULT NULL::text, p_localizacao text DEFAULT NULL::text, p_endereco_escrito text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_motorista_id uuid;
    v_motorista_nome text;
    v_repasse_id uuid;
    v_resultado jsonb;
    v_existente public.nerocar_repasses%ROWTYPE;
BEGIN

    v_motorista_id :=
        public.nerocar_motorista_repasse_autorizado();

    IF p_solicitacao_id IS NULL THEN
        RAISE EXCEPTION
            'Identificador da solicitação obrigatório.';
    END IF;

    IF p_tipo_endereco IS NULL
       OR p_tipo_endereco NOT IN (
           'manual', 'whatsapp'
       ) THEN
        RAISE EXCEPTION
            'Selecione o tipo de endereço.';
    END IF;

    IF p_valor IS NULL
       OR p_valor <= 0
       OR p_valor > 9999999999.99
       OR p_valor <> round(p_valor, 2) THEN
        RAISE EXCEPTION
            'Informe um valor válido para a corrida.';
    END IF;

    p_localizacao := nullif(btrim(p_localizacao),'');
    p_endereco_escrito := nullif(btrim(p_endereco_escrito),'');
    IF char_length(p_endereco_escrito)>500 THEN RAISE EXCEPTION 'Endereço muito extenso.'; END IF;
    IF p_localizacao IS NOT NULL THEN
        IF char_length(p_localizacao)>40 OR p_localizacao !~ '^-?[0-9]{1,3}([.][0-9]{1,7})?,-?[0-9]{1,3}([.][0-9]{1,7})?$' THEN RAISE EXCEPTION 'Localização inválida.'; END IF;
        IF abs(split_part(p_localizacao,',',1)::numeric)>90 OR abs(split_part(p_localizacao,',',2)::numeric)>180 THEN RAISE EXCEPTION 'Localização inválida.'; END IF;
    END IF;
    p_setor := NULLIF(btrim(p_setor), '');
    p_rua := NULLIF(btrim(p_rua), '');
    p_referencia := NULLIF(btrim(p_referencia), '');

    IF p_tipo_endereco = 'manual' THEN

        IF p_setor IS NULL OR p_rua IS NULL THEN
            RAISE EXCEPTION
                'Informe o setor e a rua.';
        END IF;

    ELSE

        p_setor := NULL;
        p_rua := NULL;
        p_referencia := NULL;

    END IF;

    IF char_length(p_setor) > 200
       OR char_length(p_rua) > 300
       OR char_length(p_referencia) > 500 THEN
        RAISE EXCEPTION
            'Endereço ou referência muito extensa.';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'nerocar_solicitacao_repasse:' ||
            v_motorista_id::text || ':' ||
            p_solicitacao_id::text,
            0
        )
    );

    SELECT *
    INTO v_existente
    FROM public.nerocar_repasses
    WHERE remetente_id = v_motorista_id
      AND solicitacao_id = p_solicitacao_id;

    IF FOUND THEN

        IF v_existente.tipo_endereco
               IS DISTINCT FROM p_tipo_endereco
           OR v_existente.valor_original
               IS DISTINCT FROM p_valor
           OR v_existente.setor
               IS DISTINCT FROM p_setor
           OR v_existente.rua
               IS DISTINCT FROM p_rua
           OR v_existente.referencia
               IS DISTINCT FROM p_referencia
           OR v_existente.localizacao IS DISTINCT FROM p_localizacao
           OR v_existente.endereco_escrito IS DISTINCT FROM p_endereco_escrito THEN

            RAISE EXCEPTION
                'Este identificador já foi utilizado em outra solicitação.';

        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'solicitacao_repetida', true,
            'solicitacao_id', p_solicitacao_id,
            'repasse_id', v_existente.id,
            'status', v_existente.status,
            'remetente_nome', v_existente.remetente_nome,
            'motorista_id', v_existente.motorista_id,
            'motorista_nome', v_existente.motorista_nome,
            'valor_original', v_existente.valor_original,
            'prazo_aceite_em', v_existente.prazo_aceite_em,
            'motivo_cancelamento', v_existente.motivo_cancelamento,
            'message',
                'Solicitação já registrada. Nenhum repasse duplicado foi criado.'
        );

    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.nerocar_repasse_config
        WHERE id = 1
          AND ativo IS TRUE
    ) THEN
        RAISE EXCEPTION
            'Sistema de repasses desativado.';
    END IF;

    SELECT name
    INTO v_motorista_nome
    FROM public.drivers
    WHERE id = v_motorista_id;

    INSERT INTO public.nerocar_repasses (
        solicitacao_id,
        remetente_id,
        remetente_nome,
        modalidade,
        tipo_endereco,
        setor,
        rua,
        referencia,
        localizacao,
        endereco_escrito,
        valor_original,
        status
    )
    VALUES (
        p_solicitacao_id,
        v_motorista_id,
        v_motorista_nome,
        'carro',
        p_tipo_endereco,
        p_setor,
        p_rua,
        p_referencia,
        p_localizacao,
        p_endereco_escrito,
        p_valor,
        'pending'
    )
    RETURNING id INTO v_repasse_id;

    INSERT INTO public.nerocar_repasse_confirmacoes (
        repasse_id,
        motorista_id,
        motorista_nome,
        papel,
        acao,
        valor_informado
    )
    VALUES (
        v_repasse_id,
        v_motorista_id,
        v_motorista_nome,
        'remetente',
        'valor_informado',
        p_valor
    );

    v_resultado :=
        public.nerocar_distribuir_repasse(
            v_repasse_id
        );

    IF v_resultado->>'codigo' = 'WHATSAPP_DISPONIVEL' THEN
v_resultado := public.nerocar_reserva_distribuir(v_repasse_id);
IF v_resultado->>'codigo' = 'SEM_RESERVA' THEN
UPDATE public.nerocar_repasses SET status='cancelled',cancelado_em=clock_timestamp(),motivo_cancelamento='Nenhum motorista online na Nerocar ou no Conecta Drives',atualizado_em=clock_timestamp() WHERE id=v_repasse_id AND status='pending';
v_resultado := v_resultado || jsonb_build_object('status','cancelled','message','Não encontramos nenhum motorista online, nem na Nerocar, nem no Conecta Drives.');
ELSIF coalesce((v_resultado->>'success')::boolean,false) THEN
v_resultado := v_resultado || jsonb_build_object('status','pending','codigo','RESERVA_ENCAMINHADO','message','Nenhum motorista oficial online. Corrida direcionada ao Conecta Drives.');
END IF;
END IF;
RETURN v_resultado || jsonb_build_object(
        'solicitacao_id', p_solicitacao_id,
        'solicitacao_repetida', false,
        'repasse_id', v_repasse_id,
        'remetente_nome', v_motorista_nome,
        'valor_original', p_valor
    );

END;
$function$
;
REVOKE ALL ON FUNCTION public.nerocar_solicitar_repasse_local(uuid,text,numeric,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nerocar_solicitar_repasse_local(uuid,text,numeric,text,text,text,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.nerocar_status_repasses()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

    v_motorista_id uuid;
    v_ativo boolean;
    v_tempo integer;
    v_corrida_ativa jsonb;
    v_enviados jsonb;
    v_pendentes bigint;

BEGIN

    v_motorista_id :=
        public.nerocar_motorista_repasse_autorizado();

    SELECT
        ativo,
        tempo_aceite_segundos
    INTO
        v_ativo,
        v_tempo
    FROM public.nerocar_repasse_config
    WHERE id = 1;

    SELECT jsonb_build_object(

        'id', r.id,
        'remetente_nome', r.remetente_nome,
        'motorista_nome', r.motorista_nome,
        'tipo_endereco', r.tipo_endereco,
        'setor', r.setor,
        'rua', r.rua,
        'referencia', r.referencia,
        'localizacao', r.localizacao,
        'endereco_escrito', r.endereco_escrito,
        'valor_original', r.valor_original,
        'status', r.status,
        'atribuido_em', r.atribuido_em,
        'prazo_aceite_em', r.prazo_aceite_em,
        'aceito_em', r.aceito_em, 'deu_certo_em', r.deu_certo_em,

        'whatsapp_url',
            CASE
                WHEN r.status = 'accepted'
                THEN (
                    SELECT whatsapp_grupo_url
                    FROM public.nerocar_repasse_config
                    WHERE id = 1
                )
                ELSE NULL
            END

    )
    INTO v_corrida_ativa

    FROM public.nerocar_repasses r

    WHERE r.motorista_id = v_motorista_id
      AND r.status IN ('pending', 'accepted')

    ORDER BY r.criado_em DESC

    LIMIT 1;

    SELECT COALESCE(

        jsonb_agg(
            h.dados
            ORDER BY h.atualizado_em DESC
        ),

        '[]'::jsonb

    )
    INTO v_enviados

    FROM (

        SELECT

            r.atualizado_em,

            jsonb_build_object(

                'id', r.id,
                'solicitacao_id', r.solicitacao_id,
                'reserva_encaminhado', EXISTS (SELECT 1 FROM public.nerocar_repasse_tentativas_reserva t WHERE t.repasse_id=r.id AND (t.status='accepted' OR (t.status='pending' AND t.prazo_aceite_em>clock_timestamp()))),
                'motorista_nome', r.motorista_nome,
                'valor_original', r.valor_original,
                'valor_final', r.valor_final,
                'status', r.status,
                'criado_em', r.criado_em,
                'aceito_em', r.aceito_em, 'deu_certo_em', r.deu_certo_em,
                'atualizado_em', r.atualizado_em,
                'prazo_aceite_em', r.prazo_aceite_em,
                'motivo_cancelamento',
                    r.motivo_cancelamento

            ) AS dados

        FROM public.nerocar_repasses r

        WHERE r.remetente_id = v_motorista_id

          AND (
              r.status IN (
                  'pending',
                  'accepted',
                  'awaiting_confirmation',
                  'disputed'
              )

              OR r.atualizado_em >=
                 now() - interval '24 hours'
          )

        ORDER BY r.atualizado_em DESC, r.id DESC

        LIMIT 50

    ) h;

    SELECT count(*)
    INTO v_pendentes

    FROM public.nerocar_repasses r

    WHERE (

        (
            r.remetente_id = v_motorista_id

            AND r.status IN (
                'awaiting_confirmation',
                'disputed'
            )
        )

        OR

        (
            r.motorista_id = v_motorista_id
            AND r.status = 'disputed'
        )

    );

    RETURN jsonb_build_object(

        'success', true,
        'motorista_id', v_motorista_id,
        'repasses_ativos', COALESCE(v_ativo, false),
        'tempo_aceite_segundos', v_tempo,
        'horario_servidor', clock_timestamp(),
        'corrida_ativa', v_corrida_ativa,
        'repasses_enviados', v_enviados,
        'confirmacoes_pendentes', v_pendentes

    );

END;

$function$
;
CREATE OR REPLACE FUNCTION public.nerocar_reserva_minha_corrida()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
if auth.uid() is null then raise exception 'Faça login'; end if;
select id into v_id from public.nerocar_motoristas_reservas where user_id=auth.uid() and status='aprovado';
if not found or exists(select 1 from public.drivers where user_id=auth.uid()) then raise exception 'Reserva não autorizado'; end if;
return (select jsonb_build_object('tentativa_id',t.id,'repasse_id',r.id,'status',t.status,'prazo',t.prazo_aceite_em,'remetente',r.remetente_nome,'tipo_endereco',r.tipo_endereco,'setor',r.setor,'rua',r.rua,'referencia',r.referencia,'localizacao',r.localizacao,'endereco_escrito',r.endereco_escrito,'valor',r.valor_original,'deu_certo_em',r.deu_certo_em) from public.nerocar_repasse_tentativas_reserva t join public.nerocar_repasses r on r.id=t.repasse_id where t.reserva_id=v_id and r.motorista_id is null and ((t.status='pending' and r.status='pending' and t.prazo_aceite_em>clock_timestamp()) or (t.status='accepted' and r.status='accepted')) limit 1);
end; $function$
;
CREATE OR REPLACE FUNCTION public.nerocar_creditar_repasse_automatico(p_repasse_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_r public.nerocar_repasses%ROWTYPE; v_ciclo uuid; v_mes date; v_agora timestamptz; v_pontos integer;
BEGIN
SELECT * INTO v_r FROM public.nerocar_repasses WHERE id=p_repasse_id FOR UPDATE;
IF NOT FOUND OR v_r.status <> 'completed' OR v_r.valor_final IS DISTINCT FROM v_r.valor_original OR v_r.confirmado_em IS NULL THEN
 RAISE EXCEPTION 'Repasse não elegível à conclusão automática.';
END IF;
v_ciclo := public.nerocar_garantir_ciclo_ranking();
SELECT mes_referencia INTO v_mes FROM public.nerocar_repasse_ciclos WHERE id=v_ciclo AND ativo IS TRUE;
IF NOT FOUND THEN RAISE EXCEPTION 'Ciclo ativo não encontrado.'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended('nerocar_repasse_ajuste:'||v_r.remetente_id::text||':'||v_mes::text,0));
v_agora := clock_timestamp();
IF v_mes IS DISTINCT FROM public.nerocar_mes_repasse(v_agora) THEN RAISE EXCEPTION 'Mês de referência mudou. Tente novamente.'; END IF;
v_pontos := public.nerocar_calcular_pontos_repasse(v_r.valor_final);
INSERT INTO public.nerocar_repasse_pontos(repasse_id,motorista_id,motorista_nome,valor_corrida,pontos,mes_referencia,ciclo_id,criado_em)
VALUES(v_r.id,v_r.remetente_id,v_r.remetente_nome,v_r.valor_final,v_pontos,v_mes,v_ciclo,v_agora);
RETURN v_pontos;
END;
$function$;
REVOKE ALL ON FUNCTION public.nerocar_creditar_repasse_automatico(uuid) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.nerocar_finalizar_repasse(p_repasse_id uuid, p_valor_final numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

    v_motorista_id uuid;
    v_repasse public.nerocar_repasses%ROWTYPE;
    v_agora timestamptz;
    v_acao text;
    v_auto boolean;
    v_pontos integer := 0;


BEGIN

    v_motorista_id :=
        public.nerocar_motorista_repasse_autorizado();

    IF p_valor_final IS NULL
       OR p_valor_final <= 0
       OR p_valor_final > 9999999999.99
       OR p_valor_final <> round(p_valor_final, 2) THEN

        RAISE EXCEPTION
            'Informe um valor final válido.';

    END IF;

    SELECT *
    INTO v_repasse
    FROM public.nerocar_repasses
    WHERE id = p_repasse_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Repasse não encontrado.';

    END IF;

    IF v_repasse.motorista_id
       IS DISTINCT FROM v_motorista_id THEN

        RAISE EXCEPTION
            'Este repasse não pertence a você.';

    END IF;

    IF v_repasse.status <> 'accepted' THEN

        RAISE EXCEPTION
            'Este repasse não pode ser finalizado.';

    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.nerocar_ocupacao_motoristas
        WHERE motorista_id = v_motorista_id
          AND tipo_corrida = 'repasse'
          AND corrida_id = p_repasse_id
    ) THEN

        RAISE EXCEPTION
            'Reserva do motorista não encontrada.';

    END IF;

    IF p_valor_final < v_repasse.valor_original THEN RAISE EXCEPTION 'O valor final não pode ser menor que o original.'; END IF;
    v_auto := p_valor_final = v_repasse.valor_original;
    v_agora := clock_timestamp();

    IF p_valor_final = v_repasse.valor_original THEN

        v_acao := 'valor_confirmado';

    ELSE

        v_acao := 'valor_alterado';

    END IF;

    INSERT INTO public.nerocar_repasse_confirmacoes (
        repasse_id,
        motorista_id,
        motorista_nome,
        papel,
        acao,
        valor_anterior,
        valor_informado
    )
    VALUES (
        p_repasse_id,
        v_motorista_id,
        v_repasse.motorista_nome,
        'executor',
        v_acao,
        v_repasse.valor_original,
        p_valor_final
    );

    UPDATE public.nerocar_repasses
    SET
        valor_final = p_valor_final,
        status = CASE WHEN v_auto THEN 'completed' ELSE 'awaiting_confirmation' END,
 confirmado_em = CASE WHEN v_auto THEN v_agora ELSE NULL END,
        finalizado_em = v_agora,
        atualizado_em = v_agora
    WHERE id = p_repasse_id;

    IF v_auto THEN v_pontos := public.nerocar_creditar_repasse_automatico(p_repasse_id); END IF;

    DELETE FROM public.driver_queue
    WHERE driver_id = v_motorista_id;

    RETURN jsonb_build_object(
        'success', true,
        'repasse_id', p_repasse_id,
        'status', CASE WHEN v_auto THEN 'completed' ELSE 'awaiting_confirmation' END,
        'valor_original', v_repasse.valor_original,
        'valor_final', p_valor_final,
        'valor_alterado',
            p_valor_final <> v_repasse.valor_original,
        'remetente_id', v_repasse.remetente_id,
        'remetente_nome', v_repasse.remetente_nome,
        'status_motorista', 'outside',
        'pontos_creditados', v_pontos,
 'pontos_previstos',
            public.nerocar_calcular_pontos_repasse(
                p_valor_final
            ),
        'message',
            CASE WHEN v_auto THEN 'Corrida concluída automaticamente e pontuação registrada.' ELSE 'Aumento enviado. Aguardando confirmação do remetente.' END
    );

END;

$function$
;
CREATE OR REPLACE FUNCTION public.nerocar_reserva_finalizar(p_tentativa_id uuid, p_valor numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_rep uuid; v_nome text; v_agora timestamptz; v_original numeric; v_auto boolean; v_pontos integer := 0;
begin
if auth.uid() is null or p_valor is null or p_valor<=0 or p_valor>9999999999.99 or round(p_valor,2)<>p_valor then raise exception 'Solicitação inválida'; end if;
select id,nome into v_id,v_nome from public.nerocar_motoristas_reservas where user_id=auth.uid() and status='aprovado';
if not found or exists(select 1 from public.drivers where user_id=auth.uid()) then raise exception 'Reserva não autorizado'; end if;
select repasse_id into v_rep from public.nerocar_repasse_tentativas_reserva where id=p_tentativa_id and reserva_id=v_id;
if not found then raise exception 'Tentativa indisponível'; end if;
select valor_original into v_original from public.nerocar_repasses where id=v_rep and status='accepted' and motorista_id is null and (reserva_executor_id is null or reserva_executor_id=v_id) for update;
if not found then raise exception 'Repasse indisponível'; end if;
if p_valor<v_original then raise exception 'O valor final não pode ser menor que o original.'; end if;
v_auto:=p_valor=v_original;
v_agora:=clock_timestamp();
update public.nerocar_repasse_tentativas_reserva set status='completed',finalizado_em=v_agora where id=p_tentativa_id and reserva_id=v_id and status='accepted';
if not found then raise exception 'Tentativa indisponível'; end if;
update public.nerocar_repasses set reserva_executor_id=v_id,motorista_nome=v_nome,valor_final=p_valor,status=case when v_auto then 'completed' else 'awaiting_confirmation' end,finalizado_em=v_agora,confirmado_em=case when v_auto then v_agora else null end,atualizado_em=v_agora where id=v_rep;
if v_auto then v_pontos:=public.nerocar_creditar_repasse_automatico(v_rep); end if;
delete from public.nerocar_fila_reservas where reserva_id=v_id;
return jsonb_build_object('success',true,'status',case when v_auto then 'completed' else 'awaiting_confirmation' end,'repasse_id',v_rep,'pontos_creditados',v_pontos);
end; $function$
;
CREATE OR REPLACE FUNCTION public.nerocar_corrigir_valor_repasse(p_repasse_id uuid, p_novo_valor numeric, p_observacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

    v_motorista_id uuid;
    v_repasse public.nerocar_repasses%ROWTYPE;
    v_agora timestamptz;
    v_auto boolean;
    v_pontos integer:=0;

BEGIN

    v_motorista_id :=
        public.nerocar_motorista_repasse_autorizado();

    IF p_novo_valor IS NULL
       OR p_novo_valor <= 0
       OR p_novo_valor > 9999999999.99
       OR p_novo_valor <> round(p_novo_valor, 2) THEN

        RAISE EXCEPTION
            'Informe um valor válido.';

    END IF;

    p_observacao :=
        NULLIF(btrim(p_observacao), '');

    IF p_observacao IS NULL
       OR char_length(p_observacao) < 3
       OR char_length(p_observacao) > 1000 THEN

        RAISE EXCEPTION
            'Informe o motivo da correção.';

    END IF;

    SELECT *
    INTO v_repasse
    FROM public.nerocar_repasses
    WHERE id = p_repasse_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Repasse não encontrado.';

    END IF;

    IF v_repasse.motorista_id
       IS DISTINCT FROM v_motorista_id THEN

        RAISE EXCEPTION
            'Somente o executor pode corrigir o valor.';

    END IF;

    IF v_repasse.status <> 'disputed' THEN

        RAISE EXCEPTION
            'Este repasse não possui divergência pendente.';

    END IF;

    IF v_repasse.finalizado_em IS NULL
       OR v_repasse.valor_final IS NULL THEN

        RAISE EXCEPTION
            'Repasse ainda não finalizado.';

    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.nerocar_repasse_pontos
        WHERE repasse_id = p_repasse_id
    ) THEN

        RAISE EXCEPTION
            'Este repasse já possui pontuação registrada.';

    END IF;

    IF p_novo_valor<v_repasse.valor_original THEN RAISE EXCEPTION 'O valor não pode ser menor que o original.'; END IF;
    v_auto:=p_novo_valor=v_repasse.valor_original;
    v_agora := clock_timestamp();

    INSERT INTO public.nerocar_repasse_confirmacoes (
        repasse_id,
        motorista_id,
        motorista_nome,
        papel,
        acao,
        valor_anterior,
        valor_informado,
        observacao
    )
    VALUES (
        p_repasse_id,
        v_motorista_id,
        v_repasse.motorista_nome,
        'executor',
        CASE
            WHEN p_novo_valor = v_repasse.valor_final
            THEN 'valor_confirmado'
            ELSE 'valor_alterado'
        END,
        v_repasse.valor_final,
        p_novo_valor,
        p_observacao
    );

    UPDATE public.nerocar_repasses
    SET
        valor_final = p_novo_valor,
        status = CASE WHEN v_auto THEN 'completed' ELSE 'awaiting_confirmation' END,
        confirmado_em = CASE WHEN v_auto THEN v_agora ELSE NULL END,
        atualizado_em = v_agora
    WHERE id = p_repasse_id;

    IF v_auto THEN v_pontos:=public.nerocar_creditar_repasse_automatico(p_repasse_id); END IF;
    RETURN jsonb_build_object(
        'success', true,
        'repasse_id', p_repasse_id,
        'status', CASE WHEN v_auto THEN 'completed' ELSE 'awaiting_confirmation' END,
        'pontos_creditados',v_pontos,
        'valor_anterior', v_repasse.valor_final,
        'valor_final', p_novo_valor,
        'remetente_id', v_repasse.remetente_id,
        'pontos_previstos',
            public.nerocar_calcular_pontos_repasse(
                p_novo_valor
            ),
        'message',
            CASE WHEN v_auto THEN 'Valor original restaurado; repasse concluído.' ELSE 'Valor revisado. Aguardando confirmação do remetente.' END
    );

END;

$function$
;
NOTIFY pgrst,'reload schema';
