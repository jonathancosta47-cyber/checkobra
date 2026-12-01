// Clima do Diário de Obra: provedor trocável (começa com a Open-Meteo), código WMO em texto e
// ícone, previsão de 7 dias, observado do dia por turno (manhã, tarde, noite), sugestão de
// praticabilidade (configurável; é só sugestão) e validade do cache. Só lógica, sem rede.

// ───────────── provedor ─────────────

export interface ConfigClima {
  provedor: "open-meteo";
  apiUrl: string; // base da previsão (forecast)
  apiKey: string; // "" = endpoint gratuito (só uso não comercial)
}

export const ATRIBUICAO_CLIMA = "Dados meteorológicos: Open-Meteo.com (CC BY 4.0)";

// Endpoints da Open-Meteo: gratuitos sem chave; com chave, os "customer-" da API comercial.
export function urlsOpenMeteo(cfg: ConfigClima) {
  const comercial = !!cfg.apiKey;
  const base =
    cfg.apiUrl ||
    (comercial
      ? "https://customer-api.open-meteo.com/v1/forecast"
      : "https://api.open-meteo.com/v1/forecast");
  return {
    previsao: base,
    historico: comercial
      ? "https://customer-archive-api.open-meteo.com/v1/archive"
      : "https://archive-api.open-meteo.com/v1/archive",
    geocodificacao: comercial
      ? "https://customer-geocoding-api.open-meteo.com/v1/search"
      : "https://geocoding-api.open-meteo.com/v1/search",
  };
}

const DIARIAS =
  "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max";
const HORARIAS = "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m";

const comChave = (u: URL, cfg: ConfigClima) => {
  if (cfg.apiKey) u.searchParams.set("apikey", cfg.apiKey);
  return u.toString();
};

export function urlPrevisao(cfg: ConfigClima, lat: number, lon: number) {
  const u = new URL(urlsOpenMeteo(cfg).previsao);
  u.searchParams.set("latitude", String(lat));
  u.searchParams.set("longitude", String(lon));
  u.searchParams.set("daily", DIARIAS);
  u.searchParams.set("timezone", "America/Sao_Paulo");
  u.searchParams.set("forecast_days", "7");
  return comChave(u, cfg);
}

// Hora a hora de um dia: hoje e dias recentes pela previsão (com past_days); dias antigos pelo arquivo.
export function urlDoDia(cfg: ConfigClima, lat: number, lon: number, data: string, hoje: string) {
  const antigo = diasEntreDatas(data, hoje) > 5;
  const u = new URL(antigo ? urlsOpenMeteo(cfg).historico : urlsOpenMeteo(cfg).previsao);
  u.searchParams.set("latitude", String(lat));
  u.searchParams.set("longitude", String(lon));
  u.searchParams.set("hourly", HORARIAS);
  u.searchParams.set("timezone", "America/Sao_Paulo");
  u.searchParams.set("start_date", data);
  u.searchParams.set("end_date", data);
  return comChave(u, cfg);
}

export function urlGeocodificacao(cfg: ConfigClima, termo: string) {
  const u = new URL(urlsOpenMeteo(cfg).geocodificacao);
  u.searchParams.set("name", termo);
  u.searchParams.set("count", "8");
  u.searchParams.set("language", "pt");
  u.searchParams.set("countryCode", "BR");
  return comChave(u, cfg);
}

const diasEntreDatas = (de: string, ate: string) =>
  Math.round(
    (Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10)) -
      Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10))) /
      86400000,
  );

// ───────────── código WMO ─────────────

export type IconeClima =
  | "sol"
  | "sol_nuvem"
  | "nuvem"
  | "neblina"
  | "garoa"
  | "chuva"
  | "chuva_forte"
  | "tempestade"
  | "neve"
  | "desconhecido";
export interface Tempo {
  texto: string;
  icone: IconeClima;
  severidade: number; // 0 (céu limpo) a 9 (tempestade com granizo)
}

