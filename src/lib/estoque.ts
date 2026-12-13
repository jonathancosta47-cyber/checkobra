// Estoque (almoxarifado): regras puras espelhando o banco (custo médio ponderado, saldo a partir do
// livro razão, FEFO de lotes, validação de saída, estorno), situação do item, ponto de pedido
// sugerido, consumo previsto × real (desperdício), curva ABC por valor de consumo, kardex,
// transferências em trânsito e diferenças de inventário. Sem tela e sem banco.
// O banco (est_aplicar) é a palavra final; aqui é para mostrar, prever e testar.
import { diasEntre, somarDias } from "./last-planner";

// ───────────── tipos ─────────────

export type TipoMovimento =
  | "entrada"
  | "saida"
  | "transferencia_saida"
  | "transferencia_entrada"
  | "devolucao"
  | "ajuste_mais"
  | "ajuste_menos"
  | "estorno";

export const ROTULO_TIPO: Record<TipoMovimento, string> = {
  entrada: "Entrada",
  saida: "Saída",
  transferencia_saida: "Transferência (saída)",
  transferencia_entrada: "Transferência (entrada)",
  devolucao: "Devolução",
  ajuste_mais: "Ajuste +",
  ajuste_menos: "Ajuste −",
  estorno: "Estorno",
};

export const TIPOS_ENTRADA: TipoMovimento[] = [
  "entrada",
  "devolucao",
  "transferencia_entrada",
  "ajuste_mais",
];
export const ehEntrada = (t: TipoMovimento) => TIPOS_ENTRADA.includes(t);

export interface Movimento {
  id: string;
  tipo: TipoMovimento;
  sinal: 1 | -1;
  quantidade: number;
  custo_unitario: number;
  lote: string;
  validade: string | null;
  data: string; // AAAA-MM-DD
  created_at?: string;
  estorna_id?: string | null;
  transferencia_id?: string | null;
}

export interface Lote {
  lote: string;
  validade: string | null;
  quantidade: number;
  criado?: string; // desempate do FEFO
}

// 4 casas, como no banco (numeric(18,4))
export const r4 = (n: number) => Math.round((n + Number.EPSILON) * 1e4) / 1e4;

// ───────────── custo médio e saldo ─────────────

export interface Saldo {
  quantidade: number;
  custoMedio: number;
}

// Custo médio ponderado depois de uma entrada. Se o saldo estava zerado ou negativo, vale o custo
// da entrada.
export function custoMedioAposEntrada(s: Saldo, qtd: number, custo: number): number {
  if (s.quantidade <= 0) return r4(custo);
  return r4((s.quantidade * s.custoMedio + qtd * custo) / (s.quantidade + qtd));
}

// Custo que a entrada usa: devolução (e ajuste sem custo) entra pelo custo médio atual.
export function custoDaEntrada(
  tipo: TipoMovimento,
  s: Saldo,
  custoInformado: number | null | undefined,
): number {
  if (tipo === "devolucao" || (tipo === "ajuste_mais" && custoInformado == null))
    return s.custoMedio > 0 ? s.custoMedio : (custoInformado ?? 0);
  return custoInformado ?? 0;
}

