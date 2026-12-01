// Botão "Ver no modelo 3D" nas telas da tarefa, da FVS e do chamado: abre o visualizador já
// isolando os elementos vinculados ou o pavimento do registro. Some se não houver modelo ligado.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Box } from "lucide-react";
import {
  listarModelos,
  pavimentosDosModelos,
  vinculosDoRegistro,
  type TipoVinculo,
} from "@/lib/bim-store";
import { listarLocais } from "@/lib/empreendimentos-store";
import { pavimentoDoLocal } from "@/lib/bim-4d";
import { modeloParaAbrir, paramIsolar } from "@/lib/bim-acoes";

export function VerNoModelo({
  empreendimentoId,
  localId,
  tipo,
  refId,
}: {
  empreendimentoId: string;
  localId: string | null;
  tipo: TipoVinculo;
  refId: string;
}) {
  const [alvo, setAlvo] = useState<{ modeloId: string; isolar: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const modelos = await listarModelos(empreendimentoId);
      if (!modelos.some((m) => m.status === "pronto")) return;
      const [pavs, vinculos, locais] = await Promise.all([
        pavimentosDosModelos(modelos.map((m) => m.id)),
        vinculosDoRegistro(tipo, refId),
        listarLocais([empreendimentoId]),
      ]);
      const r = modeloParaAbrir(modelos, pavs, pavimentoDoLocal(locais)(localId), vinculos);
      if (vivo && r) setAlvo({ modeloId: r.modeloId, isolar: paramIsolar(r.isolar) });
    })().catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [empreendimentoId, localId, tipo, refId]);
  if (!alvo) return null;
  return (
    <Link
      to="/bim/$modeloId"
      params={{ modeloId: alvo.modeloId }}
      search={{ isolar: alvo.isolar }}
      className="obra-btn-claro w-full text-sm"
    >
      <Box className="h-5 w-5" aria-hidden /> Ver no modelo 3D
    </Link>
  );
}
