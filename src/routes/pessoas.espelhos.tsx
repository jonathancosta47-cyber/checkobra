// Gestão de Pessoas › Espelhos.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Espelhos } from "@/components/gp/Espelho";

export const Route = createFileRoute("/pessoas/espelhos")({
  head: () => ({ meta: [{ title: "Espelhos — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Espelho de ponto" largura="max-w-6xl">
      {(cfg) => <Espelhos cfg={cfg} />}
    </TelaGp>
  ),
});
