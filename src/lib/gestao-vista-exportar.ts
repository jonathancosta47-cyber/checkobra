// Gestão à Vista: a mesma matriz em PDF A3 paisagem (desenhado com o jsPDF, colunas que não cabem
// continuam nas páginas seguintes, sempre com a coluna de pavimentos) e em Excel.
import {
  chaveCelula,
  linhasDaCelula,
  matrizEmTabela,
  ROTULO_STATUS_GV,
  STATUS_GV,
  type MatrizGV,
  type OpcoesGV,
  type StatusGV,
} from "./gestao-vista";
import { dataBr } from "./last-planner";
import {
  cabecalhoDaEmpresa,
  COR,
  rodapeDasPaginas,
  textoPdf,
  type Cor,
  type Layout,
} from "./pdf-tabela";

const A3: Layout = {
  orientacao: "landscape",
  largura: 420,
  altura: 297,
  margem: 10,
  topo: 33,
  limite: 280,
};

export const COR_STATUS: Record<StatusGV, { fundo: Cor; texto: Cor; marca: string }> = {
  concluido: { fundo: [220, 240, 226], texto: [23, 107, 58], marca: "OK" },
  em_dia: { fundo: [222, 234, 247], texto: [31, 86, 150], marca: "" },
  alerta: { fundo: [252, 236, 205], texto: [140, 84, 10], marca: "!" },
  atrasado: { fundo: [251, 229, 227], texto: [169, 46, 37], marca: "X" },
  vencido: { fundo: [255, 255, 255], texto: [169, 46, 37], marca: "!!" },
  futuro: { fundo: [255, 255, 255], texto: [107, 101, 96], marca: "" },
};

// Quantas colunas de atividade cabem por página e em quantas "faixas" a matriz se divide.
export function faixasDeColunas(n: number, largura: number, minima = 24): number[][] {
  const porPagina = Math.max(1, Math.floor(largura / minima));
  const faixas: number[][] = [];
  for (let i = 0; i < n; i += porPagina)
    faixas.push(Array.from({ length: Math.min(porPagina, n - i) }, (_, k) => i + k));
  return faixas.length ? faixas : [[]];
}

