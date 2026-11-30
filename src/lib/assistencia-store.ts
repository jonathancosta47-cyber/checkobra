// Acesso ao Supabase da AT — Assistência Técnica. O banco confere o fluxo de status, as
// permissões (RLS) e grava a linha do tempo das mudanças de status.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { SISTEMAS_SUGERIDOS, SLA_SUGERIDO, type Prioridade, type RegraSla } from "./assistencia";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

type Tabelas = Database["public"]["Tables"];
export type SistemaAt = Tabelas["at_sistemas"]["Row"];

// ───────────── configuração: sistemas e prazos de garantia ─────────────

export async function listarSistemas(): Promise<SistemaAt[]> {
  const { data, error } = await supabase
    .from("at_sistemas")
    .select("*")
    .order("ordem")
    .order("nome");
  falhou(error);
  return data ?? [];
}

// Carrega as sugestões iniciais (só as que a empresa ainda não tem, pelo nome).
export async function usarSistemasSugeridos(existentes: SistemaAt[]) {
  const nomes = new Set(existentes.map((s) => s.nome.trim().toLowerCase()));
  const novos = SISTEMAS_SUGERIDOS.filter((s) => !nomes.has(s.nome.toLowerCase())).map((s, k) => ({
    nome: s.nome,
    prazo_anos: s.prazoAnos,
    codigos_sequencia: s.codigos,
    ordem: existentes.length + k,
    revisado: false,
  }));
  if (!novos.length) return 0;
  const { error } = await supabase.from("at_sistemas").insert(novos);
  falhou(error);
  return novos.length;
}

export async function salvarSistema(
  s: Pick<SistemaAt, "nome" | "prazo_anos" | "codigos_sequencia" | "ativo"> & {
    id?: string;
    ordem?: number;
  },
) {
  // salvar pela tela = revisado pela empresa
  const campos = { ...s, nome: s.nome.trim(), revisado: true };
  const { error } = s.id
    ? await supabase.from("at_sistemas").update(campos).eq("id", s.id)
    : await supabase.from("at_sistemas").insert(campos);
  falhou(error);
}

export async function apagarSistema(id: string) {
  const { error } = await supabase.from("at_sistemas").delete().eq("id", id);
  falhou(error);
}

// ───────────── configuração: SLA ─────────────

// Regras da empresa; para as prioridades sem regra, a sugestão (marcada como não salva).
export async function lerSla(): Promise<{ regras: RegraSla[]; salvas: Prioridade[] }> {
  const { data, error } = await supabase
    .from("at_sla")
    .select("prioridade, atendimento_valor, atendimento_unidade, solucao_valor, solucao_unidade");
  falhou(error);
  const salvas = (data ?? []) as RegraSla[];
  return {
    regras: SLA_SUGERIDO.map((s) => salvas.find((r) => r.prioridade === s.prioridade) ?? s),
    salvas: salvas.map((r) => r.prioridade),
  };
}

export async function salvarSla(regras: RegraSla[], empresaId: string) {
  const { error } = await supabase.from("at_sla").upsert(
    regras.map((r) => ({ ...r, empresa_id: empresaId })),
    { onConflict: "empresa_id,prioridade" },
  );
  falhou(error);
}
