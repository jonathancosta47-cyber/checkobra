import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Anexo em PDF de um cartão do Kanban aberto no visualizador (só leitura).
const TelaAnexoPdf = lazy(() => import("@/components/projetos/pdf/TelaAnexoPdf"));

export const Route = createFileRoute("/projetos/anexo/$id")({
  head: () => ({ meta: [{ title: "Anexo em PDF — CheckObra" }] }),
  component: Page,
});

const Carregando = () => (
  <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
    Preparando o visualizador de PDF…
  </p>
);

function Page() {
  const { id } = Route.useParams();
  return (
    <div className="mx-auto w-full max-w-7xl px-2 sm:px-4">
      <ClientOnly fallback={<Carregando />}>
        <Suspense fallback={<Carregando />}>
          <TelaAnexoPdf id={id} />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
