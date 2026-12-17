import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import {
  curvaAbc,
  explodirInsumos,
  participacao,
  resumoAbc,
  ROTULO_CATEGORIA,
  todasAsLinhas,
  totaisPorEtapa,
  type LinhaAbc,
  type No,
  type Totais,
} from "@/lib/orcamento";
import { dadosParaAbc } from "@/lib/orcamento-store";
import { percentual, quantidade, reais } from "@/lib/moeda";

// Resumo: total por etapa, curva ABC de insumos (explodindo as composições pelo analítico) e
// participação de material, mão de obra e equipamento.
export function ResumoOrcamento({
  raiz,
  totais,
  referenciaId,
}: {
  raiz: No[];
  totais: Totais;
  referenciaId: string | null;
}) {
  const etapas = totaisPorEtapa(raiz);
  const [abc, setAbc] = useState<LinhaAbc[] | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "A" | "B" | "C">("A");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const calcular = async () => {
    setOcupado(true);
    setErro("");
    try {
      const codigos = todasAsLinhas(raiz)
        .filter((n) => n.item.fonte === "SINAPI" && n.item.codigo)
        .map((n) => n.item.codigo);
      const dados = referenciaId
        ? await dadosParaAbc(referenciaId, codigos)
        : { analitico: new Map(), insumos: new Map() };
      setAbc(curvaAbc(explodirInsumos(raiz, dados.analitico, dados.insumos)));
    } catch {
      setErro("Não foi possível calcular a curva ABC. Verifique a internet.");
    } finally {
      setOcupado(false);
    }
  };

  const part = abc ? participacao(abc) : null;
  const visiveis = abc ? abc.filter((l) => filtro === "todos" || l.classe === filtro) : [];

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Total por etapa</h2>
        {etapas.length === 0 ? (
          <p className="text-sm text-obra-suave">Sem etapas.</p>
        ) : (
          <ul className="space-y-2">
            {etapas.map((e) => (
              <li key={e.numero} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-bold text-obra-grafite">
                    {e.numero} {e.descricao}
                  </span>
                  <span className="shrink-0 font-extrabold tabular-nums">{reais(e.preco)}</span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-obra-bege"
                  role="img"
                  aria-label={`${e.descricao}: ${percentual(e.percentual, 1)} do total`}
                >
                  <div
                    className="h-full rounded-full bg-obra-destaque-forte"
                    style={{ width: `${e.percentual}%` }}
                  />
                </div>
                <p className="text-xs text-obra-suave">
                  {percentual(e.percentual, 1)} do total · custo {reais(e.custo)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="border-t border-obra-borda pt-2 text-sm font-extrabold text-obra-grafite">
          Total: {reais(totais.preco)} (custo {reais(totais.custo)} + BDI {reais(totais.bdiValor)})
        </p>
      </section>

      <section className="obra-card space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-extrabold text-obra-grafite">Curva ABC de insumos</h2>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={ocupado}
            onClick={() => void calcular()}
          >
            <BarChart3 className="h-4 w-4" aria-hidden />{" "}
            {ocupado ? "Calculando…" : abc ? "Recalcular" : "Calcular"}
          </button>
        </div>
        <p className="text-xs text-obra-suave">
          Explode as composições do SINAPI pelo analítico até os insumos, soma as quantidades e
          classifica: A = até 80% do custo, B = até 95%, C = o resto. Itens próprios e cotações
          entram como insumos.
        </p>
        {!referenciaId && (
          <p className="text-xs font-bold text-obra-nc">
            Sem referência SINAPI: as composições não são explodidas.
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {abc && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {resumoAbc(abc).map((r) => (
                <div key={r.classe} className="rounded-2xl bg-obra-fundo p-2">
                  <p className="text-xl font-extrabold text-obra-grafite">{r.classe}</p>
                  <p className="text-xs text-obra-suave">
                    {r.itens} insumos · {percentual(r.percentual, 1)}
                  </p>
                </div>
              ))}
            </div>
            {part && (
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-obra-grafite">Participação</h3>
                {part
                  .filter((p) => p.total > 0n)
                  .map((p) => (
                    <div key={p.categoria} className="flex items-center gap-2 text-sm">
                      <span className="w-36 shrink-0">{ROTULO_CATEGORIA[p.categoria]}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-obra-bege">
                        <div
                          className="h-full bg-obra-destaque-forte"
                          style={{ width: `${p.percentual}%` }}
                        />
                      </div>
                      <span className="w-16 shrink-0 text-right tabular-nums">
                        {percentual(p.percentual, 1)}
                      </span>
                    </div>
                  ))}
              </div>
            )}
            <Pilulas
              label="Classe"
              opcoes={[
                { v: "A" as const, l: "Classe A" },
                { v: "B" as const, l: "Classe B" },
                { v: "C" as const, l: "Classe C" },
                { v: "todos" as const, l: "Todos" },
              ]}
              valor={filtro}
              onChange={setFiltro}
            />
            <div className="max-h-[60vh] overflow-auto rounded-xl border border-obra-borda">
              <table className="w-full min-w-[720px] text-xs">
                <thead className="sticky top-0 bg-obra-bege text-left">
                  <tr>
                    <th className="px-2 py-1.5">Classe</th>
                    <th className="px-2 py-1.5">Código</th>
                    <th className="px-2 py-1.5">Insumo</th>
                    <th className="px-2 py-1.5">Un.</th>
                    <th className="px-2 py-1.5 text-right">Quantidade</th>
                    <th className="px-2 py-1.5 text-right">Custo unit.</th>
                    <th className="px-2 py-1.5 text-right">Total</th>
                    <th className="px-2 py-1.5 text-right">%</th>
                    <th className="px-2 py-1.5 text-right">% acum.</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((l) => (
                    <tr key={l.chave} className="border-t border-obra-borda">
                      <td className="px-2 py-1 font-extrabold">{l.classe}</td>
                      <td className="px-2 py-1 font-mono">{l.codigo}</td>
                      <td className="px-2 py-1">{l.descricao}</td>
                      <td className="px-2 py-1">{l.unidade}</td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {quantidade(l.quantidade, 4)}
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {reais(l.custoUnitario)}
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">{reais(l.total)}</td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {percentual(l.percentual)}
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {percentual(l.acumulado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
