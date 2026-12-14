// Gestão de Pessoas › Painel.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";

export const Route = createFileRoute("/pessoas/")({
  head: () => ({
    meta: [
      { title: "Gestão de Pessoas — CheckObra" },
      {
        name: "description",
        content: "Ponto com geolocalização, acesso de terceiros, fechamento e alocação por CNO.",
      },
    ],
  }),
  component: () => (
    <TelaGp titulo="Gestão de Pessoas">
      {() => <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>}
    </TelaGp>
  ),
});
