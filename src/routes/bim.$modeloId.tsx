import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Visualizador IFC: só no navegador (sem SSR) e carregado sob demanda (three.js e @thatopen
// ficam num pedaço separado, sem pesar nas outras telas).
const VisualizadorBim = lazy(() => import("@/components/bim/VisualizadorBim"));

export const Route = createFileRoute("/bim/$modeloId")({
  head: () => ({ meta: [{ title: "Modelo 3D — CheckObra" }] }),
  validateSearch: (s: Record<string, unknown>): { isolar?: string } =>
    typeof s["isolar"] === "string" && s["isolar"] ? { isolar: s["isolar"] } : {},
  component: Page,
});

const Carregando = () => (
  <p role="status" className="obra-card mx-4 mt-2 p-5 text-center text-obra-suave">
    Preparando o visualizador 3D…
  </p>
);

function Page() {
  const { modeloId } = Route.useParams();
  const { isolar } = Route.useSearch();
  return (
    <ClientOnly fallback={<Carregando />}>
      <Suspense fallback={<Carregando />}>
        <VisualizadorBim modeloIds={[modeloId]} {...(isolar ? { isolar } : {})} />
      </Suspense>
    </ClientOnly>
  );
}
