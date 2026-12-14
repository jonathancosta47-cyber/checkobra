// Segurança do Trabalho › Trabalhadores.
import { createFileRoute } from "@tanstack/react-router";
import { TelaSst } from "@/components/sst/comum";
import { Trabalhadores } from "@/components/sst/Trabalhadores";

export const Route = createFileRoute("/seguranca/trabalhadores")({
  head: () => ({ meta: [{ title: "Trabalhadores — Segurança do Trabalho — CheckObra" }] }),
  component: () => (
    <TelaSst titulo="Trabalhadores">
      <Trabalhadores />
    </TelaSst>
  ),
});
