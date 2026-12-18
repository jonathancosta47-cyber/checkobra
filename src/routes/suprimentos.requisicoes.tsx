// Gestão de Suprimentos › Requisições: a obra (almoxarife ou engenharia) pede material e mão de
// obra; o engenheiro aprova acima do limite configurado; suprimentos recebe (ou recusa) e cota. A
// obra vê as requisições das suas obras, suprimentos vê todas. ?nova=1 (&tarefa=<id>) abre o
// formulário; ?req=<id> abre o detalhe.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Inbox, Plus, Search, Settings, X } from "lucide-react";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";
import { LinhaDoTempoReq, SeloPrazo, SeloStatusReq } from "@/components/suprimentos/fluxo";
import { NovaDemanda } from "@/components/suprimentos/NovaDemanda";
import { DetalheDemanda } from "@/components/suprimentos/DetalheDemanda";
import type { ContextoSup } from "@/components/suprimentos/comum";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, dataCurta, hojeLocal } from "@/lib/last-planner";
import { numeroSup, type CalendarioCompras, type LeadTime } from "@/lib/suprimentos";
import {
  ROTULO_STATUS_REQ,
  STATUS_REQ,
  reqEncerrada,
  type StatusReq,
} from "@/lib/suprimentos-fluxo";
import {
  carregarQuadroSup,
  feriadosSup,
  lerConfigSup,
  lerDemanda,
  listarLeadTimes,
  listarPessoasSup,
  type ConfigSup,
  type DadosQuadroSup,
  type Demanda,
  type Pessoa,
} from "@/lib/suprimentos-store";
import {
  aprovarNaObra,
  cancelarRequisicao,
  enviarRequisicao,
  ligacoesDasRequisicoes,
  quantidadesDaRequisicao,
  receberRequisicao,
  type LigacoesReq,
  type QuantidadesReq,
} from "@/lib/requisicoes-store";
import { TarefasDoItem } from "@/components/tarefas/TarefasDoItem";

// "abertas" = tudo que não terminou; "caixa" = esperando quem está vendo agir
type FiltroStatus = "abertas" | "caixa" | "todas" | StatusReq;

export const Route = createFileRoute("/suprimentos/requisicoes")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { nova?: boolean | undefined; tarefa?: string | undefined; req?: string | undefined } => ({
    ...(s["nova"] === true || s["nova"] === "1" || s["nova"] === 1 ? { nova: true } : {}),
    ...(typeof s["tarefa"] === "string" ? { tarefa: s["tarefa"] } : {}),
    ...(typeof s["req"] === "string" ? { req: s["req"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Requisições — CheckObra" },
      { name: "description", content: "Requisições de compra da obra: material e mão de obra." },
    ],
  }),
  component: TelaRequisicoes,
});

