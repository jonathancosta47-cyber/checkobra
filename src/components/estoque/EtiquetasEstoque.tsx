// Etiquetas: PDF A4 com QR por item (e por local) para colar nas prateleiras e baias. O QR leva
// "checkobra:item:<id>" / "checkobra:local:<id>", que a câmera da tela Saldo/Movimentar reconhece.
import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { qrDoItem, qrDoLocal } from "@/lib/estoque";
import { baixarArquivo } from "@/lib/pdf";
import { textoPdf } from "@/lib/pdf-tabela";
import { linhasDoSaldo, type CtxEstoque } from "./contexto";

interface Etiq {
  id: string;
  qr: string;
  titulo: string;
  sub: string;
}

async function gerarPdfEtiquetas(etiquetas: Etiq[]): Promise<Blob> {
  const [{ jsPDF }, QR] = await Promise.all([import("jspdf"), import("qrcode")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  // 3 × 8 por página (63,5 × 33,9 mm, padrão Pimaco A4 3x8 aproximado)
  const cols = 3;
  const lins = 8;
  const w = 66;
  const h = 34;
  const mx = (210 - cols * w) / 2;
  const my = (297 - lins * h) / 2;
  for (let k = 0; k < etiquetas.length; k++) {
    const e = etiquetas[k]!;
    const pos = k % (cols * lins);
    if (k > 0 && pos === 0) pdf.addPage();
    const x = mx + (pos % cols) * w;
    const y = my + Math.floor(pos / cols) * h;
    pdf.setDrawColor(220, 220, 220);
    pdf.rect(x + 1, y + 1, w - 2, h - 2);
    const img = await QR.toDataURL(e.qr, { margin: 0, width: 240, errorCorrectionLevel: "M" });
    pdf.addImage(img, "PNG", x + 3, y + 3, 28, 28);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(40, 40, 40);
    const linhas = pdf.splitTextToSize(textoPdf(e.titulo), w - 36) as string[];
    pdf.text(linhas.slice(0, 4), x + 33, y + 7);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(110, 110, 110);
    pdf.text(
      (pdf.splitTextToSize(textoPdf(e.sub), w - 36) as string[]).slice(0, 2),
      x + 33,
      y + 27,
    );
  }
  return pdf.output("blob");
}

export function EtiquetasEstoque({ ctx }: { ctx: CtxEstoque }) {
  const [tipo, setTipo] = useState<"itens" | "locais">("itens");
  const [quais, setQuais] = useState<"saldo" | "todos">("saldo");
  const [categoria, setCategoria] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const comSaldo = useMemo(() => new Set(linhasDoSaldo(ctx).map((l) => l.item.id)), [ctx]);
  const categorias = [...new Set(ctx.itens.map((i) => i.categoria).filter(Boolean))].sort();
  const locaisDoAlmox = ctx.locais.filter((l) => l.almoxarifado_id === ctx.almox?.id && l.ativo);

  const opcoes: Etiq[] =
    tipo === "itens"
      ? ctx.itens
          .filter(
            (i) =>
              i.ativo &&
              (quais === "todos" || comSaldo.has(i.id)) &&
              (!categoria || i.categoria === categoria),
          )
          .map((i) => ({
            id: i.id,
            qr: qrDoItem(i.id),
            titulo: i.nome,
            sub: [i.codigo, i.unidade, i.categoria].filter(Boolean).join(" · "),
          }))
      : locaisDoAlmox.map((l) => ({
          id: l.id,
          qr: qrDoLocal(l.id),
          titulo: l.nome,
          sub: ctx.almox?.nome ?? "",
        }));
  const escolhidas = marcados.size ? opcoes.filter((o) => marcados.has(o.id)) : opcoes;

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-3 p-3">
        <Pilulas
          label="Etiquetas de"
          opcoes={[
            { v: "itens" as const, l: "Itens" },
            { v: "locais" as const, l: "Locais" },
          ]}
          valor={tipo}
          onChange={(v) => {
            setTipo(v);
            setMarcados(new Set());
          }}
        />
        {tipo === "itens" && (
          <div className="grid grid-cols-2 gap-2">
            <select
              className="field w-full"
              aria-label="Quais itens"
              value={quais}
              onChange={(e) => setQuais(e.target.value as typeof quais)}
            >
              <option value="saldo">Itens deste almoxarifado</option>
              <option value="todos">Todos os itens</option>
            </select>
            <select
              className="field w-full"
              aria-label="Categoria"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
            >
              <option value="">Todas as categorias</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
        <button
          type="button"
          className="obra-btn min-h-12 w-full"
          disabled={!escolhidas.length || ocupado}
          onClick={() => {
            setOcupado(true);
            gerarPdfEtiquetas(escolhidas)
              .then((b) => baixarArquivo(b, `etiquetas-${tipo}-${ctx.hoje}.pdf`))
              .catch(() => ctx.avisar("Não foi possível gerar as etiquetas."))
              .finally(() => setOcupado(false));
          }}
        >
          <Printer className="h-5 w-5" aria-hidden /> Gerar PDF ({escolhidas.length}{" "}
          {escolhidas.length === 1 ? "etiqueta" : "etiquetas"}, 24 por folha A4)
        </button>
        <p className="text-xs text-obra-suave">
          Sem marcar nada, saem todas da lista. Marque para escolher só algumas.
        </p>
      </div>
      {!opcoes.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          {tipo === "locais"
            ? "Nenhum local cadastrado (Configurar › Locais)."
            : "Nenhum item com esses filtros."}
        </p>
      ) : (
        <ul className="obra-card divide-y divide-obra-borda p-0">
          {opcoes.map((o) => (
            <li key={o.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={marcados.has(o.id)}
                  onChange={() =>
                    setMarcados((m) => {
                      const n = new Set(m);
                      if (n.has(o.id)) n.delete(o.id);
                      else n.add(o.id);
                      return n;
                    })
                  }
                />
                <span className="min-w-0">
                  <span className="block font-bold text-obra-grafite">{o.titulo}</span>
                  {o.sub && <span className="block text-xs text-obra-suave">{o.sub}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
