// Gestão de Pessoas › Painel (quem só bate ponto vai direto para a aba Ponto).
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { usePerfil } from "@/components/PerfilContext";
import { ehPortaria, TelaGp } from "@/components/gp/comum";
import { Painel } from "@/components/gp/Painel";

export const Route = createFileRoute("/pessoas/")({
  head: () => ({
    meta: [
      { title: "Gestão de Pessoas — CheckObra" },
      {
        name: "description",
        content: "Ponto com geolocalização, acesso de terceiros, fechamento e alocação por CNO.",
      },
    ],
  }),
  component: PainelGp,
});

function PainelGp() {
  const perfil = usePerfil();
  if (!ehPortaria(perfil.papel)) return <Navigate to="/pessoas/ponto" replace />;
  return <TelaGp titulo="Gestão de Pessoas">{(cfg) => <Painel cfg={cfg} />}</TelaGp>;
}
