// Exportar os relatórios do estoque: Excel (uma aba por tabela) e PDF (jsPDF, mesmo cabeçalho dos
// outros relatórios). Recebe tabelas já montadas (títulos e linhas de texto/número).
import {
  A4_PAISAGEM,
  cabecalhoDaEmpresa,
  Desenho,
  rodapeDasPaginas,
  type Coluna,
} from "./pdf-tabela";
import { dataBr } from "./last-planner";

export type Celula = string | number | null;
export interface TabelaRelatorio {
  titulo: string;
  colunas: { titulo: string; largura: number; numero?: boolean; casas?: number }[];
  linhas: Celula[][];
}

const fmt = (v: Celula, casas = 2) =>
  v === null
    ? ""
    : typeof v === "number"
      ? v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas })
      : v;

export async function excelRelatorio(tabelas: TabelaRelatorio[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const abas = tabelas.map((t) => ({
    sheet: t.titulo.replace(/[\\/?*[\]:]/g, " ").slice(0, 31),
    columns: t.colunas.map((c) => ({ width: Math.max(8, Math.round(c.largura / 2)) })),
    stickyRowsCount: 1,
    data: [
      t.colunas.map((c) => ({ value: c.titulo, fontWeight: "bold" as const })),
      ...t.linhas.map((l) =>
        l.map((v, k) =>
          v === null
            ? null
            : typeof v === "number"
              ? { value: v, format: t.colunas[k]?.casas === 4 ? "#,##0.####" : "#,##0.00" }
              : { value: v },
        ),
      ),
    ],
  }));
  return writeXlsxFile(abas).toBlob();
}

export async function pdfRelatorio(
  titulo: string,
  cab: { empresa: string; empreendimento: string; periodo: string; emissao: string },
  tabelas: TabelaRelatorio[],
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_PAISAGEM;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa: cab.empresa,
    linhaEsquerda: `Empreendimento: ${cab.empreendimento}`,
    titulo,
    subtitulo: `${cab.periodo} · Emitido em ${dataBr(cab.emissao)}`,
  });
  const d = new Desenho(pdf, L, cabecalho);
  for (const t of tabelas) {
    if (!t.linhas.length) {
      d.titulo(t.titulo);
      d.vazio("Sem dados no período.");
      continue;
    }
    const total = t.colunas.reduce((s, c) => s + c.largura, 0);
    const escala = d.larguraUtil / total;
    const colunas: Coluna<Celula[]>[] = t.colunas.map((c, k) => ({
      titulo: c.titulo,
      largura: c.largura * escala,
      valor: (l) => fmt(l[k] ?? null, c.casas ?? 2) || " ",
      ...(c.numero ? { alinhar: "right" as const } : {}),
    }));
    d.tabela(colunas, t.linhas, { titulo: t.titulo });
  }
  rodapeDasPaginas(pdf, L, titulo);
  return pdf.output("blob");
}
