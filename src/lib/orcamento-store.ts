// Acesso ao Supabase para o orçamento (só admin e engenheiro; o banco confere pelo RLS).
// Os totais não vêm do banco: são calculados em orcamento.ts.
import { supabase } from "@/integrations/supabase/client";
import { calcularOrcamento, type ItemOrcamento, type Orcamento } from "./orcamento";
import type { InfoInsumo, ItemAnaliticoAbc } from "./orcamento";
import type { Referencia } from "./sinapi-store";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const COLUNAS_ORC =
  "id, empreendimento_id, nome, versao, origem_id, status, referencia_sinapi_id, bdi_percentual, encargos, observacoes, created_at, aprovado_em, substituido";
const COLUNAS_ITEM =
  "id, pai_id, ordem, numero, nivel, tipo, fonte, codigo, descricao, unidade, quantidade, custo_unitario, bdi_percentual, observacao, codigo_sequencia, agrupador";

export interface OrcamentoResumo extends Orcamento {
  custo: bigint;
  preco: bigint;
  itens: number;
}

export async function listarOrcamentos(empreendimentoId: string): Promise<OrcamentoResumo[]> {
  const { data, error } = await supabase
    .from("orcamentos")
    .select(COLUNAS_ORC)
    .eq("empreendimento_id", empreendimentoId)
    .order("nome")
    .order("versao", { ascending: false });
  falhou(error);
  const lista = data ?? [];
  if (!lista.length) return [];
  const { data: itens, error: e2 } = await supabase
    .from("orcamento_itens")
    .select(`orcamento_id, ${COLUNAS_ITEM}`)
    .in(
      "orcamento_id",
      lista.map((o) => o.id),
    );
  falhou(e2);
  return lista.map((o) => {
    const meus = (itens ?? []).filter((i) => i.orcamento_id === o.id);
    const { totais } = calcularOrcamento(meus, Number(o.bdi_percentual));
    return {
      ...o,
      custo: totais.custo,
      preco: totais.preco,
      itens: meus.filter((i) => i.tipo === "item").length,
    };
  });
}

