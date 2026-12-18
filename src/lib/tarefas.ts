// Agenda e Tarefas: regras puras (sem banco). Status pelo prazo, dias de atraso, recorrência,
// filtros do Kanban, o que aparece na tela "Hoje", carga de trabalho por pessoa e indicadores.
// Datas como texto AAAA-MM-DD (dia de Brasília, como hojeLocal) e hora como HH:MM.
import { diasEntre, fimDaSemana, somarDias } from "./last-planner";
import { semAcento } from "./projetos";

// ───────────── prioridade, origem e vínculos ─────────────

export type Prioridade = "baixa" | "media" | "alta" | "urgente";
export const PRIORIDADES: { v: Prioridade; l: string; tom: "aberta" | "andamento" | "nc" }[] = [
  { v: "baixa", l: "Baixa", tom: "aberta" },
  { v: "media", l: "Média", tom: "aberta" },
  { v: "alta", l: "Alta", tom: "andamento" },
  { v: "urgente", l: "Urgente", tom: "nc" },
];
export const rotuloPrioridade = (p: string) => PRIORIDADES.find((x) => x.v === p)?.l ?? p;
// urgente primeiro
export const pesoPrioridade = (p: string) =>
  ({ urgente: 0, alta: 1, media: 2, baixa: 3 })[p as Prioridade] ?? 2;

export type Origem = "manual" | "ata" | "pendencia" | "modulo";
export const ROTULO_ORIGEM: Record<Origem, string> = {
  manual: "Criada aqui",
  ata: "Ata de reunião",
  pendencia: "Pendência",
  modulo: "Outro módulo",
};

export type TipoVinculo =
  | "prazo"
  | "requisicao"
  | "cotacao"
  | "pedido"
  | "at"
  | "projeto"
  | "sst_inspecao"
  | "medicao"
  | "fvs";
export const ROTULO_VINCULO: Record<TipoVinculo, string> = {
  prazo: "Tarefa do Prazo",
  requisicao: "Requisição",
  cotacao: "Cotação",
  pedido: "Pedido de compra",
  at: "Chamado de AT",
  projeto: "Apontamento de Projetos",
  sst_inspecao: "Inspeção de SST",
  medicao: "Medição",
  fvs: "FVS",
};

// ───────────── status pelo prazo ─────────────

export type StatusTarefa =
  | "sem_prazo"
  | "no_prazo"
  | "esta_semana"
  | "vence_hoje"
  | "atrasada"
  | "concluida_no_prazo"
  | "concluida_com_atraso";

export const ROTULO_STATUS: Record<StatusTarefa, string> = {
  sem_prazo: "Sem prazo",
  no_prazo: "No prazo",
  esta_semana: "Vence nesta semana",
  vence_hoje: "Vence hoje",
  atrasada: "Atrasada",
  concluida_no_prazo: "Concluída no prazo",
  concluida_com_atraso: "Concluída com atraso",
};
export const TOM_STATUS: Record<StatusTarefa, "ok" | "nc" | "andamento" | "aberta"> = {
  sem_prazo: "aberta",
  no_prazo: "aberta",
  esta_semana: "andamento",
  vence_hoje: "andamento",
  atrasada: "nc",
  concluida_no_prazo: "ok",
  concluida_com_atraso: "ok",
};

export interface Agora {
  data: string; // AAAA-MM-DD
  hora: string; // HH:MM
}
export function agoraLocal(d = new Date()): Agora {
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    data: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    hora: `${p(d.getHours())}:${p(d.getMinutes())}`,
  };
}

