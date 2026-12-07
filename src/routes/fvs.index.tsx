import { createFileRoute, redirect } from "@tanstack/react-router";

// A lista de FVS agora é a aba "FVS" de Qualidade (?atividade= continua valendo).
export const Route = createFileRoute("/fvs/")({
  validateSearch: (s: Record<string, unknown>): { atividade?: string } =>
    typeof s["atividade"] === "string" ? { atividade: s["atividade"] } : {},
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/qualidade",
      search: { aba: "fvs", ...(search.atividade ? { atividade: search.atividade } : {}) },
      replace: true,
    });
  },
});
