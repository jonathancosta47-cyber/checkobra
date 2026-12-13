// Pedidos de compra (sup_ordens_compra + sup_oc_itens): lista com quantidades pedida/recebida,
// detalhe com fornecedor, requisições atendidas, recebimentos e divergências; situação e ajustes
// pelo comprador; pedido avulso de emergência; recebimento no estoque da obra.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { enviarArquivoEstoque } from "./estoque-store";

type Tabelas = Database["public"]["Tables"];
export type OcRow = Tabelas["sup_ordens_compra"]["Row"];
export type OcItemRow = Tabelas["sup_oc_itens"]["Row"];
export type RecebimentoRow = Tabelas["sup_recebimentos"]["Row"];
export type DivergenciaRow = Tabelas["sup_divergencias"]["Row"];

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export interface OcItem extends Omit<
  OcItemRow,
  "quantidade" | "quantidade_recebida" | "valor_unitario"
> {
  quantidade: number;
  quantidade_recebida: number;
  valor_unitario: number;
}
export interface PedidoCompra extends Omit<
  OcRow,
  "valor_total" | "frete_valor" | "impostos" | "desconto" | "itens"
> {
  valor_total: number;
  frete_valor: number;
  impostos: number;
  desconto: number;
  fornecedor: string;
  itens: OcItem[];
  divergencias_abertas: number;
}

const normalizarItem = (i: OcItemRow): OcItem => ({
  ...i,
  quantidade: n(i.quantidade),
  quantidade_recebida: n(i.quantidade_recebida),
  valor_unitario: n(i.valor_unitario),
});

export async function listarPedidosCompra(): Promise<PedidoCompra[]> {
  const { data, error } = await supabase
    .from("sup_ordens_compra")
    .select("*, fornecedores(razao_social, nome_fantasia), sup_oc_itens(*)")
    .order("numero", { ascending: false })
    .limit(500);
  falhou(error);
  const ids = (data ?? []).map((o) => o.id);
  const div = ids.length
    ? await supabase
        .from("sup_divergencias")
        .select("oc_id")
        .eq("resolvida", false)
        .in("oc_id", ids)
    : { data: [], error: null };
  falhou(div.error);
  const abertas = new Map<string, number>();
  for (const x of div.data ?? []) abertas.set(x.oc_id, (abertas.get(x.oc_id) ?? 0) + 1);
  return (data ?? []).map((o) => {
    const { fornecedores, sup_oc_itens, ...oc } = o as typeof o & {
      fornecedores: { razao_social: string; nome_fantasia: string } | null;
      sup_oc_itens: OcItemRow[] | null;
    };
    return {
      ...oc,
      valor_total: n(oc.valor_total),
      frete_valor: n(oc.frete_valor),
      impostos: n(oc.impostos),
      desconto: n(oc.desconto),
      fornecedor: fornecedores?.nome_fantasia || fornecedores?.razao_social || "—",
      itens: [...(sup_oc_itens ?? [])].sort((a, b) => a.ordem - b.ordem).map(normalizarItem),
      divergencias_abertas: abertas.get(oc.id) ?? 0,
    };
  });
}

export interface DetalhePedidoCompra {
  fornecedor: Tabelas["fornecedores"]["Row"] | null;
  requisicoes: { id: string; numero: number; titulo: string; solicitante_id: string | null }[];
  cotacao: { id: string; numero: number } | null;
  recebimentos: RecebimentoRow[];
  divergencias: DivergenciaRow[];
}

