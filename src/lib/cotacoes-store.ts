// Cotação e Equalização no Supabase: fornecedores, requisições (sup_demandas) → pedido de cotação,
// propostas e preços, ajustes de escopo, links do fornecedor, equalização/aprovação/emissão (funções
// do banco) e a página pública do link (sup_link_ler/salvar). Anexos no bucket "suprimentos".
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ItemConsolidado, PropostaEq, TipoLinha } from "./equalizacao";

type Tabelas = Database["public"]["Tables"];
type Fn = Database["public"]["Functions"];
const BUCKET = "suprimentos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message.replace(/^.*?ERROR:\s*/i, ""));
};
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const nn = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export type Fornecedor = Tabelas["fornecedores"]["Row"];
export type PedidoRow = Tabelas["sup_pedidos"]["Row"];
export type ItemPedido = Omit<
  Tabelas["sup_pedido_itens"]["Row"],
  "quantidade" | "preco_referencia"
> & {
  quantidade: number;
  preco_referencia: number | null;
  tipo_linha: TipoLinha;
};
export type PropostaRow = Tabelas["sup_propostas"]["Row"];
export type PrecoRow = Tabelas["sup_proposta_precos"]["Row"];
export type AjusteRow = Tabelas["sup_proposta_ajustes"]["Row"];
export type EqualizacaoRow = Tabelas["sup_equalizacoes"]["Row"];
export type OrdemCompraRow = Tabelas["sup_ordens_compra"]["Row"];
export type LinkRow = Tabelas["sup_cotacao_links"]["Row"];
export type HistoricoRow = Tabelas["sup_pedido_historico"]["Row"];

export type StatusPedido =
  | "rascunho"
  | "em_cotacao"
  | "em_equalizacao"
  | "aguardando_aprovacao"
  | "aprovado"
  | "emitido"
  | "cancelado";
export const ROTULO_STATUS_PEDIDO: Record<StatusPedido, string> = {
  rascunho: "Rascunho",
  em_cotacao: "Convites enviados",
  em_equalizacao: "Em equalização",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado: "Aprovada",
  emitido: "Pedido gerado",
  cancelado: "Cancelada",
};
// Com propostas chegando, a cotação mostra "Propostas recebidas (x de 3)".
export const rotuloCotacao = (status: string, recebidas: number, minimo = 3) =>
  status === "em_cotacao" && recebidas > 0
    ? `Propostas recebidas (${Math.min(recebidas, minimo)} de ${minimo})`
    : (ROTULO_STATUS_PEDIDO[status as StatusPedido] ?? status);
export const TOM_STATUS_PEDIDO: Record<StatusPedido, "ok" | "nc" | "andamento" | "aberta"> = {
  rascunho: "aberta",
  em_cotacao: "andamento",
  em_equalizacao: "andamento",
  aguardando_aprovacao: "andamento",
  aprovado: "ok",
  emitido: "ok",
  cancelado: "nc",
};
export const numeroPedido = (n: number) => `PC-${String(n).padStart(4, "0")}`;
export const numeroOc = (n: number) => `OC-${String(n).padStart(4, "0")}`;
export const nomeFornecedor = (
  f: Pick<Fornecedor, "razao_social" | "nome_fantasia"> | undefined,
) => (f ? f.nome_fantasia || f.razao_social : "Fornecedor");

// ───────────── fornecedores ─────────────

export async function listarFornecedores(): Promise<Fornecedor[]> {
  const { data, error } = await supabase.from("fornecedores").select("*").order("razao_social");
  falhou(error);
  return data ?? [];
}

export type DadosFornecedor = Partial<
  Omit<Fornecedor, "id" | "empresa_id" | "created_at" | "updated_at">
>;
export async function salvarFornecedor(id: string | null, d: DadosFornecedor) {
  const q = id
    ? supabase.from("fornecedores").update(d).eq("id", id).select("*").single()
    : supabase
        .from("fornecedores")
        .insert({ razao_social: d.razao_social ?? "", ...d })
        .select("*")
        .single();
  const { data, error } = await q;
  if (error?.code === "23505") throw new Error("Já existe um fornecedor com esse CPF/CNPJ.");
  if (error?.code === "23514") throw new Error("CPF/CNPJ, e-mail ou UF inválido.");
  falhou(error);
  return data!;
}

