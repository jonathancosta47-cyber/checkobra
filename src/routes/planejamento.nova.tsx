import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { FormTarefa, tarefaVazia } from "@/components/FormTarefa";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { agrupadores, hojeLocal, inicioDaSemana, pacotes } from "@/lib/last-planner";
import { carregarPlanejamento, salvarTarefa } from "@/lib/last-planner-store";
import { Pagina } from "@/components/modulos";

export const Route = createFileRoute("/planejamento/nova")({
  head: () => ({ meta: [{ title: "Nova tarefa — Last Planner — CheckObra" }] }),
  component: Page,
});

function Page() {
  const perfil = usePerfil();
  return (
    <Pagina>
      {gerencia(perfil.papel) && (
        <Link
          to="/planejamento/sequencia"
          className="obra-card relative z-10 -mt-7 mb-4 flex min-h-20 items-center gap-3 border-2 border-obra-laranja p-4 transition active:scale-[0.99]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-obra-marca text-obra-dourado-claro">
            <ListChecks className="h-6 w-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold text-obra-grafite">
              Escolher do sequenciamento executivo
            </span>
            <span className="block text-sm text-obra-suave">
              Marque as atividades padrão e os pavimentos; as datas saem em sequência
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
        </Link>
      )}
      <div className={`obra-card relative z-10 p-4 ${gerencia(perfil.papel) ? "" : "-mt-7"}`}>
        {gerencia(perfil.papel) ? (
          <ComEmpreendimento>{(emp) => <Nova key={emp.id} emp={emp} />}</ComEmpreendimento>
        ) : (
          <p className="text-sm text-obra-suave">
            Só admin e engenheiro programam tarefas. Você pode lançar o avanço e as restrições nas
            tarefas existentes.
          </p>
        )}
      </div>
    </Pagina>
  );
}

function Nova({ emp }: { emp: Empreendimento }) {
  const navigate = useNavigate();
  const hoje = hojeLocal();
  const [sugestoes, setSugestoes] = useState<{ agrupadores: string[]; pacotes: string[] }>({
    agrupadores: [],
    pacotes: [],
  });
  useEffect(() => {
    carregarPlanejamento(emp.id)
      .then((p) =>
        setSugestoes({ agrupadores: agrupadores(p.tarefas), pacotes: pacotes(p.tarefas) }),
      )
      .catch(() => undefined);
  }, [emp.id]);
  const inicial = { ...tarefaVazia(hoje), inicio: inicioDaSemana(hoje) };

  return (
    <>
      <h2 className="mb-1 text-xl font-extrabold text-obra-grafite">
        Ou programe uma tarefa avulsa
      </h2>
      <p className="mb-4 text-sm text-obra-suave">{emp.nome}</p>
      <FormTarefa
        empreendimentoId={emp.id}
        inicial={inicial}
        sugestoes={sugestoes}
        rotuloSalvar="Salvar tarefa"
        onSalvar={async (d) => {
          const t = await salvarTarefa(null, emp.id, d);
          navigate({ to: "/planejamento/$id", params: { id: t.id }, replace: true });
        }}
      />
    </>
  );
}
