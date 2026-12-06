// Carrega a assinatura da empresa logada uma vez (e de novo ao voltar para a aba) e libera os
// módulos com a mesma regra do banco; mais a faixa do topo e a tela "fora do plano".
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Lock, Mail, TriangleAlert } from "lucide-react";
import {
  faixa as faixaDe,
  linkContato,
  modulosLiberados,
  podeEscrever,
  situacao as situacaoDe,
} from "@/lib/assinatura";
import { carregarMinhaAssinatura, regrasDe, type DadosAssinatura } from "@/lib/assinatura-store";
import { AssinaturaCtx, useAssinatura, type ValorAssinatura } from "./assinatura-contexto";

export function AssinaturaProvider({ children }: { children: ReactNode }) {
  const [dados, setDados] = useState<DadosAssinatura | null>(null);
  const [carregando, setCarregando] = useState(true);
  const recarregar = useCallback(() => {
    carregarMinhaAssinatura()
      .then(setDados)
      .catch(() => setDados(null))
      .finally(() => setCarregando(false));
  }, []);
  useEffect(() => {
    recarregar();
    const ao = () => document.visibilityState === "visible" && recarregar();
    document.addEventListener("visibilitychange", ao);
    return () => document.removeEventListener("visibilitychange", ao);
  }, [recarregar]);

  const valor = useMemo<ValorAssinatura>(() => {
    if (!dados)
      return {
        dados: null,
        carregando,
        regras: null,
        situacao: null,
        faixa: null,
        podeEscrever: true,
        liberado: () => true,
        nomeModulo: (m) => m,
        recarregar,
      };
    const regras = regrasDe(dados);
    const liberados = modulosLiberados(regras);
    const s = situacaoDe(dados.assinatura, dados.config.carencia_dias, dados.config.hoje);
    return {
      dados,
      carregando,
      regras,
      situacao: s,
      faixa: faixaDe(s),
      podeEscrever: podeEscrever(dados.assinatura, dados.config.carencia_dias, dados.config.hoje),
      liberado: (m) => liberados.has(m) || !dados.catalogo.some((c) => c.chave === m),
      nomeModulo: (m) => dados.catalogo.find((c) => c.chave === m)?.nome ?? m,
      recarregar,
    };
  }, [dados, carregando, recarregar]);

  return <AssinaturaCtx.Provider value={valor}>{children}</AssinaturaCtx.Provider>;
}

// Faixa do topo: teste terminando, inadimplência, somente leitura.
export function FaixaAssinatura() {
  const { faixa } = useAssinatura();
  if (!faixa) return null;
  return (
    <div
      role="status"
      className={`no-print flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-bold ${
        faixa.tom === "alerta" ? "bg-obra-nc text-white" : "bg-obra-bege text-obra-grafite"
      }`}
    >
      <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
      <span>{faixa.texto}</span>
    </div>
  );
}

// Tela de quem abre a URL de um módulo que não faz parte do plano.
export function ModuloBloqueado({ modulo, empresa }: { modulo: string; empresa: string }) {
  const { nomeModulo, dados } = useAssinatura();
  const nome = nomeModulo(modulo);
  const descricao = dados?.catalogo.find((c) => c.chave === modulo)?.descricao ?? "";
  const contato = linkContato(dados?.config.email_comercial ?? "", nome, empresa);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 px-6 py-10 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
          <Lock className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
        </span>
        <h2 className="text-lg font-extrabold text-obra-grafite">
          Este módulo não faz parte do seu plano
        </h2>
        <p className="font-bold text-obra-grafite">{nome}</p>
        {descricao && <p className="text-sm text-obra-suave">{descricao}</p>}
        {contato ? (
          <a href={contato} className="obra-btn mx-auto w-full max-w-xs">
            <Mail className="h-5 w-5" aria-hidden /> Falar com o administrador
          </a>
        ) : (
          <p className="text-sm text-obra-suave">
            Fale com o administrador da sua empresa para liberar.
          </p>
        )}
        {dados?.config.whatsapp_comercial && (
          <p className="text-xs text-obra-suave">WhatsApp: {dados.config.whatsapp_comercial}</p>
        )}
      </div>
    </main>
  );
}