// ───────────── requisições ─────────────

export interface Requisicao {
  id: string;
  numero: number;
  titulo: string;
  status: string;
  empreendimento_id: string;
  solicitante_id: string | null;
  data_necessaria: string | null;
  codigo_sequencia: string;
  categoria: string;
  itens: {
    id: string;
    descricao: string;
    unidade: string;
    quantidade: number;
    cotada: number; // em cotações não canceladas
    especificacao: string;
    insumo_codigo: string;
    tipo_linha: TipoLinha;
  }[];
  pedidos: { id: string; numero: number; status: string }[]; // cotações
}

// Caixa de entrada de suprimentos: requisições enviadas ou já recebidas que ainda têm item a
// cotar (ou estão em andamento), com a quantidade já cotada de cada item e as cotações em que
// entraram. Um item pode ir para cotações diferentes, em partes.
export async function listarRequisicoes(): Promise<Requisicao[]> {
  const { data, error } = await supabase
    .from("sup_demandas")
    .select(
      "id, numero, titulo, status, empreendimento_id, solicitante_id, data_necessaria, codigo_sequencia, categoria, sup_demanda_itens(id, descricao, unidade, quantidade, especificacao, insumo_codigo, tipo_linha, ordem)",
    )
    .eq("arquivado", false)
    .in("status", ["enviada", "recebida", "em_cotacao", "em_pedido", "entregue_parcial"])
    .order("numero", { ascending: false })
    .limit(300);
  falhou(error);
  const itemIds = (data ?? []).flatMap((d) => (d.sup_demanda_itens ?? []).map((i) => i.id));
  const cotada = new Map<string, number>();
  const cotacoesDoItem = new Map<string, Set<string>>();
  const cot = new Map<string, { id: string; numero: number; status: string }>();
  for (let k = 0; k < itemIds.length; k += 200) {
    const o = await supabase
      .from("sup_cotacao_item_origens")
      .select("demanda_item_id, quantidade, item_id")
      .in("demanda_item_id", itemIds.slice(k, k + 200));
    falhou(o.error);
    const cotItens = [...new Set((o.data ?? []).map((x) => x.item_id))];
    if (!cotItens.length) continue;
    const ci = await supabase
      .from("sup_pedido_itens")
      .select("id, sup_pedidos(id, numero, status)")
      .in("id", cotItens);
    falhou(ci.error);
    const pedidoDoItem = new Map(
      (ci.data ?? []).map((x) => [
        x.id,
        x.sup_pedidos as unknown as { id: string; numero: number; status: string },
      ]),
    );
    for (const x of o.data ?? []) {
      const p = pedidoDoItem.get(x.item_id);
      if (!p) continue;
      cot.set(p.id, p);
      if (p.status === "cancelado") continue;
      cotada.set(x.demanda_item_id, (cotada.get(x.demanda_item_id) ?? 0) + n(x.quantidade));
      const s = cotacoesDoItem.get(x.demanda_item_id) ?? new Set<string>();
      s.add(p.id);
      cotacoesDoItem.set(x.demanda_item_id, s);
    }
  }
  return (data ?? []).map((d) => {
    const itens = [...(d.sup_demanda_itens ?? [])].sort((a, b) => a.ordem - b.ordem);
    const ids = new Set(itens.flatMap((i) => [...(cotacoesDoItem.get(i.id) ?? [])]));
    return {
      id: d.id,
      numero: d.numero,
      titulo: d.titulo,
      status: d.status,
      empreendimento_id: d.empreendimento_id,
      solicitante_id: d.solicitante_id,
      data_necessaria: d.data_necessaria,
      codigo_sequencia: d.codigo_sequencia,
      categoria: d.categoria,
      itens: itens.map((i) => ({
        id: i.id,
        descricao: i.descricao,
        unidade: i.unidade,
        quantidade: n(i.quantidade),
        cotada: Math.round((cotada.get(i.id) ?? 0) * 1e4) / 1e4,
        especificacao: i.especificacao,
        insumo_codigo: i.insumo_codigo,
        tipo_linha: (i.tipo_linha === "mao_de_obra" ? "mao_de_obra" : "material") as TipoLinha,
      })),
      pedidos: [...ids].map((id) => cot.get(id)!).sort((a, b) => a.numero - b.numero),
    };
  });
}

