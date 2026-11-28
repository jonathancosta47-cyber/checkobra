import { createFileRoute } from "@tanstack/react-router";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { NovoOrcamento } from "@/components/NovoOrcamento";

export const Route = createFileRoute("/orcamento/novo")({
  head: () => ({ meta: [{ title: "Novo orçamento — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="O orçamento é acessado pelo admin da empresa ou por um engenheiro.">
          <ComEmpreendimento>{(emp) => <NovoOrcamento key={emp.id} emp={emp} />}</ComEmpreendimento>
        </SoGerencia>
      </div>
    </Pagina>
  );
}
