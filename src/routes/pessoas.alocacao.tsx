// Gestão de Pessoas › Alocação CNO.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Alocacao } from "@/components/gp/Alocacao";

export const Route = createFileRoute("/pessoas/alocacao")({
  head: () => ({ meta: [{ title: "Alocação CNO — Gestão de Pessoas — CheckObra" }] }),
  component: () => <TelaGp titulo="Alocação por CNO">{() => <Alocacao />}</TelaGp>,
});
