// Aba Kanban: escolher o quadro (da obra, da equipe, pessoal ou "todas as minhas"), filtros
// (responsável, equipe, etiqueta, prioridade, prazo, origem) e as visões Kanban | Lista (exporta
// para Excel) | Calendário (tarefas pelo prazo). Reaproveita o QuadroKanban dos Projetos.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Plus, SlidersHorizontal } from "lucide-react";
import { QuadroKanban, type AcoesKanban } from "@/components/kanban/QuadroKanban";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { fimDoMes, inicioDaSemana, inicioDoMes, rotuloMes, somarDias } from "@/lib/last-planner";
import { baixarArquivo } from "@/lib/pdf";
import { conclusaoAoMover, ordemNaPosicao, PASSO_ORDEM, porOrdem } from "@/lib/projetos";
import {
  COLUNAS_EXCEL,
  filtrarTarefas,
  linhasParaExcel,
  porUrgencia,
  PRIORIDADES,
  ROTULO_ORIGEM,
  statusTarefa,
  type FiltrosTarefa,
  type Origem,
  type StatusTarefa,
} from "@/lib/tarefas";
import {
  apagarLista,
  atualizarLista,
  carregarQuadro,
  criarLista,
  criarQuadro,
  criarTarefa,
  lerTarefa,
  minhasTarefas,
  moverTarefa,
  rebalancearLista,
  type DadosQuadro,
  type Equipe,
  type Lista,
  type Pessoa,
  type QuadroRow,
  type Tarefa,
  type TarefaComLocal,
} from "@/lib/tarefas-store";
import { FaceTarefa, SeloPrazoTarefa, type CtxTarefas } from "./comum";
import { DetalheTarefa } from "./DetalheTarefa";

type Visao = "kanban" | "lista" | "calendario";
const MINHAS = "minhas";
const chaveEscolha = (emp: string) => `checkobra:tarefas:quadro:${emp}`;