export async function gerarPdfGestaoVista(
  m: MatrizGV,
  o: OpcoesGV & { empresa: string; empreendimento: string; torre: string; hoje: string },
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" });
  const cabecalho = await cabecalhoDaEmpresa(pdf, A3, {
    empresa: o.empresa,
    linhaEsquerda: `Empreendimento: ${o.empreendimento}${o.torre ? ` · ${o.torre}` : ""}`,
    titulo: "Gestão à Vista",
    subtitulo: `Emitido em ${dataBr(o.hoje)} · início previsto e % de evolução · CheckObra`,
  });
  const mg = A3.margem;
  const larguraPav = 26;
  const area = A3.largura - 2 * mg - larguraPav;
  const faixas = faixasDeColunas(m.colunas.length, area);
  const linhasTexto = 2 + (o.termino ? 1 : 0) + (o.inicioReal ? 1 : 0) + (o.base ? 1 : 0);
  const altLinha = 2.6 * linhasTexto + 2.4;
  const altCab = 12;
  let primeira = true;

  for (const faixa of faixas) {
    const w = faixa.length ? Math.min(40, area / faixa.length) : area;
    const novaPagina = () => {
      if (!primeira) pdf.addPage("a3", "landscape");
      primeira = false;
      cabecalho();
      let x = mg;
      pdf.setFillColor(...COR.bege);
      pdf.rect(mg, A3.topo, larguraPav + w * faixa.length, altCab, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...COR.grafite);
      pdf.text("Pavimento", x + 1, A3.topo + 7);
      x += larguraPav;
      for (const k of faixa) {
        const linhas = pdf.splitTextToSize(textoPdf(m.colunas[k]!.rotulo), w - 2) as string[];
        pdf.text(linhas.slice(0, 3), x + 1, A3.topo + 3.5);
        x += w;
      }
      return A3.topo + altCab;
    };
    let y = novaPagina();
    for (const l of m.linhas) {
      if (y + altLinha > A3.limite - 10) y = novaPagina();
      pdf.setDrawColor(...COR.borda);
      pdf.setLineWidth(0.2);
      pdf.line(mg, y + altLinha, mg + larguraPav + w * faixa.length, y + altLinha);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...COR.grafite);
      pdf.text(textoPdf(l.rotulo), mg + 1, y + 4);
      let x = mg + larguraPav;
      for (const k of faixa) {
        const c = m.colunas[k]!;
        const cel = m.celulas.get(chaveCelula(l.chave, c.chave));
        if (cel) {
          const cor = COR_STATUS[cel.status];
          pdf.setFillColor(...cor.fundo);
          pdf.setDrawColor(...cor.texto);
          pdf.setLineWidth(cel.status === "vencido" ? 0.4 : 0.1);
          pdf.rect(x + 0.4, y + 0.4, w - 0.8, altLinha - 0.8, "FD");
          pdf.setTextColor(...cor.texto);
          pdf.setFontSize(6.5);
          linhasDaCelula(cel, o).forEach((t, i) => {
            pdf.setFont("helvetica", i === 0 ? "bold" : "normal");
            pdf.text(
              textoPdf(i === 0 && cor.marca ? `${cor.marca} ${t}` : t),
              x + 1.2,
              y + 3.2 + i * 2.6,
            );
          });
          // barra de progresso
          const pct = Math.max(0, Math.min(100, cel.executado ?? 0));
          pdf.setFillColor(225, 225, 225);
          pdf.rect(x + 1.2, y + altLinha - 1.9, w - 2.4, 0.8, "F");
          pdf.setFillColor(...cor.texto);
          pdf.rect(x + 1.2, y + altLinha - 1.9, ((w - 2.4) * pct) / 100, 0.8, "F");
        }
        x += w;
      }
      y += altLinha;
    }
    // legenda
    let lx = mg;
    const ly = Math.min(y + 4, A3.limite - 4);
    pdf.setFontSize(7);
    for (const s of STATUS_GV) {
      const cor = COR_STATUS[s];
      pdf.setFillColor(...cor.fundo);
      pdf.setDrawColor(...cor.texto);
      pdf.setLineWidth(0.3);
      pdf.rect(lx, ly, 6, 3.5, "FD");
      pdf.setTextColor(...cor.texto);
      pdf.setFont("helvetica", "bold");
      if (cor.marca) pdf.text(cor.marca, lx + 3, ly + 2.6, { align: "center" });
      pdf.setTextColor(...COR.grafite);
      pdf.setFont("helvetica", "normal");
      const t = textoPdf(ROTULO_STATUS_GV[s]);
      pdf.text(t, lx + 7.5, ly + 2.7);
      lx += 12 + pdf.getTextWidth(t);
    }
  }
  rodapeDasPaginas(pdf, A3, `Gestão à Vista — ${o.empreendimento}`);
  return pdf.output("blob");
}

export async function gerarExcelGestaoVista(m: MatrizGV, o: OpcoesGV): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const tabela = matrizEmTabela(m, o);
  const status = m.linhas.map((l) =>
    m.colunas.map((c) => m.celulas.get(chaveCelula(l.chave, c.chave))?.status ?? null),
  );
  const hex = (c: Cor) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const dados = tabela.map((linha, i) =>
    linha.map((v, k) => {
      const s = i > 0 && k > 0 ? status[i - 1]![k - 1] : null;
      return {
        value: v,
        wrap: true,
        ...(i === 0 || k === 0 ? { fontWeight: "bold" as const } : {}),
        ...(s
          ? { backgroundColor: hex(COR_STATUS[s].fundo), color: hex(COR_STATUS[s].texto) }
          : {}),
      };
    }),
  );
  return writeXlsxFile(dados, {
    sheet: "Gestão à Vista",
    columns: [{ width: 16 }, ...m.colunas.map(() => ({ width: 18 }))],
    stickyRowsCount: 1,
    stickyColumnsCount: 1,
  }).toBlob();
}
