// Caixa de entrada de suprimentos: requisições enviadas pela obra e já recebidas, com o que falta
// cotar de cada item. "Nova cotação" junta uma ou várias requisições (de uma ou mais obras): itens
// iguais da mesma obra somam as quantidades, guardando de qual requisição veio cada parte, e cada
// item pode entrar só em parte (o resto vai para outra cotação). O preço de referência vem do
// orçamento vigente da obra.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileStack, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { SeloStatusReq } from "@/components/suprimentos/fluxo";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { numeroSup } from "@/lib/suprimentos";
import { faltaCotar, partesEscolhidas } from "@/lib/suprimentos-fluxo";
import { receberRequisicao } from "@/lib/requisicoes-store";
import { avisarStatus, avisoSilencioso } from "@/lib/suprimentos-store";
import {
  consolidarItens,
  itemDeReferencia,
  type ItemConsolidado,
  type TipoLinha,
} from "@/lib/equalizacao";
import {
  criarPedido,
  itensDoOrcamentoVigente,
  listarRequisicoes,
  numeroPedido,
  rotuloCotacao,
  type ItemOrcamentoRef,
  type Requisicao,
} from "@/lib/cotacoes-store";

const temFalta = (r: Requisicao) => r.itens.some((i) => faltaCotar(i) > 0);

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
  const [soAcotar, setSoAcotar] = useState(true);
  const [obra, setObra] = useState("");
  const carregar = useCallback(
    () =>
      listarRequisicoes()
        .then(setLista)
        .catch(() => setLista([])),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const visiveis = (lista ?? []).filter(
    (r) => (!soAcotar || temFalta(r)) && (!obra || r.empreendimento_id === obra),
  );
  const escolhidas = (lista ?? []).filter((r) => marcadas.has(r.id));
  const obrasNaLista = [...new Set((lista ?? []).map((r) => r.empreendimento_id))];

  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center justify-between gap-2 p-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={soAcotar}
            onChange={(e) => setSoAcotar(e.target.checked)}
          />
          Só as que têm item a cotar
        </label>
        {obrasNaLista.length > 1 && (
          <select
            aria-label="Obra"
            className="field text-sm font-semibold"
            value={obra}
            onChange={(e) => setObra(e.target.value)}
          >
            <option value="">Todas as obras</option>
            {obrasNaLista.map((o) => (
              <option key={o} value={o}>
                {obras.get(o) ?? "—"}
              </option>
            ))}
          </select>
        )}
        {gestor && (
          <button
            type="button"
            className="obra-btn min-h-12"
            disabled={!marcadas.size}
            onClick={() => setGerar(true)}
          >
            <FileStack className="h-5 w-5" aria-hidden /> Nova cotação ({marcadas.size})
          </button>
        )}
      </div>
      {gerar && escolhidas.length > 0 && (
        <NovaCotacao
          requisicoes={escolhidas}
          obras={obras}
          onFechar={() => setGerar(false)}
          onCriado={onCriado}
          onDesatualizado={() => void carregar()}
        />
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhuma requisição esperando cotação. As requisições chegam da obra pela aba Requisições.
        </p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map((r) => {
            const on = marcadas.has(r.id);
            const podeMarcar = gestor && temFalta(r);
            return (
              <li key={r.id} className={`obra-card p-3 ${on ? "ring-2 ring-obra-laranja" : ""}`}>
                <label className={`flex gap-3 ${podeMarcar ? "cursor-pointer" : ""}`}>
                  {gestor && (
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 shrink-0"
                      checked={on}
                      disabled={!podeMarcar}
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
                      <SeloStatusReq status={r.status} />
                    </span>
                    <span className="block text-xs text-obra-suave">
                      {obras.get(r.empreendimento_id) ?? ""}
                      {r.data_necessaria ? ` · na obra em ${dataBr(r.data_necessaria)}` : ""}
                      {r.categoria ? ` · ${r.categoria}` : ""}
                    </span>
                    <span className="block text-sm">
                      {r.itens.length
                        ? r.itens
                            .map((i) => {
                              const f = faltaCotar(i);
                              const qtd = `${i.quantidade.toLocaleString("pt-BR")} ${i.unidade} ${i.descricao}`;
                              return f === i.quantidade
                                ? qtd
                                : f === 0
                                  ? `${qtd} (cotado)`
                                  : `${qtd} (falta cotar ${f.toLocaleString("pt-BR")})`;
                            })
                            .join(" · ")
                        : "Sem itens"}
                    </span>
                    {r.pedidos.length > 0 && (
                      <span className="flex flex-wrap gap-1">
                        {r.pedidos.map((p) => (
                          <Etiqueta
                            key={p.id}
                            tom={p.status === "cancelado" ? "aberta" : "andamento"}
                          >
                            {numeroPedido(p.numero)} · {rotuloCotacao(p.status, 0)}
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
  partes: { demanda_item_id: string; quantidade: number }[];
};

const numero = (v: string) => {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? undefined : n;
};

function NovaCotacao({
  requisicoes,
  obras,
  onFechar,
  onCriado,
  onDesatualizado,
}: {
  requisicoes: Requisicao[];
  obras: Map<string, string>;
  onFechar: () => void;
  onCriado: (id: string) => void;
  onDesatualizado: () => void;
}) {
  const perfil = usePerfil();
  const [orcamento, setOrcamento] = useState<ItemOrcamentoRef[]>([]);
  const [tipos, setTipos] = useState<Record<string, TipoLinha>>({});
  const [escolha, setEscolha] = useState<Record<string, string>>({});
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

  const todosItens = useMemo(
    () => requisicoes.flatMap((r) => r.itens.map((i) => ({ ...i, r }))),
    [requisicoes],
  );
  const partes = useMemo(
    () =>
      partesEscolhidas(
        todosItens,
        Object.fromEntries(Object.entries(escolha).map(([k, v]) => [k, numero(v)])),
      ),
    [todosItens, escolha],
  );
  const linhas: Linha[] = useMemo(() => {
    const base = consolidarItens(
      todosItens
        .filter((i) => partes.has(i.id))
        .map((i) => ({
          id: i.id,
          empreendimento_id: i.r.empreendimento_id,
          descricao: i.descricao,
          unidade: i.unidade,
          quantidade: partes.get(i.id)!,
          especificacao: i.especificacao,
          insumo_codigo: i.insumo_codigo,
          codigo_sequencia: i.r.codigo_sequencia,
          data_necessaria: i.r.data_necessaria,
          tipo_linha: tipos[i.id] ?? i.tipo_linha,
        })),
    );
    return base.map((l) => {
      const ref = itemDeReferencia(l, orcamento);
      return {
        ...l,
        preco_referencia: ref ? ref.custo_unitario : null,
        referencia_fonte: ref ? "orcamento" : "",
        orcamento_item_id: l.tipo_linha === "mao_de_obra" && ref ? ref.id : null,
        partes: l.origens.map((id) => ({ demanda_item_id: id, quantidade: partes.get(id)! })),
      };
    });
  }, [todosItens, partes, tipos, orcamento]);
  const temMat = linhas.some((l) => l.tipo_linha === "material");
  const temMo = linhas.some((l) => l.tipo_linha === "mao_de_obra");

  const criar = async () => {
    setErro("");
    if (!titulo.trim()) return setErro("Dê um título à cotação.");
    if (!linhas.length) return setErro("Escolha pelo menos um item com quantidade a cotar.");
    setOcupado(true);
    try {
      // as que ainda estavam só "enviadas" são recebidas por suprimentos ao entrar na cotação
      for (const r of requisicoes)
        if (r.status === "enviada" && r.itens.some((i) => partes.has(i.id)))
          await receberRequisicao(r.id, true);
      const id = await criarPedido({
        titulo: titulo.trim(),
        tipo: temMat && temMo ? "material_e_mao_de_obra" : temMo ? "mao_de_obra" : "material",
        compradorId: perfil.id,
        prazoPropostas: prazo || null,
        requisicoes: requisicoes
          .filter((r) => r.itens.some((i) => partes.has(i.id)))
          .map((r) => r.id),
        itens: linhas,
      });
      // aviso ao solicitante: a requisição entrou em cotação (só na primeira cotação dela)
      for (const r of requisicoes)
        if (r.status !== "em_cotacao" && r.itens.some((i) => partes.has(i.id)))
          void avisoSilencioso(avisarStatus(r.id, "em_cotacao"));
      onCriado(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a cotação.");
      onDesatualizado();
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Nova cotação"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">Nova cotação</h3>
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

      <div className="space-y-2">
        <p className="text-sm font-bold text-obra-grafite">
          Quanto de cada item entra nesta cotação
        </p>
        <p className="text-xs text-obra-suave">
          Vem preenchido com o que falta cotar. Diminua para deixar o resto para outra cotação, ou
          ponha 0 para tirar o item.
        </p>
        {requisicoes.map((r) => (
          <fieldset key={r.id} className="space-y-1 rounded-xl bg-obra-fundo p-2">
            <legend className="px-1 text-xs font-bold text-obra-suave">
              {numeroSup(r.numero)} · {obras.get(r.empreendimento_id) ?? ""}
            </legend>
            {r.itens
              .filter((i) => faltaCotar(i) > 0)
              .map((i) => (
                <div
                  key={i.id}
                  className="grid grid-cols-[1fr_6rem_8.5rem] items-center gap-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-obra-grafite">{i.descricao}</span>
                    <span className="text-[11px] text-obra-suave">
                      falta {faltaCotar(i).toLocaleString("pt-BR")} de{" "}
                      {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                    </span>
                  </span>
                  <input
                    className="field text-right text-sm"
                    inputMode="decimal"
                    aria-label={`Quantidade de ${i.descricao} nesta cotação`}
                    placeholder={faltaCotar(i).toLocaleString("pt-BR")}
                    value={escolha[i.id] ?? ""}
                    onChange={(e) => setEscolha((x) => ({ ...x, [i.id]: e.target.value }))}
                  />
                  <select
                    className="field text-sm"
                    aria-label={`Tipo de ${i.descricao}`}
                    value={tipos[i.id] ?? i.tipo_linha}
                    onChange={(e) =>
                      setTipos((t) => ({ ...t, [i.id]: e.target.value as TipoLinha }))
                    }
                  >
                    <option value="material">Material</option>
                    <option value="mao_de_obra">Mão de obra</option>
                  </select>
                </div>
              ))}
          </fieldset>
        ))}
      </div>

      <p className="text-sm text-obra-suave">
        {linhas.length} {linhas.length === 1 ? "item" : "itens"} na cotação (iguais da mesma obra
        somados):
      </p>
      <ul className="divide-y divide-obra-borda text-sm">
        {linhas.map((l, k) => (
          <li key={k} className="py-2">
            <span className="block font-bold text-obra-grafite">
              {l.quantidade.toLocaleString("pt-BR")} {l.unidade} · {l.descricao}
              {l.tipo_linha === "mao_de_obra" ? " (mão de obra)" : ""}
            </span>
            <span className="block text-xs text-obra-suave">
              {obras.get(l.empreendimento_id) ?? ""}
              {l.partes.length > 1 ? ` · ${l.partes.length} requisições` : ""}
              {l.preco_referencia !== null
                ? ` · referência ${reais(l.preco_referencia)}/${l.unidade || "un"}`
                : ""}
            </span>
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
        disabled={ocupado || !linhas.length}
        onClick={() => void criar()}
      >
        Criar cotação e convidar fornecedores
      </button>
    </section>
  );
}
