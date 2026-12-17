import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Visualizador de PDF da Gestão de Projetos: só no navegador e carregado sob demanda (o pdf.js
// fica num pedaço separado). ?pagina=3 abre na página; ?marcacao=<id> abre na marcação;
// ?comparar=<id> compara com outra revisão do mesmo documento.
const TelaDocumentoPdf = lazy(() => import("@/components/projetos/pdf/TelaDocumentoPdf"));

interface Busca {
  pagina?: number;
  marcacao?: string;
  comparar?: string;
}

export const Route = createFileRoute("/projetos/documentos/$id")({
  head: () => ({ meta: [{ title: "Documento — CheckObra" }] }),
  validateSearch: (s: Record<string, unknown>): Busca => {
    const pagina = Number(s["pagina"]);
    return {
      ...(Number.isInteger(pagina) && pagina > 0 ? { pagina } : {}),
      ...(typeof s["marcacao"] === "string" && s["marcacao"] ? { marcacao: s["marcacao"] } : {}),
      ...(typeof s["comparar"] === "string" && s["comparar"] ? { comparar: s["comparar"] } : {}),
    };
  },
  component: Page,
});

const Carregando = () => (
  <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
    Preparando o visualizador de PDF…
  </p>
);

function Page() {
  const { id } = Route.useParams();
  const { pagina, marcacao, comparar } = Route.useSearch();
  return (
    <div className="mx-auto w-full max-w-7xl px-2 sm:px-4">
      <ClientOnly fallback={<Carregando />}>
        <Suspense fallback={<Carregando />}>
          <TelaDocumentoPdf id={id} pagina={pagina} marcacao={marcacao} comparar={comparar} />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
