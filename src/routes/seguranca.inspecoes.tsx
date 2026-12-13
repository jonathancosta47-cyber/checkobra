// Segurança do Trabalho › Inspeções.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/inspecoes")({
  head: () => ({ meta: [{ title: "Inspeções — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Inspeções de segurança">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