const WMO: Record<number, Tempo> = {
  0: { texto: "Céu limpo", icone: "sol", severidade: 0 },
  1: { texto: "Predominantemente limpo", icone: "sol_nuvem", severidade: 1 },
  2: { texto: "Parcialmente nublado", icone: "sol_nuvem", severidade: 1 },
  3: { texto: "Nublado", icone: "nuvem", severidade: 2 },
  45: { texto: "Neblina", icone: "neblina", severidade: 2 },
  48: { texto: "Neblina com geada", icone: "neblina", severidade: 3 },
  51: { texto: "Garoa fraca", icone: "garoa", severidade: 3 },
  53: { texto: "Garoa moderada", icone: "garoa", severidade: 3 },
  55: { texto: "Garoa forte", icone: "garoa", severidade: 4 },
  56: { texto: "Garoa congelante", icone: "garoa", severidade: 4 },
  57: { texto: "Garoa congelante forte", icone: "garoa", severidade: 5 },
  61: { texto: "Chuva fraca", icone: "chuva", severidade: 4 },
  63: { texto: "Chuva moderada", icone: "chuva", severidade: 5 },
  65: { texto: "Chuva forte", icone: "chuva_forte", severidade: 7 },
  66: { texto: "Chuva congelante", icone: "chuva", severidade: 6 },
  67: { texto: "Chuva congelante forte", icone: "chuva_forte", severidade: 7 },
  71: { texto: "Neve fraca", icone: "neve", severidade: 5 },
  73: { texto: "Neve moderada", icone: "neve", severidade: 6 },
  75: { texto: "Neve forte", icone: "neve", severidade: 7 },
  77: { texto: "Grãos de neve", icone: "neve", severidade: 5 },
  80: { texto: "Pancadas de chuva fracas", icone: "chuva", severidade: 4 },
  81: { texto: "Pancadas de chuva moderadas", icone: "chuva", severidade: 6 },
  82: { texto: "Pancadas de chuva fortes", icone: "chuva_forte", severidade: 7 },
  85: { texto: "Pancadas de neve", icone: "neve", severidade: 6 },
  86: { texto: "Pancadas de neve fortes", icone: "neve", severidade: 7 },
  95: { texto: "Tempestade", icone: "tempestade", severidade: 8 },
  96: { texto: "Tempestade com granizo", icone: "tempestade", severidade: 9 },
  99: { texto: "Tempestade com granizo forte", icone: "tempestade", severidade: 9 },
};

export const tempoDoCodigo = (codigo: number | null | undefined): Tempo =>
  (codigo !== null && codigo !== undefined && WMO[codigo]) || {
    texto: "Sem informação",
    icone: "desconhecido",
    severidade: -1,
  };
export const ehTempestade = (codigo: number | null | undefined) => (codigo ?? 0) >= 95;

// ───────────── previsão (7 dias) ─────────────

export interface DiaPrevisao {
  data: string;
  codigo: number | null;
  tmin: number | null;
  tmax: number | null;
  chuva: number | null; // mm
  probabilidade: number | null; // %
  ventoMax: number | null; // km/h
}

interface RespostaDiaria {
  daily?: {
    time?: string[];
    weather_code?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
  };
}

export function lerPrevisao(r: RespostaDiaria): DiaPrevisao[] {
  const d = r.daily;
  if (!d?.time) return [];
  return d.time.map((data, k) => ({
    data,
    codigo: d.weather_code?.[k] ?? null,
    tmin: d.temperature_2m_min?.[k] ?? null,
    tmax: d.temperature_2m_max?.[k] ?? null,
    chuva: d.precipitation_sum?.[k] ?? null,
    probabilidade: d.precipitation_probability_max?.[k] ?? null,
    ventoMax: d.wind_speed_10m_max?.[k] ?? null,
  }));
}

// ───────────── observado do dia, por turno ─────────────

export type Turno = "manha" | "tarde" | "noite";
export const TURNOS: { turno: Turno; rotulo: string; de: number; ate: number }[] = [
  { turno: "manha", rotulo: "Manhã", de: 7, ate: 12 },
  { turno: "tarde", rotulo: "Tarde", de: 12, ate: 17 },
  { turno: "noite", rotulo: "Noite", de: 17, ate: 22 },
];

export interface RegraPraticavel {
  chuvaMm: number; // chuva no turno a partir da qual o turno é impraticável
  tempestade: boolean; // tempestade no turno = impraticável
}
export const REGRA_PADRAO: RegraPraticavel = { chuvaMm: 5, tempestade: true };

export interface TurnoClima {
  turno: Turno;
  codigo: number | null; // condição predominante
  chuva: number; // mm acumulados no turno
  tempestade: boolean;
  praticavelSugerido: boolean;
}
export interface DiaObservado {
  data: string;
  turnos: TurnoClima[];
  tmin: number | null;
  tmax: number | null;
  ventoMax: number | null;
  umidade: number | null; // média do dia (%)
  chuva: number; // total do dia (mm)
}

interface RespostaHoraria {
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    precipitation?: (number | null)[];
    weather_code?: (number | null)[];
    wind_speed_10m?: (number | null)[];
  };
}

const arred = (n: number, casas = 1) => Math.round(n * 10 ** casas) / 10 ** casas;
const nums = (xs: (number | null | undefined)[]) =>
  xs.filter((x): x is number => typeof x === "number");

// Condição predominante: o código mais frequente; empate = o mais severo.
export function predominante(codigos: (number | null)[]): number | null {
  const cont = new Map<number, number>();
  for (const c of nums(codigos)) cont.set(c, (cont.get(c) ?? 0) + 1);
  let melhor: number | null = null;
  let n = 0;
  for (const [c, q] of cont)
    if (
      q > n ||
      (q === n && melhor !== null && tempoDoCodigo(c).severidade > tempoDoCodigo(melhor).severidade)
    ) {
      melhor = c;
      n = q;
    }
  return melhor;
}

