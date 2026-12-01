import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Vários modelos do empreendimento juntos (arquitetura + estrutura + instalações).
const VisualizadorBim = lazy(() => import("@/components/bim/VisualizadorBim"));

export const Route = createFileRoute("/bim/")({
  head: () => ({ meta: [{ title: "Modelos 3D — CheckObra" }] }),
  validateSearch: (s: Record<string, unknown>): { empreendimento?: string } =>
    typeof s["empreendimento"] === "string" && s["empreendimento"]
      ? { empreendimento: s["empreendimento"] }
      : {},
  component: Page,
});

const Carregando = () => (
  <p role="status" className="obra-card mx-4 mt-2 p-5 text-center text-obra-suave">
    Preparando o visualizador 3D…
  </p>
);

function Page() {
  const { empreendimento } = Route.useSearch();
  return (
    <ClientOnly fallback={<Carregando />}>
      <Suspense fallback={<Carregando />}>
        <VisualizadorBim
          {...(empreendimento ? { empreendimentoId: empreendimento } : { modeloIds: [] })}
        />
      </Suspense>
    </ClientOnly>
  );
}