// ───────────── pedidos ─────────────

export interface ResumoPedido extends PedidoRow {
  itens: number;
  propostas: number;
  recebidas: number;
}

export async function listarPedidos(): Promise<ResumoPedido[]> {
  const { data, error } = await supabase
    .from("sup_pedidos")
    .select("*, sup_pedido_itens(count), sup_propostas(status)")
    .order("numero", { ascending: false })
    .limit(200);
  falhou(error);
  return (data ?? []).map(({ sup_pedido_itens, sup_propostas, ...p }) => ({
    ...p,
    itens: (sup_pedido_itens as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
    propostas: (sup_propostas ?? []).length,
    recebidas: (sup_propostas ?? []).filter((x) => x.status === "recebida").length,
  }));
}

// Pedido a partir das requisições escolhidas: itens consolidados e preço de referência (orçamento
// vigente da obra, pelo código do insumo ou pela descrição).
export async function criarPedido(p: {
  titulo: string;
  tipo: "material" | "mao_de_obra" | "material_e_mao_de_obra";
  compradorId: string;
  prazoPropostas: string | null;
  requisicoes: string[];
  itens: (ItemConsolidado & {
    preco_referencia: number | null;
    referencia_fonte: string;
    orcamento_item_id: string | null;
    // quanto de cada item de requisição entra nesta linha (o resto pode ir para outra cotação)
    partes: { demanda_item_id: string; quantidade: number }[];
  })[];
}): Promise<string> {
  const { data, error } = await supabase
    .from("sup_pedidos")
    .insert({
      titulo: p.titulo,
      tipo: p.tipo,
      comprador_id: p.compradorId,
      prazo_propostas: p.prazoPropostas,
    })
    .select("id")
    .single();
  falhou(error);
  const id = data!.id;
  if (p.requisicoes.length) {
    const { error: e1 } = await supabase
      .from("sup_pedido_requisicoes")
      .insert(p.requisicoes.map((demanda_id) => ({ pedido_id: id, demanda_id })));
    falhou(e1);
  }
  if (p.itens.length) {
    const { data: criados, error: e2 } = await supabase
      .from("sup_pedido_itens")
      .insert(
        p.itens.map((i, k) => ({
          pedido_id: id,
          ordem: k + 1,
          empreendimento_id: i.empreendimento_id,
          tipo_linha: i.tipo_linha,
          descricao: i.descricao,
          unidade: i.unidade,
          quantidade: i.quantidade,
          especificacao: i.especificacao,
          codigo_sequencia: i.codigo_sequencia,
          insumo_codigo: i.insumo_codigo,
          preco_referencia: i.preco_referencia,
          referencia_fonte: i.referencia_fonte,
          orcamento_item_id: i.orcamento_item_id,
          origens: i.origens,
          data_necessaria: i.data_necessaria,
        })),
      )
      .select("id, ordem");
    falhou(e2);
    const idDaOrdem = new Map((criados ?? []).map((c) => [c.ordem, c.id]));
    const partes = p.itens.flatMap((i, k) =>
      i.partes
        .filter((x) => x.quantidade > 0)
        .map((x) => ({
          item_id: idDaOrdem.get(k + 1)!,
          demanda_item_id: x.demanda_item_id,
          quantidade: x.quantidade,
        })),
    );
    if (partes.length) {
      const { error: e3 } = await supabase.from("sup_cotacao_item_origens").insert(partes);
      if (e3) {
        // não deixa a cotação pela metade
        await supabase.from("sup_pedidos").delete().eq("id", id);
        throw new Error(
          /passa do que a requisição pediu/.test(e3.message)
            ? "Alguma quantidade passa do que falta cotar na requisição (outra cotação pegou parte dela). Recarregue e confira."
            : e3.message,
        );
      }
    }
  }
  return id;
}

// Itens do orçamento vigente de cada obra (para referência e para ligar a mão de obra ao contrato).
export interface ItemOrcamentoRef {
  id: string;
  empreendimento_id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  custo_unitario: number;
  codigo_sequencia: string;
}
export async function itensDoOrcamentoVigente(
  empreendimentos: string[],
): Promise<ItemOrcamentoRef[]> {
  if (!empreendimentos.length) return [];
  const { data: orcs, error } = await supabase
    .from("orcamentos")
    .select("id, empreendimento_id, aprovado_em")
    .in("empreendimento_id", empreendimentos)
    .eq("status", "aprovado")
    .eq("substituido", false);
  if (error) return []; // sem acesso ao orçamento (papel): segue sem referência
  const vig = new Map<string, string>();
  for (const o of [...(orcs ?? [])].sort((a, b) =>
    (b.aprovado_em ?? "").localeCompare(a.aprovado_em ?? ""),
  ))
    if (!vig.has(o.empreendimento_id)) vig.set(o.empreendimento_id, o.id);
  const ids = [...vig.values()];
  if (!ids.length) return [];
  const { data: itens, error: e2 } = await supabase
    .from("orcamento_itens")
    .select("id, orcamento_id, codigo, descricao, unidade, custo_unitario, codigo_sequencia, tipo")
    .in("orcamento_id", ids)
    .eq("tipo", "item");
  if (e2) return [];
  const empDe = new Map([...vig.entries()].map(([e, o]) => [o, e]));
  return (itens ?? []).map((i) => ({
    id: i.id,
    empreendimento_id: empDe.get(i.orcamento_id)!,
    codigo: i.codigo,
    descricao: i.descricao,
    unidade: i.unidade,
    custo_unitario: n(i.custo_unitario),
    codigo_sequencia: i.codigo_sequencia,
  }));
}

export interface DetalhePedido {
  pedido: PedidoRow;
  itens: ItemPedido[];
  propostas: (PropostaRow & { precos: PrecoRow[]; ajustes: AjusteRow[] })[];
  fornecedores: Map<string, Fornecedor>;
  equalizacao: EqualizacaoRow | null;
  ordens: OrdemCompraRow[];
  links: LinkRow[];
  historico: HistoricoRow[];
  requisicoes: string[]; // ids das demandas
  contratos: { id: string; numero: string; empreendimento_id: string; status: string }[];
}

export async function carregarPedido(id: string): Promise<DetalhePedido | null> {
  const { data: pedido, error } = await supabase
    .from("sup_pedidos")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!pedido) return null;
  const [it, pr, eq, oc, li, hi, rq, ct, fo] = await Promise.all([
    supabase.from("sup_pedido_itens").select("*").eq("pedido_id", id).order("ordem"),
    supabase
      .from("sup_propostas")
      .select("*, sup_proposta_precos(*), sup_proposta_ajustes(*)")
      .eq("pedido_id", id)
      .order("created_at"),
    supabase.from("sup_equalizacoes").select("*").eq("pedido_id", id).maybeSingle(),
    supabase.from("sup_ordens_compra").select("*").eq("pedido_id", id).order("numero"),
    supabase.from("sup_cotacao_links").select("*").order("created_at", { ascending: false }),
    supabase.from("sup_pedido_historico").select("*").eq("pedido_id", id).order("em"),
    supabase.from("sup_pedido_requisicoes").select("demanda_id").eq("pedido_id", id),
    supabase
      .from("contratos")
      .select("id, numero, empreendimento_id, status")
      .eq("sup_pedido_id", id),
    supabase.from("fornecedores").select("*"),
  ]);
  for (const r of [it, pr, eq, oc, hi, rq, fo]) falhou(r.error);
  const propostas = (pr.data ?? []).map(({ sup_proposta_precos, sup_proposta_ajustes, ...p }) => ({
    ...p,
    precos: sup_proposta_precos ?? [],
    ajustes: sup_proposta_ajustes ?? [],
  }));
  const ids = new Set(propostas.map((p) => p.id));
  return {
    pedido,
    itens: (it.data ?? []).map((i) => ({
      ...i,
      quantidade: n(i.quantidade),
      preco_referencia: nn(i.preco_referencia),
      tipo_linha: i.tipo_linha as TipoLinha,
    })),
    propostas,
    fornecedores: new Map((fo.data ?? []).map((f) => [f.id, f])),
    equalizacao: eq.data ?? null,
    ordens: oc.data ?? [],
    links: (li.data ?? []).filter((l) => ids.has(l.proposta_id)),
    historico: hi.data ?? [],
    requisicoes: (rq.data ?? []).map((r) => r.demanda_id),
    contratos: ct.error ? [] : (ct.data ?? []),
  };
}

