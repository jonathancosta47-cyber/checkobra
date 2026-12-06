// Gestão de Suprimentos: regras puras (lead time, data limite do pedido, situação da demanda,
// sugestão pelo planejamento, linha de lead time, indicadores, filtros e calendário). Sem tela e
// sem banco. A montagem dos e-mails fica em supabase/functions/_shared/suprimentos-email.ts.
import { diasEntre, fimDaSemana, hojeLocal, inicioDaSemana, somarDias } from "./last-planner";
import { semAcento } from "./projetos";

export { numeroSup } from "../../supabase/functions/_shared/suprimentos-email";

// ───────────── tipos e rótulos ─────────────

export type PrioridadeSup = "baixa" | "media" | "alta" | "urgente";
export const PRIORIDADES_SUP: { v: PrioridadeSup; l: string }[] = [
  { v: "baixa", l: "Baixa" },
  { v: "media", l: "Média" },
  { v: "alta", l: "Alta" },
  { v: "urgente", l: "Urgente" },
];
export const rotuloPrioridadeSup = (v: string) => PRIORIDADES_SUP.find((p) => p.v === v)?.l ?? v;

export type Etapa =
  "nova" | "cotacao" | "aprovacao" | "pedido" | "transito" | "entregue" | "cancelada";

// ───────────── lead time ─────────────

export interface LeadTime {
  categoria: string;
  insumo_codigo: string; // '' = categoria
  palavras: string;
  total: number;
}

export interface OrigemLeadTime {
  dias: number;
  origem: "insumo" | "categoria" | "padrao";
  categoria: string;
}

const mesmaCategoria = (a: string, b: string) => semAcento(a.trim()) === semAcento(b.trim());

// insumo específico > categoria > padrão da empresa
export function leadTimeDe(
  item: { insumoCodigo?: string | null | undefined; categoria?: string | null | undefined },
  leadTimes: LeadTime[],
  padrao: number,
): OrigemLeadTime {
  const codigo = item.insumoCodigo?.trim();
  if (codigo) {
    const esp = leadTimes.find((l) => l.insumo_codigo && l.insumo_codigo === codigo);
    if (esp) return { dias: esp.total, origem: "insumo", categoria: esp.categoria };
  }
  const cat = item.categoria?.trim();
  if (cat) {
    const c = leadTimes.find((l) => !l.insumo_codigo && mesmaCategoria(l.categoria, cat));
    if (c) return { dias: c.total, origem: "categoria", categoria: c.categoria };
  }
  return { dias: padrao, origem: "padrao", categoria: cat ?? "" };
}

// Categoria sugerida pela descrição do insumo (palavras-chave do cadastro; a mais longa vence).
export function categoriaSugerida(descricao: string, leadTimes: LeadTime[]): string | null {
  const texto = ` ${semAcento(descricao)} `;
  let melhor: { categoria: string; tam: number } | null = null;
  for (const l of leadTimes) {
    if (l.insumo_codigo) continue;
    for (const p of l.palavras
      .split("|")
      .map((x) => semAcento(x.trim()))
      .filter(Boolean)) {
      const re = new RegExp(
        `(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`,
      );
      if (re.test(texto) && (!melhor || p.length > melhor.tam))
        melhor = { categoria: l.categoria, tam: p.length };
    }
  }
  return melhor?.categoria ?? null;
}

// Lead time da demanda: o do item mais demorado (sem itens, o da categoria da demanda).
export function leadTimeDaDemanda(
  itens: { insumoCodigo?: string | null; descricao: string }[],
  categoria: string | null,
  leadTimes: LeadTime[],
  padrao: number,
): OrigemLeadTime {
  const porItem = itens.map((i) =>
    leadTimeDe(
      {
        insumoCodigo: i.insumoCodigo,
        categoria: categoriaSugerida(i.descricao, leadTimes) ?? categoria,
      },
      leadTimes,
      padrao,
    ),
  );
  const daCategoria = leadTimeDe({ categoria }, leadTimes, padrao);
  const todos = categoria ? [...porItem, daCategoria] : porItem;
  if (!todos.length) return daCategoria;
  return todos.reduce((a, b) => (b.dias > a.dias ? b : a));
}

// ───────────── datas ─────────────

export interface CalendarioCompras {
  diasUteis: boolean;
  feriados?: ReadonlySet<string>;
}

const ehUtil = (d: string, feriados?: ReadonlySet<string>) => {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !feriados?.has(d);
};