export const praticavelPelaRegra = (
  chuva: number,
  tempestade: boolean,
  regra: RegraPraticavel = REGRA_PADRAO,
) => !(chuva >= regra.chuvaMm || (regra.tempestade && tempestade));

export function lerDiaObservado(
  r: RespostaHoraria,
  data: string,
  regra: RegraPraticavel = REGRA_PADRAO,
): DiaObservado | null {
  const h = r.hourly;
  if (!h?.time?.length) return null;
  const idx = h.time.map((t, k) => ({ t, k })).filter((x) => x.t.startsWith(data));
  if (!idx.length) return null;
  const de = (f: (number | null)[] | undefined) => idx.map((x) => f?.[x.k] ?? null);
  const turnos = TURNOS.map(({ turno, de: ini, ate }) => {
    const ks = idx.filter((x) => {
      const hora = Number(x.t.slice(11, 13));
      return hora >= ini && hora < ate;
    });
    const codigos = ks.map((x) => h.weather_code?.[x.k] ?? null);
    const chuva = arred(nums(ks.map((x) => h.precipitation?.[x.k])).reduce((s, v) => s + v, 0));
    const tempestade = codigos.some((c) => ehTempestade(c));
    return {
      turno,
      codigo: predominante(codigos),
      chuva,
      tempestade,
      praticavelSugerido: praticavelPelaRegra(chuva, tempestade, regra),
    };
  });
  const temps = nums(de(h.temperature_2m));
  const umid = nums(de(h.relative_humidity_2m));
  const vento = nums(de(h.wind_speed_10m));
  return {
    data,
    turnos,
    tmin: temps.length ? Math.min(...temps) : null,
    tmax: temps.length ? Math.max(...temps) : null,
    ventoMax: vento.length ? Math.max(...vento) : null,
    umidade: umid.length ? Math.round(umid.reduce((s, v) => s + v, 0) / umid.length) : null,
    chuva: arred(nums(de(h.precipitation)).reduce((s, v) => s + v, 0)),
  };
}

// ───────────── cache ─────────────

// Previsão: uma por empreendimento, vale até virar a hora. Observado: de dia passado vale para sempre (já aconteceu);
// de hoje, até virar a hora.
export function chaveCache(tipo: "previsao" | "dia", _agora: Date, data?: string) {
  // uma previsão por empreendimento (sobrescrita a cada busca): se o provedor cair, a última serve
  return tipo === "previsao" ? "previsao" : `dia:${data}`;
}
export function cacheValido(
  r: { tipo: string; data?: string | null; obtido_em: string },
  agora: Date,
  hoje: string,
): boolean {
  const obtido = new Date(r.obtido_em);
  const mesmaHora = obtido.toISOString().slice(0, 13) === agora.toISOString().slice(0, 13);
  if (r.tipo === "previsao") return mesmaHora;
  // dia: passado e obtido depois que o dia terminou = definitivo; hoje = até virar a hora
  if (r.data && r.data < hoje) return obtido.toISOString().slice(0, 10) > r.data || mesmaHora;
  return mesmaHora;
}

// ───────────── geocodificação ─────────────

export interface LugarGeo {
  nome: string;
  uf: string;
  latitude: number;
  longitude: number;
}
export function lerGeocodificacao(r: {
  results?: {
    name: string;
    admin1?: string;
    latitude: number;
    longitude: number;
    country_code?: string;
  }[];
}): LugarGeo[] {
  return (r.results ?? [])
    .filter((x) => !x.country_code || x.country_code === "BR")
    .map((x) => ({
      nome: x.name,
      uf: ufDoEstado(x.admin1 ?? ""),
      latitude: x.latitude,
      longitude: x.longitude,
    }));
}

const UFS: Record<string, string> = {
  acre: "AC",
  alagoas: "AL",
  amapa: "AP",
  amazonas: "AM",
  bahia: "BA",
  ceara: "CE",
  "distrito federal": "DF",
  "espirito santo": "ES",
  goias: "GO",
  maranhao: "MA",
  "mato grosso": "MT",
  "mato grosso do sul": "MS",
  "minas gerais": "MG",
  para: "PA",
  paraiba: "PB",
  parana: "PR",
  pernambuco: "PE",
  piaui: "PI",
  "rio de janeiro": "RJ",
  "rio grande do norte": "RN",
  "rio grande do sul": "RS",
  rondonia: "RO",
  roraima: "RR",
  "santa catarina": "SC",
  "sao paulo": "SP",
  sergipe: "SE",
  tocantins: "TO",
};
export const ufDoEstado = (estado: string) =>
  UFS[estado.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()] ??
  estado.slice(0, 2).toUpperCase();

export const textoDaCoordenada = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(4)}° ${lon < 0 ? "O" : "L"}`;
