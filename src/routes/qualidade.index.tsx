// Qualidade: Vistorias de entrega e FVS na mesma tela, com abas (lembra a última aba usada).
// Só mostra as abas dos módulos do plano; com um só, sem abas.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Pagina, Pilulas } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { ListaVistorias } from "@/components/qualidade/ListaVistorias";
import { ListaFvs } from "@/components/qualidade/ListaFvs";
import {
  abaInicial,
  abasLiberadas,
  ABAS_QUALIDADE,
  gravarUltimaAba,
  lerUltimaAba,
} from "@/lib/abas";

type AbaQ = "vistorias" | "fvs";

export const Route = createFileRoute("/qualidade/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { aba?: AbaQ | undefined; atividade?: string | undefined } => ({
    ...(s["aba"] === "vistorias" || s["aba"] === "fvs" ? { aba: s["aba"] } : {}),
    ...(typeof s["atividade"] === "string" ? { atividade: s["atividade"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Qualidade — Vistorias e FVS — CheckObra" },
      { name: "description", content: "Vistorias de entrega e fichas de verificação de serviço." },
    ],
  }),
  component: Qualidade,
});

function Qualidade() {
  const { aba: pedida, atividade } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { liberado } = useAssinatura();
  const abas = abasLiberadas(ABAS_QUALIDADE, liberado);
  const aba = abaInicial(
    abas,
    pedida,
    typeof window === "undefined" ? null : lerUltimaAba("qualidade"),
  );
  useEffect(() => {
    if (aba) gravarUltimaAba("qualidade", aba);
  }, [aba]);
  return (
    <Pagina>
      {abas.length > 1 && (
        <div className="obra-card relative z-10 -mt-7 p-2">
          <Pilulas
            label="Qualidade"
            opcoes={abas.map((a) => ({ v: a.v, l: a.l }))}
            valor={aba ?? "vistorias"}
            onChange={(v) => void navigate({ search: { aba: v } })}
          />
        </div>
      )}
      <div className={abas.length > 1 ? "mt-4" : ""}>
        <ComEmpreendimento>
          {(emp) =>
            aba === "fvs" ? (
              <ListaFvs
                key={`${emp.id}-${atividade ?? ""}`}
                emp={emp}
                atividade={atividade}
                embutido={abas.length > 1}
              />
            ) : (
              <ListaVistorias key={emp.id} emp={emp} embutido={abas.length > 1} />
            )
          }
        </ComEmpreendimento>
      </div>
    </Pagina>
  );
}