// Saldo e custo médio refazendo o livro razão na ordem (data, criação). Estorno de entrada tira a
// quantidade pelo custo dela; estorno de saída devolve pelo custo em que saiu.
export function saldoDosMovimentos(movs: Movimento[]): Saldo {
  const ordem = [...movs].sort(
    (a, b) =>
      a.data.localeCompare(b.data) || (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  let s: Saldo = { quantidade: 0, custoMedio: 0 };
  for (const m of ordem) {
    if (m.sinal === 1) {
      s = {
        quantidade: r4(s.quantidade + m.quantidade),
        custoMedio: custoMedioAposEntrada(s, m.quantidade, m.custo_unitario),
      };
    } else if (m.tipo === "estorno") {
      // estorno de uma entrada: tira pelo custo da entrada
      const resto = s.quantidade - m.quantidade;
      s = {
        quantidade: r4(resto),
        custoMedio:
          resto > 0
            ? Math.max(
                r4((s.quantidade * s.custoMedio - m.quantidade * m.custo_unitario) / resto),
                0,
              )
            : s.custoMedio,
      };
    } else {
      s = { quantidade: r4(s.quantidade - m.quantidade), custoMedio: s.custoMedio };
    }
  }
  return s;
}

// ───────────── saída: validação e FEFO ─────────────

export type ValidacaoSaida = { ok: true; negativo: boolean } | { ok: false; erro: string };

export function validarSaida(
  saldo: number,
  qtd: number,
  opcoes: { permiteNegativo?: boolean; unidade?: string } = {},
): ValidacaoSaida {
  if (!(qtd > 0)) return { ok: false, erro: "A quantidade precisa ser maior que zero." };
  const resto = r4(saldo - qtd);
  if (resto < 0 && !opcoes.permiteNegativo)
    return {
      ok: false,
      erro: `Saldo insuficiente: há ${fmtQtd(saldo)}${opcoes.unidade ? ` ${opcoes.unidade}` : ""}.`,
    };
  return { ok: true, negativo: resto < 0 };
}

export const vencido = (validade: string | null | undefined, hoje: string) =>
  !!validade && validade < hoje;

// FEFO: vence primeiro, sai primeiro (sem validade por último). Lote vencido não sai pelo FEFO
// (só por ajuste/descarte). Devolve quanto tirar de cada lote, ou o que faltou.
export function consumirFefo(
  lotes: Lote[],
  qtd: number,
  hoje: string,
  opcoes: { incluirVencidos?: boolean } = {},
): { retiradas: { lote: string; validade: string | null; quantidade: number }[]; falta: number } {
  const usaveis = lotes
    .filter((l) => l.quantidade > 0 && (opcoes.incluirVencidos || !vencido(l.validade, hoje)))
    .sort(
      (a, b) =>
        (a.validade ?? "9999-12-31").localeCompare(b.validade ?? "9999-12-31") ||
        (a.criado ?? "").localeCompare(b.criado ?? ""),
    );
  let resto = qtd;
  const retiradas: { lote: string; validade: string | null; quantidade: number }[] = [];
  for (const l of usaveis) {
    if (resto <= 0) break;
    const tira = Math.min(resto, l.quantidade);
    retiradas.push({ lote: l.lote, validade: l.validade, quantidade: r4(tira) });
    resto = r4(resto - tira);
  }
  return { retiradas, falta: Math.max(0, resto) };
}

// ───────────── estorno ─────────────

// O movimento de estorno: sinal contrário, mesma quantidade, lote e custo.
export function estornoDe(m: Movimento): Omit<Movimento, "id" | "data" | "created_at"> & {
  estorna_id: string;
} {
  return {
    tipo: "estorno",
    sinal: m.sinal === 1 ? -1 : 1,
    quantidade: m.quantidade,
    custo_unitario: m.custo_unitario,
    lote: m.lote,
    validade: m.validade,
    estorna_id: m.id,
  };
}

export function podeEstornar(
  m: Movimento,
  todos: Pick<Movimento, "estorna_id">[],
  transferenciaRecebida = false,
): { ok: true } | { ok: false; motivo: string } {
  if (m.tipo === "estorno") return { ok: false, motivo: "Um estorno não é estornado." };
  if (m.tipo === "transferencia_entrada")
    return { ok: false, motivo: "Transferência recebida: faça uma transferência de volta." };
  if (m.tipo === "transferencia_saida" && transferenciaRecebida)
    return { ok: false, motivo: "Transferência já recebida não é estornada." };
  if (todos.some((x) => x.estorna_id === m.id))
    return { ok: false, motivo: "Este movimento já foi estornado." };
  return { ok: true };
}

// ───────────── kardex ─────────────

export type LinhaKardex<T extends Movimento = Movimento> = T & {
  saldo: number;
  custoMedio: number;
  valor: number; // quantidade × custo unitário (com sinal)
};

export function kardex<T extends Movimento>(movs: T[]): LinhaKardex<T>[] {
  const ordem = [...movs].sort(
    (a, b) =>
      a.data.localeCompare(b.data) || (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  const feitos: T[] = [];
  return ordem.map((m): LinhaKardex<T> => {
    feitos.push(m);
    const s = saldoDosMovimentos(feitos);
    return {
      ...m,
      saldo: s.quantidade,
      custoMedio: s.custoMedio,
      valor: r4(m.sinal * m.quantidade * m.custo_unitario),
    };
  });
}

// ───────────── transferências ─────────────

// Quantidade em trânsito por item: saídas de transferência não estornadas de transferências que
// ainda não foram recebidas.
export function emTransito(
  movs: (Pick<Movimento, "id" | "tipo" | "quantidade" | "estorna_id" | "transferencia_id"> & {
    item_id: string;
  })[],
  transferencias: { id: string; status: string }[],
): Map<string, number> {
  const abertas = new Set(
    transferencias.filter((t) => t.status === "em_transito").map((t) => t.id),
  );
  const estornados = new Set(movs.map((m) => m.estorna_id).filter(Boolean));
  const r = new Map<string, number>();
  for (const m of movs)
    if (
      m.tipo === "transferencia_saida" &&
      m.transferencia_id &&
      abertas.has(m.transferencia_id) &&
      !estornados.has(m.id)
    )
      r.set(m.item_id, r4((r.get(m.item_id) ?? 0) + m.quantidade));
  return r;
}

// ───────────── situação do item ─────────────

export type SituacaoItem =
  "vencido" | "zerado" | "abaixo_minimo" | "abaixo_ponto" | "vencendo" | "parado" | "ok";

export const ROTULO_SITUACAO_ITEM: Record<SituacaoItem, string> = {
  vencido: "Vencido",
  zerado: "Zerado",
  abaixo_minimo: "Abaixo do mínimo",
  abaixo_ponto: "Abaixo do ponto de pedido",
  vencendo: "Vencendo em 30 dias",
  parado: "Parado (60 dias sem saída)",
  ok: "OK",
};
export const TOM_SITUACAO_ITEM: Record<SituacaoItem, "ok" | "nc" | "andamento" | "aberta"> = {
  vencido: "nc",
  zerado: "nc",
  abaixo_minimo: "nc",
  abaixo_ponto: "andamento",
  vencendo: "andamento",
  parado: "aberta",
  ok: "ok",
};
// ordem de gravidade (para ordenar e para o card de início)
export const GRAVIDADE: SituacaoItem[] = [
  "vencido",
  "zerado",
  "abaixo_minimo",
  "abaixo_ponto",
  "vencendo",
  "parado",
  "ok",
];

export interface DadosSituacao {
  saldo: number;
  estoqueMinimo: number;
  pontoDePedido: number;
  lotes?: Lote[]; // com saldo
  ultimaSaida: string | null;
  ultimaEntrada: string | null;
}

// Todas as situações que se aplicam (a primeira é a mais grave).
export function situacoesDoItem(d: DadosSituacao, hoje: string): SituacaoItem[] {
  const r: SituacaoItem[] = [];
  const comSaldo = (d.lotes ?? []).filter((l) => l.quantidade > 0);
  if (comSaldo.some((l) => vencido(l.validade, hoje))) r.push("vencido");
  if (d.saldo <= 0) r.push("zerado");
  else if (d.estoqueMinimo > 0 && d.saldo < d.estoqueMinimo) r.push("abaixo_minimo");
  else if (d.pontoDePedido > 0 && d.saldo <= d.pontoDePedido) r.push("abaixo_ponto");
  if (
    comSaldo.some(
      (l) => l.validade && !vencido(l.validade, hoje) && l.validade <= somarDias(hoje, 30),
    )
  )
    r.push("vencendo");
  if (d.saldo > 0) {
    const ref = d.ultimaSaida ?? d.ultimaEntrada;
    if (ref && diasEntre(ref, hoje) >= 60) r.push("parado");
  }
  return r.length ? r : ["ok"];
}
export const situacaoDoItem = (d: DadosSituacao, hoje: string) => situacoesDoItem(d, hoje)[0]!;

// Contagem para os cards de início: itens abaixo do mínimo (inclui zerados com mínimo), vencidos e
// vencendo em 30 dias, em todos os almoxarifados recebidos.
export function contarAlertas(
  d: {
    saldos: {
      almoxarifado_id: string;
      item_id: string;
      quantidade: number;
      ultima_saida: string | null;
      ultima_entrada: string | null;
    }[];
    lotes: {
      almoxarifado_id: string;
      item_id: string;
      lote: string;
      validade: string | null;
      quantidade: number;
    }[];
    parametros: {
      almoxarifado_id: string;
      item_id: string;
      estoque_minimo: number;
      ponto_de_pedido: number;
    }[];
  },
  hoje: string,
): { abaixoMinimo: number; vencidos: number; vencendo: number } {
  const k = (a: string, i: string) => `${a}|${i}`;
  const saldos = new Map(d.saldos.map((s) => [k(s.almoxarifado_id, s.item_id), s]));
  const params = new Map(d.parametros.map((p) => [k(p.almoxarifado_id, p.item_id), p]));
  const chaves = new Set([...saldos.keys(), ...params.keys()]);
  const r = { abaixoMinimo: 0, vencidos: 0, vencendo: 0 };
  for (const c of chaves) {
    const s = saldos.get(c);
    const p = params.get(c);
    const sit = situacoesDoItem(
      {
        saldo: s?.quantidade ?? 0,
        estoqueMinimo: p?.estoque_minimo ?? 0,
        pontoDePedido: p?.ponto_de_pedido ?? 0,
        lotes: d.lotes.filter((l) => k(l.almoxarifado_id, l.item_id) === c),
        ultimaSaida: s?.ultima_saida ?? null,
        ultimaEntrada: s?.ultima_entrada ?? null,
      },
      hoje,
    );
    if (sit.includes("abaixo_minimo") || (sit.includes("zerado") && (p?.estoque_minimo ?? 0) > 0))
      r.abaixoMinimo++;
    if (sit.includes("vencido")) r.vencidos++;
    if (sit.includes("vencendo")) r.vencendo++;
  }
  return r;
}

// ───────────── reposição ─────────────

// Consumo médio diário dos últimos `dias` (saídas menos estornos de saída).
export function consumoMedioDiario(
  movs: Pick<Movimento, "tipo" | "sinal" | "quantidade" | "data">[],
  hoje: string,
  dias = 30,
): number {
  const de = somarDias(hoje, -dias + 1);
  let total = 0;
  for (const m of movs) {
    if (m.data < de || m.data > hoje) continue;
    if (m.tipo === "saida") total += m.quantidade;
    else if (m.tipo === "estorno" && m.sinal === 1) total -= m.quantidade; // estorno de saída
  }
  return r4(Math.max(0, total) / dias);
}

// Ponto de pedido sugerido = consumo médio diário × lead time + estoque mínimo.
export const pontoDePedidoSugerido = (consumoDiario: number, leadTime: number, minimo: number) =>
  r4(consumoDiario * Math.max(0, leadTime) + Math.max(0, minimo));

// Igual ao banco (est_verificar_reposicao): repor até 2 × ponto de pedido.
export const quantidadeDeReposicao = (saldo: number, pontoDePedido: number) =>
  r4(Math.max(2 * pontoDePedido - saldo, pontoDePedido));

export interface SugestaoReposicao {
  quantidade: number;
  dataNecessaria: string;
  prioridade: "alta" | "media";
}
export function sugerirReposicao(
  d: { saldo: number; estoqueMinimo: number; pontoDePedido: number; leadTime: number },
  hoje: string,
  demandaAberta: boolean,
): SugestaoReposicao | null {
  if (demandaAberta || d.pontoDePedido <= 0 || d.saldo > d.pontoDePedido) return null;
  return {
    quantidade: quantidadeDeReposicao(d.saldo, d.pontoDePedido),
    dataNecessaria: somarDias(hoje, Math.max(0, d.leadTime)),
    prioridade: d.saldo < d.estoqueMinimo ? "alta" : "media",
  };
}

// ───────────── consumo previsto × real ─────────────

export interface Previsto {
  insumo: string; // código do insumo (chave de comparação)
  descricao: string;
  unidade: string;
  codigoSequencia: string; // '' = sem serviço
  quantidade: number;
  custoUnitario?: number; // custo do insumo no orçamento (R$)
}
export interface Consumo {
  insumo: string; // código do insumo do item do estoque ('' = item avulso)
  itemId: string;
  descricao: string;
  unidade: string;
  codigoSequencia: string;
  pavimento: string;
  quantidade: number; // saída (estorno de saída já descontado: quantidade negativa)
  custo: number; // custo unitário (médio) da saída
}
export interface LinhaPrevistoReal {
  chave: string;
  insumo: string;
  descricao: string;
  unidade: string;
  codigoSequencia: string;
  previsto: number;
  real: number;
  diferenca: number; // real − previsto
  desperdicio: number | null; // % sobre o previsto (null sem previsto)
  valorPrevisto: number; // previsto × custo do orçamento
  valorReal: number; // saídas × custo médio
}

// Compara por insumo e serviço (codigo_sequencia). Consumo sem serviço compara com o previsto do
// insumo no orçamento inteiro quando o orçamento também não separa por serviço.
export function previstoReal(
  previstos: Previsto[],
  consumos: Consumo[],
  porServico = true,
): LinhaPrevistoReal[] {
  const k = (insumo: string, cs: string, itemId = "") =>
    `${insumo || `item:${itemId}`}|${porServico ? cs : ""}`;
  const m = new Map<string, LinhaPrevistoReal>();
  const linha = (
    chave: string,
    base: Omit<
      LinhaPrevistoReal,
      "previsto" | "real" | "diferenca" | "desperdicio" | "valorPrevisto" | "valorReal" | "chave"
    >,
  ) => {
    let l = m.get(chave);
    if (!l) {
      l = {
        chave,
        ...base,
        previsto: 0,
        real: 0,
        diferenca: 0,
        desperdicio: null,
        valorPrevisto: 0,
        valorReal: 0,
      };
      m.set(chave, l);
    }
    return l;
  };
  for (const p of previstos) {
    const l = linha(k(p.insumo, p.codigoSequencia), {
      insumo: p.insumo,
      descricao: p.descricao,
      unidade: p.unidade,
      codigoSequencia: porServico ? p.codigoSequencia : "",
    });
    l.previsto = r4(l.previsto + p.quantidade);
    l.valorPrevisto = r4(l.valorPrevisto + p.quantidade * (p.custoUnitario ?? 0));
  }
  for (const c of consumos) {
    const l = linha(k(c.insumo, c.codigoSequencia, c.itemId), {
      insumo: c.insumo,
      descricao: c.descricao,
      unidade: c.unidade,
      codigoSequencia: porServico ? c.codigoSequencia : "",
    });
    l.real = r4(l.real + c.quantidade);
    l.valorReal = r4(l.valorReal + c.quantidade * c.custo);
  }
  return [...m.values()]
    .map((l) => ({
      ...l,
      diferenca: r4(l.real - l.previsto),
      desperdicio: l.previsto > 0 ? r4(((l.real - l.previsto) / l.previsto) * 100) : null,
    }))
    .sort((a, b) => b.valorReal - a.valorReal || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

// Saídas (e estornos de saída, que descontam) → consumo por item, com o código do insumo.
export function consumosDosMovimentos(
  movs: (Pick<Movimento, "tipo" | "quantidade" | "custo_unitario"> & {
    item_id: string;
    codigo_sequencia: string;
    pavimento: string;
  })[],
  itens: Map<string, { nome: string; unidade: string; insumoCodigo: string }>,
): Consumo[] {
  return movs.map((m) => {
    const it = itens.get(m.item_id);
    return {
      insumo: it?.insumoCodigo ?? "",
      itemId: m.item_id,
      descricao: it?.nome ?? "item",
      unidade: it?.unidade ?? "",
      codigoSequencia: m.codigo_sequencia,
      pavimento: m.pavimento,
      quantidade: m.tipo === "estorno" ? -m.quantidade : m.quantidade,
      custo: m.custo_unitario,
    };
  });
}

// Consumo agrupado (por serviço, pavimento ou item), valorizado pelo custo médio da saída.
export function consumoPor(
  consumos: Consumo[],
  chave: "codigoSequencia" | "pavimento" | "itemId",
): { chave: string; quantidade: number; valor: number; itens: number }[] {
  const m = new Map<
    string,
    { chave: string; quantidade: number; valor: number; itens: Set<string> }
  >();
  for (const c of consumos) {
    const v = c[chave] || "";
    const g = m.get(v) ?? { chave: v, quantidade: 0, valor: 0, itens: new Set<string>() };
    g.quantidade = r4(g.quantidade + c.quantidade);
    g.valor = r4(g.valor + c.quantidade * c.custo);
    g.itens.add(c.itemId);
    m.set(v, g);
  }
  return [...m.values()]
    .map((g) => ({ chave: g.chave, quantidade: g.quantidade, valor: g.valor, itens: g.itens.size }))
    .sort((a, b) => b.valor - a.valor);
}

// Desperdício % de um grupo (serviço ou pavimento): (real − previsto) / previsto.
export const desperdicio = (previsto: number, real: number) =>
  previsto > 0 ? r4(((real - previsto) / previsto) * 100) : null;

// Desperdício por serviço e por pavimento. O orçamento não separa por pavimento: o previsto de cada
// insumo do serviço é dividido igualmente entre os pavimentos que têm tarefa desse serviço no
// cronograma. Só entram os insumos que o orçamento prevê para o serviço.
export function desperdicioPorGrupo(
  previstos: Previsto[],
  consumos: Consumo[],
  pavimentosDoServico: Map<string, string[]>,
): {
  servicos: { chave: string; previsto: number; real: number; desperdicio: number | null }[];
  pavimentos: { chave: string; previsto: number; real: number; desperdicio: number | null }[];
} {
  const chave = (insumo: string, cs: string) => `${insumo}|${cs}`;
  const prev = new Map<string, number>();
  for (const p of previstos)
    prev.set(
      chave(p.insumo, p.codigoSequencia),
      (prev.get(chave(p.insumo, p.codigoSequencia)) ?? 0) + p.quantidade,
    );
  const serv = new Map<string, { previsto: number; real: number }>();
  const pav = new Map<string, { previsto: number; real: number }>();
  for (const [k, q] of prev) {
    const cs = k.slice(k.indexOf("|") + 1);
    const s = serv.get(cs) ?? { previsto: 0, real: 0 };
    s.previsto += q;
    serv.set(cs, s);
    const pavs = pavimentosDoServico.get(cs) ?? [];
    for (const pv of pavs) {
      const g = pav.get(pv) ?? { previsto: 0, real: 0 };
      g.previsto += q / pavs.length;
      pav.set(pv, g);
    }
  }
  for (const c of consumos) {
    if (!prev.has(chave(c.insumo, c.codigoSequencia))) continue;
    const s = serv.get(c.codigoSequencia)!;
    s.real += c.quantidade;
    if (c.pavimento && (pavimentosDoServico.get(c.codigoSequencia) ?? []).includes(c.pavimento)) {
      const g = pav.get(c.pavimento)!;
      g.real += c.quantidade;
    }
  }
  const lista = (m: Map<string, { previsto: number; real: number }>) =>
    [...m.entries()]
      .filter(([, v]) => v.real !== 0)
      .map(([k, v]) => ({
        chave: k,
        previsto: r4(v.previsto),
        real: r4(v.real),
        desperdicio: desperdicio(v.previsto, v.real),
      }))
      .sort((a, b) => (b.desperdicio ?? 0) - (a.desperdicio ?? 0));
  return { servicos: lista(serv), pavimentos: lista(pav) };
}

// Falta de material para as tarefas da semana. Necessidade de cada tarefa (serviço × pavimento):
// o previsto do orçamento para o serviço dividido pelos pavimentos dele, menos o que já saiu do
// estoque para aquele serviço e pavimento; mais as requisições ainda não atendidas das tarefas.
// Só entram insumos que existem como item do estoque (os outros não são controlados aqui).
export interface FaltaMaterial {
  chave: string; // código do insumo ou "item:<id>"
  descricao: string;
  unidade: string;
  necessario: number;
  saldo: number;
  falta: number;
  tarefas: string[]; // nomes
}
export function faltasDaSemana(p: {
  tarefas: {
    id: string;
    nome: string;
    codigo_sequencia: string | null;
    pavimento?: string | null | undefined;
  }[];
  previstos: Previsto[];
  pavimentosDoServico: Map<string, string[]>;
  consumos: Consumo[];
  requisicoes: { tarefa_id: string | null; item_id: string; pendente: number }[];
  itens: { id: string; nome: string; unidade: string; insumoCodigo: string }[];
  saldoPorItem: Map<string, number>;
}): FaltaMaterial[] {
  const porInsumo = new Map<string, typeof p.itens>();
  for (const i of p.itens)
    if (i.insumoCodigo)
      porInsumo.set(i.insumoCodigo, [...(porInsumo.get(i.insumoCodigo) ?? []), i]);
  const nec = new Map<string, FaltaMaterial>();
  const somar = (
    chave: string,
    base: { descricao: string; unidade: string; saldo: number },
    q: number,
    tarefa: string,
  ) => {
    if (q <= 0) return;
    const f = nec.get(chave) ?? { chave, ...base, necessario: 0, falta: 0, tarefas: [] };
    f.necessario = r4(f.necessario + q);
    if (!f.tarefas.includes(tarefa)) f.tarefas.push(tarefa);
    nec.set(chave, f);
  };
  const saldoInsumo = (cod: string) =>
    r4((porInsumo.get(cod) ?? []).reduce((s, i) => s + (p.saldoPorItem.get(i.id) ?? 0), 0));
  for (const t of p.tarefas) {
    const cs = t.codigo_sequencia ?? "";
    if (cs && t.pavimento) {
      const pavs = p.pavimentosDoServico.get(cs) ?? [t.pavimento];
      for (const pr of p.previstos) {
        if (pr.codigoSequencia !== cs || !porInsumo.has(pr.insumo)) continue;
        const usado = p.consumos
          .filter(
            (c) =>
              c.insumo === pr.insumo && c.codigoSequencia === cs && c.pavimento === t.pavimento,
          )
          .reduce((s, c) => s + c.quantidade, 0);
        const item = porInsumo.get(pr.insumo)![0]!;
        somar(
          pr.insumo,
          { descricao: item.nome, unidade: item.unidade, saldo: saldoInsumo(pr.insumo) },
          pr.quantidade / Math.max(1, pavs.length) - usado,
          t.nome,
        );
      }
    }
    for (const r of p.requisicoes) {
      if (r.tarefa_id !== t.id) continue;
      const item = p.itens.find((i) => i.id === r.item_id);
      if (!item) continue;
      const chave = item.insumoCodigo || `item:${item.id}`;
      somar(
        chave,
        {
          descricao: item.nome,
          unidade: item.unidade,
          saldo: item.insumoCodigo
            ? saldoInsumo(item.insumoCodigo)
            : (p.saldoPorItem.get(item.id) ?? 0),
        },
        r.pendente,
        t.nome,
      );
    }
  }
  return [...nec.values()]
    .map((f) => ({ ...f, falta: r4(Math.max(0, f.necessario - f.saldo)) }))
    .filter((f) => f.falta > 0)
    .sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR"));
}

// Estoque no RDO: o que foi recebido (entradas e transferências recebidas) e consumido (saídas
// menos estornos de saída) no dia, somado por item.
export interface LinhaEstoqueDia {
  grupo: "Recebido" | "Consumido";
  itemId: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  detalhe: string; // fornecedor/NF ou serviços/pavimentos
}
export function estoqueDoDia(
  movs: (Pick<Movimento, "id" | "tipo" | "quantidade" | "estorna_id"> & {
    item_id: string;
    fornecedor: string;
    nota_fiscal: string;
    pavimento: string;
  })[],
  itens: Map<string, { nome: string; unidade: string }>,
  rotuloPavimento: (p: string) => string = (p) => p,
): LinhaEstoqueDia[] {
  const tipoDe = new Map(movs.map((m) => [m.id, m.tipo]));
  const m = new Map<string, LinhaEstoqueDia & { detalhes: Set<string> }>();
  for (const x of movs) {
    const estornoDeSaida = x.tipo === "estorno" && tipoDe.get(x.estorna_id ?? "") === "saida";
    const grupo =
      x.tipo === "entrada" || x.tipo === "transferencia_entrada"
        ? "Recebido"
        : x.tipo === "saida" || estornoDeSaida
          ? "Consumido"
          : null;
    if (!grupo) continue;
    const k = `${grupo}|${x.item_id}`;
    const it = itens.get(x.item_id);
    const l = m.get(k) ?? {
      grupo,
      itemId: x.item_id,
      descricao: it?.nome ?? "item",
      unidade: it?.unidade ?? "",
      quantidade: 0,
      detalhe: "",
      detalhes: new Set<string>(),
    };
    l.quantidade = r4(l.quantidade + (estornoDeSaida ? -x.quantidade : x.quantidade));
    const d =
      grupo === "Recebido"
        ? [x.fornecedor, x.nota_fiscal && `NF ${x.nota_fiscal}`].filter(Boolean).join(" · ")
        : x.pavimento
          ? rotuloPavimento(x.pavimento)
          : "";
    if (d) l.detalhes.add(d);
    m.set(k, l);
  }
  return [...m.values()]
    .filter((l) => l.quantidade > 0)
    .map(({ detalhes, ...l }) => ({ ...l, detalhe: [...detalhes].join(", ") }))
    .sort(
      (a, b) => a.grupo.localeCompare(b.grupo) || a.descricao.localeCompare(b.descricao, "pt-BR"),
    );
}

// ───────────── curva ABC por valor de consumo ─────────────

export interface LinhaAbcEstoque {
  itemId: string;
  descricao: string;
  valor: number;
  percentual: number;
  acumulado: number;
  classe: "A" | "B" | "C";
}

// A até 80% do valor acumulado, B até 95%, C o resto (o item que cruza a fronteira fica na classe).
export function curvaAbc(
  itens: { itemId: string; descricao: string; valor: number }[],
): LinhaAbcEstoque[] {
  const lista = itens.filter((i) => i.valor > 0).sort((a, b) => b.valor - a.valor);
  const total = lista.reduce((s, i) => s + i.valor, 0);
  let acc = 0;
  return lista.map((i) => {
    const antes = acc;
    acc += i.valor;
    const pct = total ? (i.valor / total) * 100 : 0;
    const acumulado = total ? (acc / total) * 100 : 0;
    const inicio = total ? (antes / total) * 100 : 0;
    return {
      ...i,
      percentual: r4(pct),
      acumulado: r4(acumulado),
      classe: inicio < 80 ? "A" : inicio < 95 ? "B" : "C",
    };
  });
}

// ───────────── inventário ─────────────

export interface LinhaInventario {
  item_id: string;
  lote: string;
  quantidade_sistema: number;
  quantidade_contada: number | null;
  justificativa: string;
}

export function diferencasInventario(linhas: LinhaInventario[]) {
  const comDif = linhas
    .filter(
      (l) => l.quantidade_contada !== null && r4(l.quantidade_contada - l.quantidade_sistema) !== 0,
    )
    .map((l) => ({
      ...l,
      diferenca: r4(l.quantidade_contada! - l.quantidade_sistema),
      ajuste: (l.quantidade_contada! > l.quantidade_sistema ? "ajuste_mais" : "ajuste_menos") as
        "ajuste_mais" | "ajuste_menos",
    }));
  return {
    faltaContar: linhas.filter((l) => l.quantidade_contada === null).length,
    sobras: comDif.filter((l) => l.diferenca > 0),
    faltas: comDif.filter((l) => l.diferenca < 0),
    semJustificativa: comDif.filter((l) => !l.justificativa.trim()).length,
    ajustes: comDif,
  };
}

// ───────────── etiquetas ─────────────

export const qrDoItem = (id: string) => `checkobra:item:${id}`;
export const qrDoLocal = (id: string) => `checkobra:local:${id}`;

// O que a câmera leu: QR das etiquetas ou código de barras/código interno.
export function lerEtiqueta(
  codigo: string,
): { tipo: "item" | "local"; id: string } | { tipo: "codigo"; valor: string } {
  const m = /^checkobra:(item|local):([0-9a-f-]{36})$/i.exec(codigo.trim());
  if (m) return { tipo: m[1]!.toLowerCase() as "item" | "local", id: m[2]! };
  return { tipo: "codigo", valor: codigo.trim() };
}

// Acha o item pelo que foi lido (QR, código de barras ou código interno, sem diferenciar maiúsculas).
export function itemDoCodigo<T extends { id: string; codigo: string; codigo_barras: string }>(
  itens: T[],
  lido: string,
): T | undefined {
  const e = lerEtiqueta(lido);
  if (e.tipo !== "codigo") return e.tipo === "item" ? itens.find((i) => i.id === e.id) : undefined;
  const v = e.valor.toLowerCase();
  return (
    itens.find((i) => i.codigo_barras && i.codigo_barras.toLowerCase() === v) ??
    itens.find((i) => i.codigo && i.codigo.toLowerCase() === v)
  );
}

// ───────────── formatação ─────────────

export const fmtQtd = (n: number, casas = 4) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas });
