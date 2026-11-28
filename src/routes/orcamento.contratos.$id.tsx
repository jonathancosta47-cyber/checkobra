import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, Plus, Search, Trash2, X } from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import {
  aplicarAditivo,
  apagarAditivo,
  apagarContrato,
  atualizarContrato,
  contratadosDoOrcamento,
  criarAditivo,
  lerContrato,
  mudarStatusContrato,
  removerItemContrato,
  removerLinhaAditivo,
  salvarItemContrato,
  salvarLinhaAditivo,
} from "@/lib/contratos-store";
import {
  itensAcimaDoOrcado,
  previaDoAditivo,
  proximoNumeroAditivo,
  quantidadeSugerida,
  ROTULO_STATUS_CONTRATO,
  saldoDosItens,
  TOM_STATUS_CONTRATO,
  valorDoContrato,
  valorDoItem,
  valorOrcadoDosItens,
  type Aditivo,
  type Contrato,
  type ItemContrato,
  type ItemOrcado,
  type LinhaAditivo,
  type StatusContrato,
} from "@/lib/contratos";
import { lerOrcamento } from "@/lib/orcamento-store";
import { calcularOrcamento, todasAsLinhas, type No, type Orcamento } from "@/lib/orcamento";
import { lerNumero, normalizar } from "@/lib/importar-cronograma";
import { percentual, quantidade, reais } from "@/lib/moeda";
import { dataBr, hojeLocal } from "@/lib/last-planner";

