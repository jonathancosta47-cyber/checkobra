// Ordem das colunas da Gestão à Vista (por obra, só gerência): arrastar para reordenar, ou as setas
// (teclado/toque), "Salvar" e "Restaurar padrão" (volta para a ordem do sequenciamento executivo).
import { useEffect, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, GripVertical, ListOrdered } from "lucide-react";
import type { ColunaGV } from "@/lib/gestao-vista";
import { nomeFrente } from "@/lib/sequenciamento";

export function OrdemColunas({
  colunas,
  personalizada,
  onSalvar,
}: {
  colunas: ColunaGV[]; // na ordem atual (da obra ou do sequenciamento)
  personalizada: boolean;
  onSalvar: (ordem: string[]) => Promise<void>; // [] = restaurar padrão
}) {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState(colunas);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setLista(colunas), [colunas]);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const mover = (de: number, para: number) =>
    para >= 0 && para < lista.length && setLista((l) => arrayMove(l, de, para));
  const aoSoltar = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const de = lista.findIndex((c) => c.chave === e.active.id);
    const para = lista.findIndex((c) => c.chave === e.over!.id);
    mover(de, para);
  };
  const gravar = async (ordem: string[], ok: string) => {
    setOcupado(true);
    setMsg("");
    try {
      await onSalvar(ordem);
      setMsg(ok);
    } catch {
      setMsg("Não foi possível salvar. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4">
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 text-left font-extrabold text-obra-grafite"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <ListOrdered className="h-5 w-5" aria-hidden />
        Ordem das colunas da Gestão à Vista
        <span className="ml-auto text-xs font-semibold text-obra-suave">
          {personalizada ? "personalizada nesta obra" : "sequenciamento executivo"}
        </span>
      </button>
      {aberto && (
        <>
          <p className="text-sm text-obra-suave">
            Arraste (ou use as setas) para reordenar. Vale no painel, no modo TV, no PDF e no Excel
            desta obra.
          </p>
          <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
            <SortableContext
              items={lista.map((c) => c.chave)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="max-h-[50vh] space-y-1 overflow-auto">
                {lista.map((c, k) => (
                  <Item
                    key={c.chave}
                    coluna={c}
                    posicao={k}
                    total={lista.length}
                    onMover={(para) => mover(k, para)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 text-sm"
              disabled={ocupado}
              onClick={() =>
                void gravar(
                  lista.map((c) => c.chave),
                  "Ordem salva para esta obra.",
                )
              }
            >
              Salvar ordem
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 text-sm"
              disabled={ocupado}
              onClick={() => void gravar([], "Voltou para a ordem do sequenciamento executivo.")}
            >
              Restaurar padrão
            </button>
          </div>
          {msg && (
            <p role="status" className="text-sm font-semibold text-obra-ok">
              {msg}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Item({
  coluna,
  posicao,
  total,
  onMover,
}: {
  coluna: ColunaGV;
  posicao: number;
  total: number;
  onMover: (para: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: coluna.chave,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-xl border border-obra-borda bg-obra-card px-2 ${isDragging ? "opacity-60" : ""}`}
    >
      <button
        type="button"
        className="flex min-h-11 min-w-11 cursor-grab items-center justify-center text-obra-suave"
        aria-label={`Arrastar ${coluna.rotulo}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-5 w-5" aria-hidden />
      </button>
      <span className="w-6 text-right text-xs text-obra-suave">{posicao + 1}</span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-bold text-obra-grafite">{coluna.rotulo}</span>{" "}
        <span className="text-xs text-obra-suave">
          {coluna.frente ? nomeFrente(coluna.frente) : "fora da sequência"}
        </span>
      </span>
      <button
        type="button"
        className="flex min-h-11 min-w-11 items-center justify-center disabled:opacity-30"
        aria-label={`Subir ${coluna.rotulo}`}
        disabled={posicao === 0}
        onClick={() => onMover(posicao - 1)}
      >
        <ChevronUp className="h-5 w-5" aria-hidden />
      </button>
      <button
        type="button"
        className="flex min-h-11 min-w-11 items-center justify-center disabled:opacity-30"
        aria-label={`Descer ${coluna.rotulo}`}
        disabled={posicao === total - 1}
        onClick={() => onMover(posicao + 1)}
      >
        <ChevronDown className="h-5 w-5" aria-hidden />
      </button>
    </li>
  );
}
