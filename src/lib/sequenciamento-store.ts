// Sequenciamento da empresa no Supabase (sem linhas = padrão TH). Só admin e engenheiro gravam; o
// banco confere ciclo, antecessoras e que nenhuma atividade suma (só desativar).
import { supabase } from "@/integrations/supabase/client";
import type { Catalogo } from "./sequenciamento";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export async function lerCatalogo(): Promise<Catalogo | null> {
  const [f, a] = await Promise.all([
    supabase.from("seq_frentes").select("id, nome, descricao, por_pavimento, ordem, ativo"),
    supabase
      .from("seq_atividades")
      .select("codigo, frente, nome, ordem, depende, dias, nota, ativo")
      .limit(5000),
  ]);
  falhou(f.error);
  falhou(a.error);
  if (!(f.data ?? []).length) return null;
  return {
    frentes: (f.data ?? []).map((x) => ({
      id: x.id,
      nome: x.nome,
      descricao: x.descricao,
      porPavimento: x.por_pavimento,
      ordem: x.ordem,
      ativo: x.ativo,
    })),
    atividades: (a.data ?? []).map((x) => ({
      codigo: x.codigo,
      frente: x.frente,
      nome: x.nome,
      ordem: x.ordem,
      depende: x.depende ?? [],
      dias: x.dias,
      ...(x.nota ? { nota: x.nota } : {}),
      ativo: x.ativo,
    })),
  };
}

export async function salvarCatalogo(c: Catalogo) {
  const { error } = await supabase.rpc("salvar_sequenciamento", {
    p_frentes: c.frentes.map((f) => ({
      id: f.id,
      nome: f.nome.trim(),
      descricao: f.descricao,
      por_pavimento: f.porPavimento,
      ordem: f.ordem,
      ativo: f.ativo,
    })),
    p_atividades: c.atividades.map((a) => ({
      codigo: a.codigo,
      frente: a.frente,
      nome: a.nome.trim(),
      ordem: a.ordem,
      depende: a.depende,
      dias: a.dias,
      nota: a.nota ?? "",
      ativo: a.ativo,
    })),
  });
  falhou(error);
}