// AAAA-MM-DD de um instante (ISO) no fuso de Brasília.
export function dataEmBrasilia(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export interface PrazoTarefa {
  prazo: string | null;
  prazo_hora?: string | null; // HH:MM[:SS]
  concluida_em: string | null; // ISO
}

export function statusTarefa(t: PrazoTarefa, agora: Agora): StatusTarefa {
  if (t.concluida_em) {
    if (!t.prazo) return "concluida_no_prazo";
    return dataEmBrasilia(t.concluida_em) <= t.prazo
      ? "concluida_no_prazo"
      : "concluida_com_atraso";
  }
  if (!t.prazo) return "sem_prazo";
  if (t.prazo < agora.data) return "atrasada";
  if (t.prazo === agora.data) {
    const hora = t.prazo_hora?.slice(0, 5);
    return hora && hora < agora.hora ? "atrasada" : "vence_hoje";
  }
  return t.prazo <= fimDaSemana(agora.data) ? "esta_semana" : "no_prazo";
}

export const concluida = (s: StatusTarefa) =>
  s === "concluida_no_prazo" || s === "concluida_com_atraso";

// Dias de atraso (0 quando não está atrasada). Concluída: atraso na conclusão.
export function diasDeAtraso(t: PrazoTarefa, hoje: string) {
  if (!t.prazo) return 0;
  const fim = t.concluida_em ? dataEmBrasilia(t.concluida_em) : hoje;
  return Math.max(0, diasEntre(t.prazo, fim));
}

// "Vence hoje às 14:00", "Atrasada há 3 dias", "Vence em 12/01".
export function textoPrazo(t: PrazoTarefa, agora: Agora) {
  if (!t.prazo) return "Sem prazo";
  const s = statusTarefa(t, agora);
  const hora = t.prazo_hora?.slice(0, 5);
  const data = `${t.prazo.slice(8, 10)}/${t.prazo.slice(5, 7)}`;
  if (s === "atrasada") {
    const d = diasDeAtraso(t, agora.data);
    return d === 0
      ? `Atrasada (hoje${hora ? ` às ${hora}` : ""})`
      : `Atrasada há ${d} ${d === 1 ? "dia" : "dias"}`;
  }
  if (s === "vence_hoje") return `Vence hoje${hora ? ` às ${hora}` : ""}`;
  if (concluida(s)) return `${ROTULO_STATUS[s]} (prazo ${data})`;
  if (t.prazo === somarDias(agora.data, 1)) return `Vence amanhã${hora ? ` às ${hora}` : ""}`;
  return `Vence em ${data}${hora ? ` às ${hora}` : ""}`;
}

// ───────────── recorrência ─────────────

export interface Recorrencia {
  freq: "diaria" | "semanal" | "mensal";
  intervalo: number; // a cada N dias/semanas/meses
  dias_semana?: number[]; // semanal: 0 = domingo … 6 = sábado
  dia_mes?: number; // mensal: 1–31 (meses curtos: último dia)
  ate?: string | null; // última data (inclusive)
  pular_feriados?: boolean; // e fins de semana: vai para o próximo dia útil
}

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();

export function lerRecorrencia(v: unknown): Recorrencia | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (r["freq"] !== "diaria" && r["freq"] !== "semanal" && r["freq"] !== "mensal") return null;
  const intervalo = Math.max(1, Math.min(99, Math.floor(Number(r["intervalo"]) || 1)));
  const dias = Array.isArray(r["dias_semana"])
    ? [
        ...new Set(
          r["dias_semana"].map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
        ),
      ].sort()
    : [];
  const diaMes = Math.floor(Number(r["dia_mes"]));
  const ate =
    typeof r["ate"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r["ate"]) ? r["ate"] : null;
  return {
    freq: r["freq"],
    intervalo,
    ...(r["freq"] === "semanal" ? { dias_semana: dias } : {}),
    ...(r["freq"] === "mensal" && diaMes >= 1 && diaMes <= 31 ? { dia_mes: diaMes } : {}),
    ate,
    pular_feriados: r["pular_feriados"] === true,
  };
}

export function rotuloRecorrencia(r: Recorrencia | null) {
  if (!r) return "Não se repete";
  const n = r.intervalo;
  const base =
    r.freq === "diaria"
      ? n === 1
        ? "Todo dia"
        : `A cada ${n} dias`
      : r.freq === "semanal"
        ? `${n === 1 ? "Toda semana" : `A cada ${n} semanas`}${
            r.dias_semana?.length ? ` (${r.dias_semana.map((d) => DIAS_CURTOS[d]).join(", ")})` : ""
          }`
        : `${n === 1 ? "Todo mês" : `A cada ${n} meses`}${r.dia_mes ? `, dia ${r.dia_mes}` : ""}`;
  const util = r.pular_feriados ? ", só dias úteis" : "";
  const ate = r.ate ? `, até ${r.ate.slice(8, 10)}/${r.ate.slice(5, 7)}/${r.ate.slice(0, 4)}` : "";
  return base + util + ate;
}

