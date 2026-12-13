// Gestão de Suprimentos › Estoque: saldo, movimentações, inventário, retiradas, relatórios,
// etiquetas e configuração do almoxarifado da obra.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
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
