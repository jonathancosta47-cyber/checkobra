// Peças comuns dos PDFs desenhados direto com o jsPDF (plano semanal, orçamento): cores, texto
// seguro para as fontes padrão, logo da empresa, cabeçalho e rodapé de todas as páginas, e tabela
// com quebra de linha dentro da célula que continua na página seguinte repetindo o cabeçalho.
import type { jsPDF as JsPdf } from "jspdf";
import { companyLogos } from "@/components/CompanyHeader";
import { loadCompany } from "./orders";
import { MARCA, rgb, STATUS } from "./cores";

// Cores dos PDFs (paleta da marca em src/lib/cores.ts): faixa do cabeçalho verde com texto branco,
// títulos em bordô, detalhes dourados, zebra creme. Em preto e branco: verde e bordô viram cinza
// escuro (texto branco continua legível) e o dourado vira cinza médio.
export type Cor = [number, number, number];
export const COR = {
  marca: rgb(MARCA.verde),
  acao: rgb(MARCA.bordo),
  destaque: rgb(MARCA.dourado),
  destaqueFundo: rgb("#F4EEE1"),
  sobreVerde: [255, 255, 255] as Cor,
  sobreVerdeSuave: rgb(MARCA.douradoClaro),
  grafite: rgb(MARCA.texto),
  suave: rgb(MARCA.textoSuave),
  borda: [210, 200, 186] as Cor, // um pouco mais escura que a da tela, para aparecer na impressão
  ok: rgb(STATUS.ok),
  alerta: rgb(STATUS.alerta),
  info: rgb(STATUS.info),
  nc: rgb(STATUS.erro),
  ncFundo: rgb("#F9E5E5"),
  zebra: rgb(MARCA.fundo),
  // apelidos dos nomes antigos
  laranja: rgb(MARCA.dourado),
  laranjaTexto: rgb(STATUS.alerta),
  bege: rgb("#F4EEE1"),
};
export const PT = 0.3528; // mm por ponto

// As fontes padrão do PDF só têm o alfabeto latino (Windows-1252): troca o resto por "?".
const EXTRAS_1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function textoPdf(s: string) {
  return [...s.normalize("NFC")]
    .map((c) => (c.charCodeAt(0) <= 0xff || EXTRAS_1252.includes(c) ? c : "?"))
    .join("");
}

export interface Layout {
  orientacao: "portrait" | "landscape";
  largura: number; // da página (mm)
  altura: number;
  margem: number;
  topo: number; // onde o conteúdo começa (abaixo do cabeçalho)
  limite: number; // onde o conteúdo termina (acima do rodapé)
}
export const A4_PAISAGEM: Layout = {
  orientacao: "landscape",
  largura: 297,
  altura: 210,
  margem: 10,
  topo: 33,
  limite: 196,
};
export const A4_RETRATO: Layout = {
  orientacao: "portrait",
  largura: 210,
  altura: 297,
  margem: 10,
  topo: 33,
  limite: 283,
};

export interface Coluna<T> {
  titulo: string;
  largura: number;
  valor: (l: T) => string;
  alinhar?: "left" | "center" | "right";
  cor?: (l: T) => Cor | null;
  negrito?: (l: T) => boolean;
}

