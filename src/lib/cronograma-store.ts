// Cronograma no Supabase: tarefas com EAP, dependências, linhas de base e calendário da obra.
// As datas e o % são os mesmos das lp_tarefas usados pelo Painel, PPC e Linha de balanço.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { feriadosNacionais } from "./assistencia";
import { emLotes } from "./exclusao-tarefas";
import { datasReais } from "./vinculo-cronograma";
import type { Calendario, Mudanca, TipoVinculo } from "./cronograma";

type Tabelas = Database["public"]["Tables"];
export type TarefaGantt = Pick<
  Tabelas["lp_tarefas"]["Row"],
  | "id"
  | "empreendimento_id"
  | "local_id"
  | "empreiteiro_id"
  | "agrupador"
  | "pacote"
  | "nome"
  | "inicio"
  | "termino"
  | "peso"
  | "executado"
  | "concluida_em"
  | "codigo_sequencia"
  | "responsavel_nome"
  | "responsavel_usuario_id"
  | "responsavel_empreiteiro_id"
  | "pai_id"
  | "ordem_eap"
  | "tipo"
  | "duracao_dias"
  | "origem"
  | "pavimento"
>;
export type Dependencia = Tabelas["lp_dependencias"]["Row"];
export type LinhaBase = Tabelas["lp_linhas_base"]["Row"];

const COLUNAS =
  "id, empreendimento_id, local_id, empreiteiro_id, agrupador, pacote, nome, inicio, termino, peso, executado, concluida_em, codigo_sequencia, responsavel_nome, responsavel_usuario_id, responsavel_empreiteiro_id, pai_id, ordem_eap, tipo, duracao_dias, origem, pavimento";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface DadosCronograma {
  tarefas: TarefaGantt[];
  dependencias: Dependencia[];
  linhasBase: LinhaBase[];
  diasTrabalho: number[];
  paralisacoes: { data: string; descricao: string }[];
  inicioReal: Map<string, string>; // primeiro avanço com % > 0 de cada tarefa
}

// Lê em páginas de 1.000 (limite do PostgREST) para obras grandes.
async function todas<T>(
  consulta: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    falhou(error);
    saida.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return saida;
}

