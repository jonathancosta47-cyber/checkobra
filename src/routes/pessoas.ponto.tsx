// Gestão de Pessoas › Ponto: o trabalhador bate o ponto no celular; a portaria abre o totem.
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { ehPortaria, TelaGp } from "@/components/gp/comum";
import { BaterPonto } from "@/components/gp/BaterPonto";
import { Totem } from "@/components/gp/Totem";
import type { ConfigGp } from "@/lib/gp-store";

export const Route = createFileRoute("/pessoas/ponto")({
  head: () => ({ meta: [{ title: "Ponto — Gestão de Pessoas — CheckObra" }] }),
  component: () => <TelaGp titulo="Ponto">{(cfg) => <Ponto cfg={cfg} />}</TelaGp>,
});

function Ponto({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const portaria = ehPortaria(perfil.papel);
  const [aba, setAba] = useState<"totem" | "meu">(portaria ? "totem" : "meu");
  if (!portaria) return <BaterPonto cfg={cfg} />;
  return (
    <>
      <div className="obra-card p-3">
        <Pilulas
          label="Ponto"
          opcoes={[
            { v: "totem" as const, l: "Totem da portaria" },
            { v: "meu" as const, l: "Meu ponto" },
          ]}
          valor={aba}
          onChange={setAba}
        />
      </div>
      {aba === "totem" ? <Totem /> : <BaterPonto cfg={cfg} />}
    </>
  );
}
