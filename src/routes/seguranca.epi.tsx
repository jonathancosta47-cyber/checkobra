// Segurança do Trabalho › EPI.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";

export const Route = createFileRoute("/seguranca/epi")({
  head: () => ({ meta: [{ title: "EPI — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="EPI (NR-06)">
      <p className="obra-card p-4 text-sm text-obra-suave">Em construção.</p>
    </TelaSst>
  ),
});
