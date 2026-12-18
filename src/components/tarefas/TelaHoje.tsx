// Aba "Hoje" (início do módulo): meus compromissos do dia, tarefas atrasadas, vencendo hoje e
// nesta semana, pendências na caixa de entrada e reuniões com ata pendente; botões grandes
// "+ Tarefa", "+ Pendência" e "+ Compromisso".
import { useCallback, useEffect, useState } from "react";
import {
  CalendarPlus,
  ClipboardList,
  FileDown,
  Inbox,
  ListPlus,
  MapPin,
  Settings,
  Users,
} from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { dataEmBrasilia, separarHoje } from "@/lib/tarefas";
import {
  eventosComParticipantes,
  listarPendencias,
  minhasTarefas,
  reunioesSemAta,
  type EventoComParticipantes,
  type EventoRow,
  type PendenciaRow,
  type TarefaComLocal,
} from "@/lib/tarefas-store";
import { FaceTarefa, type CtxTarefas } from "./comum";

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function TelaHoje({
  emp,
  ctx,
  versao,
  onNovaTarefa,
  onNovaPendencia,
  onNovoCompromisso,
  onAbrirTarefa,
  onIrPara,
  onPdfSemana,
  onPreferencias,
}: {
  emp: Empreendimento;
  ctx: CtxTarefas;
  versao: number; // muda quando algo foi criado (recarrega)
  onNovaTarefa: () => void;
  onNovaPendencia: () => void;
  onNovoCompromisso: () => void;
  onAbrirTarefa: (id: string) => void;
  onIrPara: (aba: "pendencias" | "reunioes" | "agenda") => void;
  onPdfSemana: () => void;
  onPreferencias: () => void;
}) {
  const perfil = usePerfil();
  const [tarefas, setTarefas] = useState<TarefaComLocal[] | null>(null);
  const [eventos, setEventos] = useState<EventoComParticipantes[]>([]);
  const [pendencias, setPendencias] = useState<PendenciaRow[]>([]);
  const [reunioes, setReunioes] = useState<EventoRow[]>([]);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const ini = new Date(`${ctx.agora.data}T00:00:00`).toISOString();
    const fim = new Date(`${ctx.agora.data}T23:59:59`).toISOString();
    try {
      const [t, e, p, r] = await Promise.all([
        minhasTarefas(perfil.id),
        eventosComParticipantes(ini, fim),
        listarPendencias(),
        reunioesSemAta().catch(() => []),
      ]);
      setTarefas(t);
      setEventos(
        e.filter(
          (x) =>
            x.organizador_id === perfil.id ||
            x.participantes.some((p) => p.perfil_id === perfil.id) ||
            x.empreendimento_id === emp.id,
        ),
      );
      setPendencias(p.filter((x) => x.status === "caixa"));
      setReunioes(
        r.filter((x) => x.organizador_id === perfil.id || x.empreendimento_id === emp.id),
      );
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível carregar.");
    }
  }, [ctx.agora.data, perfil.id, emp.id]);
  useEffect(() => {
    void carregar();
  }, [carregar, versao]);

  const grupos = separarHoje(tarefas ?? [], ctx.agora);
  const botao =
    "obra-card flex min-h-20 flex-col items-center justify-center gap-1 p-3 text-center font-extrabold text-obra-grafite transition active:scale-[0.98]";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={botao} onClick={onNovaTarefa}>
          <ListPlus className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
          <span className="text-sm">+ Tarefa</span>
        </button>
        <button type="button" className={botao} onClick={onNovaPendencia}>
          <Inbox className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
          <span className="text-sm">+ Pendência</span>
        </button>
        <button type="button" className={botao} onClick={onNovoCompromisso}>
          <CalendarPlus className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
          <span className="text-sm">+ Compromisso</span>
        </button>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={() => onIrPara("agenda")}
        >
          Ver a agenda
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={onPdfSemana}
        >
          <FileDown className="h-4 w-4" aria-hidden /> PDF da semana
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={onPreferencias}
        >
          <Settings className="h-4 w-4" aria-hidden /> Preferências
        </button>
      </div>

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      <Bloco titulo="Compromissos de hoje" vazio="Nada na agenda hoje." n={eventos.length}>
        <ul className="divide-y divide-obra-borda">
          {eventos.map((e) => (
            <li key={e.id} className="flex items-start gap-3 py-2">
              <span className="w-14 shrink-0 text-sm font-extrabold text-obra-marca">
                {e.dia_inteiro ? "Dia" : hora(e.inicio)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold text-obra-grafite">{e.titulo}</span>
                <span className="flex flex-wrap gap-x-3 text-xs text-obra-suave">
                  {!e.dia_inteiro && <span>até {hora(e.fim)}</span>}
                  {e.local && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" aria-hidden /> {e.local}
                    </span>
                  )}
                  {e.participantes.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" aria-hidden /> {e.participantes.length + 1}
                    </span>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Bloco>

      {tarefas === null ? (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      ) : (
        <>
          <ListaTarefas
            titulo="Atrasadas"
            tom="nc"
            tarefas={grupos.atrasadas}
            ctx={ctx}
            onAbrir={onAbrirTarefa}
          />
          <ListaTarefas
            titulo="Vencem hoje"
            tarefas={grupos.hoje}
            ctx={ctx}
            onAbrir={onAbrirTarefa}
          />
          <ListaTarefas
            titulo="Nesta semana"
            tarefas={grupos.semana}
            ctx={ctx}
            onAbrir={onAbrirTarefa}
          />
          {!grupos.atrasadas.length && !grupos.hoje.length && !grupos.semana.length && (
            <p className="obra-card p-4 text-center text-sm text-obra-suave">
              Nenhuma tarefa sua vencendo nesta semana.
            </p>
          )}
        </>
      )}

      <Bloco
        titulo="Pendências na caixa de entrada"
        vazio="Caixa de entrada vazia."
        n={pendencias.length}
        acao={
          pendencias.length
            ? { rotulo: "Fazer a triagem", fazer: () => onIrPara("pendencias") }
            : undefined
        }
      >
        <ul className="space-y-1 text-sm text-obra-grafite">
          {pendencias.slice(0, 5).map((p) => (
            <li key={p.id} className="truncate">
              • {p.texto || (p.foto_path ? "Foto" : "Áudio")}
            </li>
          ))}
        </ul>
      </Bloco>

      {reunioes.length > 0 && (
        <Bloco
          titulo="Reuniões com ata pendente"
          vazio=""
          n={reunioes.length}
          acao={{ rotulo: "Ver reuniões", fazer: () => onIrPara("reunioes") }}
        >
          <ul className="space-y-1 text-sm text-obra-grafite">
            {reunioes.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{r.titulo}</span>
                <span className="text-xs text-obra-suave">
                  {dataEmBrasilia(r.inicio).slice(8, 10)}/{dataEmBrasilia(r.inicio).slice(5, 7)}
                </span>
              </li>
            ))}
          </ul>
        </Bloco>
      )}
    </div>
  );
}

