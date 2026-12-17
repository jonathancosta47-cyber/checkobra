// Peças visuais da Gestão de Projetos: avatar, etiqueta colorida, selo de prazo e a face do cartão.
import type { ReactNode } from "react";
import { CheckSquare, MessageSquare, Paperclip, TriangleAlert } from "lucide-react";
import {
  corEtiqueta,
  iniciais,
  rotuloPrioridade,
  rotuloTipo,
  ROTULO_PRAZO,
  statusPrazo,
  type CartaoBase,
} from "@/lib/projetos";
import { dataCurta, hojeLocal } from "@/lib/last-planner";

export interface Contexto {
  disciplinas: Map<string, { nome: string; cor: string }>;
  pessoas: Map<string, string>; // id → nome
  hoje?: string;
}

export function Avatar({ nome, pequeno = false }: { nome: string; pequeno?: boolean }) {
  return (
    <span
      title={nome}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-obra-grafite font-extrabold text-white ${
        pequeno ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs"
      }`}
    >
      <span aria-hidden>{iniciais(nome)}</span>
      <span className="sr-only">Responsável: {nome}</span>
    </span>
  );
}

export function EtiquetaCor({ nome, onRemover }: { nome: string; onRemover?: () => void }) {
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold text-white"
      style={{ backgroundColor: corEtiqueta(nome) }}
    >
      <span className="truncate">{nome}</span>
      {onRemover && (
        <button
          type="button"
          className="-mr-1 px-1"
          aria-label={`Remover etiqueta ${nome}`}
          onClick={onRemover}
        >
          ×
        </button>
      )}
    </span>
  );
}

const CLASSE_PRAZO = {
  concluido: "bg-obra-ok-fundo text-obra-ok",
  atrasado: "bg-obra-nc-fundo text-obra-nc",
  vence_hoje: "bg-obra-alerta-fundo text-obra-alerta",
  no_prazo: "bg-obra-fundo text-obra-suave",
  sem_prazo: "bg-obra-fundo text-obra-suave",
} as const;

export function SeloPrazo({
  c,
  hoje = hojeLocal(),
}: {
  c: Pick<CartaoBase, "prazo" | "concluido_em">;
  hoje?: string | undefined;
}) {
  const st = statusPrazo(c, hoje);
  if (st === "sem_prazo") return null;
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold ${CLASSE_PRAZO[st]}`}
      title={ROTULO_PRAZO[st]}
    >
      {c.prazo ? dataCurta(c.prazo) : ""}
      <span className="sr-only"> · {ROTULO_PRAZO[st]}</span>
      {st !== "no_prazo" && (
        <span aria-hidden className="ml-1">
          · {ROTULO_PRAZO[st]}
        </span>
      )}
    </span>
  );
}

const Contagem = ({ icone, n, rotulo }: { icone: ReactNode; n: string; rotulo: string }) => (
  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-obra-suave">
    {icone}
    <span aria-hidden>{n}</span>
    <span className="sr-only">
      {n} {rotulo}
    </span>
  </span>
);

export interface FaceCartao extends CartaoBase {
  checklist?: { feitos: number; total: number };
  comentarios?: number;
  anexos?: number;
}

// Conteúdo do cartão (no Kanban, na lista e no DragOverlay).
export function CartaoFace({ c, ctx }: { c: FaceCartao; ctx: Contexto }) {
  const disc = c.disciplina_id ? ctx.disciplinas.get(c.disciplina_id) : undefined;
  const resp = c.responsavel_id ? ctx.pessoas.get(c.responsavel_id) : undefined;
  const destaque = c.prioridade === "critica" || c.prioridade === "alta";
  return (
    <div className="space-y-1.5">
      {c.etiquetas.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {c.etiquetas.slice(0, 4).map((e) => (
            <EtiquetaCor key={e} nome={e} />
          ))}
        </div>
      )}
      <p className="text-sm font-bold leading-snug text-obra-grafite">{c.titulo}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {c.tipo !== "tarefa" && (
          <span className="rounded-md bg-obra-info-fundo px-1.5 py-0.5 text-[11px] font-bold text-obra-info">
            {rotuloTipo(c.tipo)}
          </span>
        )}
        {destaque && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold ${
              c.prioridade === "critica" ? "bg-obra-nc text-white" : "bg-obra-nc-fundo text-obra-nc"
            }`}
          >
            {c.prioridade === "critica" && <TriangleAlert className="h-3 w-3" aria-hidden />}
            {rotuloPrioridade(c.prioridade)}
          </span>
        )}
        {disc && (
          <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-obra-suave">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: disc.cor }}
              aria-hidden
            />
            <span className="truncate">{disc.nome}</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <SeloPrazo c={c} hoje={ctx.hoje} />
        {c.checklist && c.checklist.total > 0 && (
          <Contagem
            icone={<CheckSquare className="h-3.5 w-3.5" aria-hidden />}
            n={`${c.checklist.feitos}/${c.checklist.total}`}
            rotulo="itens do checklist feitos"
          />
        )}
        {!!c.comentarios && (
          <Contagem
            icone={<MessageSquare className="h-3.5 w-3.5" aria-hidden />}
            n={String(c.comentarios)}
            rotulo="comentários"
          />
        )}
        {!!c.anexos && (
          <Contagem
            icone={<Paperclip className="h-3.5 w-3.5" aria-hidden />}
            n={String(c.anexos)}
            rotulo="anexos"
          />
        )}
        <span className="ml-auto">{resp && <Avatar nome={resp} pequeno />}</span>
      </div>
    </div>
  );
}