// Volta `dias` a partir de `data` (corridos ou úteis).
export function voltarDias(data: string, dias: number, cal: CalendarioCompras) {
  if (!cal.diasUteis) return somarDias(data, -dias);
  let d = data;
  let n = dias;
  while (n > 0) {
    d = somarDias(d, -1);
    if (ehUtil(d, cal.feriados)) n--;
  }
  // sem dia útil para emitir o pedido? recua até um
  while (!ehUtil(d, cal.feriados)) d = somarDias(d, -1);
  return d;
}

// data_limite_pedido = data necessária na obra − lead time
export const dataLimitePedido = (
  dataNecessaria: string | null | undefined,
  leadTime: number | null | undefined,
  cal: CalendarioCompras,
) => (dataNecessaria && leadTime != null ? voltarDias(dataNecessaria, leadTime, cal) : null);

// Sugestão pelo planejamento: necessário na obra = início previsto da tarefa − folga.
export const necessidadeDaTarefa = (inicioTarefa: string, folga: number, cal: CalendarioCompras) =>
  voltarDias(inicioTarefa, Math.max(0, folga), cal);

// ───────────── situação ─────────────

export type Situacao =
  | "no_prazo"
  | "pedir_hoje"
  | "pedido_atrasado"
  | "aguardando_entrega"
  | "entrega_atrasada"
  | "entregue_no_prazo"
  | "entregue_com_atraso"
  | "cancelada"
  | "sem_data";

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  no_prazo: "No prazo",
  pedir_hoje: "Pedir até hoje",
  pedido_atrasado: "Pedido atrasado",
  aguardando_entrega: "Aguardando entrega",
  entrega_atrasada: "Entrega atrasada",
  entregue_no_prazo: "Entregue no prazo",
  entregue_com_atraso: "Entregue com atraso",
  cancelada: "Cancelada",
  sem_data: "Sem data necessária",
};
export const TOM_SITUACAO: Record<Situacao, "ok" | "nc" | "andamento" | "aberta"> = {
  no_prazo: "aberta",
  pedir_hoje: "andamento",
  pedido_atrasado: "nc",
  aguardando_entrega: "andamento",
  entrega_atrasada: "nc",
  entregue_no_prazo: "ok",
  entregue_com_atraso: "nc",
  cancelada: "aberta",
  sem_data: "aberta",
};

export interface DemandaBase {
  id: string;
  empreendimento_id: string;
  lista_id: string;
  titulo: string;
  descricao?: string;
  ordem: number;
  prioridade: string;
  categoria: string;
  solicitante_id: string | null;
  responsavel_id: string | null;
  data_necessaria: string | null;
  lead_time_dias: number | null;
  data_limite_pedido: string | null;
  data_pedido: string | null;
  data_prevista_entrega: string | null;
  data_entrega_real: string | null;
  concluido_em: string | null;
  fornecedor: string;
  valor_estimado: number | null;
  valor_comprado: number | null;
  arquivado: boolean;
  created_at: string;
}

export const atrasada = (s: Situacao) => s === "pedido_atrasado" || s === "entrega_atrasada";

export function situacao(
  d: Pick<
    DemandaBase,
    | "data_necessaria"
    | "data_limite_pedido"
    | "data_pedido"
    | "data_prevista_entrega"
    | "data_entrega_real"
  >,
  hoje = hojeLocal(),
  cancelada = false,
): Situacao {
  if (cancelada) return "cancelada";
  if (d.data_entrega_real) {
    const meta = d.data_prevista_entrega ?? d.data_necessaria;
    return !meta || d.data_entrega_real <= meta ? "entregue_no_prazo" : "entregue_com_atraso";
  }
  if (d.data_pedido)
    return d.data_prevista_entrega && d.data_prevista_entrega < hoje
      ? "entrega_atrasada"
      : "aguardando_entrega";
  if (!d.data_limite_pedido) return "sem_data";
  if (d.data_limite_pedido < hoje) return "pedido_atrasado";
  return d.data_limite_pedido === hoje ? "pedir_hoje" : "no_prazo";
}

// Linha de lead time do cartão: de hoje até a data limite do pedido.
export function linhaLeadTime(
  d: Pick<DemandaBase, "data_limite_pedido" | "data_pedido" | "lead_time_dias">,
  hoje = hojeLocal(),
): { dias: number; cor: "verde" | "ambar" | "vermelho"; fracao: number } | null {
  if (d.data_pedido || !d.data_limite_pedido) return null;
  const dias = diasEntre(hoje, d.data_limite_pedido);
  const total = Math.max(1, d.lead_time_dias ?? 15);
  const cor = dias <= 0 ? "vermelho" : dias <= 3 || dias <= total * 0.25 ? "ambar" : "verde";
  return { dias, cor, fracao: Math.max(0, Math.min(1, dias / total)) };
}