export async function detalheDoPedido(oc: PedidoCompra): Promise<DetalhePedidoCompra> {
  const [f, reqIds, rec, div, cot] = await Promise.all([
    supabase.from("fornecedores").select("*").eq("id", oc.fornecedor_id).maybeSingle(),
    supabase.rpc("sup_oc_requisicoes", { p_oc: oc.id }),
    supabase.from("sup_recebimentos").select("*").eq("oc_id", oc.id).order("created_at"),
    supabase.from("sup_divergencias").select("*").eq("oc_id", oc.id).order("created_at"),
    oc.pedido_id
      ? supabase.from("sup_pedidos").select("id, numero").eq("id", oc.pedido_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  falhou(f.error ?? reqIds.error ?? rec.error ?? div.error ?? cot.error);
  const ids = ((reqIds.data ?? []) as unknown as string[]).filter(Boolean);
  const reqs = ids.length
    ? await supabase
        .from("sup_demandas")
        .select("id, numero, titulo, solicitante_id")
        .in("id", ids)
        .order("numero")
    : { data: [], error: null };
  falhou(reqs.error);
  return {
    fornecedor: f.data ?? null,
    requisicoes: reqs.data ?? [],
    cotacao: cot.data ?? null,
    recebimentos: rec.data ?? [],
    divergencias: (div.data ?? []).map((x) => ({ ...x, quantidade: n(x.quantidade) })),
  };
}

export async function mudarStatusPedido(
  id: string,
  status: "enviado" | "confirmado" | "em_transito" | "cancelado",
  motivo = "",
) {
  const { error } = await supabase.rpc("sup_pedido_status", {
    p_oc: id,
    p_status: status,
    p_motivo: motivo,
  });
  falhou(error);
}

// (função nova: os tipos gerados ainda não a conhecem)
type RpcSolto = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = (fn: string, args: Record<string, unknown>) =>
  (supabase.rpc as unknown as RpcSolto).call(supabase, fn, args);

export async function editarPedido(
  id: string,
  campos: Partial<
    Pick<OcRow, "data_entrega_prevista" | "local_entrega" | "condicao_pagamento" | "observacoes">
  >,
) {
  const { error } = await rpc("sup_pedido_editar", { p_oc: id, p: campos });
  falhou(error);
}

export interface NovoPedidoAvulso {
  empreendimento_id: string;
  fornecedor_id: string;
  justificativa: string;
  data_entrega_prevista: string | null;
  local_entrega: string;
  condicao_pagamento: string;
  frete_tipo: "CIF" | "FOB";
  frete_valor: number;
  observacoes: string;
  itens: {
    descricao: string;
    unidade: string;
    quantidade: number;
    valor_unitario: number;
    demanda_item_id: string | null;
  }[];
}
export async function criarPedidoAvulso(
  p: NovoPedidoAvulso,
): Promise<{ id: string; numero: number }> {
  const { data, error } = await supabase.rpc("sup_pedido_avulso", {
    p: p as unknown as NonNullable<
      Database["public"]["Functions"]["sup_pedido_avulso"]["Args"]["p"]
    >,
  });
  falhou(error);
  return data as unknown as { id: string; numero: number };
}

export interface ItemRecebido {
  oc_item_id: string;
  quantidade: number;
  item_id: string | null; // item do estoque
  lote?: string;
  validade?: string;
  divergencia?: "falta" | "avaria" | "item_errado";
  quantidade_divergencia?: number;
  observacao?: string;
}
export async function receberPedido(p: {
  oc: Pick<OcRow, "id" | "empresa_id" | "empreendimento_id">;
  almoxarifadoId: string;
  itens: ItemRecebido[];
  notaFiscal: string;
  fotoNf: File | null;
  data: string;
  observacao: string;
}): Promise<{
  recebimento: string;
  divergencias: number;
  status: string;
  requisicoes: string[];
}> {
  const foto = p.fotoNf
    ? await enviarArquivoEstoque(p.oc.empresa_id, p.oc.empreendimento_id, p.fotoNf, "nf")
    : null;
  const { data, error } = await supabase.rpc("est_receber_pedido", {
    p_oc: p.oc.id,
    p_almox: p.almoxarifadoId,
    p_itens: p.itens as unknown as NonNullable<
      Database["public"]["Functions"]["est_receber_pedido"]["Args"]["p_itens"]
    >,
    p_nota_fiscal: p.notaFiscal,
    ...(foto ? { p_foto_nf_path: foto } : {}),
    p_data: p.data,
    p_observacao: p.observacao,
  });
  falhou(error);
  return data as unknown as {
    recebimento: string;
    divergencias: number;
    status: string;
    requisicoes: string[];
  };
}

export async function resolverDivergencia(id: string) {
  const { error } = await supabase
    .from("sup_divergencias")
    .update({ resolvida: true })
    .eq("id", id);
  falhou(error);
}