function Bloco({
  titulo,
  vazio,
  n,
  acao,
  children,
}: {
  titulo: string;
  vazio: string;
  n: number;
  acao?: { rotulo: string; fazer: () => void } | undefined;
  children: React.ReactNode;
}) {
  return (
    <section className="obra-card space-y-2 p-3" aria-label={titulo}>
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-extrabold text-obra-grafite">
          {titulo} <span className="text-sm font-semibold text-obra-suave">({n})</span>
        </h2>
        {acao && (
          <button type="button" className="text-sm font-bold text-obra-acao" onClick={acao.fazer}>
            {acao.rotulo}
          </button>
        )}
      </div>
      {n ? children : vazio ? <p className="text-sm text-obra-suave">{vazio}</p> : null}
    </section>
  );
}

function ListaTarefas({
  titulo,
  tom,
  tarefas,
  ctx,
  onAbrir,
}: {
  titulo: string;
  tom?: "nc";
  tarefas: TarefaComLocal[];
  ctx: CtxTarefas;
  onAbrir: (id: string) => void;
}) {
  if (!tarefas.length) return null;
  return (
    <section className="space-y-2" aria-label={titulo}>
      <h2 className={`px-1 font-extrabold ${tom === "nc" ? "text-obra-nc" : "text-obra-grafite"}`}>
        {titulo} <span className="text-sm font-semibold text-obra-suave">({tarefas.length})</span>
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {tarefas.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className="obra-card block w-full p-3 text-left"
              onClick={() => onAbrir(t.id)}
            >
              <FaceTarefa t={t} ctx={ctx} />
              <span className="mt-1 block truncate text-[11px] text-obra-suave">
                {t.quadro} · {t.lista}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
