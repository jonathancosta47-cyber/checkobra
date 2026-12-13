// Gestão de Suprimentos › Cotações (Equalizações): suprimentos recebe as requisições, convida
// fornecedores, equaliza as propostas e aprova por alçada.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AbaCotacoes, type SecaoCotacoes } from "@/components/cotacoes/AbaCotacoes";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";

export const Route = createFileRoute("/suprimentos/cotacoes")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { cot?: SecaoCotacoes | undefined; pedido?: string | undefined } => ({
    ...(s["cot"] === "requisicoes" || s["cot"] === "fornecedores" ? { cot: s["cot"] } : {}),
    ...(typeof s["pedido"] === "string" ? { pedido: s["pedido"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Cotações — CheckObra" }] }),
  component: TelaCotacoes,
});

function TelaCotacoes() {
  const { cot = "pedidos", pedido } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <main className="mx-auto w-full max-w-[100rem] px-4 pb-6">
      <div className="relative z-10 -mt-7 space-y-3">
        <div className="obra-card p-3">
          <AbasSuprimentos />
        </div>
        <AbaCotacoes
          secao={cot}
          pedido={pedido ?? null}
          onNavegar={(n) =>
            void navigate({
              search: (s) => {
                const secaoNova = n.secao ?? s.cot ?? "pedidos";
                const pedidoNovo = n.pedido === undefined ? s.pedido : n.pedido;
                return {
                  ...(secaoNova !== "pedidos" ? { cot: secaoNova } : {}),
                  ...(pedidoNovo ? { pedido: pedidoNovo } : {}),
                };
              },
            })
          }
        />
      </div>
    </main>
  );
}
