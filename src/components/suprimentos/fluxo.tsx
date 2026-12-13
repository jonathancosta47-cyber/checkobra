// Peças visuais do fluxo REQUISIÇÃO → COTAÇÃO → APROVAÇÃO → PEDIDO → ENTREGA: selos de situação e
// de prazo e a linha do tempo da requisição (cada passo com ícone de formato próprio, além da cor).
import { Link } from "@tanstack/react-router";
import { Check, Circle, CircleDot, Minus } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { dataCurta } from "@/lib/last-planner";
import {
  linhaDoTempo,
  ROTULO_PRAZO,
  ROTULO_STATUS_REQ,
  situacaoDoPrazo,
  TOM_PRAZO,
  TOM_STATUS_REQ,
  type CotacaoResumo,
  type EstadoPasso,
  type PedidoResumo,
  type StatusReq,
} from "@/lib/suprimentos-fluxo";

export const statusReq = (s: string): StatusReq =>
  (s in ROTULO_STATUS_REQ ? s : "enviada") as StatusReq;

export function SeloStatusReq({ status }: { status: string }) {
  const s = statusReq(status);
  return <Etiqueta tom={TOM_STATUS_REQ[s]}>{ROTULO_STATUS_REQ[s]}</Etiqueta>;
}

export function SeloPrazo({
  r,
  hoje,
}: {
  r: {
    status: string;
    data_necessaria: string | null;
    data_limite_pedido: string | null;
    data_prevista_entrega: string | null;
  };
  hoje: string;
}) {
  const p = situacaoDoPrazo({ ...r, status: statusReq(r.status) }, hoje);
  if (p === "concluida" || p === "encerrada" || p === "sem_data") return null;
  return <Etiqueta tom={TOM_PRAZO[p]}>{ROTULO_PRAZO[p]}</Etiqueta>;
}

const ICONE: Record<EstadoPasso, typeof Check> = {
  feito: Check,
  atual: CircleDot,
  pendente: Circle,
  encerrado: Minus,
};
const COR: Record<EstadoPasso, string> = {
  feito: "bg-obra-ok text-white",
  atual: "bg-obra-laranja text-obra-grafite",
  pendente: "border border-dashed border-obra-borda bg-obra-card text-obra-suave",
  encerrado: "bg-obra-fundo text-obra-suave",
};

// Linha do tempo compacta (cartão) ou com links para cada etapa (detalhe).
export function LinhaDoTempoReq({
  status,
  cotacoes,
  pedidos,
  compacta = false,
}: {
  status: string;
  cotacoes: CotacaoResumo[];
  pedidos: PedidoResumo[];
  compacta?: boolean;
}) {
  const passos = linhaDoTempo(statusReq(status), cotacoes, pedidos);
  const cot = cotacoes.find((c) => c.status !== "cancelado");
  const ped = pedidos.find((p) => p.status !== "cancelado");
  return (
    <ol
      aria-label="Andamento da requisição"
      className={`grid grid-cols-5 gap-1 ${compacta ? "" : "rounded-xl bg-obra-fundo p-2"}`}
    >
      {passos.map((p) => {
        const Icone = ICONE[p.estado];
        const detalhe =
          p.etapa === "entrega" && /^\d{4}-\d{2}-\d{2}$/.test(p.detalhe)
            ? `prev. ${dataCurta(p.detalhe)}`
            : p.detalhe;
        const corpo = (
          <>
            <span
              className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full ${COR[p.estado]}`}
              aria-hidden
            >
              <Icone className="h-3.5 w-3.5" />
            </span>
            <span className="block truncate text-center text-[11px] font-bold text-obra-grafite">
              {p.rotulo}
            </span>
            {!compacta && detalhe && (
              <span className="block truncate text-center text-[10px] text-obra-suave">
                {detalhe}
              </span>
            )}
          </>
        );
        const titulo = `${p.rotulo}: ${
          { feito: "feito", atual: "agora", pendente: "a fazer", encerrado: "encerrada" }[p.estado]
        }${detalhe ? ` (${detalhe})` : ""}`;
        const link =
          compacta || p.estado === "pendente"
            ? null
            : (p.etapa === "cotacao" || p.etapa === "aprovacao") && cot
              ? ({ to: "/suprimentos/cotacoes", search: { pedido: cot.id } } as const)
              : (p.etapa === "pedido" || p.etapa === "entrega") && ped
                ? ({ to: "/suprimentos/pedidos", search: { oc: ped.id } } as const)
                : null;
        return (
          <li key={p.etapa} title={titulo} aria-label={titulo} className="min-w-0">
            {link ? (
              <Link {...link} className="block rounded-lg py-1 hover:bg-obra-card">
                {corpo}
              </Link>
            ) : (
              <span className="block py-1">{corpo}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
