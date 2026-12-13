// Recebimento de uma demanda de suprimentos no estoque da obra: os itens da demanda já vêm
// preenchidos (o que falta entregar, o custo do pedido, NF e fornecedor), cada um ligado a um item
// do estoque (pelo vínculo já feito, pelo código do insumo ou pelo nome; ou cria o item na hora).
// Gera as entradas no almoxarifado e atualiza a quantidade entregue da demanda.
import { useEffect, useMemo, useState } from "react";
import { PackageCheck, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { listarInsumos, type Insumo } from "@/lib/insumos-store";
import { lerNumero } from "@/lib/importar-cronograma";
import { fmtQtd, r4 } from "@/lib/estoque";
import { reais } from "@/lib/moeda";
import { hojeLocal } from "@/lib/last-planner";
import {
  enviarArquivoEstoque,
  listarAlmoxarifados,
  listarItensEstoque,
  prepararEstoque,
  receberDemanda,
  salvarItemEstoque,
  type Almoxarifado,
  type ItemEstoqueRow,
} from "@/lib/estoque-store";
import { numeroSup } from "@/lib/suprimentos";

interface ItemDemanda {
  id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  quantidade_entregue: number;
  insumo_codigo: string;
  est_item_id?: string | null;
}

interface Linha {
  demandaItem: ItemDemanda;
  itemId: string;
  qtd: string;
  custo: string;
  lote: string;
  validade: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function RecebimentoDemanda({
  demanda,
  itens,
  onFechar,
  onRecebido,
}: {
  demanda: {
    id: string;
    numero: number;
    empreendimento_id: string;
    fornecedor: string;
    valor_comprado: number | null;
    categoria: string;
  };
  itens: ItemDemanda[];
  onFechar: () => void;
  onRecebido: (msg: string) => void;
}) {
  const perfil = usePerfil();
  const [almoxarifados, setAlmoxarifados] = useState<Almoxarifado[]>([]);
  const [almoxId, setAlmoxId] = useState("");
  const [estItens, setEstItens] = useState<ItemEstoqueRow[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [nf, setNf] = useState("");
  const [fornecedor, setFornecedor] = useState(demanda.fornecedor);
  const [data, setData] = useState(hojeLocal());
  const [foto, setFoto] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const padrao = await prepararEstoque(demanda.empreendimento_id);
        const [as, is, ins] = await Promise.all([
          listarAlmoxarifados(),
          listarItensEstoque(),
          listarInsumos().catch(() => [] as Insumo[]),
        ]);
        setAlmoxarifados(
          as.filter(
            (a) =>
              a.ativo &&
              (a.empreendimento_id === demanda.empreendimento_id || a.empreendimento_id === null),
          ),
        );
        setAlmoxId(padrao);
        setEstItens(is);
        setInsumos(ins);
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível abrir o estoque da obra.");
      } finally {
        setCarregado(true);
      }
    })();
  }, [demanda.empreendimento_id]);

  // liga cada item da demanda a um item do estoque e preenche o que falta entregar
  useEffect(() => {
    if (!carregado) return;
    const codigoDoInsumo = new Map(insumos.map((i) => [i.id, i.codigo]));
    const totalQtd = itens.reduce((s, i) => s + i.quantidade, 0);
    const custoUnico =
      demanda.valor_comprado && itens.length === 1 && totalQtd > 0
        ? r4(demanda.valor_comprado / totalQtd)
        : null;
    setLinhas(
      itens.map((i) => {
        const achado =
          (i.est_item_id && estItens.find((e) => e.id === i.est_item_id)) ||
          (i.insumo_codigo &&
            estItens.find(
              (e) => e.insumo_id && codigoDoInsumo.get(e.insumo_id) === i.insumo_codigo,
            )) ||
          estItens.find((e) => e.ativo && norm(e.nome) === norm(i.descricao)) ||
          null;
        const falta = Math.max(0, r4(i.quantidade - i.quantidade_entregue));
        return {
          demandaItem: i,
          itemId: achado?.id ?? "",
          qtd: falta ? String(falta).replace(".", ",") : "",
          custo: custoUnico ? String(custoUnico).replace(".", ",") : "",
          lote: "",
          validade: "",
        };
      }),
    );
  }, [carregado, itens, estItens, insumos, demanda.valor_comprado]);

  const porId = useMemo(() => new Map(estItens.map((e) => [e.id, e])), [estItens]);
  const muda = (k: number, d: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l, j) => (j === k ? { ...l, ...d } : l)));

  const criarItem = async (k: number) => {
    const di = linhas[k]!.demandaItem;
    try {
      const novo = await salvarItemEstoque(null, {
        nome: di.descricao,
        unidade: di.unidade,
        categoria: demanda.categoria,
        insumo_id: insumos.find((x) => x.codigo && x.codigo === di.insumo_codigo)?.id ?? null,
      });
      setEstItens((l) => [...l, novo]);
      muda(k, { itemId: novo.id });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o item.");
    }
  };

  const receber = async () => {
    setErro("");
    const lista = [];
    for (const l of linhas) {
      const q = l.qtd.trim() ? lerNumero(l.qtd) : 0;
      if (q === null || q < 0) return setErro(`Quantidade de ${l.demandaItem.descricao}?`);
      if (!q) continue;
      if (!l.itemId) return setErro(`Escolha o item do estoque de ${l.demandaItem.descricao}.`);
      const it = porId.get(l.itemId)!;
      if (it.controla_lote && !l.lote.trim()) return setErro(`Informe o lote de ${it.nome}.`);
      if (it.controla_validade && !l.validade) return setErro(`Informe a validade de ${it.nome}.`);
      const c = l.custo.trim() ? lerNumero(l.custo) : null;
      if (l.custo.trim() && (c === null || c < 0)) return setErro(`Custo de ${it.nome}?`);
      lista.push({
        demanda_item_id: l.demandaItem.id,
        item_id: l.itemId,
        quantidade: q,
        custo_unitario: c,
        lote: l.lote.trim(),
        validade: l.validade || null,
      });
    }
    if (!lista.length) return setErro("Informe a quantidade recebida de pelo menos um item.");
    setOcupado(true);
    try {
      const almox = almoxarifados.find((a) => a.id === almoxId);
      const fotoPath = foto
        ? await enviarArquivoEstoque(perfil.empresaId, almox?.empreendimento_id ?? null, foto, "nf")
        : null;
      const n = await receberDemanda({
        demandaId: demanda.id,
        almoxarifadoId: almoxId,
        itens: lista,
        notaFiscal: nf.trim(),
        fornecedor: fornecedor.trim(),
        fotoNfPath: fotoPath,
        data,
      });
      onRecebido(
        `${n} ${n === 1 ? "item recebido" : "itens recebidos"} no estoque (${numeroSup(demanda.numero)}).`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível receber.");
    } finally {
      setOcupado(false);
    }
  };

  const total = linhas.reduce((s, l) => s + (lerNumero(l.qtd) ?? 0) * (lerNumero(l.custo) ?? 0), 0);

  return (
    <section
      className="space-y-3 rounded-2xl border-2 border-obra-laranja p-3"
      aria-label="Receber no estoque"
    >
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
          <PackageCheck className="h-5 w-5" aria-hidden /> Receber no estoque
        </h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {!carregado ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : (
        <>
          {almoxarifados.length > 1 && (
            <label className="block">
              <span className="obra-label">Almoxarifado</span>
              <select
                className="field w-full"
                value={almoxId}
                onChange={(e) => setAlmoxId(e.target.value)}
              >
                {almoxarifados.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                    {a.empreendimento_id === null ? " (Central)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="space-y-2">
            {linhas.map((l, k) => {
              const it = l.itemId ? porId.get(l.itemId) : undefined;
              const comLote = !!it && (it.controla_lote || it.controla_validade);
              return (
                <li key={l.demandaItem.id} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
                  <p className="text-sm">
                    <strong className="text-obra-grafite">{l.demandaItem.descricao}</strong>{" "}
                    <span className="text-obra-suave">
                      pedido {fmtQtd(l.demandaItem.quantidade)} {l.demandaItem.unidade} · entregue{" "}
                      {fmtQtd(l.demandaItem.quantidade_entregue)}
                    </span>
                  </p>
                  <div className="flex gap-2">
                    <select
                      className="field min-w-0 flex-1"
                      aria-label={`Item do estoque para ${l.demandaItem.descricao}`}
                      value={l.itemId}
                      onChange={(e) => muda(k, { itemId: e.target.value })}
                    >
                      <option value="">Escolha o item do estoque…</option>
                      {estItens
                        .filter((e) => e.ativo)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nome} ({e.unidade})
                          </option>
                        ))}
                    </select>
                    {!l.itemId && (
                      <button
                        type="button"
                        className="obra-btn-claro min-h-11 shrink-0 text-sm"
                        onClick={() => void criarItem(k)}
                      >
                        Criar item
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="obra-label">Recebido agora</span>
                      <input
                        className="obra-input"
                        inputMode="decimal"
                        value={l.qtd}
                        onChange={(e) => muda(k, { qtd: e.target.value })}
                      />
                    </label>
                    <label className="block">
                      <span className="obra-label">Custo unitário (R$)</span>
                      <input
                        className="obra-input"
                        inputMode="decimal"
                        value={l.custo}
                        onChange={(e) => muda(k, { custo: e.target.value })}
                      />
                    </label>
                    {comLote && (
                      <>
                        <label className="block">
                          <span className="obra-label">Lote</span>
                          <input
                            className="obra-input"
                            value={l.lote}
                            onChange={(e) => muda(k, { lote: e.target.value })}
                          />
                        </label>
                        <label className="block">
                          <span className="obra-label">Validade</span>
                          <input
                            className="obra-input"
                            type="date"
                            value={l.validade}
                            onChange={(e) => muda(k, { validade: e.target.value })}
                          />
                        </label>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">Nota fiscal</span>
              <input className="obra-input" value={nf} onChange={(e) => setNf(e.target.value)} />
            </label>
            <label className="block">
              <span className="obra-label">Data</span>
              <input
                className="obra-input"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </label>
            <label className="col-span-2 block">
              <span className="obra-label">Fornecedor</span>
              <input
                className="obra-input"
                value={fornecedor}
                onChange={(e) => setFornecedor(e.target.value)}
              />
            </label>
            <label className="col-span-2 block">
              <span className="obra-label">Foto da NF</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                className="block min-h-11 w-full text-sm"
                onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          {total > 0 && <p className="text-sm text-obra-suave">Total recebido {reais(total)}</p>}
        </>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn min-h-12 w-full"
        disabled={ocupado || !carregado || !almoxId}
        onClick={() => void receber()}
      >
        Registrar entrada no estoque
      </button>
    </section>
  );
}
