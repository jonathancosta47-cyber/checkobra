// Gestão de Suprimentos › Pedidos.
import { createFileRoute } from "@tanstack/react-router";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";

export const Route = createFileRoute("/suprimentos/pedidos")({
  validateSearch: (s: Record<string, unknown>): { oc?: string | undefined } =>
    typeof s["oc"] === "string" ? { oc: s["oc"] } : {},
  head: () => ({ meta: [{ title: "Pedidos — CheckObra" }] }),
  component: Tela,
});

function Tela() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <AbasSuprimentos />
        <p className="text-sm text-obra-suave">
          Pedidos de compra e contratações gerados das cotações aprovadas.
        </p>
      </div>
    </main>
  );
}
