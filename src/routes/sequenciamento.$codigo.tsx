import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Calculator, CalendarRange, ClipboardCheck, FileText, Headset } from "lucide-react";
import { Etiqueta, Pagina, Progresso } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { atividade, nomeFrente } from "@/lib/sequenciamento";
import { visaoDaAtividade, type VisaoAtividade } from "@/lib/visao-atividade-store";
import { numeroAt, ROTULO_STATUS_AT, TOM_STATUS_AT, type StatusAt } from "@/lib/assistencia";
import { numeroFvs } from "@/lib/fvs-db";
import { ROTULO_STATUS_CONTRATO, type StatusContrato } from "@/lib/contratos";
import { reais } from "@/lib/moeda";
import { dataBr } from "@/lib/last-planner";
import type { Empreendimento } from "@/lib/empreendimentos";

export const Route = createFileRoute("/sequenciamento/$codigo")({
  head: () => ({ meta: [{ title: "Visão da atividade — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { codigo } = Route.useParams();
  return (
    <Pagina className="pt-5">
      <ComEmpreendimento>
        {(emp) => <Visao key={`${emp.id}-${codigo}`} emp={emp} codigo={codigo} />}
      </ComEmpreendimento>
    </Pagina>
  );
}

function Visao({ emp, codigo }: { emp: Empreendimento; codigo: string }) {
  const perfil = usePerfil();
  const [v, setV] = useState<VisaoAtividade | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    visaoDaAtividade(emp.id, codigo)
      .then(setV)
      .catch(() => setErro("Não foi possível carregar a atividade."));
  }, [emp.id, codigo]);
  const a = atividade(codigo);
  const avanco =
    v && v.tarefas.length ? v.tarefas.reduce((s, t) => s + t.executado, 0) / v.tarefas.length : 0;

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-1 p-4">
        <p className="text-xs font-bold text-obra-suave">
          {a ? nomeFrente(a.frente) : "Atividade"} · <span className="font-mono">{codigo}</span>
          {a && !a.ativo ? " · desativada" : ""}
        </p>
        <h2 className="text-xl font-extrabold text-obra-grafite">{a?.nome ?? codigo}</h2>
        <p className="text-sm text-obra-suave">Em {emp.nome}</p>
      </section>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {!v && !erro && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {v && (
        <>
          <Secao titulo="Valor orçado" Icone={Calculator}>
            {!gerencia(perfil.papel) ? (
              <p className="text-sm text-obra-suave">
                O orçamento é visto só pelo admin e pelos engenheiros.
              </p>
            ) : v.orcado ? (
              <p className="text-sm text-obra-grafite">
                <strong className="text-lg tabular-nums">{reais(v.orcado.valor)}</strong> em{" "}
                {v.orcado.itens} {v.orcado.itens === 1 ? "item" : "itens"} do orçamento vigente (
                {v.orcado.orcamento})
              </p>
            ) : (
              <p className="text-sm text-obra-suave">
                Sem orçamento aprovado vigente neste empreendimento.
              </p>
            )}
          </Secao>

          <Secao titulo={`Tarefas (${v.tarefas.length})`} Icone={CalendarRange}>
            {v.tarefas.length === 0 ? (
              <p className="text-sm text-obra-suave">Nenhuma tarefa desta atividade no Planejar.</p>
            ) : (
              <>
                <p className="text-sm text-obra-grafite">Avanço médio: {Math.round(avanco)}%</p>
                <Progresso valor={Math.round(avanco)} />
                <ul className="divide-y divide-obra-borda text-sm">
                  {v.tarefas.slice(0, 12).map((t) => (
                    <li key={t.id} className="flex justify-between gap-2 py-2">
                      <Link
                        to="/planejamento/$id"
                        params={{ id: t.id }}
                        className="obra-link min-w-0 truncate"
                      >
                        {t.nome}
                      </Link>
                      <span className="shrink-0 text-xs text-obra-suave">
                        {dataBr(t.inicio)} a {dataBr(t.termino)} ·{" "}
                        {t.concluida ? "concluída" : `${Math.round(t.executado)}%`}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Secao>

          <Secao titulo={`FVS (${v.fvs.length})`} Icone={ClipboardCheck}>
            {v.fvs.length === 0 ? (
              <p className="text-sm text-obra-suave">Nenhuma FVS dos modelos desta atividade.</p>
            ) : (
              <ul className="divide-y divide-obra-borda text-sm">
                {v.fvs.slice(0, 12).map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 py-2">
                    <Link
                      to="/fvs/$id"
                      params={{ id: f.id }}
                      className="obra-link min-w-0 truncate"
                    >
                      {numeroFvs(f.numero)} · {f.local}
                    </Link>
                    <Etiqueta tom={f.nc ? "nc" : f.status === "concluida" ? "ok" : "andamento"}>
                      {f.nc ? `${f.nc} NC` : f.status === "concluida" ? "Conforme" : "Em andamento"}
                    </Etiqueta>
                  </li>
                ))}
              </ul>
            )}
            <Link
              to="/qualidade"
              search={{ aba: "fvs", atividade: codigo }}
              className="obra-link text-sm"
            >
              Ver todas as FVS da atividade
            </Link>
          </Secao>

          <Secao titulo={`Chamados de AT (${v.chamados.length})`} Icone={Headset}>
            {v.chamados.length === 0 ? (
              <p className="text-sm text-obra-suave">Nenhum chamado ligado a esta atividade.</p>
            ) : (
              <ul className="divide-y divide-obra-borda text-sm">
                {v.chamados.slice(0, 12).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <Link to="/at/$id" params={{ id: c.id }} className="obra-link min-w-0 truncate">
                      {numeroAt(c.numero)} · {c.descricao}
                    </Link>
                    <Etiqueta tom={TOM_STATUS_AT[c.status as StatusAt]}>
                      {ROTULO_STATUS_AT[c.status as StatusAt]}
                    </Etiqueta>
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          {gerencia(perfil.papel) && (
            <Secao titulo="Contratos e medições" Icone={FileText}>
              {!v.contratos || v.contratos.length === 0 ? (
                <p className="text-sm text-obra-suave">
                  Nenhum contrato com itens desta atividade.
                </p>
              ) : (
                <ul className="divide-y divide-obra-borda text-sm">
                  {v.contratos.map((c) => (
                    <li key={c.id} className="space-y-0.5 py-2">
                      <Link
                        to="/orcamento/contratos/$id"
                        params={{ id: c.id }}
                        className="obra-link font-bold"
                      >
                        {c.numero} · {c.empreiteiro}
                      </Link>
                      <p className="text-xs text-obra-suave">
                        {ROTULO_STATUS_CONTRATO[c.status as StatusContrato] ?? c.status} ·
                        contratado {reais(c.contratado)} · medido (aprovado) {reais(c.medido)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Secao>
          )}
        </>
      )}
    </div>
  );
}

function Secao({
  titulo,
  Icone,
  children,
}: {
  titulo: string;
  Icone: typeof Calculator;
  children: React.ReactNode;
}) {
  return (
    <section className="obra-card space-y-2 p-4" aria-label={titulo}>
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Icone className="h-5 w-5" aria-hidden /> {titulo}
      </h3>
      {children}
    </section>
  );
}
