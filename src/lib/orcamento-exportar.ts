// Exportar o orçamento: PDF (jsPDF, mesmo padrão do plano semanal: logo, empreendimento,
// referência SINAPI, BDI, totais por etapa e a planilha) e Excel no mesmo layout da importação
// de planilha orçamentária (dá para reimportar).
import { quantidade, reais, valor2, percentual } from "./moeda";
import { todasAsLinhas, totaisPorEtapa, type No, type Orcamento, type Totais } from "./orcamento";
import {
  A4_PAISAGEM,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";
import { dataBr } from "./last-planner";
import { normalizar } from "./importar-cronograma";

export const COLUNAS_PLANILHA = [
  "Item",
  "Código",
  "Fonte",
  "Descrição",
  "Unidade",
  "Quantidade",
  "Custo unitário",
  "Preço com BDI",
  "Total",
] as const;

export type CelulaExcel = string | number | null;

// Linhas da planilha (cabeçalho, itens e etapas, e o total geral no fim).
export function linhasDaPlanilha(raiz: No[], totais: Totais): CelulaExcel[][] {
  const linhas: CelulaExcel[][] = [[...COLUNAS_PLANILHA]];
  for (const n of todasAsLinhas(raiz)) {
    const etapa = n.item.tipo === "etapa" || n.filhos.length > 0;
    linhas.push([
      n.numero,
      etapa ? null : n.item.codigo || null,
      etapa ? null : n.item.fonte,
      n.item.descricao,
      etapa ? null : n.item.unidade || null,
      etapa ? null : Number(n.item.quantidade),
      etapa ? null : Number(n.custoUnitario) / 100,
      etapa ? null : Number(n.precoUnitario) / 100,
      Number(n.precoTotal) / 100,
    ]);
  }
  linhas.push([
    null,
    null,
    null,
    "TOTAL GERAL",
    null,
    null,
    null,
    null,
    Number(totais.preco) / 100,
  ]);
  return linhas;
}

export const nomeDoArquivo = (o: Pick<Orcamento, "nome" | "versao">, ext: string) =>
  `orcamento-${normalizar(o.nome).replace(/\s+/g, "-").slice(0, 60) || "orcamento"}-v${o.versao}.${ext}`;

export async function gerarExcel(raiz: No[], totais: Totais): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const linhas = linhasDaPlanilha(raiz, totais);
  const formatos = [
    null,
    null,
    null,
    null,
    null,
    "#,##0.0000000",
    "#,##0.00",
    "#,##0.00",
    "#,##0.00",
  ];
  const etapas = new Set(
    todasAsLinhas(raiz)
      .map((n, i) => (n.item.tipo === "etapa" || n.filhos.length ? i + 1 : -1))
      .filter((i) => i > 0),
  );
  const dados = linhas.map((l, i) =>
    l.map((v, k) =>
      v === null
        ? null
        : {
            value: v,
            ...(typeof v === "number" && formatos[k] ? { format: formatos[k]! } : {}),
            ...(i === 0 || etapas.has(i) || i === linhas.length - 1
              ? { fontWeight: "bold" as const }
              : {}),
          },
    ),
  );
  return writeXlsxFile(dados, {
    sheet: "Orçamento",
    columns: [8, 12, 9, 60, 8, 14, 14, 14, 16].map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toBlob();
}

export interface CabecalhoOrcamento {
  empresa: string;
  empreendimento: string;
  referencia: string; // "01/2026 · SP · não desonerado" ou ""
  emissao: string;
}

export async function gerarPdfOrcamento(
  orc: Pick<Orcamento, "nome" | "versao" | "status" | "bdi_percentual">,
  raiz: No[],
  totais: Totais,
  cab: CabecalhoOrcamento,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_PAISAGEM;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const titulo = `Orçamento — ${orc.nome} (v${orc.versao}${orc.status === "aprovado" ? ", aprovado" : ""})`;
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa: cab.empresa,
    linhaEsquerda: `Empreendimento: ${cab.empreendimento}`,
    titulo,
    subtitulo: `${cab.referencia ? `SINAPI ${cab.referencia} · ` : ""}BDI ${percentual(Number(orc.bdi_percentual))} · Emitido em ${dataBr(cab.emissao)}`,
  });
  const d = new Desenho(pdf, L, cabecalho);
  const m = L.margem;

  // resumo
  d.titulo("Resumo");
  const cards = [
    { rotulo: "Custo (sem BDI)", valor: reais(totais.custo) },
    { rotulo: `BDI (${percentual(Number(orc.bdi_percentual))})`, valor: reais(totais.bdiValor) },
    { rotulo: "Preço total (com BDI)", valor: reais(totais.preco) },
  ];
  const w = (d.larguraUtil - 8) / 3;
  cards.forEach((c, i) => {
    const x = m + i * (w + 4);
    pdf.setFillColor(...COR.destaqueFundo);
    pdf.setDrawColor(...COR.borda);
    pdf.roundedRect(x, d.y, w, 16, 2, 2, "FD");
    d.fonte(8, "bold", COR.suave);
    pdf.text(textoPdf(c.rotulo), x + 3, d.y + 5);
    d.fonte(14, "bold");
    pdf.text(textoPdf(c.valor), x + 3, d.y + 12.5);
  });
  d.y += 22;

  const etapas = totaisPorEtapa(raiz);
  if (etapas.length) {
    d.tabela(
      [
        { titulo: "Etapa", largura: 20, valor: (e) => e.numero },
        { titulo: "Descrição", largura: 150, valor: (e) => e.descricao, negrito: () => true },
        { titulo: "Custo", largura: 37, valor: (e) => valor2(e.custo), alinhar: "right" },
        { titulo: "Preço com BDI", largura: 40, valor: (e) => valor2(e.preco), alinhar: "right" },
        {
          titulo: "% do total",
          largura: 30,
          valor: (e) => percentual(e.percentual),
          alinhar: "right",
        },
      ],
      etapas,
      { titulo: "Totais por etapa" },
    );
  }

  // planilha
  d.titulo("Planilha orçamentária");
  const linhas = todasAsLinhas(raiz);
  const ehEtapa = (n: No) => n.item.tipo === "etapa" || n.filhos.length > 0;
  if (!linhas.length) d.vazio("Orçamento sem itens.");
  else
    d.tabela(
      [
        { titulo: "Item", largura: 15, valor: (n) => n.numero },
        { titulo: "Código", largura: 18, valor: (n) => (ehEtapa(n) ? " " : n.item.codigo) },
        { titulo: "Fonte", largura: 16, valor: (n) => (ehEtapa(n) ? " " : n.item.fonte) },
        { titulo: "Descrição", largura: 90, valor: (n) => n.item.descricao },
        { titulo: "Un.", largura: 11, valor: (n) => (ehEtapa(n) ? " " : n.item.unidade) },
        {
          titulo: "Qtd.",
          largura: 20,
          valor: (n) => (ehEtapa(n) ? " " : quantidade(Number(n.item.quantidade), 4)),
          alinhar: "right",
        },
        {
          titulo: "Custo unit.",
          largura: 22,
          valor: (n) => (ehEtapa(n) ? " " : valor2(n.custoUnitario)),
          alinhar: "right",
        },
        {
          titulo: "Custo total",
          largura: 24,
          valor: (n) => valor2(n.custoTotal),
          alinhar: "right",
        },
        {
          titulo: "Preço unit. c/ BDI",
          largura: 22,
          valor: (n) => (ehEtapa(n) ? " " : valor2(n.precoUnitario)),
          alinhar: "right",
        },
        {
          titulo: "Preço total",
          largura: 25,
          valor: (n) => valor2(n.precoTotal),
          alinhar: "right",
        },
        { titulo: "%", largura: 14, valor: (n) => percentual(n.percentual, 1), alinhar: "right" },
      ],
      linhas,
      {
        titulo: "Planilha orçamentária",
        tamanho: 7.5,
        fundo: (n) => (ehEtapa(n) ? COR.destaqueFundo : null),
        negritoLinha: ehEtapa,
      },
    );

  d.garantir(14);
  d.fonte(10, "bold");
  pdf.text(
    textoPdf(`Total geral: custo ${reais(totais.custo)} · preço com BDI ${reais(totais.preco)}`),
    m,
    d.y + 5,
  );
  rodapeDasPaginas(pdf, L, `${cab.empreendimento} · ${titulo}`);
  return pdf.output("blob");
}
