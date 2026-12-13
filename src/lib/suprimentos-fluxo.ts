// Fluxo de suprimentos da obra: REQUISIÇÃO → COTAÇÃO → APROVAÇÃO → PEDIDO → ENTREGA. Quantidades
// cotada/pedida/recebida de cada item da requisição (igual ao banco, sup_req_quantidades), situação
// calculada, etapa e linha do tempo, situação do prazo, indicadores do painel, pedidos gerados da
// cotação (um por fornecedor × obra), recebimento e migração das demandas antigas. Só lógica.
import { diasEntre, inicioDaSemana, somarDias } from "./last-planner";

// ───────────── requisição ─────────────

export type StatusReq =
  | "rascunho"
  | "aguardando_obra"
  | "enviada"
  | "recebida"
  | "em_cotacao"
  | "em_pedido"
  | "entregue_parcial"
  | "entregue"
  | "recusada"
  | "cancelada";

export const ROTULO_STATUS_REQ: Record<StatusReq, string> = {
  rascunho: "Rascunho",
  aguardando_obra: "Aguardando aprovação da obra",
  enviada: "Enviada",
  recebida: "Recebida por suprimentos",
  em_cotacao: "Em cotação",
  em_pedido: "Em pedido",
  entregue_parcial: "Entregue parcial",
  entregue: "Entregue",
  recusada: "Recusada",
  cancelada: "Cancelada",
};
export const TOM_STATUS_REQ: Record<StatusReq, "ok" | "nc" | "andamento" | "aberta"> = {
  rascunho: "aberta",
  aguardando_obra: "andamento",
  enviada: "andamento",
  recebida: "andamento",
  em_cotacao: "andamento",
  em_pedido: "andamento",
  entregue_parcial: "andamento",
  entregue: "ok",
  recusada: "nc",
  cancelada: "aberta",
};
export const STATUS_REQ = Object.keys(ROTULO_STATUS_REQ) as StatusReq[];
export const reqEncerrada = (s: string) =>
  s === "entregue" || s === "recusada" || s === "cancelada";

export interface ItemReq {
  id: string;
  quantidade: number;
}
export interface OrigemCotacao {
  item_id: string; // item da cotação
  demanda_item_id: string;
  quantidade: number;
  cotacao_cancelada: boolean;
}
export interface ItemPedido {
  cotacao_item_id: string | null;
  demanda_item_id: string | null; // pedido avulso
  quantidade: number;
  quantidade_recebida: number;
  pedido_cancelado: boolean;
}
export interface QuantidadesItem {
  quantidade: number;
  cotada: number;
  pedida: number;
  recebida: number;
  pendente: number; // a receber
}

const r4 = (n: number) => Math.round((n + Number.EPSILON) * 1e4) / 1e4;

// O item do pedido é rateado entre as partes (origens) do item da cotação pela quantidade de cada
// uma; o pedido avulso aponta o item da requisição direto.
export function quantidadesDosItens(
  itens: ItemReq[],
  origens: OrigemCotacao[],
  pedidos: ItemPedido[],
): Map<string, QuantidadesItem> {
  const validas = origens.filter((o) => !o.cotacao_cancelada);
  const somaPorItem = new Map<string, number>();
  for (const o of validas)
    somaPorItem.set(o.item_id, (somaPorItem.get(o.item_id) ?? 0) + o.quantidade);
  const r = new Map<string, QuantidadesItem>();
  for (const i of itens) {
    const cotada = validas
      .filter((o) => o.demanda_item_id === i.id)
      .reduce((s, o) => s + o.quantidade, 0);
    let pedida = 0;
    let recebida = 0;
    for (const p of pedidos) {
      if (p.pedido_cancelado) continue;
      let parte = 0;
      if (p.demanda_item_id === i.id) parte = 1;
      else if (p.cotacao_item_id) {
        const o = validas.find(
          (x) => x.item_id === p.cotacao_item_id && x.demanda_item_id === i.id,
        );
        const soma = somaPorItem.get(p.cotacao_item_id) ?? 0;
        if (o && soma) parte = o.quantidade / soma;
      }
      pedida += p.quantidade * parte;
      recebida += p.quantidade_recebida * parte;
    }
    r.set(i.id, {
      quantidade: i.quantidade,
      cotada: r4(cotada),
      pedida: r4(pedida),
      recebida: r4(recebida),
      pendente: r4(Math.max(0, Math.min(i.quantidade, pedida) - recebida)),
    });
  }
  return r;
}