export async function lerOrcamento(id: string): Promise<{
  orcamento: Orcamento;
  itens: ItemOrcamento[];
  referencia: Referencia | null;
} | null> {
  const { data: orc, error } = await supabase
    .from("orcamentos")
    .select(COLUNAS_ORC)
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!orc) return null;
  const [it, ref] = await Promise.all([
    supabase.from("orcamento_itens").select(COLUNAS_ITEM).eq("orcamento_id", id).order("ordem"),
    orc.referencia_sinapi_id
      ? supabase
          .from("sinapi_referencias")
          .select(
            "id, mes_referencia, uf, desonerado, arquivo, importado_em, total_insumos, total_composicoes, total_itens",
          )
          .eq("id", orc.referencia_sinapi_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  falhou(it.error);
  falhou(ref.error);
  return {
    orcamento: orc,
    itens: it.data ?? [],
    referencia: (ref.data as Referencia | null) ?? null,
  };
}

export async function criarOrcamento(p: {
  empreendimentoId: string;
  nome: string;
  referenciaId: string | null;
  bdi: number;
}): Promise<Orcamento> {
  const { data, error } = await supabase
    .from("orcamentos")
    .insert({
      empreendimento_id: p.empreendimentoId,
      nome: p.nome.trim(),
      referencia_sinapi_id: p.referenciaId,
      bdi_percentual: p.bdi,
    })
    .select(COLUNAS_ORC)
    .single();
  falhou(error);
  return data!;
}

export async function atualizarOrcamento(
  id: string,
  campos: Partial<
    Pick<Orcamento, "nome" | "bdi_percentual" | "encargos" | "observacoes" | "referencia_sinapi_id">
  >,
) {
  const { data, error } = await supabase
    .from("orcamentos")
    .update(campos)
    .eq("id", id)
    .select(COLUNAS_ORC)
    .single();
  falhou(error);
  return data!;
}

export async function aprovarOrcamento(id: string) {
  const { data, error } = await supabase
    .from("orcamentos")
    .update({ status: "aprovado" })
    .eq("id", id)
    .select(COLUNAS_ORC)
    .single();
  falhou(error);
  return data!;
}

export async function novaVersao(id: string): Promise<string> {
  const { data, error } = await supabase.rpc("nova_versao_orcamento", { p_orcamento: id });
  falhou(error);
  return data as string;
}

export interface BloqueioOrcamento {
  contrato_id: string;
  numero: string;
  status: string;
  empreiteiro: string;
  medicoes: number;
  pagamentos: number;
}
// Contratos (com medições e pagamentos) ligados ao orçamento ou aos itens dele.
export async function bloqueiosExclusaoOrcamento(id: string): Promise<BloqueioOrcamento[]> {
  const { data, error } = await supabase.rpc("bloqueios_exclusao_orcamento", { p_id: id });
  falhou(error);
  return (data as unknown as BloqueioOrcamento[]) ?? [];
}
// Exclui pelo banco (valida contratos, nome do vigente, versões e pesos do Last Planner).
export async function excluirOrcamento(
  id: string,
  confirmacao: string | null,
): Promise<{ era_vigente: boolean; pesos_restaurados: number }> {
  const { data, error } = await supabase.rpc("excluir_orcamento", {
    p_id: id,
    ...(confirmacao !== null ? { p_confirmacao: confirmacao } : {}),
  });
  falhou(error);
  return data as unknown as { era_vigente: boolean; pesos_restaurados: number };
}

// ───────────── itens ─────────────

export type DadosItem = Omit<ItemOrcamento, "id">;

export async function salvarItem(
  id: string | null,
  orcamentoId: string,
  d: Partial<DadosItem>,
): Promise<ItemOrcamento> {
  const q = id
    ? supabase.from("orcamento_itens").update(d).eq("id", id).select(COLUNAS_ITEM).single()
    : supabase
        .from("orcamento_itens")
        .insert({ descricao: "", ...d, orcamento_id: orcamentoId })
        .select(COLUNAS_ITEM)
        .single();
  const { data, error } = await q;
  falhou(error);
  return data!;
}

// Grava as alterações feitas direto na planilha (várias linhas de uma vez, 20 por rodada).
export async function salvarAlteracoes(
  lista: { id: string; d: Partial<DadosItem> }[],
): Promise<ItemOrcamento[]> {
  const salvos: ItemOrcamento[] = [];
  for (let i = 0; i < lista.length; i += 20) {
    const rodada = await Promise.all(
      lista.slice(i, i + 20).map(async ({ id, d }) => {
        const { data, error } = await supabase
          .from("orcamento_itens")
          .update(d)
          .eq("id", id)
          .select(COLUNAS_ITEM)
          .single();
        falhou(error);
        return data!;
      }),
    );
    salvos.push(...rodada);
  }
  return salvos;
}

export async function criarItens(
  orcamentoId: string,
  itens: (Partial<DadosItem> & { id?: string })[],
) {
  for (let i = 0; i < itens.length; i += 500) {
    const { error } = await supabase
      .from("orcamento_itens")
      .insert(
        itens.slice(i, i + 500).map((x) => ({ descricao: "", ...x, orcamento_id: orcamentoId })),
      );
    falhou(error);
  }
}

export async function apagarItem(id: string) {
  const { error } = await supabase.from("orcamento_itens").delete().eq("id", id);
  falhou(error);
}

// Apaga várias linhas (as filhas vão em cascata). O banco recusa itens em contrato.
export async function apagarItens(ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase
      .from("orcamento_itens")
      .delete()
      .in("id", ids.slice(i, i + 200));
    falhou(error);
  }
}

// Grava a posição (etapa e ordem) das linhas que mudaram ao mover.
export async function gravarPosicoes(ps: { id: string; pai_id: string | null; ordem: number }[]) {
  const r = await Promise.all(
    ps.map((p) =>
      supabase.from("orcamento_itens").update({ pai_id: p.pai_id, ordem: p.ordem }).eq("id", p.id),
    ),
  );
  for (const x of r) falhou(x.error);
}

// Grava número/nível calculados (só os que mudaram).
export async function gravarNumeracao(mudancas: { id: string; numero: string; nivel: number }[]) {
  const r = await Promise.all(
    mudancas.map((m) =>
      supabase.from("orcamento_itens").update({ numero: m.numero, nivel: m.nivel }).eq("id", m.id),
    ),
  );
  for (const x of r) falhou(x.error);
}

// Troca a referência SINAPI e atualiza o custo dos itens indicados.
export async function trocarReferencia(
  orcamentoId: string,
  referenciaId: string,
  custos: { id: string; custo: number }[],
) {
  const r = await Promise.all(
    custos.map((c) =>
      supabase.from("orcamento_itens").update({ custo_unitario: c.custo }).eq("id", c.id),
    ),
  );
  for (const x of r) falhou(x.error);
  return atualizarOrcamento(orcamentoId, { referencia_sinapi_id: referenciaId });
}

// ───────────── SINAPI para o orçamento ─────────────

const emPartes = <T>(lista: T[], n = 200) => {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += n) r.push(lista.slice(i, i + n));
  return r;
};

