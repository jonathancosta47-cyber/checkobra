// Ponto eletrônico dos funcionários próprios (REP-P, Portaria MTP 671/2021): cerca virtual (círculo
// e polígono), CNO, escalas, cálculo da jornada (normais, extras 50%/100%, noturnas com hora
// reduzida, atrasos, faltas, intervalo, interjornada, tolerância do art. 58 §1º da CLT),
// tratamentos sem alterar a marcação original, banco de horas, período de fechamento e o hash
// encadeado das marcações. Só lógica. Regras trabalhistas aqui são PARÂMETROS configuráveis: a
// empresa confere com o RH/jurídico e com a convenção coletiva.

// ───────────── geografia: cerca virtual ─────────────

export interface Ponto {
  lat: number;
  lng: number;
}
// Distância em metros (haversine).
export function distanciaM(a: Ponto, b: Ponto): number {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Ponto no polígono (lat/lng como plano; vale para canteiros de algumas centenas de metros).
export function dentroPoligono(p: Ponto, poligono: Ponto[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i]!;
    const b = poligono[j]!;
    if (
      a.lat > p.lat !== b.lat > p.lat &&
      p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng
    )
      dentro = !dentro;
  }
  return dentro;
}
export interface Cerca {
  id: string;
  empreendimento_id: string;
  cno_id: string | null;
  tipo: "circulo" | "poligono";
  lat: number | null;
  lng: number | null;
  raio_m: number | null;
  poligono: Ponto[];
}
export function dentroDaCerca(p: Ponto, c: Cerca): boolean {
  if (c.tipo === "poligono") return c.poligono.length >= 3 && dentroPoligono(p, c.poligono);
  if (c.lat === null || c.lng === null || !c.raio_m) return false;
  return distanciaM(p, { lat: c.lat, lng: c.lng }) <= c.raio_m;
}
// Primeira cerca que contém o ponto (a precisão do GPS, se for de até 50 m, conta a favor).
export function cercaDoPonto(p: Ponto, cercas: Cerca[], precisaoM = 0): Cerca | null {
  // GPS impreciso (mais de 50 m) não ganha folga
  const folga = precisaoM > 0 && precisaoM <= 50 ? precisaoM : 0;
  return (
    cercas.find((c) => dentroDaCerca(p, c)) ??
    (folga
      ? (cercas.find(
          (c) =>
            c.tipo === "circulo" &&
            c.lat !== null &&
            c.lng !== null &&
            !!c.raio_m &&
            distanciaM(p, { lat: c.lat, lng: c.lng }) <= c.raio_m + folga,
        ) ?? null)
      : null)
  );
}

// ───────────── CNO ─────────────

// CNO (Cadastro Nacional de Obras): 12 dígitos, exibido como 00.000.00000/00. Aqui só o formato;
// TODO: validar o dígito verificador quando a regra oficial for confirmada (não inventamos o cálculo).
export const soDigitos = (s: string) => s.replace(/\D/g, "");
export const cnoFormatoValido = (cno: string) => /^\d{12}$/.test(soDigitos(cno));
export function mascararCno(cno: string): string {
  const d = soDigitos(cno).slice(0, 12);
  const partes = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 10), d.slice(10, 12)];
  let r = partes[0]!;
  if (d.length > 2) r += `.${partes[1]}`;
  if (d.length > 5) r += `.${partes[2]}`;
  if (d.length > 10) r += `/${partes[3]}`;
  return r;
}

// ───────────── horário local ─────────────