// Situação pelas quantidades (igual a sup_req_atualizar): a obra e a recusa/cancelamento mandam.
export function statusPelasQuantidades(atual: StatusReq, qs: QuantidadesItem[]): StatusReq {
  if (["rascunho", "aguardando_obra", "recusada", "cancelada"].includes(atual)) return atual;
  const tudo = qs.length > 0 && qs.every((q) => q.recebida >= q.quantidade - 0.00005);
  if (tudo) return "entregue";
  if (qs.some((q) => q.recebida > 0)) return "entregue_parcial";
  if (qs.some((q) => q.pedida > 0)) return "em_pedido";
  if (qs.some((q) => q.cotada > 0)) return "em_cotacao";
  if (["em_cotacao", "em_pedido", "entregue_parcial", "entregue"].includes(atual))
    return "recebida";
  return atual;
}

// ───────────── etapa e linha do tempo ─────────────

export type Etapa = "requisicao" | "cotacao" | "aprovacao" | "pedido" | "entrega";
export const ETAPAS: { v: Etapa; l: string }[] = [
  { v: "requisicao", l: "Requisição" },
  { v: "cotacao", l: "Cotação" },
  { v: "aprovacao", l: "Aprovação" },
  { v: "pedido", l: "Pedido" },
  { v: "entrega", l: "Entrega" },
];

export interface CotacaoResumo {
  id: string;
  numero: number;
  status: string; // rascunho, em_cotacao, em_equalizacao, aguardando_aprovacao, aprovado, emitido, cancelado
  recebidas: number; // propostas válidas
}
export interface PedidoResumo {
  id: string;
  numero: number;
  status: string;
  data_entrega_prevista: string | null;
}

// Em que etapa a requisição está (para a coluna do quadro e o destaque da linha do tempo).
export function etapaDaRequisicao(
  status: StatusReq,
  cotacoes: CotacaoResumo[],
  pedidos: PedidoResumo[],
): Etapa | "concluida" | "encerrada" {
  if (status === "entregue") return "concluida";
  if (status === "recusada" || status === "cancelada") return "encerrada";
  if (status === "entregue_parcial") return "entrega";
  const cots = cotacoes.filter((c) => c.status !== "cancelado");
  if (status === "em_pedido" || pedidos.some((p) => p.status !== "cancelado")) return "entrega";
  if (cots.some((c) => c.status === "aprovado" || c.status === "emitido")) return "pedido";
  if (cots.some((c) => c.status === "aguardando_aprovacao")) return "aprovacao";
  if (status === "em_cotacao" || cots.length) return "cotacao";
  return "requisicao";
}

export type EstadoPasso = "feito" | "atual" | "pendente" | "encerrado";
export interface Passo {
  etapa: Etapa;
  rotulo: string;
  estado: EstadoPasso;
  detalhe: string;
}

export function linhaDoTempo(
  status: StatusReq,
  cotacoes: CotacaoResumo[],
  pedidos: PedidoResumo[],
  minimo = 3,
): Passo[] {
  const e = etapaDaRequisicao(status, cotacoes, pedidos);
  const ordem = ETAPAS.map((x) => x.v);
  const idx = e === "concluida" ? ordem.length : e === "encerrada" ? -1 : ordem.indexOf(e);
  const cots = cotacoes.filter((c) => c.status !== "cancelado");
  const recebidas = cots.length ? Math.max(...cots.map((c) => c.recebidas)) : 0;
  const vivos = pedidos.filter((p) => p.status !== "cancelado");
  const detalhe: Record<Etapa, string> = {
    requisicao: ROTULO_STATUS_REQ[status],
    cotacao: cots.length ? `${Math.min(recebidas, minimo)} de ${minimo}` : "",
    aprovacao: cots.some((c) => c.status === "aguardando_aprovacao") ? "aguardando" : "",
    pedido: vivos.length
      ? vivos.map((p) => `OC-${String(p.numero).padStart(4, "0")}`).join(", ")
      : "",
    entrega:
      status === "entregue"
        ? "entregue"
        : status === "entregue_parcial"
          ? "parcial"
          : (vivos[0]?.data_entrega_prevista ?? ""),
  };
  return ETAPAS.map((x, k) => ({
    etapa: x.v,
    rotulo: x.l,
    estado: e === "encerrada" ? "encerrado" : k < idx ? "feito" : k === idx ? "atual" : "pendente",
    detalhe: detalhe[x.v],
  }));
}

