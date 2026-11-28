// Acesso ao Supabase para a importação de cronograma: grava as tarefas em lotes,
// registra a importação e desfaz (apaga as tarefas daquela importação).
import { supabase } from "@/integrations/supabase/client";
import { emLotes, type Formato } from "./importar-cronograma";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface Importacao {
  id: string;
  arquivo: string;
  formato: string;
  total: number;
  importadas: number;
  created_at: string;
}

export interface TarefaImportada {
  agrupador: string;
  pacote: string;
  nome: string;
  inicio: string;
  termino: string;
  executado: number;
  peso: number | null;
  localId: string | null;
  empreiteiroId: string | null;
  codigoSequencia: string;
  concluidaEm: string | null;
}

export async function listarImportacoes(empreendimentoId: string): Promise<Importacao[]> {
  const { data, error } = await supabase
    .from("lp_importacoes")
    .select("id, arquivo, formato, total, importadas, created_at")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at", { ascending: false })
    .limit(20);
  falhou(error);
  return data ?? [];
}

// Modo "Substituir": apaga só as tarefas que vieram de importações deste empreendimento
// (nunca as criadas à mão ou pelo sequenciamento) e os registros dessas importações.
export async function apagarImportadas(empreendimentoId: string) {
  const { error } = await supabase
    .from("lp_tarefas")
    .delete()
    .eq("empreendimento_id", empreendimentoId)
    .eq("origem", "importacao");
  falhou(error);
  const { error: e2 } = await supabase
    .from("lp_importacoes")
    .delete()
    .eq("empreendimento_id", empreendimentoId);
  falhou(e2);
}

// Registra a importação e grava as tarefas em lotes de no máximo 500.
// Se um lote falhar, para ali: o que já entrou fica ligado à importação (dá para desfazer).
export async function importarTarefas(p: {
  empreendimentoId: string;
  arquivo: string;
  formato: Formato;
  total: number;
  tarefas: TarefaImportada[];
  aoAvancar?: (gravadas: number) => void;
}): Promise<{ importacaoId: string; importadas: number; erro: string | null }> {
  const { data: imp, error } = await supabase
    .from("lp_importacoes")
    .insert({
      empreendimento_id: p.empreendimentoId,
      arquivo: p.arquivo.slice(0, 200),
      formato: p.formato,
      total: p.total,
    })
    .select("id")
    .single();
  falhou(error);
  const importacaoId = imp!.id;
  let importadas = 0;
  let erro: string | null = null;
  for (const lote of emLotes(p.tarefas, 500)) {
    const { error: e } = await supabase.from("lp_tarefas").insert(
      lote.map((t) => ({
        empreendimento_id: p.empreendimentoId,
        agrupador: t.agrupador.trim(),
        pacote: t.pacote.trim(),
        nome: t.nome.trim(),
        inicio: t.inicio,
        termino: t.termino,
        executado: t.executado,
        concluida_em: t.concluidaEm,
        peso: t.peso,
        local_id: t.localId,
        empreiteiro_id: t.empreiteiroId,
        codigo_sequencia: t.codigoSequencia,
        origem: "importacao",
        importacao_id: importacaoId,
      })),
    );
    if (e) {
      erro = e.message;
      break;
    }
    importadas += lote.length;
    p.aoAvancar?.(importadas);
  }
  const { error: e3 } = await supabase
    .from("lp_importacoes")
    .update({ importadas })
    .eq("id", importacaoId);
  falhou(e3);
  return { importacaoId, importadas, erro };
}

// "Desfazer esta importação": apaga as tarefas dela e o registro.
export async function desfazerImportacao(importacaoId: string): Promise<number> {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .delete()
    .eq("importacao_id", importacaoId)
    .select("id");
  falhou(error);
  const { error: e2 } = await supabase.from("lp_importacoes").delete().eq("id", importacaoId);
  falhou(e2);
  return (data ?? []).length;
}
