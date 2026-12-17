// Gestão de Suprimentos › Demandas: painel de acompanhamento de todas as requisições no fluxo
// Requisição → Cotação (x de 3) → Aprovação → Pedido → Entrega. Indicadores do que está parado em
// cada etapa; cada cartão é uma requisição com a linha do tempo, cor pela situação do prazo e links.
// Só acompanha: a situação muda pelas ações nas outras abas. Visualizações Kanban (por etapa),
// Lista (exporta para Excel) e Calendário. ?demanda=<id> e ?nova=1 vão para a aba Requisições.
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Boxes, Download, Plus, Search, Settings, X } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import type { SecaoEstoque } from "@/components/estoque/AbaEstoque";
import type { SecaoCotacoes } from "@/components/cotacoes/AbaCotacoes";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";
import {
  LinhaDoTempoReq,
  SeloPrazo,
  SeloStatusReq,
  statusReq,
} from "@/components/suprimentos/fluxo";
import { alertasEstoque } from "@/lib/estoque-store";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, dataCurta, fimDaSemana, hojeLocal } from "@/lib/last-planner";
import { baixarArquivo as baixarBlob } from "@/lib/pdf";
import { numeroSup } from "@/lib/suprimentos";
import {
  calendarioRequisicoes,
  COLUNAS_DEMANDAS,
  entregaPrevista,
  etapaDaRequisicao,
  indicadores,
  ROTULO_PRAZO,
  ROTULO_STATUS_REQ,
  situacaoDoPrazo,
  TOM_PRAZO,
  type SituacaoPrazo,
} from "@/lib/suprimentos-fluxo";
import {
  carregarQuadroSup,
  listarPessoasSup,
  type Demanda,
  type Pessoa,
} from "@/lib/suprimentos-store";
import {
  ligacoesDasRequisicoes,
  tiposDasRequisicoes,
  type LigacoesReq,
} from "@/lib/requisicoes-store";
import { listarPedidos, type ResumoPedido } from "@/lib/cotacoes-store";
import { listarPedidosCompra, type PedidoCompra } from "@/lib/pedidos-store";

type Visao = "kanban" | "lista" | "calendario";

export const Route = createFileRoute("/suprimentos/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    demanda?: string | undefined;
    nova?: boolean | undefined;
    tarefa?: string | undefined;
    visao?: Visao | undefined;
  } => ({
    ...(typeof s["demanda"] === "string" ? { demanda: s["demanda"] } : {}),
    ...(s["nova"] === true || s["nova"] === "1" || s["nova"] === 1 ? { nova: true } : {}),
    ...(typeof s["tarefa"] === "string" ? { tarefa: s["tarefa"] } : {}),
    ...(s["visao"] === "lista" || s["visao"] === "calendario" ? { visao: s["visao"] } : {}),
  }),
  // endereços antigos (?aba=estoque, ?aba=cotacoes, ?nova=1, ?demanda=) vão para a aba certa
  beforeLoad: ({ location }) => {
    const q = location.search as Record<string, unknown>;
    const texto = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
    if (q["nova"] === true || q["nova"] === "1" || q["nova"] === 1)
      throw redirect({
        to: "/suprimentos/requisicoes",
        search: { nova: true, ...(texto("tarefa") ? { tarefa: texto("tarefa") } : {}) },
        replace: true,
      });
    if (texto("demanda"))
      throw redirect({
        to: "/suprimentos/requisicoes",
        search: { req: texto("demanda") },
        replace: true,
      });
    if (q["aba"] === "estoque")
      throw redirect({
        to: "/suprimentos/estoque",
        search: {
          ...(texto("secao") ? { secao: texto("secao") as SecaoEstoque } : {}),
          ...(texto("item") ? { item: texto("item") } : {}),
        },
        replace: true,
      });
    if (q["aba"] === "cotacoes")
      throw redirect({
        to: "/suprimentos/cotacoes",
        search: {
          ...(texto("cot") === "requisicoes" || texto("cot") === "fornecedores"
            ? { cot: texto("cot") as SecaoCotacoes }
            : {}),
          ...(texto("pedido") ? { pedido: texto("pedido") } : {}),
        },
        replace: true,
      });
  },
  head: () => ({
    meta: [
      { title: "Gestão de Suprimentos — CheckObra" },
      {
        name: "description",
        content: "Requisições, cotações, pedidos de compra e estoque da obra.",
      },
    ],
  }),
  component: TelaDemandas,
});