// Proposta no formato das regras de equalização.
export const propostaEq = (
  p: DetalhePedido["propostas"][number],
  fornecedores: Map<string, Fornecedor>,
): PropostaEq => ({
  id: p.id,
  fornecedor: nomeFornecedor(fornecedores.get(p.fornecedor_id)),
  status: p.status,
  frete_tipo: p.frete_tipo,
  frete_valor: n(p.frete_valor),
  impostos_inclusos: p.impostos_inclusos,
  iss_pct: n(p.iss_pct),
  icms_pct: n(p.icms_pct),
  ipi_pct: n(p.ipi_pct),
  desconto: n(p.desconto),
  prazo_dias: p.prazo_dias,
  condicao_pagamento: p.condicao_pagamento,
  precos: p.precos.map((x) => ({
    item_id: x.item_id,
    valor_unitario: nn(x.valor_unitario),
    quantidade: nn(x.quantidade),
    nao_cotou: x.nao_cotou,
  })),
  ajustes: p.ajustes.map((a) => ({ valor: n(a.valor), justificativa: a.justificativa })),
});

export async function atualizarPedido(
  id: string,
  d: Partial<
    Pick<
      PedidoRow,
      | "titulo"
      | "tipo"
      | "comprador_id"
      | "prazo_propostas"
      | "observacoes"
      | "status"
      | "motivo_cancelamento"
    >
  >,
) {
  const { error } = await supabase.from("sup_pedidos").update(d).eq("id", id);
  falhou(error);
}

