// Saldo do almoxarifado: busca (ou câmera), filtros por categoria e situação, lista com saldo,
// custo médio, valor, situação (cor + ícone + texto) e local. Tocar no item abre o extrato
// (kardex), os lotes, os parâmetros (mínimo, ponto de pedido, local) e o cadastro do item.
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  PackageX,
  QrCode,
  Search,
  TrendingDown,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  consumoMedioDiario,
  fmtQtd,
  GRAVIDADE,
  itemDoCodigo,
  kardex,
  lerEtiqueta,
  pontoDePedidoSugerido,
  ROTULO_SITUACAO_ITEM,
  ROTULO_TIPO,
  TOM_SITUACAO_ITEM,
  vencido,
  type SituacaoItem,
} from "@/lib/estoque";
import { leadTimeDe } from "@/lib/suprimentos";
import {
  estornarMovimento,
  movimentosDoItem,
  salvarParametro,
  type MovimentoRow,
} from "@/lib/estoque-store";
import { reais } from "@/lib/moeda";
import { dataBr } from "@/lib/last-planner";
import { rotuloPavimento } from "@/lib/vinculo-cronograma";
import { lerNumero } from "@/lib/importar-cronograma";
import { LeitorCodigo } from "./LeitorCodigo";
import { EditarItem } from "./EditarItem";
import { ReposicaoSugerida } from "./ReposicaoSugerida";
import {
  linhasDoSaldo,
  podeCadastrarItem,
  podeGerir,
  podeMovimentar,
  type CtxEstoque,
  type LinhaSaldo,
} from "./contexto";

const ICONE_SITUACAO: Record<SituacaoItem, LucideIcon> = {
  vencido: Ban,
  zerado: PackageX,
  abaixo_minimo: AlertTriangle,
  abaixo_ponto: TrendingDown,
  vencendo: CalendarClock,
  parado: Clock,
  ok: CheckCircle2,
};
const COR_TOM = {
  ok: "bg-green-50 text-obra-ok border-green-200",
  nc: "bg-red-50 text-obra-nc border-red-200",
  andamento: "bg-obra-alerta-fundo text-obra-alerta border-obra-alerta/30",
  aberta: "bg-obra-fundo text-obra-suave border-obra-borda",
} as const;

