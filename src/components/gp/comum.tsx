// Peças da Gestão de Pessoas: barra de abas (rota própria cada, só as do papel), preparo no 1º
// acesso e o aviso "Ponto em implantação" enquanto o admin master não liberar.
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Users } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { lerConfigGp, prepararGp, type ConfigGp } from "@/lib/gp-store";

export const ehRh = (papel: string) => papel === "admin_empresa" || papel === "rh";
export const ehGestorGp = (papel: string) =>
  ehRh(papel) || papel === "gestor_obra" || papel === "engenheiro";
export const ehPortaria = (papel: string) =>
  ehGestorGp(papel) ||
  papel === "portaria" ||
  papel === "tecnico_seguranca" ||
  papel === "engenheiro_seguranca";

type Destino =
  | "/pessoas"
  | "/pessoas/ponto"
  | "/pessoas/espelhos"
  | "/pessoas/fechamento"
  | "/pessoas/efetivo"
  | "/pessoas/alocacao"
  | "/pessoas/cadastro"
  | "/pessoas/configuracoes";
const ABAS: { v: string; l: string; to: Destino; pode: (papel: string) => boolean }[] = [
  { v: "painel", l: "Painel", to: "/pessoas", pode: ehPortaria },
  { v: "ponto", l: "Ponto", to: "/pessoas/ponto", pode: () => true },
  { v: "espelhos", l: "Espelhos", to: "/pessoas/espelhos", pode: () => true },
  { v: "fechamento", l: "Fechamento", to: "/pessoas/fechamento", pode: ehGestorGp },
  { v: "efetivo", l: "Efetivo", to: "/pessoas/efetivo", pode: ehPortaria },
  { v: "alocacao", l: "Alocação CNO", to: "/pessoas/alocacao", pode: ehGestorGp },
  { v: "cadastro", l: "Pessoas", to: "/pessoas/cadastro", pode: ehRh },
  { v: "configuracoes", l: "Configurações", to: "/pessoas/configuracoes", pode: ehGestorGp },
];
const abaDaRota = (p: string) => {
  const s = p.replace(/\/+$/, "");
  return (
    ABAS.find((a) => a.v !== "painel" && (s === a.to || s.startsWith(a.to + "/")))?.v ?? "painel"
  );
};

export function useConfigGp() {
  const [cfg, setCfg] = useState<ConfigGp | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    prepararGp()
      .then(lerConfigGp)
      .then(setCfg)
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível abrir a Gestão de Pessoas."),
      );
  }, []);
  return { cfg, erro };
}

export function AvisoImplantacao({ cfg }: { cfg: ConfigGp | null }) {
  if (!cfg || cfg.ponto_oficial_liberado) return null;
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-xl bg-obra-bege p-3 text-sm font-bold text-obra-grafite"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-obra-laranja-texto" aria-hidden />
      Ponto em implantação — validar requisitos da Portaria 671 antes de usar como registro oficial.
    </p>
  );
}

export function TelaGp({
  titulo,
  acoes,
  children,
  largura = "max-w-5xl",
}: {
  titulo: string;
  acoes?: ReactNode;
  children: (cfg: ConfigGp) => ReactNode;
  largura?: string;
}) {
  const perfil = usePerfil();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ativa = abaDaRota(pathname);
  const barra = useRef<HTMLElement>(null);
  const { cfg, erro } = useConfigGp();
  const abas = ABAS.filter((a) => a.pode(perfil.papel));
  useEffect(() => {
    barra.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [ativa]);
  return (
    <main className={`mx-auto w-full ${largura} px-4 pb-6`}>
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        {abas.length > 1 && (
          <nav
            ref={barra}
            aria-label="Gestão de Pessoas"
            className="-mx-3 flex max-w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:max-w-[calc(100%+2rem)] sm:px-4"
          >
            {abas.map((a) => (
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
        )}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-extrabold text-obra-grafite">
            <Users className="h-5 w-5 shrink-0" aria-hidden /> {titulo}
          </h2>
          {acoes}
        </div>
        <AvisoImplantacao cfg={cfg} />
      </div>
      {erro ? (
        <p role="alert" className="obra-alerta-erro mt-3">
          {erro}
        </p>
      ) : !cfg ? (
        <p role="status" className="mt-4 text-center text-obra-suave">
          Carregando…
        </p>
      ) : (
        <div className="mt-3 space-y-3">{children(cfg)}</div>
      )}
    </main>
  );
}

export function SemObra() {
  return <p className="obra-card p-4 text-sm text-obra-suave">Escolha uma obra no topo da tela.</p>;
}
