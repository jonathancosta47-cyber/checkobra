// Tarefas do Prazo para escolher na saída e na requisição (as da semana primeiro).
import { useEffect, useState } from "react";
import { carregarPlanejamento } from "@/lib/last-planner-store";
import { fimDaSemana, inicioDaSemana, type Tarefa } from "@/lib/last-planner";

export function useTarefasDaObra(empreendimentoId: string | null) {
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  useEffect(() => {
    if (!empreendimentoId) return;
    carregarPlanejamento(empreendimentoId)
      .then((p) => setTarefas(p.tarefas))
      .catch(() => undefined);
  }, [empreendimentoId]);
  return tarefas;
}

// as da semana primeiro (em andamento), depois as outras não concluídas
export function ordenarTarefas(tarefas: Tarefa[], hoje: string) {
  const ini = inicioDaSemana(hoje);
  const fim = fimDaSemana(hoje);
  const daSemana = (t: Tarefa) => t.inicio <= fim && t.termino >= ini;
  return tarefas
    .filter((t) => Number(t.executado) < 100)
    .sort(
      (a, b) =>
        Number(daSemana(b)) - Number(daSemana(a)) ||
        a.inicio.localeCompare(b.inicio) ||
        a.nome.localeCompare(b.nome),
    )
    .map((t) => ({ t, semana: daSemana(t) }));
}
