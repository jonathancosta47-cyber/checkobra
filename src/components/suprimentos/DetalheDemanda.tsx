// Detalhe da demanda (painel lateral no computador, tela cheia no celular): dados, itens com
// quantidade entregue, cotações lado a lado com "escolher", pedido e entrega, anexos (nota fiscal,
// foto do material recebido), comentários com @menção, histórico de movimentações e de e-mails.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarRange,
  Camera,
  Check,
  History,
  Mail,
  MessageSquare,
  Package,
  PackageCheck,
  Paperclip,
  Receipt,
  Trash2,
  X,
} from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { Avatar } from "@/components/projetos/comum";
import { formatarTamanho } from "@/lib/bim";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import {
  completarMencao,
  extrairMencoes,
  porOrdem,
  sugerirPessoas,
  termoDeMencao,
} from "@/lib/projetos";
import {
  dataLimitePedido,
  numeroSup,
  pctEntregue,
  PRIORIDADES_SUP,
  type CalendarioCompras,
} from "@/lib/suprimentos";
import {
  anexarSup,
  apagarAnexoSup,
  apagarComentarioSup,
  apagarCotacao,
  apagarDemanda,
  apagarItem,
  atualizarDemanda,
  baixarSup,
  carregarDetalheSup,
  comentarSup,
  compradores,
  salvarCotacao,
  salvarItem,
  urlsSup,
  type AnexoSup,
  type CamposDemanda,
  type Demanda,
  type DetalheDemanda as Detalhe,
  type ListaSup,
  type Pessoa,
} from "@/lib/suprimentos-store";
import { EnviarEmail } from "./EnviarEmail";
import { RecebimentoDemanda } from "@/components/estoque/RecebimentoDemanda";
import { useAssinatura } from "@/components/assinatura-contexto";
import { SeloSituacao, type ContextoSup } from "./comum";
import { Etiqueta } from "@/components/modulos";
import { ROTULO_STATUS_REQ, TOM_STATUS_REQ, type StatusReq } from "@/lib/suprimentos-fluxo";
import type { QuantidadesReq } from "@/lib/requisicoes-store";

// a requisição só muda de itens antes de suprimentos começar a cotar
const EDITAVEL: string[] = ["rascunho", "aguardando_obra", "enviada"];

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const num = (v: string) => {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};
const CATEGORIA_ANEXO: Record<AnexoSup["categoria"], string> = {
  nota_fiscal: "Nota fiscal",
  foto_recebimento: "Foto do recebimento",
  cotacao: "Cotação",
  outro: "Outro",
};

export function DetalheDemanda({
  demanda: d,
  listas,
  pessoas,
  ctx,
  gestor,
  cal,
  onFechar,
  onMudou,
  onMover,
  onApagada,
  receberAoAbrir = false,
  requisicao,
}: {
  demanda: Demanda;
  listas: ListaSup[];
  pessoas: Pessoa[];
  ctx: ContextoSup;
  gestor: boolean; // suprimentos ou admin
  cal: CalendarioCompras;
  onFechar: () => void;
  onMudou: (d: Partial<Demanda> & { id: string }) => void;
  onMover: (demandaId: string, listaId: string) => void;
  onApagada: (id: string) => void;
  receberAoAbrir?: boolean; // acabou de ir para "Entregue": abre o recebimento no estoque
  // aba Requisições: situação do fluxo, ações e quantidades pedida/recebida no lugar do quadro, das
  // cotações e do pedido antigos (que agora ficam nas abas Cotações e Pedidos)
  requisicao?: { topo: ReactNode; quantidades: Map<string, QuantidadesReq> | null } | undefined;
}) {
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const etapa = listas.find((l) => l.id === d.lista_id)?.etapa ?? null;
  const podeReceber =
    liberado("estoque") &&
    ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(perfil.papel) &&
    (etapa === "pedido" || etapa === "transito" || etapa === "entregue");
  const [receber, setReceber] = useState(receberAoAbrir);
  useEffect(() => {
    if (receberAoAbrir) setReceber(true);
  }, [receberAoAbrir]);
  const [avisoEstoque, setAvisoEstoque] = useState("");
  const podeEditar =
    (gestor || d.solicitante_id === perfil.id || perfil.papel === "engenheiro") &&
    (!requisicao || gestor || EDITAVEL.includes(d.status));
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState("");
  const [email, setEmail] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const painel = useRef<HTMLDivElement>(null);
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p.nome])), [pessoas]);
  const recarregar = () =>
    carregarDetalheSup(d.id)
      .then(setDetalhe)
      .catch(() => setErro("Não foi possível carregar os itens e o histórico."));
  useEffect(() => {
    void recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);
  useEffect(() => {
    painel.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !email && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar, email]);

  const salvar = async (campos: CamposDemanda) => {
    setErro("");
    try {
      const r = await atualizarDemanda(d.id, campos);
      onMudou(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={d.titulo}
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar a demanda"
        onClick={onFechar}
      />
      <div
        ref={painel}
        tabIndex={-1}
        className="absolute inset-0 overflow-y-auto bg-obra-card outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[34rem] sm:shadow-obra"
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-obra-suave">
            {numeroSup(d.numero)} · {ctx.obras.get(d.empreendimento_id) ?? ""}
          </p>
          {requisicao ? (
            <Etiqueta tom={TOM_STATUS_REQ[d.status as StatusReq] ?? "aberta"}>
              {ROTULO_STATUS_REQ[d.status as StatusReq] ?? d.status}
            </Etiqueta>
          ) : (
            <SeloSituacao d={d} ctx={ctx} />
          )}
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-5 p-4 pb-16">
          {requisicao?.topo}
          <Dados
            requisicao={!!requisicao}
            d={d}
            listas={listas}
            pessoas={pessoas}
            gestor={gestor}
            podeEditar={podeEditar}
            cal={cal}
            salvar={salvar}
            onMover={onMover}
          />
          {!requisicao && (
            <button type="button" className="obra-btn w-full" onClick={() => setEmail(true)}>
              <Mail className="h-5 w-5" aria-hidden /> Enviar para suprimentos
            </button>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <Itens
            demandaId={d.id}
            itens={detalhe?.itens ?? null}
            podeEditar={podeEditar}
            quantidades={requisicao ? requisicao.quantidades : undefined}
            onMudou={(itens) => {
              setDetalhe((x) => (x ? { ...x, itens } : x));
              onMudou({ id: d.id, itens: itens.length });
            }}
          />
          {!requisicao && podeReceber && !!detalhe?.itens.length && !receber && (
            <button
              type="button"
              className="obra-btn-claro w-full"
              onClick={() => setReceber(true)}
            >
              <PackageCheck className="h-5 w-5" aria-hidden /> Receber no estoque
            </button>
          )}
          {!requisicao && podeReceber && receber && detalhe && (
            <RecebimentoDemanda
              demanda={{ ...d, valor_comprado: d.valor_comprado }}
              itens={detalhe.itens.map((i) => ({
                ...i,
                quantidade: Number(i.quantidade),
                quantidade_entregue: Number(i.quantidade_entregue),
              }))}
              onFechar={() => setReceber(false)}
              onRecebido={(msg) => {
                setReceber(false);
                setAvisoEstoque(msg);
                void recarregar();
              }}
            />
          )}
          {avisoEstoque && (
            <p role="status" className="obra-aviso">
              {avisoEstoque}
            </p>
          )}
          {!requisicao && (
            <Cotacoes
              d={d}
              detalhe={detalhe}
              gestor={gestor}
              onMudou={() => void recarregar()}
              onDemanda={onMudou}
            />
          )}
          {!requisicao && (gestor || d.data_pedido) ? (
            <Pedido d={d} gestor={gestor} salvar={salvar} />
          ) : null}
          <Anexos
            d={d}
            anexos={detalhe?.anexos ?? null}
            usuario={perfil.id}
            onMudou={(anexos) => {
              setDetalhe((x) => (x ? { ...x, anexos } : x));
              onMudou({ id: d.id, anexos: anexos.length });
            }}
          />
          <Comentarios
            demandaId={d.id}
            comentarios={detalhe?.comentarios ?? null}
            pessoas={pessoas}
            nomes={nomes}
            usuario={perfil.id}
            gestor={gestor}
            onMudou={(comentarios) => {
              setDetalhe((x) => (x ? { ...x, comentarios } : x));
              onMudou({ id: d.id, comentarios: comentarios.length });
            }}
          />
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
              <History className="h-5 w-5" aria-hidden /> Histórico
            </h3>
            {!detalhe ? (
              <p className="text-sm text-obra-suave">Carregando…</p>
            ) : (
              <ol className="space-y-1 text-sm text-obra-suave">
                {[
                  ...detalhe.historico.map((h) => ({
                    em: h.em,
                    id: h.id,
                    texto: (
                      <>
                        <b className="text-obra-grafite">
                          {(h.usuario_id && nomes.get(h.usuario_id)) || "Alguém"}
                        </b>{" "}
                        {h.de_lista_id
                          ? `moveu de “${h.de_nome}” para “${h.para_nome}”`
                          : `criou em “${h.para_nome}”`}
                      </>
                    ),
                  })),
                  ...detalhe.envios.map((e) => ({
                    em: e.enviado_em,
                    id: e.id,
                    texto: (
                      <span className={e.status === "falhou" ? "text-obra-nc" : ""}>
                        <Mail className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                        E-mail{" "}
                        {e.tipo === "diario"
                          ? "do aviso diário"
                          : e.tipo === "pedido_emitido"
                            ? "de pedido emitido"
                            : e.tipo === "entregue"
                              ? "de entrega"
                              : ""}{" "}
                        {e.status === "enviado" ? "enviado" : "não enviado"} para{" "}
                        {e.destinatarios.join(", ") || "—"}
                        {e.status === "falhou" && e.erro ? ` (${e.erro})` : ""}
                      </span>
                    ),
                  })),
                ]
                  .sort((a, b) => b.em.localeCompare(a.em))
                  .map((x) => (
                    <li key={x.id}>
                      {x.texto} · {dataHora(x.em)}
                    </li>
                  ))}
              </ol>
            )}
          </section>
          {gestor && (
            <div className="border-t border-obra-borda pt-4">
              {confirmar ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="obra-btn min-h-11 flex-1 bg-obra-nc text-white"
                    onClick={() =>
                      void apagarDemanda(d.id)
                        .then(() => onApagada(d.id))
                        .catch((e: unknown) =>
                          setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                        )
                    }
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3"
                    onClick={() => setConfirmar(false)}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
                  onClick={() => setConfirmar(true)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Apagar{" "}
                  {requisicao ? "requisição" : "demanda"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {email && (
        <EnviarEmail
          demandaId={d.id}
          responsavelAtual={d.responsavel_id}
          pessoas={pessoas}
          onFechar={() => {
            setEmail(false);
            void recarregar();
          }}
          onEnviado={(resp) => {
            if (resp) onMudou({ id: d.id, responsavel_id: resp });
            void recarregar();
          }}
        />
      )}
    </div>
  );
}

function Dados({
  requisicao,
  d,
  listas,
  pessoas,
  gestor,
  podeEditar,
  cal,
  salvar,
  onMover,
}: {
  d: Demanda;
  listas: ListaSup[];
  pessoas: Pessoa[];
  gestor: boolean;
  podeEditar: boolean;
  cal: CalendarioCompras;
  salvar: (c: CamposDemanda) => Promise<void>;
  onMover: (demandaId: string, listaId: string) => void;
  requisicao: boolean;
}) {
  const [titulo, setTitulo] = useState(d.titulo);
  const [descricao, setDescricao] = useState(d.descricao);
  const [observacoes, setObservacoes] = useState(d.observacoes);
  const [dataNec, setDataNec] = useState(d.data_necessaria ?? "");
  const [lead, setLead] = useState(d.lead_time_dias == null ? "" : String(d.lead_time_dias));
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setTitulo(d.titulo);
    setDescricao(d.descricao);
    setObservacoes(d.observacoes);
    setDataNec(d.data_necessaria ?? "");
    setLead(d.lead_time_dias == null ? "" : String(d.lead_time_dias));
  }, [d]);
  const leadN = lead.trim() === "" ? null : Math.max(0, Math.round(Number(lead)));
  const limite = dataLimitePedido(dataNec || null, leadN, cal);
  const hoje = hojeLocal();
  const gravar = async () => {
    await salvar({
      titulo: titulo.trim() || d.titulo,
      descricao,
      observacoes,
      data_necessaria: dataNec || null,
      lead_time_dias: leadN,
      data_limite_pedido: limite,
    });
    setOk(true);
    setTimeout(() => setOk(false), 2000);
  };
  return (
    <section className="space-y-3">
      <label className="obra-label">
        {requisicao ? "Requisição" : "Demanda"}
        <textarea
          className="obra-input mt-1 min-h-12 text-base font-bold"
          value={titulo}
          disabled={!podeEditar}
          maxLength={200}
          onChange={(e) => setTitulo(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {!requisicao && (
          <label className="obra-label">
            Situação no quadro
            <select
              className="obra-input mt-1"
              value={d.lista_id}
              disabled={!gestor}
              onChange={(e) => onMover(d.id, e.target.value)}
            >
              {[...listas].sort(porOrdem).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="obra-label">
          Prioridade
          <select
            className="obra-input mt-1"
            value={d.prioridade}
            disabled={!podeEditar}
            onChange={(e) => void salvar({ prioridade: e.target.value })}
          >
            {PRIORIDADES_SUP.map((p) => (
              <option key={p.v} value={p.v}>
                {p.l}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Responsável
          <select
            className="obra-input mt-1"
            value={d.responsavel_id ?? ""}
            disabled={!gestor}
            onChange={(e) => void salvar({ responsavel_id: e.target.value || null })}
          >
            <option value="">—</option>
            {compradores(pessoas).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Solicitante
          <input
            className="obra-input mt-1"
            disabled
            value={
              (d.solicitante_id && pessoas.find((p) => p.id === d.solicitante_id)?.nome) || "—"
            }
          />
        </label>
        <label className="obra-label">
          Necessário na obra
          <input
            type="date"
            className="obra-input mt-1"
            value={dataNec}
            disabled={!podeEditar}
            onChange={(e) => setDataNec(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Lead time (dias)
          <input
            className="obra-input mt-1"
            inputMode="numeric"
            value={lead}
            disabled={!podeEditar}
            onChange={(e) => setLead(e.target.value.replace(/\D/g, ""))}
          />
        </label>
      </div>
      <p
        className={`rounded-xl p-3 text-sm font-extrabold ${
          limite && limite <= hoje && !d.data_pedido
            ? "bg-obra-nc-fundo text-obra-nc"
            : "bg-obra-bege text-obra-grafite"
        }`}
      >
        Data limite do pedido: {limite ? dataBr(limite) : "—"}
        {d.categoria && <span className="font-semibold text-obra-suave"> · {d.categoria}</span>}
      </p>
      <label className="obra-label">
        Descrição
        <textarea
          className="obra-input mt-1 min-h-16"
          value={descricao}
          disabled={!podeEditar}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </label>
      <label className="obra-label">
        Observações
        <textarea
          className="obra-input mt-1 min-h-12"
          value={observacoes}
          disabled={!podeEditar}
          onChange={(e) => setObservacoes(e.target.value)}
        />
      </label>
      {d.local_entrega && <p className="text-sm text-obra-suave">Entrega: {d.local_entrega}</p>}
      {d.tarefa_id && (
        <Link
          to="/planejamento/$id"
          params={{ id: d.tarefa_id }}
          className="obra-btn-claro min-h-11 px-3 text-sm"
        >
          <CalendarRange className="h-4 w-4" aria-hidden /> Ver tarefa no planejamento
        </Link>
      )}
      {podeEditar && (
        <button type="button" className="obra-btn-claro w-full" onClick={() => void gravar()}>
          {ok ? "Salvo ✓" : "Salvar dados"}
        </button>
      )}
    </section>
  );
}

function Itens({
  demandaId,
  itens,
  podeEditar,
  quantidades,
  onMudou,
}: {
  demandaId: string;
  itens: Detalhe["itens"] | null;
  podeEditar: boolean;
  // requisição: pedida e recebida vêm dos pedidos de compra (só leitura)
  quantidades?: Map<string, QuantidadesReq> | null | undefined;
  onMudou: (i: Detalhe["itens"]) => void;
}) {
  const fluxo = quantidades !== undefined;
  const [novo, setNovo] = useState({
    descricao: "",
    quantidade: "",
    unidade: "",
    tipo_linha: "material" as "material" | "mao_de_obra",
  });
  const [erro, setErro] = useState("");
  const lista = itens ?? [];
  const pct = pctEntregue(lista);
  const salvarEntregue = async (id: string, valor: string) => {
    const i = lista.find((x) => x.id === id)!;
    const q = num(valor) ?? 0;
    try {
      const r = await salvarItem(demandaId, { ...i, quantidade_entregue: q });
      onMudou(lista.map((x) => (x.id === id ? r : x)));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Package className="h-5 w-5" aria-hidden /> Itens
        {lista.length > 0 && (
          <span className="text-sm font-bold text-obra-suave">{pct}% entregue</span>
        )}
      </h3>
      {itens === null ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] text-left text-sm">
            <thead className="text-xs text-obra-suave">
              <tr>
                <th className="py-1 pr-2">Item</th>
                <th className="px-2 py-1 text-right">Qtd.</th>
                {fluxo && <th className="px-2 py-1 text-right">Pedida</th>}
                <th className="px-2 py-1 text-right">{fluxo ? "Recebida" : "Entregue"}</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id} className="border-t border-obra-borda">
                  <td className="py-2 pr-2">
                    <span className="block text-obra-grafite">{i.descricao}</span>
                    {fluxo && i.tipo_linha === "mao_de_obra" && (
                      <span className="mr-1 rounded bg-obra-info-fundo px-1 text-[11px] font-bold text-obra-info">
                        Mão de obra
                      </span>
                    )}
                    {i.especificacao && (
                      <span className="text-xs text-obra-suave">{i.especificacao}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                  </td>
                  {fluxo && (
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {(quantidades?.get(i.id)?.pedida ?? 0).toLocaleString("pt-BR")}
                    </td>
                  )}
                  <td className="px-2 py-2 text-right">
                    {fluxo ? (
                      <span className="whitespace-nowrap tabular-nums">
                        {(quantidades?.get(i.id)?.recebida ?? 0).toLocaleString("pt-BR")}
                      </span>
                    ) : (
                      <input
                        className="field w-20 text-right text-sm"
                        inputMode="decimal"
                        aria-label={`Quantidade entregue de ${i.descricao}`}
                        defaultValue={
                          i.quantidade_entregue
                            ? String(i.quantidade_entregue).replace(".", ",")
                            : ""
                        }
                        onBlur={(e) => void salvarEntregue(i.id, e.target.value)}
                      />
                    )}
                  </td>
                  <td className="py-2">
                    {podeEditar && (
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label={`Apagar ${i.descricao}`}
                        onClick={() =>
                          void apagarItem(i.id)
                            .then(() => onMudou(lista.filter((x) => x.id !== i.id)))
                            .catch(() => setErro("Não foi possível apagar."))
                        }
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {podeEditar && (
        <>
          {fluxo && (
            <label className="obra-label">
              Tipo do novo item
              <select
                className="obra-input mt-1 text-sm"
                value={novo.tipo_linha}
                onChange={(e) =>
                  setNovo({ ...novo, tipo_linha: e.target.value as "material" | "mao_de_obra" })
                }
              >
                <option value="material">Material</option>
                <option value="mao_de_obra">Mão de obra</option>
              </select>
            </label>
          )}
          <div className="grid grid-cols-[1fr_5rem_4rem_auto] gap-2">
            <input
              className="obra-input text-sm"
              placeholder="Novo item"
              aria-label="Descrição do novo item"
              value={novo.descricao}
              onChange={(e) => setNovo({ ...novo, descricao: e.target.value })}
            />
            <input
              className="obra-input text-sm"
              placeholder="Qtd."
              inputMode="decimal"
              aria-label="Quantidade do novo item"
              value={novo.quantidade}
              onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })}
            />
            <input
              className="obra-input text-sm"
              placeholder="un"
              aria-label="Unidade do novo item"
              value={novo.unidade}
              onChange={(e) => setNovo({ ...novo, unidade: e.target.value })}
            />
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => {
                const q = num(novo.quantidade);
                if (!novo.descricao.trim() || !q || q <= 0)
                  return setErro("Informe descrição e quantidade.");
                void salvarItem(demandaId, {
                  descricao: novo.descricao,
                  quantidade: q,
                  unidade: novo.unidade,
                  tipo_linha: novo.tipo_linha,
                  ordem: lista.length + 1,
                })
                  .then((r) => {
                    onMudou([...lista, r]);
                    setNovo({
                      descricao: "",
                      quantidade: "",
                      unidade: "",
                      tipo_linha: novo.tipo_linha,
                    });
                    setErro("");
                  })
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível adicionar."),
                  );
              }}
            >
              Adicionar
            </button>
          </div>
        </>
      )}
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

function Cotacoes({
  d,
  detalhe,
  gestor,
  onMudou,
  onDemanda,
}: {
  d: Demanda;
  detalhe: Detalhe | null;
  gestor: boolean;
  onMudou: () => void;
  onDemanda: (d: Partial<Demanda> & { id: string }) => void;
}) {
  const perfil = usePerfil();
  const [form, setForm] = useState<null | {
    fornecedor: string;
    valor: string;
    prazo: string;
    condicao: string;
  }>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const lista = detalhe?.cotacoes ?? [];
  if (!gestor && !lista.length) return null;
  const menor = lista.reduce<number | null>(
    (m, c) => (c.valor != null && (m === null || c.valor < m) ? c.valor : m),
    null,
  );
  const gravar = async () => {
    if (!form?.fornecedor.trim()) return setErro("Informe o fornecedor.");
    try {
      await salvarCotacao(
        {
          demanda_id: d.id,
          fornecedor: form.fornecedor.trim(),
          valor: num(form.valor),
          prazo_entrega_dias: form.prazo ? Number(form.prazo) : null,
          condicao_pagamento: form.condicao.trim(),
        },
        arquivo
          ? { arquivo, empresaId: perfil.empresaId, empreendimentoId: d.empreendimento_id }
          : null,
      );
      setForm(null);
      setArquivo(null);
      setErro("");
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a cotação.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Receipt className="h-5 w-5" aria-hidden /> Cotações
      </h3>
      <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
        {lista.map((c) => (
          <div
            key={c.id}
            className={`w-52 shrink-0 snap-start space-y-1 rounded-xl border p-3 text-sm ${
              c.escolhida ? "border-obra-ok bg-obra-ok-fundo" : "border-obra-borda"
            }`}
          >
            <p className="font-extrabold text-obra-grafite">{c.fornecedor}</p>
            <p
              className={`text-lg font-extrabold tabular-nums ${c.valor != null && c.valor === menor ? "text-obra-ok" : "text-obra-grafite"}`}
            >
              {c.valor != null ? reais(c.valor) : "—"}
            </p>
            <p className="text-xs text-obra-suave">
              Entrega: {c.prazo_entrega_dias != null ? `${c.prazo_entrega_dias} dias` : "—"}
            </p>
            {c.condicao_pagamento && (
              <p className="text-xs text-obra-suave">{c.condicao_pagamento}</p>
            )}
            {c.anexo_path && (
              <button
                type="button"
                className="text-xs font-bold text-obra-info underline"
                onClick={() =>
                  void baixarSup(c.anexo_path!, c.anexo_nome || "cotacao").then((u) =>
                    window.open(u, "_blank"),
                  )
                }
              >
                {c.anexo_nome || "Anexo"}
              </button>
            )}
            {gestor && (
              <div className="flex gap-1 pt-1">
                {c.escolhida ? (
                  <span className="flex min-h-11 flex-1 items-center justify-center gap-1 text-xs font-bold text-obra-ok">
                    <Check className="h-4 w-4" aria-hidden /> Escolhida
                  </span>
                ) : (
                  <button
                    type="button"
                    className="obra-btn min-h-11 flex-1 text-xs"
                    onClick={() =>
                      void salvarCotacao({
                        id: c.id,
                        demanda_id: d.id,
                        fornecedor: c.fornecedor,
                        escolhida: true,
                      })
                        .then(() => {
                          onDemanda({
                            id: d.id,
                            fornecedor: c.fornecedor,
                            ...(c.valor != null ? { valor_comprado: c.valor } : {}),
                          });
                          onMudou();
                        })
                        .catch((e: unknown) =>
                          setErro(e instanceof Error ? e.message : "Erro ao escolher."),
                        )
                    }
                  >
                    Escolher
                  </button>
                )}
                <button
                  type="button"
                  className="obra-icone-btn"
                  aria-label={`Apagar cotação de ${c.fornecedor}`}
                  onClick={() => void apagarCotacao(c).then(onMudou)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            )}
          </div>
        ))}
        {gestor && !form && (
          <button
            type="button"
            className="flex w-40 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-obra-borda p-3 text-sm font-bold text-obra-suave"
            onClick={() => setForm({ fornecedor: "", valor: "", prazo: "", condicao: "" })}
          >
            + Cotação
          </button>
        )}
      </div>
      {form && (
        <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
          <input
            className="obra-input"
            placeholder="Fornecedor"
            value={form.fornecedor}
            onChange={(e) => setForm({ ...form, fornecedor: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              className="obra-input"
              placeholder="Valor (R$)"
              inputMode="decimal"
              value={form.valor}
              onChange={(e) => setForm({ ...form, valor: e.target.value })}
            />
            <input
              className="obra-input"
              placeholder="Prazo (dias)"
              inputMode="numeric"
              value={form.prazo}
              onChange={(e) => setForm({ ...form, prazo: e.target.value.replace(/\D/g, "") })}
            />
          </div>
          <input
            className="obra-input"
            placeholder="Condição de pagamento"
            value={form.condicao}
            onChange={(e) => setForm({ ...form, condicao: e.target.value })}
          />
          <input
            ref={entrada}
            type="file"
            className="hidden"
            onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            className="obra-btn-claro min-h-11 w-full text-sm"
            onClick={() => entrada.current?.click()}
          >
            <Paperclip className="h-4 w-4" aria-hidden />{" "}
            {arquivo ? arquivo.name : "Anexar proposta"}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1 text-sm"
              onClick={() => void gravar()}
            >
              Salvar cotação
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => setForm(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

function Pedido({
  d,
  gestor,
  salvar,
}: {
  d: Demanda;
  gestor: boolean;
  salvar: (c: CamposDemanda) => Promise<void>;
}) {
  const [f, setF] = useState(() => ({
    numero_pedido: d.numero_pedido,
    fornecedor: d.fornecedor,
    data_pedido: d.data_pedido ?? "",
    data_prevista_entrega: d.data_prevista_entrega ?? "",
    data_entrega_real: d.data_entrega_real ?? "",
    valor_estimado: d.valor_estimado == null ? "" : String(d.valor_estimado).replace(".", ","),
    valor_comprado: d.valor_comprado == null ? "" : String(d.valor_comprado).replace(".", ","),
  }));
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setF({
      numero_pedido: d.numero_pedido,
      fornecedor: d.fornecedor,
      data_pedido: d.data_pedido ?? "",
      data_prevista_entrega: d.data_prevista_entrega ?? "",
      data_entrega_real: d.data_entrega_real ?? "",
      valor_estimado: d.valor_estimado == null ? "" : String(d.valor_estimado).replace(".", ","),
      valor_comprado: d.valor_comprado == null ? "" : String(d.valor_comprado).replace(".", ","),
    });
  }, [d]);
  const campo = (k: keyof typeof f, rotulo: string, tipo: "text" | "date" = "text") => (
    <label className="obra-label">
      {rotulo}
      <input
        type={tipo}
        className="obra-input mt-1"
        value={f[k]}
        disabled={!gestor}
        inputMode={k.startsWith("valor") ? "decimal" : undefined}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Receipt className="h-5 w-5" aria-hidden /> Pedido e entrega
      </h3>
      <div className="grid grid-cols-2 gap-3">
        {campo("numero_pedido", "Nº do pedido / OC")}
        {campo("fornecedor", "Fornecedor")}
        {campo("data_pedido", "Data do pedido", "date")}
        {campo("data_prevista_entrega", "Entrega prevista", "date")}
        {campo("data_entrega_real", "Entrega real", "date")}
        {campo("valor_estimado", "Valor estimado (R$)")}
        {campo("valor_comprado", "Valor comprado (R$)")}
      </div>
      {gestor && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="obra-btn-claro min-h-11 flex-1"
            onClick={() =>
              void salvar({
                numero_pedido: f.numero_pedido.trim(),
                fornecedor: f.fornecedor.trim(),
                data_pedido: f.data_pedido || null,
                data_prevista_entrega: f.data_prevista_entrega || null,
                data_entrega_real: f.data_entrega_real || null,
                valor_estimado: num(f.valor_estimado),
                valor_comprado: num(f.valor_comprado),
              }).then(() => {
                setOk(true);
                setTimeout(() => setOk(false), 2000);
              })
            }
          >
            {ok ? "Salvo ✓" : "Salvar pedido"}
          </button>
          {!f.data_prevista_entrega && f.data_pedido && (
            <button
              type="button"
              className="min-h-11 px-2 text-xs font-bold text-obra-laranja-texto"
              onClick={() => setF({ ...f, data_prevista_entrega: somarDias(f.data_pedido, 7) })}
            >
              Prevista = pedido + 7 dias
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Anexos({
  d,
  anexos,
  usuario,
  onMudou,
}: {
  d: Demanda;
  anexos: Detalhe["anexos"] | null;
  usuario: string;
  onMudou: (a: Detalhe["anexos"]) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [categoria, setCategoria] = useState<AnexoSup["categoria"]>("nota_fiscal");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const lista = useMemo(() => anexos ?? [], [anexos]);
  useEffect(() => {
    const fotos = lista.filter((a) => a.tipo_mime.startsWith("image/")).map((a) => a.caminho);
    if (fotos.length) void urlsSup(fotos).then(setUrls);
  }, [lista]);
  const enviar = async (arquivos: FileList | null, cat: AnexoSup["categoria"]) => {
    if (!arquivos?.length) return;
    setEnviando(true);
    setErro("");
    let atual = lista;
    try {
      for (const f of Array.from(arquivos)) {
        const a = await anexarSup(d, f, cat, usuario);
        atual = [...atual, a];
        onMudou(atual);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível anexar.");
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
      if (camera.current) camera.current.value = "";
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Paperclip className="h-5 w-5" aria-hidden /> Anexos
      </h3>
      <ul className="grid grid-cols-3 gap-2">
        {lista.map((a) => (
          <li key={a.id} className="relative overflow-hidden rounded-xl border border-obra-borda">
            <button
              type="button"
              className="block w-full text-left"
              onClick={() =>
                void baixarSup(a.caminho, a.nome).then((u) => window.open(u, "_blank"))
              }
            >
              {a.tipo_mime.startsWith("image/") && urls[a.caminho] ? (
                <img src={urls[a.caminho]} alt={a.nome} className="h-20 w-full object-cover" />
              ) : (
                <span className="flex h-20 items-center justify-center bg-obra-fundo text-xs font-bold text-obra-suave">
                  {a.nome.split(".").pop()?.toUpperCase()}
                </span>
              )}
              <span className="block truncate px-1 text-[11px] font-bold text-obra-grafite">
                {CATEGORIA_ANEXO[a.categoria]}
              </span>
              <span className="block truncate px-1 pb-0.5 text-[11px] text-obra-suave">
                {a.nome} · {formatarTamanho(a.tamanho)}
              </span>
            </button>
            <button
              type="button"
              className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-obra-card/90"
              aria-label={`Apagar anexo ${a.nome}`}
              onClick={() =>
                void apagarAnexoSup(a)
                  .then(() => onMudou(lista.filter((x) => x.id !== a.id)))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                  )
              }
            >
              <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <label className="obra-label">
        Tipo do anexo
        <select
          className="obra-input mt-1"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as AnexoSup["categoria"])}
        >
          {Object.entries(CATEGORIA_ANEXO).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <input
        ref={entrada}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void enviar(e.target.files, categoria)}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void enviar(e.target.files, "foto_recebimento")}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => entrada.current?.click()}
        >
          <Paperclip className="h-4 w-4" aria-hidden /> {enviando ? "Enviando…" : "Anexar arquivo"}
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => camera.current?.click()}
        >
          <Camera className="h-4 w-4" aria-hidden /> Foto do recebimento
        </button>
      </div>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

function Comentarios({
  demandaId,
  comentarios,
  pessoas,
  nomes,
  usuario,
  gestor,
  onMudou,
}: {
  demandaId: string;
  comentarios: Detalhe["comentarios"] | null;
  pessoas: Pessoa[];
  nomes: Map<string, string>;
  usuario: string;
  gestor: boolean;
  onMudou: (c: Detalhe["comentarios"]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [cursor, setCursor] = useState(0);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const lista = comentarios ?? [];
  const termo = termoDeMencao(texto.slice(0, cursor));
  const sugestoes = termo !== null ? sugerirPessoas(termo, pessoas) : [];
  const enviar = async () => {
    if (!texto.trim()) return;
    try {
      const c = await comentarSup(demandaId, texto, extrairMencoes(texto, pessoas), usuario);
      onMudou([...lista, c]);
      setTexto("");
      setCursor(0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível comentar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <MessageSquare className="h-5 w-5" aria-hidden /> Comentários
      </h3>
      <ol className="space-y-3">
        {lista.map((c) => {
          const autor = (c.autor_id && nomes.get(c.autor_id)) || "Alguém";
          return (
            <li key={c.id} className="flex gap-2">
              <Avatar nome={autor} />
              <div className="min-w-0 flex-1 rounded-xl bg-obra-fundo p-2">
                <p className="text-xs text-obra-suave">
                  <b className="text-obra-grafite">{autor}</b> · {dataHora(c.created_at)}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-obra-grafite">
                  {c.texto}
                </p>
                {(c.autor_id === usuario || gestor) && (
                  <button
                    type="button"
                    className="mt-1 text-xs font-bold text-obra-nc"
                    onClick={() =>
                      void apagarComentarioSup(c.id)
                        .then(() => onMudou(lista.filter((x) => x.id !== c.id)))
                        .catch(() => setErro("Não foi possível apagar."))
                    }
                  >
                    Apagar
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="relative">
        <textarea
          ref={campo}
          className="obra-input min-h-20"
          placeholder="Comentário. Use @ para mencionar alguém."
          aria-label="Novo comentário"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setCursor(e.target.selectionStart);
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
        />
        {sugestoes.length > 0 && (
          <ul className="absolute inset-x-0 bottom-full z-10 mb-1 rounded-xl border border-obra-borda bg-obra-card p-1 shadow-obra">
            {sugestoes.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm hover:bg-obra-fundo"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const antes = completarMencao(texto.slice(0, cursor), p.nome);
                    setTexto(antes + texto.slice(cursor));
                    setCursor(antes.length);
                    requestAnimationFrame(() => campo.current?.focus());
                  }}
                >
                  @{p.nome}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="obra-btn-claro min-h-11 w-full text-sm"
        disabled={!texto.trim()}
        onClick={() => void enviar()}
      >
        Comentar
      </button>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}
