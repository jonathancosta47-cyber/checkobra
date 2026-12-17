// PDF do boletim de medição (mesmo padrão dos outros PDFs: logo, empresa, cabeçalho e rodapé em
// todas as páginas, tabela que continua na página seguinte).
import {
  A4_PAISAGEM,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";
import { percentual, quantidade, reais, valor2 } from "./moeda";
import { dataBr } from "./last-planner";
import {
  ROTULO_STATUS_MEDICAO,
  type LinhaBoletim,
  type Medicao,
  type StatusMedicao,
  type TotaisBoletim,
} from "./medicoes";

export interface LinhaPdf extends LinhaBoletim {
  numero: string; // do item no orçamento
  descricao: string;
  unidade: string;
}

export const nomeArquivoBoletim = (contrato: string, numero: number) =>
  `boletim-${contrato.replace(/[^a-zA-Z0-9-]+/g, "-")}-medicao-${numero}.pdf`;

export async function gerarPdfBoletim(p: {
  empresa: string;
  empreendimento: string;
  contrato: { numero: string; objeto: string; retencao: number };
  empreiteiro: string;
  medicao: Pick<
    Medicao,
    "numero" | "periodo_inicio" | "periodo_fim" | "status" | "descricao_descontos" | "observacoes"
  >;
  linhas: LinhaPdf[];
  totais: TotaisBoletim;
  emissao: string;
}): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_PAISAGEM;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const titulo = `Boletim de medição nº ${p.medicao.numero} — ${p.contrato.numero}`;
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa: p.empresa,
    linhaEsquerda: `Empreendimento: ${p.empreendimento}`,
    titulo,
    subtitulo: `Período ${dataBr(p.medicao.periodo_inicio)} a ${dataBr(p.medicao.periodo_fim)} · ${ROTULO_STATUS_MEDICAO[p.medicao.status as StatusMedicao]} · Emitido em ${dataBr(p.emissao)}`,
  });
  const d = new Desenho(pdf, L, cabecalho);
  const m = L.margem;

  d.fonte(10, "bold");
  pdf.text(textoPdf(`Empreiteiro: ${p.empreiteiro}`), m, d.y + 4);
  d.fonte(9, "normal", COR.suave);
  pdf.text(textoPdf(`Objeto: ${p.contrato.objeto}`), m, d.y + 9);
  d.y += 14;

  const cards = [
    { r: "Valor bruto do período", v: reais(p.totais.bruto) },
    { r: `Retenção (${percentual(p.contrato.retencao)})`, v: reais(p.totais.retencao) },
    { r: "Descontos", v: reais(p.totais.descontos) },
    { r: "Valor líquido", v: reais(p.totais.liquido) },
    {
      r: "Medido acumulado",
      v: `${reais(p.totais.acumulado)} (${percentual(p.totais.fisicoFinanceiro, 1)})`,
    },
  ];
  const w = (d.larguraUtil - 4 * 4) / cards.length;
  cards.forEach((c, i) => {
    const x = m + i * (w + 4);
    pdf.setFillColor(...COR.destaqueFundo);
    pdf.setDrawColor(...COR.borda);
    pdf.roundedRect(x, d.y, w, 16, 2, 2, "FD");
    d.fonte(7.5, "bold", COR.suave);
    pdf.text(textoPdf(c.r), x + 3, d.y + 5);
    d.fonte(11, "bold");
    pdf.text(pdf.splitTextToSize(textoPdf(c.v), w - 6)[0] as string, x + 3, d.y + 12);
  });
  d.y += 22;

  d.titulo("Itens medidos");
  d.tabela<LinhaPdf>(
    [
      { titulo: "Item", largura: 15, valor: (l) => l.numero },
      { titulo: "Descrição", largura: 76, valor: (l) => l.descricao },
      { titulo: "Un.", largura: 11, valor: (l) => l.unidade },
      {
        titulo: "Contratado",
        largura: 22,
        valor: (l) => quantidade(Number(l.contratado) / 1e7, 4),
        alinhar: "right",
      },
      {
        titulo: "Anterior",
        largura: 20,
        valor: (l) => quantidade(Number(l.anterior) / 1e7, 4),
        alinhar: "right",
      },
      {
        titulo: "Período",
        largura: 20,
        valor: (l) => quantidade(Number(l.periodo) / 1e7, 4),
        alinhar: "right",
        negrito: () => true,
      },
      {
        titulo: "Acumulado",
        largura: 22,
        valor: (l) => quantidade(Number(l.acumulado) / 1e7, 4),
        alinhar: "right",
      },
      {
        titulo: "Saldo",
        largura: 20,
        valor: (l) => quantidade(Number(l.saldo) / 1e7, 4),
        alinhar: "right",
        cor: (l) => (l.acima ? COR.nc : null),
      },
      { titulo: "% físico", largura: 15, valor: (l) => percentual(l.fisico, 1), alinhar: "right" },
      { titulo: "Preço unit.", largura: 20, valor: (l) => valor2(l.preco), alinhar: "right" },
      {
        titulo: "Valor do período",
        largura: 26,
        valor: (l) => valor2(l.valorPeriodo),
        alinhar: "right",
        negrito: () => true,
      },
    ],
    p.linhas,
    { titulo: "Itens medidos", tamanho: 7.5, fundo: (l) => (l.acima ? COR.ncFundo : null) },
  );

  const acima = p.linhas.filter((l) => l.acima && l.item?.justificativa);
  if (acima.length) {
    d.titulo("Justificativas (acima do contratado)", "", 20);
    for (const l of acima) {
      d.garantir(10);
      d.fonte(8.5, "bold");
      pdf.text(textoPdf(`${l.numero} ${l.descricao}`), m, d.y + 4);
      d.fonte(8.5);
      const linhas = pdf.splitTextToSize(
        textoPdf(l.item!.justificativa),
        d.larguraUtil,
      ) as string[];
      pdf.text(linhas, m, d.y + 8.5);
      d.y += 6 + linhas.length * 4;
    }
    d.y += 4;
  }
  if (p.medicao.descricao_descontos || p.medicao.observacoes) {
    d.titulo("Observações", "", 20);
    d.fonte(8.5);
    const texto = [
      p.medicao.descricao_descontos && `Descontos: ${p.medicao.descricao_descontos}`,
      p.medicao.observacoes,
    ]
      .filter(Boolean)
      .join("\n");
    const linhas = pdf.splitTextToSize(textoPdf(texto), d.larguraUtil) as string[];
    pdf.text(linhas, m, d.y + 4);
    d.y += 4 + linhas.length * 4;
  }

  // assinaturas
  d.garantir(30);
  d.y += 12;
  const meia = (d.larguraUtil - 20) / 2;
  pdf.setDrawColor(...COR.grafite);
  pdf.line(m, d.y, m + meia, d.y);
  pdf.line(m + meia + 20, d.y, m + d.larguraUtil, d.y);
  d.fonte(8, "normal", COR.suave);
  pdf.text(textoPdf(`Empreiteiro — ${p.empreiteiro}`), m, d.y + 4);
  pdf.text("Responsável pela obra", m + meia + 20, d.y + 4);

  rodapeDasPaginas(pdf, L, `${p.empreendimento} · ${titulo}`);
  return pdf.output("blob");
}
