// Cadastro de insumos e composições próprias da empresa (só admin e engenheiro; o banco confere
// ciclos e o "em uso" que impede apagar).
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  custoDaComposicao,
  type Categoria,
  type ComposicaoSinapiPreco,
  type Contexto,
  type InsumoSinapiPreco,
  type ItemComposicao,
  type Proprio,
  type ResultadoComposicao,
} from "./composicoes";
import type { LinhaIns } from "./importar-insumos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

type Tabelas = Database["public"]["Tables"];
export type Insumo = Pick<
  Tabelas["insumos_empresa"]["Row"],
  | "id"
  | "tipo"
  | "codigo"
  | "descricao"
  | "unidade"
  | "classe"
  | "preco"
  | "fonte"
  | "observacao"
  | "data_preco"
  | "ativo"
  | "grupo"
  | "referencia_sinapi_id"
  | "importacao_id"
> & { categoria: Categoria; tipo: "insumo" | "composicao" };
const COLUNAS =
  "id, tipo, codigo, descricao, unidade, classe, preco, fonte, observacao, categoria, data_preco, ativo, grupo, referencia_sinapi_id, importacao_id";

export async function listarInsumos(): Promise<Insumo[]> {
  const r: Insumo[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("insumos_empresa")
      .select(COLUNAS)
      .order("codigo")
      .range(de, de + 999);
    falhou(error);
    r.push(...((data ?? []) as Insumo[]));
    if ((data ?? []).length < 1000) break;
  }
  return r;
}

export type DadosInsumo = Omit<Insumo, "id" | "importacao_id" | "classe" | "fonte"> & {
  fonte?: "PROPRIO" | "COTACAO";
};

export async function salvarInsumo(id: string | null, d: DadosInsumo): Promise<Insumo> {
  const campos = { ...d, codigo: d.codigo.trim(), descricao: d.descricao.trim() };
  const q = id
    ? supabase.from("insumos_empresa").update(campos).eq("id", id).select(COLUNAS).single()
    : supabase.from("insumos_empresa").insert(campos).select(COLUNAS).single();
  const { data, error } = await q;
  falhou(error);
  return data as Insumo;
}

export async function definirAtivo(id: string, ativo: boolean) {
  const { error } = await supabase.from("insumos_empresa").update({ ativo }).eq("id", id);
  falhou(error);
}

export async function apagarInsumo(id: string) {
  const { error } = await supabase.from("insumos_empresa").delete().eq("id", id);
  falhou(error);
}

export async function usosDoInsumo(
  id: string,
): Promise<{ orcamentos: string[]; composicoes: string[] }> {
  const { data, error } = await supabase.rpc("usos_do_insumo", { p_id: id });
  falhou(error);
  return (
    (data as unknown as { orcamentos: string[]; composicoes: string[] }) ?? {
      orcamentos: [],
      composicoes: [],
    }
  );
}

// ───────────── itens das composições ─────────────

export interface ItemSalvo extends ItemComposicao {
  composicao_id: string;
  ordem: number;
}

export async function listarItensDasComposicoes(): Promise<ItemSalvo[]> {
  const { data, error } = await supabase
    .from("composicao_itens_empresa")
    .select("composicao_id, ordem, origem, sinapi_codigo, proprio_id, coeficiente")
    .order("ordem");
  falhou(error);
  return (data ?? []) as ItemSalvo[];
}

// Troca todos os itens da composição (o banco recusa ciclo).
export async function salvarItensDaComposicao(composicaoId: string, itens: ItemComposicao[]) {
  const { error: e1 } = await supabase
    .from("composicao_itens_empresa")
    .delete()
    .eq("composicao_id", composicaoId);
  falhou(e1);
  if (!itens.length) return;
  const { error } = await supabase.from("composicao_itens_empresa").insert(
    itens.map((i, k) => ({
      composicao_id: composicaoId,
      ordem: k + 1,
      origem: i.origem,
      sinapi_codigo: i.origem === "proprio" ? "" : i.sinapi_codigo.trim(),
      proprio_id: i.origem === "proprio" ? i.proprio_id : null,
      coeficiente: Number(i.coeficiente),
    })),
  );
  falhou(error);
}

// ───────────── custo (precisa dos preços SINAPI da referência de cada composição) ─────────────

