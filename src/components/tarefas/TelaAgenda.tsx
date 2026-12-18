// Aba Agenda: visões dia, semana, mês e lista (a lista é a padrão no celular); agenda minha, da
// equipe ou da obra; arrastar para remarcar (no computador: na semana/dia muda dia e hora, no mês
// muda o dia); prazos das tarefas na agenda (liga/desliga, fica nas preferências).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, rotuloMes, somarDias } from "@/lib/last-planner";
import {
  diasDaVisao,
  dispor,
  doDia,
  horaDaGrade,
  horaEmBrasilia,
  instante,
  ocorrencias,
  remarcar,
  rotuloHorario,
  type Ocorrencia,
} from "@/lib/agenda";
import { dataEmBrasilia } from "@/lib/tarefas";
import {
  atualizarEvento,
  eventosDaAgenda,
  lerPreferencias,
  prazosNoPeriodo,
  salvarPreferencias,
  type Equipe,
  type EventoComParticipantes,
  type Pessoa,
  type TarefaRow,
} from "@/lib/tarefas-store";
import type { CtxTarefas } from "./comum";
import { DetalheEvento } from "./DetalheEvento";
import { FormEvento } from "./FormEvento";

type Visao = "dia" | "semana" | "mes" | "lista";
type Escopo = "minha" | "obra" | string; // string = id da equipe
const HORA_PX = 44;
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const COR_TIPO: Record<string, string> = {
  reuniao: "bg-obra-marca text-obra-dourado-claro",
  compromisso: "bg-obra-acao text-white",
  visita: "bg-obra-info text-white",
  vistoria: "bg-obra-dourado text-obra-grafite",
  prazo: "bg-obra-nc text-white",
  lembrete: "bg-obra-grafite text-white",
};