export function TelaKanban({
  emp,
  quadros,
  equipes,
  pessoas,
  nomeQuadro,
  ctx,
  tarefaAberta,
  onAbrirTarefa,
  onQuadrosMudaram,
}: {
  emp: Empreendimento;
  quadros: QuadroRow[];
  equipes: Equipe[];
  pessoas: Pessoa[];
  nomeQuadro: (q: QuadroRow) => string;
  ctx: CtxTarefas;
  tarefaAberta: string | null;
  onAbrirTarefa: (id: string | null) => void;
  onQuadrosMudaram: () => Promise<void>;
}) {
  const perfil = usePerfil();
  const gestor = gerencia(perfil.papel);
  const lider = (equipeId: string | null) =>
    equipes.some((e) => e.id === equipeId && e.lider_id === perfil.id);
  const daObra = quadros.filter((q) => q.tipo === "obra" && q.empreendimento_id === emp.id);
  const deEquipe = quadros.filter((q) => q.tipo === "equipe");
  const pessoal = quadros.find((q) => q.tipo === "pessoal");

  const [escolha, setEscolha] = useState<string>(() => {
    try {
      return localStorage.getItem(chaveEscolha(emp.id)) ?? "";
    } catch {
      return "";
    }
  });
  const valida = escolha === MINHAS || quadros.some((q) => q.id === escolha);
  const atual = valida ? escolha : (daObra[0]?.id ?? MINHAS);
  const escolher = (v: string) => {
    setEscolha(v);
    try {
      localStorage.setItem(chaveEscolha(emp.id), v);
    } catch {
      /* só não lembra */
    }
  };

  const [visao, setVisao] = useState<Visao>("kanban");
  const [filtros, setFiltros] = useState<FiltrosTarefa>({});
  const [dados, setDados] = useState<DadosQuadro | null>(null);
  const [minhas, setMinhas] = useState<TarefaComLocal[] | null>(null);
  const [avulsa, setAvulsa] = useState<Tarefa | null>(null); // aberta pelo link, de outro quadro
  const [erro, setErro] = useState("");
  const [novoQuadro, setNovoQuadro] = useState(false);

  const recarregar = useCallback(async () => {
    setErro("");
    try {
      if (atual === MINHAS) {
        setDados(null);
        setMinhas(await minhasTarefas(perfil.id));
      } else {
        setMinhas(null);
        setDados(await carregarQuadro(atual));
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar o quadro.");
    }
  }, [atual, perfil.id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const tarefas: Tarefa[] = useMemo(
    () => (atual === MINHAS ? (minhas ?? []) : (dados?.tarefas ?? [])),
    [atual, minhas, dados],
  );
  const listas = useMemo(() => dados?.listas ?? [], [dados]);
  const listaPorId = useMemo(() => new Map(listas.map((l) => [l.id, l])), [listas]);
  const filtroResolvido = {
    ...filtros,
    ...(filtros.responsavel === "eu" ? { responsavel: perfil.id } : {}),
  };
  const visiveis = useMemo(
    () => filtrarTarefas(tarefas, filtroResolvido, ctx.agora),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tarefas, JSON.stringify(filtroResolvido), ctx.agora],
  );
  const etiquetas = useMemo(
    () =>
      [...new Set(tarefas.flatMap((t) => t.etiquetas))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [tarefas],
  );
  const totalPorLista = useMemo(() => {
    const r: Record<string, number> = {};
    for (const t of tarefas) r[t.lista_id] = (r[t.lista_id] ?? 0) + 1;
    return r;
  }, [tarefas]);

  const quadro = dados?.quadro ?? null;
  const podeGerirListas =
    !!quadro &&
    (quadro.tipo === "pessoal"
      ? quadro.dono_id === perfil.id
      : quadro.tipo === "equipe"
        ? gestor || lider(quadro.equipe_id)
        : gestor);

  const atualizarLocal = (id: string, campos: Partial<Tarefa>) => {
    setDados((d) =>
      d ? { ...d, tarefas: d.tarefas.map((t) => (t.id === id ? { ...t, ...campos } : t)) } : d,
    );
    setMinhas((m) => (m ? m.map((t) => (t.id === id ? { ...t, ...campos } : t)) : m));
    setAvulsa((a) => (a && a.id === id ? { ...a, ...campos } : a));
  };

  const mover = async (tarefaId: string, listaId: string, ids: string[]) => {
    const t = tarefas.find((x) => x.id === tarefaId);
    if (!t) return;
    const ordens = ids
      .filter((x) => x !== tarefaId)
      .map((x) => tarefas.find((y) => y.id === x)?.ordem ?? 0);
    const { ordem, rebalancear } = ordemNaPosicao(ordens, ids.indexOf(tarefaId));
    atualizarLocal(tarefaId, {
      lista_id: listaId,
      ordem,
      concluida_em: conclusaoAoMover(t.concluida_em, !!listaPorId.get(listaId)?.conclusao),
    });
    try {
      const r = await moverTarefa(t, listaId, ordem);
      atualizarLocal(tarefaId, { concluida_em: r.tarefa.concluida_em, ordem: r.tarefa.ordem });
      if (r.proxima) {
        const prox = r.proxima;
        setDados((d) => (d ? { ...d, tarefas: [...d.tarefas, prox] } : d));
      }
      if (rebalancear) {
        await rebalancearLista(listaId);
        await recarregar();
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover a tarefa.");
      await recarregar();
    }
  };
  const moverParaFim = (tarefaId: string, listaId: string) => {
    const ids = [
      ...tarefas
        .filter((x) => x.lista_id === listaId && x.id !== tarefaId)
        .sort(porOrdem)
        .map((x) => x.id),
      tarefaId,
    ];
    void mover(tarefaId, listaId, ids);
  };

  const reordenarListas = async (ids: string[], movida: string) => {
    const ordens = ids.filter((x) => x !== movida).map((x) => listaPorId.get(x)?.ordem ?? 0);
    const { ordem, rebalancear } = ordemNaPosicao(ordens, ids.indexOf(movida));
    setDados((d) =>
      d ? { ...d, listas: d.listas.map((l) => (l.id === movida ? { ...l, ordem } : l)) } : d,
    );
    try {
      if (rebalancear)
        await Promise.all(ids.map((id, i) => atualizarLista(id, { ordem: (i + 1) * PASSO_ORDEM })));
      else await atualizarLista(movida, { ordem });
      if (rebalancear) await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover a lista.");
      await recarregar();
    }
  };

  const acoes: AcoesKanban<Tarefa, Lista> = {
    onMover: (id, lista, ids) => void mover(id, lista, ids),
    onReordenarListas: (ids, movida) => void reordenarListas(ids, movida),
    onAbrir: (t) => onAbrirTarefa(t.id),
    onAdicionar: async (listaId, titulo) => {
      if (!quadro) return;
      const naLista = tarefas.filter((t) => t.lista_id === listaId);
      const ordem = naLista.length
        ? Math.max(...naLista.map((t) => t.ordem)) + PASSO_ORDEM
        : PASSO_ORDEM;
      const nova = await criarTarefa({
        quadro_id: quadro.id,
        lista_id: listaId,
        titulo,
        ordem,
        empreendimento_id: quadro.empreendimento_id,
        equipe_id: quadro.tipo === "equipe" ? quadro.equipe_id : null,
        responsavel_id: quadro.tipo === "pessoal" ? perfil.id : null,
        criado_por: perfil.id,
      });
      setDados((d) => (d ? { ...d, tarefas: [...d.tarefas, nova] } : d));
    },
    onSalvarLista: async (l, campos) => {
      await atualizarLista(l.id, campos);
      await recarregar();
    },
    onApagarLista: async (l) => {
      await apagarLista(l.id);
      await recarregar();
    },
    onNovaLista: async (nome) => {
      if (!quadro) return;
      const ordem = listas.length
        ? Math.max(...listas.map((l) => l.ordem)) + PASSO_ORDEM
        : PASSO_ORDEM;
      const l = await criarLista(quadro.id, nome, ordem);
      setDados((d) => (d ? { ...d, listas: [...d.listas, l] } : d));
    },
  };

  // tarefa aberta pelo link (?tarefa=): do quadro atual ou de outro
  const aberta = tarefaAberta ? (tarefas.find((t) => t.id === tarefaAberta) ?? avulsa) : null;
  useEffect(() => {
    if (!tarefaAberta || tarefas.some((t) => t.id === tarefaAberta) || avulsa?.id === tarefaAberta)
      return;
    void lerTarefa(tarefaAberta)
      .then((t) => (t ? setAvulsa(t) : onAbrirTarefa(null)))
      .catch(() => onAbrirTarefa(null));
  }, [tarefaAberta, tarefas, avulsa, onAbrirTarefa]);
  const daquiMesmo = !!aberta && !!dados && dados.tarefas.some((t) => t.id === aberta.id);

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-w-[14rem] flex-1">
            <span className="sr-only">Quadro</span>
            <select
              className="obra-input font-bold"
              value={atual}
              onChange={(e) => {
                escolher(e.target.value);
                onAbrirTarefa(null);
              }}
            >
              <optgroup label="Meu">
                <option value={MINHAS}>Todas as minhas tarefas</option>
                {pessoal && <option value={pessoal.id}>Minhas tarefas (quadro pessoal)</option>}
              </optgroup>
              {daObra.length > 0 && (
                <optgroup label={`Obra · ${emp.nome}`}>
                  {daObra.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {deEquipe.length > 0 && (
                <optgroup label="Equipes">
                  {deEquipe.map((q) => (
                    <option key={q.id} value={q.id}>
                      {nomeQuadro(q)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {(gestor || equipes.some((e) => e.lider_id === perfil.id)) && (
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => setNovoQuadro(true)}
            >
              <Plus className="h-4 w-4" aria-hidden /> Novo quadro
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pilulas
            label="Visão"
            opcoes={[
              { v: "kanban" as const, l: "Kanban" },
              { v: "lista" as const, l: "Lista" },
              { v: "calendario" as const, l: "Calendário" },
            ]}
            valor={visao}
            onChange={setVisao}
          />
        </div>
        <Filtros
          filtros={filtros}
          onMudar={setFiltros}
          pessoas={pessoas}
          equipes={equipes}
          etiquetas={etiquetas}
          total={tarefas.length}
          visiveis={visiveis.length}
        />
      </div>

      {novoQuadro && (
        <NovoQuadro
          emp={emp}
          equipes={equipes.filter((e) => gestor || e.lider_id === perfil.id)}
          podeObra={gestor}
          onCancelar={() => setNovoQuadro(false)}
          onCriado={async (id) => {
            setNovoQuadro(false);
            await onQuadrosMudaram();
            escolher(id);
          }}
        />
      )}

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {atual !== MINHAS && !dados && !erro && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {atual === MINHAS && !minhas && !erro && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {!daObra.length && gestor && atual === MINHAS && (
        <div className="obra-card flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="flex-1">A obra {emp.nome} ainda não tem quadro de tarefas.</span>
          <button
            type="button"
            className="obra-btn min-h-11 px-3 text-sm"
            onClick={() =>
              void criarQuadro("obra", "Tarefas da obra", { empreendimento: emp.id })
                .then(async (id) => {
                  await onQuadrosMudaram();
                  escolher(id);
                })
                .catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível criar."),
                )
            }
          >
            Criar quadro da obra
          </button>
        </div>
      )}

      {visao === "kanban" && dados && (
        <QuadroKanban
          listas={listas}
          cartoes={visiveis}
          totalPorLista={totalPorLista}
          renderCartao={(t) => <FaceTarefa t={t} ctx={ctx} />}
          podeGerenciar={podeGerirListas}
          acoes={acoes}
        />
      )}
      {visao === "kanban" && atual === MINHAS && minhas && (
        <KanbanPorSituacao tarefas={visiveis} ctx={ctx} onAbrir={(t) => onAbrirTarefa(t.id)} />
      )}
      {visao === "lista" && (dados || minhas) && (
        <TabelaTarefas
          tarefas={visiveis}
          listas={listaPorId}
          ctx={ctx}
          onAbrir={(t) => onAbrirTarefa(t.id)}
          nomeArquivo={atual === MINHAS ? "minhas-tarefas" : (quadro?.nome ?? "tarefas")}
        />
      )}
      {visao === "calendario" && (dados || minhas) && (
        <CalendarioTarefas tarefas={visiveis} ctx={ctx} onAbrir={(t) => onAbrirTarefa(t.id)} />
      )}

      {aberta && (
        <DetalheTarefa
          key={aberta.id}
          tarefa={aberta}
          listas={daquiMesmo ? listas : null}
          pessoas={pessoas}
          equipes={equipes}
          ctx={ctx}
          podeApagar={aberta.criado_por === perfil.id || (daquiMesmo && podeGerirListas)}
          onFechar={() => onAbrirTarefa(null)}
          onMudou={(c) => atualizarLocal(c.id, c)}
          onMover={moverParaFim}
          onApagada={(id) => {
            setDados((d) => (d ? { ...d, tarefas: d.tarefas.filter((t) => t.id !== id) } : d));
            setMinhas((m) => (m ? m.filter((t) => t.id !== id) : m));
            onAbrirTarefa(null);
          }}
        />
      )}
    </div>
  );
}

// ───────────── filtros ─────────────

function Filtros({
  filtros,
  onMudar,
  pessoas,
  equipes,
  etiquetas,
  total,
  visiveis,
}: {
  filtros: FiltrosTarefa;
  onMudar: (f: FiltrosTarefa) => void;
  pessoas: Pessoa[];
  equipes: Equipe[];
  etiquetas: string[];
  total: number;
  visiveis: number;
}) {
  const ativos = Object.values(filtros).filter(Boolean).length;
  const set = (campo: keyof FiltrosTarefa, v: string) =>
    onMudar({ ...filtros, [campo]: v || undefined });
  return (
    <details className="group" open={ativos > 0 ? true : undefined}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold text-obra-grafite">
        <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filtros
        {ativos > 0 && (
          <span className="rounded-full bg-obra-marca px-2 text-xs text-obra-dourado-claro">
            {ativos}
          </span>
        )}
        <span className="ml-auto text-xs font-normal text-obra-suave">
          {visiveis} de {total} tarefas
        </span>
      </summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <input
          type="search"
          className="obra-input"
          placeholder="Buscar"
          aria-label="Buscar tarefa"
          value={filtros.texto ?? ""}
          onChange={(e) => set("texto", e.target.value)}
        />
        <select
          className="obra-input"
          aria-label="Responsável"
          value={filtros.responsavel ?? ""}
          onChange={(e) => set("responsavel", e.target.value)}
        >
          <option value="">Qualquer responsável</option>
          <option value="eu">Eu</option>
          <option value="sem">Sem responsável</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <select
          className="obra-input"
          aria-label="Prazo"
          value={filtros.prazo ?? ""}
          onChange={(e) => set("prazo", e.target.value)}
        >
          <option value="">Qualquer prazo</option>
          <option value="abertas">Abertas</option>
          <option value="atrasadas">Atrasadas</option>
          <option value="hoje">Vencem hoje</option>
          <option value="semana">Vencem nesta semana</option>
          <option value="sem_prazo">Sem prazo</option>
          <option value="concluidas">Concluídas</option>
        </select>
        <select
          className="obra-input"
          aria-label="Equipe"
          value={filtros.equipe ?? ""}
          onChange={(e) => set("equipe", e.target.value)}
        >
          <option value="">Qualquer equipe</option>
          {equipes.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
        <select
          className="obra-input"
          aria-label="Prioridade"
          value={filtros.prioridade ?? ""}
          onChange={(e) => set("prioridade", e.target.value)}
        >
          <option value="">Qualquer prioridade</option>
          {PRIORIDADES.map((p) => (
            <option key={p.v} value={p.v}>
              {p.l}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <select
            className="obra-input"
            aria-label="Etiqueta"
            value={filtros.etiqueta ?? ""}
            onChange={(e) => set("etiqueta", e.target.value)}
          >
            <option value="">Etiqueta</option>
            {etiquetas.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
          <select
            className="obra-input"
            aria-label="Origem"
            value={filtros.origem ?? ""}
            onChange={(e) => set("origem", e.target.value)}
          >
            <option value="">Origem</option>
            {(Object.keys(ROTULO_ORIGEM) as Origem[]).map((o) => (
              <option key={o} value={o}>
                {ROTULO_ORIGEM[o]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {ativos > 0 && (
        <button
          type="button"
          className="mt-2 text-sm font-bold text-obra-acao"
          onClick={() => onMudar({})}
        >
          Limpar filtros
        </button>
      )}
    </details>
  );
}

// ───────────── "todas as minhas": colunas por situação ─────────────

const COLUNAS_SITUACAO: { l: string; s: StatusTarefa[] }[] = [
  { l: "Atrasadas", s: ["atrasada"] },
  { l: "Vencem hoje", s: ["vence_hoje"] },
  { l: "Nesta semana", s: ["esta_semana"] },
  { l: "Depois", s: ["no_prazo"] },
  { l: "Sem prazo", s: ["sem_prazo"] },
  { l: "Concluídas (14 dias)", s: ["concluida_no_prazo", "concluida_com_atraso"] },
];
function KanbanPorSituacao({
  tarefas,
  ctx,
  onAbrir,
}: {
  tarefas: TarefaComLocal[] | Tarefa[];
  ctx: CtxTarefas;
  onAbrir: (t: Tarefa) => void;
}) {
  return (
    <div className="flex snap-x gap-3 overflow-x-auto pb-2">
      {COLUNAS_SITUACAO.map((c) => {
        const daqui = (tarefas as Tarefa[])
          .filter((t) => c.s.includes(statusTarefa(t, ctx.agora)))
          .sort(porUrgencia);
        return (
          <section
            key={c.l}
            aria-label={c.l}
            className="w-72 shrink-0 snap-start space-y-2 rounded-2xl bg-obra-coluna p-2"
          >
            <h3 className="px-1 text-sm font-extrabold text-obra-grafite">
              {c.l} <span className="font-semibold text-obra-suave">({daqui.length})</span>
            </h3>
            <ul className="space-y-2">
              {daqui.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="obra-card block w-full p-2 text-left"
                    onClick={() => onAbrir(t)}
                  >
                    <FaceTarefa t={t} ctx={ctx} />
                    {"quadro" in t && (
                      <span className="mt-1 block truncate text-[11px] text-obra-suave">
                        {(t as TarefaComLocal).quadro} · {(t as TarefaComLocal).lista}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// ───────────── lista (exporta para Excel) ─────────────

function TabelaTarefas({
  tarefas,
  listas,
  ctx,
  onAbrir,
  nomeArquivo,
}: {
  tarefas: Tarefa[];
  listas: Map<string, Lista>;
  ctx: CtxTarefas;
  onAbrir: (t: Tarefa) => void;
  nomeArquivo: string;
}) {
  const ordenadas = [...tarefas].sort(porUrgencia);
  const lista = (t: Tarefa) => listas.get(t.lista_id)?.nome ?? (t as TarefaComLocal).lista ?? "";
  const exportar = async () => {
    const { excelRelatorio } = await import("@/lib/estoque-exportar");
    const linhas = linhasParaExcel(
      ordenadas.map((t) => ({ ...t, lista: lista(t), quadro: (t as TarefaComLocal).quadro ?? "" })),
      (id) => (id ? (ctx.pessoas.get(id) ?? "") : ""),
      (id) => (id ? (ctx.equipes.get(id)?.nome ?? "") : ""),
      ctx.agora,
    );
    const blob = await excelRelatorio([
      {
        titulo: "Tarefas",
        colunas: COLUNAS_EXCEL.map((titulo) => ({
          titulo,
          largura: titulo === "Tarefa" ? 80 : 30,
        })),
        linhas,
      },
    ]);
    baixarArquivo(
      blob,
      `${nomeArquivo.replace(/[^\w-]+/g, "-").toLowerCase()}-${ctx.agora.data}.xlsx`,
    );
  };
  return (
    <div className="obra-card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-obra-borda p-2">
        <span className="flex-1 px-1 text-sm font-bold text-obra-suave">
          {ordenadas.length} tarefas
        </span>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!ordenadas.length}
          onClick={() => void exportar()}
        >
          <Download className="h-4 w-4" aria-hidden /> Excel
        </button>
      </div>
      {!ordenadas.length ? (
        <p className="p-4 text-center text-sm text-obra-suave">Nenhuma tarefa.</p>
      ) : (
        <ul className="divide-y divide-obra-borda">
          {ordenadas.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left hover:bg-obra-fundo"
                onClick={() => onAbrir(t)}
              >
                <span className="min-w-0 flex-1 basis-48 break-words font-bold text-obra-grafite">
                  {t.titulo}
                </span>
                <span className="text-xs text-obra-suave">{lista(t)}</span>
                <span className="text-xs text-obra-suave">
                  {t.responsavel_id ? (ctx.pessoas.get(t.responsavel_id) ?? "") : "Sem responsável"}
                </span>
                <SeloPrazoTarefa t={t} agora={ctx.agora} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ───────────── calendário (pelo prazo) ─────────────

const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
function CalendarioTarefas({
  tarefas,
  ctx,
  onAbrir,
}: {
  tarefas: Tarefa[];
  ctx: CtxTarefas;
  onAbrir: (t: Tarefa) => void;
}) {
  const [mes, setMes] = useState(inicioDoMes(ctx.agora.data));
  const ini = inicioDaSemana(mes);
  const fim = somarDias(inicioDaSemana(fimDoMes(mes)), 6);
  const dias: string[] = [];
  for (let d = ini; d <= fim; d = somarDias(d, 1)) dias.push(d);
  const porDia = new Map<string, Tarefa[]>();
  for (const t of tarefas) if (t.prazo) porDia.set(t.prazo, [...(porDia.get(t.prazo) ?? []), t]);
  const semPrazo = tarefas.filter((t) => !t.prazo).length;
  const cor = (t: Tarefa) => {
    const s = statusTarefa(t, ctx.agora);
    return s === "atrasada"
      ? "bg-obra-nc-fundo text-obra-nc"
      : s === "vence_hoje"
        ? "bg-obra-alerta-fundo text-obra-alerta"
        : s.startsWith("concluida")
          ? "bg-obra-ok-fundo text-obra-ok line-through"
          : "bg-obra-fundo text-obra-grafite";
  };
  return (
    <section className="obra-card space-y-2 p-3" aria-label="Calendário pelo prazo">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Mês anterior"
          onClick={() => setMes(inicioDoMes(somarDias(mes, -1)))}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <h2 className="font-extrabold capitalize text-obra-grafite">{rotuloMes(mes)}</h2>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Próximo mês"
          onClick={() => setMes(somarDias(fimDoMes(mes), 1))}
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-obra-suave">
        {SEMANA.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dias.map((d) => {
          const ts = (porDia.get(d) ?? []).sort(porUrgencia);
          return (
            <div
              key={d}
              className={`min-h-20 space-y-0.5 rounded-lg border p-1 ${
                d.slice(0, 7) === mes.slice(0, 7)
                  ? "border-obra-borda"
                  : "border-transparent opacity-40"
              } ${d === ctx.agora.data ? "ring-2 ring-obra-laranja" : ""}`}
            >
              <span className="block text-[11px] font-bold text-obra-suave">
                {Number(d.slice(8))}
              </span>
              {ts.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`block w-full truncate rounded px-1 text-left text-[10px] font-bold ${cor(t)}`}
                  title={t.titulo}
                  onClick={() => onAbrir(t)}
                >
                  {t.titulo}
                </button>
              ))}
              {ts.length > 3 && (
                <span className="block text-[10px] text-obra-suave">+{ts.length - 3}</span>
              )}
            </div>
          );
        })}
      </div>
      {semPrazo > 0 && (
        <p className="text-xs text-obra-suave">
          {semPrazo}{" "}
          {semPrazo === 1 ? "tarefa sem prazo não aparece" : "tarefas sem prazo não aparecem"} no
          calendário.
        </p>
      )}
    </section>
  );
}

// ───────────── novo quadro ─────────────

function NovoQuadro({
  emp,
  equipes,
  podeObra,
  onCancelar,
  onCriado,
}: {
  emp: Empreendimento;
  equipes: Equipe[];
  podeObra: boolean;
  onCancelar: () => void;
  onCriado: (id: string) => Promise<void>;
}) {
  const [tipo, setTipo] = useState<"obra" | "equipe">(podeObra ? "obra" : "equipe");
  const [nome, setNome] = useState("");
  const [equipe, setEquipe] = useState(equipes[0]?.id ?? "");
  const [erro, setErro] = useState("");
  const criar = async () => {
    if (!nome.trim()) return setErro("Dê um nome ao quadro.");
    if (tipo === "equipe" && !equipe) return setErro("Escolha a equipe (crie na aba Equipes).");
    try {
      const id = await criarQuadro(
        tipo,
        nome,
        tipo === "obra" ? { empreendimento: emp.id } : { equipe },
      );
      await onCriado(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o quadro.");
    }
  };
  return (
    <div className="obra-card space-y-2 p-3">
      <h3 className="font-extrabold text-obra-grafite">Novo quadro</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        <select
          className="obra-input"
          aria-label="Tipo do quadro"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as "obra" | "equipe")}
        >
          {podeObra && <option value="obra">Da obra ({emp.nome})</option>}
          <option value="equipe">De uma equipe</option>
        </select>
        {tipo === "equipe" && (
          <select
            className="obra-input"
            aria-label="Equipe"
            value={equipe}
            onChange={(e) => setEquipe(e.target.value)}
          >
            {!equipes.length && <option value="">Nenhuma equipe</option>}
            {equipes.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        )}
        <input
          className="obra-input"
          placeholder="Nome do quadro"
          aria-label="Nome do quadro"
          value={nome}
          maxLength={120}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void criar()}
        />
      </div>
      <p className="text-xs text-obra-suave">
        Listas criadas: A fazer, Em andamento, Aguardando terceiros, Em revisão e Concluído.
      </p>
      {erro && <p className="text-sm font-bold text-obra-nc">{erro}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn min-h-11 px-4 text-sm"
          onClick={() => void criar()}
        >
          Criar quadro
        </button>
        <button type="button" className="obra-btn-claro min-h-11 px-4 text-sm" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
