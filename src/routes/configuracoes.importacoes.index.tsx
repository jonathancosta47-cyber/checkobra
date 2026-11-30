import { createFileRoute, Link } from "@tanstack/react-router";
import { Calculator, CalendarRange, ChevronRight, Database, type LucideIcon } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia, useSuperAdmin } from "@/components/AcessoConfig";
import { HistoricoImportacoes } from "@/components/HistoricoImportacoes";

export const Route = createFileRoute("/configuracoes/importacoes/")({
  head: () => ({ meta: [{ title: "Importações — CheckObra" }] }),
  component: Page,
});

// Cada tipo de importação é uma opção desta lista (pronta para receber outras no futuro).
type Opcao = {
  to:
    | "/configuracoes/importacoes/cronograma"
    | "/configuracoes/importacoes/orcamento"
    | "/configuracoes/importacoes/sinapi";
  titulo: string;
  desc: string;
  Icone: LucideIcon;
  soSuperAdmin?: boolean;
};
const OPCOES: Opcao[] = [
  {
    to: "/configuracoes/importacoes/cronograma",
    titulo: "Importar cronograma",
    desc: "MS Project (XML) ou planilha (CSV/XLSX) para as tarefas do Last Planner",
    Icone: CalendarRange,
  },
  {
    to: "/configuracoes/importacoes/orcamento",
    titulo: "Importar planilha orçamentária",
    desc: "Excel ou CSV com itens, códigos SINAPI, quantidades e custos",
    Icone: Calculator,
  },
  {
    to: "/configuracoes/importacoes/sinapi",
    titulo: "Base SINAPI",
    desc: "Relatório mensal da Caixa (XLSX): insumos, composições e analítico",
    Icone: Database,
    soSuperAdmin: true,
  },
];

function Page() {
  const superAdmin = useSuperAdmin();
  const opcoes = OPCOES.filter((o) => !o.soSuperAdmin || superAdmin);
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia>
          <ul className="obra-card divide-y divide-obra-borda overflow-hidden">
            {opcoes.map(({ to, titulo, desc, Icone }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="flex min-h-18 items-center gap-3 px-4 py-4 transition hover:bg-obra-fundo"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-obra-laranja text-obra-grafite">
                    <Icone className="h-6 w-6" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold text-obra-grafite">{titulo}</span>
                    <span className="block text-sm text-obra-suave">{desc}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <HistoricoImportacoes />
        </SoGerencia>
      </div>
    </Pagina>
  );
}
