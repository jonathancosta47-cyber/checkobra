// Gestão de Suprimentos › Pedidos: pedidos de compra (OC) gerados das cotações aprovadas ou avulsos
// (emergência). Suprimentos acompanha a situação, ajusta a entrega prevista e envia ao fornecedor;
// a obra (almoxarife/engenharia) vê os pedidos das suas obras e recebe no estoque, inclusive lendo o
// QR do PDF. ?oc=<id> abre o detalhe; &receber=1 já abre o recebimento.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  FileText,
  Mail,
  PackageCheck,
  Plus,
  QrCode,
  Search,
  Truck,
  X,
} from "lucide-react";
import { AbasSuprimentos } from "@/components/suprimentos/AbasSuprimentos";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { LeitorCodigo } from "@/components/estoque/LeitorCodigo";
import { ReceberPedido } from "@/components/pedidos/ReceberPedido";
import { PedidoAvulso } from "@/components/pedidos/PedidoAvulso";
import { dataBr, dataCurta, hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { baixarArquivo } from "@/lib/pdf";
import { numeroOc, numeroPedido } from "@/lib/cotacoes-store";
import { numeroSup } from "@/lib/suprimentos";
import { fmtQtd, r4 } from "@/lib/estoque";
import { enviarPedidoFornecedor, lerConfigSup } from "@/lib/suprimentos-store";
import { urlArquivoEstoque } from "@/lib/estoque-store";
import {
  pedidoAReceber,
  pedidoAtrasado,
  pedidoDoQr,
  proximosStatusOc,
  qrDoPedido,
  ROTULO_DIVERGENCIA,
  ROTULO_STATUS_OC,
  TOM_STATUS_OC,
  type StatusPedidoCompra,
  type TipoDivergencia,
} from "@/lib/suprimentos-fluxo";
import {
  detalheDoPedido,
  editarPedido,
  listarPedidosCompra,
  mudarStatusPedido,
  resolverDivergencia,
  type DetalhePedidoCompra,
  type PedidoCompra,
} from "@/lib/pedidos-store";

type Filtro = "receber" | "atrasados" | "divergencias" | "todos";

export const Route = createFileRoute("/suprimentos/pedidos")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { oc?: string | undefined; receber?: boolean | undefined } => ({
    ...(typeof s["oc"] === "string" ? { oc: s["oc"] } : {}),
    ...(s["receber"] === true || s["receber"] === "1" || s["receber"] === 1
      ? { receber: true }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Pedidos de compra — CheckObra" },
      {
        name: "description",
        content: "Pedidos de compra ao fornecedor, entrega prevista e recebimento na obra.",
      },
    ],
  }),
  component: TelaPedidos,
});

const ROTULO_FILTRO: Record<Filtro, string> = {
  receber: "A receber",
  atrasados: "Entrega atrasada",
  divergencias: "Com divergência",
  todos: "Todos",
};

