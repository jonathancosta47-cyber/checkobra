import { listarDiarios } from "@/lib/diario-store";
import { datasDoCronograma } from "@/lib/vinculo-store";
import { pavimentoDaTarefa, rotuloPavimento } from "@/lib/vinculo-cronograma";
import { CamposAtraso } from "@/components/CamposAtraso";
import { VerNoModelo } from "@/components/bim/VerNoModelo";
import { PendenciasProjeto } from "@/components/projetos/PendenciasProjeto";
import { SuprimentosDaTarefa } from "@/components/suprimentos/SuprimentosDaTarefa";
import { MateriaisDaTarefa } from "@/components/estoque/IntegracoesPrazo";
import { useCadastrosAtraso } from "@/components/cadastros-atraso";
import { salvarAtraso } from "@/lib/reuniao-store";
import { datasImpraticaveis, sugerirCausaClima } from "@/lib/diario-integracoes";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ClipboardCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { reais } from "@/lib/moeda";
import { orcado } from "@/lib/visao-atividade-store";
import { EtiquetaStatus } from "@/components/PainelLastPlanner";
import { dadosDaTarefa, FormTarefa } from "@/components/FormTarefa";
import { gerencia, numeroFvs, type InspecaoResumo, type Modelo } from "@/lib/fvs-db";
import { listarInspecoes, listarModelos } from "@/lib/fvs-store";
import {
  alertaFvs,
  modelosDaAtividade,
  ROTULO_SITUACAO_FVS,
  situacaoFvs,
  type SituacaoFvs,
} from "@/lib/fvs-planejamento";
import {
  antecessorasDaTarefa,
  liberadaPelaSequencia,
  type Antecessora,
} from "@/lib/programacao-sequencia";
import {
  dataBr,
  duracao,
  hojeLocal,
  naoCumprida,
  pesoDe,
  previstoEm,
  ROTULO_STATUS_RESTRICAO,
  ROTULO_TIPO,
  rotuloTipo,
  statusDaRestricao,
  statusDaTarefa,
  TIPOS_RESTRICAO,
  type Restricao,
  type Tarefa,
  type TipoRestricao,
} from "@/lib/last-planner";
import {
  apagarRestricao,
  apagarTarefa,
  carregarPlanejamento,
  concluirRestricao,
  criarRestricao,
  lerTarefa,
  registrarAvanco,
  salvarTarefa,
} from "@/lib/last-planner-store";
import { Pagina } from "@/components/modulos";
import { TarefasDoItem } from "@/components/tarefas/TarefasDoItem";

