// Gestão de Pessoas › Efetivo.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Efetivo } from "@/components/gp/Efetivo";

export const Route = createFileRoute("/pessoas/efetivo")({
  head: () => ({ meta: [{ title: "Efetivo — Gestão de Pessoas — CheckObra" }] }),
  component: () => <TelaGp titulo="Efetivo do dia">{() => <Efetivo />}</TelaGp>,
});
