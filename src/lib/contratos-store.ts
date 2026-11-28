// Acesso ao Supabase para contratos de empreiteiros e aditivos (só admin e engenheiro; o banco
// confere pelo RLS e pelas regras de status). Os valores são calculados em contratos.ts.
import { supabase } from "@/integrations/supabase/client";
import {
  valorDoContrato,
  type Aditivo,
  type Contrato,
  type ItemContrato,
  type LinhaAditivo,
  type StatusContrato,
} from "./contratos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const COLUNAS_CONTRATO =
  "id, empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto, retencao_percentual, inicio, termino, status, observacoes, ativado_em, created_at";
const COLUNAS_ITEM = "id, contrato_id, orcamento_item_id, quantidade, preco_unitario";
const COLUNAS_ADITIVO = "id, contrato_id, numero, data, motivo, novo_termino, status, aplicado_em";
const COLUNAS_LINHA =
  "id, aditivo_id, orcamento_item_id, quantidade_nova, preco_novo, quantidade_anterior, preco_anterior";

export interface ContratoResumo extends Contrato {
  empreiteiro: string;
  valor: bigint;
  itens: number;
}

export async function listarContratos(empreendimentoId: string): Promise<ContratoResumo[]> {
  const { data, error } = await supabase
    .from("contratos")
    .select(`${COLUNAS_CONTRATO}, empreiteiros(nome)`)
    .eq("empreendimento_id", empreendimentoId)
    .order("numero");
  falhou(error);
  const lista = data ?? [];
  if (!lista.length) return [];
  const { data: itens, error: e2 } = await supabase
    .from("contrato_itens")
    .select(COLUNAS_ITEM)
    .in(
      "contrato_id",
      lista.map((c) => c.id),
    );
  falhou(e2);
  return lista.map((c) => {
    const meus = (itens ?? []).filter((i) => i.contrato_id === c.id);
    const { empreiteiros, ...resto } = c as typeof c & { empreiteiros: { nome: string } | null };
    return {
      ...resto,
      empreiteiro: empreiteiros?.nome ?? "—",
      valor: valorDoContrato(meus),
      itens: meus.filter((i) => Number(i.quantidade) > 0).length,
    };
  });
}

export async function lerContrato(id: string): Promise<{
  contrato: Contrato;
  empreiteiro: string;
  itens: ItemContrato[];
  aditivos: Aditivo[];
  linhas: LinhaAditivo[];
} | null> {
  const { data: c, error } = await supabase
    .from("contratos")
    .select(`${COLUNAS_CONTRATO}, empreiteiros(nome)`)
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!c) return null;
  const [it, ad] = await Promise.all([
    supabase.from("contrato_itens").select(COLUNAS_ITEM).eq("contrato_id", id).order("created_at"),
    supabase
      .from("contrato_aditivos")
      .select(COLUNAS_ADITIVO)
      .eq("contrato_id", id)
      .order("numero"),
  ]);
  falhou(it.error);
  falhou(ad.error);
  const aditivos = ad.data ?? [];
  let linhas: LinhaAditivo[] = [];
  if (aditivos.length) {
    const r = await supabase
      .from("contrato_aditivo_itens")
      .select(COLUNAS_LINHA)
      .in(
        "aditivo_id",
        aditivos.map((a) => a.id),
      );
    falhou(r.error);
    linhas = r.data ?? [];
  }
  const { empreiteiros, ...contrato } = c as typeof c & { empreiteiros: { nome: string } | null };
  return {
    contrato,
    empreiteiro: empreiteiros?.nome ?? "—",
    itens: it.data ?? [],
    aditivos,
    linhas,
  };
}

// Itens contratados de um orçamento (todos os contratos), com o status do contrato: para o saldo.
export async function contratadosDoOrcamento(orcamentoId: string) {
  const { data, error } = await supabase
    .from("contrato_itens")
    .select(`${COLUNAS_ITEM}, contratos!inner(status, orcamento_id, numero)`)
    .eq("contratos.orcamento_id", orcamentoId);
  falhou(error);
  return (data ?? []).map((r) => {
    const { contratos, ...i } = r as typeof r & {
      contratos: { status: string; numero: string };
    };
    return { ...i, status: contratos.status, numero: contratos.numero };
  });
}