export const Route = createFileRoute("/planejamento/$id")({
  head: () => ({ meta: [{ title: "Tarefa — Last Planner — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  const [estado, setEstado] = useState<
    { tarefa: Tarefa; restricoes: Restricao[] } | null | undefined
  >(undefined);
  useEffect(() => {
    lerTarefa(id)
      .then(setEstado)
      .catch(() => setEstado(null));
  }, [id]);

  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        {estado === undefined ? (
          <p role="status" className="obra-card p-5 text-center text-obra-suave">
            Carregando…
          </p>
        ) : estado === null ? (
          <p className="obra-card p-5 text-center text-obra-suave">
            Tarefa não encontrada ou sem acesso.
          </p>
        ) : (
          <Detalhe
            key={estado.tarefa.id}
            tarefa={estado.tarefa}
            restricoes={estado.restricoes}
            onTarefa={(tarefa) => setEstado((e) => (e ? { ...e, tarefa } : e))}
            onRestricoes={(restricoes) => setEstado((e) => (e ? { ...e, restricoes } : e))}
          />
        )}
        <Link to="/planejamento" className="obra-link">
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Voltar ao planejamento
        </Link>
      </div>
    </Pagina>
  );
}

function Detalhe({
  tarefa: t,
  restricoes,
  onTarefa,
  onRestricoes,
}: {
  tarefa: Tarefa;
  restricoes: Restricao[];
  onTarefa: (t: Tarefa) => void;
  onRestricoes: (r: Restricao[]) => void;
}) {
  const perfil = usePerfil();
  const navigate = useNavigate();
  const hoje = hojeLocal();
  const podeProgramar = gerencia(perfil.papel);
  const [editando, setEditando] = useState(false);
  const [doCronograma, setDoCronograma] = useState(false);
  useEffect(() => {
    datasDoCronograma(t.id)
      .then(setDoCronograma)
      .catch(() => setDoCronograma(false));
  }, [t.id]);
  const [apagar, setApagar] = useState(false);
  const [erro, setErro] = useState("");
  const st = statusDaTarefa(t, hoje);
  const prev = Math.round(previstoEm(t, hoje));

  if (editando)
    return (
      <section className="obra-card p-4">
        <h2 className="mb-4 text-xl font-extrabold text-obra-grafite">Editar programação</h2>
        <FormTarefa
          empreendimentoId={t.empreendimento_id}
          inicial={dadosDaTarefa(t)}
          sugestoes={{ agrupadores: [], pacotes: [] }}
          rotuloSalvar="Salvar"
          datasDoCronograma={doCronograma}
          onCancelar={() => setEditando(false)}
          onSalvar={async (d) => {
            onTarefa(await salvarTarefa(t.id, t.empreendimento_id, d));
            setEditando(false);
          }}
        />
      </section>
    );

  return (
    <>
      <section className="obra-card space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-obra-laranja-texto">
              {[t.agrupador, t.pacote].filter(Boolean).join(" › ") || "Sem agrupador"}
            </p>
            <h2 className="text-xl font-extrabold text-obra-grafite">{t.nome}</h2>
          </div>
          <EtiquetaStatus status={st} />
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {[
            ["Início", dataBr(t.inicio)],
            ["Término", dataBr(t.termino)],
            ["Duração", `${duracao(t)} dias`],
            ["Peso", t.peso ? String(t.peso) : `${pesoDe(t)} (duração)`],
            ...(pavimentoDaTarefa(t, [])
              ? [["Pavimento", rotuloPavimento(pavimentoDaTarefa(t, []))]]
              : []),
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-obra-fundo p-2.5">
              <dt className="text-xs font-bold text-obra-suave">{k}</dt>
              <dd className="font-extrabold text-obra-grafite">{v}</dd>
            </div>
          ))}
        </dl>
        {t.observacao && (
          <p className="whitespace-pre-wrap text-sm text-obra-grafite">{t.observacao}</p>
        )}
        {podeProgramar && (
          <button type="button" className="obra-btn-claro w-full" onClick={() => setEditando(true)}>
            <Pencil className="h-5 w-5" aria-hidden /> Editar programação
          </button>
        )}
      </section>

      {t.codigo_sequencia && <Sequencia tarefa={t} />}
      {t.codigo_sequencia && <OrcadoDaAtividade tarefa={t} />}

      <FvsDaTarefa tarefa={t} />

      <Avanco tarefa={t} previsto={prev} hoje={hoje} onTarefa={onTarefa} />

      {naoCumprida(t, hoje) && <Causa tarefa={t} onTarefa={onTarefa} />}

      <VerNoModelo
        empreendimentoId={t.empreendimento_id}
        localId={t.local_id}
        tipo="tarefa"
        refId={t.id}
      />

      <PendenciasProjeto tarefaId={t.id} />

      <SuprimentosDaTarefa tarefaId={t.id} />

      <MateriaisDaTarefa tarefaId={t.id} />

      <TarefasDoItem
        tipo="prazo"
        id={t.id}
        rotulo={t.nome}
        titulo={t.nome}
        empreendimentoId={t.empreendimento_id}
      />

      <Restricoes
        tarefa={t}
        restricoes={restricoes}
        hoje={hoje}
        podeApagar={podeProgramar}
        onRestricoes={onRestricoes}
      />

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {podeProgramar && (
        <section className="obra-card space-y-3 p-4">
          {!apagar ? (
            <button
              type="button"
              className="obra-link -ml-3 text-obra-nc decoration-obra-nc"
              onClick={() => setApagar(true)}
            >
              <Trash2 className="mr-1 h-4 w-4" aria-hidden /> Apagar tarefa
            </button>
          ) : (
            <>
              <p className="obra-alerta-erro">
                Apagar a tarefa, o histórico de avanço e as restrições dela? Não dá para desfazer.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="obra-btn-claro" onClick={() => setApagar(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="obra-btn bg-obra-nc text-white hover:bg-obra-nc"
                  onClick={async () => {
                    const ok = await apagarTarefa(t.id).catch(() => false);
                    if (!ok) return setErro("Não foi possível apagar.");
                    navigate({ to: "/planejamento", replace: true });
                  }}
                >
                  Apagar
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}

// Lançar o % executado de hoje.
function Avanco({
  tarefa: t,
  previsto,
  hoje,
  onTarefa,
}: {
  tarefa: Tarefa;
  previsto: number;
  hoje: string;
  onTarefa: (t: Tarefa) => void;
}) {
  const [valor, setValor] = useState(Math.round(t.executado));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const mudou = valor !== Math.round(t.executado);

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Avanço da tarefa">
      <div className="flex items-baseline justify-between">
        <h3 className="text-base font-extrabold text-obra-grafite">Avanço</h3>
        <span className="text-xs text-obra-suave">previsto para hoje: {previsto}%</span>
      </div>
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={valor}
          onChange={(e) => setValor(Number(e.target.value))}
          className="h-10 flex-1 accent-[var(--obra-bordo)]"
          aria-label="Percentual executado"
        />
        <span className="w-14 text-right text-2xl font-extrabold text-obra-grafite">{valor}%</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Atalhos de percentual">
        {[0, 25, 50, 75, 100].map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={valor === v}
            onClick={() => setValor(v)}
            className={`min-h-11 rounded-xl border text-sm font-bold ${valor === v ? "border-obra-laranja bg-obra-acao text-white" : "border-obra-borda bg-obra-card text-obra-suave"}`}
          >
            {v}%
          </button>
        ))}
      </div>
      {t.concluida_em && (
        <p className="text-xs text-obra-ok">Concluída em {dataBr(t.concluida_em)}.</p>
      )}
      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "text-sm font-bold text-obra-ok"}
        >
          {msg.texto}
        </p>
      )}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={!mudou || busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const nova = await registrarAvanco(t, valor, hoje);
            onTarefa(nova);
            setMsg({
              tipo: "ok",
              texto: `Avanço de ${nova.executado}% registrado em ${dataBr(hoje)}.`,
            });
          } catch {
            setMsg({
              tipo: "erro",
              texto: "Não foi possível registrar o avanço. Verifique a internet.",
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Salvando…" : "Registrar avanço de hoje"}
      </button>
    </section>
  );
}

// Tarefa vencida sem conclusão: causa, responsável e ação corretiva (alimentam o painel e a
// reunião semanal). Com dia impraticável no prazo (Diário de obra), sugere a causa "Clima".
function Causa({ tarefa: t, onTarefa }: { tarefa: Tarefa; onTarefa: (t: Tarefa) => void }) {
  const cadastros = useCadastrosAtraso();
  const [erro, setErro] = useState("");
  const [sugestao, setSugestao] = useState<ReturnType<typeof sugerirCausaClima>>(null);
  useEffect(() => {
    listarDiarios(t.empreendimento_id, t.inicio, t.termino)
      .then((l) => setSugestao(sugerirCausaClima(t, datasImpraticaveis(l), hojeLocal())))
      .catch(() => setSugestao(null));
  }, [t]);
  const usarClima = async () => {
    setErro("");
    try {
      const campos = await salvarAtraso(t.id, { causa: "Clima" });
      onTarefa({ ...t, ...campos });
    } catch {
      setErro("Não foi possível salvar a causa.");
    }
  };
  return (
    <section className="obra-card space-y-2 border-l-4 border-obra-nc p-4">
      <h3 className="text-base font-extrabold text-obra-grafite">
        Por que não foi cumprida no prazo?
      </h3>
      {sugestao && (
        <div className="space-y-2 rounded-2xl bg-obra-info-fundo p-3">
          <p className="text-sm text-obra-grafite">
            O Diário de obra marcou{" "}
            {sugestao.dias.length === 1 ? "dia impraticável" : "dias impraticáveis"} no prazo desta
            tarefa: {sugestao.dias.map(dataBr).join(", ")}. Sugestão: <b>Clima</b>.
          </p>
          {cadastros.causas.includes("Clima") && (
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              onClick={() => void usarClima()}
            >
              Usar a causa “Clima”
            </button>
          )}
        </div>
      )}
      <CamposAtraso tarefa={t} cadastros={cadastros} onTarefa={onTarefa} />
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}

function Restricoes({
  tarefa: t,
  restricoes,
  hoje,
  podeApagar,
  onRestricoes,
}: {
  tarefa: Tarefa;
  restricoes: Restricao[];
  hoje: string;
  podeApagar: boolean;
  onRestricoes: (r: Restricao[]) => void;
}) {
  const [nova, setNova] = useState(false);
  const [tipo, setTipo] = useState<TipoRestricao>("projeto");
  const [descricao, setDescricao] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [prazo, setPrazo] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  const limpar = () => {
    setNova(false);
    setDescricao("");
    setResponsavel("");
    setPrazo("");
    setTipo("projeto");
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Restrições da tarefa">
      <div className="flex items-baseline justify-between">
        <h3 className="text-base font-extrabold text-obra-grafite">Restrições</h3>
        <span className="text-xs text-obra-suave">o que impede a tarefa de acontecer</span>
      </div>
      {restricoes.length === 0 && !nova && (
        <p className="text-sm text-obra-suave">Sem restrição. A tarefa está liberada.</p>
      )}
      <ul className="space-y-2">
        {restricoes.map((r) => {
          const s = statusDaRestricao(r, hoje);
          return (
            <li key={r.id} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-obra-laranja-texto">
                    {rotuloTipo(r.tipo)}
                  </p>
                  <p className="font-bold text-obra-grafite">{r.descricao}</p>
                  <p className="text-xs text-obra-suave">
                    {r.responsavel || "Sem responsável"} · prazo {dataBr(r.data_limite)}
                    {r.concluida_em && ` · resolvida em ${dataBr(r.concluida_em)}`}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-extrabold ${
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
              <div className="flex gap-2">
                <button
                  type="button"
                  className="obra-btn-claro flex-1"
                  onClick={async () => {
                    setErro("");
                    try {
                      const atual = await concluirRestricao(r.id, r.concluida_em ? null : hoje);
                      onRestricoes(restricoes.map((x) => (x.id === r.id ? atual : x)));
                    } catch {
                      setErro("Não foi possível atualizar a restrição.");
                    }
                  }}
                >
                  {r.concluida_em ? "Reabrir" : "Marcar como resolvida"}
                </button>
                {!r.concluida_em && (
                  <TarefasDoItem
                    compacto
                    tipo="prazo"
                    id={t.id}
                    rotulo={`${t.nome} · restrição: ${r.descricao}`}
                    titulo={`Resolver restrição: ${r.descricao}`.slice(0, 200)}
                    descricao={`Restrição da tarefa "${t.nome}" (${rotuloTipo(r.tipo)}), prazo ${dataBr(r.data_limite)}.`}
                    empreendimentoId={t.empreendimento_id}
                  />
                )}
                {podeApagar && (
                  <button
                    type="button"
                    className="obra-icone-btn bg-obra-card text-obra-nc"
                    aria-label={`Apagar restrição: ${r.descricao}`}
                    onClick={async () => {
                      setErro("");
                      const ok = await apagarRestricao(r.id).catch(() => false);
                      if (!ok) return setErro("Não foi possível apagar a restrição.");
                      onRestricoes(restricoes.filter((x) => x.id !== r.id));
                    }}
                  >
                    <Trash2 className="h-5 w-5" aria-hidden />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {nova ? (
        <form
          className="space-y-3 rounded-2xl border border-obra-borda p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!descricao.trim()) return setErro("Descreva a restrição.");
            setBusy(true);
            setErro("");
            try {
              const r = await criarRestricao(t, {
                tipo,
                descricao,
                responsavel,
                dataLimite: prazo || null,
              });
              onRestricoes([...restricoes, r]);
              limpar();
            } catch {
              setErro("Não foi possível salvar a restrição.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block">
            <span className="obra-label">Tipo</span>
            <select
              className="field w-full"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoRestricao)}
            >
              {TIPOS_RESTRICAO.map((k) => (
                <option key={k} value={k}>
                  {ROTULO_TIPO[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="obra-label">O que está faltando? *</span>
            <input
              className="obra-input"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Falta projeto executivo das estacas"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="obra-label">Responsável</span>
              <input
                className="obra-input"
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="obra-label">Resolver até</span>
              <input
                type="date"
                className="obra-input"
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={limpar}>
              Cancelar
            </button>
            <button type="submit" className="obra-btn" disabled={busy}>
              {busy ? "Salvando…" : "Adicionar"}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="obra-btn-claro w-full" onClick={() => setNova(true)}>
          <Plus className="h-5 w-5" aria-hidden /> Adicionar restrição
        </button>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}

// Antecessoras pelo sequenciamento executivo: mostra se a tarefa já pode começar.
function Sequencia({ tarefa: t }: { tarefa: Tarefa }) {
  const [ants, setAnts] = useState<Antecessora[] | null>(null);
  useEffect(() => {
    carregarPlanejamento(t.empreendimento_id)
      .then((p) => setAnts(antecessorasDaTarefa(t, p.tarefas)))
      .catch(() => setAnts([]));
  }, [t]);
  if (!ants) return null;
  if (!ants.length)
    return (
      <section className="obra-card p-4">
        <h3 className="text-base font-extrabold text-obra-grafite">Sequência</h3>
        <p className="text-sm text-obra-suave">
          Primeira atividade da sequência: não depende de outra.
        </p>
      </section>
    );
  const liberada = liberadaPelaSequencia(ants);
  const ROTULO: Record<Antecessora["situacao"], { txt: string; cls: string }> = {
    concluida: { txt: "Concluída", cls: "bg-obra-ok-fundo text-obra-ok" },
    pendente: { txt: "Em andamento", cls: "bg-obra-nc-fundo text-obra-nc" },
    nao_programada: { txt: "Não programada", cls: "bg-obra-fundo text-obra-suave" },
  };
  return (
    <section
      className={`obra-card space-y-2 p-4 ${liberada || t.executado >= 100 ? "" : "border-l-4 border-obra-nc"}`}
      aria-label="Antecessoras da tarefa"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-extrabold text-obra-grafite">Sequência</h3>
        <span className={`text-xs font-bold ${liberada ? "text-obra-ok" : "text-obra-nc"}`}>
          {liberada ? "Liberada pela sequência" : "Aguardando antecessora"}
        </span>
      </div>
      <ul className="space-y-1.5">
        {ants.map((a) => {
          const r = ROTULO[a.situacao];
          const unica = a.tarefas.length === 1 ? a.tarefas[0] : undefined;
          return (
            <li
              key={a.codigo}
              className="flex items-center justify-between gap-2 rounded-xl bg-obra-fundo p-2.5"
            >
              <span className="min-w-0">
                {unica ? (
                  <Link
                    to="/planejamento/$id"
                    params={{ id: unica.id }}
                    className="block truncate text-sm font-bold text-obra-grafite underline decoration-obra-laranja underline-offset-2"
                  >
                    {a.nome}
                  </Link>
                ) : (
                  <span className="block truncate text-sm font-bold text-obra-grafite">
                    {a.nome}
                  </span>
                )}
                <span className="block text-xs text-obra-suave">
                  {a.frente}
                  {a.tarefas.length > 1
                    ? ` · ${a.tarefas.filter((x) => x.executado >= 100).length} de ${a.tarefas.length} concluídas`
                    : ""}
                </span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${r.cls}`}>
                {r.txt}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// FVS da tarefa: abre a ficha já no local da tarefa e com o modelo recomendado pela atividade.
function FvsDaTarefa({ tarefa: t }: { tarefa: Tarefa }) {
  const [fvs, setFvs] = useState<InspecaoResumo[] | null>(null);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    Promise.all([listarInspecoes(t.empreendimento_id), listarModelos()])
      .then(([is, ms]) => {
        setFvs(is.filter((i) => i.tarefaId === t.id));
        setModelos(ms);
      })
      .catch(() => {
        setFvs([]);
        setErro("Não foi possível carregar as FVS.");
      });
  }, [t.id, t.empreendimento_id]);
  if (!fvs) return null;

  const recomendados = modelosDaAtividade(modelos, t.codigo_sequencia);
  const situacao = situacaoFvs(fvs);
  const alerta = alertaFvs(t, situacao, recomendados.length > 0);
  const TOM: Record<SituacaoFvs, string> = {
    sem_fvs: "bg-obra-fundo text-obra-suave",
    em_andamento: "bg-obra-info-fundo text-obra-info",
    com_nc: "bg-obra-nc-fundo text-obra-nc",
    aprovada: "bg-obra-ok-fundo text-obra-ok",
  };

  return (
    <section
      className={`obra-card space-y-3 p-4 ${alerta ? "border-l-4 border-obra-nc" : ""}`}
      aria-label="FVS da tarefa"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-extrabold text-obra-grafite">FVS</h3>
        <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${TOM[situacao]}`}>
          {ROTULO_SITUACAO_FVS[situacao]}
        </span>
      </div>
      {alerta && (
        <p role="alert" className="obra-alerta-erro">
          {alerta}
        </p>
      )}
      {erro && <p className="text-sm text-obra-nc">{erro}</p>}
      {fvs.length > 0 && (
        <ul className="space-y-1.5">
          {fvs.map((f) => (
            <li key={f.id}>
              <Link
                to="/fvs/$id"
                params={{ id: f.id }}
                className="flex items-center justify-between gap-2 rounded-xl bg-obra-fundo p-2.5 transition hover:brightness-95"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-obra-grafite">
                    {numeroFvs(f.numero)} · {f.modelo}
                  </span>
                  <span className="block truncate text-xs text-obra-suave">
                    {f.local} · {f.respondidos} de {f.total} itens
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                    f.nc > 0
                      ? TOM.com_nc
                      : f.status === "concluida"
                        ? TOM.aprovada
                        : TOM.em_andamento
                  }`}
                >
                  {f.nc > 0
                    ? `${f.nc} NC`
                    : f.status === "concluida"
                      ? "Concluída"
                      : "Em andamento"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-obra-suave">
        {recomendados.length
          ? `Modelo recomendado: ${recomendados[0]!.nome}${recomendados.length > 1 ? ` (+${recomendados.length - 1})` : ""}.`
          : t.codigo_sequencia
            ? "Nenhum modelo de FVS ligado a esta atividade. Você pode escolher qualquer modelo."
            : "Tarefa avulsa: escolha o modelo da FVS."}
        {!t.local_id && " A tarefa não tem local: escolha onde é a verificação."}
      </p>
      <Link to="/fvs/nova" search={{ tarefa: t.id }} className="obra-btn w-full">
        <ClipboardCheck className="h-5 w-5" aria-hidden />{" "}
        {fvs.length ? "Abrir nova FVS (reinspeção)" : "Abrir FVS desta tarefa"}
      </Link>
    </section>
  );
}

// Valor orçado da atividade da tarefa (orçamento vigente; só admin e engenheiro leem o orçamento).
function OrcadoDaAtividade({ tarefa: t }: { tarefa: Tarefa }) {
  const perfil = usePerfil();
  const [v, setV] = useState<Awaited<ReturnType<typeof orcado>> | undefined>(undefined);
  const pode = gerencia(perfil.papel);
  useEffect(() => {
    if (!pode) return;
    orcado(t.empreendimento_id, t.codigo_sequencia)
      .then(setV)
      .catch(() => setV(null));
  }, [t.empreendimento_id, t.codigo_sequencia, pode]);
  if (!pode || v === undefined) return null;
  return (
    <section className="obra-card flex flex-wrap items-center justify-between gap-2 p-4">
      <div>
        <h3 className="text-base font-extrabold text-obra-grafite">Valor orçado da atividade</h3>
        <p className="text-sm text-obra-suave">
          {v
            ? `${v.itens} ${v.itens === 1 ? "item" : "itens"} do orçamento vigente (${v.orcamento})`
            : "Sem orçamento aprovado vigente com esta atividade."}
        </p>
      </div>
      {v && (
        <p className="text-lg font-extrabold tabular-nums text-obra-grafite">{reais(v.valor)}</p>
      )}
      <Link
        to="/sequenciamento/$codigo"
        params={{ codigo: t.codigo_sequencia }}
        className="obra-link w-full text-sm"
      >
        Visão da atividade
      </Link>
    </section>
  );
}