export function TelaAgenda({
  emp,
  pessoas,
  equipes,
  ctx,
  eventoAberto,
  onAbrirEvento,
  onAbrirTarefa,
  onAta,
}: {
  emp: Empreendimento;
  pessoas: Pessoa[];
  equipes: Equipe[];
  ctx: CtxTarefas;
  eventoAberto: string | null;
  onAbrirEvento: (id: string | null) => void;
  onAbrirTarefa: (id: string) => void;
  onAta: (eventoId: string) => void;
}) {
  const perfil = usePerfil();
  const celular =
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches;
  const [visao, setVisao] = useState<Visao>(celular ? "lista" : "semana");
  const [ref, setRef] = useState(ctx.agora.data);
  const [escopo, setEscopo] = useState<Escopo>("minha");
  const [comPrazos, setComPrazos] = useState(true);
  const [eventos, setEventos] = useState<EventoComParticipantes[] | null>(null);
  const [prazos, setPrazos] = useState<TarefaRow[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [form, setForm] = useState<EventoComParticipantes | "novo" | null>(null);
  const [clicada, setClicada] = useState<{ inicio: string; fim: string } | null>(null);

  useEffect(() => {
    void lerPreferencias()
      .then((p) => p && setComPrazos(p.agenda_mostra_prazos))
      .catch(() => undefined);
  }, []);

  const dias = useMemo(
    () =>
      visao === "lista"
        ? Array.from({ length: 14 }, (_, i) => somarDias(ref, i))
        : diasDaVisao(visao, ref),
    [visao, ref],
  );
  const de = dias[0]!;
  const ate = dias.at(-1)!;
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [e, p] = await Promise.all([
        eventosDaAgenda(instante(de, "00:00"), instante(ate, "23:59")),
        comPrazos ? prazosNoPeriodo(de, ate) : Promise.resolve([]),
      ]);
      setEventos(e);
      setPrazos(p);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível carregar a agenda.");
    }
  }, [de, ate, comPrazos]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  // escopo: minha (organizo, fui convidado eu ou minha equipe), da obra, de uma equipe
  const minhasEquipes = useMemo(
    () =>
      equipes
        .filter((e) => e.membros.includes(perfil.id) || e.lider_id === perfil.id)
        .map((e) => e.id),
    [equipes, perfil.id],
  );
  const doEscopo = useMemo(() => {
    const lista = eventos ?? [];
    if (escopo === "obra") return lista.filter((e) => e.empreendimento_id === emp.id);
    if (escopo === "minha")
      return lista.filter(
        (e) =>
          e.organizador_id === perfil.id ||
          e.participantes.some(
            (p) =>
              p.perfil_id === perfil.id || (p.equipe_id && minhasEquipes.includes(p.equipe_id)),
          ),
      );
    const eq = equipes.find((x) => x.id === escopo);
    const membros = new Set(eq?.membros ?? []);
    return lista.filter(
      (e) =>
        (e.organizador_id && membros.has(e.organizador_id)) ||
        e.participantes.some(
          (p) => p.equipe_id === escopo || (p.perfil_id && membros.has(p.perfil_id)),
        ),
    );
  }, [eventos, escopo, emp.id, perfil.id, minhasEquipes, equipes]);
  const occ = useMemo(() => ocorrencias(doEscopo, de, ate), [doEscopo, de, ate]);
  const prazosDoEscopo = useMemo(() => {
    if (escopo === "minha") return prazos.filter((t) => t.responsavel_id === perfil.id);
    if (escopo === "obra") return prazos.filter((t) => t.empreendimento_id === emp.id);
    return prazos.filter((t) => t.equipe_id === escopo);
  }, [prazos, escopo, perfil.id, emp.id]);

  const aberto = eventoAberto ? (eventos ?? []).find((e) => e.id === eventoAberto) : null;
  const pode = (e: EventoComParticipantes) =>
    e.organizador_id === perfil.id || gerencia(perfil.papel);
  const abrir = (o: Ocorrencia<EventoComParticipantes>) => {
    setClicada(o.repeticao ? { inicio: o.inicio, fim: o.fim } : null);
    onAbrirEvento(o.evento.id);
  };

  // arrastar para remarcar (só o evento original, não as repetições)
  const soltar = async (id: string, dia: string, hora?: string) => {
    const e = (eventos ?? []).find((x) => x.id === id);
    if (!e || !pode(e)) return;
    const novo = remarcar(e, dia, hora);
    if (novo.inicio === e.inicio) return;
    setEventos((l) => (l ? l.map((x) => (x.id === id ? { ...x, ...novo } : x)) : l));
    try {
      await atualizarEvento(id, novo);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível remarcar.");
      await carregar();
    }
  };

  const andar = (n: number) =>
    setRef(
      visao === "dia"
        ? somarDias(ref, n)
        : visao === "mes"
          ? `${somarDias(`${ref.slice(0, 7)}-15`, n * 30).slice(0, 7)}-01`
          : somarDias(ref, n * (visao === "lista" ? 14 : 7)),
    );
  const titulo =
    visao === "mes"
      ? rotuloMes(ref)
      : visao === "dia"
        ? dataBr(ref)
        : `${dataBr(de).slice(0, 5)} a ${dataBr(ate)}`;

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Pilulas
            label="Visão da agenda"
            opcoes={[
              { v: "dia" as const, l: "Dia" },
              { v: "semana" as const, l: "Semana" },
              { v: "mes" as const, l: "Mês" },
              { v: "lista" as const, l: "Lista" },
            ]}
            valor={visao}
            onChange={setVisao}
          />
          <button
            type="button"
            className="obra-btn ml-auto min-h-11 px-3 text-sm"
            onClick={() => setForm("novo")}
          >
            <CalendarPlus className="h-4 w-4" aria-hidden /> Compromisso
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Anterior"
            onClick={() => andar(-1)}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            onClick={() => setRef(ctx.agora.data)}
          >
            Hoje
          </button>
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Próximo"
            onClick={() => andar(1)}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          <h2 className="flex-1 font-extrabold capitalize text-obra-grafite">{titulo}</h2>
          <select
            className="obra-input w-auto"
            aria-label="De quem é a agenda"
            value={escopo}
            onChange={(e) => setEscopo(e.target.value)}
          >
            <option value="minha">Minha agenda</option>
            <option value="obra">Agenda da obra</option>
            {equipes
              .filter((e) => e.ativo)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  Equipe {e.nome}
                </option>
              ))}
          </select>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={comPrazos}
              onChange={(e) => {
                setComPrazos(e.target.checked);
                void salvarPreferencias(perfil.id, {
                  agenda_mostra_prazos: e.target.checked,
                }).catch(() => undefined);
              }}
            />
            Prazos das tarefas
          </label>
        </div>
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
      {eventos === null && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}

      {eventos && (visao === "semana" || visao === "dia") && (
        <Grade
          dias={dias}
          occ={occ}
          prazos={prazosDoEscopo}
          hoje={ctx.agora.data}
          podeArrastar={(e) => pode(e)}
          onAbrir={abrir}
          onAbrirTarefa={onAbrirTarefa}
          onSoltar={(id, dia, hora) => void soltar(id, dia, hora)}
        />
      )}
      {eventos && visao === "mes" && (
        <Mes
          dias={dias}
          ref={ref}
          occ={occ}
          prazos={prazosDoEscopo}
          hoje={ctx.agora.data}
          podeArrastar={(e) => pode(e)}
          onAbrir={abrir}
          onAbrirTarefa={onAbrirTarefa}
          onSoltar={(id, dia) => void soltar(id, dia)}
        />
      )}
      {eventos && visao === "lista" && (
        <Lista
          dias={dias}
          occ={occ}
          prazos={prazosDoEscopo}
          onAbrir={abrir}
          onAbrirTarefa={onAbrirTarefa}
        />
      )}

      {aberto && !form && (
        <DetalheEvento
          key={aberto.id}
          evento={aberto}
          ocorrencia={clicada}
          pessoas={pessoas}
          equipes={equipes}
          onFechar={() => onAbrirEvento(null)}
          onEditar={() => setForm(aberto)}
          onMudou={() => void carregar()}
          onAta={onAta}
        />
      )}
      {form && (
        <FormEvento
          emp={emp}
          evento={form === "novo" ? null : form}
          pessoas={pessoas}
          equipes={equipes}
          eu={perfil.id}
          hoje={ref}
          onCancelar={() => setForm(null)}
          onSalvo={(e, msg) => {
            setForm(null);
            setAviso(msg ?? "");
            void carregar().then(() => onAbrirEvento(e.id));
          }}
        />
      )}
    </div>
  );
}

