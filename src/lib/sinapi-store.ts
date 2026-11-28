// Acesso ao Supabase para a base SINAPI (pública: todos leem; só o super admin grava)
// e para os insumos próprios da empresa.
import { supabase } from "@/integrations/supabase/client";
import { lotes, type ReferenciaLida } from "./sinapi";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface Referencia {
  id: string;
  mes_referencia: string;
  uf: string;
  desonerado: boolean;
  arquivo: string;
  importado_em: string;
  total_insumos: number;
  total_composicoes: number;
  total_itens: number;
}
const COLUNAS_REF =
  "id, mes_referencia, uf, desonerado, arquivo, importado_em, total_insumos, total_composicoes, total_itens";

export async function listarReferencias(): Promise<Referencia[]> {
  const { data, error } = await supabase
    .from("sinapi_referencias")
    .select(COLUNAS_REF)
    .order("mes_referencia", { ascending: false })
    .order("uf");
  falhou(error);
  return data ?? [];
}

export async function referenciasExistentes(mes: string, ufs: string[], desonerado: boolean) {
  const { data, error } = await supabase
    .from("sinapi_referencias")
    .select(COLUNAS_REF)
    .eq("mes_referencia", mes)
    .eq("desonerado", desonerado)
    .in("uf", ufs);
  falhou(error);
  return data ?? [];
}

export async function apagarReferencia(id: string) {
  const { error } = await supabase.from("sinapi_referencias").delete().eq("id", id);
  falhou(error);
}

export interface ResultadoImportacao {
  uf: string;
  insumos: number;
  composicoes: number;
  itens: number;
}

// Grava uma referência (substitui a mesma mês/UF/regime, se existir) em lotes de até 1000 linhas.
// Se falhar no meio, apaga o que entrou para não deixar uma referência pela metade.
export async function importarReferencia(
  meta: { mes: string; desonerado: boolean; arquivo: string },
  ref: ReferenciaLida,
  aoAvancar: (feito: number, total: number) => void,
): Promise<ResultadoImportacao> {
  const { error: e0 } = await supabase
    .from("sinapi_referencias")
    .delete()
    .eq("mes_referencia", meta.mes)
    .eq("uf", ref.uf)
    .eq("desonerado", meta.desonerado);
  falhou(e0);
  const { data: criada, error } = await supabase
    .from("sinapi_referencias")
    .insert({
      mes_referencia: meta.mes,
      uf: ref.uf,
      desonerado: meta.desonerado,
      arquivo: meta.arquivo.slice(0, 200),
    })
    .select("id")
    .single();
  falhou(error);
  const id = criada!.id;
  const total = ref.insumos.length + ref.composicoes.length + ref.itens.length;
  let feito = 0;
  try {
    for (const l of lotes(ref.insumos)) {
      const { error: e } = await supabase
        .from("sinapi_insumos")
        .insert(l.map((x) => ({ ...x, referencia_id: id })));
      falhou(e);
      aoAvancar((feito += l.length), total);
    }
    for (const l of lotes(ref.composicoes)) {
      const { error: e } = await supabase
        .from("sinapi_composicoes")
        .insert(l.map((x) => ({ ...x, referencia_id: id })));
      falhou(e);
      aoAvancar((feito += l.length), total);
    }
    for (const l of lotes(ref.itens)) {
      const { error: e } = await supabase
        .from("sinapi_composicao_itens")
        .insert(l.map((x) => ({ ...x, referencia_id: id })));
      falhou(e);
      aoAvancar((feito += l.length), total);
    }
    const { error: e2 } = await supabase
      .from("sinapi_referencias")
      .update({
        total_insumos: ref.insumos.length,
        total_composicoes: ref.composicoes.length,
        total_itens: ref.itens.length,
      })
      .eq("id", id);
    falhou(e2);
  } catch (e) {
    await supabase.from("sinapi_referencias").delete().eq("id", id);
    throw e;
  }
  return {
    uf: ref.uf,
    insumos: ref.insumos.length,
    composicoes: ref.composicoes.length,
    itens: ref.itens.length,
  };
}

// ───────────── consulta ─────────────

export interface ItemBusca {
  tipo: "insumo" | "composicao";
  codigo: string;
  descricao: string;
  unidade: string;
  classe: string; // classe do insumo ou grupo da composição
  custo: number | null;
}

const soDigitos = (s: string) => /^\d+$/.test(s.trim());

