// Pedido avulso: compra de emergência sem cotação, com justificativa e abaixo do limite configurado.
// Pode atender uma requisição da obra (os itens vêm dela e a requisição anda junto).
import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { lerNumero } from "@/lib/importar-cronograma";
import { reais } from "@/lib/moeda";
import { numeroSup } from "@/lib/suprimentos";
import { faltaCotar } from "@/lib/suprimentos-fluxo";
import {
  listarFornecedores,
  listarRequisicoes,
  nomeFornecedor,
  numeroOc,
  type Fornecedor,
  type Requisicao,
} from "@/lib/cotacoes-store";
import { criarPedidoAvulso } from "@/lib/pedidos-store";
import { avisarPedido, avisoSilencioso } from "@/lib/suprimentos-store";

interface Linha {
  chave: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  valor: string;
  demanda_item_id: string | null;
}
const linhaVazia = (): Linha => ({
  chave: crypto.randomUUID(),
  descricao: "",
  unidade: "",
  quantidade: "",
  valor: "",
  demanda_item_id: null,
});

export function PedidoAvulso({
  obras,
  obraInicial,
  limite,
  onFechar,
  onCriado,
}: {
  obras: { id: string; nome: string }[];
  obraInicial: string;
  limite: number;
  onFechar: () => void;
  onCriado: (id: string, msg: string) => void;
}) {
  const [obra, setObra] = useState(obraInicial);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [fornecedor, setFornecedor] = useState("");
  const [requisicoes, setRequisicoes] = useState<Requisicao[]>([]);
  const [reqId, setReqId] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([linhaVazia()]);
  const [justificativa, setJustificativa] = useState("");
  const [entrega, setEntrega] = useState("");
  const [local, setLocal] = useState("");
  const [pagamento, setPagamento] = useState("");
  const [frete, setFrete] = useState<"CIF" | "FOB">("CIF");
  const [freteValor, setFreteValor] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    listarFornecedores()
      .then((f) => setFornecedores(f.filter((x) => x.ativo)))
      .catch(() => setFornecedores([]));
    listarRequisicoes()
      .then(setRequisicoes)
      .catch(() => setRequisicoes([]));
  }, []);
  const daObra = requisicoes.filter(
    (r) => r.empreendimento_id === obra && r.itens.some((i) => faltaCotar(i) > 0),
  );
  const usarRequisicao = (id: string) => {
    setReqId(id);
    const r = requisicoes.find((x) => x.id === id);
    if (!r) return;
    setLinhas(
      r.itens
        .filter((i) => faltaCotar(i) > 0 && i.tipo_linha === "material")
        .map((i) => ({
          ...linhaVazia(),
          descricao: i.descricao,
          unidade: i.unidade,
          quantidade: String(faltaCotar(i)).replace(".", ","),
          demanda_item_id: i.id,
        })),
    );
  };
  const muda = (chave: string, d: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...d } : l)));
  const total = useMemo(
    () =>
      linhas.reduce((s, l) => s + (lerNumero(l.quantidade) ?? 0) * (lerNumero(l.valor) ?? 0), 0) +
      (frete === "FOB" ? (lerNumero(freteValor) ?? 0) : 0),
    [linhas, frete, freteValor],
  );

  const criar = async () => {
    setErro("");
    if (!fornecedor) return setErro("Escolha o fornecedor.");
    if (justificativa.trim().length < 10)
      return setErro("Explique a emergência (pelo menos 10 letras).");
    const itens = [];
    for (const l of linhas) {
      if (!l.descricao.trim()) continue;
      const q = lerNumero(l.quantidade);
      const v = lerNumero(l.valor);
      if (!q || q <= 0) return setErro(`Quantidade de ${l.descricao}?`);
      if (v === null || v < 0) return setErro(`Valor unitário de ${l.descricao}?`);
      itens.push({
        descricao: l.descricao.trim(),
        unidade: l.unidade.trim(),
        quantidade: q,
        valor_unitario: v,
        demanda_item_id: l.demanda_item_id,
      });
    }
    if (!itens.length) return setErro("Inclua os itens com quantidade e valor.");
    if (total > limite)
      return setErro(`Passa do limite do pedido avulso (${reais(limite)}): faça uma cotação.`);
    setOcupado(true);
    try {
      const r = await criarPedidoAvulso({
        empreendimento_id: obra,
        fornecedor_id: fornecedor,
        justificativa: justificativa.trim(),
        data_entrega_prevista: entrega || null,
        local_entrega: local.trim(),
        condicao_pagamento: pagamento.trim(),
        frete_tipo: frete,
        frete_valor: frete === "FOB" ? (lerNumero(freteValor) ?? 0) : 0,
        observacoes: "",
        itens,
      });
      const falha = reqId ? await avisoSilencioso(avisarPedido(r.id, "pedido_emitido")) : "";
      onCriado(
        r.id,
        `Pedido avulso ${numeroOc(r.numero)} emitido.${falha ? ` Aviso ao solicitante não enviado: ${falha}` : ""}`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível emitir o pedido.");
      setOcupado(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label="Pedido avulso"
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[34rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Pedido avulso (emergência)</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-28">
          <p className="rounded-xl bg-obra-bege p-3 text-sm text-obra-grafite">
            Sem cotação, só para emergência e até {reais(limite)} (com frete). Acima disso, faça uma
            cotação com 3 fornecedores.
          </p>
          {obras.length > 1 && (
            <label className="obra-label">
              Obra
              <select
                className="obra-input mt-1"
                value={obra}
                onChange={(e) => {
                  setObra(e.target.value);
                  setReqId("");
                }}
              >
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {daObra.length > 0 && (
            <label className="obra-label">
              Atende a requisição (opcional)
              <select
                className="obra-input mt-1"
                value={reqId}
                onChange={(e) => usarRequisicao(e.target.value)}
              >
                <option value="">Nenhuma</option>
                {daObra.map((r) => (
                  <option key={r.id} value={r.id}>
                    {numeroSup(r.numero)} · {r.titulo}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="obra-label">
            Fornecedor
            <select
              className="obra-input mt-1"
              value={fornecedor}
              onChange={(e) => setFornecedor(e.target.value)}
            >
              <option value="">Escolha…</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {nomeFornecedor(f)}
                </option>
              ))}
            </select>
          </label>
          <section className="space-y-2" aria-label="Itens">
            <h3 className="font-extrabold text-obra-grafite">Itens</h3>
            {linhas.map((l) => (
              <div key={l.chave} className="space-y-2 rounded-xl border border-obra-borda p-3">
                <div className="flex gap-2">
                  <input
                    className="obra-input"
                    aria-label="Descrição"
                    placeholder="Descrição"
                    value={l.descricao}
                    onChange={(e) => muda(l.chave, { descricao: e.target.value })}
                  />
                  <button
                    type="button"
                    className="obra-icone-btn"
                    aria-label={`Remover ${l.descricao || "item"}`}
                    onClick={() => setLinhas((xs) => xs.filter((x) => x.chave !== l.chave))}
                  >
                    <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    className="obra-input"
                    inputMode="decimal"
                    aria-label="Quantidade"
                    placeholder="Qtd."
                    value={l.quantidade}
                    onChange={(e) => muda(l.chave, { quantidade: e.target.value })}
                  />
                  <input
                    className="obra-input"
                    aria-label="Unidade"
                    placeholder="un"
                    value={l.unidade}
                    onChange={(e) => muda(l.chave, { unidade: e.target.value })}
                  />
                  <input
                    className="obra-input"
                    inputMode="decimal"
                    aria-label="Valor unitário (R$)"
                    placeholder="R$ unit."
                    value={l.valor}
                    onChange={(e) => muda(l.chave, { valor: e.target.value })}
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 text-sm font-bold text-obra-laranja-texto"
              onClick={() => setLinhas((xs) => [...xs, linhaVazia()])}
            >
              <Plus className="h-4 w-4" aria-hidden /> Adicionar item
            </button>
          </section>
          <label className="obra-label">
            Justificativa da emergência
            <textarea
              className="obra-input mt-1 min-h-16"
              value={justificativa}
              placeholder="Ex.: bomba d'água queimou, obra parada"
              onChange={(e) => setJustificativa(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="obra-label">
              Entrega prevista
              <input
                type="date"
                className="obra-input mt-1"
                value={entrega}
                onChange={(e) => setEntrega(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Pagamento
              <input
                className="obra-input mt-1"
                value={pagamento}
                placeholder="Ex.: à vista"
                onChange={(e) => setPagamento(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Frete
              <select
                className="obra-input mt-1"
                value={frete}
                onChange={(e) => setFrete(e.target.value as "CIF" | "FOB")}
              >
                <option value="CIF">CIF (entrega na obra)</option>
                <option value="FOB">FOB (frete à parte)</option>
              </select>
            </label>
            {frete === "FOB" && (
              <label className="obra-label">
                Valor do frete (R$)
                <input
                  className="obra-input mt-1"
                  inputMode="decimal"
                  value={freteValor}
                  onChange={(e) => setFreteValor(e.target.value)}
                />
              </label>
            )}
          </div>
          <label className="obra-label">
            Local de entrega (opcional)
            <input
              className="obra-input mt-1"
              value={local}
              onChange={(e) => setLocal(e.target.value)}
            />
          </label>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
        </div>
        <div className="fixed inset-x-0 bottom-0 border-t border-obra-borda bg-obra-card p-3 sm:left-auto sm:w-[34rem]">
          <button
            type="button"
            className="obra-btn min-h-12 w-full"
            disabled={ocupado}
            onClick={() => void criar()}
          >
            {ocupado ? "Emitindo…" : `Emitir pedido avulso (${reais(total)})`}
          </button>
        </div>
      </div>
    </div>
  );
}
