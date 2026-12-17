// Movimentar (pensado para o almoxarife no celular): botões grandes de Entrada, Saída,
// Transferência e Devolução (e Ajuste). Saída com escolha rápida da tarefa da semana (que já traz o
// pavimento e o serviço) e de quem retirou (com assinatura opcional). Transferências a receber.
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  PackageCheck,
  QrCode,
  Scale,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { SignaturePad } from "@/components/SignaturePad";
import type { Tarefa } from "@/lib/last-planner";
import { ordenarTarefas, useTarefasDaObra } from "./tarefas-da-obra";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import type { Empreiteiro } from "@/lib/configuracoes";
import { ATIVIDADES, atividade } from "@/lib/sequenciamento";
import { rotuloPavimento } from "@/lib/vinculo-cronograma";
import { lerNumero } from "@/lib/importar-cronograma";
import { consumirFefo, fmtQtd, itemDoCodigo, validarSaida } from "@/lib/estoque";
import { reais } from "@/lib/moeda";
import {
  avisarReposicao,
  enviarArquivoEstoque,
  listarTransferencias,
  movimentosDasTransferencias,
  receberTransferencia,
  registrarMovimento,
  transferir,
  type ItemEstoqueRow,
  type MovimentoRow,
  type TransferenciaRow,
} from "@/lib/estoque-store";
import { LeitorCodigo } from "./LeitorCodigo";
import { EditarItem } from "./EditarItem";
import {
  nomeAlmox,
  podeCadastrarItem,
  podeGerir,
  podeMovimentar,
  type CtxEstoque,
} from "./contexto";

type Acao = "entrada" | "saida" | "transferencia" | "devolucao" | "ajuste";
const ACOES: { v: Acao; l: string; i: LucideIcon; d: string }[] = [
  { v: "entrada", l: "Entrada", i: ArrowDownToLine, d: "Material que chegou" },
  { v: "saida", l: "Saída", i: ArrowUpFromLine, d: "Retirada para a obra" },
  { v: "transferencia", l: "Transferência", i: ArrowLeftRight, d: "Para outro almoxarifado" },
  { v: "devolucao", l: "Devolução", i: Undo2, d: "Sobra que voltou" },
];

export function Movimentar({ ctx, acaoInicial }: { ctx: CtxEstoque; acaoInicial?: Acao | null }) {
  const [acao, setAcao] = useState<Acao | null>(acaoInicial ?? null);
  const pode = podeMovimentar(ctx.papel, ctx.almox);
  const gerir = podeGerir(ctx.papel, ctx.almox);
  if (!ctx.almox) return null;
  return (
    <div className="space-y-3">
      {!pode && !gerir ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Você consulta o saldo e faz requisições; quem movimenta o estoque é o almoxarife, o
          engenheiro ou o admin.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {ACOES.filter((a) => pode || a.v === "transferencia").map((a) => (
            <button
              key={a.v}
              type="button"
              aria-pressed={acao === a.v}
              onClick={() => setAcao(acao === a.v ? null : a.v)}
              className={`obra-card flex min-h-24 flex-col items-center justify-center gap-1 p-3 text-center ${acao === a.v ? "ring-2 ring-obra-laranja" : ""}`}
            >
              <a.i className="h-8 w-8 text-obra-dourado-texto" aria-hidden />
              <span className="text-base font-extrabold text-obra-grafite">{a.l}</span>
              <span className="text-xs text-obra-suave">{a.d}</span>
            </button>
          ))}
          {pode && (
            <button
              type="button"
              aria-pressed={acao === "ajuste"}
              onClick={() => setAcao(acao === "ajuste" ? null : "ajuste")}
              className={`obra-card col-span-2 flex min-h-12 items-center justify-center gap-2 p-2 text-sm font-bold text-obra-grafite ${acao === "ajuste" ? "ring-2 ring-obra-laranja" : ""}`}
            >
              <Scale className="h-5 w-5" aria-hidden /> Ajuste (perda, quebra, descarte, sobra)
            </button>
          )}
        </div>
      )}
      {acao && acao !== "transferencia" && (
        <FormMovimento key={acao} ctx={ctx} acao={acao} onFechar={() => setAcao(null)} />
      )}
      {acao === "transferencia" && <FormTransferencia ctx={ctx} onFechar={() => setAcao(null)} />}
      <AReceber ctx={ctx} />
    </div>
  );
}

