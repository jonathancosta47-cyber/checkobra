// Gestão de Pessoas › Efetivo.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/efetivo")({
  head: () => ({ meta: [{ title: "Efetivo — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Efetivo do dia">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
