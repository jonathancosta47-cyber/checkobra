// Reunião semanal no Supabase: causas da empresa, atraso da tarefa (causa, responsável e ação) e a
// ata (uma por empreendimento e semana).
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  camposDoResponsavel,
  normalizarCausa,
  type CausaCadastro,
  type Responsavel,
} from "./reuniao-semanal";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export type Ata = Database["public"]["Tables"]["lp_reunioes"]["Row"];

export async function listarCausas(): Promise<CausaCadastro[]> {
  const { data, error } = await supabase
    .from("lp_causas")
    .select("id, nome, ordem, ativo")
    .order("ordem");
  falhou(error);
  return data ?? [];
}

// Primeira personalização: grava a lista padrão (na ordem) para a empresa poder editar.
export async function criarCausas(nomes: string[], ordemInicial = 1) {
  if (!nomes.length) return;
  const { error } = await supabase
    .from("lp_causas")
    .insert(nomes.map((nome, k) => ({ nome: normalizarCausa(nome), ordem: ordemInicial + k })));
  falhou(error);
}
export async function renomearCausa(id: string, nome: string) {
  const { error } = await supabase.rpc("renomear_lp_causa", {
    p_id: id,
    p_nome: normalizarCausa(nome),
  });
  falhou(error);
}
export async function alterarCausa(id: string, campos: { ativo?: boolean; ordem?: number }) {
  const { error } = await supabase.from("lp_causas").update(campos).eq("id", id);
  falhou(error);
}

// Atraso da tarefa: causa, responsável e ação corretiva (quem lança avanço também pode).
export async function salvarAtraso(
  tarefaId: string,
  a: { causa?: string; responsavel?: Responsavel; acao?: string },
) {
  const campos = {
    ...(a.causa !== undefined ? { causa_nao_cumprimento: a.causa } : {}),
    ...(a.responsavel ? camposDoResponsavel(a.responsavel) : {}),
    ...(a.acao !== undefined ? { acao_corretiva: a.acao.trim() } : {}),
  };
  const { error } = await supabase.from("lp_tarefas").update(campos).eq("id", tarefaId);
  falhou(error);
  return campos;
}

export async function lerAta(empreendimentoId: string, semana: string): Promise<Ata | null> {
  const { data, error } = await supabase
    .from("lp_reunioes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .eq("semana_inicio", semana)
    .maybeSingle();
  falhou(error);
  return data;
}

export async function salvarAta(
  empreendimentoId: string,
  semana: string,
  a: { realizada_em: string; participantes: string; observacoes: string },
): Promise<Ata> {
  const { data, error } = await supabase
    .from("lp_reunioes")
    .upsert(
      { empreendimento_id: empreendimentoId, semana_inicio: semana, ...a },
      { onConflict: "empreendimento_id,semana_inicio" },
    )
    .select("*")
    .single();
  falhou(error);
  return data!;
}