export const Route = createFileRoute("/orcamento/contratos/$id")({
  head: () => ({ meta: [{ title: "Contrato — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="Os contratos são acessados pelo admin da empresa ou por um engenheiro.">
          <TelaContrato key={id} id={id} />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

interface Dados {
  contrato: Contrato;
  empreiteiro: string;
  itens: ItemContrato[];
  aditivos: Aditivo[];
  linhas: LinhaAditivo[];
  orcamento: Orcamento;
  nos: Map<string, No>; // itens do orçamento (número, descrição, unidade, custo)
  folhas: No[];
  contratados: Awaited<ReturnType<typeof contratadosDoOrcamento>>;
}

// "+R$ 1,00" / "−R$ 1,00" (o sinal antes do R$)
const comSinal = (v: bigint) => `${v > 0n ? "+" : v < 0n ? "−" : ""}${reais(v < 0n ? -v : v)}`;

const numeroBr = (v: string) => {
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? null : n;
};

function TelaContrato({ id }: { id: string }) {
  const navigate = useNavigate();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [carregado, setCarregado] = useState(false);
  const [confirmar, setConfirmar] = useState<StatusContrato | null>(null);
  const [incluindo, setIncluindo] = useState(false);
  const [editando, setEditando] = useState(false);

  const recarregar = useCallback(async () => {
    try {
      const c = await lerContrato(id);
      if (!c) {
        setErro("Contrato não encontrado.");
        return;
      }
      const [o, contratados] = await Promise.all([
        lerOrcamento(c.contrato.orcamento_id),
        contratadosDoOrcamento(c.contrato.orcamento_id),
      ]);
      if (!o) throw new Error();
      const { raiz, porId } = calcularOrcamento(o.itens, Number(o.orcamento.bdi_percentual));
      const folhas = todasAsLinhas(raiz).filter((n) => n.item.tipo === "item" && !n.filhos.length);
      setDados({ ...c, orcamento: o.orcamento, nos: porId, folhas, contratados });
    } catch {
      setErro("Não foi possível carregar o contrato. Verifique a internet.");
    } finally {
      setCarregado(true);
    }
  }, [id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const executar = async (rotulo: string, fn: () => Promise<void>, falha: string) => {
    setOcupado(rotulo);
    setErro("");
    setAviso("");
    try {
      await fn();
    } catch (e) {
      setErro(
        e instanceof Error && /aditivo|rascunho|status|item/i.test(e.message) ? e.message : falha,
      );
    } finally {
      setOcupado("");
    }
  };

  const calc = useMemo(() => {
    if (!dados) return null;
    const orcados: ItemOrcado[] = dados.folhas.map((n) => ({
      id: n.item.id,
      quantidade: Number(n.item.quantidade),
      custo_unitario: Number(n.item.custo_unitario),
    }));
    const mapaOrcados = new Map(orcados.map((o) => [o.id, o]));
    const saldos = saldoDosItens(orcados, dados.contratados, dados.contrato.id);
    const valor = valorDoContrato(dados.itens);
    const orcado = valorOrcadoDosItens(dados.itens, mapaOrcados);
    return { saldos, valor, orcado, acima: new Set(itensAcimaDoOrcado(saldos)) };
  }, [dados]);

  if (!carregado) return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  if (!dados || !calc)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro || "Contrato não encontrado."}
      </p>
    );

  const c = dados.contrato;
  const status = c.status as StatusContrato;
  const rascunho = status === "rascunho";
  const diferenca = calc.valor - calc.orcado;
  const noDe = (itemId: string) => dados.nos.get(itemId);

  const CONSEQUENCIA: Record<StatusContrato, string[]> = {
    vigente: [
      "Os itens, as quantidades e os preços ficam travados; para mudar, use um aditivo.",
      "O contrato passa a valer para as medições (fase 3).",
    ],
    encerrado: [
      "O contrato termina: não aceita mais aditivos.",
      "Continua guardado para consulta.",
    ],
    cancelado: [
      "O contrato deixa de valer e sai do saldo dos itens do orçamento.",
      "Não dá para reativar depois.",
    ],
    rascunho: [],
  };

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold text-obra-grafite">{c.numero}</span>
              <Etiqueta tom={TOM_STATUS_CONTRATO[status]}>
                {ROTULO_STATUS_CONTRATO[status]}
              </Etiqueta>
            </p>
            <p className="font-bold text-obra-grafite">{dados.empreiteiro}</p>
            <p className="text-sm text-obra-suave">{c.objeto}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-obra-suave">Valor contratado</p>
            <p className="text-xl font-extrabold text-obra-grafite tabular-nums">
              {reais(calc.valor)}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <Info rotulo="Orçamento" valor={`${dados.orcamento.nome} v${dados.orcamento.versao}`} />
          <Info rotulo="Retenção" valor={percentual(Number(c.retencao_percentual))} />
          <Info rotulo="Período" valor={`${dataBr(c.inicio)} a ${dataBr(c.termino)}`} />
          <Info
            rotulo="Contratado × orçado"
            valor={comSinal(diferenca)}
            detalhe={`orçado ${reais(calc.orcado)} (custo)`}
            destaque={diferenca > 0n}
          />
        </dl>
        {rascunho && !editando && (
          <button type="button" className="obra-link text-sm" onClick={() => setEditando(true)}>
            Editar dados do contrato
          </button>
        )}
        {rascunho && editando && (
          <EditarDados
            contrato={c}
            onCancelar={() => setEditando(false)}
            onSalvar={(campos) =>
              executar(
                "Salvando…",
                async () => {
                  const novo = await atualizarContrato(c.id, campos);
                  setDados({ ...dados, contrato: novo });
                  setEditando(false);
                },
                "Não foi possível salvar.",
              )
            }
          />
        )}
        <div className="flex flex-wrap gap-2">
          {rascunho && (
            <button
              type="button"
              className="obra-btn text-sm"
              onClick={() => setConfirmar("vigente")}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Ativar contrato
            </button>
          )}
          {status === "vigente" && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() => setConfirmar("encerrado")}
            >
              Encerrar
            </button>
          )}
          {(rascunho || status === "vigente") && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() => setConfirmar("cancelado")}
            >
              Cancelar contrato
            </button>
          )}
          {rascunho && (
            <button
              type="button"
              className="obra-btn-claro text-sm text-obra-nc"
              onClick={() => {
                if (!window.confirm(`Apagar o rascunho ${c.numero}?`)) return;
                void executar(
                  "Apagando…",
                  async () => {
                    await apagarContrato(c.id);
                    void navigate({ to: "/orcamento" });
                  },
                  "Não foi possível apagar.",
                );
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Apagar rascunho
            </button>
          )}
        </div>
        {confirmar && (
          <div
            role="alertdialog"
            aria-labelledby="titulo-status"
            className="space-y-2 rounded-2xl border-2 border-obra-laranja bg-obra-bege p-3 text-sm"
          >
            <p id="titulo-status" className="font-extrabold text-obra-grafite">
              {confirmar === "vigente"
                ? "Ativar"
                : confirmar === "encerrado"
                  ? "Encerrar"
                  : "Cancelar"}{" "}
              o contrato {c.numero}?
            </p>
            <ul className="list-disc space-y-0.5 pl-5">
              {CONSEQUENCIA[confirmar].map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {confirmar === "vigente" && calc.acima.size > 0 && (
              <p className="font-bold text-obra-nc">
                Atenção: {calc.acima.size} {calc.acima.size === 1 ? "item passa" : "itens passam"}{" "}
                da quantidade orçada somando os contratos.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setConfirmar(null)}
              >
                Voltar
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!!ocupado}
                onClick={() =>
                  void executar(
                    "Salvando…",
                    async () => {
                      const novo = await mudarStatusContrato(c.id, confirmar);
                      setDados({ ...dados, contrato: novo });
                      setConfirmar(null);
                      setAviso(`Contrato ${ROTULO_STATUS_CONTRATO[confirmar].toLowerCase()}.`);
                    },
                    "Não foi possível mudar o status.",
                  )
                }
              >
                Confirmar
              </button>
            </div>
          </div>
        )}
        {ocupado && (
          <p role="status" className="obra-aviso">
            {ocupado}
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {aviso && <p className="obra-aviso">{aviso}</p>}
      </section>

      <section className="space-y-2" aria-label="Itens do contrato">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-extrabold text-obra-grafite">
            Itens ({dados.itens.filter((i) => Number(i.quantidade) > 0).length})
          </h2>
          {rascunho && !incluindo && (
            <button type="button" className="obra-btn text-sm" onClick={() => setIncluindo(true)}>
              <Plus className="h-4 w-4" aria-hidden /> Incluir itens do orçamento
            </button>
          )}
        </div>
        {rascunho && incluindo && (
          <SeletorItens
            folhas={dados.folhas}
            jaIncluidos={new Set(dados.itens.map((i) => i.orcamento_item_id))}
            saldos={calc.saldos}
            onFechar={() => setIncluindo(false)}
            onIncluir={(n) =>
              executar(
                "Incluindo…",
                async () => {
                  const item = await salvarItemContrato(
                    c.id,
                    n.item.id,
                    quantidadeSugerida(calc.saldos.get(n.item.id)),
                    Number(n.item.custo_unitario),
                  );
                  setDados((d) =>
                    d
                      ? {
                          ...d,
                          itens: [...d.itens, item],
                          contratados: [
                            ...d.contratados,
                            { ...item, status: d.contrato.status, numero: d.contrato.numero },
                          ],
                        }
                      : d,
                  );
                },
                "Não foi possível incluir o item.",
              )
            }
          />
        )}
        {dados.itens.length === 0 ? (
          <p className="obra-card p-5 text-center text-sm text-obra-suave">
            {rascunho
              ? "Nenhum item ainda. Inclua os itens do orçamento que este empreiteiro vai executar."
              : "Contrato sem itens."}
          </p>
        ) : (
          <ul className="space-y-2">
            {dados.itens.map((i) => {
              const n = noDe(i.orcamento_item_id);
              const s = calc.saldos.get(i.orcamento_item_id);
              const acima = calc.acima.has(i.orcamento_item_id);
              return (
                <li
                  key={i.id}
                  className={`obra-card space-y-2 p-3 ${Number(i.quantidade) === 0 ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-obra-suave">
                        {n?.numero}{" "}
                        {n?.item.codigo && <span className="font-mono">{n.item.codigo}</span>}
                      </p>
                      <p className="text-sm font-bold text-obra-grafite">
                        {n?.item.descricao ?? "Item do orçamento"}
                      </p>
                    </div>
                    <p className="shrink-0 text-right font-extrabold text-obra-grafite tabular-nums">
                      {reais(valorDoItem(i))}
                    </p>
                  </div>
                  {rascunho ? (
                    <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                      <CampoNumero
                        rotulo={`Quantidade (${n?.item.unidade ?? ""})`}
                        valor={Number(i.quantidade)}
                        casas={7}
                        onSalvar={(q) =>
                          executar(
                            "Salvando…",
                            async () => {
                              const novo = await salvarItemContrato(
                                c.id,
                                i.orcamento_item_id,
                                q,
                                Number(i.preco_unitario),
                              );
                              setDados((d) => (d ? atualizarItem(d, novo) : d));
                            },
                            "Não foi possível salvar.",
                          )
                        }
                      />
                      <CampoNumero
                        rotulo="Preço unit. (R$)"
                        valor={Number(i.preco_unitario)}
                        casas={2}
                        onSalvar={(p) =>
                          executar(
                            "Salvando…",
                            async () => {
                              const novo = await salvarItemContrato(
                                c.id,
                                i.orcamento_item_id,
                                Number(i.quantidade),
                                p,
                              );
                              setDados((d) => (d ? atualizarItem(d, novo) : d));
                            },
                            "Não foi possível salvar.",
                          )
                        }
                      />
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label={`Tirar ${n?.item.descricao ?? "item"} do contrato`}
                        onClick={() =>
                          void executar(
                            "Removendo…",
                            async () => {
                              await removerItemContrato(i.id);
                              setDados((d) =>
                                d
                                  ? {
                                      ...d,
                                      itens: d.itens.filter((x) => x.id !== i.id),
                                      contratados: d.contratados.filter((x) => x.id !== i.id),
                                    }
                                  : d,
                              );
                            },
                            "Não foi possível remover.",
                          )
                        }
                      >
                        <Trash2 className="h-5 w-5" aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-obra-suave">
                      {quantidade(Number(i.quantidade), 4)} {n?.item.unidade} ×{" "}
                      {reais(Number(i.preco_unitario))}
                    </p>
                  )}
                  {n && s && (
                    <p
                      className={`text-xs ${acima ? "font-bold text-obra-nc" : "text-obra-suave"}`}
                    >
                      {acima && <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />}
                      Orçado {quantidade(Number(s.orcado) / 1e7, 4)} {n.item.unidade} a{" "}
                      {reais(Number(n.item.custo_unitario))}
                      {s.outros > 0n &&
                        ` · em outros contratos ${quantidade(Number(s.outros) / 1e7, 4)}`}{" "}
                      · saldo {quantidade(Number(s.saldo) / 1e7, 4)}
                      {acima && " (passou do orçado)"}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {status !== "rascunho" && (
        <Aditivos
          dados={dados}
          podeCriar={status === "vigente"}
          onMudou={recarregar}
          executar={executar}
        />
      )}

      <p className="text-center text-xs text-obra-suave">
        <Link to="/orcamento" className="obra-link">
          Voltar para Orçamento e Medições
        </Link>
      </p>
    </div>
  );
}

const atualizarItem = (d: Dados, novo: ItemContrato): Dados => ({
  ...d,
  itens: d.itens.map((x) => (x.id === novo.id ? novo : x)),
  contratados: d.contratados.map((x) => (x.id === novo.id ? { ...x, ...novo } : x)),
});

function Info({
  rotulo,
  valor,
  detalhe,
  destaque,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string;
  destaque?: boolean;
}) {
  return (
    <div className="rounded-2xl bg-obra-fundo p-2">
      <dt className="text-xs font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`font-extrabold break-words ${destaque ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
      {detalhe && <dd className="text-xs text-obra-suave">{detalhe}</dd>}
    </div>
  );
}

function CampoNumero({
  rotulo,
  valor,
  casas,
  onSalvar,
}: {
  rotulo: string;
  valor: number;
  casas: number;
  onSalvar: (v: number) => void;
}) {
  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { maximumFractionDigits: casas, useGrouping: false });
  const [t, setT] = useState(fmt(valor));
  const [erro, setErro] = useState(false);
  useEffect(() => setT(fmt(valor)), [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="block">
      <span className="obra-label">{rotulo}</span>
      <input
        className={`obra-input text-right tabular-nums ${erro ? "border-obra-nc" : ""}`}
        inputMode="decimal"
        value={t}
        aria-invalid={erro || undefined}
        onChange={(e) => setT(e.target.value)}
        onBlur={() => {
          const n = numeroBr(t);
          if (n === null || n < 0) return setErro(true);
          setErro(false);
          const r = Math.round(n * 10 ** casas) / 10 ** casas;
          if (r !== valor) onSalvar(r);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

function EditarDados({
  contrato,
  onCancelar,
  onSalvar,
}: {
  contrato: Contrato;
  onCancelar: () => void;
  onSalvar: (campos: Partial<Contrato>) => void;
}) {
  const [d, setD] = useState({
    numero: contrato.numero,
    objeto: contrato.objeto,
    retencao: String(contrato.retencao_percentual).replace(".", ","),
    inicio: contrato.inicio ?? "",
    termino: contrato.termino ?? "",
  });
  const [erro, setErro] = useState("");
  return (
    <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Número</span>
          <input
            className="obra-input"
            value={d.numero}
            onChange={(e) => setD({ ...d, numero: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Retenção (%)</span>
          <input
            className="obra-input"
            inputMode="decimal"
            value={d.retencao}
            onChange={(e) => setD({ ...d, retencao: e.target.value })}
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Objeto</span>
        <input
          className="obra-input"
          value={d.objeto}
          onChange={(e) => setD({ ...d, objeto: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Início</span>
          <input
            type="date"
            className="obra-input"
            value={d.inicio}
            onChange={(e) => setD({ ...d, inicio: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Término</span>
          <input
            type="date"
            className="obra-input"
            value={d.termino}
            onChange={(e) => setD({ ...d, termino: e.target.value })}
          />
        </label>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro text-sm" onClick={onCancelar}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn text-sm"
          onClick={() => {
            const r = numeroBr(d.retencao);
            if (!d.numero.trim() || !d.objeto.trim())
              return setErro("Informe o número e o objeto.");
            if (r === null || r < 0 || r > 100)
              return setErro("Retenção precisa estar entre 0% e 100%.");
            if (d.inicio && d.termino && d.termino < d.inicio)
              return setErro("O término não pode ser antes do início.");
            onSalvar({
              numero: d.numero.trim(),
              objeto: d.objeto.trim(),
              retencao_percentual: r,
              inicio: d.inicio || null,
              termino: d.termino || null,
            });
          }}
        >
          Salvar
        </button>
      </div>
    </div>
  );
}

// Itens do orçamento para incluir no contrato (com saldo entre os contratos).
function SeletorItens({
  folhas,
  jaIncluidos,
  saldos,
  onFechar,
  onIncluir,
}: {
  folhas: No[];
  jaIncluidos: Set<string>;
  saldos: ReturnType<typeof saldoDosItens>;
  onFechar: () => void;
  onIncluir: (n: No) => void;
}) {
  const [q, setQ] = useState("");
  const termo = normalizar(q);
  const lista = folhas.filter(
    (n) => !termo || normalizar(`${n.numero} ${n.item.codigo} ${n.item.descricao}`).includes(termo),
  );
  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-3"
      aria-label="Incluir itens do orçamento"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">Itens do orçamento</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <label className="relative block">
        <span className="sr-only">Buscar item</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-obra-suave"
          aria-hidden
        />
        <input
          className="obra-input pl-9"
          placeholder="Número, código ou descrição"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <p className="text-xs text-obra-suave">
        Ao incluir, a quantidade sugerida é o saldo (o que ainda não foi contratado) e o preço
        sugerido é o custo unitário do orçamento. Dá para mudar os dois depois.
      </p>
      <ul className="max-h-96 divide-y divide-obra-borda overflow-y-auto rounded-2xl border border-obra-borda">
        {lista.length === 0 && (
          <li className="p-3 text-center text-sm text-obra-suave">Nenhum item.</li>
        )}
        {lista.map((n) => {
          const s = saldos.get(n.item.id);
          const incluido = jaIncluidos.has(n.item.id);
          return (
            <li key={n.item.id} className="flex items-center gap-2 p-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-obra-suave">
                  {n.numero} {n.item.codigo && <span className="font-mono">{n.item.codigo}</span>}
                </p>
                <p className="text-sm font-bold text-obra-grafite">{n.item.descricao}</p>
                {s && (
                  <p
                    className={`text-xs ${s.saldo <= 0n ? "font-bold text-obra-nc" : "text-obra-suave"}`}
                  >
                    Saldo {quantidade(Number(s.saldo) / 1e7, 4)} de{" "}
                    {quantidade(Number(s.orcado) / 1e7, 4)} {n.item.unidade}
                  </p>
                )}
              </div>
              <button
                type="button"
                className={
                  incluido ? "obra-btn-claro shrink-0 text-sm" : "obra-btn shrink-0 text-sm"
                }
                disabled={incluido}
                onClick={() => onIncluir(n)}
              >
                {incluido ? "Incluído" : "Incluir"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Aditivos({
  dados,
  podeCriar,
  onMudou,
  executar,
}: {
  dados: Dados;
  podeCriar: boolean;
  onMudou: () => Promise<void>;
  executar: (rotulo: string, fn: () => Promise<void>, falha: string) => Promise<void>;
}) {
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState({ motivo: "", data: hojeLocal(), novoTermino: "" });
  const rascunho = dados.aditivos.find((a) => a.status === "rascunho");

  return (
    <section className="space-y-2" aria-label="Aditivos">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold text-obra-grafite">Aditivos ({dados.aditivos.length})</h2>
        {podeCriar && !rascunho && !novo && (
          <button type="button" className="obra-btn-claro text-sm" onClick={() => setNovo(true)}>
            <FilePlus2 className="h-4 w-4" aria-hidden /> Novo aditivo
          </button>
        )}
      </div>
      {podeCriar && !rascunho && novo && (
        <div className="obra-card space-y-2 border-2 border-obra-laranja p-3">
          <label className="block">
            <span className="obra-label">Motivo *</span>
            <input
              className="obra-input"
              placeholder="Ex.: acréscimo de área no térreo"
              value={form.motivo}
              onChange={(e) => setForm({ ...form, motivo: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">Data</span>
              <input
                type="date"
                className="obra-input"
                value={form.data}
                onChange={(e) => setForm({ ...form, data: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="obra-label">Novo término (opcional)</span>
              <input
                type="date"
                className="obra-input"
                value={form.novoTermino}
                onChange={(e) => setForm({ ...form, novoTermino: e.target.value })}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro text-sm" onClick={() => setNovo(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!form.motivo.trim()}
              onClick={() =>
                void executar(
                  "Criando aditivo…",
                  async () => {
                    await criarAditivo({
                      contratoId: dados.contrato.id,
                      numero: proximoNumeroAditivo(dados.aditivos),
                      data: form.data,
                      motivo: form.motivo,
                      novoTermino: form.novoTermino || null,
                    });
                    setNovo(false);
                    setForm({ motivo: "", data: hojeLocal(), novoTermino: "" });
                    await onMudou();
                  },
                  "Não foi possível criar o aditivo.",
                )
              }
            >
              Criar aditivo
            </button>
          </div>
        </div>
      )}
      {dados.aditivos.length === 0 && !novo ? (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">
          {podeCriar
            ? "Nenhum aditivo. Use um aditivo para mudar quantidades, preços, incluir itens ou prorrogar o prazo."
            : "Nenhum aditivo."}
        </p>
      ) : (
        <ul className="space-y-2">
          {[...dados.aditivos].reverse().map((a) => (
            <li key={a.id}>
              <CartaoAditivo aditivo={a} dados={dados} onMudou={onMudou} executar={executar} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CartaoAditivo({
  aditivo: a,
  dados,
  onMudou,
  executar,
}: {
  aditivo: Aditivo;
  dados: Dados;
  onMudou: () => Promise<void>;
  executar: (rotulo: string, fn: () => Promise<void>, falha: string) => Promise<void>;
}) {
  const aplicado = a.status === "aplicado";
  const linhas = dados.linhas.filter((l) => l.aditivo_id === a.id);
  const previa = previaDoAditivo(dados.itens, linhas, aplicado);
  const [incluir, setIncluir] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const noDe = (id: string) => dados.nos.get(id);
  const itensDoContrato = new Map(dados.itens.map((i) => [i.orcamento_item_id, i]));

  return (
    <div className={`obra-card space-y-2 p-3 ${aplicado ? "" : "border-2 border-obra-laranja"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2">
            <span className="font-extrabold text-obra-grafite">Aditivo {a.numero}</span>
            <Etiqueta tom={aplicado ? "ok" : "aberta"}>
              {aplicado ? "Aplicado" : "Rascunho"}
            </Etiqueta>
          </p>
          <p className="text-sm text-obra-grafite">{a.motivo}</p>
          <p className="text-xs text-obra-suave">
            {dataBr(a.data)}
            {a.novo_termino && ` · novo término ${dataBr(a.novo_termino)}`}
            {aplicado && a.aplicado_em && ` · aplicado em ${dataBr(a.aplicado_em.slice(0, 10))}`}
          </p>
        </div>
        <p
          className={`text-right font-extrabold tabular-nums ${previa.diferenca > 0n ? "text-obra-nc" : "text-obra-grafite"}`}
        >
          {comSinal(previa.diferenca)}
        </p>
      </div>
      {linhas.length > 0 && (
        <ul className="divide-y divide-obra-borda text-sm">
          {previa.linhas.map((p) => {
            const n = noDe(p.orcamento_item_id);
            const linha = linhas.find((l) => l.orcamento_item_id === p.orcamento_item_id)!;
            return (
              <li key={p.orcamento_item_id} className="space-y-1 py-2">
                <p className="font-bold text-obra-grafite">
                  {n?.numero} {n?.item.descricao}
                  {!p.antes && (
                    <span className="ml-1 text-xs font-extrabold text-obra-laranja-texto">
                      (novo no contrato)
                    </span>
                  )}
                </p>
                {aplicado ? (
                  <p className="text-xs text-obra-suave">
                    {p.antes
                      ? `${quantidade(p.antes.quantidade, 4)} × ${reais(p.antes.preco)}`
                      : "—"}{" "}
                    → {quantidade(p.depois.quantidade, 4)} × {reais(p.depois.preco)} (
                    {comSinal(p.diferenca)})
                  </p>
                ) : (
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <CampoNumero
                      rotulo={`Nova qtd. (${n?.item.unidade ?? ""})`}
                      valor={Number(linha.quantidade_nova)}
                      casas={7}
                      onSalvar={(q) =>
                        executar(
                          "Salvando…",
                          async () => {
                            await salvarLinhaAditivo(
                              a.id,
                              p.orcamento_item_id,
                              q,
                              Number(linha.preco_novo),
                            );
                            await onMudou();
                          },
                          "Não foi possível salvar.",
                        )
                      }
                    />
                    <CampoNumero
                      rotulo="Novo preço (R$)"
                      valor={Number(linha.preco_novo)}
                      casas={2}
                      onSalvar={(pr) =>
                        executar(
                          "Salvando…",
                          async () => {
                            await salvarLinhaAditivo(
                              a.id,
                              p.orcamento_item_id,
                              Number(linha.quantidade_nova),
                              pr,
                            );
                            await onMudou();
                          },
                          "Não foi possível salvar.",
                        )
                      }
                    />
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label="Tirar do aditivo"
                      onClick={() =>
                        void executar(
                          "Removendo…",
                          async () => {
                            await removerLinhaAditivo(linha.id);
                            await onMudou();
                          },
                          "Não foi possível remover.",
                        )
                      }
                    >
                      <Trash2 className="h-5 w-5" aria-hidden />
                    </button>
                    {p.antes && (
                      <p className="col-span-3 text-xs text-obra-suave">
                        Hoje: {quantidade(p.antes.quantidade, 4)} × {reais(p.antes.preco)}.
                        Quantidade 0 retira o item.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!aplicado && (
        <>
          {incluir ? (
            <SeletorItens
              folhas={dados.folhas}
              jaIncluidos={new Set(linhas.map((l) => l.orcamento_item_id))}
              saldos={saldoDosItens(
                dados.folhas.map((n) => ({
                  id: n.item.id,
                  quantidade: Number(n.item.quantidade),
                  custo_unitario: Number(n.item.custo_unitario),
                })),
                dados.contratados,
                dados.contrato.id,
              )}
              onFechar={() => setIncluir(false)}
              onIncluir={(n) =>
                void executar(
                  "Incluindo…",
                  async () => {
                    const atual = itensDoContrato.get(n.item.id);
                    await salvarLinhaAditivo(
                      a.id,
                      n.item.id,
                      atual ? Number(atual.quantidade) : Number(n.item.quantidade),
                      atual ? Number(atual.preco_unitario) : Number(n.item.custo_unitario),
                    );
                    await onMudou();
                  },
                  "Não foi possível incluir.",
                )
              }
            />
          ) : (
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              onClick={() => setIncluir(true)}
            >
              <Plus className="h-4 w-4" aria-hidden /> Incluir item no aditivo
            </button>
          )}
          {confirmar ? (
            <div
              role="alertdialog"
              aria-label="Aplicar aditivo"
              className="space-y-2 rounded-2xl bg-obra-bege p-3 text-sm"
            >
              <p className="font-extrabold">Aplicar o aditivo {a.numero}?</p>
              <p>
                Os itens do contrato passam a ter as novas quantidades e preços
                {a.novo_termino ? ` e o término vai para ${dataBr(a.novo_termino)}` : ""}. O valor
                do contrato muda {comSinal(previa.diferenca)}. Depois de aplicado, o aditivo fica só
                leitura.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  onClick={() => setConfirmar(false)}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  className="obra-btn text-sm"
                  onClick={() =>
                    void executar(
                      "Aplicando…",
                      async () => {
                        await aplicarAditivo(a.id);
                        await onMudou();
                      },
                      "Não foi possível aplicar o aditivo.",
                    )
                  }
                >
                  Aplicar
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm text-obra-nc"
                onClick={() => {
                  if (!window.confirm(`Apagar o aditivo ${a.numero} (rascunho)?`)) return;
                  void executar(
                    "Apagando…",
                    async () => {
                      await apagarAditivo(a.id);
                      await onMudou();
                    },
                    "Não foi possível apagar.",
                  );
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden /> Apagar
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!linhas.length && !a.novo_termino}
                onClick={() => setConfirmar(true)}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Aplicar aditivo
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
