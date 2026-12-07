import { createFileRoute, redirect } from "@tanstack/react-router";

// Agora é a aba "Revisões" de Projetos.
export const Route = createFileRoute("/projetos/revisoes")({
  beforeLoad: () => {
    throw redirect({ to: "/projetos", search: { aba: "revisoes" }, replace: true });
  },
});