export async function salvarItemPedido(
  id: string | null,
  pedidoId: string,
  d: Partial<Omit<ItemPedido, "id" | "empresa_id" | "pedido_id" | "created_at">>,
) {
  const q = id
    ? supabase.from("sup_pedido_itens").update(d).eq("id", id)
    : supabase.from("sup_pedido_itens").insert({
        pedido_id: pedidoId,
        descricao: d.descricao ?? "",
        quantidade: d.quantidade ?? 1,
        empreendimento_id: d.empreendimento_id!,
        ...d,
      });
  const { error } = await q;
  falhou(error);
}

export async function apagarItemPedido(id: string) {
  const { error } = await supabase.from("sup_pedido_itens").delete().eq("id", id);
  falhou(error);
}

// ───────────── propostas ─────────────

export async function convidar(pedidoId: string, fornecedorIds: string[]) {
  if (!fornecedorIds.length) return;
  const { error } = await supabase
    .from("sup_propostas")
    .insert(fornecedorIds.map((fornecedor_id) => ({ pedido_id: pedidoId, fornecedor_id })));
  if (error?.code === "23505") throw new Error("Esse fornecedor já foi convidado.");
  falhou(error);
}

export async function apagarProposta(id: string) {
  const { error } = await supabase.from("sup_propostas").delete().eq("id", id);
  falhou(error);
}

export type DadosProposta = Partial<
  Pick<
    PropostaRow,
    | "data_proposta"
    | "validade"
    | "prazo_dias"
    | "condicao_pagamento"
    | "frete_tipo"
    | "frete_valor"
    | "impostos_inclusos"
    | "iss_pct"
    | "icms_pct"
    | "ipi_pct"
    | "desconto"
    | "observacoes"
    | "anexo_path"
    | "anexo_nome"
    | "status"
    | "motivo_desclassificacao"
  >
