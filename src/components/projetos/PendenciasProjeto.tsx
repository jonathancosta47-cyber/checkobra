// "Pendências de projeto" na tarefa do planejamento: cartões da Gestão de Projetos ligados à tarefa.
// Apontamento crítico aberto mostra alerta.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { SquareKanban, TriangleAlert } from "lucide-react";
import { listarCartoesDaTarefa } from "@/lib/projetos-store";
import { aberto, rotuloTipo, temApontamentoCritico } from "@/lib/projetos";
import { SeloPrazo } from "./comum";

type Cartoes = Awaited<ReturnType<typeof listarCartoesDaTarefa>>;

export function PendenciasProjeto({ tarefaId }: { tarefaId: string }) {
  const [cartoes, setCartoes] = useState<Cartoes | null>(null);
  useEffect(() => {
    listarCartoesDaTarefa(tarefaId)
      .then(setCartoes)
      .catch(() => setCartoes([]));
  }, [tarefaId]);
  if (!cartoes?.length) return null;
  const critico = temApontamentoCritico(cartoes);
  const abertos = cartoes.filter(aberto).length;
  return (
    <section
      className={`obra-card space-y-2 p-4 ${critico ? "border-l-4 border-obra-nc" : ""}`}
      aria-label="Pendências de projeto"
    >
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <SquareKanban className="h-5 w-5" aria-hidden /> Pendências de projeto
        <span className="text-sm font-bold text-obra-suave">
          {abertos} de {cartoes.length} em aberto
        </span>
      </h2>
      {critico && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-obra-nc-fundo p-3 text-sm font-bold text-obra-nc"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Há apontamento crítico de projeto em aberto. Resolva antes de liberar a frente.
        </p>
      )}
      <ul className="divide-y divide-obra-borda">
        {cartoes.map((c) => (
          <li key={c.id}>
            <Link
              to="/projetos/$quadroId"
              params={{ quadroId: c.quadro_id }}
              search={{ cartao: c.id }}
              className={`flex min-h-12 items-center gap-2 py-2 ${aberto(c) ? "" : "opacity-60"}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-obra-grafite">
                  {c.prioridade === "critica" && aberto(c) && (
                    <TriangleAlert
                      className="mr-1 inline h-4 w-4 text-obra-nc"
                      aria-label="Crítico"
                    />
                  )}
                  {c.titulo}
                </span>
                <span className="block text-xs text-obra-suave">
                  {rotuloTipo(c.tipo)} · {c.proj_listas?.nome ?? ""}
                </span>
              </span>
              <SeloPrazo c={c} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
