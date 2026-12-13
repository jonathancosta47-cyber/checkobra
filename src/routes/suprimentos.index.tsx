// Gestão de Suprimentos: quadro Kanban único da empresa (a obra vê as demandas das suas obras;
// suprimentos e admin veem todas), Lista (tabela com exportação para Excel) e Calendário de
// necessidades. ?demanda=<id> abre o detalhe; ?nova=1 (&tarefa=<id>) abre o formulário.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Boxes, Download, Plus, Search, Settings, X } from "lucide-react";
import { Pagina, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { QuadroKanban, type AcoesKanban } from "@/components/kanban/QuadroKanban";
import { CartaoSup, SeloSituacao, type ContextoSup } from "@/components/suprimentos/comum";
import { NovaDemanda } from "@/components/suprimentos/NovaDemanda";
import { DetalheDemanda } from "@/components/suprimentos/DetalheDemanda";
import { AbaEstoque, type SecaoEstoque } from "@/components/estoque/AbaEstoque";
import { AbaCotacoes, type SecaoCotacoes } from "@/components/cotacoes/AbaCotacoes";
import { alertasEstoque } from "@/lib/estoque-store";
import { useAssinatura } from "@/components/assinatura-contexto";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, dataCurta, hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { baixarArquivo as baixarBlob } from "@/lib/pdf";
import { ordemNaPosicao, porOrdem, PASSO_ORDEM } from "@/lib/projetos";
import {
  calendarioSemanal,
  categoriasEmUso,
  filtrarDemandas,
  filtroSupAtivo,
  fornecedoresEmUso,
  indicadoresSup,
  linhasExcel,
  numeroSup,
  ROTULO_SITUACAO,
  type CalendarioCompras,
  type FiltroSup,
  type LeadTime,
} from "@/lib/suprimentos";
import {
  apagarListaSup,
  atualizarListaSup,
  avisarStatus,
  carregarQuadroSup,
  criarListaSup,
  feriadosSup,
  lerConfigSup,
  listarLeadTimes,
  listarPessoasSup,
  moverDemanda,
  type ConfigSup,
  type DadosQuadroSup,
  type Demanda,
  type ListaSup,
  type Pessoa,
} from "@/lib/suprimentos-store";

type Visao = "kanban" | "lista" | "calendario";
const SECOES: SecaoEstoque[] = [
  "saldo",
  "movimentar",
  "inventario",
  "requisicoes",
  "relatorios",
  "etiquetas",
  "configurar",
];

export const Route = createFileRoute("/suprimentos/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    demanda?: string | undefined;
    nova?: boolean | undefined;
    tarefa?: string | undefined;
    visao?: Visao | undefined;
    aba?: "estoque" | "cotacoes" | undefined;
    secao?: SecaoEstoque | undefined;
    item?: string | undefined;
    cot?: SecaoCotacoes | undefined;
    pedido?: string | undefined;
  } => ({
    ...(typeof s["demanda"] === "string" ? { demanda: s["demanda"] } : {}),
    ...(s["nova"] === true || s["nova"] === "1" || s["nova"] === 1 ? { nova: true } : {}),
    ...(typeof s["tarefa"] === "string" ? { tarefa: s["tarefa"] } : {}),
    ...(s["visao"] === "lista" || s["visao"] === "calendario" ? { visao: s["visao"] } : {}),
    ...(s["aba"] === "estoque" || s["aba"] === "cotacoes" ? { aba: s["aba"] } : {}),
    ...(s["cot"] === "requisicoes" || s["cot"] === "fornecedores" ? { cot: s["cot"] } : {}),
    ...(typeof s["pedido"] === "string" ? { pedido: s["pedido"] } : {}),
    ...(SECOES.includes(s["secao"] as SecaoEstoque) ? { secao: s["secao"] as SecaoEstoque } : {}),
    ...(typeof s["item"] === "string" ? { item: s["item"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Gestão de Suprimentos — CheckObra" },
      {
        name: "description",
        content: "Demandas de compra da obra, lead time, pedidos, estoque e cotações.",
      },
    ],
  }),
  component: TelaSuprimentos,
});

function TelaSuprimentos() {
  const { aba, secao = "saldo", item, cot = "pedidos", pedido } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { liberado } = useAssinatura();
  const comEstoque = liberado("estoque");
  const comCotacoes = liberado("suprimentos_cotacoes");
  const abas =
    comEstoque || comCotacoes ? (
      <Pilulas
        label="Gestão de Suprimentos"
        opcoes={[
          { v: "demandas" as const, l: "Demandas" },
          ...(comEstoque ? [{ v: "estoque" as const, l: "Estoque" }] : []),
          ...(comCotacoes ? [{ v: "cotacoes" as const, l: "Cotações" }] : []),
        ]}
        valor={aba ?? "demandas"}
        onChange={(v) =>
          void navigate({
            search: () => (v === "demandas" ? {} : { aba: v }),
          })
        }
      />
    ) : null;
  if (aba === "cotacoes" && comCotacoes)
    return (
      <main className="mx-auto w-full max-w-[100rem] px-4 pb-6">
        <div className="relative z-10 -mt-7 space-y-3">
          <div className="obra-card p-3">{abas}</div>
          <AbaCotacoes
            secao={cot}
            pedido={pedido ?? null}
            onNavegar={(n) =>
              void navigate({
                search: (s) => {
                  const secaoNova = n.secao ?? s.cot ?? "pedidos";
                  const pedidoNovo = n.pedido === undefined ? s.pedido : n.pedido;
                  return {
                    aba: "cotacoes" as const,
                    ...(secaoNova !== "pedidos" ? { cot: secaoNova } : {}),
                    ...(pedidoNovo ? { pedido: pedidoNovo } : {}),
                  };
                },
              })
            }
          />
        </div>
      </main>
    );
  if (aba === "estoque" && comEstoque)
    return (
      <main className="mx-auto w-full max-w-5xl px-4 pb-6">
        <div className="relative z-10 -mt-7 space-y-3">
          <div className="obra-card p-3">{abas}</div>
          <AbaEstoque
            secao={secao}
            item={item ?? null}
            onSecao={(sec) =>
              void navigate({
                search: () => ({
                  aba: "estoque" as const,
                  ...(sec === "saldo" ? {} : { secao: sec }),
                }),
              })
            }
          />
        </div>
      </main>
    );
  return (
    <TelaDemandas
      abas={
        abas && (
          <>
            {abas}
            <AlertasEstoque
              onVer={() => void navigate({ search: () => ({ aba: "estoque" as const }) })}
            />
          </>
        )
      }
    />
  );
}

// Card no início de Suprimentos: itens abaixo do mínimo, vencidos e vencendo (todas as obras que a
// pessoa vê).
function AlertasEstoque({ onVer }: { onVer: () => void }) {
  const [a, setA] = useState<Awaited<ReturnType<typeof alertasEstoque>>>(null);
  useEffect(() => {
    alertasEstoque(null, hojeLocal())
      .then(setA)
      .catch(() => setA(null));
  }, []);
  if (!a || (!a.abaixoMinimo && !a.vencidos && !a.vencendo)) return null;
  const partes = [
    a.abaixoMinimo && `${a.abaixoMinimo} abaixo do mínimo`,
    a.vencidos && `${a.vencidos} com lote vencido`,
    a.vencendo && `${a.vencendo} vencendo em 30 dias`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onVer}
      className="flex min-h-11 w-full items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm font-bold text-amber-900"
    >
      <Boxes className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">Estoque: {partes.join(" · ")}</span>
      <span className="obra-link shrink-0">Ver</span>
    </button>
  );
}

