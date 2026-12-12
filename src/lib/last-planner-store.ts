// Acesso ao Supabase para o Last Planner: tarefas, avanços (histórico do % executado) e restrições.
import { supabase } from "@/integrations/supabase/client";
import { emLotes } from "./exclusao-tarefas";
import {
  aplicarAvanco,
  type Avanco,
  type DadosTarefa,
  type Restricao,
  type Tarefa,
  type TipoRestricao,
} from "./last-planner";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const COLUNAS_TAREFA =
  "id, empreendimento_id, local_id, empreiteiro_id, agrupador, pacote, nome, inicio, termino, peso, executado, concluida_em, causa_nao_cumprimento, responsavel_empreiteiro_id, responsavel_usuario_id, responsavel_nome, acao_corretiva, observacao, codigo_sequencia, pavimento";
const COLUNAS_RESTRICAO = "id, tarefa_id, tipo, descricao, responsavel, data_limite, concluida_em";

export interface Planejamento {
  tarefas: Tarefa[];
  avancos: Avanco[];
  restricoes: Restricao[];
}

// Tudo do planejamento de um empreendimento (para o painel e a lista).
export async function carregarPlanejamento(empreendimentoId: string): Promise<Planejamento> {
  const [t, a, r] = await Promise.all([
    supabase
      .from("lp_tarefas")
      .select(COLUNAS_TAREFA)
      .eq("empreendimento_id", empreendimentoId)
      .neq("tipo", "resumo") // tarefas-resumo do Cronograma não contam no Painel/PPC
      .order("inicio"),
    supabase
      .from("lp_avancos")
      .select("tarefa_id, data, executado")
      .eq("empreendimento_id", empreendimentoId)
      .order("data"),
    supabase
      .from("lp_restricoes")
      .select(COLUNAS_RESTRICAO)
      .eq("empreendimento_id", empreendimentoId)
      .order("data_limite"),
  ]);
  falhou(t.error);
  falhou(a.error);
  falhou(r.error);
  return { tarefas: t.data ?? [], avancos: a.data ?? [], restricoes: r.data ?? [] };
}

export async function lerTarefa(
  id: string,
): Promise<{ tarefa: Tarefa; restricoes: Restricao[] } | null> {
  const [t, r] = await Promise.all([
    supabase.from("lp_tarefas").select(COLUNAS_TAREFA).eq("id", id).maybeSingle(),
    supabase
      .from("lp_restricoes")
      .select(COLUNAS_RESTRICAO)
      .eq("tarefa_id", id)
      .order("created_at"),
  ]);
  falhou(t.error);
  falhou(r.error);
  return t.data ? { tarefa: t.data, restricoes: r.data ?? [] } : null;
}

const camposTarefa = (d: DadosTarefa) => ({
  agrupador: d.agrupador.trim(),
  pacote: d.pacote.trim(),
  nome: d.nome.trim(),
  inicio: d.inicio,
  termino: d.termino,
  peso: d.peso,
  local_id: d.localId,
  empreiteiro_id: d.empreiteiroId,
  observacao: d.observacao.trim(),
});

// Cria (id = null) ou atualiza a programação da tarefa (admin e engenheiro; o banco confere).
export async function salvarTarefa(
  id: string | null,
  empreendimentoId: string,
  d: DadosTarefa,
): Promise<Tarefa> {
  const q = id
    ? supabase
        .from("lp_tarefas")
        .update(camposTarefa(d))
        .eq("id", id)
        .select(COLUNAS_TAREFA)
        .single()
    : supabase
        .from("lp_tarefas")
        .insert({ ...camposTarefa(d), empreendimento_id: empreendimentoId })
        .select(COLUNAS_TAREFA)
        .single();
  const { data, error } = await q;
  falhou(error);
  return data as Tarefa;
}

// Cria várias tarefas de uma vez (programação gerada pelo sequenciamento executivo).
export async function criarTarefas(
  empreendimentoId: string,
  lista: (DadosTarefa & { codigoSequencia: string })[],
): Promise<Tarefa[]> {
  if (!lista.length) return [];
  const linhas = lista.map((d) => ({
    ...camposTarefa(d),
    empreendimento_id: empreendimentoId,
    codigo_sequencia: d.codigoSequencia,
    origem: "sequencia",
  }));
  const { data, error } = await supabase.from("lp_tarefas").insert(linhas).select(COLUNAS_TAREFA);
  falhou(error);
  return (data ?? []) as Tarefa[];
}

