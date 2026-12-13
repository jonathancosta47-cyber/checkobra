// Segurança do Trabalho › Ocorrências. ?o=<id> abre a ocorrência.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Ocorrencias } from "@/components/sst/Ocorrencias";

export const Route = createFileRoute("/seguranca/ocorrencias")({
  validateSearch: (s: Record<string, unknown>): { o?: string | undefined } =>
    typeof s["o"] === "string" ? { o: s["o"] } : {},
  head: () => ({ meta: [{ title: "Ocorrências — Segurança do Trabalho — CheckObra" }] }),
  component: Tela,
});

function Tela() {
  const { o } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <TelaSst titulo="Ocorrências">
      <Ocorrencias
        abrir={o ?? null}
        onAbrir={(id) => void navigate({ search: id ? { o: id } : {} })}
      />
    </TelaSst>
  );
}
