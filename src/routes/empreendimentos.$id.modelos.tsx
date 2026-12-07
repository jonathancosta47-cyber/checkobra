import { createFileRoute } from "@tanstack/react-router";
import { ModelosDoEmpreendimento } from "@/components/bim/ModelosDoEmpreendimento";

// Modelos BIM de um empreendimento (também é a aba "Modelos BIM" de Projetos).
export const Route = createFileRoute("/empreendimentos/$id/modelos")({
  head: () => ({ meta: [{ title: "Modelos BIM — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <ModelosDoEmpreendimento id={id} />;
}