// Requisição com o que o painel precisa: cotações e pedidos ligados, entrega prevista e prazo.
interface Linha extends Demanda {
  lig: LigacoesReq;
  entrega: string | null;
  prazo: SituacaoPrazo;
  coluna: (typeof COLUNAS_DEMANDAS)[number]["v"] | "encerrada";
  tipos: Set<string>;
}

interface Filtro {
  obra?: string | undefined;
  comprador?: string | undefined;
  solicitante?: string | undefined;
  tipo?: string | undefined;
  categoria?: string | undefined;
  prazo?: SituacaoPrazo | "atrasadas" | undefined;
  encerradas?: boolean | undefined;
  q?: string | undefined;
}

const BORDA_PRAZO: Record<"ok" | "nc" | "andamento" | "aberta", string> = {
  ok: "border-l-obra-ok",
  nc: "border-l-obra-nc",
  andamento: "border-l-obra-laranja",
  aberta: "border-l-obra-borda",
};

function TelaDemandas() {
  const { visao = "kanban" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const { lista: obrasLista } = useEmpreendimentos();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [demandas, setDemandas] = useState<Demanda[] | null>(null);
  const [lig, setLig] = useState<Map<string, LigacoesReq>>(new Map());
  const [tipos, setTipos] = useState<Map<string, Set<string>>>(new Map());
  const [cotacoes, setCotacoes] = useState<ResumoPedido[]>([]);
  const [pedidos, setPedidos] = useState<PedidoCompra[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [filtro, setFiltro] = useState<Filtro>({});
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();

  const carregar = useCallback(async () => {
    try {
      const d = await carregarQuadroSup();
      const vivas = d.demandas.filter((x) => x.status !== "rascunho");
      setDemandas(vivas);
      const ids = vivas.map((x) => x.id);
      const [l, t] = await Promise.all([ligacoesDasRequisicoes(ids), tiposDasRequisicoes(ids)]);
      setLig(l);
      setTipos(t);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as requisições.");
    }
  }, []);
  useEffect(() => {
    void carregar();
    listarPessoasSup()
      .then(setPessoas)
      .catch(() => undefined);
    if (liberado("suprimentos_cotacoes"))
      listarPedidos()
        .then(setCotacoes)
        .catch(() => undefined);
    if (liberado("suprimentos_pedidos"))
      listarPedidosCompra()
        .then(setPedidos)
        .catch(() => undefined);
  }, [carregar, liberado]);

  const obras = useMemo(
    () => (obrasLista ?? []).map((e) => ({ id: e.id, nome: e.nome })),
    [obrasLista],
  );
  const nomeObra = useMemo(() => new Map(obras.map((o) => [o.id, o.nome])), [obras]);
  const nomePessoa = useMemo(() => new Map(pessoas.map((p) => [p.id, p.nome])), [pessoas]);

  const linhas: Linha[] = useMemo(
    () =>
      (demandas ?? []).map((d) => {
        const l = lig.get(d.id) ?? { cotacoes: [], pedidos: [] };
        const entrega = entregaPrevista(l.pedidos) ?? d.data_prevista_entrega;
        const s = statusReq(d.status);
        const e = etapaDaRequisicao(s, l.cotacoes, l.pedidos);
        return {
          ...d,
          lig: l,
          entrega,
          prazo: situacaoDoPrazo({ ...d, status: s, data_prevista_entrega: entrega }, hoje),
          coluna: e,
          tipos: tipos.get(d.id) ?? new Set(),
        };
      }),
    [demandas, lig, tipos, hoje],
  );
  const visiveis = useMemo(() => {
    const q = filtro.q?.trim().toLowerCase();
    return linhas.filter(
      (r) =>
        (filtro.encerradas || r.coluna !== "encerrada") &&
        (!filtro.obra || r.empreendimento_id === filtro.obra) &&
        (!filtro.comprador ||
          (filtro.comprador === "sem"
            ? !r.responsavel_id
            : r.responsavel_id === filtro.comprador)) &&
        (!filtro.solicitante || r.solicitante_id === filtro.solicitante) &&
        (!filtro.tipo || r.tipos.has(filtro.tipo)) &&
        (!filtro.categoria || r.categoria === filtro.categoria) &&
        (!filtro.prazo ||
          (filtro.prazo === "atrasadas"
            ? r.prazo === "pedido_atrasado" || r.prazo === "entrega_atrasada"
            : r.prazo === filtro.prazo)) &&
        (!q || `${numeroSup(r.numero)} ${r.titulo} ${r.categoria}`.toLowerCase().includes(q)),
    );
  }, [linhas, filtro]);

  const ind = useMemo(
    () =>
      indicadores({
        requisicoes: linhas.map((r) => ({
          status: statusReq(r.status),
          data_limite_pedido: r.data_limite_pedido,
        })),
        cotacoes: cotacoes.map((c) => ({
          id: c.id,
          numero: c.numero,
          status: c.status,
          recebidas: c.recebidas,
          convidados: c.propostas,
          prazo_propostas: c.prazo_propostas,
        })),
        pedidos: pedidos.map((p) => ({
          id: p.id,
          numero: p.numero,
          status: p.status,
          data_entrega_prevista: p.data_entrega_prevista,
        })),
        divergenciasAbertas: pedidos.filter((p) => p.divergencias_abertas > 0).length,
        hoje,
        fimDaSemana: fimDaSemana(hoje),
      }),
    [linhas, cotacoes, pedidos, hoje],
  );

  const abrir = (id: string) =>
    void navigate({ to: "/suprimentos/requisicoes", search: { req: id } });

  const exportar = async () => {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const cab = [
      "Requisição",
      "Título",
      "Obra",
      "Solicitante",
      "Comprador",
      "Categoria",
      "Situação",
      "Prazo",
      "Necessário na obra",
      "Pedir até",
      "Entrega prevista",
      "Cotações",
      "Pedidos",
    ];
    const corpo = [...visiveis]
      .sort((a, b) => b.numero - a.numero)
      .map((r) => [
        numeroSup(r.numero),
        r.titulo,
        nomeObra.get(r.empreendimento_id) ?? "",
        (r.solicitante_id && nomePessoa.get(r.solicitante_id)) || "",
        (r.responsavel_id && nomePessoa.get(r.responsavel_id)) || "",
        r.categoria,
        ROTULO_STATUS_REQ[statusReq(r.status)],
        ROTULO_PRAZO[r.prazo],
        r.data_necessaria ? dataBr(r.data_necessaria) : "",
        r.data_limite_pedido ? dataBr(r.data_limite_pedido) : "",
        r.entrega ? dataBr(r.entrega) : "",
        r.lig.cotacoes.filter((c) => c.status !== "cancelado").length,
        r.lig.pedidos.filter((p) => p.status !== "cancelado").length,
      ]);
    const blob = await writeXlsxFile(
      [cab, ...corpo].map((l, i) =>
        l.map((v) =>
          v === "" ? null : { value: v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) },
        ),
      ),
      {
        sheet: "Requisições",
        stickyRowsCount: 1,
        columns: cab.map((_, k) => ({ width: k === 1 ? 40 : 16 })),
      },
    ).toBlob();
    baixarBlob(blob, `suprimentos-${hoje}.xlsx`);
  };

  const categorias = useMemo(
    () => [...new Set(linhas.map((r) => r.categoria).filter(Boolean))].sort(),
    [linhas],
  );
  const solicitantes = useMemo(
    () =>
      [...new Set(linhas.map((r) => r.solicitante_id).filter((x): x is string => !!x))].map(
        (id) => ({ v: id, l: nomePessoa.get(id) ?? "—" }),
      ),
    [linhas, nomePessoa],
  );
  const compradores = useMemo(
    () => [
      ...pessoas
        .filter((p) => p.papel === "suprimentos" || p.papel === "admin_empresa")
        .map((p) => ({ v: p.id, l: p.nome })),
      { v: "sem", l: "Sem comprador" },
    ],
    [pessoas],
  );
  const ativo = Object.values(filtro).some(Boolean);

  return (
    <main className="mx-auto w-full max-w-[100rem] px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <AbasSuprimentos />
        <AlertasEstoque onVer={() => void navigate({ to: "/suprimentos/estoque" })} />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-lg font-extrabold text-obra-grafite">
            Acompanhamento das requisições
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
            disabled={!obras.length}
            onClick={() =>
              void navigate({ to: "/suprimentos/requisicoes", search: { nova: true } })
            }
          >
            <Plus className="h-5 w-5" aria-hidden /> Nova requisição
          </button>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          <Numero
            rotulo="Requisições aguardando suprimentos"
            valor={ind.aguardandoSuprimentos}
            to="/suprimentos/requisicoes"
          />
          <Numero
            rotulo="Cotações abertas"
            valor={ind.cotacoesAbertas}
            to="/suprimentos/cotacoes"
          />
          <Numero
            rotulo="Convites sem resposta"
            valor={ind.convitesSemResposta}
            to="/suprimentos/cotacoes"
          />
          <Numero
            rotulo="Prazo de propostas vencendo"
            valor={ind.prazoPropostasVencendo}
            alerta
            to="/suprimentos/cotacoes"
          />
          <Numero
            rotulo="Cotações com menos de 3 propostas"
            valor={ind.cotacoesMenosDe3}
            alerta
            to="/suprimentos/cotacoes"
          />
          <Numero
            rotulo="Aguardando aprovação"
            valor={ind.aguardandoAprovacao}
            to="/suprimentos/cotacoes"
          />
          <Numero
            rotulo="Pedidos com entrega atrasada"
            valor={ind.pedidosAtrasados}
            alerta
            to="/suprimentos/pedidos"
          />
          <Numero
            rotulo="Recebimentos com divergência"
            valor={ind.divergencias}
            alerta
            to="/suprimentos/pedidos"
          />
          <Numero
            rotulo="Itens a pedir esta semana"
            valor={ind.aPedirSemana}
            alerta
            onClick={() =>
              void navigate({ search: (x) => ({ ...x, visao: "calendario" as const }) })
            }
          />
        </dl>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          <label className="relative col-span-2 block">
            <span className="sr-only">Buscar</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="field w-full pl-9 text-sm"
              placeholder="Número, título ou categoria"
              value={filtro.q ?? ""}
              onChange={(e) => setFiltro({ ...filtro, q: e.target.value || undefined })}
            />
          </label>
          {obras.length > 1 && (
            <Seletor
              rotulo="Obra"
              todos="Todas as obras"
              valor={filtro.obra}
              opcoes={obras.map((o) => ({ v: o.id, l: o.nome }))}
              onChange={(v) => setFiltro({ ...filtro, obra: v })}
            />
          )}
          <Seletor
            rotulo="Comprador"
            todos="Todos os compradores"
            valor={filtro.comprador}
            opcoes={compradores}
            onChange={(v) => setFiltro({ ...filtro, comprador: v })}
          />
          <Seletor
            rotulo="Solicitante"
            todos="Todos os solicitantes"
            valor={filtro.solicitante}
            opcoes={solicitantes}
            onChange={(v) => setFiltro({ ...filtro, solicitante: v })}
          />
          <Seletor
            rotulo="Tipo"
            todos="Material e mão de obra"
            valor={filtro.tipo}
            opcoes={[
              { v: "material", l: "Material" },
              { v: "mao_de_obra", l: "Mão de obra" },
            ]}
            onChange={(v) => setFiltro({ ...filtro, tipo: v })}
          />
          <Seletor
            rotulo="Categoria"
            todos="Todas as categorias"
            valor={filtro.categoria}
            opcoes={categorias.map((c) => ({ v: c, l: c }))}
            onChange={(v) => setFiltro({ ...filtro, categoria: v })}
          />
          <Seletor
            rotulo="Situação do prazo"
            todos="Todas as situações"
            valor={filtro.prazo}
            opcoes={[
              { v: "atrasadas", l: "Atrasadas (pedido ou entrega)" },
              ...(
                [
                  "pedir_hoje",
                  "pedido_atrasado",
                  "entrega_atrasada",
                  "no_prazo",
                  "sem_data",
                ] as const
              ).map((p) => ({ v: p, l: ROTULO_PRAZO[p] })),
            ]}
            onChange={(v) => setFiltro({ ...filtro, prazo: v as Filtro["prazo"] })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={!!filtro.encerradas}
              onChange={(e) => setFiltro({ ...filtro, encerradas: e.target.checked || undefined })}
            />
            Mostrar recusadas e canceladas
          </label>
          {ativo && (
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 text-sm font-bold text-obra-suave"
              onClick={() => setFiltro({})}
            >
              <X className="h-4 w-4" aria-hidden /> Limpar filtros
            </button>
          )}
          <span className="ml-auto text-sm text-obra-suave">
            {visiveis.length} {visiveis.length === 1 ? "requisição" : "requisições"}
          </span>
        </div>
        <p className="text-xs text-obra-suave">
          O quadro só acompanha: a situação muda pelas ações em Requisições, Cotações, Pedidos e
          Estoque.
        </p>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro mt-3">
          {erro}
        </p>
      )}
      {!demandas && !erro && (
        <p role="status" className="mt-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {demandas && (
        <div className="mt-4">
          {visao === "kanban" && (
            <Kanban
              linhas={visiveis}
              encerradas={!!filtro.encerradas}
              render={(r) => (
                <Cartao
                  r={r}
                  obra={obras.length > 1 ? nomeObra.get(r.empreendimento_id) : undefined}
                  hoje={hoje}
                  onAbrir={abrir}
                />
              )}
            />
          )}
          {visao === "lista" && (
            <Tabela
              linhas={visiveis}
              nomeObra={obras.length > 1 ? nomeObra : null}
              nomePessoa={nomePessoa}
              hoje={hoje}
              abrir={abrir}
              exportar={() => void exportar()}
            />
          )}
          {visao === "calendario" && (
            <Calendario
              semanas={calendarioRequisicoes(
                visiveis.map((r) => ({ ...r, entrega_prevista: r.entrega })),
                hoje,
                8,
              )}
              nomeObra={obras.length > 1 ? nomeObra : null}
              hoje={hoje}
              abrir={abrir}
            />
          )}
        </div>
      )}
    </main>
  );
}

