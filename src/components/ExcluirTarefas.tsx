import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { contarFvsLigadas, excluirTarefasEmLotes } from "@/lib/last-planner-store";
import { resumoExclusao, textoDoResumo, type ResumoExclusao } from "@/lib/exclusao-tarefas";

// Confirmação e execução da exclusão de várias tarefas (lista de tarefas e linha de balanço).
export function ExcluirTarefas({
  ids,
  titulo,
  avancos,
  restricoes,
  onCancelar,
  onFeito,
}: {
  ids: string[];
  titulo: string; // ex.: "8 tarefas selecionadas"
  avancos: readonly { tarefa_id: string }[];
  restricoes: readonly { tarefa_id: string }[];
  onCancelar: () => void;
  onFeito: (r: { excluidas: number; bloqueadas: number }) => void;
}) {
  const [resumo, setResumo] = useState<ResumoExclusao | null>(null);
  const [progresso, setProgresso] = useState<[number, number] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const conj = new Set(ids);
    contarFvsLigadas(ids)
      .then((n) => setResumo(resumoExclusao(conj, avancos, restricoes, n)))
      .catch(() => setErro("Não foi possível verificar as FVS ligadas."));
  }, [ids, avancos, restricoes]);

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-nc p-4"
      role="alertdialog"
      aria-label={`Excluir ${titulo}`}
    >
      <p className="flex items-center gap-2 font-extrabold text-obra-nc">
        <AlertTriangle className="h-5 w-5" aria-hidden /> Excluir {titulo}?
      </p>
      {!resumo && !erro && (
        <p className="text-sm text-obra-suave">Verificando o que está ligado…</p>
      )}
      {resumo && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-obra-grafite">
          {textoDoResumo(resumo).map((t) => (
            <li key={t}>{t}</li>
          ))}
          <li>Tarefas não têm ligação com contratos nem medições: nada bloqueia por isso.</li>
        </ul>
      )}
      {progresso && (
        <div className="space-y-1" role="status">
          <p className="text-sm text-obra-grafite">
            Excluindo {progresso[0]} de {progresso[1]}…
          </p>
          <div className="h-2.5 overflow-hidden rounded-full bg-obra-fundo">
            <div
              className="h-full rounded-full bg-obra-nc"
              style={{ width: `${(progresso[0] / Math.max(1, progresso[1])) * 100}%` }}
            />
          </div>
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn-claro"
          disabled={!!progresso}
          onClick={onCancelar}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn bg-obra-nc text-white"
          disabled={!resumo || !!progresso}
          onClick={async () => {
            setErro("");
            setProgresso([0, ids.length]);
            try {
              const r = await excluirTarefasEmLotes(ids, (f, t) => setProgresso([f, t]));
              onFeito({ excluidas: r.excluidas, bloqueadas: r.bloqueadas.length });
            } catch {
              setErro(
                "A exclusão parou no meio (verifique a internet). As já excluídas não voltam; tente de novo para as outras.",
              );
              setProgresso(null);
            }
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Excluir {ids.length}
        </button>
      </div>
    </section>
  );
}
