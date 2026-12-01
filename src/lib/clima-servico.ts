// Orquestração do clima no servidor (rota /api/clima): confere o empreendimento (com o login de quem
// chama), usa o cache por hora/dia e só então chama o provedor. As dependências entram por
// parâmetro para testar sem rede e sem banco.
import {
  cacheValido,
  chaveCache,
  lerDiaObservado,
  lerGeocodificacao,
  lerPrevisao,
  urlDoDia,
  urlGeocodificacao,
  urlPrevisao,
  type ConfigClima,
} from "./clima";

export interface PedidoClima {
  tipo: "previsao" | "dia" | "geocodificar";
  empreendimentoId?: string;
  data?: string; // AAAA-MM-DD (tipo "dia")
  termo?: string; // tipo "geocodificar"
}

export interface RegistroCache {
  chave: string;
  tipo: "previsao" | "dia";
  data: string | null;
  latitude: number;
  longitude: number;
  dados: unknown;
  obtido_em: string;
}

export interface DependenciasClima {
  cfg: ConfigClima;
  agora: Date;
  hoje: string; // AAAA-MM-DD no fuso do Brasil
  lerEmpreendimento: (
    id: string,
  ) => Promise<{ latitude: number | null; longitude: number | null } | null>;
  lerCache: (empreendimentoId: string, chave: string) => Promise<RegistroCache | null>;
  gravarCache: (empreendimentoId: string, r: Omit<RegistroCache, "obtido_em">) => Promise<void>;
  buscar: (url: string) => Promise<unknown>; // JSON do provedor (lança em erro)
}

export interface RespostaClima {
  status: number;
  corpo: unknown;
}

const dataValida = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function atenderClima(p: PedidoClima, d: DependenciasClima): Promise<RespostaClima> {
  if (p.tipo === "geocodificar") {
    const termo = (p.termo ?? "").trim();
    if (termo.length < 2) return { status: 400, corpo: { erro: "Digite ao menos 2 letras." } };
    try {
      return {
        status: 200,
        corpo: {
          lugares: lerGeocodificacao(
            (await d.buscar(urlGeocodificacao(d.cfg, termo.slice(0, 80)))) as never,
          ),
        },
      };
    } catch {
      return { status: 502, corpo: { erro: "Serviço de localização indisponível." } };
    }
  }

  if (!p.empreendimentoId) return { status: 400, corpo: { erro: "Empreendimento não informado." } };
  if (p.tipo === "dia" && !dataValida(p.data))
    return { status: 400, corpo: { erro: "Data inválida." } };
  if (p.tipo === "dia" && p.data! > d.hoje)
    return { status: 400, corpo: { erro: "Dia ainda não aconteceu: use a previsão." } };

  const emp = await d.lerEmpreendimento(p.empreendimentoId);
  if (!emp) return { status: 404, corpo: { erro: "Empreendimento não encontrado." } };
  if (emp.latitude === null || emp.longitude === null)
    return {
      status: 409,
      corpo: { erro: "Cadastre a localização do empreendimento para obter o clima." },
    };

  const chave = chaveCache(p.tipo, d.agora, p.data);
  const cache = await d.lerCache(p.empreendimentoId, chave).catch(() => null);
  const mesmoLugar =
    cache &&
    Number(cache.latitude) === Number(emp.latitude) &&
    Number(cache.longitude) === Number(emp.longitude);
  if (cache && mesmoLugar && cacheValido(cache, d.agora, d.hoje))
    return { status: 200, corpo: { dados: cache.dados, obtido_em: cache.obtido_em, cache: true } };

  try {
    const url =
      p.tipo === "previsao"
        ? urlPrevisao(d.cfg, emp.latitude, emp.longitude)
        : urlDoDia(d.cfg, emp.latitude, emp.longitude, p.data!, d.hoje);
    const bruto = await d.buscar(url);
    const dados =
      p.tipo === "previsao"
        ? lerPrevisao(bruto as never)
        : lerDiaObservado(bruto as never, p.data!);
    if (!dados || (Array.isArray(dados) && !dados.length)) throw new Error("vazio");
    await d
      .gravarCache(p.empreendimentoId, {
        chave,
        tipo: p.tipo,
        data: p.tipo === "dia" ? p.data! : null,
        latitude: emp.latitude,
        longitude: emp.longitude,
        dados,
      })
      .catch(() => undefined); // sem cache, a resposta vale do mesmo jeito
    return { status: 200, corpo: { dados, obtido_em: d.agora.toISOString(), cache: false } };
  } catch {
    // provedor fora: devolve o último que houver (mesmo vencido), avisando
    if (cache && mesmoLugar)
      return {
        status: 200,
        corpo: { dados: cache.dados, obtido_em: cache.obtido_em, cache: true, desatualizado: true },
      };
    return {
      status: 502,
      corpo: { erro: "Clima não obtido automaticamente (provedor indisponível)." },
    };
  }
}

// Configuração pelas variáveis de ambiente (sem chave = endpoint gratuito, só para desenvolvimento).
export function configDoAmbiente(env: Record<string, string | undefined>): ConfigClima {
  return {
    provedor: "open-meteo", // CLIMA_PROVEDOR: só "open-meteo" por enquanto
    apiUrl: env["CLIMA_API_URL"] ?? "",
    apiKey: env["CLIMA_API_KEY"] ?? "",
  };
}

// "Hoje" no fuso de São Paulo (o servidor roda em UTC).
export const hojeNoBrasil = (agora: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
