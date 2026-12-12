import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Calculator,
  CalendarRange,
  ChevronRight,
  Database,
  Link2,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { ATIVIDADES } from "@/lib/sequenciamento";
import { revincular, type ResultadoRevincular } from "@/lib/vinculo-store";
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
    | "/configuracoes/importacoes/sinapi"
    | "/planejamento/vinculos";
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
    to: "/planejamento/vinculos",
    titulo: "Vínculos cronograma × tarefas",
    desc: "Itens do cronograma, tarefas do Prazo e o que ficou sem vínculo",
    Icone: Link2,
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
          <Revincular />
          <HistoricoImportacoes />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

// Recalcula pavimento/atividade de todas as tarefas da obra e funde as tarefas do Prazo que repetem
// itens do cronograma (o mesmo que roda depois de cada importação).
function Revincular() {
  const { atual } = useEmpreendimentos();
  const [ocupado, setOcupado] = useState(false);
  const [r, setR] = useState<ResultadoRevincular | null>(null);
  const [erro, setErro] = useState("");
  if (!atual) return null;
  const rodar = async () => {
    setOcupado(true);
    setErro("");
    try {
      setR(await revincular(atual.id, ATIVIDADES, { recalcularCodigos: true }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível revincular.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section className="obra-card space-y-3 p-4">
      <div>
        <h2 className="font-extrabold text-obra-grafite">Revincular {atual.nome}</h2>
        <p className="text-sm text-obra-suave">
          Recalcula a atividade da sequência (pelos nomes do cronograma), torre e pavimento de cada
          item e vincula as tarefas do Prazo repetidas. Não mexe no que foi corrigido à mão e
          avanços nunca são apagados.
        </p>
      </div>
      <button
        type="button"
        className="obra-btn w-full text-sm sm:w-auto"
        disabled={ocupado}
        onClick={() => void rodar()}
      >
        <RefreshCw className={`h-5 w-5 ${ocupado ? "animate-spin" : ""}`} aria-hidden />
        {ocupado ? "Revinculando…" : "Revincular"}
      </button>
      {r && (
        <p role="status" className="text-sm text-obra-grafite">
          {r.total} tarefas conferidas · {r.codigos} com atividade da sequência corrigida ·{" "}
          {r.atualizadas} com chave atualizada · {r.fundidas} vinculadas · {r.semChave} sem
          pavimento ou atividade.
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}