// Data e minuto do dia no fuso da obra (Brasília por padrão; AC/AM e outros fusos configuráveis).
export function local(iso: string, fuso = "America/Sao_Paulo"): { data: string; min: number } {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return {
    data: `${v("year")}-${v("month")}-${v("day")}`,
    min: Number(v("hour")) * 60 + Number(v("minute")),
  };
}
const hhmm = (s: string) => {
  const [h, m] = s.split(":").map(Number) as [number, number];
  return h * 60 + m;
};
export const fmtMin = (min: number) => {
  const s = min < 0 ? "-" : "";
  const a = Math.abs(Math.round(min));
  return `${s}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};
const diaDaSemana = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay(); // 0 = domingo
const somarDias = (data: string, n: number) => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// ───────────── escalas ─────────────

export interface DiaEscala {
  dow: number; // 0 = domingo
  entrada: string; // "07:00"
  saida: string; // "17:00"
  intervalo_min: number;
}
export type Escala =
  | { tipo: "semanal"; dias: DiaEscala[] }
  | { tipo: "12x36"; inicio_ciclo: string; entrada: string; saida: string; intervalo_min: number };

export interface JornadaPrevista {
  trabalha: boolean;
  entrada: number; // minuto do dia
  saida: number; // pode passar de 1440 (vira a noite)
  intervalo: number;
  minutos: number; // previsto trabalhado
}
const FOLGA: JornadaPrevista = { trabalha: false, entrada: 0, saida: 0, intervalo: 0, minutos: 0 };
export function jornadaDoDia(
  escala: Escala,
  data: string,
  feriados: ReadonlySet<string>,
): JornadaPrevista {
  if (feriados.has(data)) return FOLGA;
  let d: { entrada: string; saida: string; intervalo_min: number } | undefined;
  if (escala.tipo === "semanal") d = escala.dias.find((x) => x.dow === diaDaSemana(data));
  else {
    const dias = Math.round(
      (Date.parse(`${data}T12:00:00Z`) - Date.parse(`${escala.inicio_ciclo}T12:00:00Z`)) / 864e5,
    );
    if (dias >= 0 && dias % 2 === 0) d = escala;
  }
  if (!d) return FOLGA;
  const entrada = hhmm(d.entrada);
  let saida = hhmm(d.saida);
  if (saida <= entrada) saida += 1440;
  return {
    trabalha: true,
    entrada,
    saida,
    intervalo: d.intervalo_min,
    minutos: saida - entrada - d.intervalo_min,
  };
}
export const cargaSemanal = (escala: Escala) =>
  escala.tipo === "semanal"
    ? escala.dias.reduce((s, d) => {
        let sa = hhmm(d.saida);
        const en = hhmm(d.entrada);
        if (sa <= en) sa += 1440;
        return s + sa - en - d.intervalo_min;
      }, 0)
    : null;

// Modelos de escala (a empresa ajusta). Construção civil, 44 h semanais.
export const ESCALAS_MODELO: { nome: string; escala: Escala }[] = [
  {
    nome: "44h seg–sex (seg–qui 07–17, sex 07–16)",
    escala: {
      tipo: "semanal",
      dias: [1, 2, 3, 4]
        .map((dow) => ({ dow, entrada: "07:00", saida: "17:00", intervalo_min: 60 }))
        .concat({
          dow: 5,
          entrada: "07:00",
          saida: "16:00",
          intervalo_min: 60,
        }),
    },
  },
  {
    nome: "44h 5x2 com sábado (seg–sex 07–16, sáb 07–11)",
    escala: {
      tipo: "semanal",
      dias: [1, 2, 3, 4, 5]
        .map((dow) => ({ dow, entrada: "07:00", saida: "16:00", intervalo_min: 60 }))
        .concat({ dow: 6, entrada: "07:00", saida: "11:00", intervalo_min: 0 }),
    },
  },
  {
    nome: "12x36 (07–19)",
    escala: {
      tipo: "12x36",
      inicio_ciclo: "2026-01-01",
      entrada: "07:00",
      saida: "19:00",
      intervalo_min: 60,
    },
  },
];

// ───────────── configuração ─────────────

export interface RegrasPonto {
  tolerancia_marcacao_min: number; // CLT art. 58 §1º: até 5 min por marcação…
  tolerancia_diaria_min: number; // …e até 10 min no dia
  noturno_inicio: string; // "22:00"
  noturno_fim: string; // "05:00"
  hora_noturna_reduzida: boolean; // 52'30" (CLT art. 73 §1º)
  intervalo_minimo_min: number; // jornada > 6 h
  interjornada_min_h: number; // 11 h (CLT art. 66)
}
export const REGRAS_PADRAO: RegrasPonto = {
  tolerancia_marcacao_min: 5,
  tolerancia_diaria_min: 10,
  noturno_inicio: "22:00",
  noturno_fim: "05:00",
  hora_noturna_reduzida: true,
  intervalo_minimo_min: 60,
  interjornada_min_h: 11,
};

// ───────────── marcações e tratamentos ─────────────

export interface Marcacao {
  id: string;
  nsr: number;
  data_hora: string; // ISO
  dentro_cerca: boolean | null;
  offline: boolean;
}
export type TipoTratamento = "inclusao" | "desconsiderar" | "abono" | "anular";
export interface Tratamento {
  id: string;
  tipo: TipoTratamento;
  data: string; // dia
  marcacao_id: string | null; // desconsiderar
  data_hora: string | null; // inclusão
  minutos: number | null; // abono (null = dia inteiro)
  tratamento_id: string | null; // anular
  motivo: string;
}
export interface MarcacaoEfetiva {
  id: string;
  data_hora: string;
  origem: "registro" | "inclusao";
  dentro_cerca: boolean | null;
  offline: boolean;
}
// Marcações válidas depois dos tratamentos (a marcação original nunca muda: só deixa de contar).
export function aplicarTratamentos(ms: Marcacao[], ts: Tratamento[]): MarcacaoEfetiva[] {
  const anulados = new Set(
    ts.filter((t) => t.tipo === "anular" && t.tratamento_id).map((t) => t.tratamento_id!),
  );
  const vivos = ts.filter((t) => t.tipo !== "anular" && !anulados.has(t.id));
  const fora = new Set(
    vivos.filter((t) => t.tipo === "desconsiderar" && t.marcacao_id).map((t) => t.marcacao_id!),
  );
  return [
    ...ms
      .filter((m) => !fora.has(m.id))
      .map((m) => ({
        id: m.id,
        data_hora: m.data_hora,
        origem: "registro" as const,
        dentro_cerca: m.dentro_cerca,
        offline: m.offline,
      })),
    ...vivos
      .filter((t) => t.tipo === "inclusao" && t.data_hora)
      .map((t) => ({
        id: t.id,
        data_hora: t.data_hora!,
        origem: "inclusao" as const,
        dentro_cerca: null,
        offline: false,
      })),
  ].sort((a, b) => a.data_hora.localeCompare(b.data_hora));
}

// Agrupa as marcações em jornadas: com marcação em aberto (ímpar) a jornada continua por até 16 h;
// fechada (par), uma nova começa depois de 4 h. Assim a jornada que vira a noite fica no dia em que
// começou e o intervalo de almoço não parte o dia.
export function agruparJornadas<T extends { data_hora: string }>(
  ms: T[],
  fuso?: string,
): Map<string, T[]> {
  const r = new Map<string, T[]>();
  let atual: T[] = [];
  let dia = "";
  for (const m of [...ms].sort((a, b) => a.data_hora.localeCompare(b.data_hora))) {
    const ultima = atual.at(-1);
    const gap = ultima ? Date.parse(m.data_hora) - Date.parse(ultima.data_hora) : Infinity;
    if (gap > (atual.length % 2 === 1 ? 16 : 4) * 3600e3) {
      if (atual.length) r.set(dia, [...(r.get(dia) ?? []), ...atual]);
      atual = [];
      dia = local(m.data_hora, fuso).data;
    }
    atual.push(m);
  }
  if (atual.length) r.set(dia, [...(r.get(dia) ?? []), ...atual]);
  return r;
}

export type TipoMarcacao = "entrada" | "saida_intervalo" | "volta_intervalo" | "saida";
export const ROTULO_MARCACAO: Record<TipoMarcacao, string> = {
  entrada: "Entrada",
  saida_intervalo: "Saída para intervalo",
  volta_intervalo: "Volta do intervalo",
  saida: "Saída",
};
// Próxima marcação sugerida pela quantidade já feita na jornada (com intervalo previsto).
export function proximaMarcacao(feitas: number, comIntervalo = true): TipoMarcacao {
  const seq: TipoMarcacao[] = comIntervalo
    ? ["entrada", "saida_intervalo", "volta_intervalo", "saida"]
    : ["entrada", "saida"];
  return seq[feitas % seq.length]!;
}

// ───────────── cálculo do dia ─────────────

export type Inconsistencia =
  | "marcacao_impar"
  | "fora_da_cerca"
  | "offline"
  | "intervalo_curto"
  | "interjornada_curta"
  | "falta"
  | "sem_escala";
export const ROTULO_INCONSISTENCIA: Record<Inconsistencia, string> = {
  marcacao_impar: "Marcação ímpar",
  fora_da_cerca: "Marcação fora da área",
  offline: "Coletada offline",
  intervalo_curto: "Intervalo menor que o mínimo",
  interjornada_curta: "Interjornada menor que o mínimo",
  falta: "Falta",
  sem_escala: "Trabalho em dia de folga/feriado",
};

export interface Dia {
  data: string;
  previsto: number;
  trabalhado: number; // minutos reais
  normais: number;
  extras50: number;
  extras100: number;
  noturnas: number; // minutos computados (com a hora reduzida)
  atraso: number;
  saidaAntecipada: number;
  falta: number; // minutos de falta (dia inteiro = previsto)
  abono: number;
  intervalo: number | null; // intervalo feito
  inconsistencias: Inconsistencia[];
}

// Minutos noturnos reais dentro de [a, b) (minutos contados a partir do dia; atravessa a meia-noite).
function minutosNoturnos(a: number, b: number, regras: RegrasPonto) {
  const ini = hhmm(regras.noturno_inicio);
  const fim = hhmm(regras.noturno_fim);
  let total = 0;
  for (let dia = -1440; dia <= 2880; dia += 1440) {
    const n0 = dia + ini;
    const n1 = dia + (fim <= ini ? fim + 1440 : fim);
    total += Math.max(0, Math.min(b, n1) - Math.max(a, n0));
  }
  return total;
}

export function calcularDia(p: {
  data: string;
  marcacoes: { data_hora: string; dentro_cerca: boolean | null; offline: boolean }[];
  jornada: JornadaPrevista;
  regras: RegrasPonto;
  abonoMin: number | null; // null = sem abono; Infinity = dia inteiro
  ultimaSaidaAnterior: string | null; // ISO
  fuso?: string;
}): Dia {
  const { jornada: j, regras: r } = p;
  const inc = new Set<Inconsistencia>();
  const base = p.data;
  // minutos desde a meia-noite do dia (a saída depois da meia-noite passa de 1440)
  const mins = p.marcacoes.map((m) => {
    const l = local(m.data_hora, p.fuso);
    const dd = Math.round(
      (Date.parse(`${l.data}T12:00:00Z`) - Date.parse(`${base}T12:00:00Z`)) / 864e5,
    );
    return l.min + dd * 1440;
  });
  if (p.marcacoes.some((m) => m.dentro_cerca === false)) inc.add("fora_da_cerca");
  if (p.marcacoes.some((m) => m.offline)) inc.add("offline");
  if (mins.length % 2 === 1) inc.add("marcacao_impar");
  const pares: [number, number][] = [];
  for (let k = 0; k + 1 < mins.length; k += 2) pares.push([mins[k]!, mins[k + 1]!]);
  let trabalhado = pares.reduce((s, [a, b]) => s + Math.max(0, b - a), 0);
  const intervalo = pares.length >= 2 ? pares[1]![0] - pares[0]![1] : null;
  if (trabalhado > 6 * 60 && (intervalo === null || intervalo < r.intervalo_minimo_min))
    inc.add("intervalo_curto");
  if (p.ultimaSaidaAnterior && p.marcacoes[0]) {
    const h = (Date.parse(p.marcacoes[0].data_hora) - Date.parse(p.ultimaSaidaAnterior)) / 3600e3;
    if (h < r.interjornada_min_h) inc.add("interjornada_curta");
  }
  // noturnas reais → computadas (hora noturna de 52'30" vale 60')
  const notReais = pares.reduce((s, [a, b]) => s + minutosNoturnos(a, b, r), 0);
  const noturnas = Math.round(r.hora_noturna_reduzida ? (notReais * 60) / 52.5 : notReais);
  if (r.hora_noturna_reduzida) trabalhado += noturnas - notReais;

  // a jornada prevista também conta a hora noturna reduzida (22h–05h previstas = 8 h)
  const notPrev = j.trabalha ? minutosNoturnos(j.entrada, j.saida, r) : 0;
  const previsto =
    j.minutos + (r.hora_noturna_reduzida ? Math.round((notPrev * 60) / 52.5) - notPrev : 0);
  const jp = { ...j, minutos: previsto };
  const abono = p.abonoMin === null ? 0 : Math.min(p.abonoMin, previsto);
  const dia: Dia = {
    data: p.data,
    previsto,
    trabalhado,
    normais: 0,
    extras50: 0,
    extras100: 0,
    noturnas,
    atraso: 0,
    saidaAntecipada: 0,
    falta: 0,
    abono,
    intervalo,
    inconsistencias: [],
  };
  if (!j.trabalha) {
    if (trabalhado > 0) {
      dia.extras100 = trabalhado;
      inc.add("sem_escala");
    }
    dia.inconsistencias = [...inc];
    return dia;
  }
  if (!mins.length) {
    dia.falta = Math.max(0, jp.minutos - abono);
    if (dia.falta) inc.add("falta");
    dia.normais = abono;
    dia.inconsistencias = [...inc];
    return dia;
  }
  // tolerância (CLT art. 58 §1º): variações de até 5 min por marcação e 10 min no dia não contam
  const entrada = mins[0]!;
  const saida = mins.at(-1)!;
  const varEntrada = entrada - j.entrada; // + atrasou, − chegou antes
  const varSaida = saida - j.saida; // − saiu antes, + ficou depois
  const variacoes = [Math.abs(varEntrada), Math.abs(varSaida)];
  const dentroTolerancia =
    variacoes.every((v) => v <= r.tolerancia_marcacao_min) &&
    variacoes.reduce((s, v) => s + v, 0) <= r.tolerancia_diaria_min &&
    mins.length % 2 === 0;
  if (dentroTolerancia) {
    dia.normais = jp.minutos;
  } else {
    // atraso e saída antecipada pelo relógio, limitados ao que de fato faltou trabalhar
    const deficit = Math.max(0, jp.minutos - trabalhado);
    dia.atraso = Math.min(Math.max(0, varEntrada), deficit);
    dia.saidaAntecipada = Math.min(Math.max(0, -varSaida), deficit - dia.atraso);
    const abonado = Math.min(abono, deficit);
    dia.normais = Math.min(trabalhado, jp.minutos) + abonado;
    dia.extras50 = Math.max(0, trabalhado - jp.minutos);
    // o abono cobre primeiro o atraso, depois a saída antecipada
    let resto = abonado;
    const cobreAtraso = Math.min(resto, dia.atraso);
    dia.atraso -= cobreAtraso;
    resto -= cobreAtraso;
    dia.saidaAntecipada -= Math.min(resto, dia.saidaAntecipada);
  }
  dia.inconsistencias = [...inc];
  return dia;
}

export interface Totais {
  previsto: number;
  trabalhado: number;
  normais: number;
  extras50: number;
  extras100: number;
  noturnas: number;
  atraso: number;
  saidaAntecipada: number;
  falta: number;
  abono: number;
  diasComFalta: number;
  inconsistencias: number;
}
export function somarTotais(dias: Dia[]): Totais {
  const t: Totais = {
    previsto: 0,
    trabalhado: 0,
    normais: 0,
    extras50: 0,
    extras100: 0,
    noturnas: 0,
    atraso: 0,
    saidaAntecipada: 0,
    falta: 0,
    abono: 0,
    diasComFalta: 0,
    inconsistencias: 0,
  };
  for (const d of dias) {
    t.previsto += d.previsto;
    t.trabalhado += d.trabalhado;
    t.normais += d.normais;
    t.extras50 += d.extras50;
    t.extras100 += d.extras100;
    t.noturnas += d.noturnas;
    t.atraso += d.atraso;
    t.saidaAntecipada += d.saidaAntecipada;
    t.falta += d.falta;
    t.abono += d.abono;
    if (d.falta >= d.previsto && d.previsto > 0) t.diasComFalta++;
    t.inconsistencias += d.inconsistencias.length;
  }
  return t;
}

// Espelho do período: um dia por data, das marcações já tratadas.
export function espelho(p: {
  inicio: string;
  fim: string;
  marcacoes: MarcacaoEfetiva[];
  tratamentos: Tratamento[];
  escala: Escala | null;
  feriados: ReadonlySet<string>;
  regras: RegrasPonto;
  fuso?: string;
}): { dias: Dia[]; totais: Totais } {
  const grupos = agruparJornadas(p.marcacoes, p.fuso);
  const anulados = new Set(
    p.tratamentos.filter((t) => t.tipo === "anular").map((t) => t.tratamento_id),
  );
  const abonos = new Map<string, number>();
  for (const t of p.tratamentos)
    if (t.tipo === "abono" && !anulados.has(t.id))
      abonos.set(t.data, (abonos.get(t.data) ?? 0) + (t.minutos ?? Number.POSITIVE_INFINITY));
  const dias: Dia[] = [];
  let ultimaSaida: string | null = null;
  // a saída da jornada anterior ao período conta para a interjornada
  for (const [d, ms] of [...grupos].sort((a, b) => a[0].localeCompare(b[0])))
    if (d < p.inicio && ms.length) ultimaSaida = ms.at(-1)!.data_hora;
  for (let d = p.inicio; d <= p.fim; d = somarDias(d, 1)) {
    const ms = grupos.get(d) ?? [];
    const j = p.escala ? jornadaDoDia(p.escala, d, p.feriados) : FOLGA;
    const dia = calcularDia({
      data: d,
      marcacoes: ms,
      jornada: j,
      regras: p.regras,
      abonoMin: abonos.get(d) ?? null,
      ultimaSaidaAnterior: ultimaSaida,
      ...(p.fuso ? { fuso: p.fuso } : {}),
    });
    if (!p.escala) dia.inconsistencias = dia.inconsistencias.filter((i) => i !== "sem_escala");
    dias.push(dia);
    if (ms.length) ultimaSaida = ms.at(-1)!.data_hora;
  }
  return { dias, totais: somarTotais(dias) };
}

// ───────────── período de fechamento e banco de horas ─────────────

// Período que contém a data, fechando no dia `diaFechamento` (ex.: 20 → de 21 a 20).
export function periodoDe(data: string, diaFechamento: number): { inicio: string; fim: string } {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  const ultimo = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const dataDe = (ano: number, mes: number, dia: number) => {
    const dt = new Date(Date.UTC(ano, mes - 1, 1));
    const y = dt.getUTCFullYear();
    const mm = dt.getUTCMonth() + 1;
    return `${y}-${String(mm).padStart(2, "0")}-${String(Math.min(dia, ultimo(y, mm))).padStart(2, "0")}`;
  };
  if (diaFechamento >= 28 || diaFechamento <= 0) {
    // mês civil
    return { inicio: dataDe(a, m, 1), fim: dataDe(a, m, 31) };
  }
  if (d > diaFechamento)
    return { inicio: dataDe(a, m, diaFechamento + 1), fim: dataDe(a, m + 1, diaFechamento) };
  return { inicio: dataDe(a, m - 1, diaFechamento + 1), fim: dataDe(a, m, diaFechamento) };
}

export interface LancamentoBanco {
  competencia: string; // AAAA-MM-DD (fim do período)
  minutos: number; // + crédito, − débito
  vencimento: string | null;
}
// Saldo do banco de horas na data: créditos vencidos saem; débitos consomem os créditos mais antigos.
export function saldoBanco(
  ls: LancamentoBanco[],
  hoje: string,
): { saldo: number; vencendo30: number; vencido: number } {
  const creditos = ls
    .filter((l) => l.minutos > 0)
    .map((l) => ({ ...l, resto: l.minutos }))
    .sort((a, b) => a.competencia.localeCompare(b.competencia));
  let debitos = -ls.filter((l) => l.minutos < 0).reduce((s, l) => s + l.minutos, 0);
  for (const c of creditos) {
    const usa = Math.min(c.resto, debitos);
    c.resto -= usa;
    debitos -= usa;
  }
  const em30 = somarDias(hoje, 30);
  let saldo = -debitos;
  let vencendo30 = 0;
  let vencido = 0;
  for (const c of creditos) {
    if (c.vencimento && c.vencimento < hoje) vencido += c.resto;
    else {
      saldo += c.resto;
      if (c.vencimento && c.vencimento <= em30) vencendo30 += c.resto;
    }
  }
  return { saldo, vencendo30, vencido };
}

// ───────────── hash encadeado ─────────────

// Texto que entra no hash (igual ao do banco, gp_hash_texto): hash anterior, NSR, pessoa, data/hora
// em UTC com segundos, coordenadas, offline e origem.
export function textoHash(m: {
  hash_anterior: string;
  nsr: number;
  pessoa_id: string;
  data_hora: string;
  lat: number | null;
  lng: number | null;
  offline: boolean;
  origem: string;
}): string {
  const utc = new Date(m.data_hora).toISOString().slice(0, 19) + "Z";
  const c = (v: number | null) => (v === null ? "" : v.toFixed(6));
  return [
    m.hash_anterior,
    m.nsr,
    m.pessoa_id,
    utc,
    c(m.lat),
    c(m.lng),
    m.offline ? "1" : "0",
    m.origem,
  ].join("|");
}
export async function sha256Hex(texto: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
// Confere a cadeia: cada marcação aponta o hash da anterior e o próprio hash bate com os dados.
export async function verificarCadeia(
  ms: (Parameters<typeof textoHash>[0] & { hash: string })[],
): Promise<{ ok: boolean; quebraNsr: number | null }> {
  const ord = [...ms].sort((a, b) => a.nsr - b.nsr);
  for (let k = 0; k < ord.length; k++) {
    const m = ord[k]!;
    if (k > 0 && (m.nsr !== ord[k - 1]!.nsr + 1 || m.hash_anterior !== ord[k - 1]!.hash))
      return { ok: false, quebraNsr: m.nsr };
    if ((await sha256Hex(textoHash(m))) !== m.hash) return { ok: false, quebraNsr: m.nsr };
  }
  return { ok: true, quebraNsr: null };
}