export const textoLinhaLeadTime = (dias: number) =>
  dias < 0
    ? `pedido atrasado ${-dias} ${-dias === 1 ? "dia" : "dias"}`
    : dias === 0
      ? "pedir hoje"
      : `pedir em ${dias} ${dias === 1 ? "dia" : "dias"}`;

// ───────────── indicadores ─────────────

const DIA_MS = 86_400_000;
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function indicadoresSup(
  demandas: DemandaBase[],
  canceladas: ReadonlySet<string>, // ids das listas de cancelamento
  leadTimes: LeadTime[],
  padrao: number,
  hoje = hojeLocal(),
) {
  const vivas = demandas.filter((d) => !d.arquivado && !canceladas.has(d.lista_id));
  const sit = (d: DemandaBase) => situacao(d, hoje);
  const abertas = vivas.filter((d) => !d.data_entrega_real);
  const fim = fimDaSemana(hoje);
  const aPedirSemana = abertas.filter(
    (d) =>
      !d.data_pedido &&
      d.data_limite_pedido &&
      d.data_limite_pedido >= hoje &&
      d.data_limite_pedido <= fim,
  ).length;
  const atrasadas = abertas.filter((d) => atrasada(sit(d))).length;
  const entregues = vivas.filter((d) => d.data_entrega_real);
  const noPrazo = entregues.filter((d) => sit(d) === "entregue_no_prazo").length;
  const porCategoria = new Map<string, number[]>();
  for (const d of entregues) {
    const real =
      (Date.parse(`${d.data_entrega_real}T12:00:00Z`) - Date.parse(d.created_at)) / DIA_MS;
    const cat = d.categoria.trim() || "Sem categoria";
    porCategoria.set(cat, [...(porCategoria.get(cat) ?? []), Math.max(0, real)]);
  }
  const leadTimePorCategoria = [...porCategoria.entries()]
    .map(([categoria, xs]) => ({
      categoria,
      realMedio: Math.round(media(xs)! * 10) / 10,
      cadastrado: leadTimeDe({ categoria }, leadTimes, padrao).dias,
      entregas: xs.length,
    }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria, "pt-BR"));
  const comprados = vivas.filter((d) => d.valor_estimado != null && d.valor_comprado != null);
  return {
    abertas: abertas.length,
    aPedirSemana,
    atrasadas,
    pctNoPrazo: entregues.length ? Math.round((noPrazo / entregues.length) * 100) : null,
    entregues: entregues.length,
    leadTimePorCategoria,
    economia: comprados.reduce((s, d) => s + (d.valor_estimado! - d.valor_comprado!), 0),
  };
}

// Contagens do card da tela de início.
export function resumoInicioSup(
  ds: Pick<
    DemandaBase,
    | "data_necessaria"
    | "data_limite_pedido"
    | "data_pedido"
    | "data_prevista_entrega"
    | "data_entrega_real"
  >[],
  hoje = hojeLocal(),
) {
  const abertas = ds.filter((d) => !d.data_entrega_real);
  const fim = fimDaSemana(hoje);
  return {
    abertas: abertas.length,
    aPedirSemana: abertas.filter(
      (d) =>
        !d.data_pedido &&
        d.data_limite_pedido &&
        d.data_limite_pedido >= hoje &&
        d.data_limite_pedido <= fim,
    ).length,
    atrasadas: abertas.filter((d) => atrasada(situacao(d, hoje))).length,
  };
}

// ───────────── filtros ─────────────

export interface FiltroSup {
  responsavel?: string; // id ou "sem"
  situacao?: Situacao | "atrasadas" | "abertas";
  categoria?: string;
  fornecedor?: string;
  obra?: string;
  q?: string;
}