function TelaDemandas({ abas }: { abas: ReactNode }) {
  const { demanda: aberta, nova, tarefa, visao = "kanban" } = Route.useSearch();
  const { liberado } = useAssinatura();
  // demanda que acabou de ir para "Entregue": abre com o recebimento no estoque
  const [receberId, setReceberId] = useState<string | null>(null);
  const navigate = useNavigate({ from: Route.fullPath });
  const perfil = usePerfil();
  const { lista: obrasLista, atual } = useEmpreendimentos();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [dados, setDados] = useState<DadosQuadroSup | null>(null);
  const [leadTimes, setLeadTimes] = useState<LeadTime[]>([]);
  const [config, setConfig] = useState<ConfigSup | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [feriados, setFeriados] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState<FiltroSup>({});
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const recarregar = useCallback(async () => {
    try {
      setDados(await carregarQuadroSup());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as demandas.");
    }
  }, []);
  useEffect(() => {
    void recarregar();
    listarLeadTimes()
      .then((l) =>
        setLeadTimes(
          l.map((x) => ({
            ...x,
            total: x.total ?? x.prazo_cotacao + x.prazo_aprovacao + x.prazo_entrega,
          })),
        ),
      )
      .catch(() => undefined);
    lerConfigSup()
      .then(setConfig)
      .catch(() => undefined);
    listarPessoasSup()
      .then(setPessoas)
      .catch(() => undefined);
    feriadosSup()
      .then(setFeriados)
      .catch(() => undefined);
  }, [recarregar]);

  const hoje = hojeLocal();
  const obras = useMemo(
    () => (obrasLista ?? []).map((e) => ({ id: e.id, nome: e.nome })),
    [obrasLista],
  );
  const canceladas = useMemo(
    () => new Set((dados?.listas ?? []).filter((l) => l.etapa === "cancelada").map((l) => l.id)),
    [dados],
  );
  const ctx: ContextoSup = useMemo(
    () => ({
      pessoas: new Map(pessoas.map((p) => [p.id, p.nome])),
      obras: new Map(obras.map((o) => [o.id, o.nome])),
      canceladas,
      mostrarObra: obras.length > 1,
      hoje,
    }),
    [pessoas, obras, canceladas, hoje],
  );
  const cal: CalendarioCompras = useMemo(
    () => ({ diasUteis: !!config?.dias_uteis, feriados }),
    [config, feriados],
  );
  const visiveis = useMemo(
    () => (dados ? filtrarDemandas(dados.demandas, filtro, canceladas, hoje) : []),
    [dados, filtro, canceladas, hoje],
  );
  const totalPorLista = useMemo(() => {
    const t: Record<string, number> = {};
    for (const d of dados?.demandas ?? []) t[d.lista_id] = (t[d.lista_id] ?? 0) + 1;
    return t;
  }, [dados]);
  const ind = useMemo(
    () => indicadoresSup(visiveis, canceladas, leadTimes, config?.lead_time_padrao ?? 15, hoje),
    [visiveis, canceladas, leadTimes, config, hoje],
  );

  const atualizarLocal = (id: string, campos: Partial<Demanda>) =>
    setDados((d) =>
      d ? { ...d, demandas: d.demandas.map((x) => (x.id === id ? { ...x, ...campos } : x)) } : d,
    );

  const mover = async (id: string, listaId: string, ids: string[]) => {
    if (!dados) return;
    const dem = dados.demandas.find((x) => x.id === id);
    const destino = dados.listas.find((l) => l.id === listaId);
    if (!dem || !destino) return;
    const antes = dados.listas.find((l) => l.id === dem.lista_id);
    const ordens = ids
      .filter((x) => x !== id)
      .map((x) => dados.demandas.find((y) => y.id === x)?.ordem ?? 0);
    const { ordem } = ordemNaPosicao(ordens, ids.indexOf(id));
    atualizarLocal(id, { lista_id: listaId, ordem });
    try {
      const r = await moverDemanda(id, listaId, ordem);
      atualizarLocal(id, { ...r, ordem: Number(r.ordem) } as Partial<Demanda>);
      // aviso ao solicitante ao emitir o pedido ou entregar (pode estar desligado nas configurações)
      const evento =
        destino.etapa === "pedido" && antes?.etapa !== "pedido"
          ? "pedido_emitido"
          : destino.etapa === "entregue" && antes?.etapa !== "entregue"
            ? "entregue"
            : null;
      if (
        evento === "entregue" &&
        liberado("estoque") &&
        ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(perfil.papel)
      ) {
        setReceberId(id);
        void navigate({ search: (s) => ({ ...s, demanda: id }) });
      }
      if (evento)
        avisarStatus(id, evento)
          .then(() =>
            setAviso(
              `Aviso de ${evento === "entregue" ? "entrega" : "pedido emitido"} enviado ao solicitante.`,
            ),
          )
          .catch((e: unknown) =>
            setAviso(
              `Aviso ao solicitante não enviado: ${e instanceof Error ? e.message : String(e)}`,
            ),
          );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover a demanda.");
      await recarregar();
    }
  };

  const reordenarListas = async (ids: string[], movida: string) => {
    if (!dados) return;
    const ordens = ids
      .filter((x) => x !== movida)
      .map((x) => dados.listas.find((l) => l.id === x)?.ordem ?? 0);
    const { ordem, rebalancear } = ordemNaPosicao(ordens, ids.indexOf(movida));
    try {
      if (rebalancear)
        await Promise.all(
          ids.map((x, i) => atualizarListaSup(x, { ordem: (i + 1) * PASSO_ORDEM })),
        );
      else await atualizarListaSup(movida, { ordem });
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover a lista.");
    }
  };

  const acoes: AcoesKanban<Demanda, ListaSup> = {
    onMover: (id, l, ids) => void mover(id, l, ids),
    onReordenarListas: (ids, m) => void reordenarListas(ids, m),
    onAbrir: (d) => void navigate({ search: (s) => ({ ...s, demanda: d.id }) }),
    onSalvarLista: async (l, c) => {
      await atualizarListaSup(l.id, c);
      await recarregar();
    },
    onApagarLista: async (l) => {
      await apagarListaSup(l.id);
      await recarregar();
    },
    onNovaLista: async (nome) => {
      if (!dados) return;
      const ordem = Math.max(0, ...dados.listas.map((l) => l.ordem)) + PASSO_ORDEM;
      await criarListaSup(dados.quadroId, nome, ordem);
      await recarregar();
    },
  };

  const selecionada = aberta ? dados?.demandas.find((d) => d.id === aberta) : undefined;
  const fecharDetalhe = () => void navigate({ search: (s) => ({ ...s, demanda: undefined }) });
  const listaNova =
    dados?.listas.find((l) => l.etapa === "nova") ?? [...(dados?.listas ?? [])].sort(porOrdem)[0];
  const obraInicial = atual?.id ?? obras[0]?.id ?? "";

  const exportar = async () => {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const linhas = linhasExcel(
      visiveis,
      {
        obra: (id) => ctx.obras.get(id) ?? "",
        pessoa: (id) => (id && ctx.pessoas.get(id)) || "",
        lista: (id) => dados?.listas.find((l) => l.id === id)?.nome ?? "",
      },
      canceladas,
      hoje,
    );
    const blob = await writeXlsxFile(
      linhas.map((l, i) =>
        l.map((v) =>
          v === null || v === ""
            ? null
            : { value: v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) },
        ),
      ),
      {
        sheet: "Demandas",
        stickyRowsCount: 1,
        columns: linhas[0]!.map((_, k) => ({ width: k === 1 ? 40 : 16 })),
      },
    ).toBlob();
    baixarBlob(blob, `suprimentos-${hoje}.xlsx`);
  };

  return (
    <main className="mx-auto w-full max-w-[100rem] px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        {abas}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-lg font-extrabold text-obra-grafite">
            Demandas de compra
          </h2>
          {(gestor || gerencia(perfil.papel)) && (
            <Link
              to="/configuracoes/suprimentos"
              className="obra-icone-btn"
              aria-label="Configurações de suprimentos"
            >
              <Settings className="h-5 w-5" aria-hidden />
            </Link>
          )}
          <button
            type="button"
            className="obra-btn min-h-12 px-4"
            disabled={!dados || !config || !obras.length}
            onClick={() => void navigate({ search: (s) => ({ ...s, nova: true }) })}
          >
            <Plus className="h-5 w-5" aria-hidden /> Nova demanda
          </button>
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <Numero rotulo="Abertas" valor={String(ind.abertas)} />
          <Numero
            rotulo="A pedir na semana"
            valor={String(ind.aPedirSemana)}
            alerta={ind.aPedirSemana > 0}
          />
          <Numero rotulo="Atrasadas" valor={String(ind.atrasadas)} alerta={ind.atrasadas > 0} />
          <Numero
            rotulo="Entregues no prazo"
            valor={ind.pctNoPrazo == null ? "—" : `${ind.pctNoPrazo}%`}
          />
          <Numero rotulo="Economia" valor={reais(ind.economia)} />
          <Numero
            rotulo="Lead time real"
            valor={
              ind.leadTimePorCategoria.length
                ? `${Math.round(
                    ind.leadTimePorCategoria.reduce((s, c) => s + c.realMedio * c.entregas, 0) /
                      Math.max(
                        1,
                        ind.leadTimePorCategoria.reduce((s, c) => s + c.entregas, 0),
                      ),
                  )} d`
                : "—"
            }
          />
        </dl>
        {ind.leadTimePorCategoria.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-bold text-obra-suave">
              Lead time real × cadastrado por categoria
            </summary>
            <table className="mt-2 w-full text-left">
              <thead className="text-xs text-obra-suave">
                <tr>
                  <th className="py-1">Categoria</th>
                  <th className="py-1 text-right">Real (média)</th>
                  <th className="py-1 text-right">Cadastrado</th>
                  <th className="py-1 text-right">Entregas</th>
                </tr>
              </thead>
              <tbody>
                {ind.leadTimePorCategoria.map((c) => (
                  <tr key={c.categoria} className="border-t border-obra-borda">
                    <td className="py-1">{c.categoria}</td>
                    <td
                      className={`py-1 text-right font-bold ${c.realMedio > c.cadastrado ? "text-obra-nc" : "text-obra-ok"}`}
                    >
                      {c.realMedio.toLocaleString("pt-BR")} d
                    </td>
                    <td className="py-1 text-right">{c.cadastrado} d</td>
                    <td className="py-1 text-right">{c.entregas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
        <Pilulas
          label="Visualização"
          opcoes={[
            { v: "kanban" as const, l: "Kanban" },
            { v: "lista" as const, l: "Lista" },
            { v: "calendario" as const, l: "Calendário" },
          ]}
          valor={visao}
          onChange={(v) =>
            void navigate({ search: (s) => ({ ...s, visao: v === "kanban" ? undefined : v }) })
          }
        />
        <Filtros
          valor={filtro}
          onChange={setFiltro}
          pessoas={pessoas}
          obras={obras}
          categorias={categoriasEmUso(dados?.demandas ?? [])}
          fornecedores={fornecedoresEmUso(dados?.demandas ?? [])}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro mt-3">
          {erro}{" "}
          <button type="button" className="underline" onClick={() => setErro("")}>
            Fechar
          </button>
        </p>
      )}
      {aviso && (
        <p role="status" className="mt-3 rounded-xl bg-obra-info-fundo p-3 text-sm text-obra-info">
          {aviso}{" "}
          <button type="button" className="font-bold underline" onClick={() => setAviso("")}>
            Fechar
          </button>
        </p>
      )}
      {!dados && !erro && (
        <p role="status" className="mt-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {dados && (
        <div className="mt-4">
          {visao === "kanban" && (
            <QuadroKanban
              listas={dados.listas}
              cartoes={visiveis}
              totalPorLista={totalPorLista}
              renderCartao={(d) => <CartaoSup d={d} ctx={ctx} />}
              podeGerenciar={gestor}
              podeArrastar={gestor}
              acoes={acoes}
            />
          )}
          {visao === "lista" && (
            <Tabela
              demandas={visiveis}
              listas={dados.listas}
              ctx={ctx}
              abrir={acoes.onAbrir}
              exportar={() => void exportar()}
            />
          )}
          {visao === "calendario" && (
            <Calendario
              semanas={calendarioSemanal(visiveis, canceladas, hoje, 8)}
              ctx={ctx}
              abrir={acoes.onAbrir}
            />
          )}
        </div>
      )}
      {selecionada && dados && (
        <DetalheDemanda
          key={selecionada.id}
          demanda={selecionada}
          receberAoAbrir={receberId === selecionada.id}
          listas={dados.listas}
          pessoas={pessoas}
          ctx={ctx}
          gestor={gestor}
          cal={cal}
          onFechar={fecharDetalhe}
          onMudou={(c) => atualizarLocal(c.id, c)}
          onMover={(id, listaId) => {
            const ids = [
              ...dados.demandas
                .filter((x) => x.lista_id === listaId && x.id !== id)
                .sort(porOrdem)
                .map((x) => x.id),
              id,
            ];
            void mover(id, listaId, ids);
          }}
          onApagada={(id) => {
            setDados((d) => (d ? { ...d, demandas: d.demandas.filter((x) => x.id !== id) } : d));
            fecharDetalhe();
          }}
        />
      )}
      {nova && dados && config && listaNova && obras.length > 0 && (
        <NovaDemanda
          obras={obras}
          obraInicial={obraInicial}
          quadroId={dados.quadroId}
          listaInicial={listaNova.id}
          leadTimes={leadTimes}
          config={config}
          feriados={feriados}
          tarefaInicial={tarefa}
          onCancelar={() =>
            void navigate({ search: (s) => ({ ...s, nova: undefined, tarefa: undefined }) })
          }
          onCriada={(d) => {
            setDados((x) => (x ? { ...x, demandas: [...x.demandas, d] } : x));
            void navigate({
              search: (s) => ({ ...s, nova: undefined, tarefa: undefined, demanda: d.id }),
            });
          }}
        />
      )}
    </main>
  );
}

function Numero({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl bg-obra-fundo p-2">
      <dt className="text-[11px] font-bold leading-tight text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-lg font-extrabold tabular-nums ${alerta ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

const SITUACOES: { v: NonNullable<FiltroSup["situacao"]>; l: string }[] = [
  { v: "abertas", l: "Abertas" },
  { v: "atrasadas", l: "Atrasadas (pedido ou entrega)" },
  { v: "pedir_hoje", l: ROTULO_SITUACAO.pedir_hoje },
  { v: "pedido_atrasado", l: ROTULO_SITUACAO.pedido_atrasado },
  { v: "entrega_atrasada", l: ROTULO_SITUACAO.entrega_atrasada },
  { v: "aguardando_entrega", l: ROTULO_SITUACAO.aguardando_entrega },
  { v: "no_prazo", l: ROTULO_SITUACAO.no_prazo },
  { v: "entregue_no_prazo", l: ROTULO_SITUACAO.entregue_no_prazo },
  { v: "entregue_com_atraso", l: ROTULO_SITUACAO.entregue_com_atraso },
  { v: "cancelada", l: ROTULO_SITUACAO.cancelada },
];

function Filtros({
  valor,
  onChange,
  pessoas,
  obras,
  categorias,
  fornecedores,
}: {
  valor: FiltroSup;
  onChange: (f: FiltroSup) => void;
  pessoas: Pessoa[];
  obras: { id: string; nome: string }[];
  categorias: string[];
  fornecedores: string[];
}) {
  const [aberto, setAberto] = useState(false);
  const set = (k: keyof FiltroSup, v: string) => onChange({ ...valor, [k]: v || undefined });
  const sel = (
    k: keyof FiltroSup,
    rotulo: string,
    opcoes: { v: string; l: string }[],
    todos: string,
  ) =>
    opcoes.length ? (
      <label className="block min-w-0">
        <span className="sr-only">{rotulo}</span>
        <select
          aria-label={rotulo}
          className="field w-full text-sm font-semibold"
          value={(valor[k] as string | undefined) ?? ""}
          onChange={(e) => set(k, e.target.value)}
        >
          <option value="">{todos}</option>
          {opcoes.map((o) => (
            <option key={o.v} value={o.v}>
              {o.l}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Buscar demanda</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
            aria-hidden
          />
          <input
            className="field w-full pl-9 text-sm"
            placeholder="Buscar por título, fornecedor ou categoria"
            value={valor.q ?? ""}
            onChange={(e) => set("q", e.target.value)}
          />
        </label>
        <button
          type="button"
          className="flex min-h-12 shrink-0 items-center rounded-xl border border-obra-borda bg-obra-card px-3 text-sm font-bold text-obra-suave lg:hidden"
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        >
          Filtros
        </button>
        {filtroSupAtivo(valor) && (
          <button
            type="button"
            className="flex min-h-12 shrink-0 items-center gap-1 px-2 text-sm font-bold text-obra-suave"
            onClick={() => onChange({})}
          >
            <X className="h-4 w-4" aria-hidden /> Limpar
          </button>
        )}
      </div>
      <div className={`${aberto ? "grid" : "hidden"} grid-cols-2 gap-2 lg:grid lg:grid-cols-5`}>
        {sel(
          "responsavel",
          "Responsável",
          [
            ...pessoas
              .filter((p) => p.papel === "suprimentos" || p.papel === "admin_empresa")
              .map((p) => ({ v: p.id, l: p.nome })),
            { v: "sem", l: "Sem responsável" },
          ],
          "Todos os responsáveis",
        )}
        {sel("situacao", "Situação", SITUACOES, "Todas as situações")}
        {sel(
          "categoria",
          "Categoria",
          categorias.map((c) => ({ v: c, l: c })),
          "Todas as categorias",
        )}
        {sel(
          "fornecedor",
          "Fornecedor",
          fornecedores.map((c) => ({ v: c, l: c })),
          "Todos os fornecedores",
        )}
        {obras.length > 1 &&
          sel(
            "obra",
            "Obra",
            obras.map((o) => ({ v: o.id, l: o.nome })),
            "Todas as obras",
          )}
      </div>
    </div>
  );
}

function Tabela({
  demandas,
  listas,
  ctx,
  abrir,
  exportar,
}: {
  demandas: Demanda[];
  listas: ListaSup[];
  ctx: ContextoSup;
  abrir: (d: Demanda) => void;
  exportar: () => void;
}) {
  const linhas = [...demandas].sort((a, b) =>
    (a.data_limite_pedido ?? "9").localeCompare(b.data_limite_pedido ?? "9"),
  );
  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!linhas.length}
          onClick={exportar}
        >
          <Download className="h-4 w-4" aria-hidden /> Exportar para Excel
        </button>
      </div>
      {!linhas.length ? (
        <p className="obra-card p-5 text-center text-obra-suave">Nenhuma demanda.</p>
      ) : (
        <div className="obra-card overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="border-b border-obra-borda text-xs uppercase text-obra-suave">
              <tr>
                <th className="p-3">Demanda</th>
                {ctx.mostrarObra && <th className="p-3">Obra</th>}
                <th className="p-3">Etapa</th>
                <th className="p-3">Situação</th>
                <th className="p-3">Necessário</th>
                <th className="p-3">Pedir até</th>
                <th className="p-3">Responsável</th>
                <th className="p-3">Fornecedor</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((d) => (
                <tr key={d.id} className="border-b border-obra-borda last:border-0">
                  <td className="p-0">
                    <button
                      type="button"
                      className="block min-h-11 w-full p-3 text-left font-bold text-obra-grafite hover:text-obra-laranja-texto"
                      onClick={() => abrir(d)}
                    >
                      <span className="block text-[11px] text-obra-suave">
                        {numeroSup(d.numero)}
                      </span>
                      {d.titulo}
                    </button>
                  </td>
                  {ctx.mostrarObra && <td className="p-3">{ctx.obras.get(d.empreendimento_id)}</td>}
                  <td className="p-3 text-obra-suave">
                    {listas.find((l) => l.id === d.lista_id)?.nome}
                  </td>
                  <td className="p-3">
                    <SeloSituacao d={d} ctx={ctx} />
                  </td>
                  <td className="p-3">{dataBr(d.data_necessaria)}</td>
                  <td className="p-3 font-bold">{dataBr(d.data_limite_pedido)}</td>
                  <td className="p-3">
                    {(d.responsavel_id && ctx.pessoas.get(d.responsavel_id)) || "—"}
                  </td>
                  <td className="p-3">{d.fornecedor || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Calendario({
  semanas,
  ctx,
  abrir,
}: {
  semanas: ReturnType<typeof calendarioSemanal<Demanda>>;
  ctx: ContextoSup;
  abrir: (d: Demanda) => void;
}) {
  const item = (d: Demanda, data: string | null, vencido: boolean) => (
    <li key={d.id}>
      <button
        type="button"
        className="block w-full rounded-lg bg-obra-card p-2 text-left text-sm hover:ring-2 hover:ring-obra-laranja"
        onClick={() => abrir(d)}
      >
        <span className={`text-[11px] font-bold ${vencido ? "text-obra-nc" : "text-obra-suave"}`}>
          {data ? dataCurta(data) : ""} · {numeroSup(d.numero)}
          {ctx.mostrarObra ? ` · ${ctx.obras.get(d.empreendimento_id) ?? ""}` : ""}
        </span>
        <span className="block font-bold text-obra-grafite">{d.titulo}</span>
      </button>
    </li>
  );
  const hoje = ctx.hoje ?? hojeLocal();
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {semanas.map((s, i) => (
        <section key={s.semana} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <h3 className="font-extrabold text-obra-grafite">
            {i === 0 ? "Esta semana" : `Semana de ${dataCurta(s.semana)}`}
          </h3>
          <p className="text-xs font-bold uppercase text-obra-suave">Pedir ({s.aPedir.length})</p>
          {s.aPedir.length ? (
            <ul className="space-y-1">
              {s.aPedir.map((d) =>
                item(
                  d,
                  d.data_limite_pedido,
                  !!d.data_limite_pedido && d.data_limite_pedido <= hoje,
                ),
              )}
            </ul>
          ) : (
            <p className="text-xs text-obra-suave">Nada a pedir.</p>
          )}
          <p className="text-xs font-bold uppercase text-obra-suave">
            Chega na obra ({s.chegam.length})
          </p>
          {s.chegam.length ? (
            <ul className="space-y-1">
              {s.chegam.map((d) =>
                item(
                  d,
                  d.data_prevista_entrega,
                  !!d.data_prevista_entrega && d.data_prevista_entrega < hoje,
                ),
              )}
            </ul>
          ) : (
            <p className="text-xs text-obra-suave">Nenhuma entrega prevista.</p>
          )}
        </section>
      ))}
    </div>
  );
}
