// Gestão de Suprimentos › Estoque: saldo, movimentações, inventário, retiradas, relatórios,
// etiquetas e configuração do almoxarifado da obra.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PackageCheck } from "lucide-react";
import { useAssinatura } from "@/components/assinatura-contexto";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarPedidosCompra } from "@/lib/pedidos-store";
import { pedidoAReceber } from "@/lib/suprimentos-fluxo";
import { AbaEstoque, type SecaoEstoque } from "@/components/estoque/AbaEstoque";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";

const SECOES: SecaoEstoque[] = [
  "saldo",
  "movimentar",
  "inventario",
  "requisicoes",
  "relatorios",
  "etiquetas",
  "configurar",
];

export const Route = createFileRoute("/suprimentos/estoque")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { secao?: SecaoEstoque | undefined; item?: string | undefined } => ({
    ...(SECOES.includes(s["secao"] as SecaoEstoque) ? { secao: s["secao"] as SecaoEstoque } : {}),
    ...(typeof s["item"] === "string" ? { item: s["item"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Estoque — CheckObra" }] }),
  component: TelaEstoque,
});

function TelaEstoque() {
  const { secao = "saldo", item } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-6">
      <div className="relative z-10 -mt-7 space-y-3">
        <div className="obra-card p-3">
          <AbasSuprimentos />
        </div>
        <PedidosAReceber />
        <AbaEstoque
          secao={secao}
          item={item ?? null}
          onSecao={(sec) =>
            void navigate({ search: () => (sec === "saldo" ? {} : { secao: sec }) })
          }
        />
      </div>
    </main>
  );
}

// O material chega na obra: atalho para os pedidos de compra a receber (da obra escolhida).
function PedidosAReceber() {
  const { liberado } = useAssinatura();
  const { atual } = useEmpreendimentos();
  const [n, setN] = useState(0);
  const comPedidos = liberado("suprimentos_pedidos");
  useEffect(() => {
    if (!comPedidos) return;
    listarPedidosCompra()
      .then((l) =>
        setN(
          l.filter((o) => pedidoAReceber(o.status) && (!atual || o.empreendimento_id === atual.id))
            .length,
        ),
      )
      .catch(() => setN(0));
  }, [comPedidos, atual]);
  if (!n) return null;
  return (
    <Link
      to="/suprimentos/pedidos"
      className="flex min-h-12 w-full items-center gap-2 rounded-2xl border border-obra-laranja bg-obra-card px-3 py-2 text-sm font-bold text-obra-grafite"
    >
      <PackageCheck className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {n} {n === 1 ? "pedido de compra a receber" : "pedidos de compra a receber"}
        {atual ? ` em ${atual.nome}` : ""}
      </span>
      <span className="obra-link shrink-0">Receber pedido</span>
    </Link>
  );
}
