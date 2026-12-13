// Requisições de material: a equipe pede (itens, tarefa, pavimento, para quando); o engenheiro
// aprova quando a obra exige; o almoxarife atende (gera as saídas com a tarefa e quem retirou).
import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { SignaturePad } from "@/components/SignaturePad";
import { lerNumero } from "@/lib/importar-cronograma";
import { fmtQtd, r4 } from "@/lib/estoque";
import { dataBr } from "@/lib/last-planner";
import { rotuloPavimento } from "@/lib/vinculo-cronograma";
import {
  atenderRequisicao,
  avisarReposicao,
  criarRequisicao,
  decidirRequisicao,
  enviarArquivoEstoque,
  listarRequisicoes,
  type ItemEstoqueRow,
  type Requisicao,
} from "@/lib/estoque-store";
import { EscolherItem } from "./Movimentar";
import { ordenarTarefas, useTarefasDaObra } from "./tarefas-da-obra";
import { aprovaInventario, podeMovimentar, type CtxEstoque } from "./contexto";

const ROTULO: Record<string, string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  atendida: "Atendida",
  recusada: "Recusada",
  cancelada: "Cancelada",
};
const TOM: Record<string, "ok" | "nc" | "andamento" | "aberta"> = {
  pendente: "andamento",
  aprovada: "aberta",
  atendida: "ok",
  recusada: "nc",
  cancelada: "aberta",
};
const rq = (n: number) => `RQ-${String(n).padStart(4, "0")}`;

