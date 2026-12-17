// Itens no ponto de pedido (ou abaixo) sem demanda de compra aberta: quantidade sugerida (repor até
// 2 × ponto de pedido) e data necessária pelo lead time; "Criar demanda" leva para Nova demanda.
// No modo automático a demanda já nasce sozinha no banco; aqui fica o que falta (ex.: sem quadro).
import { useEffect, useMemo, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { sugerirReposicao, fmtQtd } from "@/lib/estoque";
import { leadTimeDe } from "@/lib/suprimentos";
import { dataBr } from "@/lib/last-planner";
import { avisarReposicao, criarDemandaReposicao, itensComDemandaAberta } from "@/lib/estoque-store";
import { linhasDoSaldo, type CtxEstoque } from "./contexto";

export function ReposicaoSugerida({ ctx }: { ctx: CtxEstoque }) {
  const emp = ctx.almox?.empreendimento_id ?? null;
  const [abertas, setAbertas] = useState<Set<string> | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  useEffect(() => {
    if (!emp) return;
    itensComDemandaAberta(emp)
      .then(setAbertas)
      .catch(() => setAbertas(new Set()));
  }, [emp, ctx.saldo]);
  const sugestoes = useMemo(() => {
    if (!abertas) return [];
    return linhasDoSaldo(ctx).flatMap((l) => {
      const lead = leadTimeDe(
        { categoria: l.item.categoria },
        ctx.leadTimes,
        ctx.leadTimePadrao,
      ).dias;
      const s = sugerirReposicao(
        {
          saldo: l.quantidade,
          estoqueMinimo: l.estoqueMinimo,
          pontoDePedido: l.pontoDePedido,
          leadTime: lead,
        },
        ctx.hoje,
        abertas.has(l.item.id),
      );
      return s ? [{ l, s, lead }] : [];
    });
  }, [ctx, abertas]);
  const pode = ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(ctx.papel);
  if (!emp || !sugestoes.length || ctx.config?.reposicao === "desligada") return null;

  return (
    <details className="obra-card p-3" open={sugestoes.length <= 3}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-extrabold text-obra-grafite">
        <ShoppingCart className="h-5 w-5 text-obra-dourado-texto" aria-hidden /> Reposição sugerida
        ({sugestoes.length})
      </summary>
      <ul className="mt-2 divide-y divide-obra-borda">
        {sugestoes.map(({ l, s, lead }) => (
          <li
            key={l.item.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
          >
            <span className="min-w-0">
              <span className="block font-bold text-obra-grafite">{l.item.nome}</span>
              <span className="block text-xs text-obra-suave">
                saldo {fmtQtd(l.quantidade)} · ponto {fmtQtd(l.pontoDePedido)} → pedir{" "}
                {fmtQtd(s.quantidade)} {l.item.unidade} para {dataBr(s.dataNecessaria)}
                {s.prioridade === "alta" ? " · abaixo do mínimo" : ""}
              </span>
            </span>
            {pode && (
              <button
                type="button"
                className="obra-btn min-h-11 text-sm"
                disabled={ocupado === l.item.id}
                onClick={() => {
                  setOcupado(l.item.id);
                  criarDemandaReposicao({
                    empreendimentoId: emp,
                    solicitanteId: ctx.usuarioId,
                    item: l.item,
                    quantidade: s.quantidade,
                    dataNecessaria: s.dataNecessaria,
                    dataLimitePedido: ctx.hoje,
                    leadTime: lead,
                    prioridade: s.prioridade,
                    descricao: `Saldo ${fmtQtd(l.quantidade)} ${l.item.unidade} no ${ctx.almox?.nome ?? "almoxarifado"} (ponto de pedido ${fmtQtd(l.pontoDePedido)}, mínimo ${fmtQtd(l.estoqueMinimo)}).`,
                  })
                    .then(async (id) => {
                      setAbertas((a) => new Set([...(a ?? []), l.item.id]));
                      const m = await avisarReposicao([id]);
                      ctx.avisar(`Demanda de reposição criada em Nova demanda. ${m}`);
                    })
                    .catch((e: Error) => ctx.avisar(e.message))
                    .finally(() => setOcupado(null));
                }}
              >
                Criar demanda
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