export class Desenho {
  y: number;
  readonly larguraUtil: number;
  constructor(
    readonly pdf: JsPdf,
    readonly layout: Layout,
    private readonly cabecalho: () => void,
  ) {
    this.y = layout.topo;
    this.larguraUtil = layout.largura - layout.margem * 2;
    this.cabecalho();
  }
  novaPagina() {
    this.pdf.addPage("a4", this.layout.orientacao);
    this.cabecalho();
    this.y = this.layout.topo;
  }
  garantir(altura: number) {
    if (this.y + altura > this.layout.limite) this.novaPagina();
  }
  fonte(tam: number, estilo: "normal" | "bold" = "normal", cor: Cor = COR.grafite) {
    this.pdf.setFont("helvetica", estilo);
    this.pdf.setFontSize(tam);
    this.pdf.setTextColor(...cor);
  }
  linhas(texto: string, largura: number): string[] {
    return this.pdf.splitTextToSize(textoPdf(texto || "—"), largura) as string[];
  }
  // O título nunca fica sozinho no pé da página: só começa a seção se couberem as primeiras linhas.
  titulo(texto: string, sub = "", espacoMinimo = 32) {
    const m = this.layout.margem;
    this.garantir(espacoMinimo);
    this.fonte(11, "bold", COR.acao);
    this.pdf.text(textoPdf(texto), m, this.y + 4);
    if (sub) {
      const w = this.pdf.getTextWidth(textoPdf(texto));
      this.fonte(8, "normal", COR.suave);
      this.pdf.text(textoPdf(sub), m + w + 3, this.y + 4);
    }
    this.pdf.setDrawColor(...COR.destaque);
    this.pdf.setLineWidth(0.6);
    this.pdf.line(m, this.y + 6, m + this.larguraUtil, this.y + 6);
    this.y += 9;
  }
  vazio(texto: string) {
    this.fonte(9, "normal", COR.suave);
    this.pdf.text(textoPdf(texto), this.layout.margem, this.y + 4);
    this.y += 9;
  }

  // Tabela com quebra de linha nas células; se não couber, continua na página seguinte
  // repetindo o título da seção e o cabeçalho das colunas.
  tabela<T>(
    colunas: Coluna<T>[],
    linhas: T[],
    opcoes: {
      titulo: string;
      fundo?: (l: T) => Cor | null;
      negritoLinha?: (l: T) => boolean;
      tamanho?: number;
    },
  ) {
    const m = this.layout.margem;
    const larg = colunas.reduce((s, c) => s + c.largura, 0);
    const tam = opcoes.tamanho ?? 8;
    const alturaLinha = tam * PT * 1.2;
    const pad = 1.4;
    const posX = (c: Coluna<T>, x: number) =>
      c.alinhar === "center"
        ? x + c.largura / 2
        : c.alinhar === "right"
          ? x + c.largura - pad
          : x + pad;
    const cabecalho = () => {
      this.fonte(tam, "bold", COR.sobreVerde);
      const alturas = colunas.map((c) => this.linhas(c.titulo, c.largura - pad * 2).length);
      const h = Math.max(...alturas) * alturaLinha + pad * 2;
      let x = m;
      this.pdf.setFillColor(...COR.marca);
      this.pdf.setDrawColor(...COR.marca);
      this.pdf.setLineWidth(0.2);
      this.pdf.rect(m, this.y, larg, h, "FD");
      for (const c of colunas) {
        this.pdf.text(
          this.linhas(c.titulo, c.largura - pad * 2),
          posX(c, x),
          this.y + pad + tam * PT,
          {
            align: c.alinhar ?? "left",
          },
        );
        x += c.largura;
      }
      this.y += h;
    };

    cabecalho();
    linhas.forEach((l, i) => {
      const negritoLinha = opcoes.negritoLinha?.(l) ?? false;
      const negrito = (c: Coluna<T>) => negritoLinha || (c.negrito?.(l) ?? false);
      // quebra calculada com a mesma fonte (normal ou negrito) usada para escrever a célula
      const textos = colunas.map((c) => {
        this.fonte(tam, negrito(c) ? "bold" : "normal");
        return this.linhas(c.valor(l), c.largura - pad * 2);
      });
      const h = Math.max(...textos.map((t) => t.length)) * alturaLinha + pad * 2;
      if (this.y + h > this.layout.limite) {
        this.novaPagina();
        this.titulo(opcoes.titulo, "(continuação)", 0);
        cabecalho();
      }
      const fundo = opcoes.fundo?.(l) ?? (i % 2 ? COR.zebra : null);
      if (fundo) {
        this.pdf.setFillColor(...fundo);
        this.pdf.rect(m, this.y, larg, h, "F");
      }
      this.pdf.setDrawColor(...COR.borda);
      this.pdf.setLineWidth(0.2);
      let x = m;
      colunas.forEach((c, k) => {
        this.pdf.rect(x, this.y, c.largura, h, "S");
        this.fonte(tam, negrito(c) ? "bold" : "normal", c.cor?.(l) ?? COR.grafite);
        this.pdf.text(textos[k]!, posX(c, x), this.y + pad + tam * PT, {
          align: c.alinhar ?? "left",
        });
        x += c.largura;
      });
      this.y += h;
    });
    this.y += 5;
  }
}