// ───────────── prazo ─────────────

export type SituacaoPrazo =
  | "concluida"
  | "encerrada"
  | "pedir_hoje"
  | "pedido_atrasado"
  | "entrega_atrasada"
  | "no_prazo"
  | "sem_data";
export const ROTULO_PRAZO: Record<SituacaoPrazo, string> = {
  concluida: "Entregue",
  encerrada: "Encerrada",
  pedir_hoje: "Pedir até hoje",
  pedido_atrasado: "Pedido atrasado",
  entrega_atrasada: "Entrega atrasada",
  no_prazo: "No prazo",
  sem_data: "Sem data necessária",
};
export const TOM_PRAZO: Record<SituacaoPrazo, "ok" | "nc" | "andamento" | "aberta"> = {
  concluida: "ok",
  encerrada: "aberta",
  pedir_hoje: "andamento",
  pedido_atrasado: "nc",
  entrega_atrasada: "nc",
  no_prazo: "aberta",
  sem_data: "aberta",
};

export function situacaoDoPrazo(
  r: {
    status: StatusReq;
    data_necessaria: string | null;
    data_limite_pedido: string | null;
    data_prevista_entrega: string | null;
  },
  hoje: string,
): SituacaoPrazo {
  if (r.status === "entregue") return "concluida";
  if (r.status === "recusada" || r.status === "cancelada") return "encerrada";
  const pedido = ["em_pedido", "entregue_parcial"].includes(r.status);
  if (pedido) {
    const ref = r.data_prevista_entrega ?? r.data_necessaria;
    return ref && ref < hoje ? "entrega_atrasada" : "no_prazo";
  }
  if (!r.data_necessaria) return "sem_data";
  if (r.data_limite_pedido) {
    if (r.data_limite_pedido < hoje) return "pedido_atrasado";
    if (r.data_limite_pedido === hoje) return "pedir_hoje";
  }
  return "no_prazo";
}

export const pedidoAtrasado = (
  p: Pick<PedidoResumo, "status" | "data_entrega_prevista">,
  hoje: string,
) =>
  !["entregue", "cancelado"].includes(p.status) &&
  !!p.data_entrega_prevista &&
  p.data_entrega_prevista < hoje;

// ───────────── indicadores do painel ─────────────

export interface Indicadores {
  aguardandoSuprimentos: number;
  cotacoesAbertas: number;
  convitesSemResposta: number;
  prazoPropostasVencendo: number;
  cotacoesMenosDe3: number;
  aguardandoAprovacao: number;
  pedidosAtrasados: number;
  divergencias: number;
  aPedirSemana: number;
}

export function indicadores(p: {
  requisicoes: { status: StatusReq; data_limite_pedido: string | null }[];
  cotacoes: (CotacaoResumo & { convidados: number; prazo_propostas: string | null })[];
  pedidos: PedidoResumo[];
  divergenciasAbertas: number;
  hoje: string;
  fimDaSemana: string;
}): Indicadores {
  const abertas = p.cotacoes.filter((c) =>
    ["rascunho", "em_cotacao", "em_equalizacao"].includes(c.status),
  );
  return {
    aguardandoSuprimentos: p.requisicoes.filter((r) => r.status === "enviada").length,
    cotacoesAbertas: abertas.length,
    convitesSemResposta: abertas.reduce((s, c) => s + Math.max(0, c.convidados - c.recebidas), 0),
    prazoPropostasVencendo: abertas.filter(
      (c) => c.prazo_propostas && diasEntre(p.hoje, c.prazo_propostas) <= 2,
    ).length,
    cotacoesMenosDe3: abertas.filter((c) => c.recebidas < 3).length,
    aguardandoAprovacao: p.cotacoes.filter((c) => c.status === "aguardando_aprovacao").length,
    pedidosAtrasados: p.pedidos.filter((x) => pedidoAtrasado(x, p.hoje)).length,
    divergencias: p.divergenciasAbertas,
    aPedirSemana: p.requisicoes.filter(
      (r) =>
        ["enviada", "recebida", "em_cotacao"].includes(r.status) &&
        !!r.data_limite_pedido &&
        r.data_limite_pedido <= p.fimDaSemana,
    ).length,
  };
}