async function precosSinapi(referenciaId: string, insumos: string[], composicoes: string[]) {
  const ins = new Map<string, InsumoSinapiPreco>();
  const comp = new Map<string, ComposicaoSinapiPreco>();
  for (let i = 0; i < insumos.length; i += 300) {
    const { data, error } = await supabase
      .from("sinapi_insumos")
      .select("codigo, descricao, unidade, classe, preco")
      .eq("referencia_id", referenciaId)
      .in("codigo", insumos.slice(i, i + 300));
    falhou(error);
    for (const x of data ?? []) ins.set(x.codigo, x);
  }
  for (let i = 0; i < composicoes.length; i += 300) {
    const { data, error } = await supabase
      .from("sinapi_composicoes")
      .select(
        "codigo, descricao, unidade, custo_total, custo_material, custo_mao_obra, custo_equipamento",
      )
      .eq("referencia_id", referenciaId)
      .in("codigo", composicoes.slice(i, i + 300));
    falhou(error);
    for (const x of data ?? []) comp.set(x.codigo, x);
  }
  return { ins, comp };
}

const paraProprio = (i: Insumo): Proprio => ({
  id: i.id,
  tipo: i.tipo,
  codigo: i.codigo,
  descricao: i.descricao,
  unidade: i.unidade,
  categoria: i.categoria,
  preco: i.preco,
});

// Custo de cada composição própria (com a referência SINAPI dela; sem referência, só os próprios).
export async function custosDasComposicoes(
  insumos: Insumo[],
  itens: ItemSalvo[],
): Promise<Map<string, ResultadoComposicao>> {
  const proprios = new Map(insumos.map((i) => [i.id, paraProprio(i)]));
  const itensDe = new Map<string, ItemComposicao[]>();
  for (const it of itens)
    itensDe.set(it.composicao_id, [...(itensDe.get(it.composicao_id) ?? []), it]);
  const comps = insumos.filter((i) => i.tipo === "composicao");
  const porRef = new Map<string, Insumo[]>();
  for (const c of comps) {
    const k = c.referencia_sinapi_id ?? "";
    porRef.set(k, [...(porRef.get(k) ?? []), c]);
  }
  const r = new Map<string, ResultadoComposicao>();
  for (const [ref, lista] of porRef) {
    // códigos SINAPI usados por estas composições e pelas próprias que elas usam (aninhadas)
    const usados = { ins: new Set<string>(), comp: new Set<string>() };
    const visitar = (id: string, vistos = new Set<string>()) => {
      if (vistos.has(id)) return;
      vistos.add(id);
      for (const it of itensDe.get(id) ?? []) {
        if (it.origem === "sinapi_insumo") usados.ins.add(it.sinapi_codigo);
        else if (it.origem === "sinapi_composicao") usados.comp.add(it.sinapi_codigo);
        else if (it.proprio_id) visitar(it.proprio_id, vistos);
      }
    };
    lista.forEach((c) => visitar(c.id));
    const precos = ref
      ? await precosSinapi(ref, [...usados.ins], [...usados.comp])
      : { ins: new Map(), comp: new Map() };
    const ctx: Contexto = {
      proprios,
      itensDe,
      sinapiInsumos: precos.ins,
      sinapiComposicoes: precos.comp,
    };
    const memo = new Map<string, ResultadoComposicao>();
    for (const c of lista) r.set(c.id, custoDaComposicao(c.id, ctx, memo));
  }
  return r;
}

// ───────────── importação de insumos ─────────────

export async function inserirInsumosImportados(linhas: LinhaIns[], importacaoId: string) {
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabase.from("insumos_empresa").insert(
      linhas.slice(i, i + 500).map((l) => ({
        tipo: "insumo",
        codigo: l.codigo,
        descricao: l.descricao,
        unidade: l.unidade,
        categoria: l.categoria,
        preco: l.preco,
        data_preco: l.data,
        observacao: l.observacao,
        importacao_id: importacaoId,
      })),
    );
    falhou(error);
  }
}

export async function atualizarPrecosImportados(a: { id: string; linha: LinhaIns }[]) {
  for (let i = 0; i < a.length; i += 50) {
    const r = await Promise.all(
      a.slice(i, i + 50).map(({ id, linha }) =>
        supabase
          .from("insumos_empresa")
          .update({ preco: linha.preco, ...(linha.data ? { data_preco: linha.data } : {}) })
          .eq("id", id),
      ),
    );
    for (const x of r) falhou(x.error);
  }
}