// Card no início de Suprimentos: itens abaixo do mínimo, vencidos e vencendo (todas as obras que a
// pessoa vê).
function AlertasEstoque({ onVer }: { onVer: () => void }) {
  const { liberado } = useAssinatura();
  const [a, setA] = useState<Awaited<ReturnType<typeof alertasEstoque>>>(null);
  const com = liberado("estoque");
  useEffect(() => {
    if (!com) return;
    alertasEstoque(null, hojeLocal())
      .then(setA)
      .catch(() => setA(null));
  }, [com]);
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
      className="flex min-h-11 w-full items-center gap-2 rounded-2xl border border-obra-alerta/30 bg-obra-alerta-fundo px-3 py-2 text-left text-sm font-bold text-obra-alerta"
    >
      <Boxes className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">Estoque: {partes.join(" · ")}</span>
      <span className="obra-link shrink-0">Ver</span>
    </button>
  );
}

function Numero({
  rotulo,
  valor,
  alerta = false,
  to,
  onClick,
}: {
  rotulo: string;
  valor: number;
  alerta?: boolean;
  to?: "/suprimentos/requisicoes" | "/suprimentos/cotacoes" | "/suprimentos/pedidos";
  onClick?: () => void;
}) {
  const corpo = (
    <>
      <dt className="text-[11px] font-bold leading-tight text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-lg font-extrabold tabular-nums ${alerta && valor > 0 ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </>
  );
  const cls =
    "block h-full rounded-xl bg-obra-fundo p-2 text-left hover:ring-2 hover:ring-obra-laranja";
  return (
    <div>
      {to ? (
        <Link to={to} className={cls}>
          {corpo}
        </Link>
      ) : onClick ? (
        <button type="button" className={`${cls} w-full`} onClick={onClick}>
          {corpo}
        </button>
      ) : (
        <div className={cls}>{corpo}</div>
      )}
    </div>
  );
}

