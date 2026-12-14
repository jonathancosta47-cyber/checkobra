// Segurança do Trabalho › DDS.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Dds } from "@/components/sst/Dds";

export const Route = createFileRoute("/seguranca/dds")({
  head: () => ({ meta: [{ title: "DDS — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Diálogo diário de segurança">
      <Dds />
    </TelaSst>
  ),
});
