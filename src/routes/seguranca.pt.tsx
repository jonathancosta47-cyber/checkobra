// Segurança do Trabalho › PT.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/pt")({
  head: () => ({ meta: [{ title: "PT — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Permissões de trabalho">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
