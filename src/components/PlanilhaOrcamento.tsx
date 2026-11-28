import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { linhasVisiveis, type No, type Totais } from "@/lib/orcamento";
import { percentual, quantidade, valor2 } from "@/lib/moeda";
import { lerNumero } from "@/lib/importar-cronograma";

// Planilha em árvore: etapas recolhíveis, quantidade editável na linha, cabeçalho e rodapé fixos.
// Funciona no celular (rolagem horizontal) e no computador (tabela inteira).
export function PlanilhaOrcamento({
  raiz,
  totais,
  editavel,
  selecionado,
  onSelecionar,
  onQuantidade,
}: {
  raiz: No[];
  totais: Totais;
  editavel: boolean;
  selecionado: string | null;
  onSelecionar: (id: string | null) => void;
  onQuantidade: (id: string, q: number) => void;
}) {
  const [recolhidas, setRecolhidas] = useState<Set<string>>(new Set());
  const linhas = linhasVisiveis(raiz, recolhidas);
  const alternar = (id: string) =>
    setRecolhidas((r) => {
      const n = new Set(r);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const etapas = raiz.filter((n) => n.filhos.length || n.item.tipo === "etapa");

  if (!raiz.length)
    return (
      <p className="obra-card p-5 text-center text-sm text-obra-suave">
        Planilha vazia. Comece adicionando uma etapa e os itens dela.
      </p>
    );

  return (
    <div className="obra-card overflow-hidden p-0">
      {etapas.length > 0 && (
        <div className="flex gap-2 border-b border-obra-borda p-2 text-sm">
          <button type="button" className="obra-link px-2" onClick={() => setRecolhidas(new Set())}>
            Abrir todas
          </button>
          <button
            type="button"
            className="obra-link px-2"
            onClick={() => setRecolhidas(new Set(etapas.map((e) => e.item.id)))}
          >
            Recolher todas
          </button>
        </div>
      )}
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1180px] table-fixed border-separate border-spacing-0 text-sm">
          {/* larguras fixas: a descrição fica com o espaço que sobra */}
          <colgroup>
            {[96, 80, 72, null, 52, 104, 100, 112, 108, 120, 68].map((w, k) => (
              <col key={k} style={w ? { width: w } : undefined} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-obra-bege text-left text-xs text-obra-grafite">
            <tr>
              {[
                ["Item", ""],
                ["Código", ""],
                ["Fonte", ""],
                ["Descrição", ""],
                ["Un.", ""],
                ["Qtd.", "text-right"],
                ["Custo unit.", "text-right"],
                ["Custo total", "text-right"],
                ["Preço unit. c/ BDI", "text-right"],
                ["Preço total", "text-right"],
                ["% total", "text-right"],
              ].map(([t, c]) => (
                <th
                  key={t}
                  scope="col"
                  className={`border-b border-obra-borda px-2 py-2 font-extrabold ${c}`}
                >
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((n) => {
              const etapa = n.item.tipo === "etapa" || n.filhos.length > 0;
              const sel = selecionado === n.item.id;
              return (
                <tr
                  key={n.item.id}
                  onClick={() => onSelecionar(sel ? null : n.item.id)}
                  aria-selected={sel}
                  className={`cursor-pointer ${etapa ? "bg-obra-fundo font-extrabold" : ""} ${sel ? "outline outline-2 -outline-offset-2 outline-obra-laranja" : ""}`}
                >
                  <td className="border-b border-obra-borda px-2 py-1.5 align-top whitespace-nowrap">
                    <span className="flex items-center" style={{ paddingLeft: (n.nivel - 1) * 10 }}>
                      {etapa ? (
                        <button
                          type="button"
                          className="-ml-1 flex h-8 w-8 items-center justify-center rounded-lg"
                          aria-label={
                            recolhidas.has(n.item.id) ? `Abrir ${n.numero}` : `Recolher ${n.numero}`
                          }
                          aria-expanded={!recolhidas.has(n.item.id)}
                          onClick={(e) => {
                            e.stopPropagation();
                            alternar(n.item.id);
                          }}
                        >
                          {recolhidas.has(n.item.id) ? (
                            <ChevronRight className="h-4 w-4" aria-hidden />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden />
                          )}
                        </button>
                      ) : null}
                      {n.numero}
                    </span>
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 align-top font-mono text-xs">
                    {etapa ? "" : n.item.codigo}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 align-top text-xs">
                    {etapa ? "" : n.item.fonte}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 align-top">
                    {n.item.descricao}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 align-top">
                    {etapa ? "" : n.item.unidade}
                  </td>
                  <td className="border-b border-obra-borda px-1 py-1 text-right align-top">
                    {etapa ? (
                      ""
                    ) : editavel ? (
                      <CampoQuantidade
                        valor={Number(n.item.quantidade)}
                        rotulo={`Quantidade do item ${n.numero}`}
                        onSalvar={(q) => onQuantidade(n.item.id, q)}
                      />
                    ) : (
                      quantidade(Number(n.item.quantidade), 4)
                    )}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 text-right align-top tabular-nums">
                    {etapa ? "" : valor2(n.custoUnitario)}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 text-right align-top tabular-nums">
                    {valor2(n.custoTotal)}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 text-right align-top tabular-nums">
                    {etapa ? "" : valor2(n.precoUnitario)}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 text-right align-top tabular-nums">
                    {valor2(n.precoTotal)}
                  </td>
                  <td className="border-b border-obra-borda px-2 py-1.5 text-right align-top tabular-nums">
                    {percentual(n.percentual, 1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 bg-obra-grafite text-white">
            <tr className="font-extrabold">
              <td colSpan={7} className="px-2 py-2">
                Total geral
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{valor2(totais.custo)}</td>
              <td className="px-2 py-2 text-right text-xs font-bold opacity-80">
                BDI {valor2(totais.bdiValor)}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{valor2(totais.preco)}</td>
              <td className="px-2 py-2 text-right">100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// Quantidade editada na própria linha (aceita 1.234,5678 ou 1234.5678; até 7 casas).
function CampoQuantidade({
  valor,
  rotulo,
  onSalvar,
}: {
  valor: number;
  rotulo: string;
  onSalvar: (q: number) => void;
}) {
  const formatar = (v: number) => quantidade(v).replace(/\./g, "");
  const [texto, setTexto] = useState(formatar(valor));
  const [erro, setErro] = useState(false);
  useEffect(() => setTexto(formatar(valor)), [valor]);
  const salvar = () => {
    const n = lerNumero(texto);
    if (n === null || Number.isNaN(n) || n < 0) {
      setErro(true);
      return;
    }
    setErro(false);
    const q = Math.round(n * 1e7) / 1e7; // até 7 casas
    if (q !== valor) onSalvar(q);
  };
  return (
    <input
      className={`h-9 w-full min-w-24 rounded-lg border bg-obra-card px-2 text-right text-sm tabular-nums ${erro ? "border-obra-nc" : "border-obra-borda-campo"}`}
      inputMode="decimal"
      aria-label={rotulo}
      aria-invalid={erro || undefined}
      value={texto}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setTexto(formatar(valor));
          setErro(false);
        }
      }}
    />
  );
}
