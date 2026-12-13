// Peças da Segurança do Trabalho: barra de abas (rota própria cada), preparo no 1º acesso (modelos
// base da empresa), aviso de modelo e selos de situação/vencimento.
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HardHat, Settings } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { prepararSst } from "@/lib/sst-store";
import {
  AVISO_MODELO,
  gestorSst,
  ROTULO_SITUACAO,
  ROTULO_VENCIMENTO,
  TOM_SITUACAO,
  vencimento,
  type Situacao,
} from "@/lib/sst";

export const ABAS_SST = [
  { v: "painel", l: "Painel", to: "/seguranca" },
  { v: "inspecoes", l: "Inspeções", to: "/seguranca/inspecoes" },
  { v: "pt", l: "PT", to: "/seguranca/pt" },
  { v: "dds", l: "DDS", to: "/seguranca/dds" },
  { v: "ocorrencias", l: "Ocorrências", to: "/seguranca/ocorrencias" },
  { v: "epi", l: "EPI", to: "/seguranca/epi" },
  { v: "trabalhadores", l: "Trabalhadores", to: "/seguranca/trabalhadores" },
  { v: "documentos", l: "Documentos", to: "/seguranca/documentos" },
] as const;
export type AbaSst = (typeof ABAS_SST)[number]["v"];

export function abaSstDaRota(pathname: string): AbaSst {
  const p = pathname.replace(/\/+$/, "");
  return (
    ABAS_SST.find((a) => a.v !== "painel" && (p === a.to || p.startsWith(a.to + "/")))?.v ??
    "painel"
  );
}

let preparado: Promise<void> | null = null;
// Cria a configuração, os modelos de inspeção, os requisitos e os temas de DDS no 1º acesso.
export function useSstPronto() {
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    preparado ??= prepararSst().catch((e: unknown) => {
      preparado = null;
      throw e;
    });
    preparado
      .then(() => setPronto(true))
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível abrir a Segurança do Trabalho."),
      );
  }, []);
  return { pronto, erro };
}

// Moldura das telas do módulo: barra de abas, título e o atalho de configuração.
export function TelaSst({
  titulo,
  acoes,
  children,
  largura = "max-w-5xl",
}: {
  titulo: string;
  acoes?: ReactNode;
  children: ReactNode;
  largura?: string;
}) {
  const perfil = usePerfil();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ativa = abaSstDaRota(pathname);
  const barra = useRef<HTMLElement>(null);
  const { pronto, erro } = useSstPronto();
  useEffect(() => {
    barra.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [ativa]);
  return (
    <main className={`mx-auto w-full ${largura} px-4 pb-6`}>
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <nav
          ref={barra}
          aria-label="Segurança do Trabalho"
          className="-mx-3 flex max-w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:max-w-[calc(100%+2rem)] sm:px-4"
        >
          {ABAS_SST.map((a) => (
            <Link
              key={a.v}
              to={a.to}
              aria-current={a.v === ativa ? "page" : undefined}
              className={`flex min-h-12 shrink-0 items-center rounded-full border px-4 text-sm font-bold whitespace-nowrap ${
                a.v === ativa
                  ? "border-obra-laranja bg-obra-laranja text-obra-grafite"
                  : "border-obra-borda bg-obra-card text-obra-suave"
              }`}
            >
              {a.l}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-extrabold text-obra-grafite">
            <HardHat className="h-5 w-5 shrink-0" aria-hidden /> {titulo}
          </h2>
          {gestorSst(perfil.papel) && (
            <Link
              to="/configuracoes/seguranca"
              className="obra-icone-btn"
              aria-label="Configurações de segurança"
            >
              <Settings className="h-5 w-5" aria-hidden />
            </Link>
          )}
          {acoes}
        </div>
      </div>
      {erro ? (
        <p role="alert" className="obra-alerta-erro mt-3">
          {erro}
        </p>
      ) : !pronto ? (
        <p role="status" className="mt-4 text-center text-obra-suave">
          Carregando…
        </p>
      ) : (
        <div className="mt-3 space-y-3">{children}</div>
      )}
    </main>
  );
}

export const AvisoModelo = () => (
  <p className="rounded-xl bg-obra-bege p-2 text-xs font-bold text-obra-grafite">{AVISO_MODELO}</p>
);

export const SeloSituacao = ({ s }: { s: Situacao }) => (
  <Etiqueta tom={TOM_SITUACAO[s]}>{ROTULO_SITUACAO[s]}</Etiqueta>
);

export function SeloValidade({ validade, hoje }: { validade: string | null; hoje: string }) {
  const v = vencimento(validade, hoje);
  if (v === "sem_validade") return null;
  return (
    <Etiqueta tom={v === "vencido" ? "nc" : v === "vencendo" ? "andamento" : "ok"}>
      {ROTULO_VENCIMENTO[v]}
    </Etiqueta>
  );
}

// Seleção da obra (a atual do app) para as telas por obra.
export function SemObra() {
  return (
    <p className="obra-card p-4 text-sm text-obra-suave">
      Escolha uma obra no topo da tela para ver os dados de segurança dela.
    </p>
  );
}
