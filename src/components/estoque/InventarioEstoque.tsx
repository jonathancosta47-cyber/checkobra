// Inventário: abrir a contagem (todos os itens, uma categoria ou um local), contar pelo celular
// (item por item, com câmera), ver as diferenças (sobras e faltas), justificar e aprovar
// (engenheiro/admin). Ao aprovar, o banco gera os ajustes pela diferença.
import { useEffect, useMemo, useState } from "react";
import { ClipboardList, QrCode, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { lerNumero } from "@/lib/importar-cronograma";
import { diferencasInventario, fmtQtd, itemDoCodigo } from "@/lib/estoque";
import { dataBr } from "@/lib/last-planner";
import {
  abrirInventario,
  aprovarInventario,
  contarItem,
  incluirNoInventario,
  itensDoInventario,
  listarInventarios,
  mudarStatusInventario,
  type InventarioRow,
  type ItemInventario,
} from "@/lib/estoque-store";
import { LeitorCodigo } from "./LeitorCodigo";
import { EscolherItem } from "./Movimentar";
import { aprovaInventario, podeMovimentar, type CtxEstoque } from "./contexto";

const ROTULO_STATUS: Record<string, string> = {
  aberta: "Contando",
  contada: "Contada",
  aprovada: "Aprovada",
  cancelada: "Cancelada",
};
const TOM_STATUS: Record<string, "ok" | "nc" | "andamento" | "aberta"> = {
  aberta: "andamento",
  contada: "aberta",
  aprovada: "ok",
  cancelada: "aberta",
};

export function InventarioEstoque({ ctx }: { ctx: CtxEstoque }) {
  const almox = ctx.almox!;
  const [lista, setLista] = useState<InventarioRow[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [escopo, setEscopo] = useState<"todos" | "categoria" | "local">("todos");
  const [filtro, setFiltro] = useState("");
  const [erro, setErro] = useState("");
  const pode = podeMovimentar(ctx.papel, almox);
  const carregar = () =>
    listarInventarios([almox.id])
      .then(setLista)
      .catch(() => setLista([]));
  useEffect(() => {
    void carregar();
  }, [almox.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const emAndamento = lista?.find((i) => i.status === "aberta" || i.status === "contada");
  const categorias = [...new Set(ctx.itens.map((i) => i.categoria).filter(Boolean))].sort();
  const locais = ctx.locais.filter((l) => l.almoxarifado_id === almox.id && l.ativo);

  if (aberto) {
    const inv = lista?.find((i) => i.id === aberto);
    if (inv)
      return (
        <Contagem
          ctx={ctx}
          inv={inv}
          onFechar={() => setAberto(null)}
          onMudou={async () => {
            await carregar();
            await ctx.recarregar();
          }}
        />
      );
  }

  return (
    <div className="space-y-3">
      {pode && !emAndamento && (
        <section className="obra-card space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <ClipboardList className="h-5 w-5" aria-hidden /> Nova contagem
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              className="field w-full"
              aria-label="O que contar"
              value={escopo}
              onChange={(e) => {
                setEscopo(e.target.value as typeof escopo);
                setFiltro("");
              }}
            >
              <option value="todos">Todos os itens com saldo</option>
              <option value="categoria">Uma categoria</option>
              {locais.length > 0 && <option value="local">Um local</option>}
            </select>
            {escopo !== "todos" && (
              <select
                className="field w-full"
                aria-label="Qual"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
              >
                <option value="">Escolha…</option>
                {escopo === "categoria"
                  ? categorias.map((c) => <option key={c}>{c}</option>)
                  : locais.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nome}
                      </option>
                    ))}
              </select>
            )}
          </div>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <button
            type="button"
            className="obra-btn min-h-12 w-full"
            disabled={escopo !== "todos" && !filtro}
            onClick={() =>
              abrirInventario(almox.id, escopo, filtro)
                .then(async (id) => {
                  await carregar();
                  setAberto(id);
                })
                .catch((e: Error) => setErro(e.message))
            }
          >
            Abrir contagem
          </button>
        </section>
      )}
      <section className="obra-card p-4">
        <h3 className="font-extrabold text-obra-grafite">Inventários</h3>
        {lista === null ? (
          <p className="text-sm text-obra-suave">Carregando…</p>
        ) : !lista.length ? (
          <p className="text-sm text-obra-suave">Nenhum inventário ainda.</p>
        ) : (
          <ul className="divide-y divide-obra-borda">
            {lista.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left text-sm"
                  onClick={() => setAberto(i.id)}
                >
                  <span>
                    <span className="block font-bold text-obra-grafite">
                      {dataBr(i.created_at.slice(0, 10))} ·{" "}
                      {i.escopo === "todos"
                        ? "todos os itens"
                        : i.escopo === "categoria"
                          ? i.filtro
                          : (ctx.locais.find((l) => l.id === i.filtro)?.nome ?? "local")}
                    </span>
                  </span>
                  <Etiqueta tom={TOM_STATUS[i.status] ?? "aberta"}>
                    {ROTULO_STATUS[i.status] ?? i.status}
                  </Etiqueta>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Contagem({
  ctx,
  inv,
  onFechar,
  onMudou,
}: {
  ctx: CtxEstoque;
  inv: InventarioRow;
  onFechar: () => void;
  onMudou: () => Promise<void>;
}) {
  const [itens, setItens] = useState<ItemInventario[] | null>(null);
  const [q, setQ] = useState("");
  const [camera, setCamera] = useState(false);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [incluir, setIncluir] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const pode = podeMovimentar(ctx.papel, ctx.almox) && inv.status === "aberta";
  const aprova = aprovaInventario(ctx.papel) && inv.status === "contada";
  const carregar = () =>
    itensDoInventario(inv.id)
      .then(setItens)
      .catch(() => setItens([]));
  useEffect(() => {
    void carregar();
  }, [inv.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dif = useMemo(() => diferencasInventario(itens ?? []), [itens]);
  const nome = (id: string) => ctx.itensPorId.get(id)?.nome ?? "item";
  const termo = q.trim().toLowerCase();
  const visiveis = (itens ?? [])
    .filter((i) => !termo || nome(i.item_id).toLowerCase().includes(termo))
    .sort(
      (a, b) =>
        Number(a.quantidade_contada !== null) - Number(b.quantidade_contada !== null) ||
        nome(a.item_id).localeCompare(nome(b.item_id), "pt-BR"),
    );

  const salvar = async (
    i: ItemInventario,
    d: { quantidade_contada?: number | null; justificativa?: string },
  ) => {
    try {
      await contarItem(i.id, d, ctx.usuarioId);
      setItens((l) => (l ?? []).map((x) => (x.id === i.id ? { ...x, ...d } : x)));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a contagem.");
    }
  };
  const rodar = async (fn: () => Promise<unknown>, ok: string) => {
    setErro("");
    setOcupado(true);
    try {
      await fn();
      await onMudou();
      ctx.avisar(ok);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="space-y-3" aria-label="Contagem">
      <div className="obra-card space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-obra-grafite">
            Inventário de {dataBr(inv.created_at.slice(0, 10))} · {ROTULO_STATUS[inv.status]}
          </h3>
          <button type="button" className="obra-icone-btn" aria-label="Voltar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <dl className="grid grid-cols-4 gap-2 text-center text-xs">
          <div className="rounded-xl bg-obra-fundo p-2">
            <dt className="text-obra-suave">Itens</dt>
            <dd className="text-lg font-extrabold">{itens?.length ?? 0}</dd>
          </div>
          <div className="rounded-xl bg-obra-fundo p-2">
            <dt className="text-obra-suave">A contar</dt>
            <dd className="text-lg font-extrabold">{dif.faltaContar}</dd>
          </div>
          <div className="rounded-xl bg-green-50 p-2">
            <dt className="text-obra-suave">Sobras</dt>
            <dd className="text-lg font-extrabold text-obra-ok">{dif.sobras.length}</dd>
          </div>
          <div className="rounded-xl bg-red-50 p-2">
            <dt className="text-obra-suave">Faltas</dt>
            <dd className="text-lg font-extrabold text-obra-nc">{dif.faltas.length}</dd>
          </div>
        </dl>
        <div className="flex gap-2">
          <input
            className="obra-input flex-1"
            placeholder="Buscar item"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar item na contagem"
          />
          <button
            type="button"
            className="obra-btn-claro min-h-11"
            aria-label="Ler etiqueta"
            onClick={() => setCamera(true)}
          >
            <QrCode className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <ul className="space-y-2">
        {visiveis.map((i) => {
          const d =
            i.quantidade_contada === null ? null : i.quantidade_contada - i.quantidade_sistema;
          const it = ctx.itensPorId.get(i.item_id);
          return (
            <li
              key={i.id}
              className={`obra-card space-y-2 p-3 ${destaque === i.item_id ? "ring-2 ring-obra-laranja" : ""}`}
            >
              <p className="flex items-start justify-between gap-2 text-sm">
                <span className="min-w-0">
                  <span className="block font-bold text-obra-grafite">{nome(i.item_id)}</span>
                  <span className="text-xs text-obra-suave">
                    {i.lote ? `lote ${i.lote} · ` : ""}
                    sistema {fmtQtd(i.quantidade_sistema)} {it?.unidade}
                  </span>
                </span>
                {d !== null && d !== 0 && (
                  <span
                    className={`shrink-0 font-extrabold tabular-nums ${d > 0 ? "text-obra-ok" : "text-obra-nc"}`}
                  >
                    {d > 0 ? "sobra +" : "falta "}
                    {fmtQtd(d)}
                  </span>
                )}
              </p>
              <div className="grid grid-cols-[8rem_1fr] gap-2">
                <input
                  className="obra-input h-12 text-lg"
                  inputMode="decimal"
                  aria-label={`Contado de ${nome(i.item_id)}`}
                  placeholder="Contado"
                  disabled={!pode}
                  defaultValue={
                    i.quantidade_contada === null
                      ? ""
                      : String(i.quantidade_contada).replace(".", ",")
                  }
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    const n = v ? lerNumero(v) : null;
                    if (v && (n === null || n < 0)) return setErro("Quantidade contada inválida.");
                    if (n !== i.quantidade_contada) void salvar(i, { quantidade_contada: n });
                  }}
                />
                {d !== null && d !== 0 && (
                  <input
                    className="obra-input h-12"
                    placeholder="Justificativa da diferença"
                    aria-label={`Justificativa de ${nome(i.item_id)}`}
                    disabled={!pode}
                    defaultValue={i.justificativa}
                    onBlur={(e) =>
                      e.target.value.trim() !== i.justificativa &&
                      void salvar(i, { justificativa: e.target.value.trim() })
                    }
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {pode && (
        <div className="obra-card space-y-2 p-3">
          {incluir ? (
            <EscolherItem
              ctx={ctx}
              valor={null}
              permitirNovo={false}
              onEscolher={(it) => {
                if (!it) return;
                setIncluir(false);
                void incluirNoInventario(inv.id, it.id, 0, ctx.usuarioId)
                  .then(carregar)
                  .catch((e: Error) => setErro(e.message));
              }}
            />
          ) : (
            <button
              type="button"
              className="obra-link min-h-11 text-sm"
              onClick={() => setIncluir(true)}
            >
              Achei um item que não está na lista
            </button>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {inv.status === "aberta" && pode && (
          <>
            <button
              type="button"
              className="obra-btn-claro min-h-12"
              disabled={ocupado}
              onClick={() =>
                window.confirm("Cancelar esta contagem? Nada muda no estoque.") &&
                void rodar(() => mudarStatusInventario(inv.id, "cancelada"), "Contagem cancelada.")
              }
            >
              Cancelar contagem
            </button>
            <button
              type="button"
              className="obra-btn min-h-12"
              disabled={ocupado || dif.faltaContar > 0}
              title={dif.faltaContar ? "Faltam itens a contar" : undefined}
              onClick={() =>
                void rodar(
                  () => mudarStatusInventario(inv.id, "contada"),
                  "Contagem concluída. Falta aprovar.",
                )
              }
            >
              Concluir contagem
            </button>
          </>
        )}
        {inv.status === "contada" && podeMovimentar(ctx.papel, ctx.almox) && (
          <button
            type="button"
            className="obra-btn-claro min-h-12"
            disabled={ocupado}
            onClick={() =>
              void rodar(() => mudarStatusInventario(inv.id, "aberta"), "Contagem reaberta.")
            }
          >
            Reabrir contagem
          </button>
        )}
        {aprova && (
          <button
            type="button"
            className="obra-btn min-h-12"
            disabled={ocupado || dif.semJustificativa > 0}
            title={
              dif.semJustificativa ? "Justifique as diferenças (reabra a contagem)" : undefined
            }
            onClick={() =>
              window.confirm(
                `Aprovar? Serão gerados ${dif.ajustes.length} ajustes (${dif.sobras.length} sobras e ${dif.faltas.length} faltas).`,
              ) &&
              void rodar(() => aprovarInventario(inv.id), "Inventário aprovado: ajustes gerados.")
            }
          >
            Aprovar e ajustar
          </button>
        )}
      </div>
      {inv.status === "contada" && dif.semJustificativa > 0 && (
        <p className="text-sm text-obra-nc">
          {dif.semJustificativa} diferença(s) sem justificativa: reabra a contagem para justificar.
        </p>
      )}
      {camera && (
        <LeitorCodigo
          onFechar={() => setCamera(false)}
          onLer={(c) => {
            setCamera(false);
            const it = itemDoCodigo(ctx.itens, c);
            if (!it) return setErro("Nenhum item com esse código.");
            setQ(it.nome);
            setDestaque(it.id);
          }}
        />
      )}
    </section>
  );
}
