// Requisições (demandas da obra) para cotação: a obra vê as suas; suprimentos vê todas e marca
// várias para "Gerar pedido de cotação" (itens iguais da mesma obra somam as quantidades; o preço de
// referência vem do orçamento vigente da obra).
import { useEffect, useMemo, useState } from "react";
import { FileStack, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { numeroSup } from "@/lib/suprimentos";
import {
  consolidarItens,
  itemDeReferencia,
  pareceMaoDeObra,
  type ItemConsolidado,
  type TipoLinha,
} from "@/lib/equalizacao";
import {
  criarPedido,
  itensDoOrcamentoVigente,
  listarRequisicoes,
  numeroPedido,
  ROTULO_STATUS_PEDIDO,
  type ItemOrcamentoRef,
  type Requisicao,
  type StatusPedido,
} from "@/lib/cotacoes-store";

export function RequisicoesCotacao({
  obras,
  gestor,
  onCriado,
}: {
  obras: Map<string, string>;
  gestor: boolean;
  onCriado: (pedidoId: string) => void;
}) {
  const [lista, setLista] = useState<Requisicao[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [gerar, setGerar] = useState(false);
  const [soSemPedido, setSoSemPedido] = useState(true);
  useEffect(() => {
    listarRequisicoes()
      .then(setLista)
      .catch(() => setLista([]));
  }, []);
  const visiveis = (lista ?? []).filter(
    (r) => !soSemPedido || !r.pedidos.some((p) => p.status !== "cancelado"),
  );
  const escolhidas = (lista ?? []).filter((r) => marcadas.has(r.id));

  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center justify-between gap-2 p-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={soSemPedido}
            onChange={(e) => setSoSemPedido(e.target.checked)}
          />
          Só as que ainda não estão em um pedido
        </label>
        {gestor && (
          <button
            type="button"
            className="obra-btn min-h-12"
            disabled={!marcadas.size}
            onClick={() => setGerar(true)}
          >
            <FileStack className="h-5 w-5" aria-hidden /> Gerar pedido de cotação ({marcadas.size})
          </button>
        )}
      </div>
      {gerar && escolhidas.length > 0 && (
        <GerarPedido
          requisicoes={escolhidas}
          obras={obras}
          onFechar={() => setGerar(false)}
          onCriado={onCriado}
        />
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhuma requisição em aberto. As requisições são as demandas criadas pela obra em
          Demandas.
        </p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map((r) => {
            const on = marcadas.has(r.id);
            return (
              <li key={r.id} className={`obra-card p-3 ${on ? "ring-2 ring-obra-laranja" : ""}`}>
                <label className={`flex gap-3 ${gestor ? "cursor-pointer" : ""}`}>
                  {gestor && (
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 shrink-0"
                      checked={on}
                      onChange={() =>
                        setMarcadas((m) => {
                          const n = new Set(m);
                          if (n.has(r.id)) n.delete(r.id);
                          else n.add(r.id);
                          return n;
                        })
                      }
                    />
                  )}
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-obra-grafite">
                        {numeroSup(r.numero)} · {r.titulo}
                      </span>
                      <span className="text-xs text-obra-suave">{r.lista}</span>
                    </span>
                    <span className="block text-xs text-obra-suave">
                      {obras.get(r.empreendimento_id) ?? ""}
                      {r.data_necessaria ? ` · para ${dataBr(r.data_necessaria)}` : ""}
                      {r.categoria ? ` · ${r.categoria}` : ""}
                    </span>
                    <span className="block text-sm">
                      {r.itens.length
                        ? r.itens
                            .map(
                              (i) =>
                                `${i.quantidade.toLocaleString("pt-BR")} ${i.unidade} ${i.descricao}`,
                            )
                            .join(" · ")
                        : "Sem itens (inclua na demanda antes de cotar)"}
                    </span>
                    {r.pedidos.length > 0 && (
                      <span className="flex flex-wrap gap-1">
                        {r.pedidos.map((p) => (
                          <Etiqueta key={p.id} tom="andamento">
                            {numeroPedido(p.numero)} ·{" "}
                            {ROTULO_STATUS_PEDIDO[p.status as StatusPedido] ?? p.status}
                          </Etiqueta>
                        ))}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Linha = ItemConsolidado & {
  preco_referencia: number | null;
  referencia_fonte: string;
  orcamento_item_id: string | null;
};

function GerarPedido({
  requisicoes,
  obras,
  onFechar,
  onCriado,
}: {
  requisicoes: Requisicao[];
  obras: Map<string, string>;
  onFechar: () => void;
  onCriado: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [orcamento, setOrcamento] = useState<ItemOrcamentoRef[]>([]);
  const [tipos, setTipos] = useState<Record<number, TipoLinha>>({});
  const [titulo, setTitulo] = useState(
    requisicoes.length === 1
      ? requisicoes[0]!.titulo
      : `Cotação de ${requisicoes.length} requisições`,
  );
  const [prazo, setPrazo] = useState(somarDias(hojeLocal(), 5));
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    itensDoOrcamentoVigente([...new Set(requisicoes.map((r) => r.empreendimento_id))])
      .then(setOrcamento)
      .catch(() => setOrcamento([]));
  }, [requisicoes]);
  const base = useMemo(
    () =>
      consolidarItens(
        requisicoes.flatMap((r) =>
          r.itens.map((i) => ({
            id: i.id,
            empreendimento_id: r.empreendimento_id,
            descricao: i.descricao,
            unidade: i.unidade,
            quantidade: i.quantidade,
            especificacao: i.especificacao,
            insumo_codigo: i.insumo_codigo,
            codigo_sequencia: r.codigo_sequencia,
            data_necessaria: r.data_necessaria,
            tipo_linha: pareceMaoDeObra(i.descricao) ? "mao_de_obra" : "material",
          })),
        ),
      ),
    [requisicoes],
  );
  const linhas: Linha[] = base.map((l, k) => {
    const tipo = tipos[k] ?? l.tipo_linha;
    const ref = itemDeReferencia({ ...l, tipo_linha: tipo }, orcamento);
    return {
      ...l,
      tipo_linha: tipo,
      preco_referencia: ref ? ref.custo_unitario : null,
      referencia_fonte: ref ? "orcamento" : "",
      orcamento_item_id: tipo === "mao_de_obra" && ref ? ref.id : null,
    };
  });
  const temMat = linhas.some((l) => l.tipo_linha === "material");
  const temMo = linhas.some((l) => l.tipo_linha === "mao_de_obra");

  const criar = async () => {
    setErro("");
    if (!titulo.trim()) return setErro("Dê um título ao pedido.");
    if (!linhas.length) return setErro("As requisições escolhidas não têm itens.");
    setOcupado(true);
    try {
      const id = await criarPedido({
        titulo: titulo.trim(),
        tipo: temMat && temMo ? "material_e_mao_de_obra" : temMo ? "mao_de_obra" : "material",
        compradorId: perfil.id,
        prazoPropostas: prazo || null,
        requisicoes: requisicoes.map((r) => r.id),
        itens: linhas,
      });
      onCriado(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o pedido.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Gerar pedido de cotação"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">Gerar pedido de cotação</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <label className="block">
          <span className="obra-label">Título</span>
          <input
            className="obra-input"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="obra-label">Propostas até</span>
          <input
            className="obra-input"
            type="date"
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
          />
        </label>
      </div>
      <p className="text-sm text-obra-suave">
        {linhas.length} {linhas.length === 1 ? "item" : "itens"} (iguais da mesma obra somados).
        Confira se é material ou mão de obra:
      </p>
      <ul className="divide-y divide-obra-borda text-sm">
        {linhas.map((l, k) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <span className="block font-bold text-obra-grafite">
                {l.quantidade.toLocaleString("pt-BR")} {l.unidade} · {l.descricao}
              </span>
              <span className="block text-xs text-obra-suave">
                {obras.get(l.empreendimento_id) ?? ""}
                {l.origens.length > 1 ? ` · ${l.origens.length} requisições` : ""}
                {l.preco_referencia !== null
                  ? ` · referência ${reais(l.preco_referencia)}/${l.unidade || "un"}`
                  : ""}
              </span>
            </span>
            <select
              className="field"
              aria-label={`Tipo de ${l.descricao}`}
              value={l.tipo_linha}
              onChange={(e) => setTipos((t) => ({ ...t, [k]: e.target.value as TipoLinha }))}
            >
              <option value="material">Material</option>
              <option value="mao_de_obra">Mão de obra</option>
            </select>
          </li>
        ))}
      </ul>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn min-h-12 w-full"
        disabled={ocupado}
        onClick={() => void criar()}
      >
        Criar pedido e convidar fornecedores
      </button>
    </section>
  );
}