function ChipPrazo({ t, onAbrir }: { t: TarefaRow; onAbrir: (id: string) => void }) {
  return (
    <button
      type="button"
      className="flex w-full items-center gap-1 truncate rounded border border-dashed border-obra-nc px-1 text-left text-[11px] font-bold text-obra-nc"
      title={`Prazo da tarefa: ${t.titulo}`}
      onClick={() => onAbrir(t.id)}
    >
      <ListChecks className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">{t.titulo}</span>
    </button>
  );
}

// ───────────── dia e semana: grade de horas ─────────────

function Grade({
  dias,
  occ,
  prazos,
  hoje,
  podeArrastar,
  onAbrir,
  onAbrirTarefa,
  onSoltar,
}: {
  dias: string[];
  occ: Ocorrencia<EventoComParticipantes>[];
  prazos: TarefaRow[];
  hoje: string;
  podeArrastar: (e: EventoComParticipantes) => boolean;
  onAbrir: (o: Ocorrencia<EventoComParticipantes>) => void;
  onAbrirTarefa: (id: string) => void;
  onSoltar: (id: string, dia: string, hora: string) => void;
}) {
  const rolagem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rolagem.current) rolagem.current.scrollTop = 7 * HORA_PX;
  }, []);
  const colunas = `3rem repeat(${dias.length}, minmax(0, 1fr))`;
  return (
    <div className="obra-card overflow-hidden">
      <div
        className="grid border-b border-obra-borda text-center text-xs"
        style={{ gridTemplateColumns: colunas }}
      >
        <span />
        {dias.map((d, i) => (
          <div
            key={d}
            className={`p-1 ${d === hoje ? "bg-obra-destaque-fundo font-extrabold" : ""}`}
          >
            <span className="block text-obra-suave">{DIAS[i % 7]}</span>
            <span className="block font-bold text-obra-grafite">{d.slice(8, 10)}</span>
          </div>
        ))}
      </div>
      {/* dia inteiro e prazos */}
      <div className="grid border-b border-obra-borda" style={{ gridTemplateColumns: colunas }}>
        <span className="p-1 text-[10px] text-obra-suave">dia</span>
        {dias.map((d) => (
          <div key={d} className="min-h-6 space-y-0.5 p-0.5">
            {doDia(occ, d)
              .filter((o) => o.evento.dia_inteiro)
              .map((o) => (
                <button
                  key={o.chave}
                  type="button"
                  className={`block w-full truncate rounded px-1 text-left text-[11px] font-bold ${COR_TIPO[o.evento.tipo] ?? COR_TIPO["compromisso"]}`}
                  onClick={() => onAbrir(o)}
                >
                  {o.evento.titulo}
                </button>
              ))}
            {prazos
              .filter((t) => t.prazo === d)
              .map((t) => (
                <ChipPrazo key={t.id} t={t} onAbrir={onAbrirTarefa} />
              ))}
          </div>
        ))}
      </div>
      <div ref={rolagem} className="relative max-h-[60vh] overflow-y-auto">
        <div className="grid" style={{ gridTemplateColumns: colunas }}>
          <div>
            {Array.from({ length: 24 }, (_, h) => (
              <div
                key={h}
                className="pr-1 text-right text-[10px] text-obra-suave"
                style={{ height: HORA_PX }}
              >
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>
          {dias.map((d) => (
            <div
              key={d}
              className="relative border-l border-obra-borda"
              style={{
                height: 24 * HORA_PX,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HORA_PX - 1}px, var(--obra-borda) ${HORA_PX - 1}px, var(--obra-borda) ${HORA_PX}px)`,
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/x-checkobra-evento");
                if (!id) return;
                const r = e.currentTarget.getBoundingClientRect();
                const desloc = Number(e.dataTransfer.getData("text/x-checkobra-desloc") || 0);
                const minutos = ((e.clientY - r.top - desloc) / HORA_PX) * 60;
                if (Number.isFinite(minutos)) onSoltar(id, d, horaDaGrade(minutos));
              }}
            >
              {dispor(occ, d).map((o) => {
                const arrasta = !o.repeticao && podeArrastar(o.evento);
                return (
                  <button
                    key={o.chave}
                    type="button"
                    draggable={arrasta}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/x-checkobra-evento", o.evento.id);
                      e.dataTransfer.setData(
                        "text/x-checkobra-desloc",
                        String(e.clientY - e.currentTarget.getBoundingClientRect().top),
                      );
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className={`absolute overflow-hidden rounded-md px-1 text-left text-[11px] leading-tight shadow-obra ${
                      COR_TIPO[o.evento.tipo] ?? COR_TIPO["compromisso"]
                    } ${arrasta ? "cursor-grab active:cursor-grabbing" : ""}`}
                    style={{
                      top: (o.de / 60) * HORA_PX,
                      height: Math.max(18, ((o.ate - o.de) / 60) * HORA_PX - 2),
                      left: `calc(${(o.coluna / o.colunas) * 100}% + 2px)`,
                      width: `calc(${100 / o.colunas}% - 4px)`,
                    }}
                    title={`${o.evento.titulo} · ${rotuloHorario({ ...o, dia_inteiro: false })}`}
                    onClick={() => onAbrir(o)}
                  >
                    <span className="block font-bold">{horaEmBrasilia(o.inicio)}</span>
                    <span className="block break-words">{o.evento.titulo}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="hidden p-2 text-xs text-obra-suave md:block">
        Arraste um compromisso para outro dia ou horário para remarcar (os convidados são avisados).
      </p>
    </div>
  );
}

// ───────────── mês ─────────────

function Mes({
  dias,
  ref,
  occ,
  prazos,
  hoje,
  podeArrastar,
  onAbrir,
  onAbrirTarefa,
  onSoltar,
}: {
  dias: string[];
  ref: string;
  occ: Ocorrencia<EventoComParticipantes>[];
  prazos: TarefaRow[];
  hoje: string;
  podeArrastar: (e: EventoComParticipantes) => boolean;
  onAbrir: (o: Ocorrencia<EventoComParticipantes>) => void;
  onAbrirTarefa: (id: string) => void;
  onSoltar: (id: string, dia: string) => void;
}) {
  return (
    <div className="obra-card space-y-1 p-2">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-obra-suave">
        {DIAS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dias.map((d) => {
          const doDiaOcc = occ.filter((o) => dataEmBrasilia(o.inicio) === d);
          const ps = prazos.filter((t) => t.prazo === d);
          const itens = doDiaOcc.length + ps.length;
          return (
            <div
              key={d}
              className={`min-h-24 space-y-0.5 rounded-lg border p-1 ${
                d.slice(0, 7) === ref.slice(0, 7)
                  ? "border-obra-borda"
                  : "border-transparent opacity-40"
              } ${d === hoje ? "ring-2 ring-obra-laranja" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/x-checkobra-evento");
                if (id) onSoltar(id, d);
              }}
            >
              <span className="block text-[11px] font-bold text-obra-suave">
                {Number(d.slice(8))}
              </span>
              {doDiaOcc.slice(0, 3).map((o) => {
                const arrasta = !o.repeticao && podeArrastar(o.evento);
                return (
                  <button
                    key={o.chave}
                    type="button"
                    draggable={arrasta}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/x-checkobra-evento", o.evento.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className={`block w-full truncate rounded px-1 text-left text-[10px] font-bold ${
                      COR_TIPO[o.evento.tipo] ?? COR_TIPO["compromisso"]
                    }`}
                    title={o.evento.titulo}
                    onClick={() => onAbrir(o)}
                  >
                    {o.evento.dia_inteiro ? "" : `${horaEmBrasilia(o.inicio)} `}
                    {o.evento.titulo}
                  </button>
                );
              })}
              {ps.slice(0, Math.max(0, 3 - doDiaOcc.length)).map((t) => (
                <ChipPrazo key={t.id} t={t} onAbrir={onAbrirTarefa} />
              ))}
              {itens > 3 && <span className="block text-[10px] text-obra-suave">+{itens - 3}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───────────── lista (celular) ─────────────

function Lista({
  dias,
  occ,
  prazos,
  onAbrir,
  onAbrirTarefa,
}: {
  dias: string[];
  occ: Ocorrencia<EventoComParticipantes>[];
  prazos: TarefaRow[];
  onAbrir: (o: Ocorrencia<EventoComParticipantes>) => void;
  onAbrirTarefa: (id: string) => void;
}) {
  const comAlgo = dias.filter((d) => doDia(occ, d).length || prazos.some((t) => t.prazo === d));
  if (!comAlgo.length)
    return (
      <p className="obra-card p-4 text-center text-sm text-obra-suave">
        Nada na agenda nestes 14 dias.
      </p>
    );
  return (
    <div className="space-y-3">
      {comAlgo.map((d) => (
        <section key={d} className="obra-card space-y-1 p-3" aria-label={dataBr(d)}>
          <h3 className="font-extrabold capitalize text-obra-grafite">
            {new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", {
              weekday: "long",
              timeZone: "UTC",
            })}
            , {dataBr(d)}
          </h3>
          <ul className="divide-y divide-obra-borda">
            {doDia(occ, d).map((o) => (
              <li key={o.chave}>
                <button
                  type="button"
                  className="flex w-full items-start gap-3 py-2 text-left"
                  onClick={() => onAbrir(o)}
                >
                  <span className="w-20 shrink-0 text-sm font-extrabold text-obra-marca">
                    {o.evento.dia_inteiro
                      ? "Dia"
                      : rotuloHorario({ ...o, dia_inteiro: false }).split(" ")[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold text-obra-grafite">
                      {o.evento.titulo}
                    </span>
                    {o.evento.local && (
                      <span className="block text-xs text-obra-suave">{o.evento.local}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
            {prazos
              .filter((t) => t.prazo === d)
              .map((t) => (
                <li key={t.id} className="py-1">
                  <ChipPrazo t={t} onAbrir={onAbrirTarefa} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
