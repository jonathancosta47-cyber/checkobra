// "Receber pedido": o almoxarife confere o pedido de compra item a item (vem preenchido com o
// pendente), liga cada item a um item do estoque (pelo vínculo já feito ou pelo nome; ou cria na
// hora), registra nota fiscal, foto e divergências (falta, avaria, item errado). As entradas no
// almoxarifado saem com o custo do pedido; recebimento parcial mantém o pedido aberto.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Camera, PackageCheck, X } from "lucide-react";
import { lerNumero } from "@/lib/importar-cronograma";
import { fmtQtd, r4 } from "@/lib/estoque";
import { hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { numeroOc } from "@/lib/cotacoes-store";
import { ROTULO_DIVERGENCIA, type TipoDivergencia } from "@/lib/suprimentos-fluxo";
import {
  listarAlmoxarifados,
  listarItensEstoque,
  prepararEstoque,
  salvarItemEstoque,
  type Almoxarifado,
  type ItemEstoqueRow,
} from "@/lib/estoque-store";
import { receberPedido, type ItemRecebido, type PedidoCompra } from "@/lib/pedidos-store";
import { avisarDivergencia, avisarPedido, avisoSilencioso } from "@/lib/suprimentos-store";

interface Linha {
  itemOcId: string;
  descricao: string;
  unidade: string;
  pedida: number;
  recebida: number;
  valor: number;
  itemId: string;
  qtd: string;
  lote: string;
  validade: string;
  divergencia: TipoDivergencia | "";
  qtdDiv: string;
  obs: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function ReceberPedido({
  oc,
  onFechar,
  onRecebido,
}: {
  oc: PedidoCompra;
  onFechar: () => void;
  onRecebido: (msg: string, divergencias: number) => void;
}) {
  const [almoxarifados, setAlmoxarifados] = useState<Almoxarifado[]>([]);
  const [almoxId, setAlmoxId] = useState("");
  const [estItens, setEstItens] = useState<ItemEstoqueRow[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [nf, setNf] = useState("");
  const [data, setData] = useState(hojeLocal());
  const [foto, setFoto] = useState<File | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const padrao = await prepararEstoque(oc.empreendimento_id);
        const [as, is] = await Promise.all([listarAlmoxarifados(), listarItensEstoque()]);
        setAlmoxarifados(
          as.filter(
            (a) =>
              a.ativo &&
              (a.empreendimento_id === oc.empreendimento_id || a.empreendimento_id === null),
          ),
        );
        setAlmoxId(padrao);
        setEstItens(is);
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível abrir o estoque da obra.");
      } finally {
        setCarregado(true);
      }
    })();
  }, [oc.empreendimento_id]);

  useEffect(() => {
    if (!carregado) return;
    setLinhas(
      oc.itens.map((i) => {
        const achado =
          (i.est_item_id && estItens.find((e) => e.id === i.est_item_id)) ||
          estItens.find((e) => e.ativo && norm(e.nome) === norm(i.descricao)) ||
          null;
        const falta = Math.max(0, r4(i.quantidade - i.quantidade_recebida));
        return {
          itemOcId: i.id,
          descricao: i.descricao,
          unidade: i.unidade,
          pedida: i.quantidade,
          recebida: i.quantidade_recebida,
          valor: i.valor_unitario,
          itemId: achado?.id ?? "",
          qtd: falta ? String(falta).replace(".", ",") : "",
          lote: "",
          validade: "",
          divergencia: "",
          qtdDiv: "",
          obs: "",
        };
      }),
    );
  }, [carregado, oc.itens, estItens]);

  const porId = useMemo(() => new Map(estItens.map((e) => [e.id, e])), [estItens]);
  const muda = (k: number, d: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l, j) => (j === k ? { ...l, ...d } : l)));

  const criarItem = async (k: number) => {
    const l = linhas[k]!;
    try {
      const novo = await salvarItemEstoque(null, { nome: l.descricao, unidade: l.unidade });
      setEstItens((x) => [...x, novo]);
      muda(k, { itemId: novo.id });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o item.");
    }
  };

  const receber = async () => {
    setErro("");
    const lista: ItemRecebido[] = [];
    for (const l of linhas) {
      const q = l.qtd.trim() ? lerNumero(l.qtd) : 0;
      if (q === null || q < 0) return setErro(`Quantidade recebida de ${l.descricao}?`);
      const falta = Math.max(0, r4(l.pedida - l.recebida));
      if (q > falta + 0.00005)
        return setErro(
          `${l.descricao}: recebido (${fmtQtd(q)}) passa do pendente (${fmtQtd(falta)}). Registre o excesso como divergência.`,
        );
      if (q > 0 && !l.itemId) return setErro(`Escolha o item do estoque de ${l.descricao}.`);
      const it = l.itemId ? porId.get(l.itemId) : undefined;
      if (q > 0 && it?.controla_lote && !l.lote.trim())
        return setErro(`Informe o lote de ${it.nome}.`);
      if (q > 0 && it?.controla_validade && !l.validade)
        return setErro(`Informe a validade de ${it.nome}.`);
      const qd = l.qtdDiv.trim() ? lerNumero(l.qtdDiv) : 0;
      if (l.divergencia && (qd === null || qd < 0))
        return setErro(`Quantidade da divergência de ${l.descricao}?`);
      if (!q && !l.divergencia) continue;
      lista.push({
        oc_item_id: l.itemOcId,
        quantidade: q,
        item_id: l.itemId || null,
        ...(l.lote.trim() ? { lote: l.lote.trim() } : {}),
        ...(l.validade ? { validade: l.validade } : {}),
        ...(l.divergencia
          ? {
              divergencia: l.divergencia,
              quantidade_divergencia: qd ?? 0,
              observacao: l.obs.trim(),
            }
          : {}),
      });
    }
    if (!lista.length)
      return setErro("Informe a quantidade recebida ou uma divergência de pelo menos um item.");
    setOcupado(true);
    try {
      const r = await receberPedido({
        oc,
        almoxarifadoId: almoxId,
        itens: lista,
        notaFiscal: nf.trim(),
        fotoNf: foto,
        data,
        observacao: obs.trim(),
      });
      // avisos por e-mail: solicitantes (o material chegou) e comprador (divergência)
      const falhas = (
        await Promise.all([
          r.status !== oc.status ? avisoSilencioso(avisarPedido(oc.id, "entregue")) : "",
          r.divergencias ? avisoSilencioso(avisarDivergencia(oc.id, r.recebimento)) : "",
        ])
      ).filter(Boolean);
      const st =
        r.status === "entregue"
          ? "pedido entregue por completo"
          : r.status === "entregue_parcial"
            ? "entrega parcial: o pedido continua aberto"
            : "nada entrou no estoque";
      onRecebido(
        `${numeroOc(oc.numero)} recebido (${st})${
          r.divergencias ? `, com ${r.divergencias} divergência(s) registrada(s)` : ""
        }.${falhas.length ? ` Aviso por e-mail não enviado: ${falhas[0]}` : ""}`,
        r.divergencias,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível receber.");
    } finally {
      setOcupado(false);
    }
  };

  const total = linhas.reduce((s, l) => s + (lerNumero(l.qtd) ?? 0) * l.valor, 0);

  return (
    <section
      className="space-y-3 rounded-2xl border-2 border-obra-laranja p-3"
      aria-label="Receber pedido no estoque"
    >
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
          <PackageCheck className="h-5 w-5" aria-hidden /> Receber {numeroOc(oc.numero)}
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
              const falta = Math.max(0, r4(l.pedida - l.recebida));
              return (
                <li key={l.itemOcId} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
                  <p className="text-sm">
                    <strong className="text-obra-grafite">{l.descricao}</strong>{" "}
                    <span className="text-obra-suave">
                      pedido {fmtQtd(l.pedida)} {l.unidade} · já recebido {fmtQtd(l.recebida)} ·
                      pendente {fmtQtd(falta)}
                    </span>
                  </p>
                  {falta > 0 && (
                    <>
                      <div className="flex gap-2">
                        <select
                          className="field min-w-0 flex-1"
                          aria-label={`Item do estoque para ${l.descricao}`}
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
                        <p className="self-end pb-3 text-right text-sm text-obra-suave">
                          {reais(l.valor)}/{l.unidade || "un"}
                        </p>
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
                    </>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="obra-label">Divergência</span>
                      <select
                        className="field w-full"
                        value={l.divergencia}
                        onChange={(e) =>
                          muda(k, { divergencia: e.target.value as TipoDivergencia | "" })
                        }
                      >
                        <option value="">Nenhuma</option>
                        {(Object.keys(ROTULO_DIVERGENCIA) as TipoDivergencia[]).map((t) => (
                          <option key={t} value={t}>
                            {ROTULO_DIVERGENCIA[t]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {l.divergencia && (
                      <label className="block">
                        <span className="obra-label">Quantidade</span>
                        <input
                          className="obra-input"
                          inputMode="decimal"
                          value={l.qtdDiv}
                          onChange={(e) => muda(k, { qtdDiv: e.target.value })}
                        />
                      </label>
                    )}
                  </div>
                  {l.divergencia && (
                    <label className="block">
                      <span className="obra-label">O que aconteceu</span>
                      <input
                        className="obra-input"
                        value={l.obs}
                        placeholder="Ex.: 3 sacos rasgados"
                        onChange={(e) => muda(k, { obs: e.target.value })}
                      />
                    </label>
                  )}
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
          </div>
          <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center gap-2 text-sm">
            <Camera className="h-4 w-4" aria-hidden />
            {foto ? `Foto: ${foto.name}` : "Foto da nota fiscal"}
            <input
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              className="hidden"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="block">
            <span className="obra-label">Observação (opcional)</span>
            <input className="obra-input" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          {linhas.some((l) => l.divergencia) && (
            <p className="flex items-start gap-2 rounded-xl bg-obra-bege p-3 text-sm text-obra-grafite">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />O comprador é avisado
              das divergências.
            </p>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <button
            type="button"
            className="obra-btn min-h-12 w-full"
            disabled={ocupado || !almoxId}
            onClick={() => void receber()}
          >
            {ocupado ? "Recebendo…" : `Confirmar recebimento${total ? ` (${reais(total)})` : ""}`}
          </button>
        </>
      )}
    </section>
  );
}