function somarMeses(d: string, n: number, dia: number) {
  const ano = Number(d.slice(0, 4));
  const mes = Number(d.slice(5, 7)) - 1 + n;
  const a = ano + Math.floor(mes / 12);
  const m = ((mes % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return `${a}-${String(m + 1).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

const diaUtil = (d: string, feriados: ReadonlySet<string>) => {
  const w = diaDaSemana(d);
  return w !== 0 && w !== 6 && !feriados.has(d);
};
function proximoUtil(d: string, feriados: ReadonlySet<string>) {
  let x = d;
  for (let i = 0; i < 15 && !diaUtil(x, feriados); i++) x = somarDias(x, 1);
  return x;
}

// Próxima data depois de `base` (a data da ocorrência atual). null quando acabou (passou do "até").
export function proximaOcorrencia(
  r: Recorrencia,
  base: string,
  feriados: ReadonlySet<string> = new Set(),
): string | null {
  let prox: string;
  if (r.freq === "diaria") prox = somarDias(base, r.intervalo);
  else if (r.freq === "mensal")
    prox = somarMeses(base, r.intervalo, r.dia_mes ?? Number(base.slice(8, 10)));
  else {
    const dias = r.dias_semana?.length ? r.dias_semana : [diaDaSemana(base)];
    const w = diaDaSemana(base);
    const depois = dias.find((d) => d > w);
    if (depois !== undefined) prox = somarDias(base, depois - w);
    else {
      // volta para o primeiro dia escolhido, pulando (intervalo - 1) semanas
      const inicioSemana = somarDias(base, -w);
      prox = somarDias(inicioSemana, 7 * r.intervalo + dias[0]!);
    }
  }
  if (r.pular_feriados) prox = proximoUtil(prox, feriados);
  return r.ate && prox > r.ate ? null : prox;
}

// As próximas n datas a partir de `inicio` (inclusive), para mostrar ao escolher a regra.
export function proximasOcorrencias(
  r: Recorrencia,
  inicio: string,
  n: number,
  feriados: ReadonlySet<string> = new Set(),
) {
  const out: string[] = [];
  let d: string | null = r.pular_feriados ? proximoUtil(inicio, feriados) : inicio;
  while (d && out.length < n) {
    if (r.ate && d > r.ate) break;
    out.push(d);
    d = proximaOcorrencia(r, d, feriados);
  }
  return out;
}

// Ao concluir uma tarefa recorrente: o início e o prazo da próxima (mantém a distância entre eles).
export function proximaDaRecorrente(
  t: { inicio: string | null; prazo: string | null; recorrencia: unknown },
  feriados: ReadonlySet<string> = new Set(),
): { inicio: string | null; prazo: string } | null {
  const r = lerRecorrencia(t.recorrencia);
  if (!r || !t.prazo) return null;
  const prazo = proximaOcorrencia(r, t.prazo, feriados);
  if (!prazo) return null;
  const inicio = t.inicio ? somarDias(prazo, -diasEntre(t.inicio, t.prazo)) : null;
  return { inicio, prazo };
}

// ───────────── filtros ─────────────

export interface TarefaBase extends PrazoTarefa {
  id: string;
  titulo: string;
  descricao?: string;
  responsavel_id: string | null;
  equipe_id: string | null;
  prioridade: string;
  etiquetas: string[];
  origem: string;
  seguidores?: string[];
}

export interface FiltrosTarefa {
  texto?: string;
  responsavel?: string; // id, "eu" já resolvido pelo chamador, ou "sem"
  equipe?: string;
  etiqueta?: string;
  prioridade?: string;
  origem?: string;
  prazo?: "" | "atrasadas" | "hoje" | "semana" | "sem_prazo" | "concluidas" | "abertas";
}

export function filtrarTarefas<T extends TarefaBase>(lista: T[], f: FiltrosTarefa, agora: Agora) {
  const termo = semAcento((f.texto ?? "").trim());
  return lista.filter((t) => {
    if (
      termo &&
      !semAcento(`${t.titulo} ${t.descricao ?? ""} ${t.etiquetas.join(" ")}`).includes(termo)
    )
      return false;
    if (
      f.responsavel === "sem"
        ? t.responsavel_id
        : f.responsavel && t.responsavel_id !== f.responsavel
    )
      return false;
    if (f.equipe && t.equipe_id !== f.equipe) return false;
    if (f.etiqueta && !t.etiquetas.some((e) => semAcento(e) === semAcento(f.etiqueta!)))
      return false;
    if (f.prioridade && t.prioridade !== f.prioridade) return false;
    if (f.origem && t.origem !== f.origem) return false;
    if (f.prazo) {
      const s = statusTarefa(t, agora);
      const ok =
        f.prazo === "atrasadas"
          ? s === "atrasada"
          : f.prazo === "hoje"
            ? s === "vence_hoje"
            : f.prazo === "semana"
              ? s === "vence_hoje" || s === "esta_semana"
              : f.prazo === "sem_prazo"
                ? s === "sem_prazo"
                : f.prazo === "concluidas"
                  ? concluida(s)
                  : !concluida(s);
      if (!ok) return false;
    }
    return true;
  });
}

// Ordem das listas e do "Hoje": atrasadas, depois por prazo (sem prazo no fim) e prioridade.
export function porUrgencia<T extends TarefaBase>(a: T, b: T) {
  const pa = a.prazo ?? "9999-12-31";
  const pb = b.prazo ?? "9999-12-31";
  if (pa !== pb) return pa < pb ? -1 : 1;
  const ha = a.prazo_hora ?? "99";
  const hb = b.prazo_hora ?? "99";
  if (ha !== hb) return ha < hb ? -1 : 1;
  return pesoPrioridade(a.prioridade) - pesoPrioridade(b.prioridade);
}

// ───────────── tela "Hoje" ─────────────

export function separarHoje<T extends TarefaBase>(tarefas: T[], agora: Agora) {
  const abertas = tarefas.filter((t) => !t.concluida_em).sort(porUrgencia);
  const grupo = (s: StatusTarefa[]) => abertas.filter((t) => s.includes(statusTarefa(t, agora)));
  return {
    atrasadas: grupo(["atrasada"]),
    hoje: grupo(["vence_hoje"]),
    semana: grupo(["esta_semana"]),
  };
}

// ───────────── equipes: carga de trabalho ─────────────

export interface Carga {
  pessoa: string;
  abertas: number;
  atrasadas: number;
  semana: number;
}
export function cargaPorPessoa<T extends TarefaBase>(
  tarefas: T[],
  pessoas: string[],
  agora: Agora,
) {
  const mapa = new Map<string, Carga>(
    pessoas.map((p) => [p, { pessoa: p, abertas: 0, atrasadas: 0, semana: 0 }]),
  );
  for (const t of tarefas) {
    if (t.concluida_em || !t.responsavel_id) continue;
    const c = mapa.get(t.responsavel_id);
    if (!c) continue;
    c.abertas++;
    const s = statusTarefa(t, agora);
    if (s === "atrasada") c.atrasadas++;
    else if (s === "vence_hoje" || s === "esta_semana") c.semana++;
  }
  return [...mapa.values()].sort((a, b) => b.atrasadas - a.atrasadas || b.abertas - a.abertas);
}

// ───────────── indicadores ─────────────

export interface Indicadores {
  concluidas: number;
  noPrazo: number;
  comAtraso: number;
  percNoPrazo: number | null; // % das concluídas com prazo que saíram no prazo
  atrasadas: number; // abertas
  abertas: number;
}
// Concluídas no período [de, ate] e a situação das abertas hoje.
export function indicadores<T extends TarefaBase>(
  tarefas: T[],
  de: string,
  ate: string,
  agora: Agora,
): Indicadores {
  let concl = 0;
  let noPrazo = 0;
  let comAtraso = 0;
  let atrasadas = 0;
  let abertas = 0;
  for (const t of tarefas) {
    if (t.concluida_em) {
      const d = dataEmBrasilia(t.concluida_em);
      if (d < de || d > ate) continue;
      concl++;
      if (!t.prazo) continue;
      if (d <= t.prazo) noPrazo++;
      else comAtraso++;
    } else {
      abertas++;
      if (statusTarefa(t, agora) === "atrasada") atrasadas++;
    }
  }
  const base = noPrazo + comAtraso;
  return {
    concluidas: concl,
    noPrazo,
    comAtraso,
    percNoPrazo: base ? Math.round((noPrazo / base) * 100) : null,
    atrasadas,
    abertas,
  };
}

// ───────────── exportar (lista para Excel) ─────────────

export function linhasParaExcel<T extends TarefaBase & { lista?: string; quadro?: string }>(
  tarefas: T[],
  nomes: (id: string | null) => string,
  equipes: (id: string | null) => string,
  agora: Agora,
) {
  return tarefas.map((t) => [
    t.titulo,
    t.quadro ?? "",
    t.lista ?? "",
    nomes(t.responsavel_id),
    equipes(t.equipe_id),
    rotuloPrioridade(t.prioridade),
    t.prazo ? `${t.prazo.slice(8, 10)}/${t.prazo.slice(5, 7)}/${t.prazo.slice(0, 4)}` : "",
    ROTULO_STATUS[statusTarefa(t, agora)],
    diasDeAtraso(t, agora.data) || "",
    t.etiquetas.join(", "),
    ROTULO_ORIGEM[t.origem as Origem] ?? t.origem,
  ]);
}
export const COLUNAS_EXCEL = [
  "Tarefa",
  "Quadro",
  "Lista",
  "Responsável",
  "Equipe",
  "Prioridade",
  "Prazo",
  "Situação",
  "Dias de atraso",
  "Etiquetas",
  "Origem",
];

// Etiquetas: separa por vírgula, tira repetidas (sem acento) e limita o tamanho.
export function normalizarEtiquetasTarefa(texto: string) {
  const vistas = new Set<string>();
  const out: string[] = [];
  for (const e of texto.split(",")) {
    const t = e.trim().replace(/\s+/g, " ").slice(0, 30);
    const k = semAcento(t);
    if (t && !vistas.has(k)) {
      vistas.add(k);
      out.push(t);
    }
  }
  return out.slice(0, 10);
}

// ───────────── vínculos com os outros módulos ─────────────

// Endereço do item de origem (o "link de volta" da tarefa). Apontamento de Projetos precisa do
// quadro do cartão; sem ele, vai para Projetos.
export function destinoDoVinculo(
  tipo: string | null,
  id: string | null,
  extra: { quadroId?: string | null } = {},
): string | null {
  if (!tipo || !id) return null;
  switch (tipo as TipoVinculo) {
    case "at":
      return `/at/${id}`;
    case "fvs":
      return `/fvs/${id}`;
    case "prazo":
      return `/planejamento/${id}`;
    case "sst_inspecao":
      return `/seguranca/inspecoes?i=${id}`;
    case "requisicao":
      return `/suprimentos/requisicoes?req=${id}`;
    case "medicao":
      return `/orcamento/medicoes/${id}`;
    case "projeto":
      return extra.quadroId ? `/projetos/${extra.quadroId}?cartao=${id}` : "/projetos";
    default:
      return null;
  }
}

// ───────────── RDO do dia ─────────────

const TIPO_EVENTO_RDO: Record<string, string> = {
  reuniao: "Reunião",
  compromisso: "Compromisso",
  visita: "Visita",
  vistoria: "Vistoria",
  prazo: "Prazo",
  lembrete: "Lembrete",
};
// Linhas da seção "Agenda e Tarefas" do RDO: compromissos do dia (com hora) e tarefas concluídas.
export function agendaParaRdo(
  eventos: { titulo: string; tipo: string; inicio: string; dia_inteiro: boolean; local: string }[],
  concluidas: { titulo: string; responsavel_id: string | null }[],
  nome: (id: string | null) => string,
) {
  const hora = (iso: string) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  return {
    compromissos: eventos.map(
      (e) =>
        `${e.dia_inteiro ? "Dia inteiro" : hora(e.inicio)} · ${TIPO_EVENTO_RDO[e.tipo] ?? e.tipo}: ${e.titulo}${e.local ? ` (${e.local})` : ""}`,
    ),
    concluidas: concluidas.map(
      (t) => `${t.titulo}${nome(t.responsavel_id) ? ` — ${nome(t.responsavel_id)}` : ""}`,
    ),
  };
}
