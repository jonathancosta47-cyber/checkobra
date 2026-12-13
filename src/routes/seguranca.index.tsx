// Segurança do Trabalho › Painel: indicadores de SST da obra.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/")({
  head: () => ({
    meta: [
      { title: "Segurança do Trabalho — CheckObra" },
      {
        name: "description",
        content: "Inspeções por NR, PT, DDS, EPI, ocorrências, documentos e indicadores de SST.",
      },
    ],
  }),
  component: () => (
    <TelaSst titulo="Segurança do Trabalho">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
