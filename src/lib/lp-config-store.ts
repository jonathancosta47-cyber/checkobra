// Configuração do Last Planner por empreendimento: "Usar o custo do orçamento como peso".
// Ligar grava o peso (valor orçado) em cada tarefa e guarda os pesos de antes; desligar devolve.
import { supabase } from "@/integrations/supabase/client";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface ConfigLp {
  orcamento_peso_id: string | null;
  pesos_aplicados_em: string | null;
}

export async function lerConfigLp(empreendimentoId: string): Promise<ConfigLp | null> {
  const { data, error } = await supabase
    .from("lp_configuracoes")
    .select("orcamento_peso_id, pesos_aplicados_em")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  return data;
}

async function gravarPesos(pesos: { id: string; peso: number | null }[]) {
  for (let i = 0; i < pesos.length; i += 50) {
    const r = await Promise.all(
      pesos
        .slice(i, i + 50)
        .map((p) => supabase.from("lp_tarefas").update({ peso: p.peso }).eq("id", p.id)),
    );
    for (const x of r) falhou(x.error);
  }
}

// Liga (ou reaplica) o peso pelo custo. Os pesos de antes só são guardados na primeira vez,
// para reaplicar não apagar os pesos manuais originais.
export async function ligarPesoCusto(
  empreendimentoId: string,
  orcamentoId: string,
  tarefas: { id: string; peso: number | null }[],
  novos: { id: string; peso: number }[],
) {
  const { data: atual, error } = await supabase
    .from("lp_configuracoes")
    .select("orcamento_peso_id, pesos_anteriores")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  const anteriores =
    atual?.orcamento_peso_id && atual.pesos_anteriores && typeof atual.pesos_anteriores === "object"
      ? (atual.pesos_anteriores as Record<string, number | null>)
      : Object.fromEntries(tarefas.map((t) => [t.id, t.peso]));
  const { error: e2 } = await supabase.from("lp_configuracoes").upsert({
    empreendimento_id: empreendimentoId,
    orcamento_peso_id: orcamentoId,
    pesos_anteriores: anteriores,
    pesos_aplicados_em: new Date().toISOString(),
  });
  falhou(e2);
  await gravarPesos(novos);
}

// Desliga e devolve os pesos de antes (tarefas novas, criadas depois, voltam para a duração).
export async function desligarPesoCusto(empreendimentoId: string, tarefas: { id: string }[]) {
  const { data, error } = await supabase
    .from("lp_configuracoes")
    .select("pesos_anteriores")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  const anteriores = (data?.pesos_anteriores ?? {}) as Record<string, number | null>;
  await gravarPesos(tarefas.map((t) => ({ id: t.id, peso: anteriores[t.id] ?? null })));
  const { error: e2 } = await supabase.from("lp_configuracoes").upsert({
    empreendimento_id: empreendimentoId,
    orcamento_peso_id: null,
    pesos_anteriores: {},
    pesos_aplicados_em: null,
  });
  falhou(e2);
}
