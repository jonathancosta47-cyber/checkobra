import { useEffect, useState } from "react";
import { HardHat } from "lucide-react";
import { diariosComEfetivo } from "@/lib/diario-store";
import { resumoMaoDeObra } from "@/lib/diario-integracoes";
import { dataBr, fimDoMes, inicioDoMes } from "@/lib/last-planner";

// Relatórios: mão de obra pelos RDOs do período (sem filtro de datas: mês atual).
// Histograma diário empilhado (própria x terceiros), com legenda, dica ao passar o dedo/mouse,
// marca de dia impraticável e a tabela como alternativa acessível.
export function MaoDeObraRelatorio({
  empreendimentoId,
  de,
  ate,
  hoje,
}: {
  empreendimentoId: string;
  de: string;
  ate: string;
  hoje: string;
}) {
  const ini = de || inicioDoMes(hoje);
  const fim = ate || (de ? hoje : fimDoMes(hoje));
  const [r, setR] = useState<ReturnType<typeof resumoMaoDeObra> | null>(null);
  const [tabela, setTabela] = useState(false);
  useEffect(() => {
    diariosComEfetivo(empreendimentoId, ini, fim)
      .then((l) => setR(resumoMaoDeObra(l, ini, fim)))
      .catch(() => setR(null));
  }, [empreendimentoId, ini, fim]);
  if (!r || r.diasComRdo === 0) return null;
  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const max = Math.max(1, r.pico);

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Mão de obra pelos RDOs">
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <HardHat className="h-5 w-5" aria-hidden /> Mão de obra (Diário de obra)
      </h2>
      <p className="text-xs text-obra-suave">
        {dataBr(ini)} a {dataBr(fim)} · {r.diasComRdo} RDO(s)
      </p>
      <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[
          ["Efetivo médio", fmt(r.mediaEfetivo)],
          ["Pico", String(r.pico)],
          ["Dias trabalhados", String(r.diasTrabalhados)],
          ["Dias impraticáveis", String(r.diasImpraticaveis)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-obra-fundo p-2">
            <dt className="text-xs font-bold text-obra-suave">{k}</dt>
            <dd className="text-xl font-extrabold tabular-nums text-obra-grafite">{v}</dd>
          </div>
        ))}
      </dl>

      <div>
        <ul className="mb-2 flex gap-4 text-xs text-obra-grafite" aria-label="Legenda">
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-obra-marca" aria-hidden /> Própria
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-obra-destaque-forte" aria-hidden /> Terceiros
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-1 w-3 rounded-sm bg-obra-nc" aria-hidden /> Impraticável
          </li>
        </ul>
        <div
          className="flex h-36 items-end gap-[2px] overflow-x-auto border-b border-obra-borda"
          role="img"
          aria-label={`Histograma diário: média ${fmt(r.mediaEfetivo)}, pico ${r.pico}`}
        >
          {r.histograma.map((h) => (
            <div
              key={h.data}
              className="group relative flex h-full min-w-[8px] flex-1 flex-col justify-end"
              title={`${dataBr(h.data)}: ${h.total} (própria ${h.propria}, terceiros ${h.terceiros})${h.impraticavel ? " · impraticável" : ""}`}
            >
              <div
                className="flex flex-col gap-[2px]"
                style={{ height: `${(h.total / max) * 90}%` }}
              >
                {h.terceiros > 0 && (
                  <div
                    className="rounded-t-[4px] bg-obra-destaque-forte"
                    style={{ flex: h.terceiros }}
                  />
                )}
                {h.propria > 0 && (
                  <div
                    className={`bg-obra-marca ${h.terceiros ? "" : "rounded-t-[4px]"}`}
                    style={{ flex: h.propria }}
                  />
                )}
              </div>
              {h.impraticavel && (
                <div className="absolute left-0 right-0 top-0 h-1 rounded-sm bg-obra-nc" />
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-obra-suave">
          <span>{dataBr(r.histograma[0]!.data).slice(0, 5)}</span>
          <span>{dataBr(r.histograma.at(-1)!.data).slice(0, 5)}</span>
        </div>
      </div>

      {r.porFuncao.length > 0 && (
        <p className="text-xs text-obra-suave">
          Homens-dia por função:{" "}
          {r.porFuncao
            .slice(0, 6)
            .map(([f, q]) => `${f} ${q}`)
            .join(" · ")}
        </p>
      )}
      <button
        type="button"
        className="obra-btn-claro w-full text-sm"
        onClick={() => setTabela(!tabela)}
      >
        {tabela ? "Ocultar tabela" : "Ver em tabela"}
      </button>
      {tabela && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-obra-suave">
              <th className="py-1">Dia</th>
              <th className="text-right">Própria</th>
              <th className="text-right">Terceiros</th>
              <th className="text-right">Total</th>
              <th className="text-center">Clima</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-obra-borda tabular-nums">
            {r.histograma.map((h) => (
              <tr key={h.data}>
                <td className="py-1">{dataBr(h.data)}</td>
                <td className="text-right">{h.propria}</td>
                <td className="text-right">{h.terceiros}</td>
                <td className="text-right font-bold">{h.total}</td>
                <td
                  className={`text-center text-xs ${h.impraticavel ? "font-bold text-obra-nc" : "text-obra-suave"}`}
                >
                  {h.impraticavel ? "Impraticável" : "Ok"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
