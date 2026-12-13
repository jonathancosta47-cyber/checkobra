// Segurança do Trabalho › Ocorrências.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/ocorrencias")({
  head: () => ({ meta: [{ title: "Ocorrências — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Ocorrências">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
