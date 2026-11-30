import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { definirCatalogo, catalogoPersonalizado } from "@/lib/sequenciamento";
import { lerCatalogo } from "@/lib/sequenciamento-store";

// Carrega o sequenciamento da empresa (ou fica no padrão TH) para todo o app. Quando a versão da
// empresa chega ou é salva, as telas são redesenhadas com ela.
const Ctx = createContext<{ versao: number; recarregar: () => Promise<void> }>({
  versao: 0,
  recarregar: async () => {},
});

export function SequenciamentoProvider({ children }: { children: ReactNode }) {
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(async () => {
    try {
      const c = await lerCatalogo();
      const antes = catalogoPersonalizado();
      definirCatalogo(c);
      if (c || antes) setVersao((v) => v + 1);
    } catch {
      /* sem internet: segue com o que já está (padrão ou o último carregado) */
    }
  }, []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  return (
    <Ctx.Provider value={{ versao, recarregar }}>
      <div key={versao} className="contents">
        {children}
      </div>
    </Ctx.Provider>
  );
}

export const useSequenciamento = () => useContext(Ctx);
