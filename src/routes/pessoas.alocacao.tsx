// Gestão de Pessoas › Alocação CNO.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/alocacao")({
  head: () => ({ meta: [{ title: "Alocação CNO — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Alocação por CNO">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
