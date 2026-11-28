import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Calculator,
  CalendarRange,
  ChevronRight,
  Database,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia, useSuperAdmin } from "@/components/AcessoConfig";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { desfazerImportacao, listarImportacoes, type Importacao } from "@/lib/importacao-store";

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
          <Historico />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

// Importações recentes do empreendimento atual, com "Desfazer".
function Historico() {
  const { atual } = useEmpreendimentos();
  const [lista, setLista] = useState<Importacao[] | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");

  useEffect(() => {
    if (!atual) return;
    listarImportacoes(atual.id)
      .then(setLista)
      .catch(() => setErro("Não foi possível carregar as importações."));
  }, [atual]);

  if (!atual || !lista?.length) return erro ? <p className="obra-alerta-erro">{erro}</p> : null;
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Importações recentes">
      <h2 className="font-extrabold text-obra-grafite">Importações em {atual.nome}</h2>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <ul className="space-y-2">
        {lista.map((i) => (
          <li
            key={i.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-obra-borda p-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-obra-grafite">
                {i.arquivo || "Arquivo"}
              </p>
              <p className="text-xs text-obra-suave">
                {new Date(i.created_at).toLocaleString("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}{" "}
                · {i.formato.toUpperCase()} · {i.importadas} de {i.total} tarefas
              </p>
            </div>
            <button
              type="button"
              className="obra-btn-claro shrink-0 text-sm"
              disabled={ocupado === i.id}
              onClick={async () => {
                if (!window.confirm(`Apagar as ${i.importadas} tarefas desta importação?`)) return;
                setOcupado(i.id);
                setErro("");
                try {
                  await desfazerImportacao(i.id);
                  setLista((l) => (l ? l.filter((x) => x.id !== i.id) : l));
                } catch {
                  setErro("Não foi possível desfazer a importação.");
                } finally {
                  setOcupado("");
                }
              }}
            >
              <Undo2 className="h-4 w-4" aria-hidden />{" "}
              {ocupado === i.id ? "Desfazendo…" : "Desfazer"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
