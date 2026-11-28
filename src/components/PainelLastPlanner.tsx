import { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, XCircle, type LucideIcon } from "lucide-react";
import {
  causasNaoCumprimento,
  contarStatus,
  curvaS,
  dataCurta,
  indicadores,
  pct0,
  pct1,
  porGrupo,
  ppcSemanal,
  resumoRestricoes,
  ROTULO_STATUS,
  ROTULO_STATUS_RESTRICAO,
  rotuloMes,
  STATUS_TAREFA,
  type Avanco,
  type PontoCurva,
  type Restricao,
  type StatusTarefa,
  type Tarefa,
} from "@/lib/last-planner";
import { Pilulas } from "@/components/modulos";

// Cores de status (significado fixo) — sempre com ícone e rótulo, nunca só a cor.
export const ESTILO_STATUS: Record<
  StatusTarefa,
  { barra: string; texto: string; fundo: string; Icone: LucideIcon }
> = {
  em_dia: {
    barra: "bg-obra-info",
    texto: "text-obra-info",
    fundo: "bg-obra-info-fundo",
    Icone: Clock,
  },
  concluido: {
    barra: "bg-obra-ok",
    texto: "text-obra-ok",
    fundo: "bg-obra-ok-fundo",
    Icone: CheckCircle2,
  },
  alerta: {
    barra: "bg-obra-laranja",
    texto: "text-obra-laranja-texto",
    fundo: "bg-obra-bege",
    Icone: AlertTriangle,
  },
  atrasado: {
    barra: "bg-obra-nc",
    texto: "text-obra-nc",
    fundo: "bg-obra-nc-fundo",
    Icone: XCircle,
  },
};