export async function criarContrato(p: {
  empreendimentoId: string;
  empreiteiroId: string;
  orcamentoId: string;
  numero: string;
  objeto: string;
  retencao: number;
  inicio: string | null;
  termino: string | null;
}): Promise<Contrato> {
  const { data, error } = await supabase
    .from("contratos")
    .insert({
      empreendimento_id: p.empreendimentoId,
      empreiteiro_id: p.empreiteiroId,
      orcamento_id: p.orcamentoId,
      numero: p.numero.trim(),
      objeto: p.objeto.trim(),
      retencao_percentual: p.retencao,
      inicio: p.inicio,
      termino: p.termino,
    })
    .select(COLUNAS_CONTRATO)
    .single();
  falhou(error);
  return data!;
}

export async function atualizarContrato(
  id: string,
  campos: Partial<
    Pick<
      Contrato,
      | "empreiteiro_id"
      | "numero"
      | "objeto"
      | "retencao_percentual"
      | "inicio"
      | "termino"
      | "observacoes"
    >
  >,
): Promise<Contrato> {
  const { data, error } = await supabase
    .from("contratos")
    .update(campos)
    .eq("id", id)
    .select(COLUNAS_CONTRATO)
    .single();
  falhou(error);
  return data!;
}

export async function mudarStatusContrato(id: string, status: StatusContrato): Promise<Contrato> {
  const { data, error } = await supabase
    .from("contratos")
    .update({ status })
    .eq("id", id)
    .select(COLUNAS_CONTRATO)
    .single();
  falhou(error);
  return data!;
}

export async function apagarContrato(id: string) {
  const { error } = await supabase.from("contratos").delete().eq("id", id);
  falhou(error);
}

// ───────────── itens (rascunho) ─────────────

export async function salvarItemContrato(
  contratoId: string,
  orcamentoItemId: string,
  quantidade: number,
  preco: number,
): Promise<ItemContrato> {
  const { data, error } = await supabase
    .from("contrato_itens")
    .upsert(
      {
        contrato_id: contratoId,
        orcamento_item_id: orcamentoItemId,
        quantidade,
        preco_unitario: preco,
      },
      { onConflict: "contrato_id,orcamento_item_id" },
    )
    .select(COLUNAS_ITEM)
    .single();
  falhou(error);
  return data!;
}

export async function removerItemContrato(id: string) {
  const { error } = await supabase.from("contrato_itens").delete().eq("id", id);
  falhou(error);
}

// ───────────── aditivos ─────────────

export async function criarAditivo(p: {
  contratoId: string;
  numero: number;
  data: string;
  motivo: string;
  novoTermino: string | null;
}): Promise<Aditivo> {
  const { data, error } = await supabase
    .from("contrato_aditivos")
    .insert({
      contrato_id: p.contratoId,
      numero: p.numero,
      data: p.data,
      motivo: p.motivo.trim(),
      novo_termino: p.novoTermino,
    })
    .select(COLUNAS_ADITIVO)
    .single();
  falhou(error);
  return data!;
}

export async function apagarAditivo(id: string) {
  const { error } = await supabase.from("contrato_aditivos").delete().eq("id", id);
  falhou(error);
}

export async function salvarLinhaAditivo(
  aditivoId: string,
  orcamentoItemId: string,
  quantidade: number,
  preco: number,
): Promise<LinhaAditivo> {
  const { data, error } = await supabase
    .from("contrato_aditivo_itens")
    .upsert(
      {
        aditivo_id: aditivoId,
        orcamento_item_id: orcamentoItemId,
        quantidade_nova: quantidade,
        preco_novo: preco,
      },
      { onConflict: "aditivo_id,orcamento_item_id" },
    )
    .select(COLUNAS_LINHA)
    .single();
  falhou(error);
  return data!;
}

export async function removerLinhaAditivo(id: string) {
  const { error } = await supabase.from("contrato_aditivo_itens").delete().eq("id", id);
  falhou(error);
}

export async function aplicarAditivo(id: string) {
  const { error } = await supabase.rpc("aplicar_aditivo", { p_aditivo: id });
  falhou(error);
}
