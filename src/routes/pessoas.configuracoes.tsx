// Gestão de Pessoas › Configurações.
import { createFileRoute } from "@tanstack/react-router";
import { TelaGp } from "@/components/gp/comum";
import { Configuracoes } from "@/components/gp/Configuracoes";

export const Route = createFileRoute("/pessoas/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — Gestão de Pessoas — CheckObra" }] }),
  component: () => (
    <TelaGp titulo="Configurações do ponto">{(cfg) => <Configuracoes cfg={cfg} />}</TelaGp>
  ),
});