export function EtiquetaStatus({ status }: { status: StatusTarefa }) {
  const e = ESTILO_STATUS[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${e.fundo} ${e.texto}`}
    >
      <e.Icone className="h-3.5 w-3.5" aria-hidden /> {ROTULO_STATUS[status]}
    </span>
  );
}

function Titulo({ children, extra }: { children: string; extra?: string | undefined }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-base font-extrabold text-obra-grafite">{children}</h3>
      {extra && <span className="text-xs text-obra-suave">{extra}</span>}
    </div>
  );
}

function Kpi({
  rotulo,
  valor,
  extra,
  tom,
}: {
  rotulo: string;
  valor: string;
  extra?: string;
  tom?: "ok" | "nc";
}) {
  return (
    <div className="rounded-2xl bg-obra-fundo p-3">
      <p className="text-xs font-bold text-obra-suave">{rotulo}</p>
      <p
        className={`text-2xl font-extrabold leading-tight ${tom === "nc" ? "text-obra-nc" : tom === "ok" ? "text-obra-ok" : "text-obra-grafite"}`}
      >
        {valor}
      </p>
      {extra && <p className="text-xs text-obra-suave">{extra}</p>}
    </div>
  );
}

// Duas barras por linha: previsto (cinza) e executado (laranja).
function BarrasPrevistoExecutado({
  linhas,
}: {
  linhas: { rotulo: string; previsto: number; executado: number }[];
}) {
  return (
    <div className="space-y-2">
      <ul className="flex gap-4 text-xs text-obra-grafite" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-obra-neutro" /> Previsto
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-obra-laranja-forte" /> Executado
        </li>
      </ul>
      <ul className="space-y-2.5">
        {linhas.map((l) => (
          <li
            key={l.rotulo}
            className="grid grid-cols-[minmax(0,7.5rem)_1fr] items-center gap-2 sm:grid-cols-[minmax(0,11rem)_1fr]"
          >
            <span className="truncate text-xs font-bold text-obra-grafite" title={l.rotulo}>
              {l.rotulo}
            </span>
            <div
              className="space-y-1"
              role="img"
              aria-label={`${l.rotulo}: previsto ${pct1(l.previsto)}, executado ${pct1(l.executado)}`}
            >
              {[
                { v: l.previsto, cor: "bg-obra-neutro" },
                { v: l.executado, cor: "bg-obra-laranja-forte" },
              ].map((b, k) => (
                <div key={k} className="flex items-center gap-2">
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-obra-fundo">
                    <div
                      className={`h-full rounded-full ${b.cor}`}
                      style={{ width: `${Math.max(0, Math.min(100, b.v))}%` }}
                    />
                  </div>
                  <span className="w-12 text-right text-[11px] font-bold text-obra-grafite">
                    {pct1(b.v)}
                  </span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Curva S: previsto x real acumulados por mês (SVG simples, sem biblioteca).
function CurvaS({ pontos }: { pontos: PontoCurva[] }) {
  const L = 340;
  const A = 160;
  const m = { e: 32, d: 20, t: 8, b: 22 };
  const w = L - m.e - m.d;
  const h = A - m.t - m.b;
  const x = (i: number) => m.e + (pontos.length > 1 ? (i / (pontos.length - 1)) * w : w / 2);
  const y = (v: number) => m.t + h - (Math.max(0, Math.min(100, v)) / 100) * h;
  const linha = (vals: (number | null)[]) =>
    vals
      .map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(" ");
  const passo = Math.max(1, Math.ceil(pontos.length / 6));
  const ultimoReal = [...pontos].reverse().find((p) => p.real !== null);
  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full max-w-[560px]"
        role="img"
        aria-label={`Curva S: previsto ${pct1(pontos.at(-1)?.previsto ?? 0)} ao final; real acumulado ${pct1(ultimoReal?.real ?? 0)}`}
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={m.e}
              x2={L - m.d}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--obra-borda)"
              strokeWidth={1}
            />
            <text x={m.e - 4} y={y(v) + 3} textAnchor="end" fontSize={9} fill="var(--obra-suave)">
              {v}%
            </text>
          </g>
        ))}
        {pontos.map((p, i) =>
          i % passo === 0 || i === pontos.length - 1 ? (
            <text
              key={p.mes}
              x={x(i)}
              y={A - 6}
              textAnchor={i === pontos.length - 1 && pontos.length > 1 ? "end" : "middle"}
              fontSize={9}
              fill="var(--obra-suave)"
            >
              {rotuloMes(p.mes)}
            </text>
          ) : null,
        )}
        <polyline
          points={linha(pontos.map((p) => p.previsto))}
          fill="none"
          stroke="var(--obra-neutro)"
          strokeWidth={2.5}
          strokeDasharray="5 4"
        />
        <polyline
          points={linha(pontos.map((p) => p.real))}
          fill="none"
          stroke="var(--obra-laranja-forte)"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        {pontos.map((p, i) =>
          p.real !== null ? (
            <circle key={p.mes} cx={x(i)} cy={y(p.real)} r={2.5} fill="var(--obra-laranja-forte)" />
          ) : null,
        )}
      </svg>
      <figcaption className="flex gap-4 text-xs text-obra-grafite">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 border-t-2 border-dashed border-obra-neutro" aria-hidden />{" "}
          Previsto
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1 w-5 rounded bg-obra-laranja-forte" aria-hidden /> Real
        </span>
      </figcaption>
    </figure>
  );
}

// Painel do Last Planner do empreendimento: avanço, status, PPC, previsto x executado, curva S,
// causas de não cumprimento e restrições (como no dashboard de gerenciamento da obra).
export function PainelLastPlanner({
  tarefas,
  avancos,
  restricoes,
  hoje,
}: {
  tarefas: Tarefa[];
  avancos: Avanco[];
  restricoes: Restricao[];
  hoje: string;
}) {
  const [chave, setChave] = useState<"agrupador" | "pacote">("agrupador");

  if (!tarefas.length) {
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Nenhuma tarefa programada neste empreendimento. Toque no + para programar a primeira e o
        painel aparece aqui.
      </p>
    );
  }

  const ind = indicadores(tarefas, avancos, hoje);
  const status = contarStatus(tarefas, hoje);
  const ppc = ppcSemanal(tarefas, hoje, 8);
  const fechadas = ppc.slice(0, -1).filter((s) => s.ppc !== null);
  const ultimaFechada = fechadas.at(-1);
  const ppcMedio = fechadas.length
    ? fechadas.reduce((s, x) => s + (x.ppc ?? 0), 0) / fechadas.length
    : null;
  const grupos = porGrupo(tarefas, chave, hoje);
  const curva = curvaS(tarefas, avancos, hoje);
  const causas = causasNaoCumprimento(tarefas, hoje);
  const restr = resumoRestricoes(restricoes, hoje);
  const total = tarefas.length;
  const maxCausa = Math.max(1, ...causas.map((c) => c.qtd));

  return (
    <section className="obra-card space-y-6 p-4" aria-label="Painel do Last Planner">
      {/* indicadores */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi
            rotulo="Executado acumulado"
            valor={pct1(ind.executado)}
            extra={`previsto ${pct1(ind.previsto)}`}
          />
          <Kpi
            rotulo="IDP (prazo)"
            valor={
              ind.idp === null
                ? "—"
                : ind.idp.toLocaleString("pt-BR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
            }
            extra={
              ind.idp === null
                ? "nada previsto até hoje"
                : ind.idp >= 1
                  ? "no prazo ou adiantado"
                  : "abaixo do previsto"
            }
            {...(ind.idp !== null ? { tom: ind.idp >= 1 ? ("ok" as const) : ("nc" as const) } : {})}
          />
          <Kpi
            rotulo="PPC última semana"
            valor={ultimaFechada?.ppc != null ? pct0(ultimaFechada.ppc) : "—"}
            extra={
              ultimaFechada
                ? `${ultimaFechada.cumpridas} de ${ultimaFechada.planejadas} tarefas`
                : "sem tarefas na semana"
            }
            {...(ultimaFechada?.ppc != null
              ? { tom: ultimaFechada.ppc >= 80 ? ("ok" as const) : ("nc" as const) }
              : {})}
          />
          <Kpi
            rotulo="Restrições pendentes"
            valor={String(restr.pendentes)}
            extra={
              restr.status.atrasada ? `${restr.status.atrasada} atrasadas` : "nenhuma atrasada"
            }
            {...(restr.status.atrasada ? { tom: "nc" as const } : {})}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-obra-fundo p-3">
            <p className="text-xs font-bold text-obra-suave">Semana</p>
            <p className="text-sm text-obra-grafite">
              Executado <strong className="text-lg">{pct1(ind.semana.executado)}</strong> · previsto{" "}
              <strong>{pct1(ind.semana.previsto)}</strong>
            </p>
          </div>
          <div className="rounded-2xl bg-obra-fundo p-3">
            <p className="text-xs font-bold text-obra-suave">Mês</p>
            <p className="text-sm text-obra-grafite">
              Executado <strong className="text-lg">{pct1(ind.mes.executado)}</strong> · previsto{" "}
              <strong>{pct1(ind.mes.previsto)}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* status geral */}
      <div className="space-y-2">
        <Titulo extra={`${total} tarefas`}>Status das atividades</Titulo>
        <div
          className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full"
          role="img"
          aria-label={STATUS_TAREFA.map((s) => `${ROTULO_STATUS[s]}: ${status[s]}`).join(", ")}
        >
          {STATUS_TAREFA.filter((s) => status[s] > 0).map((s) => (
            <div
              key={s}
              className={`h-full ${ESTILO_STATUS[s].barra}`}
              style={{ width: `${(status[s] / total) * 100}%` }}
            />
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-obra-grafite">
          {STATUS_TAREFA.map((s) => {
            const e = ESTILO_STATUS[s];
            return (
              <li key={s} className="flex items-center gap-1.5">
                <e.Icone className={`h-4 w-4 ${e.texto}`} aria-hidden />
                <span>
                  {ROTULO_STATUS[s]} <strong>{status[s]}</strong>{" "}
                  <span className="text-obra-suave">({pct0((status[s] / total) * 100)})</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* PPC semanal */}
      <div className="space-y-2">
        <Titulo extra={ppcMedio !== null ? `média ${pct0(ppcMedio)} · meta 80%` : "meta 80%"}>
          PPC semanal
        </Titulo>
        <ol
          className="grid grid-cols-8 gap-1.5"
          aria-label="Percentual do planejado concluído por semana"
        >
          {ppc.map((s, k) => {
            const atual = k === ppc.length - 1;
            const v = s.ppc ?? 0;
            return (
              <li
                key={s.inicio}
                className="flex flex-col items-center gap-1"
                aria-label={`Semana de ${dataCurta(s.inicio)}: ${s.ppc === null ? "sem tarefas" : `${pct0(v)} (${s.cumpridas} de ${s.planejadas})`}${atual ? ", semana atual" : ""}`}
              >
                <span className="text-[10px] font-extrabold text-obra-grafite">
                  {s.ppc === null ? "—" : pct0(v)}
                </span>
                <div className="relative h-28 w-full">
                  {/* meta de 80% */}
                  <div
                    className="absolute inset-x-[-3px] bottom-[80%] border-t-2 border-dashed border-obra-ok/50"
                    aria-hidden
                  />
                  <div
                    className={`absolute inset-x-0 bottom-0 rounded-t-md ${s.ppc === null ? "bg-obra-borda" : v >= 80 ? "bg-obra-ok" : v >= 50 ? "bg-obra-laranja" : "bg-obra-nc"} ${atual ? "opacity-60" : ""}`}
                    style={{ height: s.ppc === null ? "4px" : `max(4px, ${v}%)` }}
                  />
                </div>
                <span className="text-[10px] text-obra-suave">{dataCurta(s.inicio)}</span>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-obra-suave">
          PPC = tarefas concluídas até o fim da semana ÷ tarefas programadas para terminar nela. A
          última barra é a semana atual (parcial).
        </p>
      </div>

      {/* previsto x executado por agrupador/pacote */}
      <div className="space-y-3">
        <Titulo>Previsto x executado</Titulo>
        <Pilulas
          label="Agrupar por"
          opcoes={[
            { v: "agrupador" as const, l: "Por agrupador" },
            { v: "pacote" as const, l: "Por pacote" },
          ]}
          valor={chave}
          onChange={setChave}
        />
        <BarrasPrevistoExecutado
          linhas={grupos
            .slice(0, 12)
            .map((g) => ({ rotulo: g.grupo, previsto: g.previsto, executado: g.executado }))}
        />
        {grupos.length > 12 && (
          <p className="text-xs text-obra-suave">
            Mostrando os 12 com maior previsto de {grupos.length}.
          </p>
        )}
      </div>

      {/* curva S */}
      {curva.length > 1 && (
        <div className="space-y-2">
          <Titulo extra="acumulado por mês">Curva S</Titulo>
          <CurvaS pontos={curva} />
        </div>
      )}

      {/* causas de não cumprimento */}
      <div className="space-y-2">
        <Titulo
          extra={causas.length ? `${causas.reduce((s, c) => s + c.qtd, 0)} tarefas` : undefined}
        >
          Causas de não cumprimento
        </Titulo>
        {causas.length === 0 ? (
          <p className="text-sm text-obra-suave">Nenhuma tarefa vencida sem conclusão. 👏</p>
        ) : (
          <ul className="space-y-1.5">
            {causas.map((c) => (
              <li
                key={c.causa}
                className="grid grid-cols-[minmax(0,9rem)_1fr_2rem] items-center gap-2 text-xs"
              >
                <span className="truncate font-bold text-obra-grafite" title={c.causa}>
                  {c.causa}
                </span>
                <div className="h-3 overflow-hidden rounded-full bg-obra-fundo">
                  <div
                    className="h-full rounded-full bg-obra-nc"
                    style={{ width: `${(c.qtd / maxCausa) * 100}%` }}
                  />
                </div>
                <span className="text-right font-extrabold text-obra-grafite">{c.qtd}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* restrições */}
      <div className="space-y-2">
        <Titulo extra={`${restricoes.length} cadastradas`}>Restrições</Titulo>
        <div className="grid grid-cols-3 gap-2">
          {(["atrasada", "aberta", "concluida"] as const).map((s) => (
            <div
              key={s}
              className={`rounded-2xl p-3 ${s === "atrasada" ? "bg-obra-nc-fundo" : s === "aberta" ? "bg-obra-bege" : "bg-obra-ok-fundo"}`}
            >
              <p className="text-xs font-bold text-obra-grafite">{ROTULO_STATUS_RESTRICAO[s]}s</p>
              <p
                className={`text-2xl font-extrabold ${s === "atrasada" ? "text-obra-nc" : s === "aberta" ? "text-obra-laranja-texto" : "text-obra-ok"}`}
              >
                {restr.status[s]}
              </p>
            </div>
          ))}
        </div>
        {restr.porTipo.length > 0 && (
          <p className="text-xs text-obra-grafite">
            Pendentes por tipo: {restr.porTipo.map((t) => `${t.tipo} (${t.qtd})`).join(" · ")}
          </p>
        )}
      </div>
    </section>
  );
}
