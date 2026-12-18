// Detalhe do compromisso: horário, local, link, pauta, convidados com a resposta de cada um, minha
// resposta (aceitar, recusar, talvez) e, para quem organiza, editar, cancelar ou excluir. Reunião
// abre a ata.
import { useState } from "react";
import { CalendarClock, ClipboardList, Link2, MapPin, Pencil, Trash2, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { dataBr } from "@/lib/last-planner";
import { rotuloHorario } from "@/lib/agenda";
import { dataEmBrasilia, rotuloRecorrencia, lerRecorrencia } from "@/lib/tarefas";
import {
  apagarEvento,
  atualizarEvento,
  avisoDoEnvio,
  enviarConvites,
  responderConvite,
  type Equipe,
  type EventoComParticipantes,
  type Pessoa,
} from "@/lib/tarefas-store";
import { TIPOS_EVENTO } from "./NovoCompromisso";

const RESPOSTA: Record<string, { l: string; c: string }> = {
  pendente: { l: "Sem resposta", c: "bg-obra-fundo text-obra-suave" },
  aceito: { l: "Vai", c: "bg-obra-ok-fundo text-obra-ok" },
  recusado: { l: "Não vai", c: "bg-obra-nc-fundo text-obra-nc" },
  talvez: { l: "Talvez", c: "bg-obra-alerta-fundo text-obra-alerta" },
};

export function DetalheEvento({
  evento,
  ocorrencia,
  pessoas,
  equipes,
  onFechar,
  onEditar,
  onMudou,
  onAta,
}: {
  evento: EventoComParticipantes;
  ocorrencia: { inicio: string; fim: string } | null; // a repetição clicada (se for repetição)
  pessoas: Pessoa[];
  equipes: Equipe[];
  onFechar: () => void;
  onEditar: () => void;
  onMudou: () => void;
  onAta: (eventoId: string) => void;
}) {
  const perfil = usePerfil();
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const pode = evento.organizador_id === perfil.id || gerencia(perfil.papel);
  const eu = evento.participantes.find((p) => p.perfil_id === perfil.id);
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "";
  const quando = ocorrencia ?? evento;
  const dia = dataEmBrasilia(quando.inicio);
  const rec = lerRecorrencia(evento.recorrencia);

  const fazer = async (p: Promise<unknown>) => {
    setErro("");
    try {
      await p;
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-obra-grafite/40"
      role="dialog"
      aria-modal="true"
      aria-label={evento.titulo}
      onClick={(e) => e.target === e.currentTarget && onFechar()}
      onKeyDown={(e) => e.key === "Escape" && onFechar()}
    >
      <div className="flex h-full w-full max-w-md flex-col bg-obra-card shadow-obra">
        <div className="flex items-start gap-2 border-b border-obra-borda p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-obra-suave">
              {TIPOS_EVENTO.find((t) => t.v === evento.tipo)?.l ?? evento.tipo}
              {evento.cancelado && " · CANCELADO"}
            </p>
            <h2 className="break-words text-lg font-extrabold text-obra-grafite">
              {evento.titulo}
            </h2>
          </div>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          <p className="flex items-start gap-2">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
            <span>
              {dataBr(dia)} · {rotuloHorario({ ...quando, dia_inteiro: evento.dia_inteiro })}
              {rec && (
                <span className="block text-xs text-obra-suave">{rotuloRecorrencia(rec)}</span>
              )}
            </span>
          </p>
          {evento.local && (
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />{" "}
              {evento.local}
            </p>
          )}
          {evento.link && (
            <p className="flex items-start gap-2">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
              <a
                href={evento.link}
                target="_blank"
                rel="noreferrer"
                className="break-all font-bold text-obra-acao"
              >
                Entrar na videochamada
              </a>
            </p>
          )}
          <p className="text-obra-suave">Organizador: {nome(evento.organizador_id) || "—"}</p>
          {evento.pauta.trim() && (
            <div>
              <h3 className="font-extrabold text-obra-grafite">Pauta</h3>
              <p className="whitespace-pre-wrap text-obra-grafite">{evento.pauta}</p>
            </div>
          )}

          {eu && !evento.cancelado && (
            <div className="space-y-1">
              <h3 className="font-extrabold text-obra-grafite">Você vai?</h3>
              <div className="grid grid-cols-3 gap-1">
                {(["aceito", "talvez", "recusado"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={eu.resposta === r}
                    className={`min-h-11 rounded-xl border text-sm font-bold ${
                      eu.resposta === r
                        ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                        : "border-obra-borda"
                    }`}
                    onClick={() => void fazer(responderConvite(evento.id, r))}
                  >
                    {r === "aceito" ? "Vou" : r === "talvez" ? "Talvez" : "Não vou"}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <h3 className="font-extrabold text-obra-grafite">
              Convidados ({evento.participantes.length})
            </h3>
            <ul className="space-y-1">
              {evento.participantes.map((p) => {
                const r = RESPOSTA[p.resposta] ?? RESPOSTA["pendente"]!;
                const quem = p.perfil_id
                  ? nome(p.perfil_id)
                  : p.equipe_id
                    ? `Equipe ${equipes.find((e) => e.id === p.equipe_id)?.nome ?? ""}`
                    : `${p.nome} (${p.email})`;
                return (
                  <li key={p.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">{quem}</span>
                    {!p.equipe_id && (
                      <span className={`rounded-md px-1.5 text-xs font-bold ${r.c}`}>{r.l}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          {aviso && (
            <p role="status" className="obra-aviso">
              {aviso}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-obra-borda p-3">
          {evento.tipo === "reuniao" && (
            <button
              type="button"
              className="obra-btn min-h-11 flex-1 px-3 text-sm"
              onClick={() => onAta(evento.id)}
            >
              <ClipboardList className="h-4 w-4" aria-hidden /> Ata da reunião
            </button>
          )}
          {pode && (
            <>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm"
                onClick={onEditar}
              >
                <Pencil className="h-4 w-4" aria-hidden /> Editar
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm"
                onClick={() => {
                  if (
                    window.confirm(
                      evento.cancelado
                        ? "Reativar este compromisso?"
                        : "Cancelar este compromisso? Os convidados são avisados.",
                    )
                  )
                    void fazer(
                      atualizarEvento(evento.id, { cancelado: !evento.cancelado }).then(() =>
                        enviarConvites(evento.id, evento.cancelado ? "remarcado" : "cancelado")
                          .then((r) =>
                            setAviso(
                              avisoDoEnvio(
                                r,
                                evento.cancelado ? "Reativação avisada" : "Cancelamento avisado",
                              ),
                            ),
                          )
                          .catch(() => setAviso("Salvo, mas o aviso por e-mail falhou.")),
                      ),
                    );
                }}
              >
                {evento.cancelado ? "Reativar" : "Cancelar"}
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
                aria-label="Excluir compromisso"
                onClick={() => {
                  if (window.confirm("Excluir de vez este compromisso (e a ata, se houver)?"))
                    void fazer(apagarEvento(evento.id).then(onFechar));
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
