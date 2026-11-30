import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Local } from "@/lib/empreendimentos";
import {
  agrupadores,
  dataBr,
  dataCurta,
  diasEntre,
  pct0,
  previstoEm,
  ROTULO_STATUS,
  rotuloMes,
  type Avanco,
  type Tarefa,
} from "@/lib/last-planner";
import {
  marcasDeTempo,
  montarLob,
  rotuloDesvio,
  type ItemLob,
  type ServicoLob,
} from "@/lib/linha-de-balanco";
import { Pilulas } from "@/components/modulos";
import { ExcluirTarefas } from "@/components/ExcluirTarefas";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";

// Paleta categórica validada (8 cores, ordem fixa). Do 9º serviço em diante a cor se repete com
// contorno tracejado (codificação secundária), nunca uma cor nova gerada.
const CORES = [
  "#257de0",
  "#f47230",
  "#00b894",
  "#f2a600",
  "#ee7fac",
  "#008a17",
  "#6a4ce2",
  "#ec4647",
];
const cor = (s: Pick<ServicoLob, "slot">) => CORES[s.slot % CORES.length]!;
const tracejado = (s: Pick<ServicoLob, "slot">) => s.slot >= CORES.length;

const LINHA = 30; // altura de cada local
const CAB = 38; // cabeçalho (meses + semanas)
const ESCALAS = [
  { v: "mes" as const, l: "Meses", px: 4 },
  { v: "semana" as const, l: "Semanas", px: 10 },
  { v: "dia" as const, l: "Dias", px: 22 },
];
type Escala = (typeof ESCALAS)[number]["v"];
type Vista = "planejado" | "real" | "ambos";
const VISTAS: { v: Vista; l: string }[] = [
  { v: "planejado", l: "Planejado" },
  { v: "real", l: "Real" },
  { v: "ambos", l: "Planejado x Real" },
];
const ALTURA_BARRA = 8;
const ritmoTxt = (r: number | null) =>
  r === null ? "—" : r.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// Linha de balanço no formato de planejamento por localização: locais no eixo vertical (do último