>;
export type DadosPreco = Pick<PrecoRow, "item_id" | "nao_cotou"> &
  Partial<
    Pick<
      PrecoRow,
      | "valor_unitario"
      | "quantidade"
      | "marca"
      | "observacao"
      | "unidade_servico"
      | "escopo_incluso"
      | "escopo_excluso"
      | "encargos_inclusos"
      | "equipamentos_inclusos"
      | "material_incluso"
    >
  >;

// O comprador lança (ou corrige) a proposta: condições + preços; fica "recebida".
export async function salvarProposta(id: string, d: DadosProposta, precos: DadosPreco[]) {
  const { error } = await supabase
    .from("sup_propostas")
    .update({
      ...d,
      status: d.status ?? "recebida",
      lancado_por: "comprador",
      recebida_em: new Date().toISOString(),
    })
    .eq("id", id);
  falhou(error);
  if (precos.length) {
    const { error: e2 } = await supabase.from("sup_proposta_precos").upsert(
      precos.map((p) => ({
        ...p,
        proposta_id: id,
        valor_unitario: p.nao_cotou ? null : (p.valor_unitario ?? null),
      })),
      { onConflict: "proposta_id,item_id" },
    );
    falhou(e2);
  }
}

export async function desclassificar(id: string, motivo: string) {
  const { error } = await supabase
    .from("sup_propostas")
    .update({ status: "desclassificada", motivo_desclassificacao: motivo })
    .eq("id", id);
  falhou(error);
}
export async function reclassificar(id: string) {
  const { error } = await supabase
    .from("sup_propostas")
    .update({ status: "recebida", motivo_desclassificacao: "" })
    .eq("id", id);
  falhou(error);
}

export async function incluirAjuste(
  propostaId: string,
  valor: number,
  justificativa: string,
  usuario: string,
) {
  const { error } = await supabase
    .from("sup_proposta_ajustes")
    .insert({ proposta_id: propostaId, valor, justificativa, criado_por: usuario });
  falhou(error);
}
export async function apagarAjuste(id: string) {
  const { error } = await supabase.from("sup_proposta_ajustes").delete().eq("id", id);
  falhou(error);
}

