import { createFileRoute, redirect } from "@tanstack/react-router";
import { hojeLocal } from "@/lib/last-planner";

// "RDO de hoje" (botão + e menu): vai para o RDO da data de hoje do aparelho.
export const Route = createFileRoute("/diario/hoje")({
  beforeLoad: () => {
    throw redirect({ to: "/diario/$data", params: { data: hojeLocal() }, replace: true });
  },
});