export function RequisicoesEstoque({ ctx }: { ctx: CtxEstoque }) {
  const almox = ctx.almox!;
  const [lista, setLista] = useState<Requisicao[] | null>(null);
  const [filtro, setFiltro] = useState<"abertas" | "todas">("abertas");
  const [nova, setNova] = useState(false);
  const [atender, setAtender] = useState<string | null>(null);
  const carregar = () =>
    listarRequisicoes([almox.id])
      .then(setLista)
      .catch(() => setLista([]));
  useEffect(() => {
    void carregar();
  }, [almox.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const exige = !!ctx.config?.exige_aprovacao_requisicao;
  const movimenta = podeMovimentar(ctx.papel, almox);
  const visiveis = (lista ?? []).filter(
    (r) => filtro === "todas" || r.status === "pendente" || r.status === "aprovada",
  );
  const decidir = (r: Requisicao, d: "aprovada" | "recusada" | "cancelada") => {
    const motivo = d === "recusada" ? (window.prompt("Motivo da recusa") ?? "") : "";
    decidirRequisicao(r.id, d, motivo)
      .then(async () => {
        await carregar();
        ctx.avisar(`${rq(r.numero)} ${ROTULO[d]!.toLowerCase()}.`);
      })
      .catch((e: Error) => ctx.avisar(e.message));
  };

  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center justify-between gap-2 p-3">
        <Pilulas
          label="Requisições"
          opcoes={[
            { v: "abertas" as const, l: "Em aberto" },
            { v: "todas" as const, l: "Todas" },
          ]}
          valor={filtro}
          onChange={setFiltro}
        />
        <button type="button" className="obra-btn min-h-12" onClick={() => setNova(true)}>
          <Plus className="h-5 w-5" aria-hidden /> Pedir material
        </button>
      </div>
      {nova && (
        <NovaRequisicao
          ctx={ctx}
          onFechar={() => setNova(false)}
          onCriada={async (n) => {
            setNova(false);
            await carregar();
            ctx.avisar(`Requisição ${rq(n)} enviada ao almoxarifado.`);
          }}
        />
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhuma requisição {filtro === "abertas" ? "em aberto" : ""}.
        </p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map((r) => (
            <li key={r.id} className="obra-card space-y-2 p-3">
              <p className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block font-bold text-obra-grafite">
                    {rq(r.numero)} · {dataBr(r.created_at.slice(0, 10))}
                    {r.necessaria_em ? ` · para ${dataBr(r.necessaria_em)}` : ""}
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {[r.pavimento && rotuloPavimento(r.pavimento), r.observacao]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Etiqueta tom={TOM[r.status] ?? "aberta"}>{ROTULO[r.status] ?? r.status}</Etiqueta>
              </p>
              <ul className="text-sm">
                {r.itens.map((i) => (
                  <li key={i.id} className="flex justify-between gap-2">
                    <span>{ctx.itensPorId.get(i.item_id)?.nome ?? "item"}</span>
                    <span className="tabular-nums">
                      {fmtQtd(i.quantidade_atendida)}/{fmtQtd(i.quantidade)}{" "}
                      {ctx.itensPorId.get(i.item_id)?.unidade}
                    </span>
                  </li>
                ))}
              </ul>
              {r.motivo && <p className="text-xs text-obra-suave">Motivo: {r.motivo}</p>}
              <div className="flex flex-wrap gap-2">
                {r.status === "pendente" && aprovaInventario(ctx.papel) && exige && (
                  <>
                    <button
                      type="button"
                      className="obra-btn min-h-11 text-sm"
                      onClick={() => decidir(r, "aprovada")}
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 text-sm"
                      onClick={() => decidir(r, "recusada")}
                    >
                      Recusar
                    </button>
                  </>
                )}
                {movimenta && (r.status === "aprovada" || (r.status === "pendente" && !exige)) && (
                  <button
                    type="button"
                    className="obra-btn min-h-11 text-sm"
                    onClick={() => setAtender(r.id)}
                  >
                    Atender
                  </button>
                )}
                {(r.status === "pendente" || r.status === "aprovada") &&
                  (r.solicitante_id === ctx.usuarioId || movimenta) && (
                    <button
                      type="button"
                      className="obra-link min-h-11 text-sm"
                      onClick={() => decidir(r, "cancelada")}
                    >
                      Cancelar
                    </button>
                  )}
              </div>
              {atender === r.id && (
                <Atender
                  ctx={ctx}
                  r={r}
                  onFechar={() => setAtender(null)}
                  onAtendida={async (msg) => {
                    setAtender(null);
                    await carregar();
                    await ctx.recarregar();
                    ctx.avisar(msg);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NovaRequisicao({
  ctx,
  onFechar,
  onCriada,
}: {
  ctx: CtxEstoque;
  onFechar: () => void;
  onCriada: (numero: number) => Promise<void>;
}) {
  const almox = ctx.almox!;
  const tarefas = useTarefasDaObra(almox.empreendimento_id);
  const [linhas, setLinhas] = useState<{ item: ItemEstoqueRow; qtd: string }[]>([]);
  const [tarefaId, setTarefaId] = useState("");
  const [pavimento, setPavimento] = useState("");
  const [para, setPara] = useState("");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ordenadas = useMemo(
    () => ordenarTarefas(tarefas, ctx.hoje).slice(0, 30),
    [tarefas, ctx.hoje],
  );

  const enviar = async () => {
    setErro("");
    const itens = [];
    for (const l of linhas) {
      const q = lerNumero(l.qtd);
      if (q === null || !(q > 0)) return setErro(`Quantidade de ${l.item.nome}?`);
      itens.push({ item_id: l.item.id, quantidade: q });
    }
    if (!itens.length) return setErro("Escolha os itens.");
    const t = tarefas.find((x) => x.id === tarefaId);
    setOcupado(true);
    try {
      await criarRequisicao(
        {
          almoxarifado_id: almox.id,
          tarefa_id: tarefaId || null,
          codigo_sequencia: t?.codigo_sequencia ?? "",
          pavimento: pavimento || t?.pavimento || "",
          empreiteiro_id: t?.empreiteiro_id ?? null,
          necessaria_em: para || null,
          observacao: obs.trim(),
        },
        itens,
      );
      const r = await listarRequisicoes([almox.id]);
      await onCriada(r[0]?.numero ?? 0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Pedir material"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">Pedir material ao almoxarifado</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <ul className="space-y-2">
        {linhas.map((l, k) => (
          <li key={l.item.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-sm font-bold text-obra-grafite">
              {l.item.nome}
            </span>
            <input
              className="obra-input w-28"
              inputMode="decimal"
              placeholder={l.item.unidade}
              aria-label={`Quantidade de ${l.item.nome}`}
              value={l.qtd}
              onChange={(e) =>
                setLinhas((ls) => ls.map((x, j) => (j === k ? { ...x, qtd: e.target.value } : x)))
              }
            />
            <button
              type="button"
              className="obra-icone-btn"
              aria-label={`Tirar ${l.item.nome}`}
              onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== k))}
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <EscolherItem
        ctx={ctx}
        valor={null}
        permitirNovo={false}
        onEscolher={(i) =>
          i &&
          !linhas.some((l) => l.item.id === i.id) &&
          setLinhas((ls) => [...ls, { item: i, qtd: "" }])
        }
      />
      {almox.empreendimento_id && (
        <label className="block">
          <span className="obra-label">Tarefa</span>
          <select
            className="field w-full"
            value={tarefaId}
            onChange={(e) => setTarefaId(e.target.value)}
          >
            <option value="">—</option>
            {ordenadas.map(({ t, semana }) => (
              <option key={t.id} value={t.id}>
                {semana ? "★ " : ""}
                {t.nome}
                {t.pavimento ? ` · ${rotuloPavimento(t.pavimento)}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Pavimento</span>
          <input
            className="obra-input"
            placeholder={tarefas.find((t) => t.id === tarefaId)?.pavimento ? "da tarefa" : ""}
            value={pavimento}
            onChange={(e) => setPavimento(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="obra-label">Para quando</span>
          <input
            className="obra-input"
            type="date"
            min={ctx.hoje}
            value={para}
            onChange={(e) => setPara(e.target.value)}
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Observação</span>
        <input className="obra-input" value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn min-h-12 w-full"
        disabled={ocupado}
        onClick={() => void enviar()}
      >
        Enviar requisição
      </button>
    </section>
  );
}

function Atender({
  ctx,
  r,
  onFechar,
  onAtendida,
}: {
  ctx: CtxEstoque;
  r: Requisicao;
  onFechar: () => void;
  onAtendida: (msg: string) => Promise<void>;
}) {
  const [qtds, setQtds] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      r.itens.map((i) => [
        i.id,
        String(Math.max(0, r4(i.quantidade - i.quantidade_atendida))).replace(".", ","),
      ]),
    ),
  );
  const [retirou, setRetirou] = useState("");
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const saldoDe = (id: string) =>
    ctx.saldo.saldos.find((s) => s.item_id === id && s.almoxarifado_id === ctx.almox?.id)
      ?.quantidade ?? 0;

  const confirmar = async () => {
    setErro("");
    const itens = [];
    for (const i of r.itens) {
      const q = lerNumero(qtds[i.id] ?? "") ?? 0;
      if (q < 0) return setErro("Quantidade inválida.");
      if (q > 0) itens.push({ requisicao_item_id: i.id, quantidade: q });
    }
    if (!itens.length) return setErro("Informe o que foi entregue.");
    setOcupado(true);
    try {
      const ass = assinatura
        ? await enviarArquivoEstoque(
            ctx.empresaId,
            ctx.almox?.empreendimento_id ?? null,
            assinatura,
            "assinatura",
          )
        : null;
      const dems = await atenderRequisicao(r.id, itens, retirou.trim(), ass);
      let msg = `${rq(r.numero)} atendida: saídas registradas.`;
      if (dems.length)
        msg += ` Criada(s) ${dems.length} demanda(s) de reposição. ${await avisarReposicao(dems)}`;
      await onAtendida(msg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível atender.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      {r.itens.map((i) => {
        const it = ctx.itensPorId.get(i.item_id);
        return (
          <label key={i.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1">
              {it?.nome}{" "}
              <span className="text-xs text-obra-suave">
                (saldo {fmtQtd(saldoDe(i.item_id))} {it?.unidade})
              </span>
            </span>
            <input
              className="obra-input w-28"
              inputMode="decimal"
              aria-label={`Entregar de ${it?.nome}`}
              value={qtds[i.id] ?? ""}
              onChange={(e) => setQtds((q) => ({ ...q, [i.id]: e.target.value }))}
            />
          </label>
        );
      })}
      <label className="block">
        <span className="obra-label">Quem retirou</span>
        <input
          className="obra-input"
          value={retirou}
          onChange={(e) => setRetirou(e.target.value)}
        />
      </label>
      <span className="obra-label">Assinatura (opcional)</span>
      <SignaturePad value={assinatura} onChange={setAssinatura} />
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado}
          onClick={() => void confirmar()}
        >
          Confirmar entrega
        </button>
      </div>
    </div>
  );
}
