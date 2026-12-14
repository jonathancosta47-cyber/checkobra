// Segurança do Trabalho › Permissões de trabalho (PT) com análise de risco. ?pt=<id> abre a PT.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Pts } from "@/components/sst/Pts";

export const Route = createFileRoute("/seguranca/pt")({
  validateSearch: (s: Record<string, unknown>): { pt?: string | undefined } =>
    typeof s["pt"] === "string" ? { pt: s["pt"] } : {},
  head: () => ({ meta: [{ title: "PT — Segurança do Trabalho — CheckObra" }] }),
  component: Tela,
});

function Tela() {
  const { pt } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <TelaSst titulo="Permissões de trabalho">
      <Pts abrir={pt ?? null} onAbrir={(id) => void navigate({ search: id ? { pt: id } : {} })} />
    </TelaSst>
  );
}