function Seletor({
  rotulo,
  todos,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  todos: string;
  valor: string | undefined;
  opcoes: { v: string; l: string }[];
  onChange: (v: string | undefined) => void;
}) {
  if (!opcoes.length) return null;
  return (
    <select
      aria-label={rotulo}
      className="field w-full min-w-0 text-sm font-semibold"
      value={valor ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
    >
      <option value="">{todos}</option>
      {opcoes.map((o) => (
        <option key={o.v} value={o.v}>
          {o.l}
        </option>
      ))}
    </select>
  );
}

function Cartao({
  r,
  obra,
  hoje,
  onAbrir,
}: {
  r: Linha;
  obra: string | undefined;
  hoje: string;
  onAbrir: (id: string) => void;
}) {
  return (
    <div
      className={`space-y-2 rounded-xl border border-l-4 border-obra-borda bg-obra-card p-2.5 ${BORDA_PRAZO[TOM_PRAZO[r.prazo]]}`}
    >
      <button
        type="button"
        className="block w-full space-y-1 text-left"
        onClick={() => onAbrir(r.id)}
      >
        <span className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-obra-suave">
          <span>{numeroSup(r.numero)}</span>
          {obra && <span className="min-w-0 truncate">· {obra}</span>}
          <span className="ml-auto">
            <SeloPrazo r={{ ...r, data_prevista_entrega: r.entrega }} hoje={hoje} />
          </span>
        </span>
        <span className="block text-sm font-bold leading-snug text-obra-grafite">{r.titulo}</span>
        <span className="flex flex-wrap gap-x-2 text-[11px] font-semibold text-obra-suave">
          {r.data_necessaria && <span>Obra: {dataCurta(r.data_necessaria)}</span>}
          {r.entrega && <span>Entrega: {dataCurta(r.entrega)}</span>}
          {r.tipos.has("mao_de_obra") && <span>Mão de obra</span>}
        </span>
      </button>
      <LinhaDoTempoReq status={r.status} cotacoes={r.lig.cotacoes} pedidos={r.lig.pedidos} />
    </div>
  );
}

function Kanban({
  linhas,
  encerradas,
  render,
}: {
  linhas: Linha[];
  encerradas: boolean;
  render: (r: Linha) => ReactNode;
}) {
  const colunas = [
    ...COLUNAS_DEMANDAS,
    ...(encerradas ? [{ v: "encerrada" as const, l: "Recusadas e canceladas" }] : []),
  ];
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3">
      {colunas.map((c) => {
        const cs = linhas
          .filter((r) => r.coluna === c.v)
          .sort((a, b) =>
            (a.data_limite_pedido ?? a.data_necessaria ?? "9").localeCompare(
              b.data_limite_pedido ?? b.data_necessaria ?? "9",
            ),
          );
        return (
          <section
            key={c.v}
            aria-label={c.l}
            className="w-[82vw] max-w-[20rem] shrink-0 snap-start space-y-2 rounded-2xl bg-obra-fundo p-2 sm:w-72"
          >
            <h3 className="flex items-center justify-between px-1 text-sm font-extrabold text-obra-grafite">
              {c.l}
              <span className="rounded-full bg-obra-card px-2 text-xs text-obra-suave">
                {cs.length}
              </span>
            </h3>
            {cs.length ? (
              <ul className="space-y-2">
                {cs.map((r) => (
                  <li key={r.id}>{render(r)}</li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-xs text-obra-suave">Nenhuma.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Tabela({
  linhas,
  nomeObra,
  nomePessoa,
  hoje,
  abrir,
  exportar,
}: {
  linhas: Linha[];
  nomeObra: Map<string, string> | null;
  nomePessoa: Map<string, string>;
  hoje: string;
  abrir: (id: string) => void;
  exportar: () => void;
}) {
  const ord = [...linhas].sort((a, b) =>
    (a.data_limite_pedido ?? "9").localeCompare(b.data_limite_pedido ?? "9"),
  );
  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!ord.length}
          onClick={exportar}
        >
          <Download className="h-4 w-4" aria-hidden /> Exportar para Excel
        </button>
      </div>
      {!ord.length ? (
        <p className="obra-card p-5 text-center text-obra-suave">Nenhuma requisição.</p>
      ) : (
        <div className="obra-card overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead className="border-b border-obra-borda text-xs uppercase text-obra-suave">
              <tr>
                <th className="p-3">Requisição</th>
                {nomeObra && <th className="p-3">Obra</th>}
                <th className="p-3">Situação</th>
                <th className="p-3">Prazo</th>
                <th className="p-3">Necessário</th>
                <th className="p-3">Pedir até</th>
                <th className="p-3">Entrega</th>
                <th className="p-3">Solicitante</th>
                <th className="p-3">Comprador</th>
              </tr>
            </thead>
            <tbody>
              {ord.map((r) => (
                <tr key={r.id} className="border-b border-obra-borda last:border-0">
                  <td className="p-0">
                    <button
                      type="button"
                      className="block min-h-11 w-full p-3 text-left font-bold text-obra-grafite hover:text-obra-laranja-texto"
                      onClick={() => abrir(r.id)}
                    >
                      <span className="block text-[11px] text-obra-suave">
                        {numeroSup(r.numero)}
                      </span>
                      {r.titulo}
                    </button>
                  </td>
                  {nomeObra && <td className="p-3">{nomeObra.get(r.empreendimento_id)}</td>}
                  <td className="p-3">
                    <SeloStatusReq status={r.status} />
                  </td>
                  <td className="p-3">
                    <SeloPrazo r={{ ...r, data_prevista_entrega: r.entrega }} hoje={hoje} />
                  </td>
                  <td className="p-3">{dataBr(r.data_necessaria)}</td>
                  <td className="p-3 font-bold">{dataBr(r.data_limite_pedido)}</td>
                  <td className="p-3">{dataBr(r.entrega)}</td>
                  <td className="p-3">
                    {(r.solicitante_id && nomePessoa.get(r.solicitante_id)) || "—"}
                  </td>
                  <td className="p-3">
                    {(r.responsavel_id && nomePessoa.get(r.responsavel_id)) || "—"}
                  </td>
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
  nomeObra,
  hoje,
  abrir,
}: {
  semanas: ReturnType<typeof calendarioRequisicoes<Linha & { entrega_prevista: string | null }>>;
  nomeObra: Map<string, string> | null;
  hoje: string;
  abrir: (id: string) => void;
}) {
  const item = (r: Linha, data: string | null, vencido: boolean) => (
    <li key={r.id}>
      <button
        type="button"
        className="block w-full rounded-lg bg-obra-card p-2 text-left text-sm hover:ring-2 hover:ring-obra-laranja"
        onClick={() => abrir(r.id)}
      >
        <span className={`text-[11px] font-bold ${vencido ? "text-obra-nc" : "text-obra-suave"}`}>
          {data ? dataCurta(data) : ""} · {numeroSup(r.numero)}
          {nomeObra ? ` · ${nomeObra.get(r.empreendimento_id) ?? ""}` : ""}
        </span>
        <span className="block font-bold text-obra-grafite">{r.titulo}</span>
      </button>
    </li>
  );
  const bloco = (
    titulo: string,
    lista: Linha[],
    data: (r: Linha) => string | null,
    vazio: string,
  ) => (
    <>
      <p className="text-xs font-bold uppercase text-obra-suave">
        {titulo} ({lista.length})
      </p>
      {lista.length ? (
        <ul className="space-y-1">
          {lista.map((r) => item(r, data(r), !!data(r) && data(r)! < hoje))}
        </ul>
      ) : (
        <p className="text-xs text-obra-suave">{vazio}</p>
      )}
    </>
  );
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {semanas.map((s, i) => (
        <section key={s.semana} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <h3 className="font-extrabold text-obra-grafite">
            {i === 0 ? "Esta semana" : `Semana de ${dataCurta(s.semana)}`}
          </h3>
          {bloco("Pedir até", s.pedir, (r) => r.data_limite_pedido, "Nada a pedir.")}
          {bloco("Entrega prevista", s.chegam, (r) => r.entrega, "Nenhuma entrega prevista.")}
          {bloco(
            "Necessário na obra",
            s.necessarias,
            (r) => r.data_necessaria,
            "Nada para esta semana.",
          )}
        </section>
      ))}
    </div>
  );
}
