
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function responder(dados: any, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function distanciaMetros(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) *
    Math.cos(lat2 * rad) *
    Math.sin(dLon / 2) ** 2;

  return 6371000 * 2 *
    Math.asin(Math.sqrt(Math.min(1, a)));
}

function coordenadasValidas(lat: number, lon: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function arredondar(valor: number, casas = 2) {
  const fator = 10 ** casas;
  return Math.round((valor + Number.EPSILON) * fator) / fator;
}

// CONVERTER POLYLINE DO GOOGLE EM GEOJSON

function decodificarPolyline(encoded: string) {
  const coordenadas: number[][] = [];

  let index = 0;
  let lat = 0;
  let lng = 0;

  function lerValor() {
    let resultado = 0;
    let shift = 0;
    let b: number;

    do {
      if (index >= encoded.length || shift > 30) {
        throw new Error("Polyline inválida.");
      }

      b = encoded.charCodeAt(index++) - 63;

      if (b < 0 || b > 63) {
        throw new Error("Polyline inválida.");
      }

      resultado |= (b & 0x1f) << shift;
      shift += 5;

    } while (b >= 0x20);

    return resultado & 1
      ? ~(resultado >> 1)
      : resultado >> 1;
  }

  while (index < encoded.length) {
    lat += lerValor();
    lng += lerValor();

    coordenadas.push([
      lng / 100000,
      lat / 100000,
    ]);
  }

  return {
    type: "LineString",
    coordinates: coordenadas,
  };
}

Deno.serve(async (req) => {

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return responder({
      success: false,
      message: "Método não permitido.",
    }, 405);
  }

  try {

    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    const serviceKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY"
    );

    const googleMapsKey = Deno.env.get(
      "GOOGLE_MAPS_API_KEY"
    );

    if (!supabaseUrl || !serviceKey || !googleMapsKey) {
      return responder({
        success: false,
        message: "Configuração do servidor incompleta.",
      }, 500);
    }

    const db = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // VALIDAR USUÁRIO AUTENTICADO

    const authorization =
      req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return responder({
        success: false,
        message: "Faça login para continuar.",
      }, 401);
    }

    const token = authorization.slice(7);

    const {
      data: { user },
      error: erroUsuario,
    } = await db.auth.getUser(token);

    if (erroUsuario || !user) {
      return responder({
        success: false,
        message: "Sessão inválida.",
      }, 401);
    }

    // VERIFICAR CADASTRO DO PASSAGEIRO

    const {
      data: passageiro,
      error: erroPassageiro,
    } = await db
      .from("passengers")
      .select("user_id,is_blocked,cidade_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (erroPassageiro) {
      throw erroPassageiro;
    }

    if (!passageiro || passageiro.is_blocked) {
      return responder({
        success: false,
        message: "Passageiro sem autorização.",
      }, 403);
    }

    // A cidade vem do cadastro autenticado, nunca do corpo enviado pelo app.
    const cidadeId = passageiro.cidade_id;
    const { data: cidade, error: erroCidade } = await db
      .from("nerocar_cidades")
      .select("id,nome,uf,ativa")
      .eq("id", cidadeId)
      .eq("ativa", true)
      .maybeSingle();
    if (erroCidade) throw erroCidade;
    if (!cidade) return responder({success:false,message:"Cidade ainda não atendida pela Nerocar."},403);

    // RECEBER ORIGEM E DESTINO

    const body = await req.json();

    const modalidade = String(
      body.vehicle_type || ""
    ).trim().toLowerCase();

    const origem = String(
      body.pickup_address || ""
    ).trim();

    const destino = String(
      body.destination_address || ""
    ).trim();

    const origemLat = body.pickup_latitude;
    const origemLon = body.pickup_longitude;

    const destinoLat = body.destination_latitude;
    const destinoLon = body.destination_longitude;

    if (!["carro", "moto"].includes(modalidade)) {
      return responder({
        success: false,
        message: "Modalidade inválida.",
      }, 400);
    }

    if (
      !origem ||
      !destino ||
      origem.length > 500 ||
      destino.length > 500
    ) {
      return responder({
        success: false,
        message: "Informe origem e destino válidos.",
      }, 400);
    }

    if (
      !coordenadasValidas(origemLat, origemLon) ||
      !coordenadasValidas(destinoLat, destinoLon)
    ) {
      return responder({
        success: false,
        message: "Localização inválida.",
      }, 400);
    }

    // Up to three stopover waypoints in the exact order sent by the passenger.
    const rawStops=body.stops ?? [];
    if(!Array.isArray(rawStops)||rawStops.length>3){
      return responder({success:false,message:"Informe até três paradas."},400);
    }
    const paradas: {address:string,lat:number,lon:number}[]=[];
    for(const stop of rawStops){
      if(!stop||typeof stop.address!=="string"||!stop.address.trim()||stop.address.length>500||!coordenadasValidas(stop.lat,stop.lon)){
        return responder({success:false,message:"Selecione um endereço válido para cada parada."},400);
      }
      paradas.push({address:stop.address.trim(),lat:stop.lat,lon:stop.lon});
    }

    // CONSULTAR TARIFAS DO PAINEL ADM

    const {
      data: tarifa,
      error: erroTarifa,
    } = await db
      .from("nerocar_tarifas")
      .select("*")
      .eq("cidade_id", cidadeId)
      .eq("vehicle_type", modalidade)
      .single();

    if (erroTarifa || !tarifa) {
      throw new Error("Tarifa não localizada.");
    }

    const camposTarifa = [
      "tarifa_minima",
      "valor_km_normal",
      "valor_km_estrada_chao",
      "valor_km_regiao_especial",
      "limite_km_adicional",
      "valor_km_adicional",
    ];

    for (const campo of camposTarifa) {
      const valor = Number(tarifa[campo]);

      if (!Number.isFinite(valor) || valor < 0) {
        throw new Error("Configuração de tarifa inválida.");
      }
    }

    // CALCULAR ROTA NO GOOGLE MAPS

    const respostaRota = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": googleMapsKey,
          "X-Goog-FieldMask":
            "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
        },

        body: JSON.stringify({

          origin: {
            location: {
              latLng: {
                latitude: origemLat,
                longitude: origemLon,
              },
            },
          },

          destination: {
            location: {
              latLng: {
                latitude: destinoLat,
                longitude: destinoLon,
              },
            },
          },

          ...(paradas.length?{intermediates:paradas.map(p=>({location:{latLng:{latitude:p.lat,longitude:p.lon}}}))}:{}),
          travelMode: "DRIVE",

          routingPreference: "TRAFFIC_UNAWARE",

          computeAlternativeRoutes: false,

          polylineQuality: "OVERVIEW",

          polylineEncoding: "ENCODED_POLYLINE",

          languageCode: "pt-BR",

          units: "METRIC",

        }),

        signal: AbortSignal.timeout(15000),
      }
    );

    if (!respostaRota.ok) {

      console.error(
        "ERRO GOOGLE MAPS:",
        respostaRota.status,
        (await respostaRota.text())
          .replaceAll(googleMapsKey, "[OCULTO]")
      );

      return responder({
        success: false,
        message: "Não foi possível calcular a rota.",
      }, 502);
    }

    const resultadoGoogle = await respostaRota.json();

    const rota = resultadoGoogle.routes?.[0];

    if (!rota) {
      return responder({
        success: false,
        message: "Nenhuma rota encontrada.",
      }, 400);
    }

    const metros = Number(rota.distanceMeters);

    const duracaoGoogle = String(rota.duration || "");

    const segundos = /^\d+(?:\.\d+)?s$/.test(duracaoGoogle)
      ? Number(duracaoGoogle.slice(0, -1))
      : NaN;

    if (
      !Number.isFinite(metros) ||
      metros <= 0 ||
      !Number.isFinite(segundos) ||
      segundos < 0
    ) {
      return responder({
        success: false,
        message: "Distância ou duração inválida.",
      }, 400);
    }

    const geometry = rota.polyline?.encodedPolyline
      ? decodificarPolyline(rota.polyline.encodedPolyline)
      : null;

    const distanciaKm = arredondar(
      metros / 1000,
      3
    );

    if (distanciaKm <= 0) {
      return responder({
        success: false,
        message: "Trajeto muito curto.",
      }, 400);
    }

    const duracaoMinutos = Math.ceil(
      segundos / 60
    );

    // CONSULTAR REGIÕES ESPECIAIS ATIVAS

    const {
      data: regioes,
      error: erroRegioes,
    } = await db
      .from("nerocar_regioes_especiais")
      .select("*")
      .eq("cidade_id", cidadeId)
      .eq("ativo", true);

    if (erroRegioes) {
      throw erroRegioes;
    }

    let tipoTarifa = "normal";

    let valorKm = Number(
      tarifa.valor_km_normal
    );

    let regiaoSelecionada: any = null;

    const avisos = new Set<string>();

    for (const regiao of regioes || []) {

      const distanciaOrigem = distanciaMetros(
        origemLat,
        origemLon,
        Number(regiao.latitude),
        Number(regiao.longitude)
      );

      const distanciaDestino = distanciaMetros(
        destinoLat,
        destinoLon,
        Number(regiao.latitude),
        Number(regiao.longitude)
      );

      const raio = Number(regiao.raio_metros);

      const dentroDaRegiao =
        distanciaOrigem <= raio ||
        distanciaDestino <= raio || paradas.some(p=>distanciaMetros(p.lat,p.lon,Number(regiao.latitude),Number(regiao.longitude))<=raio);

      if (!dentroDaRegiao) {
        continue;
      }

      // TARIFA PERSONALIZADA DA REGIÃO

      let valorEspecial =
        modalidade === "moto"
          ? regiao.valor_km_moto
          : regiao.valor_km_carro;

      // USAR TARIFA PADRÃO

      if (valorEspecial == null) {
        valorEspecial =
          regiao.tipo === "estrada_chao"
            ? tarifa.valor_km_estrada_chao
            : tarifa.valor_km_regiao_especial;
      }

      valorEspecial = Number(valorEspecial);

      if (
        !Number.isFinite(valorEspecial) ||
        valorEspecial < 0
      ) {
        throw new Error("Tarifa regional inválida.");
      }

      if (regiao.aviso_motorista) {
        avisos.add(regiao.aviso_motorista);
      }

      // UTILIZAR A MAIOR TARIFA ESPECIAL

      if (
        !regiaoSelecionada ||
        valorEspecial > valorKm
      ) {
        valorKm = valorEspecial;
        tipoTarifa = regiao.tipo;
        regiaoSelecionada = regiao;
      }
    }

    // CALCULAR TARIFA DA CORRIDA

    const tarifaMinima = Number(
      tarifa.tarifa_minima
    );

    const limiteAdicional = Number(
      tarifa.limite_km_adicional
    );

    const valorKmAdicional = Number(
      tarifa.valor_km_adicional
    );

    const valorBase = Math.max(
      tarifaMinima,
      distanciaKm * valorKm
    );

    const kmExcedente = arredondar(
      Math.max(
        0,
        distanciaKm - limiteAdicional
      ),
      3
    );

    const valorAdicional = arredondar(
      kmExcedente * valorKmAdicional
    );

    const adicionalParadas = arredondar(paradas.length * 3);
    const valorTotal = arredondar(
      valorBase + valorAdicional + adicionalParadas
    );

    // SALVAR COTAÇÃO SEGURA

    const dadosCotacao = {

      passenger_user_id: user.id,
      cidade_id: cidadeId,
      paradas,

      vehicle_type: modalidade,

      pickup_address: origem,
      pickup_latitude: origemLat,
      pickup_longitude: origemLon,

      destination_address: destino,
      destination_latitude: destinoLat,
      destination_longitude: destinoLon,

      distance_km: distanciaKm,

      route_duration_minutes: duracaoMinutos,

      tariff_type: tipoTarifa,

      tarifa_minima: tarifaMinima,

      tariff_per_km: valorKm,

      extra_distance_km: kmExcedente,

      extra_fare: valorAdicional,
      adicional_paradas: adicionalParadas,

      fare: valorTotal,

      regiao_especial_id:
        regiaoSelecionada?.id || null,

      regiao_especial_nome:
        regiaoSelecionada?.nome || null,

      aviso_motorista:
        [...avisos].join(" | ") || null,

    };

    const {
      data: cotacao,
      error: erroCotacao,
    } = await db
      .from("nerocar_cotacoes")
      .insert(dadosCotacao)
      .select("id,expires_at")
      .single();

    if (erroCotacao || !cotacao) {
      throw new Error(
        "Não foi possível registrar a cotação."
      );
    }

    // RETORNAR RESULTADO AO PASSAGEIRO

    return responder({

      success: true,

      cotacao_id: cotacao.id,
      cidade_id: cidadeId,

      expires_at: cotacao.expires_at,

      vehicle_type: modalidade,

      pickup_address: origem,

      destination_address: destino,
      paradas,

      distance_km: distanciaKm,

      route_duration_minutes: duracaoMinutos,

      tariff_type: tipoTarifa,

      tarifa_minima: tarifaMinima,

      tariff_per_km: valorKm,

      valor_base: arredondar(valorBase),

      limite_km_adicional: limiteAdicional,

      valor_km_adicional: valorKmAdicional,

      extra_distance_km: kmExcedente,

      extra_fare: valorAdicional,
      adicional_paradas: adicionalParadas,

      fare: valorTotal,

      regiao_especial:
        regiaoSelecionada?.nome || null,

      aviso_motorista:
        [...avisos].join(" | ") || null,

      geometry: geometry,

      message: "Tarifa calculada com sucesso.",

    });

  } catch (erro) {

    console.error(
      "Erro no cálculo da tarifa:",
      erro instanceof Error
        ? erro.message
        : "Erro interno"
    );

    return responder({
      success: false,
      message: "Não foi possível calcular a tarifa. Tente novamente.",
    }, 500);

  }

});
