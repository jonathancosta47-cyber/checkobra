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

export interface LinhaKardex extends Movimento {
  saldo: number;
  custoMedio: number;
  valor: number; // quantidade × custo unitário (com sinal)
}

export function kardex(movs: Movimento[]): LinhaKardex[] {
  const ordem = [...movs].sort(
    (a, b) =>
      a.data.localeCompare(b.data) || (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  const feitos: Movimento[] = [];
  return ordem.map((m) => {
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
  valorReal: number;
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
      "previsto" | "real" | "diferenca" | "desperdicio" | "valorReal" | "chave"
    >,
  ) => {
    let l = m.get(chave);
    if (!l) {
      l = { chave, ...base, previsto: 0, real: 0, diferenca: 0, desperdicio: null, valorReal: 0 };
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

// ───────────── formatação ─────────────

export const fmtQtd = (n: number, casas = 4) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas });
