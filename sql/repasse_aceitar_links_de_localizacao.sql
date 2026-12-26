-- Aceita formatos de localização compartilhados, mantendo autorização e idempotência.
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
        IF p_localizacao ~ '^-?[0-9]{1,3}([.][0-9]{1,7})?,-?[0-9]{1,3}([.][0-9]{1,7})?$' THEN
            IF abs(split_part(p_localizacao,',',1)::numeric)>90 OR abs(split_part(p_localizacao,',',2)::numeric)>180 THEN
                RAISE EXCEPTION 'Localização inválida.';
            END IF;
        ELSIF char_length(p_localizacao)>2000 OR p_localizacao ~ '[[:space:][:cntrl:]]' OR
          p_localizacao !~ '^https://((maps[.]app[.]goo[.]gl/[^/]|goo[.]gl/maps/[^/])|maps[.]google[.]com([.]br)?/|((www[.])?google[.]com([.]br)?/maps(/|[?]|$))|((www[.]|ul[.])?waze[.]com/(ul|live-map)(/|[?]|$))|ul[.]waze[.]com/)'
        THEN
            RAISE EXCEPTION 'Cole uma localização válida do WhatsApp, Google Maps ou Waze.';
        END IF;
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
NOTIFY pgrst,'reload schema';