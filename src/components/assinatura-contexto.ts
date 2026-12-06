// Contexto da assinatura (plano, situação, módulos liberados, limites). O provedor fica em
// AssinaturaContext.tsx; aqui só o contexto e o hook (separados para o fast refresh).
import { createContext, useContext } from "react";
import type { Faixa, RegrasModulos, Situacao } from "@/lib/assinatura";
import type { DadosAssinatura } from "@/lib/assinatura-store";

export interface ValorAssinatura {
  dados: DadosAssinatura | null; // null = carregando ou sem empresa
  carregando: boolean;
  regras: RegrasModulos | null;
  situacao: Situacao | null;
  faixa: Faixa | null;
  podeEscrever: boolean;
  liberado: (modulo: string) => boolean; // enquanto carrega, tudo liberado (o banco protege)
  nomeModulo: (modulo: string) => string;
  recarregar: () => void;
}

export const AssinaturaCtx = createContext<ValorAssinatura | null>(null);

const SEM_PROVEDOR: ValorAssinatura = {
  dados: null,
  carregando: false,
  regras: null,
  situacao: null,
  faixa: null,
  podeEscrever: true,
  liberado: () => true,
  nomeModulo: (m) => m,
  recarregar: () => undefined,
};

export const useAssinatura = () => useContext(AssinaturaCtx) ?? SEM_PROVEDOR;
