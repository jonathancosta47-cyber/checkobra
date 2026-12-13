// Cadastro do item do estoque: ligado a um insumo da empresa (opcional), código interno, unidade,
// categoria (as de lead time de suprimentos), controle de lote/validade e código de barras.
import { useEffect, useMemo, useState } from "react";
import { QrCode, X } from "lucide-react";
import { listarInsumos, type Insumo } from "@/lib/insumos-store";
import { salvarItemEstoque, type ItemEstoqueRow } from "@/lib/estoque-store";
import { categoriaSugerida } from "@/lib/suprimentos";
import { LeitorCodigo } from "./LeitorCodigo";
import { categoriasDe, type CtxEstoque } from "./contexto";

const LOTE_SUGERIDO =
  /cimento|argamassa|impermeabiliz|rejunte|cola|tinta|massa|aditivo|selante|resina/i;

export function EditarItem({
  ctx,
  item,
  nomeInicial = "",
  onFechar,
  onSalvo,
}: {
  ctx: CtxEstoque;
  item: ItemEstoqueRow | null;
  nomeInicial?: string;
  onFechar: () => void;
  onSalvo: (i: ItemEstoqueRow) => void | Promise<void>;
}) {
  const [d, setD] = useState({
    nome: item?.nome ?? nomeInicial,
    codigo: item?.codigo ?? "",
    unidade: item?.unidade ?? "",
    categoria: item?.categoria ?? "",
    controla_lote: item?.controla_lote ?? false,
    controla_validade: item?.controla_validade ?? false,
    codigo_barras: item?.codigo_barras ?? "",
    insumo_id: item?.insumo_id ?? null,
    ativo: item?.ativo ?? true,
  });
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [busca, setBusca] = useState("");
  const [camera, setCamera] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    listarInsumos()
      .then((l) => setInsumos(l.filter((i) => i.ativo && i.tipo === "insumo")))
      .catch(() => undefined);
  }, []);
  const ligado = insumos.find((i) => i.id === d.insumo_id);
  const achados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (t.length < 2) return [];
    return insumos
      .filter((i) => i.descricao.toLowerCase().includes(t) || i.codigo.toLowerCase().includes(t))
      .slice(0, 8);
  }, [busca, insumos]);
  const novo = !item;
  const loteSugerido = novo && LOTE_SUGERIDO.test(d.nome) && !d.controla_lote;

  const salvar = async () => {
    if (!d.nome.trim()) return setErro("Informe o nome do item.");
    setOcupado(true);
    setErro("");
    try {
      const salvo = await salvarItemEstoque(item?.id ?? null, {
        ...d,
        nome: d.nome.trim(),
        codigo: d.codigo.trim(),
        unidade: d.unidade.trim(),
        categoria: d.categoria.trim(),
        codigo_barras: d.codigo_barras.trim(),
      });
      await onSalvo(salvo);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label={novo ? "Novo item" : "Editar item"}>
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">
          {novo ? "Novo item do estoque" : "Cadastro do item"}
        </h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="space-y-1">
        <span className="obra-label">Insumo do cadastro da empresa (opcional)</span>
        {ligado ? (
          <p className="flex items-center justify-between gap-2 rounded-xl bg-obra-fundo p-2 text-sm">
            <span>
              <strong>{ligado.codigo}</strong> {ligado.descricao}
            </span>
            <button
              type="button"
              className="obra-link min-h-11"
              onClick={() => setD({ ...d, insumo_id: null })}
            >
              Desligar
            </button>
          </p>
        ) : (
          <>
            <input
              className="obra-input"
              placeholder="Buscar insumo por código ou descrição"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar insumo"
            />
            {achados.length > 0 && (
              <ul className="divide-y divide-obra-borda rounded-xl border border-obra-borda">
                {achados.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      className="block min-h-11 w-full px-3 py-2 text-left text-sm"
                      onClick={() => {
                        setBusca("");
                        setD({
                          ...d,
                          insumo_id: i.id,
                          nome: d.nome || i.descricao,
                          unidade: d.unidade || i.unidade,
                          codigo: d.codigo || i.codigo,
                          categoria:
                            d.categoria || (categoriaSugerida(i.descricao, ctx.leadTimes) ?? ""),
                        });
                      }}
                    >
                      <strong>{i.codigo}</strong> {i.descricao}{" "}
                      <span className="text-obra-suave">({i.unidade})</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <label className="block">
        <span className="obra-label">Nome</span>
        <input
          className="obra-input"
          value={d.nome}
          onChange={(e) => setD({ ...d, nome: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Código interno</span>
          <input
            className="obra-input"
            value={d.codigo}
            onChange={(e) => setD({ ...d, codigo: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Unidade</span>
          <input
            className="obra-input"
            placeholder="sc, kg, m³, un"
            value={d.unidade}
            onChange={(e) => setD({ ...d, unidade: e.target.value })}
          />
        </label>
        <label className="col-span-2 block">
          <span className="obra-label">Categoria (lead time de compra)</span>
          <input
            className="obra-input"
            list="est-categorias"
            value={d.categoria}
            onChange={(e) => setD({ ...d, categoria: e.target.value })}
          />
          <datalist id="est-categorias">
            {categoriasDe(ctx.leadTimes).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="col-span-2 block">
          <span className="obra-label">Código de barras / QR</span>
          <span className="flex gap-2">
            <input
              className="obra-input flex-1"
              value={d.codigo_barras}
              onChange={(e) => setD({ ...d, codigo_barras: e.target.value })}
            />
            <button
              type="button"
              className="obra-btn-claro min-h-11 shrink-0"
              aria-label="Ler o código de barras pela câmera"
              onClick={() => setCamera(true)}
            >
              <QrCode className="h-5 w-5" aria-hidden />
            </button>
          </span>
        </label>
      </div>
      <div className="space-y-1">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={d.controla_lote}
            onChange={(e) => setD({ ...d, controla_lote: e.target.checked })}
          />
          Controla lote
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={d.controla_validade}
            onChange={(e) => setD({ ...d, controla_validade: e.target.checked })}
          />
          Controla validade (sai primeiro o que vence primeiro)
        </label>
        {loteSugerido && (
          <p className="text-xs text-obra-suave">
            Dica: cimento, argamassa e impermeabilizante costumam ter lote e validade.
          </p>
        )}
        {!novo && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={d.ativo}
              onChange={(e) => setD({ ...d, ativo: e.target.checked })}
            />
            Ativo
          </label>
        )}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="obra-btn" disabled={ocupado} onClick={() => void salvar()}>
          Salvar item
        </button>
      </div>
      {camera && (
        <LeitorCodigo
          onFechar={() => setCamera(false)}
          onLer={(c) => {
            setCamera(false);
            setD((x) => ({ ...x, codigo_barras: c }));
          }}
        />
      )}
    </section>
  );
}
