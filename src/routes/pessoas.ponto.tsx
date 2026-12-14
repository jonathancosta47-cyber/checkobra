// Gestão de Pessoas › Ponto.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/ponto")({
  head: () => ({ meta: [{ title: "Ponto — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Bater ponto">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
