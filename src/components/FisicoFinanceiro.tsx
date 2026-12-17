import { useEffect, useMemo, useState } from "react";
import { carregarPlanejamento, type Planejamento } from "@/lib/last-planner-store";
import { hojeLocal, rotuloMes } from "@/lib/last-planner";
import type { No, Orcamento } from "@/lib/orcamento";
import {
  distribuirPesos,
  fisicoFinanceiro,
  valorPorAtividade,
  type MesFinanceiro,
} from "@/lib/peso-custo";
import { reais, valor2 } from "@/lib/moeda";

// Paleta categórica validada (mesma da linha de balanço): previsto e executado.
// previsto × executado são séries "da marca": verde × bordô
const COR_PREVISTO = "var(--obra-verde)";
const COR_EXECUTADO = "var(--obra-bordo)";

// Cronograma físico-financeiro simples: valor previsto por mês (datas das tarefas ligadas às
// atividades do orçamento) e valor executado (% executado), em tabela e na curva acumulada.
export function FisicoFinanceiro({ orcamento, raiz }: { orcamento: Orcamento; raiz: No[] }) {
  const [plan, setPlan] = useState<Planejamento | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  useEffect(() => {
    carregarPlanejamento(orcamento.empreendimento_id)
      .then(setPlan)
      .catch(() => setErro("Não foi possível carregar as tarefas do Last Planner."));
  }, [orcamento.empreendimento_id]);

  const calc = useMemo(() => {
    if (!plan) return null;
    const valores = valorPorAtividade(raiz);
    const d = distribuirPesos(plan.tarefas, valores);
    return { d, meses: fisicoFinanceiro(plan.tarefas, d.pesos, plan.avancos, hoje) };
  }, [plan, raiz, hoje]);

  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!calc) return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  const { d, meses } = calc;
  const ligado = [...d.pesos.values()].reduce((s, v) => s + v, 0n);

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-2 p-4 text-sm">
        <h2 className="font-extrabold text-obra-grafite">Físico-financeiro</h2>
        <p className="text-obra-suave">
          Usa as tarefas do Last Planner ligadas às atividades do sequenciamento dos itens deste
          orçamento. O previsto segue as datas das tarefas; o executado, o % executado lançado.
        </p>
        <p>
          <strong>{reais(ligado)}</strong> do orçamento ligado a {d.pesos.size} tarefas.
          {d.semTarefa.length > 0 &&
            ` ${reais(d.semTarefa.reduce((s, x) => s + x.valor, 0n))} em atividades sem tarefa programada.`}
          {d.semAtividade > 0n && ` ${reais(d.semAtividade)} em itens sem atividade.`}
        </p>
      </section>
      {meses.length === 0 ? (
        <p className="obra-card p-5 text-center text-sm text-obra-suave">
          Nenhuma tarefa do Last Planner ligada aos itens deste orçamento. Escolha a “Atividade do
          sequenciamento” nos itens e programe as tarefas pelo sequenciamento.
        </p>
      ) : (
        <>
          <Curva meses={meses} />
          <section
            className="obra-card overflow-hidden p-0"
            aria-label="Tabela do físico-financeiro"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-obra-bege text-left text-xs">
                  <tr>
                    <th className="px-3 py-2">Mês</th>
                    <th className="px-3 py-2 text-right">Previsto</th>
                    <th className="px-3 py-2 text-right">Executado</th>
                    <th className="px-3 py-2 text-right">Previsto acum.</th>
                    <th className="px-3 py-2 text-right">Executado acum.</th>
                  </tr>
                </thead>
                <tbody>
                  {meses.map((m) => (
                    <tr key={m.mes} className="border-t border-obra-borda">
                      <td className="px-3 py-1.5 font-bold">{rotuloMes(m.mes)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{valor2(m.previsto)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {m.executado === null ? "—" : valor2(m.executado)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {valor2(m.previstoAcumulado)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {m.executadoAcumulado === null ? "—" : valor2(m.executadoAcumulado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// Curva acumulada (um eixo, em R$): previsto tracejado e executado cheio, com dica ao passar.
function Curva({ meses }: { meses: MesFinanceiro[] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const W = 640;
  const H = 240;
  const m = { t: 16, r: 16, b: 28, l: 64 };
  const max = Number(meses.at(-1)!.previstoAcumulado > 0n ? meses.at(-1)!.previstoAcumulado : 1n);
  const maxE = Math.max(...meses.map((x) => Number(x.executadoAcumulado ?? 0n)));
  // topo do eixo arredondado para cima num número redondo (1; 1,2; 1,5; 2; 2,5; 3; 4; 5; 6 ou 8 × 10ⁿ)
  const bruto = Math.max(max, maxE) || 1;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const topo =
    ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => f * potencia >= bruto) ?? 10) * potencia;
  const x = (i: number) =>
    m.l + (meses.length === 1 ? (W - m.l - m.r) / 2 : (i * (W - m.l - m.r)) / (meses.length - 1));
  const y = (v: number) => m.t + (H - m.t - m.b) * (1 - v / topo);
  const linha = (vals: (number | null)[]) =>
    vals
      .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
      .filter(Boolean)
      .join(" ");
  const prev = meses.map((k) => Number(k.previstoAcumulado));
  const exec = meses.map((k) =>
    k.executadoAcumulado === null ? null : Number(k.executadoAcumulado),
  );
  const ultimoExec = exec.reduce<number>((u, v, i) => (v === null ? u : i), -1);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * topo);
  const passo = Math.max(1, Math.ceil(meses.length / 8));

  return (
    <section className="obra-card space-y-2 p-4" aria-label="Curva acumulada">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-obra-grafite">Valor acumulado</h3>
        <ul className="flex gap-4 text-xs text-obra-grafite" aria-label="Legenda">
          <li className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden>
              <line
                x1="0"
                y1="3"
                x2="22"
                y2="3"
                stroke={COR_PREVISTO}
                strokeWidth="2"
                strokeDasharray="5 3"
              />
            </svg>
            Previsto
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden>
              <line x1="0" y1="3" x2="22" y2="3" stroke={COR_EXECUTADO} strokeWidth="2" />
            </svg>
            Executado
          </li>
        </ul>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
          role="img"
          aria-label={`Valor acumulado previsto até ${reais(meses.at(-1)!.previstoAcumulado)}; executado até agora ${reais(meses[Math.max(0, ultimoExec)]!.executadoAcumulado ?? 0n)}. Os valores estão na tabela abaixo.`}
          onMouseLeave={() => setFoco(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="var(--obra-borda)" />
              <text
                x={m.l - 6}
                y={y(t) + 3}
                fontSize="10"
                textAnchor="end"
                fill="var(--obra-suave)"
              >
                {(t / 100).toLocaleString("pt-BR", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                })}
              </text>
            </g>
          ))}
          {meses.map((k, i) =>
            i % passo === 0 ? (
              <text
                key={k.mes}
                x={x(i)}
                y={H - 8}
                fontSize="10"
                textAnchor="middle"
                fill="var(--obra-suave)"
              >
                {rotuloMes(k.mes)}
              </text>
            ) : null,
          )}
          <polyline
            points={linha(prev)}
            fill="none"
            stroke={COR_PREVISTO}
            strokeWidth="2"
            strokeDasharray="5 3"
          />
          <polyline points={linha(exec)} fill="none" stroke={COR_EXECUTADO} strokeWidth="2" />
          {ultimoExec >= 0 && (
            <>
              <circle
                cx={x(ultimoExec)}
                cy={y(exec[ultimoExec]!)}
                r="4"
                fill={COR_EXECUTADO}
                stroke="var(--obra-card)"
                strokeWidth="2"
              />
              <text
                x={x(ultimoExec) + 8}
                y={y(exec[ultimoExec]!) - 6}
                fontSize="10"
                fontWeight="700"
                fill="var(--obra-grafite)"
              >
                Executado
              </text>
            </>
          )}
          <text
            x={x(meses.length - 1) - 4}
            y={y(prev.at(-1)!) - 8}
            fontSize="10"
            fontWeight="700"
            textAnchor="end"
            fill="var(--obra-grafite)"
          >
            Previsto
          </text>
          {foco !== null && (
            <line
              x1={x(foco)}
              x2={x(foco)}
              y1={m.t}
              y2={H - m.b}
              stroke="var(--obra-grafite)"
              strokeDasharray="3 3"
            />
          )}
          {/* áreas de toque por mês (maiores que as marcas) */}
          {meses.map((k, i) => (
            <rect
              key={k.mes}
              x={x(i) - (W - m.l - m.r) / Math.max(1, meses.length - 1) / 2}
              y={m.t}
              width={(W - m.l - m.r) / Math.max(1, meses.length - 1)}
              height={H - m.t - m.b}
              fill="transparent"
              onMouseEnter={() => setFoco(i)}
              onClick={() => setFoco(i)}
            />
          ))}
        </svg>
        {foco !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute top-2 z-10 w-48 -translate-x-1/2 rounded-xl bg-obra-grafite p-2 text-xs text-white shadow-obra"
            style={{ left: `${(x(foco) / W) * 100}%` }}
          >
            <p className="font-extrabold">{rotuloMes(meses[foco]!.mes)}</p>
            <p>Previsto acum.: {reais(meses[foco]!.previstoAcumulado)}</p>
            <p>
              Executado acum.:{" "}
              {meses[foco]!.executadoAcumulado === null
                ? "—"
                : reais(meses[foco]!.executadoAcumulado)}
            </p>
            <p className="opacity-80">
              No mês: {reais(meses[foco]!.previsto)} previsto ·{" "}
              {meses[foco]!.executado === null ? "—" : reais(meses[foco]!.executado)} executado
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