export function filtrarDemandas<T extends DemandaBase>(
  ds: T[],
  f: FiltroSup,
  canceladas: ReadonlySet<string>,
  hoje = hojeLocal(),
): T[] {
  const termo = semAcento(f.q?.trim() ?? "");
  return ds.filter((d) => {
    if (d.arquivado) return false;
    if (f.obra && d.empreendimento_id !== f.obra) return false;
    if (
      f.responsavel &&
      (f.responsavel === "sem" ? !!d.responsavel_id : d.responsavel_id !== f.responsavel)
    )
      return false;
    if (f.categoria && !mesmaCategoria(d.categoria, f.categoria)) return false;
    if (f.fornecedor && !mesmaCategoria(d.fornecedor, f.fornecedor)) return false;
    if (f.situacao) {
      const s = situacao(d, hoje, canceladas.has(d.lista_id));
      if (
        f.situacao === "atrasadas"
          ? !atrasada(s)
          : f.situacao === "abertas"
            ? !!d.data_entrega_real || s === "cancelada"
            : s !== f.situacao
      )
        return false;
    }
    if (termo) {
      const texto = semAcento(`${d.titulo} ${d.descricao ?? ""} ${d.fornecedor} ${d.categoria}`);
      if (!termo.split(/\s+/).every((p) => texto.includes(p))) return false;
    }
    return true;
  });
}

export const filtroSupAtivo = (f: FiltroSup) =>
  !!(f.responsavel || f.situacao || f.categoria || f.fornecedor || f.obra || f.q?.trim());

const unicos = (xs: string[]) =>
  [...new Set(xs.map((x) => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
export const fornecedoresEmUso = (ds: Pick<DemandaBase, "fornecedor">[]) =>
  unicos(ds.map((d) => d.fornecedor));
export const categoriasEmUso = (ds: Pick<DemandaBase, "categoria">[]) =>
  unicos(ds.map((d) => d.categoria));

// ───────────── calendário de necessidades ─────────────

export function calendarioSemanal<T extends DemandaBase>(
  ds: T[],
  canceladas: ReadonlySet<string>,
  hoje = hojeLocal(),
  semanas = 6,
) {
  const inicio = inicioDaSemana(hoje);
  const vivas = ds.filter((d) => !d.arquivado && !canceladas.has(d.lista_id));
  // pedidos vencidos e entregas atrasadas entram na semana atual
  return Array.from({ length: semanas }, (_, i) => {
    const de = somarDias(inicio, i * 7);
    const ate = somarDias(de, 6);
    const naSemana = (x: string | null) => !!x && (i === 0 ? x <= ate : x >= de && x <= ate);
    return {
      semana: de,
      aPedir: vivas
        .filter((d) => !d.data_pedido && naSemana(d.data_limite_pedido))
        .sort((a, b) => (a.data_limite_pedido ?? "").localeCompare(b.data_limite_pedido ?? "")),
      chegam: vivas
        .filter((d) => d.data_pedido && !d.data_entrega_real && naSemana(d.data_prevista_entrega))
        .sort((a, b) =>
          (a.data_prevista_entrega ?? "").localeCompare(b.data_prevista_entrega ?? ""),
        ),
    };
  });
}

// ───────────── itens ─────────────

export const pctEntregue = (itens: { quantidade: number; quantidade_entregue: number }[]) => {
  const total = itens.reduce((s, i) => s + Number(i.quantidade), 0);
  if (!total) return 0;
  const ent = itens.reduce(
    (s, i) => s + Math.min(Number(i.quantidade_entregue), Number(i.quantidade)),
    0,
  );
  return Math.round((ent / total) * 100);
};

// Linhas da exportação para Excel (Lista).
export function linhasExcel(
  ds: (DemandaBase & { numero: number })[],
  nomes: {
    obra: (id: string) => string;
    pessoa: (id: string | null) => string;
    lista: (id: string) => string;
  },
  canceladas: ReadonlySet<string>,
  hoje = hojeLocal(),
) {
  const cab = [
    "Nº",
    "Demanda",
    "Obra",
    "Situação",
    "Etapa",
    "Prioridade",
    "Categoria",
    "Responsável",
    "Necessário na obra",
    "Lead time (dias)",
    "Data limite do pedido",
    "Data do pedido",
    "Entrega prevista",
    "Entrega real",
    "Fornecedor",
    "Valor estimado",
    "Valor comprado",
  ];
  const linhas = ds.map((d) => [
    `SUP-${String(d.numero).padStart(4, "0")}`,
    d.titulo,
    nomes.obra(d.empreendimento_id),
    ROTULO_SITUACAO[situacao(d, hoje, canceladas.has(d.lista_id))],
    nomes.lista(d.lista_id),
    rotuloPrioridadeSup(d.prioridade),
    d.categoria,
    nomes.pessoa(d.responsavel_id),
    d.data_necessaria,
    d.lead_time_dias,
    d.data_limite_pedido,
    d.data_pedido,
    d.data_prevista_entrega,
    d.data_entrega_real,
    d.fornecedor,
    d.valor_estimado,
    d.valor_comprado,
  ]);
  return [cab, ...linhas];
}