export function SeloSituacaoItem({ s }: { s: SituacaoItem }) {
  const I = ICONE_SITUACAO[s];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${COR_TOM[TOM_SITUACAO_ITEM[s]]}`}
    >
      <I className="h-3.5 w-3.5" aria-hidden /> {ROTULO_SITUACAO_ITEM[s]}
    </span>
  );
}

export function SaldoEstoque({
  ctx,
  itemInicial,
}: {
  ctx: CtxEstoque;
  itemInicial?: string | null;
}) {
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const [situacao, setSituacao] = useState<SituacaoItem | "">("");
  const [localFiltro, setLocalFiltro] = useState("");
  const [camera, setCamera] = useState(false);
  const [aberto, setAberto] = useState<string | null>(itemInicial ?? null);
  const [novoItem, setNovoItem] = useState(false);
  useEffect(() => {
    if (itemInicial) setAberto(itemInicial);
  }, [itemInicial]);

  const linhas = useMemo(() => linhasDoSaldo(ctx), [ctx]);
  const categorias = useMemo(
    () => [...new Set(ctx.itens.map((i) => i.categoria).filter(Boolean))].sort(),
    [ctx.itens],
  );
  const locais = new Map(ctx.locais.map((l) => [l.id, l.nome]));
  const termo = q.trim().toLowerCase();
  const filtradas = linhas
    .filter(
      (l) =>
        (!termo ||
          l.item.nome.toLowerCase().includes(termo) ||
          l.item.codigo.toLowerCase().includes(termo) ||
          l.item.codigo_barras === q.trim()) &&
        (!categoria || l.item.categoria === categoria) &&
        (!localFiltro || l.localId === localFiltro) &&
        (!situacao || l.situacoes.includes(situacao)),
    )
    .sort(
      (a, b) =>
        GRAVIDADE.indexOf(a.situacoes[0]!) - GRAVIDADE.indexOf(b.situacoes[0]!) ||
        a.item.nome.localeCompare(b.item.nome, "pt-BR"),
    );
  const total = filtradas.reduce((s, l) => s + l.valor, 0);
  const linhaAberta = aberto ? linhas.find((l) => l.item.id === aberto) : undefined;
  const itemAberto = aberto ? ctx.itensPorId.get(aberto) : undefined;

  return (
    <div className="space-y-3">
      <ReposicaoSugerida ctx={ctx} />
      <div className="obra-card space-y-2 p-3">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Buscar item</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="obra-input pl-9"
              placeholder="Buscar item, código ou código de barras"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="obra-btn-claro min-h-11 shrink-0"
            onClick={() => setCamera(true)}
            aria-label="Ler QR ou código de barras pela câmera"
          >
            <QrCode className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            className="field w-full"
            aria-label="Categoria"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
          >
            <option value="">Todas as categorias</option>
            {categorias.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            className="field w-full"
            aria-label="Situação"
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as SituacaoItem | "")}
          >
            <option value="">Todas as situações</option>
            {GRAVIDADE.map((s) => (
              <option key={s} value={s}>
                {ROTULO_SITUACAO_ITEM[s]}
              </option>
            ))}
          </select>
        </div>
        {localFiltro && (
          <p className="flex items-center justify-between gap-2 rounded-xl bg-obra-fundo px-3 text-sm">
            <span>
              Local: <strong>{locais.get(localFiltro) ?? "—"}</strong>
            </span>
            <button type="button" className="obra-link min-h-11" onClick={() => setLocalFiltro("")}>
              Limpar
            </button>
          </p>
        )}
        <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-obra-suave">
          <span>
            {filtradas.length} {filtradas.length === 1 ? "item" : "itens"} · valor{" "}
            <strong className="text-obra-grafite">{reais(total)}</strong>
          </span>
          {podeCadastrarItem(ctx.papel) && (
            <button type="button" className="obra-link min-h-11" onClick={() => setNovoItem(true)}>
              Cadastrar item
            </button>
          )}
        </p>
      </div>

      {novoItem && (
        <EditarItem
          ctx={ctx}
          item={null}
          onFechar={() => setNovoItem(false)}
          onSalvo={async (i) => {
            setNovoItem(false);
            await ctx.recarregar();
            setAberto(i.id);
          }}
        />
      )}

      {aberto && itemAberto && (
        <DetalheItem
          key={aberto}
          ctx={ctx}
          linha={linhaAberta}
          itemId={aberto}
          leadTime={
            leadTimeDe({ categoria: itemAberto.categoria }, ctx.leadTimes, ctx.leadTimePadrao).dias
          }
          onFechar={() => setAberto(null)}
        />
      )}

      {filtradas.length === 0 ? (
        <p className="obra-card p-5 text-center text-sm text-obra-suave">
          {linhas.length
            ? "Nenhum item com esses filtros."
            : "Nenhum item neste almoxarifado ainda. Comece por uma Entrada em Movimentar."}
        </p>
      ) : (
        <ul className="space-y-2">
          {filtradas.map((l) => (
            <li key={l.item.id}>
              <button
                type="button"
                className={`obra-card block w-full space-y-1 p-3 text-left ${aberto === l.item.id ? "ring-2 ring-obra-laranja" : ""}`}
                onClick={() => setAberto(aberto === l.item.id ? null : l.item.id)}
                aria-expanded={aberto === l.item.id}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-bold text-obra-grafite">{l.item.nome}</span>
                    <span className="block text-xs text-obra-suave">
                      {[l.item.codigo, l.item.categoria, l.localId ? locais.get(l.localId) : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-lg font-extrabold text-obra-grafite tabular-nums">
                      {fmtQtd(l.quantidade)} <span className="text-sm">{l.item.unidade}</span>
                    </span>
                    <span className="block text-xs text-obra-suave tabular-nums">
                      {reais(l.custoMedio)}/{l.item.unidade || "un"} · {reais(l.valor)}
                    </span>
                  </span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {l.situacoes.map((s) => (
                    <SeloSituacaoItem key={s} s={s} />
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {camera && (
        <LeitorCodigo
          onFechar={() => setCamera(false)}
          onLer={(c) => {
            setCamera(false);
            const lido = lerEtiqueta(c);
            if (lido.tipo === "local") {
              setQ("");
              setLocalFiltro(lido.id);
              return;
            }
            const it = itemDoCodigo(ctx.itens, c);
            if (it) {
              setQ("");
              setAberto(it.id);
            } else {
              setQ(c);
              ctx.avisar(
                "Nenhum item com esse código. Cadastre o item e informe o código de barras.",
              );
            }
          }}
        />
      )}
    </div>
  );
}

function DetalheItem({
  ctx,
  linha,
  itemId,
  leadTime,
  onFechar,
}: {
  ctx: CtxEstoque;
  linha: LinhaSaldo | undefined;
  itemId: string;
  leadTime: number;
  onFechar: () => void;
}) {
  const item = ctx.itensPorId.get(itemId)!;
  const [movs, setMovs] = useState<MovimentoRow[] | null>(null);
  const [editar, setEditar] = useState(false);
  const [minimo, setMinimo] = useState(String(linha?.estoqueMinimo ?? 0).replace(".", ","));
  const [ponto, setPonto] = useState(String(linha?.pontoDePedido ?? 0).replace(".", ","));
  const [local, setLocal] = useState(linha?.localId ?? "");
  const [msg, setMsg] = useState("");
  const [estornando, setEstornando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const almox = ctx.almox!;
  const gerir = podeGerir(ctx.papel, almox);
  const movimentar = podeMovimentar(ctx.papel, almox);

  const carregar = () =>
    movimentosDoItem(almox.id, itemId)
      .then(setMovs)
      .catch(() => setMovs([]));
  useEffect(() => {
    void carregar();
  }, [itemId, almox.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const linhas = useMemo(() => (movs ? kardex(movs).reverse() : []), [movs]);
  const estornados = new Set((movs ?? []).map((m) => m.estorna_id).filter(Boolean));
  const consumo = movs ? consumoMedioDiario(movs, ctx.hoje) : 0;
  const sugerido = pontoDePedidoSugerido(consumo, leadTime, lerNumero(minimo) ?? 0);

  const salvarParams = async () => {
    const m = lerNumero(minimo);
    const p = lerNumero(ponto);
    if (m === null || p === null || m < 0 || p < 0) return setMsg("Números inválidos.");
    try {
      await salvarParametro({
        item_id: itemId,
        almoxarifado_id: almox.id,
        estoque_minimo: m,
        ponto_de_pedido: p,
        local_id: local || null,
      });
      setMsg("Parâmetros salvos.");
      await ctx.recarregar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label={item.nome}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-extrabold text-obra-grafite">{item.nome}</h3>
          <p className="text-sm text-obra-suave">
            Saldo {fmtQtd(linha?.quantidade ?? 0)} {item.unidade} · custo médio{" "}
            {reais(linha?.custoMedio ?? 0)}
          </p>
        </div>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {!!linha?.lotes.length && (
        <div>
          <h4 className="text-sm font-extrabold text-obra-grafite">Lotes</h4>
          <ul className="mt-1 divide-y divide-obra-borda text-sm">
            {[...linha.lotes]
              .sort((a, b) => (a.validade ?? "9").localeCompare(b.validade ?? "9"))
              .map((l) => (
                <li key={`${l.lote}|${l.validade}`} className="flex justify-between gap-2 py-1">
                  <span>
                    {l.lote || "sem lote"}
                    {l.validade && (
                      <span
                        className={
                          vencido(l.validade, ctx.hoje)
                            ? "font-bold text-obra-nc"
                            : "text-obra-suave"
                        }
                      >
                        {" "}
                        · validade {dataBr(l.validade)}
                        {vencido(l.validade, ctx.hoje) ? " (vencido)" : ""}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums">
                    {fmtQtd(l.quantidade)} {item.unidade}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      {gerir && (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <h4 className="text-sm font-extrabold text-obra-grafite">
            Parâmetros neste almoxarifado
          </h4>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="obra-label">Estoque mínimo</span>
              <input
                className="obra-input"
                inputMode="decimal"
                value={minimo}
                onChange={(e) => setMinimo(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="obra-label">Ponto de pedido</span>
              <input
                className="obra-input"
                inputMode="decimal"
                value={ponto}
                onChange={(e) => setPonto(e.target.value)}
              />
            </label>
            <label className="col-span-2 block sm:col-span-1">
              <span className="obra-label">Local</span>
              <select
                className="field w-full"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
              >
                <option value="">—</option>
                {ctx.locais
                  .filter((l) => l.almoxarifado_id === almox.id && l.ativo)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-obra-suave">
            Sugestão: consumo médio {fmtQtd(consumo, 2)} {item.unidade}/dia (30 dias) × lead time{" "}
            {leadTime} d + mínimo ={" "}
            <button
              type="button"
              className="obra-link font-bold"
              onClick={() => setPonto(String(sugerido).replace(".", ","))}
            >
              {fmtQtd(sugerido, 2)} {item.unidade}
            </button>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="obra-btn text-sm" onClick={() => void salvarParams()}>
              Salvar parâmetros
            </button>
            {podeCadastrarItem(ctx.papel) && (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setEditar((v) => !v)}
              >
                Editar cadastro do item
              </button>
            )}
          </div>
          {msg && (
            <p role="status" className="text-sm font-semibold text-obra-grafite">
              {msg}
            </p>
          )}
        </div>
      )}
      {editar && (
        <EditarItem
          ctx={ctx}
          item={item}
          onFechar={() => setEditar(false)}
          onSalvo={async () => {
            setEditar(false);
            await ctx.recarregar();
          }}
        />
      )}

      <div>
        <h4 className="text-sm font-extrabold text-obra-grafite">Extrato (kardex)</h4>
        {movs === null ? (
          <p className="text-sm text-obra-suave">Carregando…</p>
        ) : !linhas.length ? (
          <p className="text-sm text-obra-suave">Sem movimentos neste almoxarifado.</p>
        ) : (
          <ul className="mt-1 divide-y divide-obra-borda text-sm">
            {linhas.map((m) => (
              <li key={m.id} className="space-y-0.5 py-2">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-obra-grafite">
                    {ROTULO_TIPO[m.tipo]} · {dataBr(m.data)}
                  </span>
                  <span
                    className={`tabular-nums font-extrabold ${m.sinal > 0 ? "text-obra-ok" : "text-obra-nc"}`}
                  >
                    {m.sinal > 0 ? "+" : "−"}
                    {fmtQtd(m.quantidade)}
                  </span>
                </p>
                <p className="flex justify-between gap-2 text-xs text-obra-suave">
                  <span className="min-w-0">
                    {[
                      m.lote && `lote ${m.lote}`,
                      m.validade && `val. ${dataBr(m.validade)}`,
                      m.nota_fiscal && `NF ${m.nota_fiscal}`,
                      m.fornecedor,
                      m.pavimento && rotuloPavimento(m.pavimento),
                      m.retirado_por && `retirado por ${m.retirado_por}`,
                      m.observacao,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    saldo {fmtQtd(m.saldo)} · {reais(m.custo_unitario)}
                  </span>
                </p>
                {movimentar &&
                  m.tipo !== "estorno" &&
                  m.tipo !== "transferencia_entrada" &&
                  !estornados.has(m.id) &&
                  (estornando === m.id ? (
                    <form
                      className="flex gap-2 pt-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        estornarMovimento(m.id, motivo)
                          .then(async () => {
                            setEstornando(null);
                            setMotivo("");
                            await carregar();
                            await ctx.recarregar();
                            ctx.avisar("Movimento estornado.");
                          })
                          .catch((er: Error) => ctx.avisar(er.message));
                      }}
                    >
                      <input
                        className="obra-input flex-1"
                        placeholder="Motivo do estorno"
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                        aria-label="Motivo do estorno"
                        required
                      />
                      <button type="submit" className="obra-btn text-sm">
                        Estornar
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="obra-link inline-flex min-h-11 items-center gap-1 text-xs"
                      onClick={() => setEstornando(m.id)}
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden /> Estornar
                    </button>
                  ))}
                {estornados.has(m.id) && (
                  <p className="text-xs font-bold text-obra-suave">Estornado</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