export async function carregarCronograma(empreendimentoId: string): Promise<DadosCronograma> {
  const [tarefas, dependencias, lb, cal, par, avancos] = await Promise.all([
    todas<TarefaGantt>((de, ate) =>
      supabase
        .from("lp_tarefas")
        .select(COLUNAS)
        .eq("empreendimento_id", empreendimentoId)
        .order("ordem_eap", { nullsFirst: false })
        .order("inicio")
        .order("id")
        .range(de, ate),
    ),
    todas<Dependencia>((de, ate) =>
      supabase
        .from("lp_dependencias")
        .select("*")
        .eq("empreendimento_id", empreendimentoId)
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("lp_linhas_base")
      .select("*")
      .eq("empreendimento_id", empreendimentoId)
      .order("criada_em", { ascending: false }),
    supabase
      .from("lp_calendarios")
      .select("dias_trabalho")
      .eq("empreendimento_id", empreendimentoId)
      .maybeSingle(),
    supabase
      .from("lp_paralisacoes")
      .select("data, descricao")
      .eq("empreendimento_id", empreendimentoId)
      .order("data"),
    todas<{ tarefa_id: string; data: string; executado: number }>((de, ate) =>
      supabase
        .from("lp_avancos")
        .select("tarefa_id, data, executado")
        .eq("empreendimento_id", empreendimentoId)
        .gt("executado", 0)
        .order("id")
        .range(de, ate),
    ),
  ]);
  falhou(lb.error);
  falhou(cal.error);
  falhou(par.error);
  return {
    tarefas: tarefas.map((t) => ({
      ...t,
      peso: t.peso == null ? null : Number(t.peso),
      executado: Number(t.executado),
    })),
    dependencias,
    linhasBase: lb.data ?? [],
    diasTrabalho: (cal.data?.dias_trabalho as number[] | undefined) ?? [1, 2, 3, 4, 5],
    paralisacoes: par.data ?? [],
    inicioReal: datasReais(avancos.map((a) => ({ ...a, executado: Number(a.executado) }))),
  };
}

// Calendário da obra: dias de trabalho + feriados nacionais (dos anos do cronograma) + paralisações.
export function calendarioDaObra(
  d: Pick<DadosCronograma, "diasTrabalho" | "paralisacoes" | "tarefas">,
): Calendario {
  const anos = new Set<number>([new Date().getFullYear()]);
  for (const t of d.tarefas) {
    anos.add(Number(t.inicio.slice(0, 4)));
    anos.add(Number(t.termino.slice(0, 4)));
  }
  const feriados = new Set<string>(d.paralisacoes.map((p) => p.data));
  for (const a of anos)
    if (a > 1990 && a < 2200) for (const f of feriadosNacionais(a)) feriados.add(f.data);
  return { diasTrabalho: d.diasTrabalho, feriados };
}

// Grava novas datas (reprogramação confirmada pelo usuário).
export async function salvarDatas(mudancas: Pick<Mudanca, "id" | "inicio" | "termino">[]) {
  for (const lote of emLotes(mudancas, 50)) {
    const r = await Promise.all(
      lote.map((m) =>
        supabase.from("lp_tarefas").update({ inicio: m.inicio, termino: m.termino }).eq("id", m.id),
      ),
    );
    for (const x of r) falhou(x.error);
  }
}

export async function criarVinculo(v: {
  empreendimento_id: string;
  antecessora_id: string;
  sucessora_id: string;
  tipo: TipoVinculo;
  defasagem_dias: number;
}): Promise<Dependencia> {
  const { data, error } = await supabase.from("lp_dependencias").insert(v).select("*").single();
  if (error)
    throw new Error(
      /duplicate|unique/i.test(error.message)
        ? "Essas duas tarefas já estão ligadas."
        : error.code === "23514"
          ? "Uma tarefa não pode depender dela mesma."
          : error.message,
    );
  return data!;
}

export async function atualizarVinculo(
  id: string,
  campos: { tipo?: TipoVinculo; defasagem_dias?: number },
) {
  const { error } = await supabase.from("lp_dependencias").update(campos).eq("id", id);
  falhou(error);
}

export async function apagarVinculo(id: string) {
  const { error } = await supabase.from("lp_dependencias").delete().eq("id", id);
  falhou(error);
}

export async function salvarLinhaBase(empreendimentoId: string, nome: string): Promise<string> {
  const { data, error } = await supabase.rpc("lp_salvar_linha_base", {
    p_empreendimento: empreendimentoId,
    p_nome: nome,
  });
  falhou(error);
  return data as string;
}

export async function itensDaLinhaBase(id: string) {
  return todas<{ tarefa_id: string; inicio: string; fim: string }>((de, ate) =>
    supabase
      .from("lp_linha_base_tarefas")
      .select("tarefa_id, inicio, fim")
      .eq("linha_base_id", id)
      .order("tarefa_id")
      .range(de, ate),
  );
}

export async function apagarLinhaBase(id: string) {
  const { error } = await supabase.from("lp_linhas_base").delete().eq("id", id);
  falhou(error);
}

export async function salvarDiasTrabalho(empreendimentoId: string, dias: number[]) {
  const { error } = await supabase
    .from("lp_calendarios")
    .upsert(
      { empreendimento_id: empreendimentoId, dias_trabalho: dias },
      { onConflict: "empresa_id,empreendimento_id" },
    );
  falhou(error);
}

export async function salvarParalisacao(empreendimentoId: string, data: string, descricao: string) {
  const { error } = await supabase
    .from("lp_paralisacoes")
    .upsert(
      { empreendimento_id: empreendimentoId, data, descricao: descricao.trim() },
      { onConflict: "empreendimento_id,data" },
    );
  falhou(error);
}

export async function apagarParalisacao(empreendimentoId: string, data: string) {
  const { error } = await supabase
    .from("lp_paralisacoes")
    .delete()
    .eq("empreendimento_id", empreendimentoId)
    .eq("data", data);
  falhou(error);
}
