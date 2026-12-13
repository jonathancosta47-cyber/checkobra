// Seção "Suprimentos" na tarefa do Planejar: demandas de compra ligadas à tarefa. Pedido ou entrega
// atrasados viram restrição "Material" automática (sup_sincronizar_restricoes, no banco).
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, ShoppingCart, TriangleAlert } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { atrasada, numeroSup, ROTULO_SITUACAO, situacao, TOM_SITUACAO } from "@/lib/suprimentos";
import { demandasDaTarefa } from "@/lib/suprimentos-store";

type Linhas = Awaited<ReturnType<typeof demandasDaTarefa>>;

export function SuprimentosDaTarefa({ tarefaId }: { tarefaId: string }) {
  const [ds, setDs] = useState<Linhas | null>(null);
  useEffect(() => {
    demandasDaTarefa(tarefaId)
      .then(setDs)
      .catch(() => setDs([]));
  }, [tarefaId]);
  if (ds === null) return null;
  const hoje = hojeLocal();
  const sits = ds.map((d) =>
    situacao(d, hoje, (d.sup_listas as { etapa: string | null } | null)?.etapa === "cancelada"),
  );
  const atrasadas = sits.filter(atrasada).length;
  return (
    <section
      className={`obra-card space-y-2 p-4 ${atrasadas ? "border-l-4 border-obra-nc" : ""}`}
      aria-label="Suprimentos"
    >
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <ShoppingCart className="h-5 w-5" aria-hidden /> Suprimentos
        {ds.length > 0 && <span className="text-sm font-bold text-obra-suave">{ds.length}</span>}
      </h2>
      {atrasadas > 0 && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-obra-nc-fundo p-3 text-sm font-bold text-obra-nc"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {atrasadas === 1 ? "Uma demanda está" : `${atrasadas} demandas estão`} com pedido ou
          entrega atrasada: a tarefa ganhou uma restrição de Material.
        </p>
      )}
      {ds.length === 0 && (
        <p className="text-sm text-obra-suave">Nenhuma demanda de compra ligada.</p>
      )}
      <ul className="divide-y divide-obra-borda">
        {ds.map((d, i) => (
          <li key={d.id}>
            <Link
              to="/suprimentos/requisicoes"
              search={{ req: d.id }}
              className="flex min-h-12 items-center gap-2 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-obra-grafite">
                  {numeroSup(d.numero)} · {d.titulo}
                </span>
                <span className="block text-xs text-obra-suave">
                  {(d.sup_listas as { nome: string } | null)?.nome} · pedir até{" "}
                  {dataBr(d.data_limite_pedido)}
                  {d.data_prevista_entrega &&
                    !d.data_entrega_real &&
                    ` · chega ${dataBr(d.data_prevista_entrega)}`}
                </span>
              </span>
              <Etiqueta tom={TOM_SITUACAO[sits[i]!]}>{ROTULO_SITUACAO[sits[i]!]}</Etiqueta>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        to="/suprimentos/requisicoes"
        search={{ nova: true, tarefa: tarefaId }}
        className="obra-btn-claro min-h-11 w-full text-sm"
      >
        <Plus className="h-4 w-4" aria-hidden /> Pedir material para esta tarefa
      </Link>
    </section>
  );
}
