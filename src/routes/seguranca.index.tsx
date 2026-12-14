// Segurança do Trabalho › Painel: indicadores de SST da obra, relatórios e Modo TV.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Painel } from "@/components/sst/Painel";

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
      <Painel />
    </TelaSst>
  ),
});
