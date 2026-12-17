import { caminhoDoLocal, nomeDoCaminho } from "@/lib/empreendimentos";
import { ClimaNoPlanejar } from "@/components/ClimaNoPlanejar";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ReuniaoSemanal } from "@/components/ReuniaoSemanal";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useMemo } from "react";
import {
  CalendarRange,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { pavimentoDaTarefa, rotuloPavimento } from "@/lib/vinculo-cronograma";
import { useAssinatura } from "@/components/assinatura-contexto";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import type { Empreendimento, Local } from "@/lib/empreendimentos";
import { listarLocais } from "@/lib/empreendimentos-store";
import { LinhaDeBalanco } from "@/components/LinhaDeBalanco";
import { ExcluirTarefas } from "@/components/ExcluirTarefas";
import { alternar, selecionarFiltradas, todasMarcadas } from "@/lib/exclusao-tarefas";
import {
  carregarPlanejamento,
  concluirRestricao,
  type Planejamento,
} from "@/lib/last-planner-store";
import {
  agrupadores,
  dataBr,
  filtrarTarefas,
  hojeLocal,
  PERIODOS,
  previstoEm,
  ROTULO_STATUS,
  ROTULO_STATUS_RESTRICAO,
  rotuloTipo,
  STATUS_TAREFA,
  statusDaRestricao,
  statusDaTarefa,
  type Periodo,
  type StatusTarefa,
} from "@/lib/last-planner";
import { EtiquetaStatus, PainelLastPlanner } from "@/components/PainelLastPlanner";
import { PlanoSemanalPdf } from "@/components/PlanoSemanalPdf";
import { MaterialDaSemana } from "@/components/estoque/IntegracoesPrazo";
import { PesoPeloCusto } from "@/components/PesoPeloCusto";
import { BuscaCard, Pagina, Pilulas, SeletorFiltro } from "@/components/modulos";

const AbaCronograma = lazy(() => import("@/components/cronograma/AbaCronograma"));

export const Route = createFileRoute("/planejamento/")({
  head: () => ({
    meta: [
      { title: "Prazo · Last Planner — CheckObra" },
      {
        name: "description",
        content:
          "Planejamento de curto prazo: tarefas da semana, PPC, restrições e avanço da obra.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } =>
    typeof s["aba"] === "string" && ABAS.some((a) => a.v === s["aba"])
      ? { aba: s["aba"] as Aba }
      : {},
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <ComEmpreendimento>{(emp) => <Planejador key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  );
}

type Aba = "painel" | "cronograma" | "reuniao" | "lob" | "tarefas" | "restricoes";
const ABAS: { v: Aba; l: string }[] = [
  { v: "painel", l: "Painel" },
  { v: "cronograma", l: "Cronograma" },
  { v: "reuniao", l: "Reunião" },
  { v: "lob", l: "Linha de balanço" },
  { v: "tarefas", l: "Tarefas" },
  { v: "restricoes", l: "Restrições" },
];

function Planejador({ emp }: { emp: Empreendimento }) {
  const hoje = hojeLocal();
  const [dados, setDados] = useState<Planejamento | null>(null);
  const [erro, setErro] = useState("");
  const { aba: abaInicial } = Route.useSearch();
  const [aba, setAba] = useState<Aba>(abaInicial ?? "painel");
  const [locais, setLocais] = useState<Local[]>([]);

  useEffect(() => {
    listarLocais([emp.id])
      .then(setLocais)
      .catch(() => setLocais([]));
    carregarPlanejamento(emp.id)
      .then(setDados)
      .catch(() => setErro("Não foi possível carregar o planejamento. Verifique a internet."));
  }, [emp.id]);
  const recarregar = () =>
    carregarPlanejamento(emp.id)
      .then(setDados)
      .catch(() => setErro("Não foi possível recarregar o planejamento."));

  return (
    <div>
      <div className="obra-card relative z-10 -mt-7 p-2">
        <Pilulas label="Seção do planejamento" opcoes={ABAS} valor={aba} onChange={setAba} />
      </div>
      <AtalhosPrazo />
      {dados && (
        <div className="mt-3">
          <PlanoSemanalPdf emp={emp} dados={dados} locais={locais} hoje={hoje} />
        </div>
      )}
      {dados && (
        <div className="mt-3">
          <MaterialDaSemana empreendimentoId={emp.id} tarefas={dados.tarefas} hoje={hoje} />
        </div>
      )}
      {dados && (
        <div className="mt-3">
          <PesoPeloCusto
            emp={emp}
            dados={dados}
            onAplicado={() =>
              carregarPlanejamento(emp.id)
                .then(setDados)
                .catch(() => setErro("Não foi possível recarregar o planejamento."))
            }
          />
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro mt-4">
          {erro}
        </p>
      )}
      {!dados ? (
        !erro && (
          <p role="status" className="obra-card mt-4 p-4 text-center text-obra-suave">
            Carregando planejamento…
          </p>
        )
      ) : (
        <div className="mt-4">
          {aba === "painel" && (
            <div className="mb-4">
              <ClimaNoPlanejar empreendimentoId={emp.id} tarefas={dados.tarefas} hoje={hoje} />
            </div>
          )}
          {aba === "painel" && (
            <PainelLastPlanner
              tarefas={dados.tarefas}
              avancos={dados.avancos}
              restricoes={dados.restricoes}
              hoje={hoje}
            />
          )}
          {aba === "cronograma" && (
            <ClientOnly fallback={null}>
              <Suspense
                fallback={
                  <p role="status" className="obra-card p-4 text-center text-obra-suave">
                    Carregando cronograma…
                  </p>
                }
              >
                <AbaCronograma
                  emp={emp}
                  locais={locais}
                  hoje={hoje}
                  onMudou={() => void recarregar()}
                />
              </Suspense>
            </ClientOnly>
          )}
          {aba === "lob" && (
            <LinhaDeBalanco
              tarefas={dados.tarefas}
              avancos={dados.avancos}
              restricoes={dados.restricoes}
              locais={locais}
              hoje={hoje}
              onExcluidas={recarregar}
            />
          )}
          {aba === "reuniao" && (
            <ReuniaoSemanal
              emp={emp}
              dados={dados}
              locais={locais}
              hoje={hoje}
              onTarefa={(t) =>
                setDados((d) =>
                  d ? { ...d, tarefas: d.tarefas.map((x) => (x.id === t.id ? t : x)) } : d,
                )
              }
            />
          )}
          {aba === "tarefas" && (
            <ListaTarefas dados={dados} hoje={hoje} locais={locais} onExcluidas={recarregar} />
          )}
          {aba === "restricoes" && (
            <ListaRestricoes
              dados={dados}
              hoje={hoje}
              onAtualizar={(r) =>
                setDados((d) =>
                  d ? { ...d, restricoes: d.restricoes.map((x) => (x.id === r.id ? r : x)) } : d,
                )
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

function ListaTarefas({
  dados,
  hoje,
  locais,
  onExcluidas,
}: {
  dados: Planejamento;
  hoje: string;
  locais: Local[];
  onExcluidas: () => Promise<void> | void;
}) {
  const perfil = usePerfil();
  const podeExcluir = gerencia(perfil.papel);
  const [marcadas, setMarcadas] = useState<Set<string> | null>(null); // null = fora do modo seleção
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState("");
  // ordem dos locais na estrutura (torre › pavimento › unidade), para desempatar dentro da atividade
  const ordemLocal = useMemo(
    () =>
      new Map(
        [...locais]
          .map((l) => ({ id: l.id, nome: nomeDoCaminho(caminhoDoLocal(locais, l.id)) }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }))
          .map((l, k) => [l.id, k]),
      ),
    [locais],
  );
  const [q, setQ] = useState("");
  const [periodo, setPeriodo] = useState<Periodo>("proximas");
  const [status, setStatus] = useState<StatusTarefa | "todos">("todos");
  const [agrupador, setAgrupador] = useState("");
  const pavimentos = useMemo(
    () => new Map(dados.tarefas.map((t) => [t.id, pavimentoDaTarefa(t, locais)])),
    [dados.tarefas, locais],
  );
  // ordem de execução: sequência → pavimento (de baixo para cima) → local → início
  const lista = filtrarTarefas(
    dados.tarefas,
    { q, periodo, status, agrupador },
    hoje,
    ordemLocal,
    (t) => pavimentos.get(t.id) ?? "",
  );
  const pendentes = new Map<string, number>();
  for (const r of dados.restricoes)
    if (statusDaRestricao(r, hoje) !== "concluida")
      pendentes.set(r.tarefa_id, (pendentes.get(r.tarefa_id) ?? 0) + 1);

  return (
    <div className="space-y-3">
      <BuscaCard
        label="Buscar tarefas"
        placeholder="Tarefa, agrupador ou pacote"
        value={q}
        onChange={setQ}
        sobreposto={false}
      />
      <Pilulas label="Período" opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />
      <Pilulas
        label="Status"
        opcoes={[
          { v: "todos" as const, l: "Todos" },
          ...STATUS_TAREFA.map((s) => ({ v: s, l: ROTULO_STATUS[s] })),
        ]}
        valor={status}
        onChange={setStatus}
      />
      <div className="flex gap-2">
        <SeletorFiltro
          label="Agrupador"
          valor={agrupador}
          onChange={setAgrupador}
          opcoes={agrupadores(dados.tarefas)}
          todos="Todos os agrupadores"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-obra-suave">
          {lista.length} de {dados.tarefas.length} tarefas
        </p>
        {podeExcluir && dados.tarefas.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {marcadas && lista.length > 0 && (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() =>
                  setMarcadas(
                    selecionarFiltradas(
                      marcadas,
                      lista.map((t) => t.id),
                    ),
                  )
                }
              >
                {todasMarcadas(
                  marcadas,
                  lista.map((t) => t.id),
                )
                  ? "Desmarcar as filtradas"
                  : `Selecionar todas as filtradas (${lista.length})`}
              </button>
            )}
            <button
              type="button"
              className="obra-btn-claro text-sm"
              aria-pressed={marcadas !== null}
              onClick={() => {
                setResultado("");
                setConfirmando(false);
                setMarcadas((m) => (m ? null : new Set()));
              }}
            >
              <ListChecks className="h-4 w-4" aria-hidden />{" "}
              {marcadas ? "Sair da seleção" : "Selecionar"}
            </button>
          </div>
        )}
      </div>
      {resultado && (
        <p role="status" className="obra-aviso">
          {resultado}
        </p>
      )}
      {lista.length === 0 ? (
        <div className="obra-card px-6 py-10 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
            <CalendarRange className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">
            {dados.tarefas.length
              ? "Nenhuma tarefa com esses filtros"
              : "Nenhuma tarefa programada"}
          </p>
          <p className="mt-1 text-sm text-obra-suave">
            {dados.tarefas.length
              ? "Troque o período ou limpe a busca."
              : "Toque no + para programar a primeira."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((t) => {
            const st = statusDaTarefa(t, hoje);
            const prev = Math.round(previstoEm(t, hoje));
            const nRestr = pendentes.get(t.id) ?? 0;
            return (
              <li key={t.id} className={marcadas ? "flex items-stretch gap-2" : undefined}>
                {marcadas && (
                  <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-obra-card">
                    <input
                      type="checkbox"
                      className="h-6 w-6"
                      checked={marcadas.has(t.id)}
                      onChange={() => setMarcadas(alternar(marcadas, t.id))}
                      aria-label={`Selecionar ${t.nome}`}
                    />
                  </label>
                )}
                <Link
                  to="/planejamento/$id"
                  params={{ id: t.id }}
                  onClick={(e) => {
                    if (!marcadas) return;
                    e.preventDefault();
                    setMarcadas(alternar(marcadas, t.id));
                  }}
                  className={`obra-card block min-w-0 flex-1 space-y-2 p-4 transition active:scale-[0.99] ${marcadas?.has(t.id) ? "ring-2 ring-obra-nc" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-obra-laranja-texto">
                        {[t.agrupador, t.pacote].filter(Boolean).join(" › ") || "Sem agrupador"}
                      </p>
                      <p className="font-extrabold text-obra-grafite">{t.nome}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-sm text-obra-suave">
                        <span>
                          {dataBr(t.inicio)} a {dataBr(t.termino)}
                        </span>
                        {pavimentos.get(t.id) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-obra-info-fundo px-2 py-0.5 text-xs font-bold text-obra-info">
                            <Layers className="h-3.5 w-3.5" aria-hidden />
                            <span className="sr-only">Pavimento: </span>
                            {rotuloPavimento(pavimentos.get(t.id)!)}
                          </span>
                        )}
                      </p>
                    </div>
                    <EtiquetaStatus status={st} />
                  </div>
                  <div
                    className="space-y-1"
                    role="img"
                    aria-label={`Executado ${Math.round(t.executado)}%, previsto ${prev}%`}
                  >
                    <div className="relative h-2.5 overflow-hidden rounded-full bg-obra-bege">
                      <div
                        className="h-full rounded-full bg-obra-destaque-forte"
                        style={{ width: `${t.executado}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-obra-grafite"
                        style={{ left: `calc(${prev}% - 1px)` }}
                      />
                    </div>
                    <p className="flex justify-between text-xs text-obra-suave">
                      <span>
                        Executado{" "}
                        <strong className="text-obra-grafite">{Math.round(t.executado)}%</strong> ·
                        previsto {prev}%
                      </span>
                      {nRestr > 0 && (
                        <span className="flex items-center gap-1 font-bold text-obra-nc">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> {nRestr}{" "}
                          {nRestr === 1 ? "restrição" : "restrições"}
                        </span>
                      )}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {marcadas && (
        <div
          className="fixed inset-x-0 z-30 mx-auto max-w-3xl space-y-2 px-3"
          style={{ bottom: "calc(var(--obra-nav-altura) + env(safe-area-inset-bottom) + 0.5rem)" }}
        >
          {confirmando && marcadas.size > 0 && (
            <ExcluirTarefas
              ids={[...marcadas]}
              titulo={`${marcadas.size} ${marcadas.size === 1 ? "tarefa selecionada" : "tarefas selecionadas"}`}
              avancos={dados.avancos}
              restricoes={dados.restricoes}
              onCancelar={() => setConfirmando(false)}
              onFeito={async (r) => {
                setConfirmando(false);
                setMarcadas(null);
                setResultado(
                  `${r.excluidas} ${r.excluidas === 1 ? "tarefa excluída" : "tarefas excluídas"}` +
                    (r.bloqueadas
                      ? `, ${r.bloqueadas} bloqueadas (sem permissão ou já excluídas).`
                      : "."),
                );
                await onExcluidas();
              }}
            />
          )}
          <div
            className="obra-card flex items-center justify-between gap-2 border-2 border-obra-nc p-3 shadow-obra"
            role="region"
            aria-label="Tarefas selecionadas"
          >
            <p className="text-sm font-extrabold text-obra-grafite">
              {marcadas.size} {marcadas.size === 1 ? "selecionada" : "selecionadas"}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setMarcadas(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="obra-btn bg-obra-nc text-sm text-white"
                disabled={!marcadas.size || confirmando}
                onClick={() => setConfirmando(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden /> Excluir
              </button>
            </div>
          </div>
        </div>
      )}
      {marcadas && <div className="h-24" aria-hidden />}
    </div>
  );
}

type FiltroRestr = "pendentes" | "atrasadas" | "todas";
function ListaRestricoes({
  dados,
  hoje,
  onAtualizar,
}: {
  dados: Planejamento;
  hoje: string;
  onAtualizar: (r: Planejamento["restricoes"][number]) => void;
}) {
  const [filtro, setFiltro] = useState<FiltroRestr>("pendentes");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");
  const nomes = new Map(dados.tarefas.map((t) => [t.id, t.nome]));
  const lista = dados.restricoes
    .filter((r) => {
      const s = statusDaRestricao(r, hoje);
      return filtro === "todas" || (filtro === "atrasadas" ? s === "atrasada" : s !== "concluida");
    })
    .sort((a, b) => (a.data_limite ?? "9999").localeCompare(b.data_limite ?? "9999"));

  return (
    <div className="space-y-3">
      <Pilulas
        label="Filtrar restrições"
        opcoes={[
          { v: "pendentes" as const, l: "Pendentes" },
          { v: "atrasadas" as const, l: "Atrasadas" },
          { v: "todas" as const, l: "Todas" },
        ]}
        valor={filtro}
        onChange={setFiltro}
      />
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista.length === 0 ? (
        <p className="obra-card p-5 text-center text-sm text-obra-suave">
          {dados.restricoes.length
            ? "Nenhuma restrição neste filtro."
            : "Nenhuma restrição cadastrada. Abra uma tarefa para registrar o que a impede de começar."}
        </p>
      ) : (
        <ul className="space-y-3">
          {lista.map((r) => {
            const s = statusDaRestricao(r, hoje);
            return (
              <li key={r.id} className="obra-card space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-obra-laranja-texto">
                      {rotuloTipo(r.tipo)}
                    </p>
                    <p className="font-extrabold text-obra-grafite">{r.descricao}</p>
                    <Link
                      to="/planejamento/$id"
                      params={{ id: r.tarefa_id }}
                      className="block truncate text-sm text-obra-suave underline decoration-obra-laranja underline-offset-2"
                    >
                      {nomes.get(r.tarefa_id) ?? "Tarefa"}
                    </Link>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-extrabold ${
                      s === "atrasada"
                        ? "bg-obra-nc-fundo text-obra-nc"
                        : s === "aberta"
                          ? "bg-obra-bege text-obra-laranja-texto"
                          : "bg-obra-ok-fundo text-obra-ok"
                    }`}
                  >
                    {ROTULO_STATUS_RESTRICAO[s]}
                  </span>
                </div>
                <p className="text-sm text-obra-grafite">
                  {r.responsavel || "Sem responsável"} · prazo {dataBr(r.data_limite)}
                  {r.concluida_em && ` · concluída em ${dataBr(r.concluida_em)}`}
                </p>
                <button
                  type="button"
                  className="obra-btn-claro w-full"
                  disabled={ocupado === r.id}
                  onClick={async () => {
                    setOcupado(r.id);
                    setErro("");
                    try {
                      onAtualizar(await concluirRestricao(r.id, r.concluida_em ? null : hoje));
                    } catch {
                      setErro("Não foi possível atualizar a restrição.");
                    } finally {
                      setOcupado("");
                    }
                  }}
                >
                  {r.concluida_em ? "Reabrir" : "Marcar como resolvida"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Atalhos do Prazo: Gestão à Vista (se o plano tiver) e Vínculos do cronograma (gerência).
function AtalhosPrazo() {
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const gv = liberado("gestao_vista");
  const vinc = gerencia(perfil.papel);
  if (!gv && !vinc) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {gv && (
        <Link to="/gestao-vista" className="obra-btn-claro min-h-11 text-sm">
          <LayoutGrid className="h-5 w-5" aria-hidden /> Gestão à Vista
        </Link>
      )}
      {vinc && (
        <Link to="/planejamento/vinculos" className="obra-btn-claro min-h-11 text-sm">
          <Link2 className="h-5 w-5" aria-hidden /> Vínculos do cronograma
        </Link>
      )}
    </div>
  );
}
