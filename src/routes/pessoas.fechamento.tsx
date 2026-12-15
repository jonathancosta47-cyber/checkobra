// Gestão de Pessoas › Fechamento.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Fechamento } from "@/components/gp/Fechamento";

export const Route = createFileRoute("/pessoas/fechamento")({
  head: () => ({ meta: [{ title: "Fechamento — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Fechamento do ponto" largura="max-w-6xl">
      {(cfg) => <Fechamento cfg={cfg} />}
    </TelaGp>
  ),
});