// ───────────── pedidos gerados da cotação ─────────────

// Um pedido por fornecedor vencedor × obra (material); a mão de obra vira contrato pelo mesmo grupo.
export function pedidosDaCotacao(
  itens: { id: string; empreendimento_id: string; tipo_linha: "material" | "mao_de_obra" }[],
  vencedores: Record<string, string>,
): {
  propostaId: string;
  empreendimento_id: string;
  tipo: "material" | "mao_de_obra";
  itens: string[];
}[] {
  const m = new Map<
    string,
    {
      propostaId: string;
      empreendimento_id: string;
      tipo: "material" | "mao_de_obra";
      itens: string[];
    }
  >();
  for (const i of itens) {
    const p = vencedores[i.id];
    if (!p) continue;
    const k = `${p}|${i.empreendimento_id}|${i.tipo_linha}`;
    const g = m.get(k) ?? {
      propostaId: p,
      empreendimento_id: i.empreendimento_id,
      tipo: i.tipo_linha,
      itens: [],
    };
    g.itens.push(i.id);
    m.set(k, g);
  }
  return [...m.values()];
}

// Próximo número (OC-0001…) a partir dos números usados.
export const proximoNumero = (usados: number[]) => (usados.length ? Math.max(...usados) : 0) + 1;
export const numeroFormatado = (prefixo: "OC" | "PC" | "SUP", n: number) =>
  `${prefixo}-${String(n).padStart(4, "0")}`;

// ───────────── recebimento ─────────────

export type TipoDivergencia = "falta" | "avaria" | "item_errado";
export const ROTULO_DIVERGENCIA: Record<TipoDivergencia, string> = {
  falta: "Falta",
  avaria: "Avaria",
  item_errado: "Item errado",
};

// Situação do pedido depois do recebimento (igual ao banco).
export function statusDoPedidoAposRecebimento(
  itens: { quantidade: number; quantidade_recebida: number }[],
  atual: string,
): string {
  if (itens.length && itens.every((i) => i.quantidade_recebida >= i.quantidade - 0.00005))
    return "entregue";
  if (itens.some((i) => i.quantidade_recebida > 0)) return "entregue_parcial";
  return atual;
}

// Valida o que o almoxarife conferiu: não recebe mais que o pendente sem marcar divergência.
export function validarRecebimento(
  linhas: {
    descricao: string;
    pendente: number;
    quantidade: number;
    divergencia: TipoDivergencia | null;
  }[],
): string | null {
  if (!linhas.some((l) => l.quantidade > 0 || l.divergencia))
    return "Informe o que chegou (ou a divergência).";
  for (const l of linhas) {
    if (l.quantidade < 0) return `Quantidade inválida em "${l.descricao}".`;
    if (l.quantidade > l.pendente + 0.00005 && !l.divergencia)
      return `"${l.descricao}": chegou mais que o pendente (${l.pendente}). Marque a divergência.`;
  }
  return null;
}

// ───────────── migração das demandas antigas ─────────────

export function statusDaDemandaAntiga(etapaDaLista: string | null): StatusReq {
  switch (etapaDaLista) {
    case "cotacao":
    case "aprovacao":
      return "em_cotacao";
    case "pedido":
    case "transito":
      return "em_pedido";
    case "entregue":
      return "entregue";
    case "cancelada":
      return "cancelada";
    default:
      return "recebida";
  }
}
// Vira também cotação + pedido quando já tinha fornecedor ou número de OC e estava no pedido em diante.
export const demandaAntigaTemPedido = (d: {
  fornecedor: string;
  numero_pedido: string;
  etapa: string | null;
}) =>
  (!!d.fornecedor.trim() || !!d.numero_pedido.trim()) &&
  ["pedido", "transito", "entregue"].includes(d.etapa ?? "");

// ───────────── caixa de entrada da cotação ─────────────

// Quanto do item da requisição ainda não entrou em cotação (as canceladas não contam).
export const faltaCotar = (i: { quantidade: number; cotada: number }) =>
  r4(Math.max(0, i.quantidade - i.cotada));

// Parte escolhida de cada item: vazio = tudo o que falta; limitada ao que falta; zero fica de fora.
export function partesEscolhidas(
  itens: { id: string; quantidade: number; cotada: number }[],
  escolha: Record<string, number | undefined>,
): Map<string, number> {
  const r = new Map<string, number>();
  for (const i of itens) {
    const falta = faltaCotar(i);
    const q = escolha[i.id] === undefined ? falta : Math.min(falta, Math.max(0, escolha[i.id]!));
    if (q > 0) r.set(i.id, r4(q));
  }
  return r;
}

