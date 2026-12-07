import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo: /entregas/ → aba Vistorias de Qualidade.
export const Route = createFileRoute("/entregas/")({
  beforeLoad: () => {
    throw redirect({ to: "/qualidade", search: { aba: "vistorias" }, replace: true });
  },
});
