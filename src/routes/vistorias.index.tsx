import { createFileRoute, redirect } from "@tanstack/react-router";

// A lista de vistorias agora é a aba "Vistorias" de Qualidade.
export const Route = createFileRoute("/vistorias/")({
  beforeLoad: () => {
    throw redirect({ to: "/qualidade", search: { aba: "vistorias" }, replace: true });
  },
});