function TelaPedidos() {
  const { oc, receber } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const { lista: obrasLista, atual } = useEmpreendimentos();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const podeReceber =
    liberado("estoque") &&
    ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(perfil.papel);
  const [lista, setLista] = useState<PedidoCompra[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("receber");
  const [fObra, setFObra] = useState("");
  const [fForn, setFForn] = useState("");
  const [busca, setBusca] = useState("");
  const [lendo, setLendo] = useState(false);
  const [avulso, setAvulso] = useState(false);
  const [limite, setLimite] = useState(2000);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const obras = useMemo(
    () => (obrasLista ?? []).map((e) => ({ id: e.id, nome: e.nome })),
    [obrasLista],
  );
  const nomeObra = useMemo(() => new Map(obras.map((o) => [o.id, o.nome])), [obras]);

  const recarregar = useCallback(async () => {
    try {
      setLista(await listarPedidosCompra());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os pedidos.");
    }
  }, []);
  useEffect(() => {
    void recarregar();
    lerConfigSup()
      .then((c) => setLimite(Number(c.limite_pedido_avulso)))
      .catch(() => undefined);
  }, [recarregar]);

  const conta = useMemo(() => {
    const l = lista ?? [];
    return {
      receber: l.filter((o) => pedidoAReceber(o.status)).length,
      atrasados: l.filter((o) => pedidoAtrasado(o, hoje)).length,
      divergencias: l.filter((o) => o.divergencias_abertas > 0).length,
      todos: l.length,
    };
  }, [lista, hoje]);
  const fornecedores = useMemo(
    () => [...new Set((lista ?? []).map((o) => o.fornecedor))].sort(),
    [lista],
  );
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (lista ?? []).filter(
      (o) =>
        (filtro === "todos" ||
          (filtro === "receber" && pedidoAReceber(o.status)) ||
          (filtro === "atrasados" && pedidoAtrasado(o, hoje)) ||
          (filtro === "divergencias" && o.divergencias_abertas > 0)) &&
        (!fObra || o.empreendimento_id === fObra) &&
        (!fForn || o.fornecedor === fForn) &&
        (!q ||
          `${numeroOc(o.numero)} ${o.fornecedor} ${o.itens.map((i) => i.descricao).join(" ")}`
            .toLowerCase()
            .includes(q)),
    );
  }, [lista, filtro, fObra, fForn, busca, hoje]);
  const aberto = oc ? lista?.find((o) => o.id === oc) : undefined;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-6">
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <AbasSuprimentos />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-lg font-extrabold text-obra-grafite">
            Pedidos de compra
          </h2>
          {podeReceber && (
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3"
              onClick={() => setLendo(true)}
            >
              <QrCode className="h-5 w-5" aria-hidden /> Ler QR do pedido
            </button>
          )}
          {gestor && (
            <button
              type="button"
              className="obra-btn min-h-12 px-4"
              disabled={!obras.length}
              onClick={() => setAvulso(true)}
            >
              <Plus className="h-5 w-5" aria-hidden /> Pedido avulso
            </button>
          )}
        </div>
        <p className="text-xs text-obra-suave">
          Os pedidos nascem da cotação aprovada (“Gerar pedido de compra”). A mão de obra vira
          contrato em Custo › Contratos.
        </p>
        <div
          role="group"
          aria-label="Situação"
          className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1"
        >
          {(Object.keys(ROTULO_FILTRO) as Filtro[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => setFiltro(f)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold whitespace-nowrap ${
                filtro === f
                  ? "border-obra-laranja bg-obra-laranja text-obra-grafite"
                  : "border-obra-borda bg-obra-card text-obra-suave"
              }`}
            >
              {ROTULO_FILTRO[f]} ({conta[f]})
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
          {fornecedores.length > 1 && (
            <select
              aria-label="Fornecedor"
              className="field w-full text-sm font-semibold"
              value={fForn}
              onChange={(e) => setFForn(e.target.value)}
            >
              <option value="">Todos os fornecedores</option>
              {fornecedores.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}
          <label className="relative block">
            <span className="sr-only">Buscar</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="field w-full pl-9 text-sm"
              placeholder="Número, fornecedor ou item"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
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
      </div>

      <section className="mt-3 space-y-2" aria-label="Pedidos">
        {lista === null ? (
          <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
        ) : !visiveis.length ? (
          <p className="obra-card p-4 text-sm text-obra-suave">
            Nenhum pedido {filtro === "todos" ? "" : `em “${ROTULO_FILTRO[filtro]}”`}.
          </p>
        ) : (
          <ul className="space-y-2">
            {visiveis.map((o) => {
              const pedida = o.itens.reduce((s, i) => s + i.quantidade, 0);
              const recebida = o.itens.reduce(
                (s, i) => s + Math.min(i.quantidade, i.quantidade_recebida),
                0,
              );
              const atrasado = pedidoAtrasado(o, hoje);
              const st = o.status as StatusPedidoCompra;
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    className="obra-card block w-full space-y-1.5 p-3 text-left hover:border-obra-laranja"
                    onClick={() => void navigate({ search: { oc: o.id } })}
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-obra-suave">
                      <span>{numeroOc(o.numero)}</span>
                      {obras.length > 1 && <span>· {nomeObra.get(o.empreendimento_id) ?? ""}</span>}
                      {o.avulso && <span>· avulso</span>}
                      <span className="ml-auto flex flex-wrap gap-1">
                        {atrasado && <Etiqueta tom="nc">Entrega atrasada</Etiqueta>}
                        {o.divergencias_abertas > 0 && (
                          <Etiqueta tom="nc">
                            {o.divergencias_abertas} divergência
                            {o.divergencias_abertas > 1 ? "s" : ""}
                          </Etiqueta>
                        )}
                        <Etiqueta tom={TOM_STATUS_OC[st] ?? "aberta"}>
                          {ROTULO_STATUS_OC[st] ?? o.status}
                        </Etiqueta>
                      </span>
                    </span>
                    <span className="block text-sm font-bold text-obra-grafite">
                      {o.fornecedor}
                    </span>
                    <span className="block truncate text-xs text-obra-suave">
                      {o.itens.map((i) => i.descricao).join(" · ")}
                    </span>
                    <span className="flex flex-wrap gap-x-3 text-[11px] font-semibold text-obra-suave">
                      <span>{reais(o.valor_total)}</span>
                      {o.data_entrega_prevista && (
                        <span className={atrasado ? "text-obra-nc" : ""}>
                          Entrega: {dataCurta(o.data_entrega_prevista)}
                        </span>
                      )}
                      {pedida > 0 && <span>Recebido {Math.round((recebida / pedida) * 100)}%</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {aberto && (
        <DetalheOc
          key={aberto.id}
          oc={aberto}
          obra={nomeObra.get(aberto.empreendimento_id) ?? ""}
          gestor={gestor}
          podeReceber={podeReceber}
          receberAoAbrir={!!receber}
          onFechar={() => void navigate({ search: {} })}
          onMudou={async (msg) => {
            if (msg) setAviso(msg);
            await recarregar();
          }}
        />
      )}
      {oc && lista && !aberto && (
        <p role="alert" className="obra-alerta-erro mt-3">
          Pedido não encontrado ou sem acesso.
        </p>
      )}
      {lendo && (
        <LeitorCodigo
          onFechar={() => setLendo(false)}
          onLer={(c) => {
            setLendo(false);
            const id = pedidoDoQr(c);
            if (!id) return setErro("Esse código não é de um pedido de compra do CheckObra.");
            setErro("");
            void navigate({ search: { oc: id, receber: true } });
          }}
        />
      )}
      {avulso && (
        <PedidoAvulso
          obras={obras}
          obraInicial={atual?.id ?? obras[0]?.id ?? ""}
          limite={limite}
          onFechar={() => setAvulso(false)}
          onCriado={(id, msg) => {
            setAvulso(false);
            setAviso(msg);
            void recarregar().then(() => navigate({ search: { oc: id } }));
          }}
        />
      )}
    </main>
  );
}

function DetalheOc({
  oc,
  obra,
  gestor,
  podeReceber,
  receberAoAbrir,
  onFechar,
  onMudou,
}: {
  oc: PedidoCompra;
  obra: string;
  gestor: boolean;
  podeReceber: boolean;
  receberAoAbrir: boolean;
  onFechar: () => void;
  onMudou: (msg: string) => Promise<void>;
}) {
  const perfil = usePerfil();
  const [det, setDet] = useState<DetalhePedidoCompra | null>(null);
  const [receber, setReceber] = useState(receberAoAbrir && pedidoAReceber(oc.status));
  const [cancelar, setCancelar] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [entrega, setEntrega] = useState(oc.data_entrega_prevista ?? "");
  const [local, setLocal] = useState(oc.local_entrega);
  const [pagamento, setPagamento] = useState(oc.condicao_pagamento);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(
    () =>
      detalheDoPedido(oc)
        .then(setDet)
        .catch(() => setErro("Não foi possível carregar o detalhe do pedido.")),
    [oc],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  const st = oc.status as StatusPedidoCompra;
  const aberto = !["entregue", "cancelado"].includes(oc.status);
  const fazer = async (f: () => Promise<unknown>, msg: string) => {
    setOcupado(true);
    setErro("");
    try {
      await f();
      await onMudou(msg);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };
  const salvarCampos = () => {
    const campos: Parameters<typeof editarPedido>[1] = {};
    if ((oc.data_entrega_prevista ?? "") !== entrega)
      campos.data_entrega_prevista = entrega || null;
    if (oc.local_entrega !== local) campos.local_entrega = local;
    if (oc.condicao_pagamento !== pagamento) campos.condicao_pagamento = pagamento;
    if (Object.keys(campos).length)
      void fazer(() => editarPedido(oc.id, campos), `${numeroOc(oc.numero)} atualizado.`);
  };
  const gerarPdf = async () => {
    const ex = await import("@/lib/cotacoes-exportar");
    return ex.pdfPedidoCompra(oc, {
      obra,
      empresa: perfil.empresaNome,
      fornecedor: det?.fornecedor ?? null,
      cotacao: det?.cotacao?.numero ?? null,
      requisicoes: (det?.requisicoes ?? []).map((r) => numeroSup(r.numero)),
      qr: qrDoPedido(oc.id),
    });
  };
  const pdf = async () => baixarArquivo(await gerarPdf(), `${numeroOc(oc.numero)}.pdf`);
  const enviar = () =>
    void fazer(
      async () => {
        const blob = await gerarPdf();
        const b64 = await new Promise<string>((ok, falha) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result).split(",")[1] ?? "");
          r.onerror = () => falha(new Error("Não foi possível preparar o PDF."));
          r.readAsDataURL(blob);
        });
        await enviarPedidoFornecedor(oc.id, b64);
      },
      `${numeroOc(oc.numero)} enviado ao fornecedor por e-mail.`,
    );
  const abrirFoto = (caminho: string) =>
    void urlArquivoEstoque(caminho)
      .then((u) => u && window.open(u, "_blank", "noopener"))
      .catch(() => setErro("Não foi possível abrir a foto."));

  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={numeroOc(oc.numero)}
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar o pedido"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[36rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-obra-suave">
            {numeroOc(oc.numero)} · {obra}
          </p>
          <Etiqueta tom={TOM_STATUS_OC[st] ?? "aberta"}>
            {ROTULO_STATUS_OC[st] ?? oc.status}
          </Etiqueta>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-5 p-4 pb-16">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-obra-grafite">{oc.fornecedor}</h2>
            {det?.fornecedor && (
              <p className="text-sm text-obra-suave">
                {[det.fornecedor.contato, det.fornecedor.telefone, det.fornecedor.email]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <p className="text-sm text-obra-suave">
              Emitido em {dataBr(oc.emitida_em.slice(0, 10))}
              {det?.cotacao && (
                <>
                  {" · "}
                  <Link
                    to="/suprimentos/cotacoes"
                    search={{ pedido: det.cotacao.id }}
                    className="obra-link"
                  >
                    cotação {numeroPedido(det.cotacao.numero)}
                  </Link>
                </>
              )}
              {oc.avulso && " · pedido avulso"}
            </p>
            {oc.avulso && oc.justificativa_avulso && (
              <p className="rounded-xl bg-obra-bege p-2 text-sm">
                <b>Emergência:</b> {oc.justificativa_avulso}
              </p>
            )}
            {oc.status === "cancelado" && oc.motivo_cancelamento && (
              <p className="rounded-xl bg-obra-nc-fundo p-2 text-sm text-obra-nc">
                <b>Cancelado:</b> {oc.motivo_cancelamento}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {podeReceber && pedidoAReceber(oc.status) && !receber && (
              <button
                type="button"
                className="obra-btn min-h-12 flex-1"
                onClick={() => setReceber(true)}
              >
                <PackageCheck className="h-5 w-5" aria-hidden /> Receber no estoque
              </button>
            )}
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3"
              onClick={() => void pdf()}
            >
              <FileText className="h-5 w-5" aria-hidden /> PDF
            </button>
            {gestor && aberto && (
              <button
                type="button"
                className="obra-btn-claro min-h-12 px-3"
                disabled={ocupado || !det}
                title={
                  det?.fornecedor?.email ? `Para ${det.fornecedor.email}` : "Fornecedor sem e-mail"
                }
                onClick={enviar}
              >
                <Mail className="h-5 w-5" aria-hidden /> Enviar ao fornecedor
              </button>
            )}
          </div>
          {receber && (
            <ReceberPedido
              oc={oc}
              onFechar={() => setReceber(false)}
              onRecebido={(msg) => {
                setReceber(false);
                void onMudou(msg).then(carregar);
              }}
            />
          )}

          <section className="space-y-2" aria-label="Itens">
            <h3 className="font-extrabold text-obra-grafite">Itens</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-sm">
                <thead className="text-xs text-obra-suave">
                  <tr>
                    <th className="py-1 pr-2">Item</th>
                    <th className="px-2 py-1 text-right">Pedida</th>
                    <th className="px-2 py-1 text-right">Recebida</th>
                    <th className="px-2 py-1 text-right">Pendente</th>
                    <th className="py-1 pl-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {oc.itens.map((i) => {
                    const pend = Math.max(0, r4(i.quantidade - i.quantidade_recebida));
                    return (
                      <tr key={i.id} className="border-t border-obra-borda">
                        <td className="py-2 pr-2">
                          <span className="block text-obra-grafite">{i.descricao}</span>
                          <span className="text-xs text-obra-suave">
                            {reais(i.valor_unitario)}/{i.unidade || "un"}
                            {i.marca ? ` · ${i.marca}` : ""}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                          {fmtQtd(i.quantidade)} {i.unidade}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                          {fmtQtd(i.quantidade_recebida)}
                        </td>
                        <td
                          className={`whitespace-nowrap px-2 py-2 text-right font-bold tabular-nums ${
                            pend > 0 ? "text-obra-laranja-texto" : "text-obra-ok"
                          }`}
                        >
                          {fmtQtd(pend)}
                        </td>
                        <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums">
                          {reais(Math.round(i.quantidade * i.valor_unitario * 100) / 100)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 text-sm sm:grid-cols-4">
              {oc.frete_valor > 0 && (
                <div>
                  <dt className="text-xs text-obra-suave">Frete ({oc.frete_tipo})</dt>
                  <dd>{reais(oc.frete_valor)}</dd>
                </div>
              )}
              {oc.impostos > 0 && (
                <div>
                  <dt className="text-xs text-obra-suave">Impostos</dt>
                  <dd>{reais(oc.impostos)}</dd>
                </div>
              )}
              {oc.desconto > 0 && (
                <div>
                  <dt className="text-xs text-obra-suave">Desconto</dt>
                  <dd>{reais(oc.desconto)}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-obra-suave">Total</dt>
                <dd className="font-extrabold">{reais(oc.valor_total)}</dd>
              </div>
            </dl>
          </section>

          <section className="space-y-2" aria-label="Entrega e condições">
            <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
              <Truck className="h-5 w-5" aria-hidden /> Entrega e condições
            </h3>
            {pedidoAtrasado(oc, hoje) && (
              <p className="flex items-center gap-2 rounded-xl bg-obra-nc-fundo p-2 text-sm font-bold text-obra-nc">
                <AlertTriangle className="h-4 w-4" aria-hidden /> Entrega atrasada (prevista para{" "}
                {dataBr(oc.data_entrega_prevista!)})
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="obra-label">
                Entrega prevista
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={entrega}
                  disabled={!gestor || !aberto}
                  onChange={(e) => setEntrega(e.target.value)}
                  onBlur={salvarCampos}
                />
              </label>
              <label className="obra-label">
                Pagamento
                <input
                  className="obra-input mt-1"
                  value={pagamento}
                  disabled={!gestor || !aberto}
                  onChange={(e) => setPagamento(e.target.value)}
                  onBlur={salvarCampos}
                />
              </label>
            </div>
            <label className="obra-label">
              Local de entrega
              <input
                className="obra-input mt-1"
                value={local}
                placeholder={obra}
                disabled={!gestor || !aberto}
                onChange={(e) => setLocal(e.target.value)}
                onBlur={salvarCampos}
              />
            </label>
          </section>

          {gestor && aberto && (
            <section className="space-y-2" aria-label="Situação do pedido">
              <h3 className="font-extrabold text-obra-grafite">Situação</h3>
              <div className="flex flex-wrap gap-2">
                {proximosStatusOc(oc.status).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    disabled={ocupado}
                    onClick={() =>
                      void fazer(
                        () => mudarStatusPedido(oc.id, s),
                        `${numeroOc(oc.numero)}: ${ROTULO_STATUS_OC[s].toLowerCase()}.`,
                      )
                    }
                  >
                    Marcar “{ROTULO_STATUS_OC[s]}”
                  </button>
                ))}
                {!oc.itens.some((i) => i.quantidade_recebida > 0) && !cancelar && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
                    onClick={() => setCancelar(true)}
                  >
                    Cancelar pedido
                  </button>
                )}
              </div>
              {cancelar && (
                <div className="space-y-2 rounded-xl border border-obra-borda p-3">
                  <label className="obra-label">
                    Motivo do cancelamento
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
                          () => mudarStatusPedido(oc.id, "cancelado", motivo),
                          `${numeroOc(oc.numero)} cancelado.`,
                        )
                      }
                    >
                      Confirmar cancelamento
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3"
                      onClick={() => setCancelar(false)}
                    >
                      Voltar
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {!!det?.requisicoes.length && (
            <section className="space-y-1" aria-label="Requisições atendidas">
              <h3 className="font-extrabold text-obra-grafite">Requisições atendidas</h3>
              <ul className="text-sm">
                {det.requisicoes.map((r) => (
                  <li key={r.id}>
                    <Link
                      to="/suprimentos/requisicoes"
                      search={{ req: r.id }}
                      className="obra-link inline-flex min-h-11 items-center"
                    >
                      {numeroSup(r.numero)} · {r.titulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!!det?.recebimentos.length && (
            <section className="space-y-2" aria-label="Recebimentos">
              <h3 className="font-extrabold text-obra-grafite">Recebimentos</h3>
              <ul className="space-y-2 text-sm">
                {det.recebimentos.map((r) => {
                  const divs = det.divergencias.filter((d) => d.recebimento_id === r.id);
                  return (
                    <li key={r.id} className="space-y-1 rounded-xl bg-obra-fundo p-2">
                      <p>
                        <b>{dataBr(r.data)}</b>
                        {r.nota_fiscal ? ` · NF ${r.nota_fiscal}` : ""}
                        {r.observacao ? ` · ${r.observacao}` : ""}
                        {r.foto_nf_path && (
                          <>
                            {" · "}
                            <button
                              type="button"
                              className="obra-link"
                              onClick={() => abrirFoto(r.foto_nf_path!)}
                            >
                              foto da NF
                            </button>
                          </>
                        )}
                      </p>
                      {divs.map((d) => {
                        const item = oc.itens.find((i) => i.id === d.oc_item_id);
                        return (
                          <p
                            key={d.id}
                            className={`flex flex-wrap items-center gap-2 ${d.resolvida ? "text-obra-suave line-through" : "text-obra-nc"}`}
                          >
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                            <span className="min-w-0 flex-1">
                              {ROTULO_DIVERGENCIA[d.tipo as TipoDivergencia] ?? d.tipo}
                              {d.quantidade ? ` de ${fmtQtd(Number(d.quantidade))}` : ""} ·{" "}
                              {item?.descricao ?? ""}
                              {d.observacao ? ` — ${d.observacao}` : ""}
                            </span>
                            {gestor && !d.resolvida && (
                              <button
                                type="button"
                                className="obra-btn-claro min-h-11 px-3 text-xs no-underline"
                                disabled={ocupado}
                                onClick={() =>
                                  void fazer(
                                    () => resolverDivergencia(d.id),
                                    "Divergência marcada como resolvida.",
                                  )
                                }
                              >
                                Resolvida
                              </button>
                            )}
                          </p>
                        );
                      })}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
