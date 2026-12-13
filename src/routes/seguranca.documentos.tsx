// Segurança do Trabalho › Documentos.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { DocumentosSst } from "@/components/sst/Documentos";

export const Route = createFileRoute("/seguranca/documentos")({
  head: () => ({ meta: [{ title: "Documentos — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Documentos de SST">
      <DocumentosSst />
    </TelaSst>
  ),
});
