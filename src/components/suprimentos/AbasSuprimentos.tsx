// Barra de abas da Gestão de Suprimentos, na ordem do fluxo da obra. Cada aba é rota própria; as
// abas de módulos não liberados somem. No celular a barra rola na horizontal e a aba ativa é
// trazida para o meio da tela.
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useAssinatura } from "@/components/assinatura-contexto";

export type AbaSup = "demandas" | "requisicoes" | "cotacoes" | "pedidos" | "estoque";

export const ABAS_SUP: {
  v: AbaSup;
  l: string;
  to:
    | "/suprimentos"
    | "/suprimentos/requisicoes"
    | "/suprimentos/cotacoes"
    | "/suprimentos/pedidos"
    | "/suprimentos/estoque";
  modulo: string;
}[] = [
  { v: "demandas", l: "Demandas", to: "/suprimentos", modulo: "suprimentos" },
  {
    v: "requisicoes",
    l: "Requisições",
    to: "/suprimentos/requisicoes",
    modulo: "suprimentos_requisicoes",
  },
  {
    v: "cotacoes",
    l: "Cotações (Equalizações)",
    to: "/suprimentos/cotacoes",
    modulo: "suprimentos_cotacoes",
  },
  { v: "pedidos", l: "Pedidos", to: "/suprimentos/pedidos", modulo: "suprimentos_pedidos" },
  { v: "estoque", l: "Estoque", to: "/suprimentos/estoque", modulo: "estoque" },
];

export function abaDaRota(pathname: string): AbaSup {
  const p = pathname.replace(/\/+$/, "");
  const achada = ABAS_SUP.find(
    (a) => a.v !== "demandas" && (p === a.to || p.startsWith(a.to + "/")),
  );
  return achada?.v ?? "demandas";
}

export function AbasSuprimentos() {
  const { liberado } = useAssinatura();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ativa = abaDaRota(pathname);
  const barra = useRef<HTMLElement>(null);
  const visiveis = ABAS_SUP.filter((a) => a.v === ativa || liberado(a.modulo));

  useEffect(() => {
    const el = barra.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [ativa]);

  if (visiveis.length < 2) return null;
  return (
    <nav
      ref={barra}
      aria-label="Gestão de Suprimentos"
      className="-mx-3 flex max-w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:max-w-[calc(100%+2rem)] sm:px-4"
    >
      {visiveis.map((a) => (
        <Link
          key={a.v}
          to={a.to}
          aria-current={a.v === ativa ? "page" : undefined}
          className={`flex min-h-12 shrink-0 items-center rounded-full border px-4 text-sm font-bold whitespace-nowrap transition ${
            a.v === ativa
              ? "border-obra-laranja bg-obra-laranja text-obra-grafite"
              : "border-obra-borda bg-obra-card text-obra-suave"
          }`}
        >
          {a.l}
        </Link>
      ))}
    </nav>
  );
}
