// Contador de pendências do ícone Qualidade (vistorias com pendência + FVS com NC) do
// empreendimento atual; recarrega ao trocar de empreendimento e ao voltar para a aba.
import { useEffect, useState } from "react";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarVistoriasComLocal } from "@/lib/delivery-store";
import { listarInspecoes } from "@/lib/fvs-store";
import { pendenciasQualidade } from "@/lib/modules";

export function usePendenciasQualidade(ativo: boolean, liberado: (m: string) => boolean) {
  const { atual } = useEmpreendimentos();
  const [n, setN] = useState(0);
  const v = liberado("vistorias");
  const f = liberado("fvs");
  useEffect(() => {
    if (!ativo || !atual) return;
    let vivo = true;
    const carregar = () =>
      Promise.all([
        v ? listarVistoriasComLocal(atual.id).catch(() => []) : Promise.resolve([]),
        f ? listarInspecoes(atual.id).catch(() => []) : Promise.resolve([]),
      ]).then(([vs, fs]) => {
        if (vivo)
          setN(
            pendenciasQualidade(
              vs.map((x) => x.delivery),
              fs,
            ),
          );
      });
    void carregar();
    const ao = () => document.visibilityState === "visible" && void carregar();
    document.addEventListener("visibilitychange", ao);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", ao);
    };
  }, [ativo, atual, v, f]);
  return n;
}