// ───────────── QR do pedido de compra (no PDF; o almoxarife lê para receber) ─────────────

export const qrDoPedido = (id: string) => `checkobra:oc:${id}`;
export function pedidoDoQr(codigo: string): string | null {
  const m = /^checkobra:oc:([0-9a-f-]{36})$/i.exec(codigo.trim());
  return m ? m[1]!.toLowerCase() : null;
}

// Pedido ainda a receber na obra (emitido em diante, não entregue nem cancelado).
export const pedidoAReceber = (status: string) =>
  ["emitido", "enviado", "confirmado", "em_transito", "entregue_parcial"].includes(status);

export type StatusPedidoCompra =
  | "emitido"
  | "enviado"
  | "confirmado"
  | "em_transito"
  | "entregue_parcial"
  | "entregue"
  | "cancelado";
export const ROTULO_STATUS_OC: Record<StatusPedidoCompra, string> = {
  emitido: "Emitido",
  enviado: "Enviado ao fornecedor",
  confirmado: "Confirmado",
  em_transito: "Em trânsito",
  entregue_parcial: "Entregue parcial",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
export const TOM_STATUS_OC: Record<StatusPedidoCompra, "ok" | "nc" | "andamento" | "aberta"> = {
  emitido: "aberta",
  enviado: "andamento",
  confirmado: "andamento",
  em_transito: "andamento",
  entregue_parcial: "andamento",
  entregue: "ok",
  cancelado: "nc",
};
// Próximos passos que o comprador marca (entregue parcial/entregue vêm do recebimento).
export function proximosStatusOc(status: string): ("enviado" | "confirmado" | "em_transito")[] {
  const ordem = ["emitido", "enviado", "confirmado", "em_transito"] as const;
  const k = ordem.indexOf(status as (typeof ordem)[number]);
  if (k < 0) return [];
  return ordem.slice(k + 1) as ("enviado" | "confirmado" | "em_transito")[];
}

// ───────────── painel de acompanhamento (Demandas) ─────────────

export const COLUNAS_DEMANDAS: { v: Etapa | "concluida"; l: string }[] = [
  ...ETAPAS,
  { v: "concluida", l: "Entregue" },
];

// Entrega prevista da requisição: a mais cedo entre os pedidos ainda abertos.
export const entregaPrevista = (pedidos: PedidoResumo[]) =>
  pedidos
    .filter((p) => !["entregue", "cancelado"].includes(p.status) && p.data_entrega_prevista)
    .map((p) => p.data_entrega_prevista!)
    .sort()[0] ?? null;

export interface ReqCalendario {
  id: string;
  status: string;
  data_necessaria: string | null;
  data_limite_pedido: string | null;
  entrega_prevista: string | null;
}
// Semanas com o que precisa chegar na obra, o limite para pedir (ainda sem pedido) e as entregas
// previstas; o que já venceu entra na semana atual.
export function calendarioRequisicoes<T extends ReqCalendario>(rs: T[], hoje: string, semanas = 6) {
  const inicio = inicioDaSemana(hoje);
  const vivas = rs.filter((r) => !reqEncerrada(r.status) && r.status !== "rascunho");
  const semPedido = (s: string) =>
    ["aguardando_obra", "enviada", "recebida", "em_cotacao"].includes(s);
  const ordenar = (k: keyof ReqCalendario) => (a: T, b: T) =>
    String(a[k] ?? "").localeCompare(String(b[k] ?? ""));
  return Array.from({ length: semanas }, (_, i) => {
    const de = somarDias(inicio, i * 7);
    const ate = somarDias(de, 6);
    const naSemana = (x: string | null) => !!x && (i === 0 ? x <= ate : x >= de && x <= ate);
    return {
      semana: de,
      pedir: vivas
        .filter((r) => semPedido(r.status) && naSemana(r.data_limite_pedido))
        .sort(ordenar("data_limite_pedido")),
      chegam: vivas.filter((r) => naSemana(r.entrega_prevista)).sort(ordenar("entrega_prevista")),
      necessarias: vivas
        .filter((r) => naSemana(r.data_necessaria))
        .sort(ordenar("data_necessaria")),
    };
  });
}
