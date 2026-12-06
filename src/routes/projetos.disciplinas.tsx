import { createFileRoute, redirect } from "@tanstack/react-router";

// Agora é a aba "Disciplinas" de Projetos.
export const Route = createFileRoute("/projetos/disciplinas")({
  beforeLoad: () => {
    throw redirect({ to: "/projetos", search: { aba: "disciplinas" }, replace: true });
  },
});
