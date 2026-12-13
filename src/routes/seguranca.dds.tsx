// Segurança do Trabalho › DDS.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/dds")({
  head: () => ({ meta: [{ title: "DDS — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Diálogo diário de segurança">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