// Custo de cada código na referência (composição ou insumo; a composição tem prioridade).
export async function custosNaReferencia(
  referenciaId: string,
  codigos: string[],
): Promise<Map<string, number | null>> {
  const m = new Map<string, number | null>();
  const unicos = [...new Set(codigos.filter(Boolean))];
  for (const parte of emPartes(unicos)) {
    const [ins, comp] = await Promise.all([
      supabase
        .from("sinapi_insumos")
        .select("codigo, preco")
        .eq("referencia_id", referenciaId)
        .in("codigo", parte),
      supabase
        .from("sinapi_composicoes")
        .select("codigo, custo_total")
        .eq("referencia_id", referenciaId)
        .in("codigo", parte),
    ]);
    falhou(ins.error);
    falhou(comp.error);
    for (const i of ins.data ?? []) m.set(i.codigo, i.preco === null ? null : Number(i.preco));
    for (const c of comp.data ?? [])
      m.set(c.codigo, c.custo_total === null ? null : Number(c.custo_total));
  }
  return m;
}

// Para a curva ABC: o analítico das composições usadas (e das composições dentro delas) e os dados
// dos insumos.
export async function dadosParaAbc(
  referenciaId: string,
  codigos: string[],
): Promise<{ analitico: Map<string, ItemAnaliticoAbc[]>; insumos: Map<string, InfoInsumo> }> {
  const analitico = new Map<string, ItemAnaliticoAbc[]>();
  let pendentes = [...new Set(codigos.filter(Boolean))];
  const insumosCodigos = new Set<string>();
  for (let volta = 0; pendentes.length && volta < 12; volta++) {
    const novos: string[] = [];
    for (const parte of emPartes(pendentes)) {
      const { data, error } = await supabase
        .from("sinapi_composicao_itens")
        .select("composicao_codigo, tipo, item_codigo, coeficiente")
        .eq("referencia_id", referenciaId)
        .in("composicao_codigo", parte)
        .limit(10000);
      falhou(error);
      for (const c of parte) if (!analitico.has(c)) analitico.set(c, []);
      for (const r of data ?? []) {
        analitico.get(r.composicao_codigo)!.push({
          tipo: r.tipo as "insumo" | "composicao",
          item_codigo: r.item_codigo,
          coeficiente: Number(r.coeficiente),
        });
        if (r.tipo === "composicao" && !analitico.has(r.item_codigo)) novos.push(r.item_codigo);
        else if (r.tipo === "insumo") insumosCodigos.add(r.item_codigo);
      }
    }
    pendentes = [...new Set(novos)].filter((c) => !analitico.has(c));
  }
  // composição sem analítico não é composição (é insumo): tira do mapa
  for (const [c, l] of analitico)
    if (!l.length) {
      analitico.delete(c);
      insumosCodigos.add(c);
    }
  const insumos = new Map<string, InfoInsumo>();
  for (const parte of emPartes([...insumosCodigos])) {
    const { data, error } = await supabase
      .from("sinapi_insumos")
      .select("codigo, descricao, unidade, classe, preco")
      .eq("referencia_id", referenciaId)
      .in("codigo", parte);
    falhou(error);
    for (const i of data ?? [])
      insumos.set(i.codigo, {
        descricao: i.descricao,
        unidade: i.unidade,
        classe: i.classe,
        preco: i.preco === null ? null : Number(i.preco),
      });
  }
  return { analitico, insumos };
}

// Para importar planilha: custo, descrição e unidade dos códigos na referência
// (composição tem prioridade sobre insumo com o mesmo código).
export async function baseSinapiDosCodigos(
  referenciaId: string,
  codigos: string[],
): Promise<Map<string, { custo: number | null; descricao: string; unidade: string }>> {
  const m = new Map<string, { custo: number | null; descricao: string; unidade: string }>();
  const unicos = [...new Set(codigos.map((c) => c.replace(/^0+(?=\d)/, "")).filter(Boolean))];
  for (const parte of emPartes(unicos)) {
    const [ins, comp] = await Promise.all([
      supabase
        .from("sinapi_insumos")
        .select("codigo, descricao, unidade, preco")
        .eq("referencia_id", referenciaId)
        .in("codigo", parte),
      supabase
        .from("sinapi_composicoes")
        .select("codigo, descricao, unidade, custo_total")
        .eq("referencia_id", referenciaId)
        .in("codigo", parte),
    ]);
    falhou(ins.error);
    falhou(comp.error);
    for (const i of ins.data ?? [])
      m.set(i.codigo, {
        custo: i.preco === null ? null : Number(i.preco),
        descricao: i.descricao,
        unidade: i.unidade,
      });
    for (const c of comp.data ?? [])
      m.set(c.codigo, {
        custo: c.custo_total === null ? null : Number(c.custo_total),
        descricao: c.descricao,
        unidade: c.unidade,
      });
  }
  return m;
}

// O orçamento aprovado vigente do empreendimento (o aprovado mais recente).
export async function vigenteDoEmpreendimento(
  empreendimentoId: string,
): Promise<{ id: string; nome: string; versao: number } | null> {
  const { data, error } = await supabase
    .from("orcamentos")
    .select("id, nome, versao")
    .eq("empreendimento_id", empreendimentoId)
    .eq("status", "aprovado")
    .eq("substituido", false)
    .order("aprovado_em", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  falhou(error);
  return data;
}