// Logo em PNG/JPEG (o jsPDF não lê os outros formatos): converte pelo canvas quando precisa.
export async function prepararLogo(
  src: string,
): Promise<{ data: string; formato: "PNG" | "JPEG"; w: number; h: number } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    let data = src;
    if (!/^data:image\/(png|jpe?g);/i.test(src)) {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d")?.drawImage(img, 0, 0);
      data = c.toDataURL("image/png");
    }
    const formato = /^data:image\/jpe?g;/i.test(data) ? "JPEG" : "PNG";
    return { data, formato, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

export interface DadosCabecalho {
  empresa: string; // nome (perfil); logos e dados vêm de Configurações › Empresa
  linhaEsquerda: string; // ex.: "Empreendimento: Residencial X"
  titulo: string; // à direita, em destaque
  subtitulo: string; // à direita, abaixo do título
}

// Monta a função que desenha o cabeçalho (logos, empresa e título) em cada página.
export async function cabecalhoDaEmpresa(pdf: JsPdf, layout: Layout, d: DadosCabecalho) {
  const empresa = loadCompany();
  const logos = (await Promise.all(companyLogos(empresa).map((src) => prepararLogo(src)))).filter(
    (l): l is NonNullable<typeof l> => l !== null,
  );
  const nomeEmpresa = d.empresa || empresa.name;
  const infoEmpresa = empresa.info?.split("\n")[0] ?? "";
  const m = layout.margem;
  return () => {
    // faixa verde da marca no topo, com filete dourado embaixo
    pdf.setFillColor(...COR.marca);
    pdf.rect(0, 0, layout.largura, m + 17.5, "F");
    pdf.setFillColor(...COR.destaque);
    pdf.rect(0, m + 17.5, layout.largura, 1, "F");
    let x = m;
    for (const l of logos) {
      const h = Math.min(16, (l.h / l.w) * 34);
      const w = (l.w / l.h) * h;
      try {
        // logo sobre um fundo branco (as cores da empresa continuam visíveis na faixa verde)
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(x - 1, m - 1, w + 2, h + 2, 1, 1, "F");
        pdf.addImage(l.data, l.formato, x, m, w, h);
        x += w + 5;
      } catch {
        /* logo ilegível: segue sem ele */
      }
    }
    pdf.setTextColor(...COR.sobreVerde);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    if (nomeEmpresa) pdf.text(textoPdf(nomeEmpresa), x, m + 5);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...COR.sobreVerdeSuave);
    if (infoEmpresa) pdf.text(textoPdf(infoEmpresa).slice(0, 90), x, m + 9.5);
    pdf.text(textoPdf(d.linhaEsquerda), x, m + 14);
    const dir = layout.largura - m;
    pdf.setTextColor(...COR.sobreVerde);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(textoPdf(d.titulo), dir, m + 5, { align: "right" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...COR.sobreVerdeSuave);
    pdf.text(textoPdf(d.subtitulo), dir, m + 10, { align: "right" });
  };
}

// Rodapé com "Página X de Y" em todas as páginas (chamar no fim).
export function rodapeDasPaginas(pdf: JsPdf, layout: Layout, textoEsquerda: string) {
  const total = pdf.getNumberOfPages();
  const m = layout.margem;
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    const y = layout.altura - 8;
    pdf.setDrawColor(...COR.borda);
    pdf.setLineWidth(0.3);
    pdf.line(m, y - 3.5, layout.largura - m, y - 3.5);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...COR.suave);
    pdf.text(textoPdf(textoEsquerda), m, y);
    pdf.text(`Página ${i} de ${total}`, layout.largura - m, y, { align: "right" });
  }
}
