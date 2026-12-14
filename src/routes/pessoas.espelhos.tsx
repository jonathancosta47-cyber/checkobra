// Gestão de Pessoas › Espelhos.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/espelhos")({
  head: () => ({ meta: [{ title: "Espelhos — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Espelho de ponto">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