// Busca por código (exato ou começando com) ou por palavras da descrição.
export async function buscarSinapi(
  referenciaId: string,
  termo: string,
  tipo: "insumo" | "composicao" | "todos" = "todos",
  limite = 30,
): Promise<ItemBusca[]> {
  const t = termo.trim();
  if (!t) return [];
  const palavras = t
    .split(/\s+/)
    .filter((p) => p.length > 1)
    .slice(0, 5);
  const filtrar = <
    Q extends { ilike: (c: string, v: string) => Q; like: (c: string, v: string) => Q },
  >(
    q: Q,
  ) => {
    if (soDigitos(t)) return q.like("codigo", `${t.replace(/^0+(?=\d)/, "")}%`);
    let r = q;
    for (const p of palavras) r = r.ilike("descricao", `%${p}%`);
    return r;
  };
  const busca: Promise<ItemBusca[]>[] = [];
  if (tipo !== "composicao")
    busca.push(
      (async () => {
        const { data, error } = await filtrar(
          supabase
            .from("sinapi_insumos")
            .select("codigo, descricao, unidade, classe, preco")
            .eq("referencia_id", referenciaId),
        ).limit(limite);
        falhou(error);
        return (data ?? []).map((x) => ({
          tipo: "insumo" as const,
          codigo: x.codigo,
          descricao: x.descricao,
          unidade: x.unidade,
          classe: x.classe,
          custo: x.preco,
        }));
      })(),
    );
  if (tipo !== "insumo")
    busca.push(
      (async () => {
        const { data, error } = await filtrar(
          supabase
            .from("sinapi_composicoes")
            .select("codigo, descricao, unidade, grupo, custo_total")
            .eq("referencia_id", referenciaId),
        ).limit(limite);
        falhou(error);
        return (data ?? []).map((x) => ({
          tipo: "composicao" as const,
          codigo: x.codigo,
          descricao: x.descricao,
          unidade: x.unidade,
          classe: x.grupo,
          custo: x.custo_total,
        }));
      })(),
    );
  return (await Promise.all(busca)).flat();
}

export interface LinhaAnalitico {
  tipo: "insumo" | "composicao";
  codigo: string;
  descricao: string;
  unidade: string;
  classe: string;
  coeficiente: number;
  custoUnitario: number | null;
}

// O que entra numa composição, com descrições, unidades e classes.
export async function analiticoDaComposicao(
  referenciaId: string,
  codigo: string,
): Promise<LinhaAnalitico[]> {
  const { data: itens, error } = await supabase
    .from("sinapi_composicao_itens")
    .select("tipo, item_codigo, coeficiente, custo_unitario")
    .eq("referencia_id", referenciaId)
    .eq("composicao_codigo", codigo)
    .order("id");
  falhou(error);
  const lista = itens ?? [];
  const cIns = lista.filter((i) => i.tipo === "insumo").map((i) => i.item_codigo);
  const cComp = lista.filter((i) => i.tipo === "composicao").map((i) => i.item_codigo);
  const [ins, comp] = await Promise.all([
    cIns.length
      ? supabase
          .from("sinapi_insumos")
          .select("codigo, descricao, unidade, classe")
          .eq("referencia_id", referenciaId)
          .in("codigo", cIns)
      : Promise.resolve({ data: [], error: null }),
    cComp.length
      ? supabase
          .from("sinapi_composicoes")
          .select("codigo, descricao, unidade, grupo")
          .eq("referencia_id", referenciaId)
          .in("codigo", cComp)
      : Promise.resolve({ data: [], error: null }),
  ]);
  falhou(ins.error);
  falhou(comp.error);
  const dIns = new Map((ins.data ?? []).map((x) => [x.codigo, x]));
  const dComp = new Map(
    (comp.data ?? []).map((x) => [x.codigo, { ...x, classe: (x as { grupo: string }).grupo }]),
  );
  return lista.map((i) => {
    const d = (i.tipo === "insumo" ? dIns : dComp).get(i.item_codigo) as
      { descricao: string; unidade: string; classe: string } | undefined;
    return {
      tipo: i.tipo as "insumo" | "composicao",
      codigo: i.item_codigo,
      descricao: d?.descricao ?? "(não encontrado nesta referência)",
      unidade: d?.unidade ?? "",
      classe: d?.classe ?? "",
      coeficiente: Number(i.coeficiente),
      custoUnitario: i.custo_unitario === null ? null : Number(i.custo_unitario),
    };
  });
}

// ───────────── insumos da empresa ─────────────

export interface InsumoEmpresa {
  id: string;
  tipo: "insumo" | "composicao";
  codigo: string;
  descricao: string;
  unidade: string;
  classe: string;
  preco: number | null;
  fonte: "PROPRIO" | "COTACAO";
  observacao: string;
}
const COLUNAS_IE = "id, tipo, codigo, descricao, unidade, classe, preco, fonte, observacao";

export async function listarInsumosEmpresa(termo = "", limite = 100): Promise<InsumoEmpresa[]> {
  let q = supabase.from("insumos_empresa").select(COLUNAS_IE).order("codigo").limit(limite);
  const t = termo.trim();
  if (t)
    q = q.or(
      `codigo.ilike.%${t.replace(/[,()%]/g, "")}%,descricao.ilike.%${t.replace(/[,()%]/g, "")}%`,
    );
  const { data, error } = await q;
  falhou(error);
  return (data ?? []) as InsumoEmpresa[];
}

export async function salvarInsumoEmpresa(
  id: string | null,
  d: Omit<InsumoEmpresa, "id">,
): Promise<InsumoEmpresa> {
  const campos = { ...d, codigo: d.codigo.trim(), descricao: d.descricao.trim() };
  const q = id
    ? supabase.from("insumos_empresa").update(campos).eq("id", id).select(COLUNAS_IE).single()
    : supabase.from("insumos_empresa").insert(campos).select(COLUNAS_IE).single();
  const { data, error } = await q;
  falhou(error);
  return data as InsumoEmpresa;
}

export async function apagarInsumoEmpresa(id: string) {
  const { error } = await supabase.from("insumos_empresa").delete().eq("id", id);
  falhou(error);
}
