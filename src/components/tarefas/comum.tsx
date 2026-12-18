// Peças visuais de Agenda e Tarefas: selo do prazo (cor pelo status), face do cartão no Kanban e
// o contexto de nomes (pessoas e equipes).
import {
  CheckSquare,
  Lock,
  MessageSquare,
  Paperclip,
  Repeat,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Avatar, EtiquetaCor } from "@/components/projetos/comum";
import {
  concluida,
  lerRecorrencia,
  rotuloPrioridade,
  statusTarefa,
  textoPrazo,
  type Agora,
  type PrazoTarefa,
} from "@/lib/tarefas";
import type { Tarefa } from "@/lib/tarefas-store";

export interface CtxTarefas {
  pessoas: Map<string, string>; // id → nome
  equipes: Map<string, { nome: string; cor: string }>;
  agora: Agora;
}

const CLASSE: Record<string, string> = {
  atrasada: "bg-obra-nc-fundo text-obra-nc",
  vence_hoje: "bg-obra-alerta-fundo text-obra-alerta",
  esta_semana: "bg-obra-bege text-obra-grafite",
  no_prazo: "bg-obra-fundo text-obra-suave",
  concluida_no_prazo: "bg-obra-ok-fundo text-obra-ok",
  concluida_com_atraso: "bg-obra-ok-fundo text-obra-ok",
};

export function SeloPrazoTarefa({ t, agora }: { t: PrazoTarefa; agora: Agora }) {
  const s = statusTarefa(t, agora);
  if (s === "sem_prazo") return null;
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold ${CLASSE[s] ?? ""}`}
    >
      {textoPrazo(t, agora)}
    </span>
  );
}

export function FaceTarefa({ t, ctx }: { t: Tarefa; ctx: CtxTarefas }) {
  const resp = t.responsavel_id ? ctx.pessoas.get(t.responsavel_id) : undefined;
  const equipe = t.equipe_id ? ctx.equipes.get(t.equipe_id) : undefined;
  const destaque = t.prioridade === "urgente" || t.prioridade === "alta";
  const feita = concluida(statusTarefa(t, ctx.agora));
  return (
    <div className="space-y-1.5">
      {t.etiquetas.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {t.etiquetas.slice(0, 4).map((e) => (
            <EtiquetaCor key={e} nome={e} />
          ))}
        </div>
      )}
      <p
        className={`break-words text-sm font-bold leading-snug [overflow-wrap:anywhere] ${
          feita ? "text-obra-suave line-through" : "text-obra-grafite"
        }`}
      >
        {t.privada && (
          <Lock className="mr-1 inline h-3.5 w-3.5 text-obra-suave" aria-label="Privada" />
        )}
        {t.titulo}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {destaque && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold ${
              t.prioridade === "urgente" ? "bg-obra-nc text-white" : "bg-obra-nc-fundo text-obra-nc"
            }`}
          >
            {t.prioridade === "urgente" && <TriangleAlert className="h-3 w-3" aria-hidden />}
            {rotuloPrioridade(t.prioridade)}
          </span>
        )}
        {equipe && (
          <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-obra-suave">
            <Users className="h-3 w-3 shrink-0" style={{ color: equipe.cor }} aria-hidden />
            <span className="truncate">{equipe.nome}</span>
          </span>
        )}
        {lerRecorrencia(t.recorrencia) && (
          <Repeat className="h-3.5 w-3.5 text-obra-suave" aria-label="Repete" />
        )}
      </div>
      <div className="flex items-center gap-2">
        <SeloPrazoTarefa t={t} agora={ctx.agora} />
        {t.checklist.total > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-obra-suave">
            <CheckSquare className="h-3.5 w-3.5" aria-hidden />
            {t.checklist.feitos}/{t.checklist.total}
            <span className="sr-only">itens do checklist feitos</span>
          </span>
        )}
        {t.comentarios > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-obra-suave">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            {t.comentarios}
            <span className="sr-only">comentários</span>
          </span>
        )}
        {t.anexos > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-obra-suave">
            <Paperclip className="h-3.5 w-3.5" aria-hidden />
            {t.anexos}
            <span className="sr-only">anexos</span>
          </span>
        )}
        <span className="ml-auto">{resp && <Avatar nome={resp} pequeno />}</span>
      </div>
    </div>
  );
}
