// Gestão de Pessoas › Pessoas.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Pessoas } from "@/components/gp/Pessoas";

export const Route = createFileRoute("/pessoas/cadastro")({
  head: () => ({ meta: [{ title: "Pessoas — Gestão de Pessoas — CheckObra" }] }),
  component: () => <TelaGp titulo="Pessoas">{() => <Pessoas />}</TelaGp>,
});