function TelaRequisicoes() {
  const { nova, tarefa, req } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const perfil = usePerfil();
  const { lista: obrasLista, atual } = useEmpreendimentos();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const aprovaObra = perfil.papel === "admin_empresa" || perfil.papel === "engenheiro";
  const [dados, setDados] = useState<DadosQuadroSup | null>(null);
  const [ligacoes, setLigacoes] = useState<Map<string, LigacoesReq>>(new Map());
  const [leadTimes, setLeadTimes] = useState<LeadTime[]>([]);
  const [config, setConfig] = useState<ConfigSup | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [feriados, setFeriados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [fStatus, setFStatus] = useState<FiltroStatus>(gestor || aprovaObra ? "caixa" : "abertas");
  const [fObra, setFObra] = useState("");
  const [fSolic, setFSolic] = useState("");
  const [fCat, setFCat] = useState("");
  const [fAte, setFAte] = useState("");
  const [busca, setBusca] = useState("");

  const recarregar = useCallback(async () => {
    try {
      const d = await carregarQuadroSup();
      setDados(d);
      ligacoesDasRequisicoes(d.demandas.filter((x) => x.status !== "rascunho").map((x) => x.id))
        .then(setLigacoes)
        .catch(() => undefined);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as requisições.");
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
  const ctx: ContextoSup = useMemo(
    () => ({
      pessoas: new Map(pessoas.map((p) => [p.id, p.nome])),
      obras: new Map(obras.map((o) => [o.id, o.nome])),
      canceladas: new Set(),
      mostrarObra: obras.length > 1,
      hoje,
    }),
    [pessoas, obras, hoje],
  );
  const cal: CalendarioCompras = useMemo(
    () => ({ diasUteis: !!config?.dias_uteis, feriados }),
    [config, feriados],
  );

  // espera de quem está vendo: suprimentos recebe as enviadas; o engenheiro aprova as da obra;
  // o solicitante termina os rascunhos
  const naCaixa = useCallback(
    (d: Demanda) =>
      (gestor && d.status === "enviada") ||
      (aprovaObra && d.status === "aguardando_obra") ||
      (d.solicitante_id === perfil.id && d.status === "rascunho"),
    [gestor, aprovaObra, perfil.id],
  );
  const todas = useMemo(
    () => [...(dados?.demandas ?? [])].sort((a, b) => b.numero - a.numero),
    [dados],
  );
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return todas.filter(
      (d) =>
        (fStatus === "todas" ||
          (fStatus === "abertas" && !reqEncerrada(d.status)) ||
          (fStatus === "caixa" && naCaixa(d)) ||
          d.status === fStatus) &&
        // rascunho é de quem escreveu
        (d.status !== "rascunho" || d.solicitante_id === perfil.id) &&
        (!fObra || d.empreendimento_id === fObra) &&
        (!fSolic || d.solicitante_id === fSolic) &&
        (!fCat || d.categoria === fCat) &&
        (!fAte || (!!d.data_necessaria && d.data_necessaria <= fAte)) &&
        (!q || `${numeroSup(d.numero)} ${d.titulo}`.toLowerCase().includes(q)),
    );
  }, [todas, fStatus, naCaixa, fObra, fSolic, fCat, fAte, busca, perfil.id]);
  const nCaixa = useMemo(() => todas.filter(naCaixa).length, [todas, naCaixa]);
  const categorias = useMemo(
    () => [...new Set(todas.map((d) => d.categoria).filter(Boolean))].sort(),
    [todas],
  );
  const solicitantes = useMemo(
    () =>
      [...new Set(todas.map((d) => d.solicitante_id).filter((x): x is string => !!x))]
        .map((id) => ({ id, nome: ctx.pessoas.get(id) ?? "—" }))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [todas, ctx],
  );

  const listaNova =
    dados?.listas.find((l) => l.etapa === "nova") ??
    [...(dados?.listas ?? [])].sort((a, b) => a.ordem - b.ordem)[0];
  const obraInicial = atual?.id ?? obras[0]?.id ?? "";
  const selecionada = req ? todas.find((d) => d.id === req) : undefined;
  const filtrando = !!(fObra || fSolic || fCat || fAte || busca);

  const atualizarUma = async (id: string) => {
    const d = await lerDemanda(id);
    if (!d) return;
    setDados((x) =>
      x ? { ...x, demandas: x.demandas.map((y) => (y.id === id ? { ...y, ...d } : y)) } : x,
    );
  };

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <AbasSuprimentos />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-lg font-extrabold text-obra-grafite">
            Requisições de compra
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
            <Plus className="h-5 w-5" aria-hidden /> Nova requisição
          </button>
        </div>
        {aviso && (
          <p role="status" className="obra-aviso flex items-start gap-2">
            <span className="min-w-0 flex-1">{aviso}</span>
            <button type="button" aria-label="Fechar aviso" onClick={() => setAviso("")}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <label className="col-span-2 sm:col-span-1">
            <span className="sr-only">Situação</span>
            <select
              className="field w-full text-sm font-semibold"
              value={fStatus}
              onChange={(e) => setFStatus(e.target.value as FiltroStatus)}
            >
              <option value="caixa">Esperando por mim ({nCaixa})</option>
              <option value="abertas">Em aberto</option>
              <option value="todas">Todas as situações</option>
              {STATUS_REQ.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS_REQ[s]}
                </option>
              ))}
            </select>
          </label>
          {obras.length > 1 && (
            <select
              aria-label="Obra"
              className="field w-full text-sm font-semibold"
              value={fObra}
              onChange={(e) => setFObra(e.target.value)}
            >
              <option value="">Todas as obras</option>
              {obras.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Solicitante"
            className="field w-full text-sm font-semibold"
            value={fSolic}
            onChange={(e) => setFSolic(e.target.value)}
          >
            <option value="">Todos os solicitantes</option>
            {solicitantes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
          <select
            aria-label="Categoria"
            className="field w-full text-sm font-semibold"
            value={fCat}
            onChange={(e) => setFCat(e.target.value)}
          >
            <option value="">Todas as categorias</option>
            {categorias.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs font-bold text-obra-suave">
            <span className="shrink-0">Na obra até</span>
            <input
              type="date"
              className="field min-w-0 flex-1 text-sm"
              value={fAte}
              onChange={(e) => setFAte(e.target.value)}
            />
          </label>
          <label className="relative block">
            <span className="sr-only">Buscar</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="field w-full pl-9 text-sm"
              placeholder="Número ou título"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        </div>
        {filtrando && (
          <button
            type="button"
            className="obra-link text-sm"
            onClick={() => {
              setFObra("");
              setFSolic("");
              setFCat("");
              setFAte("");
              setBusca("");
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      <section className="mt-3 space-y-2" aria-label="Requisições">
        {!dados ? (
          <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
        ) : visiveis.length === 0 ? (
          <div className="obra-card flex items-center gap-3 p-4 text-sm text-obra-suave">
            <Inbox className="h-6 w-6 shrink-0" aria-hidden />
            {fStatus === "caixa"
              ? "Nada esperando por você. Veja as outras em “Em aberto”."
              : "Nenhuma requisição com estes filtros."}
          </div>
        ) : (
          <ul className="space-y-2">
            {visiveis.map((d) => {
              const l = ligacoes.get(d.id);
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    className="obra-card block w-full space-y-2 p-3 text-left hover:border-obra-laranja"
                    onClick={() => void navigate({ search: (s) => ({ ...s, req: d.id }) })}
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-obra-suave">
                      <span>{numeroSup(d.numero)}</span>
                      {ctx.mostrarObra && (
                        <span className="min-w-0 truncate">
                          · {ctx.obras.get(d.empreendimento_id) ?? ""}
                        </span>
                      )}
                      {d.solicitante_id && <span>· {ctx.pessoas.get(d.solicitante_id) ?? ""}</span>}
                      <span className="ml-auto flex flex-wrap gap-1">
                        <SeloPrazo r={d} hoje={hoje} />
                        <SeloStatusReq status={d.status} />
                      </span>
                    </span>
                    <span className="block text-sm font-bold leading-snug text-obra-grafite">
                      {d.titulo}
                    </span>
                    <span className="flex flex-wrap gap-x-3 text-[11px] font-semibold text-obra-suave">
                      <span>
                        {d.itens} {d.itens === 1 ? "item" : "itens"}
                      </span>
                      {d.categoria && <span>{d.categoria}</span>}
                      {d.data_necessaria && <span>Na obra: {dataCurta(d.data_necessaria)}</span>}
                      {d.data_limite_pedido && !reqEncerrada(d.status) && (
                        <span>Pedir até: {dataCurta(d.data_limite_pedido)}</span>
                      )}
                    </span>
                    {d.status !== "rascunho" && (
                      <LinhaDoTempoReq
                        status={d.status}
                        cotacoes={l?.cotacoes ?? []}
                        pedidos={l?.pedidos ?? []}
                        compacta
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selecionada && dados && (
        <DetalheRequisicao
          key={selecionada.id}
          d={selecionada}
          dados={dados}
          pessoas={pessoas}
          ctx={ctx}
          gestor={gestor}
          aprovaObra={aprovaObra}
          cal={cal}
          ligacoes={ligacoes.get(selecionada.id)}
          onFechar={() => void navigate({ search: (s) => ({ ...s, req: undefined }) })}
          onMudou={(c) =>
            setDados((x) =>
              x
                ? {
                    ...x,
                    demandas: x.demandas.map((y) => (y.id === c.id ? { ...y, ...c } : y)),
                  }
                : x,
            )
          }
          onAcao={async (msg) => {
            setAviso(msg);
            await atualizarUma(selecionada.id);
          }}
          onApagada={(id) => {
            setDados((x) => (x ? { ...x, demandas: x.demandas.filter((y) => y.id !== id) } : x));
            void navigate({ search: (s) => ({ ...s, req: undefined }) });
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
          onCriada={(d, msg) => {
            setDados((x) => (x ? { ...x, demandas: [...x.demandas, d] } : x));
            setAviso(msg);
            setFStatus("abertas");
            void navigate({
              search: (s) => ({ ...s, nova: undefined, tarefa: undefined, req: d.id }),
            });
          }}
        />
      )}
    </main>
  );
}

function DetalheRequisicao({
  d,
  dados,
  pessoas,
  ctx,
  gestor,
  aprovaObra,
  cal,
  ligacoes,
  onFechar,
  onMudou,
  onAcao,
  onApagada,
}: {
  d: Demanda;
  dados: DadosQuadroSup;
  pessoas: Pessoa[];
  ctx: ContextoSup;
  gestor: boolean;
  aprovaObra: boolean;
  cal: CalendarioCompras;
  ligacoes: LigacoesReq | undefined;
  onFechar: () => void;
  onMudou: (c: Partial<Demanda> & { id: string }) => void;
  onAcao: (msg: string) => Promise<void>;
  onApagada: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [qtds, setQtds] = useState<Map<string, QuantidadesReq> | null>(null);
  const [recusa, setRecusa] = useState<null | "obra" | "suprimentos">(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    quantidadesDaRequisicao(d.id)
      .then(setQtds)
      .catch(() => setQtds(new Map()));
  }, [d.id, d.status, d.itens]);

  const meu = d.solicitante_id === perfil.id;
  const fazer = async (acao: () => Promise<unknown>, msg: string) => {
    setOcupado(true);
    setErro("");
    try {
      await acao();
      setRecusa(null);
      setMotivo("");
      await onAcao(msg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };
  const podeCancelar =
    (meu || aprovaObra || gestor) &&
    (d.status === "rascunho" || d.status === "aguardando_obra" || d.status === "enviada");
  const s = d.status;
  const botoes: { l: string; principal?: boolean; perigo?: boolean; f: () => void }[] = [];
  if (s === "rascunho" && (meu || gestor))
    botoes.push({
      l: "Enviar requisição",
      principal: true,
      f: () =>
        void fazer(() => enviarRequisicao(d.id), `Requisição ${numeroSup(d.numero)} enviada.`),
    });
  if (s === "aguardando_obra" && aprovaObra) {
    botoes.push({
      l: "Aprovar e enviar a suprimentos",
      principal: true,
      f: () =>
        void fazer(
          () => aprovarNaObra(d.id, true),
          `Requisição ${numeroSup(d.numero)} aprovada e enviada a suprimentos.`,
        ),
    });
    botoes.push({ l: "Recusar", perigo: true, f: () => setRecusa("obra") });
  }
  if (s === "enviada" && gestor) {
    botoes.push({
      l: "Receber para cotar",
      principal: true,
      f: () =>
        void fazer(
          () => receberRequisicao(d.id, true),
          `Requisição ${numeroSup(d.numero)} recebida por suprimentos.`,
        ),
    });
    botoes.push({ l: "Recusar", perigo: true, f: () => setRecusa("suprimentos") });
  }
  if (podeCancelar)
    botoes.push({
      l: "Cancelar requisição",
      perigo: true,
      f: () =>
        void fazer(() => cancelarRequisicao(d.id), `Requisição ${numeroSup(d.numero)} cancelada.`),
    });

  const topo = (
    <div className="space-y-3">
      {s !== "rascunho" && (
        <LinhaDoTempoReq
          status={s}
          cotacoes={ligacoes?.cotacoes ?? []}
          pedidos={ligacoes?.pedidos ?? []}
        />
      )}
      {s === "aguardando_obra" && (
        <p className="rounded-xl bg-obra-bege p-3 text-sm text-obra-grafite">
          O valor estimado passa do limite da obra: o engenheiro aprova antes de ir para
          suprimentos.
        </p>
      )}
      {s === "recusada" && d.motivo_recusa && (
        <p className="rounded-xl bg-obra-nc-fundo p-3 text-sm text-obra-nc">
          <b>Recusada:</b> {d.motivo_recusa}
        </p>
      )}
      {(s === "recebida" || s === "em_cotacao") && gestor && (
        <Link
          to="/suprimentos/cotacoes"
          search={{ cot: "requisicoes" }}
          className="obra-btn-claro flex min-h-12 w-full items-center justify-center"
        >
          Cotar na aba Cotações
        </Link>
      )}
      {d.aprovado_obra_em && (
        <p className="text-xs text-obra-suave">
          Aprovada na obra por{" "}
          {(d.aprovado_obra_por && ctx.pessoas.get(d.aprovado_obra_por)) || "—"} em{" "}
          {dataBr(d.aprovado_obra_em.slice(0, 10))}
        </p>
      )}
      {recusa ? (
        <div className="space-y-2 rounded-xl border border-obra-borda p-3">
          <label className="obra-label">
            Motivo da recusa
            <textarea
              className="obra-input mt-1 min-h-16"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1 bg-obra-nc text-white"
              disabled={ocupado || !motivo.trim()}
              onClick={() =>
                void fazer(
                  () =>
                    recusa === "obra"
                      ? aprovarNaObra(d.id, false, motivo)
                      : receberRequisicao(d.id, false, motivo),
                  `Requisição ${numeroSup(d.numero)} recusada.`,
                )
              }
            >
              Confirmar recusa
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setRecusa(null)}
            >
              Voltar
            </button>
          </div>
        </div>
      ) : (
        botoes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {botoes.map((b) => (
              <button
                key={b.l}
                type="button"
                disabled={ocupado}
                onClick={b.f}
                className={`min-h-12 ${
                  b.principal
                    ? "obra-btn flex-1"
                    : b.perigo
                      ? "obra-btn-claro px-3 text-obra-nc"
                      : "obra-btn-claro px-3"
                }`}
              >
                {b.l}
              </button>
            ))}
          </div>
        )
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {s !== "rascunho" && (
        <TarefasDoItem
          tipo="requisicao"
          id={d.id}
          rotulo={`Requisição ${numeroSup(d.numero)} · ${d.titulo}`}
          titulo={`${numeroSup(d.numero)}: ${d.titulo}`.slice(0, 200)}
          empreendimentoId={d.empreendimento_id}
        />
      )}
    </div>
  );

  return (
    <DetalheDemanda
      demanda={d}
      listas={dados.listas}
      pessoas={pessoas}
      ctx={ctx}
      gestor={gestor}
      cal={cal}
      onFechar={onFechar}
      onMudou={onMudou}
      onMover={() => undefined}
      onApagada={onApagada}
      requisicao={{ topo, quantidades: qtds }}
    />
  );
}