// pavimento ao térreo), tempo no horizontal; cada serviço é uma faixa inclinada que sobe pelos
// pavimentos. Em "Planejado x Real" a faixa planejada fica clara e a real (datas dos avanços) cheia,
// logo abaixo, na mesma linha do pavimento; contorno vermelho = atrasada.
export function LinhaDeBalanco({
  tarefas,
  locais,
  hoje,
  avancos = [],
  restricoes = [],
  onExcluidas,
}: {
  tarefas: Tarefa[];
  locais: Local[];
  hoje: string;
  avancos?: Avanco[];
  restricoes?: readonly { tarefa_id: string }[];
  onExcluidas?: () => Promise<void> | void;
}) {
  const perfil = usePerfil();
  const [excluir, setExcluir] = useState<{ ids: string[]; titulo: string } | null>(null);
  const [escopo, setEscopo] = useState("");
  const [resultado, setResultado] = useState("");
  const navigate = useNavigate();
  const frentes = agrupadores(tarefas);
  const comLocal = (f: string) => tarefas.filter((t) => t.agrupador === f && t.local_id).length;
  const [frente, setFrente] = useState(
    () => [...frentes].sort((a, b) => comLocal(b) - comLocal(a))[0] ?? "",
  );
  const [escala, setEscala] = useState<Escala>("semana");
  const [vista, setVista] = useState<Vista>("ambos");
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [foco, setFoco] = useState<{
    item: ItemLob;
    servico: ServicoLob;
    x: number;
    y: number;
  } | null>(null);

  const lob = useMemo(
    () => montarLob(tarefas, locais, hoje, frente ? { agrupador: frente } : {}, avancos),
    [tarefas, locais, hoje, frente, avancos],
  );
  const rolagem = useRef<HTMLDivElement>(null);
  const px = ESCALAS.find((e) => e.v === escala)!.px;

  // abre com "hoje" à vista (um terço da largura), ao trocar de frente ou de escala
  useEffect(() => {
    const el = rolagem.current;
    if (!el || !lob || hoje < lob.inicio || hoje > lob.fim) return;
    el.scrollLeft = Math.max(0, diasEntre(lob.inicio, hoje) * px - el.clientWidth / 3);
  }, [lob, px, hoje]);

  if (!tarefas.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Nenhuma tarefa programada. Programe pelo sequenciamento para ver a linha de balanço.
      </p>
    );

  const controles = (
    <div className="flex flex-wrap items-end gap-3">
      <label className="block min-w-48 flex-1">
        <span className="obra-label">Frente</span>
        <select
          className="field w-full text-sm font-semibold"
          value={frente}
          onChange={(e) => {
            setFrente(e.target.value);
            setOcultos(new Set());
            setFoco(null);
          }}
        >
          <option value="">Todas as frentes</option>
          {frentes.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </label>
      <div className="w-full">
        <Pilulas label="Mostrar" opcoes={VISTAS} valor={vista} onChange={setVista} />
      </div>
      <div className="w-full">
        <Pilulas
          label="Escala de tempo"
          opcoes={ESCALAS.map(({ v, l }) => ({ v, l }))}
          valor={escala}
          onChange={setEscala}
        />
      </div>
    </div>
  );

  if (!lob)
    return (
      <section className="obra-card space-y-4 p-4">
        {controles}
        <p className="text-sm text-obra-suave">Nenhuma tarefa nesta frente.</p>
      </section>
    );

  const { semanas, meses } = marcasDeTempo(lob.inicio, lob.fim);
  const largura = lob.dias * px;
  const altura = CAB + lob.linhas.length * LINHA;
  const xDe = (d: string) => diasEntre(lob.inicio, d) * px;
  const yCentro = (linha: number) => CAB + linha * LINHA + LINHA / 2;
  const visiveis = lob.servicos.filter((s) => !ocultos.has(s.chave));
  const rotularDireto = visiveis.length <= 12;
  const hojeX = hoje >= lob.inicio && hoje <= lob.fim ? xDe(hoje) + px / 2 : null;
  const grupos = new Set(lob.linhas.map((l) => l.grupo)).size > 1;
  const verPlan = vista !== "real";
  const verReal = vista !== "planejado";
  // em "Planejado x Real" as duas barras dividem a linha: planejada em cima, real logo abaixo
  const yPlan = (linha: number) => yCentro(linha) + (vista === "ambos" ? -5 : 0);
  const yReal = (linha: number) => yCentro(linha) + (vista === "ambos" ? 5 : 0);

  // Faixas inclinadas: ligam a barra de um local à do local seguinte (de baixo para cima).
  const faixas = (s: ServicoLob, tipo: "plan" | "real") => {
    const c = cor(s);
    const datas = (it: ItemLob): [string, string] | null =>
      tipo === "plan"
        ? [it.tarefa.inicio, it.tarefa.termino]
        : it.real.inicio && it.real.fim
          ? [it.real.inicio, it.real.fim]
          : null;
    const y = tipo === "plan" ? yPlan : yReal;
    const porLinha = s.itens
      .filter((it) => datas(it))
      .sort((a, b) => b.linha - a.linha || datas(a)![0].localeCompare(datas(b)![0]));
    const clara = tipo === "plan" && vista === "ambos";
    return (
      <g key={`f-${tipo}-${s.chave}`} aria-hidden opacity={clara ? 0.55 : 1}>
        {porLinha.slice(1).map((it, k) => {
          const ant = porLinha[k]!;
          if (ant.linha === it.linha) return null;
          const [ai, af] = datas(ant)!;
          const [ii, iff] = datas(it)!;
          const pts = [
            [xDe(ai), y(ant.linha)],
            [xDe(af) + px, y(ant.linha)],
            [xDe(iff) + px, y(it.linha)],
            [xDe(ii), y(it.linha)],
          ];
          const traco =
            tracejado(s) || (tipo === "real" && it.real.emAndamento) ? "4 3" : undefined;
          return (
            <g key={it.tarefa.id}>
              <polygon
                points={pts.map((p) => p.join(",")).join(" ")}
                fill={c}
                opacity={clara ? 0.07 : 0.13}
              />
              <line
                x1={pts[0]![0]}
                y1={pts[0]![1]}
                x2={pts[3]![0]}
                y2={pts[3]![1]}
                stroke={c}
                strokeWidth={clara ? 1.5 : 2}
                strokeDasharray={traco}
              />
              <line
                x1={pts[1]![0]}
                y1={pts[1]![1]}
                x2={pts[2]![0]}
                y2={pts[2]![1]}
                stroke={c}
                strokeWidth={clara ? 1.5 : 2}
                strokeDasharray={traco}
              />
            </g>
          );
        })}
      </g>
    );
  };

  const alternar = (chave: string) =>
    setOcultos((o) => {
      const n = new Set(o);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });

  return (
    <section className="obra-card space-y-4 p-4" aria-label="Linha de balanço">
      {controles}

      <div className="relative flex overflow-hidden rounded-2xl border border-obra-borda">
        {/* rótulos dos locais (fixos) */}
        <div
          className="z-10 w-28 shrink-0 border-r border-obra-borda bg-obra-card sm:w-36"
          aria-hidden
        >
          <div
            style={{ height: CAB }}
            className="flex items-end px-2 pb-1 text-[10px] font-bold text-obra-suave"
          >
            Local
          </div>
          {lob.linhas.map((l, i) => (
            <div
              key={l.chave}
              style={{ height: LINHA }}
              className={`flex flex-col justify-center truncate px-2 text-xs leading-tight ${i % 2 ? "bg-obra-fundo/60" : ""}`}
              title={grupos ? `${l.grupo} › ${l.rotulo}` : l.rotulo}
            >
              <span className="truncate font-bold text-obra-grafite">{l.rotulo}</span>
              {grupos && (i === 0 || lob.linhas[i - 1]!.grupo !== l.grupo) && (
                <span className="truncate text-[10px] text-obra-suave">{l.grupo}</span>
              )}
            </div>
          ))}
        </div>

        {/* gráfico (rolagem horizontal) */}
        <div
          ref={rolagem}
          className="relative min-w-0 flex-1 overflow-x-auto"
          onMouseLeave={() => setFoco(null)}
        >
          <svg
            width={largura}
            height={altura}
            role="img"
            aria-label={`Linha de balanço de ${frente || "todas as frentes"}: ${visiveis.length} serviços em ${lob.linhas.length} locais, de ${dataBr(lob.inicio)} a ${dataBr(lob.fim)}. A lista de tarefas está na aba Tarefas.`}
            className="block select-none"
          >
            {/* faixas das linhas */}
            {lob.linhas.map((l, i) =>
              i % 2 ? (
                <rect
                  key={l.chave}
                  x={0}
                  y={CAB + i * LINHA}
                  width={largura}
                  height={LINHA}
                  fill="var(--obra-fundo)"
                  opacity={0.6}
                />
              ) : null,
            )}
            {/* grade: semanas e meses */}
            {semanas.map((s) => (
              <g key={s}>
                <line
                  x1={xDe(s)}
                  x2={xDe(s)}
                  y1={18}
                  y2={altura}
                  stroke="var(--obra-borda)"
                  strokeWidth={1}
                />
                {px >= 10 && (
                  <text x={xDe(s) + 3} y={32} fontSize={10} fill="var(--obra-suave)">
                    {dataCurta(s)}
                  </text>
                )}
              </g>
            ))}
            {meses.map((m) => (
              <g key={m}>
                <line
                  x1={xDe(m)}
                  x2={xDe(m)}
                  y1={0}
                  y2={altura}
                  stroke="var(--obra-borda-campo)"
                  strokeWidth={1}
                  opacity={0.5}
                />
                <text
                  x={xDe(m) + 4}
                  y={13}
                  fontSize={11}
                  fontWeight={700}
                  fill="var(--obra-grafite)"
                >
                  {rotuloMes(m)}
                </text>
              </g>
            ))}
            <line x1={0} x2={largura} y1={CAB - 0.5} y2={CAB - 0.5} stroke="var(--obra-borda)" />

            {/* faixas inclinadas: planejada (clara) e real (cheia) */}
            {verPlan && visiveis.map((s) => faixas(s, "plan"))}
            {verReal && visiveis.map((s) => faixas(s, "real"))}

            {/* barras de cada tarefa: planejada (contorno e preenchimento leve) e real (cheia) */}
            {visiveis.map((s) => {
              const c = cor(s);
              return (
                <g key={`b-${s.chave}`}>
                  {s.itens.map((it) => {
                    const x = xDe(it.tarefa.inicio);
                    const w = (diasEntre(it.tarefa.inicio, it.tarefa.termino) + 1) * px;
                    const r = it.real;
                    const xr = r.inicio ? xDe(r.inicio) : null;
                    const wr = r.inicio && r.fim ? (diasEntre(r.inicio, r.fim) + 1) * px : 0;
                    const atrasada = it.status === "atrasado";
                    const contorno = atrasada ? "var(--obra-nc)" : tracejado(s) ? c : undefined;
                    const yTopo = yCentro(it.linha) - LINHA / 2 + 2;
                    const xMin = Math.min(x, xr ?? x);
                    const xMax = Math.max(x + w, xr !== null ? xr + wr : x + w);
                    const abrir = () =>
                      navigate({ to: "/planejamento/$id", params: { id: it.tarefa.id } });
                    const focar = () =>
                      setFoco({ item: it, servico: s, x: (xMin + xMax) / 2, y: yTopo });
                    const realTxt = r.inicio
                      ? `${dataBr(r.inicio)} a ${r.termino ? dataBr(r.termino) : "em andamento"}`
                      : "não iniciada";
                    return (
                      <g
                        key={it.tarefa.id}
                        className="cursor-pointer"
                        onMouseEnter={focar}
                        onFocus={focar}
                        onBlur={() => setFoco(null)}
                        onClick={abrir}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") abrir();
                        }}
                        tabIndex={0}
                        role="link"
                        aria-label={`${s.nome}, ${lob.linhas[it.linha]!.rotulo}: planejado ${dataBr(it.tarefa.inicio)} a ${dataBr(it.tarefa.termino)}; real ${realTxt}; ${ROTULO_STATUS[it.status]}`}
                      >
                        {/* área de toque: a linha do pavimento sobre as duas barras */}
                        <rect
                          x={xMin - 2}
                          y={yTopo}
                          width={Math.max(xMax - xMin + 4, 16)}
                          height={LINHA - 4}
                          fill="transparent"
                        />
                        {verPlan && (
                          <rect
                            x={x}
                            y={yPlan(it.linha) - ALTURA_BARRA / 2}
                            width={Math.max(w, 2)}
                            height={ALTURA_BARRA}
                            rx={3}
                            fill={c}
                            fillOpacity={vista === "ambos" ? 0.18 : 0.9}
                            stroke={vista === "ambos" ? (contorno ?? c) : (contorno ?? "none")}
                            strokeWidth={atrasada ? 2 : 1.2}
                            strokeDasharray={!atrasada && tracejado(s) ? "3 2" : undefined}
                          />
                        )}
                        {verReal && xr !== null && (
                          <rect
                            x={xr}
                            y={yReal(it.linha) - ALTURA_BARRA / 2}
                            width={Math.max(wr, 2)}
                            height={ALTURA_BARRA}
                            rx={3}
                            fill={c}
                            fillOpacity={r.emAndamento ? 0.55 : 1}
                            stroke={
                              vista === "real" && atrasada
                                ? "var(--obra-nc)"
                                : r.emAndamento
                                  ? c
                                  : "none"
                            }
                            strokeWidth={vista === "real" && atrasada ? 2 : 1.5}
                            strokeDasharray={r.emAndamento ? "4 2" : undefined}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* rótulo direto no fim de cada faixa (texto na cor do texto, não na do serviço) */}
            {rotularDireto &&
              visiveis.map((s) => {
                const topo = s.itens.reduce(
                  (m, it) =>
                    it.linha < m.linha ||
                    (it.linha === m.linha && it.tarefa.termino > m.tarefa.termino)
                      ? it
                      : m,
                  s.itens[0]!,
                );
                return (
                  <text
                    key={`r-${s.chave}`}
                    x={xDe(topo.tarefa.termino) + px + 4}
                    y={yCentro(topo.linha) - 8}
                    fontSize={10}
                    fontWeight={700}
                    fill="var(--obra-grafite)"
                    stroke="var(--obra-card)"
                    strokeWidth={3}
                    paintOrder="stroke"
                    aria-hidden
                  >
                    {s.nome.length > 28 ? `${s.nome.slice(0, 27)}…` : s.nome}
                  </text>
                );
              })}

            {/* hoje */}
            {hojeX !== null && (
              <g aria-hidden>
                <line
                  x1={hojeX}
                  x2={hojeX}
                  y1={CAB - 4}
                  y2={altura}
                  stroke="var(--obra-grafite)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                <rect
                  x={hojeX - 17}
                  y={CAB - 14}
                  width={34}
                  height={13}
                  rx={6}
                  fill="var(--obra-grafite)"
                />
                <text
                  x={hojeX}
                  y={CAB - 4.5}
                  fontSize={9}
                  fontWeight={700}
                  fill="var(--obra-card)"
                  textAnchor="middle"
                >
                  Hoje
                </text>
              </g>
            )}
          </svg>

          {foco && (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-20 w-60 -translate-x-1/2 rounded-xl bg-obra-grafite p-3 text-xs text-white shadow-obra"
              style={{
                left: Math.min(Math.max(foco.x, 120), largura - 120),
                top: foco.y > altura / 2 ? foco.y - 150 : foco.y + LINHA,
              }}
            >
              <p className="flex items-center gap-1.5 font-extrabold">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: cor(foco.servico) }}
                />
                <span className="truncate">{foco.servico.nome}</span>
              </p>
              <p className="opacity-80">{lob.linhas[foco.item.linha]!.rotulo}</p>
              <p className="mt-1">
                Planejado {dataCurta(foco.item.tarefa.inicio)}–{dataCurta(foco.item.tarefa.termino)}
              </p>
              <p>
                Real{" "}
                {foco.item.real.inicio
                  ? `${dataCurta(foco.item.real.inicio)}–${foco.item.real.termino ? dataCurta(foco.item.real.termino) : "em andamento"}`
                  : "não iniciada"}
              </p>
              {foco.item.real.inicio && (
                <p>
                  Desvio: início {rotuloDesvio(foco.item.desvio.inicio)}
                  {foco.item.desvio.termino !== null &&
                    ` · término ${rotuloDesvio(foco.item.desvio.termino)}`}
                </p>
              )}
              <p>
                Executado <strong>{Math.round(foco.item.tarefa.executado)}%</strong> · previsto{" "}
                {Math.round(previstoEm(foco.item.tarefa, hoje))}%
              </p>
              <p className="font-bold">{ROTULO_STATUS[foco.item.status]} · toque para abrir</p>
            </div>
          )}
        </div>
      </div>

      {/* legenda: um item por serviço (cor + nome + avanço + ritmo); tocar oculta/mostra */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-extrabold text-obra-grafite">
            Serviços ({lob.servicos.length})
          </h3>
          {ocultos.size > 0 && (
            <button type="button" className="obra-link px-2" onClick={() => setOcultos(new Set())}>
              Mostrar todos
            </button>
          )}
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {lob.servicos.map((s) => {
            const on = !ocultos.has(s.chave);
            return (
              <li key={s.chave}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => alternar(s.chave)}
                  className={`flex min-h-12 w-full items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition ${on ? "border-obra-borda bg-obra-card" : "border-dashed border-obra-borda bg-obra-fundo opacity-60"}`}
                >
                  <span
                    className="h-3 w-6 shrink-0 rounded-sm"
                    style={{
                      background: on ? cor(s) : "transparent",
                      outline: tracejado(s) || !on ? `2px dashed ${cor(s)}` : undefined,
                    }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-obra-grafite">
                      {s.nome}
                    </span>
                    <span className="block text-[11px] text-obra-suave">
                      {pct0(s.executado)} executado · {s.itens.length}{" "}
                      {s.itens.length === 1 ? "local" : "locais"}
                      {(s.ritmo !== null || s.ritmoReal !== null) &&
                        ` · ritmo ${ritmoTxt(s.ritmo)} plan. / ${ritmoTxt(s.ritmoReal)} real pav./sem.`}
                      {s.desvioMedioTermino !== null && (
                        <span
                          className={
                            s.desvioMedioTermino > 0.5 ? "font-bold text-obra-nc" : undefined
                          }
                        >
                          {" "}
                          · término{" "}
                          {Math.abs(s.desvioMedioTermino) < 0.5
                            ? "no prazo"
                            : `${s.desvioMedioTermino > 0 ? "+" : "−"}${Math.abs(s.desvioMedioTermino).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} d em média`}
                        </span>
                      )}
                      {s.atrasados > 0 && (
                        <span className="font-bold text-obra-nc">
                          {" "}
                          · {s.atrasados} atrasada{s.atrasados > 1 ? "s" : ""}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-obra-suave">
          Barra clara = planejado; barra cheia logo abaixo = real (do primeiro avanço à conclusão);
          real tracejado = em andamento até hoje; contorno vermelho = atrasada. A inclinação da
          faixa é o ritmo (pavimentos por semana): faixas paralelas mostram serviços balanceados;
          faixas que se cruzam indicam conflito de frentes.
        </p>
      </div>
      {gerencia(perfil.papel) && onExcluidas && (
        <div className="space-y-2 border-t border-obra-borda pt-3">
          <p className="text-sm font-extrabold text-obra-grafite">Excluir tarefas</p>
          {resultado && (
            <p role="status" className="obra-aviso">
              {resultado}
            </p>
          )}
          {!excluir ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="block min-w-0 flex-1">
                <span className="obra-label">O que excluir</span>
                <select
                  className="field w-full text-sm"
                  value={escopo}
                  onChange={(e) => setEscopo(e.target.value)}
                >
                  <option value="">Escolha um serviço ou a frente…</option>
                  <option value="*">
                    {frente ? `A frente ${frente} inteira` : "Todas as tarefas da linha de balanço"}{" "}
                    ({lob.servicos.reduce((n, sv) => n + sv.itens.length, 0)})
                  </option>
                  {lob.servicos.map((sv) => (
                    <option key={sv.chave} value={sv.chave}>
                      Serviço: {sv.nome} ({sv.itens.length})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="obra-btn-claro text-sm text-obra-nc"
                disabled={!escopo}
                onClick={() => {
                  setResultado("");
                  const svs =
                    escopo === "*"
                      ? lob.servicos
                      : lob.servicos.filter((sv) => sv.chave === escopo);
                  const ids = [...new Set(svs.flatMap((sv) => sv.itens.map((i) => i.tarefa.id)))];
                  const titulo =
                    escopo === "*"
                      ? `${ids.length} tarefas ${frente ? `da frente ${frente}` : "da linha de balanço"}`
                      : `${ids.length} ${ids.length === 1 ? "tarefa" : "tarefas"} do serviço ${svs[0]?.nome ?? ""}`;
                  if (ids.length) setExcluir({ ids, titulo });
                }}
              >
                Excluir…
              </button>
            </div>
          ) : (
            <ExcluirTarefas
              ids={excluir.ids}
              titulo={excluir.titulo}
              avancos={avancos}
              restricoes={restricoes}
              onCancelar={() => setExcluir(null)}
              onFeito={async (r) => {
                setExcluir(null);
                setEscopo("");
                setResultado(
                  `${r.excluidas} ${r.excluidas === 1 ? "tarefa excluída" : "tarefas excluídas"}` +
                    (r.bloqueadas ? `, ${r.bloqueadas} bloqueadas.` : "."),
                );
                await onExcluidas();
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
