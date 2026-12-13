// Segurança do Trabalho › EPI.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Epi } from "@/components/sst/Epi";

export const Route = createFileRoute("/seguranca/epi")({
  head: () => ({ meta: [{ title: "EPI — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="EPI (NR-06)">
      <Epi />
    </TelaSst>
  ),
});
