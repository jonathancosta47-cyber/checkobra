// Vínculo cronograma × tarefas no Supabase: lê as linhas da obra, recalcula e grava as chaves
// (torre, pavimento, atividade), funde tarefas repetidas, corrige à mão e grava regras de de/para.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { caminhoDoLocal, type Local } from "./empreendimentos";
import { listarLocais } from "./empreendimentos-store";
import { emLotes } from "./importar-cronograma";
import { atividade as atividadeDoCatalogo } from "./sequenciamento";
import {
  chavesDaObra,
  itemDoCronograma,
  paresParaFundir,
  regrasDe,
  type AtividadeSeq,
  type Chaves,
  type Regras,
} from "./vinculo-cronograma";

type Tabelas = Database["public"]["Tables"];
export type LinhaVinculo = Pick<
  Tabelas["lp_tarefas"]["Row"],
  | "id"
  | "nome"
  | "agrupador"
  | "tipo"
  | "origem"
  | "uid_externo"
  | "codigo_sequencia"
  | "local_id"
  | "pai_id"
  | "torre"
  | "pavimento"
  | "atividade_chave"
  | "chave_manual"
  | "fora_do_cronograma_em"
  | "local_texto"
  | "inicio"
  | "termino"
  | "executado"
  | "peso"
  | "concluida_em"
  | "ordem_eap"
  | "importacao_id"
>;
export type RegraVinculo = Pick<Tabelas["lp_vinculo_regras"]["Row"], "id" | "tipo" | "de" | "para">;

const COLUNAS =
  "id, nome, agrupador, tipo, origem, uid_externo, codigo_sequencia, local_id, pai_id, torre, pavimento, atividade_chave, chave_manual, fora_do_cronograma_em, local_texto, inicio, termino, executado, peso, concluida_em, ordem_eap, importacao_id";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

// Lê em páginas de 1.000 (limite do PostgREST).
export async function emPaginas<T>(
  consulta: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    falhou(error);
    saida.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return saida;
}

export async function linhasDaObra(empreendimentoId: string): Promise<LinhaVinculo[]> {
  const ls = await emPaginas<LinhaVinculo>((de, ate) =>
    supabase
      .from("lp_tarefas")
      .select(COLUNAS)
      .eq("empreendimento_id", empreendimentoId)
      .order("ordem_eap", { nullsFirst: false })
      .order("inicio")
      .order("id")
      .range(de, ate),
  );
  return ls.map((l) => ({
    ...l,
    executado: Number(l.executado),
    peso: l.peso == null ? null : Number(l.peso),
  }));
}

export async function listarRegras(empreendimentoId: string): Promise<RegraVinculo[]> {
  const { data, error } = await supabase
    .from("lp_vinculo_regras")
    .select("id, tipo, de, para")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at");
  falhou(error);
  return data ?? [];
}

export async function apagarRegra(id: string) {
  const { error } = await supabase.from("lp_vinculo_regras").delete().eq("id", id);
  falhou(error);
}

// Nomes do caminho do local (Torre A › 12º pavimento), com cache.
export function caminhos(locais: Local[]) {
  const cache = new Map<string, string[]>();
  return (id: string) => {
    let c = cache.get(id);
    if (!c) {
      c = caminhoDoLocal(locais, id).map((l) => l.nome);
      cache.set(id, c);
    }
    return c;
  };
}

// Grava só as chaves que mudaram, agrupando as linhas que ficam com a mesma chave (um update por
// grupo, não um por linha).
export async function gravarChaves(
  linhas: Pick<LinhaVinculo, "id" | "torre" | "pavimento" | "atividade_chave">[],
  chaves: Map<string, Chaves>,
): Promise<number> {
  const grupos = new Map<string, { c: Chaves; ids: string[] }>();
  for (const l of linhas) {
    const c = chaves.get(l.id);
    if (!c) continue;
    if (c.torre === l.torre && c.pavimento === l.pavimento && c.atividade === l.atividade_chave)
      continue;
    const k = `${c.torre}|${c.pavimento}|${c.atividade}`;
    const g = grupos.get(k) ?? { c, ids: [] };
    g.ids.push(l.id);
    grupos.set(k, g);
  }
  let n = 0;
  const tarefas = [...grupos.values()].flatMap((g) =>
    emLotes(g.ids, 150).map((ids) => ({ c: g.c, ids })),
  );
  for (const lote of emLotes(tarefas, 6)) {
    const rs = await Promise.all(
      lote.map(({ c, ids }) =>
        supabase
          .from("lp_tarefas")
          .update({ torre: c.torre, pavimento: c.pavimento, atividade_chave: c.atividade })
          .in("id", ids),
      ),
    );
    for (const r of rs) falhou(r.error);
    n += lote.reduce((s, x) => s + x.ids.length, 0);
  }
  return n;
}

export interface ResultadoRevincular {
  total: number;
  atualizadas: number;
  fundidas: number;
  semChave: number;
}