// anexo da proposta lançada pelo comprador: <empresa>/<obra>/pedidos/<pedido>/<arquivo>
export async function anexarProposta(
  empresaId: string,
  empreendimentoId: string,
  pedidoId: string,
  arquivo: File,
) {
  const ext = (arquivo.name.split(".").pop() ?? "bin").toLowerCase().slice(0, 5);
  const caminho = `${empresaId}/${empreendimentoId}/pedidos/${pedidoId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, arquivo, { contentType: arquivo.type || "application/octet-stream" });
  falhou(error);
  return caminho;
}
export async function urlAnexo(caminho: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 3600);
  falhou(error);
  return data?.signedUrl ?? "";
}

// ───────────── links e convite por e-mail ─────────────

export const urlDaProposta = (token: string) =>
  `${typeof window !== "undefined" ? window.location.origin : "https://checkobra-cyan.vercel.app"}/proposta/${token}`;

export async function criarLink(propostaId: string): Promise<string> {
  const { data, error } = await supabase.rpc("sup_criar_link", { p_proposta: propostaId });
  falhou(error);
  return data as string;
}
export async function revogarLink(propostaId: string) {
  const { error } = await supabase.rpc("sup_revogar_link", { p_proposta: propostaId });
  falhou(error);
}

// E-mail ao fornecedor com o link (Edge Function de e-mail de suprimentos, tipo "convite").
export async function enviarConvite(propostaId: string, url: string, mensagem = "") {
  const { error } = await supabase.functions.invoke("enviar-email-suprimentos", {
    body: { tipo: "convite", proposta_id: propostaId, url, mensagem },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let msg = error.message;
    try {
      const j = ctx ? await ctx.json() : null;
      if (j?.erro) msg = j.erro;
    } catch {
      /* sem corpo */
    }
    if (/Failed to send a request|FunctionsFetchError|404/i.test(msg))
      msg =
        "A função de e-mail ainda não foi publicada com o convite de cotação. Copie o link e envie por WhatsApp.";
    throw new Error(msg);
  }
}

// ───────────── equalização, aprovação, emissão ─────────────

export async function enviarEqualizacao(p: {
  pedidoId: string;
  criterio: "global" | "por_item";
  vencedores: Record<string, string>;
  valorTotal: number;
  valorReferencia: number | null;
  justificativa: string;
  excecaoMotivo: string | null;
  excecaoJustificativa: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc("sup_enviar_equalizacao", {
    p_pedido: p.pedidoId,
    p_criterio: p.criterio,
    p_vencedores: p.vencedores as unknown as Fn["sup_enviar_equalizacao"]["Args"]["p_vencedores"],
    p_valor_total: p.valorTotal,
    ...(p.valorReferencia !== null ? { p_valor_referencia: p.valorReferencia } : {}),
    p_justificativa: p.justificativa,
    ...(p.excecaoMotivo ? { p_excecao_motivo: p.excecaoMotivo } : {}),
    p_excecao_justificativa: p.excecaoJustificativa,
  } as Fn["sup_enviar_equalizacao"]["Args"]);
  falhou(error);
  return data as string;
}

export async function decidirEqualizacao(pedidoId: string, aprovar: boolean, comentario: string) {
  const { error } = await supabase.rpc("sup_decidir_equalizacao", {
    p_pedido: pedidoId,
    p_aprovar: aprovar,
    p_comentario: comentario,
  });
  falhou(error);
}

export async function emitir(
  pedidoId: string,
  unitarios: Record<string, number>,
): Promise<{
  ordens: { id: string; numero: number }[];
  contratos: { id: string; numero: string }[];
}> {
  const { data, error } = await supabase.rpc("sup_gerar_pedidos", {
    p_cotacao: pedidoId,
    p_unitarios: unitarios as unknown as NonNullable<
      Fn["sup_gerar_pedidos"]["Args"]["p_unitarios"]
    >,
  });
  falhou(error);
  return data as unknown as {
    ordens: { id: string; numero: number }[];
    contratos: { id: string; numero: string }[];
  };
}

// ───────────── alçadas ─────────────

export async function salvarAlcadas(d: {
  alcada_comprador: number;
  alcada_engenheiro: number;
  validade_link_dias: number;
}) {
  const { data: cfg, error: e1 } = await supabase
    .from("sup_config")
    .select("empresa_id")
    .maybeSingle();
  falhou(e1);
  if (!cfg) throw new Error("Abra a Gestão de Suprimentos uma vez antes de configurar.");
  const { error } = await supabase.from("sup_config").update(d).eq("empresa_id", cfg.empresa_id);
  falhou(error);
}

// ───────────── página pública do link ─────────────

export interface DadosLink {
  erro?: string;
  empresa: string;
  fornecedor: string;
  expira_em: string;
  pedido: {
    numero: number;
    titulo: string;
    prazo_propostas: string | null;
    observacoes: string;
    tipo: string;
  };
  obras: { nome: string; cidade: string }[];
  proposta: Record<string, unknown> & { status: string };
  itens: {
    id: string;
    descricao: string;
    unidade: string;
    quantidade: number;
    especificacao: string;
    tipo_linha: TipoLinha;
    data_necessaria: string | null;
    preco: (Record<string, unknown> & { valor_unitario: number | null; nao_cotou: boolean }) | null;
  }[];
}

export async function lerLink(token: string): Promise<DadosLink> {
  const { data, error } = await supabase.rpc("sup_link_ler", { p_token: token });
  falhou(error);
  return data as unknown as DadosLink;
}

export async function salvarLink(token: string, p: Record<string, unknown>) {
  const { error } = await supabase.rpc("sup_link_salvar", {
    p_token: token,
    p: p as unknown as Fn["sup_link_salvar"]["Args"]["p"],
  });
  falhou(error);
}

export async function enviarAnexoLink(token: string, arquivo: File): Promise<string> {
  const ext = (arquivo.name.split(".").pop() ?? "bin").toLowerCase().slice(0, 5);
  const caminho = `propostas/${token}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, arquivo, { contentType: arquivo.type || "application/octet-stream" });
  falhou(error);
  return caminho;
}
