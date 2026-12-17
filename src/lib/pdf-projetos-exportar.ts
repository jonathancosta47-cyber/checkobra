// Exportações do visualizador de PDF:
//  • o PDF original com as marcações desenhadas por cima (pdf-lib, MIT: o desenho continua vetorial
//    e o arquivo do projetista não é alterado no servidor), cada marcação com o número da lista;
//  • a lista de marcações e apontamentos do documento (jsPDF, no padrão dos relatórios do app).
import { MARCA, rgb as rgbHex } from "./cores";
import {
  caminhoNuvem,
  listaDoDocumento,
  pontaDaSeta,
  raioNuvem,
  situacaoApontamento,
  type CartaoDoPdf,
  type MarcacaoBase,
  type Ponto,
} from "./pdf-projetos";
import { rotuloPrioridade } from "./projetos";
import {
  A4_PAISAGEM,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";

const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export async function pdfComMarcacoes(
  original: ArrayBuffer,
  marcacoes: MarcacaoBase[],
  cartoes: CartaoDoPdf[],
  rodape: string,
): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.load(original, { ignoreEncryption: true });
  const fonte = await doc.embedFont(StandardFonts.HelveticaBold);
  const cor = (hex: string) => {
    const [r, g, b] = rgbHex(hex);
    return rgb(r / 255, g / 255, b / 255);
  };
  const { linhas } = listaDoDocumento(marcacoes, cartoes);
  const paginas = doc.getPages();
  for (const l of linhas) {
    const m = l.marcacao;
    const pag = paginas[m.pagina - 1];
    if (!pag) continue;
    const { y: yBase, width, height } = pag.getMediaBox();
    const topo = yBase + height;
    const c = cor(m.cor);
    // tamanhos proporcionais à folha: legíveis tanto no A4 quanto no A0
    const k = Math.max(1, Math.max(width, height) / 842);
    const esp = 1.6 * k;
    const tam = 9 * k;
    // pdf-lib desenha caminhos SVG com o y para baixo a partir de (x, y): converte do PDF
    const svg = (p: Ponto): Ponto => [p[0], topo - p[1]];
    const [a, b] = m.pontos as [Ponto, Ponto | undefined];
    if (!a) continue;
    if (m.tipo === "retangulo" && b) {
      pag.drawRectangle({
        x: Math.min(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        width: Math.abs(b[0] - a[0]),
        height: Math.abs(b[1] - a[1]),
        borderColor: c,
        borderWidth: esp,
      });
    } else if (m.tipo === "nuvem" && b) {
      pag.drawSvgPath(caminhoNuvem(svg(a), svg(b), raioNuvem(a, b)), {
        x: 0,
        y: topo,
        borderColor: c,
        borderWidth: esp,
      });
    } else if (m.tipo === "seta" && b) {
      pag.drawLine({
        start: { x: a[0], y: a[1] },
        end: { x: b[0], y: b[1] },
        color: c,
        thickness: esp,
      });
      for (const p of pontaDaSeta(a, b, 10 * k)) {
        pag.drawLine({
          start: { x: b[0], y: b[1] },
          end: { x: p[0], y: p[1] },
          color: c,
          thickness: esp,
        });
      }
    } else if (m.tipo === "caneta" && m.pontos.length > 1) {
      const d = m.pontos
        .map((p, i) => `${i ? "L" : "M"} ${svg(p)[0].toFixed(2)} ${svg(p)[1].toFixed(2)}`)
        .join(" ");
      pag.drawSvgPath(d, { x: 0, y: topo, borderColor: c, borderWidth: esp });
    }
    if (m.texto.trim()) {
      pag.drawText(textoPdf(m.texto.trim()).slice(0, 300), {
        x: a[0] + (m.tipo === "texto" ? 10 * k : 2 * k),
        y: a[1] + (m.tipo === "texto" ? -3 * k : 4 * k),
        size: tam,
        font: fonte,
        color: c,
        maxWidth: 220 * k,
        lineHeight: tam * 1.2,
      });
    }
    // número da marcação (o mesmo da lista)
    const n = String(l.numero);
    const [nx, ny] = m.tipo === "seta" && b ? b : a;
    pag.drawCircle({ x: nx, y: ny, size: 7 * k, color: c });
    pag.drawText(n, {
      x: nx - fonte.widthOfTextAtSize(n, 8 * k) / 2,
      y: ny - 3 * k,
      size: 8 * k,
      font: fonte,
      color: rgb(1, 1, 1),
    });
  }
  for (const [i, p] of paginas.entries()) {
    const { x, y } = p.getMediaBox();
    p.drawText(textoPdf(`${rodape} · marcações CheckObra · p. ${i + 1}`), {
      x: x + 8,
      y: y + 6,
      size: 6,
      font: fonte,
      color: cor(MARCA.textoSuave),
    });
  }
  const bytes = await doc.save();
  return new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" });
}

export async function pdfListaApontamentos(p: {
  empresa: string;
  empreendimento: string;
  codigo: string;
  revisao: string;
  titulo: string;
  marcacoes: MarcacaoBase[];
  cartoes: CartaoDoPdf[];
  nomes: Record<string, string>;
}): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_PAISAGEM;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const cab = await cabecalhoDaEmpresa(pdf, L, {
    empresa: p.empresa,
    linhaEsquerda: `Empreendimento: ${p.empreendimento}`,
    titulo: "Marcações e apontamentos",
    subtitulo: `${p.codigo} ${p.revisao}${p.titulo ? ` · ${p.titulo}` : ""}`,
  });
  const dd = new Desenho(pdf, L, cab);
  const { linhas, soltos } = listaDoDocumento(p.marcacoes, p.cartoes, p.nomes);
  type Linha = (typeof linhas)[number];
  if (!linhas.length) dd.vazio("Nenhuma marcação neste documento.");
  else
    dd.tabela<Linha>(
      [
        { titulo: "Nº", largura: 10, alinhar: "center", valor: (l) => String(l.numero) },
        { titulo: "Pág.", largura: 12, alinhar: "center", valor: (l) => String(l.pagina) },
        { titulo: "Marcação", largura: 30, valor: (l) => l.tipo },
        { titulo: "Texto", largura: 82, valor: (l) => l.texto || "—" },
        { titulo: "Autor", largura: 36, valor: (l) => l.autor || "—" },
        { titulo: "Data", largura: 20, valor: (l) => dataBr(l.data) },
        { titulo: "Apontamento", largura: 55, valor: (l) => l.cartao?.titulo ?? "—" },
        {
          titulo: "Situação",
          largura: 32,
          valor: (l) => situacaoApontamento(l.cartao),
          cor: (l) => (l.cartao && !l.cartao.concluido_em ? COR.alerta : null),
        },
      ],
      linhas,
      { titulo: "Marcações" },
    );
  if (soltos.length) {
    dd.titulo("Apontamentos do documento sem marcação");
    dd.tabela<CartaoDoPdf>(
      [
        {
          titulo: "Pág.",
          largura: 14,
          alinhar: "center",
          valor: (c) => String(c.pdf_pagina ?? "—"),
        },
        { titulo: "Apontamento", largura: 160, valor: (c) => c.titulo },
        { titulo: "Prioridade", largura: 40, valor: (c) => rotuloPrioridade(c.prioridade) },
        { titulo: "Situação", largura: 63, valor: (c) => situacaoApontamento(c) },
      ],
      soltos,
      { titulo: "Apontamentos do documento sem marcação" },
    );
  }
  rodapeDasPaginas(pdf, L, `${p.codigo} ${p.revisao} — marcações e apontamentos`);
  return pdf.output("blob");
}