export async function apagarTarefa(id: string) {
  const { data, error } = await supabase.from("lp_tarefas").delete().eq("id", id).select("id");
  falhou(error);
  return (data ?? []).length > 0;
}

// Lança o % executado de hoje: atualiza a tarefa e guarda no histórico (um registro por dia).
export async function registrarAvanco(
  t: Tarefa,
  novo: number,
  hoje: string,
  causa?: string,
): Promise<Tarefa> {
  const campos = {
    ...aplicarAvanco(t, novo, hoje),
    ...(causa !== undefined ? { causa_nao_cumprimento: causa } : {}),
  };
  const { data, error } = await supabase
    .from("lp_tarefas")
    .update(campos)
    .eq("id", t.id)
    .select(COLUNAS_TAREFA)
    .single();
  falhou(error);
  const { error: e2 } = await supabase.from("lp_avancos").upsert(
    {
      tarefa_id: t.id,
      empreendimento_id: t.empreendimento_id,
      data: hoje,
      executado: campos.executado,
    },
    { onConflict: "tarefa_id,data" },
  );
  falhou(e2);
  return data as Tarefa;
}

export async function salvarCausa(id: string, causa: string) {
  const { error } = await supabase
    .from("lp_tarefas")
    .update({ causa_nao_cumprimento: causa })
    .eq("id", id);
  falhou(error);
}

// ───────────── restrições ─────────────

export async function criarRestricao(
  t: Pick<Tarefa, "id" | "empreendimento_id">,
  r: { tipo: TipoRestricao; descricao: string; responsavel: string; dataLimite: string | null },
): Promise<Restricao> {
  const { data, error } = await supabase
    .from("lp_restricoes")
    .insert({
      tarefa_id: t.id,
      empreendimento_id: t.empreendimento_id,
      tipo: r.tipo,
      descricao: r.descricao.trim(),
      responsavel: r.responsavel.trim(),
      data_limite: r.dataLimite || null,
    })
    .select(COLUNAS_RESTRICAO)
    .single();
  falhou(error);
  return data as Restricao;
}

// Concluir (com a data de hoje) ou reabrir.
export async function concluirRestricao(
  id: string,
  concluidaEm: string | null,
): Promise<Restricao> {
  const { data, error } = await supabase
    .from("lp_restricoes")
    .update({ concluida_em: concluidaEm })
    .eq("id", id)
    .select(COLUNAS_RESTRICAO)
    .single();
  falhou(error);
  return data as Restricao;
}

export async function apagarRestricao(id: string) {
  const { data, error } = await supabase.from("lp_restricoes").delete().eq("id", id).select("id");
  falhou(error);
  return (data ?? []).length > 0;
}

// ───────────── excluir várias tarefas ─────────────

// FVS ligadas às tarefas (continuam existindo; perdem a ligação ao excluir).
export async function contarFvsLigadas(ids: string[]): Promise<number> {
  let n = 0;
  for (const lote of emLotes(ids)) {
    const { count, error } = await supabase
      .from("inspecoes")
      .select("id", { count: "exact", head: true })
      .in("tarefa_id", lote);
    if (error) throw new Error(error.message);
    n += count ?? 0;
  }
  return n;
}

// Exclui em lotes (no máximo 200 por chamada). O banco só deixa admin/engenheiro; o que não sair
// volta em "bloqueadas" (ex.: sem permissão ou já apagada por outra pessoa).
export async function excluirTarefasEmLotes(
  ids: string[],
  onProgresso?: (feitas: number, total: number) => void,
): Promise<{ excluidas: number; bloqueadas: string[] }> {
  const saiu = new Set<string>();
  let feitas = 0;
  for (const lote of emLotes(ids)) {
    const { data, error } = await supabase.from("lp_tarefas").delete().in("id", lote).select("id");
    if (error) throw new Error(error.message);
    for (const r of data ?? []) saiu.add(r.id);
    feitas += lote.length;
    onProgresso?.(feitas, ids.length);
  }
  return { excluidas: saiu.size, bloqueadas: ids.filter((id) => !saiu.has(id)) };
}
