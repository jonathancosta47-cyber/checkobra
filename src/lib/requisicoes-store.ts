// Requisições de compra da obra (tabela sup_demandas): ações do fluxo (enviar, aprovação da obra,
// recebimento por suprimentos, recusa, cancelamento), quantidades cotada/pedida/recebida por item e
// as cotações e pedidos de compra ligados, para a linha do tempo.
import { supabase } from "@/integrations/supabase/client";
import type { CotacaoResumo, PedidoResumo, StatusReq } from "./suprimentos-fluxo";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};
const n = (v: unknown) => Number(v ?? 0);

// Envia o rascunho: vai para suprimentos ou espera a aprovação da obra (valor acima do limite).
export async function enviarRequisicao(id: string): Promise<StatusReq> {
  const { data, error } = await supabase.rpc("sup_req_enviar", { p_demanda: id });
  falhou(error);
  return data as StatusReq;
}

export async function aprovarNaObra(id: string, aprovar: boolean, motivo = "") {
  const { error } = await supabase.rpc("sup_req_aprovar_obra", {
    p_demanda: id,
    p_aprovar: aprovar,
    p_motivo: motivo,
  });
  falhou(error);
}

export async function receberRequisicao(id: string, aceitar: boolean, motivo = "") {
  const { error } = await supabase.rpc("sup_req_receber", {
    p_demanda: id,
    p_aceitar: aceitar,
    p_motivo: motivo,
  });
  falhou(error);
}

export async function cancelarRequisicao(id: string) {
  const { error } = await supabase
    .from("sup_demandas")
    .update({ status: "cancelada" })
    .eq("id", id);
  if (error)
    throw new Error(
      error.code === "42501"
        ? "Depois de recebida por suprimentos, só suprimentos cancela a requisição."
        : error.message,
    );
}

export interface QuantidadesReq {
  demanda_item_id: string;
  quantidade: number;
  cotada: number;
  pedida: number;
  recebida: number;
}
export async function quantidadesDaRequisicao(id: string): Promise<Map<string, QuantidadesReq>> {
  const { data, error } = await supabase.rpc("sup_req_quantidades", { p_demanda: id });
  falhou(error);
  return new Map(
    (data ?? []).map((q) => [
      q.demanda_item_id,
      {
        demanda_item_id: q.demanda_item_id,
        quantidade: n(q.quantidade),
        cotada: n(q.cotada),
        pedida: n(q.pedida),
        recebida: n(q.recebida),
      },
    ]),
  );
}

export interface LigacoesReq {
  cotacoes: CotacaoResumo[];
  pedidos: PedidoResumo[];
}

// Cotações (pelas partes dos itens) e pedidos de compra (pelos itens rateados ou avulsos) de várias
// requisições de uma vez.
export async function ligacoesDasRequisicoes(ids: string[]): Promise<Map<string, LigacoesReq>> {
  const r = new Map<string, LigacoesReq>(ids.map((id) => [id, { cotacoes: [], pedidos: [] }]));
  if (!ids.length) return r;
  const itens = await supabase
    .from("sup_demanda_itens")
    .select("id, demanda_id")
    .in("demanda_id", ids);
  falhou(itens.error);
  const reqDoItem = new Map((itens.data ?? []).map((i) => [i.id, i.demanda_id]));
  const itemIds = [...reqDoItem.keys()];
  if (!itemIds.length) return r;
  const orig = await supabase
    .from("sup_cotacao_item_origens")
    .select("item_id, demanda_item_id")
    .in("demanda_item_id", itemIds);
  falhou(orig.error);
  const cotItemIds = [...new Set((orig.data ?? []).map((o) => o.item_id))];
  const [cotItens, ocPorCot, ocAvulso] = await Promise.all([
    cotItemIds.length
      ? supabase.from("sup_pedido_itens").select("id, pedido_id").in("id", cotItemIds)
      : Promise.resolve({ data: [], error: null }),
    cotItemIds.length
      ? supabase
          .from("sup_oc_itens")
          .select("oc_id, cotacao_item_id")
          .in("cotacao_item_id", cotItemIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("sup_oc_itens").select("oc_id, demanda_item_id").in("demanda_item_id", itemIds),
  ]);
  falhou(cotItens.error);
  falhou(ocPorCot.error);
  falhou(ocAvulso.error);
  const cotDoItem = new Map((cotItens.data ?? []).map((i) => [i.id, i.pedido_id]));
  const cotIds = [...new Set(cotDoItem.values())];
  const ocIds = [
    ...new Set([...(ocPorCot.data ?? []), ...(ocAvulso.data ?? [])].map((o) => o.oc_id)),
  ];
  const [cots, ocs] = await Promise.all([
    cotIds.length
      ? supabase
          .from("sup_pedidos")
          .select("id, numero, status, sup_propostas(status)")
          .in("id", cotIds)
      : Promise.resolve({ data: [], error: null }),
    ocIds.length
      ? supabase
          .from("sup_ordens_compra")
          .select("id, numero, status, data_entrega_prevista")
          .in("id", ocIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  falhou(cots.error);
  falhou(ocs.error);
  const cotacao = new Map<string, CotacaoResumo>(
    (cots.data ?? []).map((c) => [
      c.id,
      {
        id: c.id,
        numero: c.numero,
        status: c.status,
        recebidas: ((c.sup_propostas as { status: string }[] | null) ?? []).filter(
          (p) => p.status === "recebida",
        ).length,
      },
    ]),
  );
  const pedido = new Map<string, PedidoResumo>((ocs.data ?? []).map((o) => [o.id, { ...o }]));
  const juntar = <T extends { id: string }>(lista: T[], x: T | undefined) => {
    if (x && !lista.some((y) => y.id === x.id)) lista.push(x);
  };
  for (const o of orig.data ?? []) {
    const req = reqDoItem.get(o.demanda_item_id);
    const cot = cotDoItem.get(o.item_id);
    if (req && cot) juntar(r.get(req)!.cotacoes, cotacao.get(cot));
  }
  const reqDoCotItem = new Map<string, string[]>();
  for (const o of orig.data ?? []) {
    const req = reqDoItem.get(o.demanda_item_id);
    if (req) reqDoCotItem.set(o.item_id, [...(reqDoCotItem.get(o.item_id) ?? []), req]);
  }
  for (const o of ocPorCot.data ?? [])
    for (const req of reqDoCotItem.get(o.cotacao_item_id!) ?? [])
      juntar(r.get(req)!.pedidos, pedido.get(o.oc_id));
  for (const o of ocAvulso.data ?? []) {
    const req = reqDoItem.get(o.demanda_item_id!);
    if (req) juntar(r.get(req)!.pedidos, pedido.get(o.oc_id));
  }
  return r;
}

// Tipos de item (material, mão de obra) de cada requisição, para o filtro do painel.
export async function tiposDasRequisicoes(ids: string[]): Promise<Map<string, Set<string>>> {
  const r = new Map<string, Set<string>>();
  for (let k = 0; k < ids.length; k += 200) {
    const { data, error } = await supabase
      .from("sup_demanda_itens")
      .select("demanda_id, tipo_linha")
      .in("demanda_id", ids.slice(k, k + 200));
    falhou(error);
    for (const x of data ?? []) {
      const s = r.get(x.demanda_id) ?? new Set<string>();
      s.add(x.tipo_linha);
      r.set(x.demanda_id, s);
    }
  }
  return r;
}