// ───────────── escolha do item ─────────────

export function EscolherItem({
  ctx,
  valor,
  onEscolher,
  permitirNovo = true,
}: {
  ctx: CtxEstoque;
  valor: ItemEstoqueRow | null;
  onEscolher: (i: ItemEstoqueRow | null) => void;
  permitirNovo?: boolean;
}) {
  const [q, setQ] = useState("");
  const [camera, setCamera] = useState(false);
  const [novo, setNovo] = useState(false);
  const saldoDe = (id: string) =>
    ctx.saldo.saldos.find((s) => s.item_id === id && s.almoxarifado_id === ctx.almox?.id)
      ?.quantidade ?? 0;
  const achados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return ctx.itens
      .filter(
        (i) =>
          i.ativo &&
          (i.nome.toLowerCase().includes(t) ||
            i.codigo.toLowerCase().includes(t) ||
            i.codigo_barras === q.trim()),
      )
      .slice(0, 10);
  }, [q, ctx.itens]);

  if (valor)
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-obra-fundo p-3">
        <span className="min-w-0">
          <span className="block font-bold text-obra-grafite">{valor.nome}</span>
          <span className="block text-xs text-obra-suave">
            saldo {fmtQtd(saldoDe(valor.id))} {valor.unidade}
            {valor.controla_lote || valor.controla_validade ? " · controla lote/validade" : ""}
          </span>
        </span>
        <button
          type="button"
          className="obra-link min-h-11 shrink-0"
          onClick={() => onEscolher(null)}
        >
          Trocar
        </button>
      </div>
    );

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          className="obra-input flex-1"
          placeholder="Item: nome, código ou código de barras"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar item"
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 shrink-0"
          aria-label="Ler QR ou código de barras"
          onClick={() => setCamera(true)}
        >
          <QrCode className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {achados.length > 0 && (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda bg-obra-card">
          {achados.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left"
                onClick={() => {
                  setQ("");
                  onEscolher(i);
                }}
              >
                <span className="min-w-0 text-sm font-bold text-obra-grafite">{i.nome}</span>
                <span className="shrink-0 text-xs text-obra-suave tabular-nums">
                  {fmtQtd(saldoDe(i.id))} {i.unidade}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {permitirNovo && podeCadastrarItem(ctx.papel) && q.trim().length > 1 && !novo && (
        <button type="button" className="obra-link min-h-11 text-sm" onClick={() => setNovo(true)}>
          Cadastrar “{q.trim()}” como item novo
        </button>
      )}
      {novo && (
        <EditarItem
          ctx={ctx}
          item={null}
          nomeInicial={q.trim()}
          onFechar={() => setNovo(false)}
          onSalvo={async (i) => {
            setNovo(false);
            setQ("");
            await ctx.recarregar();
            onEscolher(i);
          }}
        />
      )}
      {camera && (
        <LeitorCodigo
          onFechar={() => setCamera(false)}
          onLer={(c) => {
            setCamera(false);
            const it = itemDoCodigo(ctx.itens, c);
            if (it) onEscolher(it);
            else setQ(c);
          }}
        />
      )}
    </div>
  );
}

// ───────────── entrada, saída, devolução, ajuste ─────────────

function FormMovimento({
  ctx,
  acao,
  onFechar,
}: {
  ctx: CtxEstoque;
  acao: Exclude<Acao, "transferencia">;
  onFechar: () => void;
}) {
  const almox = ctx.almox!;
  const [item, setItem] = useState<ItemEstoqueRow | null>(null);
  const [qtd, setQtd] = useState("");
  const [custo, setCusto] = useState("");
  const [lote, setLote] = useState("");
  const [validade, setValidade] = useState("");
  const [nf, setNf] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [localId, setLocalId] = useState("");
  const [tarefaId, setTarefaId] = useState("");
  const [buscaTarefa, setBuscaTarefa] = useState("");
  const [pavimento, setPavimento] = useState("");
  const [servico, setServico] = useState("");
  const [empreiteiroId, setEmpreiteiroId] = useState("");
  const [retirou, setRetirou] = useState("");
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [comAssinatura, setComAssinatura] = useState(false);
  const [sentido, setSentido] = useState<"ajuste_menos" | "ajuste_mais">("ajuste_menos");
  const [obs, setObs] = useState("");
  const [data, setData] = useState(ctx.hoje);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [empreiteiros, setEmpreiteiros] = useState<Empreiteiro[]>([]);
  const consumo = acao === "saida" || acao === "devolucao";
  const tarefas = useTarefasDaObra(consumo ? almox.empreendimento_id : null);
  useEffect(() => {
    if (consumo)
      listarEmpreiteiros()
        .then((l) => setEmpreiteiros(l.filter((e) => e.ativo)))
        .catch(() => undefined);
  }, [consumo]);

  const saldo =
    (item &&
      ctx.saldo.saldos.find((s) => s.item_id === item.id && s.almoxarifado_id === almox.id)
        ?.quantidade) ??
    0;
  const lotes = item
    ? ctx.saldo.lotes.filter((l) => l.item_id === item.id && l.almoxarifado_id === almox.id)
    : [];
  const comLote = !!item && (item.controla_lote || item.controla_validade);
  const tipo = acao === "ajuste" ? sentido : acao;
  const entra = tipo === "entrada" || tipo === "devolucao" || tipo === "ajuste_mais";
  const q = lerNumero(qtd);
  const previaFefo =
    comLote && !entra && q && q > 0 && !lote
      ? consumirFefo(lotes, q, ctx.hoje, { incluirVencidos: tipo === "ajuste_menos" })
      : null;
  const ordenadas = useMemo(() => ordenarTarefas(tarefas, ctx.hoje), [tarefas, ctx.hoje]);
  const tarefa = tarefas.find((t) => t.id === tarefaId);
  const filtradas = ordenadas
    .filter(
      ({ t }) =>
        !buscaTarefa.trim() || t.nome.toLowerCase().includes(buscaTarefa.trim().toLowerCase()),
    )
    .slice(0, buscaTarefa.trim() ? 15 : 6);
  const pavimentos = useMemo(
    () => [...new Set(tarefas.map((t) => t.pavimento).filter((p): p is string => !!p))],
    [tarefas],
  );

  const escolherTarefa = (t: Tarefa | null) => {
    setTarefaId(t?.id ?? "");
    setBuscaTarefa("");
    if (t) {
      setPavimento(t.pavimento ?? "");
      setServico(t.codigo_sequencia ?? "");
      if (t.empreiteiro_id) setEmpreiteiroId(t.empreiteiro_id);
    }
  };

  const limparItem = () => {
    setItem(null);
    setQtd("");
    setCusto("");
    setLote("");
    setValidade("");
  };

  const registrar = async (outro: boolean) => {
    setErro("");
    setOk("");
    if (!item) return setErro("Escolha o item.");
    if (q === null || !(q > 0)) return setErro("Informe a quantidade.");
    if (!entra) {
      const v = validarSaida(saldo, q, {
        permiteNegativo: !!ctx.config?.permite_saldo_negativo && !comLote,
        unidade: item.unidade,
      });
      if (!v.ok) return setErro(v.erro);
    }
    if (entra && item.controla_lote && !lote.trim()) return setErro("Informe o lote.");
    if (entra && item.controla_validade && !validade) return setErro("Informe a validade.");
    if (acao === "ajuste" && !obs.trim()) return setErro("Ajuste precisa de justificativa.");
    const c = custo.trim() ? lerNumero(custo) : null;
    if (custo.trim() && (c === null || c < 0)) return setErro("Custo inválido.");
    setOcupado(true);
    try {
      const fotoPath = foto
        ? await enviarArquivoEstoque(ctx.empresaId, almox.empreendimento_id, foto, "nf")
        : null;
      const assPath =
        comAssinatura && assinatura
          ? await enviarArquivoEstoque(
              ctx.empresaId,
              almox.empreendimento_id,
              assinatura,
              "assinatura",
            )
          : null;
      const r = await registrarMovimento({
        tipo,
        almoxarifado_id: almox.id,
        item_id: item.id,
        quantidade: q,
        custo_unitario: entra ? c : null,
        lote: lote.trim(),
        validade: validade || null,
        local_id: localId || null,
        data,
        observacao: obs.trim(),
        nota_fiscal: nf.trim(),
        fornecedor: fornecedor.trim(),
        foto_nf_path: fotoPath,
        tarefa_id: tarefaId || null,
        codigo_sequencia: servico,
        pavimento,
        empreiteiro_id: empreiteiroId || null,
        retirado_por: retirou.trim(),
        assinatura_path: assPath,
      });
      await ctx.recarregar();
      const partes = [
        `${fmtQtd(q)} ${item.unidade} de ${item.nome} registrado(s). Saldo: ${fmtQtd(r.saldo)}.`,
      ];
      if (r.negativo) partes.push("Atenção: o saldo ficou negativo.");
      if (r.demanda_reposicao) {
        partes.push("Criada a demanda de reposição em Suprimentos.");
        void avisarReposicao([r.demanda_reposicao]).then((m) => m && ctx.avisar(m));
      }
      setOk(partes.join(" "));
      if (outro) {
        limparItem();
        setFoto(null);
        setAssinatura(null);
      } else onFechar();
      if (!outro) ctx.avisar(partes.join(" "));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar.");
    } finally {
      setOcupado(false);
    }
  };

  const titulo = acao === "ajuste" ? "Ajuste" : ACOES.find((a) => a.v === acao)!.l;
  return (
    <section className="obra-card space-y-3 border-2 border-obra-laranja p-4" aria-label={titulo}>
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold text-obra-grafite">{titulo}</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {acao === "ajuste" && (
        <div className="grid grid-cols-2 gap-2">
          {(["ajuste_menos", "ajuste_mais"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sentido === s}
              className={sentido === s ? "obra-btn" : "obra-btn-claro"}
              onClick={() => setSentido(s)}
            >
              {s === "ajuste_menos" ? "Tirar (perda, descarte)" : "Pôr (sobra)"}
            </button>
          ))}
        </div>
      )}
      <EscolherItem ctx={ctx} valor={item} onEscolher={(i) => (i ? setItem(i) : limparItem())} />
      {item && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">Quantidade ({item.unidade || "un"})</span>
              <input
                className="obra-input h-12 text-lg"
                inputMode="decimal"
                value={qtd}
                onChange={(e) => setQtd(e.target.value)}
                autoFocus
              />
            </label>
            {tipo === "entrada" ? (
              <label className="block">
                <span className="obra-label">Custo unitário (R$)</span>
                <input
                  className="obra-input h-12 text-lg"
                  inputMode="decimal"
                  value={custo}
                  onChange={(e) => setCusto(e.target.value)}
                />
              </label>
            ) : (
              <label className="block">
                <span className="obra-label">Data</span>
                <input
                  className="obra-input h-12"
                  type="date"
                  value={data}
                  max={ctx.hoje}
                  onChange={(e) => setData(e.target.value)}
                />
              </label>
            )}
          </div>
          {comLote && (entra || tipo === "ajuste_menos" || tipo === "saida") && (
            <div className="grid grid-cols-2 gap-2">
              {entra ? (
                <>
                  <label className="block">
                    <span className="obra-label">
                      Lote{item.controla_lote ? "" : " (opcional)"}
                    </span>
                    <input
                      className="obra-input"
                      value={lote}
                      onChange={(e) => setLote(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="obra-label">
                      Validade{item.controla_validade ? "" : " (opcional)"}
                    </span>
                    <input
                      className="obra-input"
                      type="date"
                      value={validade}
                      onChange={(e) => setValidade(e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <label className="col-span-2 block">
                  <span className="obra-label">Lote</span>
                  <select
                    className="field w-full"
                    value={lote ? `${lote}|${validade}` : ""}
                    onChange={(e) => {
                      const [l = "", v = ""] = e.target.value.split("|");
                      setLote(l);
                      setValidade(v);
                    }}
                  >
                    <option value="">Automático (vence primeiro, sai primeiro)</option>
                    {lotes.map((l) => (
                      <option
                        key={`${l.lote}|${l.validade}`}
                        value={`${l.lote}|${l.validade ?? ""}`}
                      >
                        {l.lote || "sem lote"}{" "}
                        {l.validade ? `· val. ${l.validade.split("-").reverse().join("/")}` : ""} ·{" "}
                        {fmtQtd(l.quantidade)}
                      </option>
                    ))}
                  </select>
                  {previaFefo && (
                    <span className="mt-1 block text-xs text-obra-suave">
                      Sai de:{" "}
                      {previaFefo.retiradas
                        .map((r) => `${r.lote || "sem lote"} (${fmtQtd(r.quantidade)})`)
                        .join(", ")}
                      {previaFefo.falta > 0 && (
                        <strong className="text-obra-nc">
                          {" "}
                          · faltam {fmtQtd(previaFefo.falta)} dentro da validade
                        </strong>
                      )}
                    </span>
                  )}
                </label>
              )}
            </div>
          )}
          {!entra && (
            <p className="text-sm text-obra-suave">
              Saldo atual {fmtQtd(saldo)} {item.unidade}
              {q && q > 0 ? ` → ${fmtQtd(saldo - q)}` : ""}
            </p>
          )}
          {tipo === "entrada" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="obra-label">Nota fiscal</span>
                  <input
                    className="obra-input"
                    value={nf}
                    onChange={(e) => setNf(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="obra-label">Fornecedor</span>
                  <input
                    className="obra-input"
                    value={fornecedor}
                    onChange={(e) => setFornecedor(e.target.value)}
                  />
                </label>
              </div>
              <label className="block">
                <span className="obra-label">Foto da NF (opcional)</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  capture="environment"
                  className="block min-h-11 w-full text-sm"
                  onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                />
              </label>
              {q && q > 0 && lerNumero(custo) ? (
                <p className="text-sm text-obra-suave">
                  Total {reais(q * (lerNumero(custo) ?? 0))}
                </p>
              ) : null}
            </>
          )}
          {entra && ctx.locais.some((l) => l.almoxarifado_id === almox.id && l.ativo) && (
            <label className="block">
              <span className="obra-label">Local no almoxarifado</span>
              <select
                className="field w-full"
                value={localId}
                onChange={(e) => setLocalId(e.target.value)}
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
          )}
          {consumo && almox.empreendimento_id && (
            <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
              <span className="obra-label">Tarefa do Prazo</span>
              {tarefa ? (
                <p className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-obra-grafite">{tarefa.nome}</span>
                  <button
                    type="button"
                    className="obra-link min-h-11"
                    onClick={() => escolherTarefa(null)}
                  >
                    Trocar
                  </button>
                </p>
              ) : (
                <>
                  <input
                    className="obra-input"
                    placeholder="Buscar tarefa"
                    value={buscaTarefa}
                    onChange={(e) => setBuscaTarefa(e.target.value)}
                    aria-label="Buscar tarefa"
                  />
                  <ul className="space-y-1">
                    {filtradas.map(({ t, semana }) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-obra-card px-3 py-2 text-left text-sm"
                          onClick={() => escolherTarefa(t)}
                        >
                          <span className="min-w-0">{t.nome}</span>
                          <span className="shrink-0 text-xs text-obra-suave">
                            {semana ? "nesta semana" : ""}
                            {t.pavimento ? ` · ${rotuloPavimento(t.pavimento)}` : ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="obra-label">Pavimento</span>
                  <select
                    className="field w-full"
                    value={pavimento}
                    onChange={(e) => setPavimento(e.target.value)}
                  >
                    <option value="">—</option>
                    {[...new Set([...pavimentos, ...(pavimento ? [pavimento] : [])])].map((p) => (
                      <option key={p} value={p}>
                        {rotuloPavimento(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="obra-label">Serviço</span>
                  <select
                    className="field w-full"
                    value={servico}
                    onChange={(e) => setServico(e.target.value)}
                  >
                    <option value="">—</option>
                    {servico && !atividade(servico) && <option value={servico}>{servico}</option>}
                    {ATIVIDADES.map((a) => (
                      <option key={a.codigo} value={a.codigo}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-2 block">
                  <span className="obra-label">Empreiteiro</span>
                  <select
                    className="field w-full"
                    value={empreiteiroId}
                    onChange={(e) => setEmpreiteiroId(e.target.value)}
                  >
                    <option value="">—</option>
                    {empreiteiros.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
          {tipo === "saida" && (
            <div className="space-y-2">
              <label className="block">
                <span className="obra-label">Quem retirou</span>
                <input
                  className="obra-input"
                  value={retirou}
                  onChange={(e) => setRetirou(e.target.value)}
                />
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={comAssinatura}
                  onChange={(e) => setComAssinatura(e.target.checked)}
                />
                Pegar a assinatura de quem retirou
              </label>
              {comAssinatura && <SignaturePad value={assinatura} onChange={setAssinatura} />}
            </div>
          )}
          <label className="block">
            <span className="obra-label">{acao === "ajuste" ? "Justificativa" : "Observação"}</span>
            <input className="obra-input" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
        </>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {ok && (
        <p role="status" className="obra-aviso">
          {ok}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-12"
          disabled={ocupado || !item}
          onClick={() => void registrar(true)}
        >
          Registrar e lançar outro
        </button>
        <button
          type="button"
          className="obra-btn min-h-12"
          disabled={ocupado || !item}
          onClick={() => void registrar(false)}
        >
          <PackageCheck className="h-5 w-5" aria-hidden /> Registrar
        </button>
      </div>
    </section>
  );
}

// ───────────── transferência ─────────────

function FormTransferencia({ ctx, onFechar }: { ctx: CtxEstoque; onFechar: () => void }) {
  const almox = ctx.almox!;
  const destinos = ctx.almoxarifados.filter((a) => a.ativo && a.id !== almox.id);
  const [destino, setDestino] = useState(destinos[0]?.id ?? "");
  const [linhas, setLinhas] = useState<{ item: ItemEstoqueRow; qtd: string }[]>([]);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const saldoDe = (id: string) =>
    ctx.saldo.saldos.find((s) => s.item_id === id && s.almoxarifado_id === almox.id)?.quantidade ??
    0;

  const enviar = async () => {
    setErro("");
    if (!destino) return setErro("Escolha o destino.");
    const itens = [];
    for (const l of linhas) {
      const q = lerNumero(l.qtd);
      if (q === null || !(q > 0)) return setErro(`Quantidade de ${l.item.nome}?`);
      const v = validarSaida(saldoDe(l.item.id), q, { unidade: l.item.unidade });
      if (!v.ok) return setErro(`${l.item.nome}: ${v.erro}`);
      itens.push({ item_id: l.item.id, quantidade: q });
    }
    if (!itens.length) return setErro("Escolha os itens.");
    setOcupado(true);
    try {
      await transferir(almox.id, destino, itens, obs.trim());
      await ctx.recarregar();
      ctx.avisar("Transferência enviada: fica em trânsito até o destino confirmar o recebimento.");
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível transferir.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Transferência"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold text-obra-grafite">Transferência</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {!destinos.length ? (
        <p className="text-sm text-obra-suave">
          Não há outro almoxarifado ativo. Abra o estoque de outra obra ou crie o Central em
          Configurar.
        </p>
      ) : (
        <>
          <label className="block">
            <span className="obra-label">De {nomeAlmox(almox, ctx.obras)} para</span>
            <select
              className="field w-full"
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
            >
              {destinos.map((a) => (
                <option key={a.id} value={a.id}>
                  {nomeAlmox(a, ctx.obras)}
                </option>
              ))}
            </select>
          </label>
          <ul className="space-y-2">
            {linhas.map((l, k) => (
              <li key={l.item.id} className="flex items-end gap-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-bold text-obra-grafite">{l.item.nome}</span>
                  <span className="text-xs text-obra-suave">
                    saldo {fmtQtd(saldoDe(l.item.id))} {l.item.unidade}
                  </span>
                </span>
                <input
                  className="obra-input w-28"
                  inputMode="decimal"
                  aria-label={`Quantidade de ${l.item.nome}`}
                  value={l.qtd}
                  onChange={(e) =>
                    setLinhas((ls) =>
                      ls.map((x, j) => (j === k ? { ...x, qtd: e.target.value } : x)),
                    )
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
            Enviar transferência
          </button>
        </>
      )}
    </section>
  );
}

// ───────────── transferências a receber ─────────────

function AReceber({ ctx }: { ctx: CtxEstoque }) {
  const [lista, setLista] = useState<TransferenciaRow[]>([]);
  const [movs, setMovs] = useState<MovimentoRow[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const ids = ctx.almoxarifados.map((a) => a.id).join(",");
  useEffect(() => {
    const visiveis = ids ? ids.split(",") : [];
    listarTransferencias(visiveis)
      .then(async (ts) => {
        const abertas = ts.filter((t) => t.status === "em_transito");
        setLista(abertas);
        setMovs(await movimentosDasTransferencias(abertas.map((t) => t.id)));
      })
      .catch(() => undefined);
  }, [ids, ctx.saldo]);
  if (!lista.length) return null;
  const nome = (id: string) => {
    const a = ctx.almoxarifados.find((x) => x.id === id);
    return a ? nomeAlmox(a, ctx.obras) : "outro almoxarifado";
  };
  return (
    <section className="obra-card space-y-2 p-4">
      <h3 className="font-extrabold text-obra-grafite">Transferências em trânsito</h3>
      <ul className="divide-y divide-obra-borda">
        {lista.map((t) => {
          const destino = ctx.almoxarifados.find((a) => a.id === t.destino_id) ?? null;
          const itens = movs.filter(
            (m) => m.transferencia_id === t.id && m.tipo === "transferencia_saida",
          );
          return (
            <li key={t.id} className="space-y-1 py-2 text-sm">
              <p className="font-bold text-obra-grafite">
                {nome(t.origem_id)} → {nome(t.destino_id)}
              </p>
              <p className="text-xs text-obra-suave">
                {itens
                  .map(
                    (m) =>
                      `${ctx.itensPorId.get(m.item_id)?.nome ?? "item"} ${fmtQtd(m.quantidade)}`,
                  )
                  .join(" · ")}
              </p>
              {podeGerir(ctx.papel, destino) && (
                <button
                  type="button"
                  className="obra-btn min-h-11 text-sm"
                  disabled={ocupado}
                  onClick={() => {
                    setOcupado(true);
                    receberTransferencia(t.id)
                      .then(async () => {
                        await ctx.recarregar();
                        ctx.avisar("Transferência recebida.");
                      })
                      .catch((e: Error) => ctx.avisar(e.message))
                      .finally(() => setOcupado(false));
                  }}
                >
                  Confirmar recebimento
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
