// Gestão de Pessoas › Fechamento.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/fechamento")({
  head: () => ({ meta: [{ title: "Fechamento — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Fechamento do ponto">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
