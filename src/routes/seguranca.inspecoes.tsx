// Segurança do Trabalho › Inspeções. ?i=<id> abre a inspeção.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Inspecoes } from "@/components/sst/Inspecoes";

export const Route = createFileRoute("/seguranca/inspecoes")({
  validateSearch: (s: Record<string, unknown>): { i?: string | undefined } =>
    typeof s["i"] === "string" ? { i: s["i"] } : {},
  head: () => ({ meta: [{ title: "Inspeções — Segurança do Trabalho — CheckObra" }] }),
  component: Tela,
});

function Tela() {
  const { i } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <TelaSst titulo="Inspeções de segurança">
      <Inspecoes
        abrir={i ?? null}
        onAbrir={(id) => void navigate({ search: id ? { i: id } : {} })}
      />
    </TelaSst>
  );
}