// Recalcula as chaves da obra inteira, grava as que mudaram e funde as tarefas do Prazo que
// repetem um item do cronograma (o item precisa estar sem avanços).
export async function revincular(
  empreendimentoId: string,
  seq: AtividadeSeq[],
  o: { fundir?: boolean } = {},
): Promise<ResultadoRevincular> {
  const [linhas, locais, regras] = await Promise.all([
    linhasDaObra(empreendimentoId),
    listarLocais([empreendimentoId]),
    listarRegras(empreendimentoId),
  ]);
  const chaves = chavesDaObra(linhas, caminhos(locais), seq, regrasDe(regras));
  const atualizadas = await gravarChaves(linhas, chaves);
  let fundidas = 0;
  if (o.fundir !== false) {
    const comAvanco = await idsComAvanco(empreendimentoId);
    const cand = (l: LinhaVinculo) => {
      const c = chaves.get(l.id)!;
      return {
        id: l.id,
        uid: l.uid_externo,
        torre: c.torre,
        pavimento: c.pavimento,
        atividade: c.atividade,
        inicio: l.inicio,
        termino: l.termino,
      };
    };
    const ativas = linhas.filter((l) => l.tipo !== "resumo" && !l.fora_do_cronograma_em);
    const itens = ativas.filter((l) => l.uid_externo && !comAvanco.has(l.id)).map(cand);
    const tarefas = linhas
      .filter((l) => l.tipo !== "resumo" && (!itemDoCronograma(l) || !!l.fora_do_cronograma_em))
      .map(cand);
    for (const par of paresParaFundir(itens, tarefas)) {
      await vincular(par.item, par.tarefa);
      fundidas++;
    }
  }
  const semChave = [...chaves.values()].filter((c) => !c.pavimento || !c.atividade).length;
  return { total: chaves.size, atualizadas, fundidas, semChave };
}

export async function idsComAvanco(empreendimentoId: string): Promise<Set<string>> {
  const rs = await emPaginas<{ tarefa_id: string }>((de, ate) =>
    supabase
      .from("lp_avancos")
      .select("tarefa_id")
      .eq("empreendimento_id", empreendimentoId)
      .order("id")
      .range(de, ate),
  );
  return new Set(rs.map((r) => r.tarefa_id));
}

// Funde a tarefa do Prazo no item do cronograma (a tarefa fica com a execução; o item some).
export async function vincular(itemId: string, tarefaId: string) {
  const { error } = await supabase.rpc("lp_vincular", { p_item: itemId, p_tarefa: tarefaId });
  falhou(error);
}

// Tira a tarefa do cronograma: perde o UID e a EAP (numa próxima importação o item volta como
// linha nova). Nada da execução é apagado.
export async function desvincular(tarefaId: string) {
  const { error } = await supabase
    .from("lp_tarefas")
    .update({ uid_externo: null, pai_id: null, origem: "manual", importacao_id: null })
    .eq("id", tarefaId);
  falhou(error);
}

// Correção à mão de torre/pavimento/atividade, com as regras "lembrar" da obra.
export async function corrigirChaves(
  empreendimentoId: string,
  tarefaId: string,
  c: Chaves,
  lembrar: { tipo: "atividade" | "pavimento"; de: string; para: string }[] = [],
) {
  const { error } = await supabase
    .from("lp_tarefas")
    .update({
      torre: c.torre,
      pavimento: c.pavimento,
      atividade_chave: c.atividade,
      // atividade da sequência escolhida vira também o código (ordem, Linha de balanço, FVS)
      ...(atividadeDoCatalogo(c.atividade) ? { codigo_sequencia: c.atividade } : {}),
      chave_manual: true,
    })
    .eq("id", tarefaId);
  falhou(error);
  const regras = lembrar.filter((r) => r.de.trim() && r.para.trim());
  if (regras.length) {
    const { error: e2 } = await supabase.from("lp_vinculo_regras").upsert(
      regras.map((r) => ({ empreendimento_id: empreendimentoId, ...r })),
      { onConflict: "empreendimento_id,tipo,de" },
    );
    falhou(e2);
  }
}

// Regras de de/para da obra (ex.: lote "10º PAV OESTE" → 10º pavimento).
export async function lembrarRegras(
  empreendimentoId: string,
  regras: { tipo: "atividade" | "pavimento"; de: string; para: string }[],
) {
  const validas = regras.filter((r) => r.de.trim() && r.para.trim());
  if (!validas.length) return;
  const { error } = await supabase.from("lp_vinculo_regras").upsert(
    validas.map((r) => ({ empreendimento_id: empreendimentoId, ...r })),
    { onConflict: "empreendimento_id,tipo,de" },
  );
  falhou(error);
}

// Liga uma atividade do cronograma (pela chave, ex.: "chap int") a uma atividade do sequenciamento
// executivo: todas as tarefas com essa chave passam a ter o código da sequência (colunas da Gestão à
// Vista, ordem, Linha de balanço, FVS) e a regra fica lembrada para as próximas importações.
// Não mexe nas tarefas corrigidas à mão.
export async function vincularAtividade(empreendimentoId: string, chave: string, codigo: string) {
  await lembrarRegras(empreendimentoId, [{ tipo: "atividade", de: chave, para: codigo }]);
  const { error } = await supabase
    .from("lp_tarefas")
    .update({ codigo_sequencia: codigo, atividade_chave: codigo })
    .eq("empreendimento_id", empreendimentoId)
    .eq("atividade_chave", chave)
    .eq("chave_manual", false);
  falhou(error);
}

// Volta a calcular sozinho (desfaz a correção à mão).
export async function chaveAutomatica(tarefaId: string) {
  const { error } = await supabase
    .from("lp_tarefas")
    .update({ chave_manual: false })
    .eq("id", tarefaId);
  falhou(error);
}

// A tarefa segue um item do cronograma (UID do MS Project, ainda no arquivo)? Então as datas
// previstas só mudam pelo Gantt ou por uma nova importação.
export async function datasDoCronograma(tarefaId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .select("uid_externo, fora_do_cronograma_em")
    .eq("id", tarefaId)
    .maybeSingle();
  falhou(error);
  return !!data?.uid_externo && !data.fora_do_cronograma_em;
}

export type { Regras };
