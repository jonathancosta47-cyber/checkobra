// Projetos: Gestão de Projetos e Visualizador BIM na mesma tela, com abas Quadros | Documentos |
// Modelos BIM | Revisões | Disciplinas (lembra a última aba). Só as abas dos módulos do plano.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Pagina, Pilulas } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { TelaQuadros } from "@/components/projetos/TelaQuadros";
import { TelaRevisoes } from "@/components/projetos/TelaRevisoes";
import { TelaDisciplinas } from "@/components/projetos/TelaDisciplinas";
import { TelaDocumentos } from "@/components/projetos/TelaDocumentos";
import { ModelosDoEmpreendimento } from "@/components/bim/ModelosDoEmpreendimento";
import {
  abaInicial,
  abasLiberadas,
  ABAS_PROJETOS,
  gravarUltimaAba,
  lerUltimaAba,
} from "@/lib/abas";

type AbaP = "quadros" | "documentos" | "modelos" | "revisoes" | "disciplinas";
const VALIDAS: AbaP[] = ["quadros", "documentos", "modelos", "revisoes", "disciplinas"];

export const Route = createFileRoute("/projetos/")({
  validateSearch: (s: Record<string, unknown>): { aba?: AbaP | undefined } =>
    VALIDAS.includes(s["aba"] as AbaP) ? { aba: s["aba"] as AbaP } : {},
  head: () => ({
    meta: [
      { title: "Projetos — CheckObra" },
      {
        name: "description",
        content:
          "Quadros Kanban de projetos, documentos em PDF, modelos BIM, revisões e disciplinas.",
      },
    ],
  }),
  component: Projetos,
});

function Projetos() {
  const { aba: pedida } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { liberado } = useAssinatura();
  const abas = abasLiberadas(ABAS_PROJETOS, liberado);
  const aba = abaInicial(
    abas,
    pedida,
    typeof window === "undefined" ? null : lerUltimaAba("projetos"),
  );
  useEffect(() => {
    if (aba) gravarUltimaAba("projetos", aba);
  }, [aba]);
  const varias = abas.length > 1;
  return (
    <Pagina>
      {varias && (
        <div className="obra-card relative z-10 -mt-7 p-2">
          <Pilulas
            label="Projetos"
            opcoes={abas.map((a) => ({ v: a.v, l: a.l }))}
            valor={aba ?? "quadros"}
            onChange={(v) => void navigate({ search: { aba: v } })}
          />
        </div>
      )}
      <div className={varias ? "mt-4" : ""}>
        <ComEmpreendimento>
          {(emp) =>
            aba === "documentos" ? (
              <TelaDocumentos key={emp.id} emp={emp} />
            ) : aba === "modelos" ? (
              <ModelosDoEmpreendimento key={emp.id} id={emp.id} embutido={varias} moldura={false} />
            ) : aba === "revisoes" ? (
              <TelaRevisoes key={emp.id} emp={emp} embutido={varias} />
            ) : aba === "disciplinas" ? (
              <TelaDisciplinas key={emp.id} emp={emp} embutido={varias} />
            ) : (
              <TelaQuadros key={emp.id} emp={emp} embutido={varias} />
            )
          }
        </ComEmpreendimento>
      </div>
    </Pagina>
  );
}
