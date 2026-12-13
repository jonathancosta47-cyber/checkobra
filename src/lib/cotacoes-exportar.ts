// Exportar a cotação: mapa de equalização (PDF A4 paisagem e Excel) e Ordem de Compra (PDF com
// itens, valores, condições e dados da obra). Mesmo cabeçalho dos outros relatórios.
import {
  A4_PAISAGEM,
  A4_RETRATO,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
  type Coluna,
} from "./pdf-tabela";
import { dataBr, hojeLocal } from "./last-planner";
import { reais, valor2 } from "./moeda";
import {
  formatarDocumento,
  ranking,
  totaisDaProposta,
  unitarioEqualizado,
  type PropostaEq,
} from "./equalizacao";
import {
  nomeFornecedor,
  numeroOc,
  numeroPedido,
  type DetalhePedido,
  type OrdemCompraRow,
} from "./cotacoes-store";

export interface DadosMapa {
  titulo: string;
  obras: string;
  fornecedores: { id: string; nome: string }[];
  linhas: {
    descricao: string;
    tipo: string;
    quantidade: number;
    unidade: string;
    referencia: number | null;
    valores: {
      unitario: number | null;
      total: number | null;
      equalizado: boolean;
      menor: boolean;
    }[];
  }[];
  rodape: { rotulo: string; valores: string[] }[];
}

export function dadosDoMapa(
  d: DetalhePedido,
  props: PropostaEq[],
  obras: Map<string, string>,
): DadosMapa {
  const validas = props.filter((p) => p.status === "recebida");
  const rk = ranking(d.itens, props);
  const pos = new Map(rk.map((t, k) => [t.propostaId, k + 1]));
  const totais = validas.map((p) => totaisDaProposta(p, d.itens, props));
  return {
    titulo: `${numeroPedido(d.pedido.numero)} — ${d.pedido.titulo}`,
    obras: [...new Set(d.itens.map((i) => obras.get(i.empreendimento_id) ?? ""))]
      .filter(Boolean)
      .join(", "),
    fornecedores: validas.map((p) => ({ id: p.id, nome: `${pos.get(p.id)}º ${p.fornecedor}` })),
    linhas: d.itens.map((i) => {
      const vals = validas.map((p) => {
        const u = unitarioEqualizado(i, p, props);
        const q = p.precos.find((x) => x.item_id === i.id)?.quantidade ?? i.quantidade;
        return {
          unitario: u.valor,
          total: u.valor === null ? null : u.valor * (u.equalizado ? i.quantidade : q),
          equalizado: u.equalizado,
          menor: false,
        };
      });
      const cotados = vals.filter((v) => !v.equalizado && v.unitario !== null);
      const menor = cotados.length ? Math.min(...cotados.map((v) => v.unitario!)) : null;
      for (const v of vals) v.menor = !v.equalizado && v.unitario !== null && v.unitario === menor;
      return {
        descricao: i.descricao,
        tipo: i.tipo_linha === "mao_de_obra" ? "Mão de obra" : "Material",
        quantidade: i.quantidade,
        unidade: i.unidade,
        referencia: i.preco_referencia,
        valores: vals,
      };
    }),
    rodape: [
      {
        rotulo: "Itens cotados",
        valores: totais.map((t) => valor2(t.materialCotado + t.maoDeObraCotada)),
      },
      {
        rotulo: "Não cotados (equalizado)",
        valores: totais.map((t) => (t.complemento ? valor2(t.complemento) : "—")),
      },
      { rotulo: "Frete FOB", valores: totais.map((t) => (t.frete ? valor2(t.frete) : "CIF")) },
      {
        rotulo: "Impostos não inclusos",
        valores: totais.map((t) => (t.impostos ? valor2(t.impostos) : "inclusos")),
      },
      {
        rotulo: "Desconto",
        valores: totais.map((t) => (t.desconto ? `-${valor2(t.desconto)}` : "—")),
      },
      {
        rotulo: "Ajuste de escopo",
        valores: totais.map((t) => (t.ajustes ? valor2(t.ajustes) : "—")),
      },
      { rotulo: "TOTAL EQUALIZADO", valores: totais.map((t) => valor2(t.totalEqualizado)) },
      {
        rotulo: "Prazo (dias)",
        valores: validas.map((p) => (p.prazo_dias === null ? "—" : String(p.prazo_dias))),
      },
      { rotulo: "Pagamento", valores: validas.map((p) => p.condicao_pagamento || "—") },
    ],
  };
}

export async function excelMapa(m: DadosMapa): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const neg = { fontWeight: "bold" as const };
  const cab = [
    { value: "Item", ...neg },
    { value: "Tipo", ...neg },
    { value: "Qtd.", ...neg },
    { value: "Un.", ...neg },
    { value: "Referência", ...neg },
    ...m.fornecedores.flatMap((f) => [
      { value: `${f.nome} (unit.)`, ...neg },
      { value: `${f.nome} (total)`, ...neg },
    ]),
  ];
  const num = (v: number | null, fmt = "#,##0.00") =>
    v === null ? null : { value: v, format: fmt };
  const linhas = m.linhas.map((l) => [
    { value: l.descricao },
    { value: l.tipo },
    num(l.quantidade, "#,##0.####"),
    { value: l.unidade },
    num(l.referencia),
    ...l.valores.flatMap((v) => [
      v.unitario === null
        ? null
        : { value: v.unitario, format: "#,##0.00", ...(v.menor ? neg : {}) },
      v.total === null ? null : { value: v.total, format: "#,##0.00", ...(v.menor ? neg : {}) },
    ]),
  ]);
  const rod = m.rodape.map((r) => [
    { value: r.rotulo, ...neg },
    null,
    null,
    null,
    null,
    ...r.valores.flatMap((v) => [{ value: v }, null]),
  ]);
  return writeXlsxFile([cab, ...linhas, [], ...rod], {
    sheet: "Mapa de equalização",
    columns: [
      { width: 45 },
      { width: 12 },
      { width: 10 },
      { width: 6 },
      { width: 12 },
      ...m.fornecedores.flatMap(() => [{ width: 14 }, { width: 14 }]),
    ],
    stickyRowsCount: 1,
  }).toBlob();
}

export async function pdfMapa(m: DadosMapa, empresa: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_PAISAGEM;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa,
    linhaEsquerda: `Obra(s): ${m.obras}`,
    titulo: "Mapa de equalização",
    subtitulo: `${m.titulo} · ${dataBr(hojeLocal())}`,
  });
  const d = new Desenho(pdf, L, cabecalho);
  const largFixa = 70 + 16 + 12 + 18;
  const larg = Math.max(18, (d.larguraUtil - largFixa) / Math.max(1, m.fornecedores.length * 2));
  type Linha = DadosMapa["linhas"][number];
  const cols: Coluna<Linha>[] = [
    {
      titulo: "Item",
      largura: 70,
      valor: (l) => `${l.descricao}${l.tipo === "Mão de obra" ? " (MO)" : ""}`,
    },
    {
      titulo: "Qtd.",
      largura: 16,
      alinhar: "right",
      valor: (l) => l.quantidade.toLocaleString("pt-BR"),
    },
    { titulo: "Un.", largura: 12, valor: (l) => l.unidade || "—" },
    {
      titulo: "Ref.",
      largura: 18,
      alinhar: "right",
      valor: (l) => (l.referencia === null ? "—" : valor2(l.referencia)),
    },
    ...m.fornecedores.flatMap((f, k): Coluna<Linha>[] => [
      {
        titulo: `${f.nome} unit.`,
        largura: larg,
        alinhar: "right",
        valor: (l) => {
          const v = l.valores[k]!;
          return v.unitario === null ? "—" : `${valor2(v.unitario)}${v.equalizado ? "*" : ""}`;
        },
        negrito: (l) => l.valores[k]!.menor,
        cor: (l) => (l.valores[k]!.menor ? COR.ok : l.valores[k]!.equalizado ? COR.suave : null),
      },
      {
        titulo: "total",
        largura: larg,
        alinhar: "right",
        valor: (l) => (l.valores[k]!.total === null ? "—" : valor2(l.valores[k]!.total!)),
        negrito: (l) => l.valores[k]!.menor,
        cor: (l) => (l.valores[k]!.menor ? COR.ok : null),
      },
    ]),
  ];
  d.tabela(cols, m.linhas, { titulo: "Itens", tamanho: 7 });
  type R = DadosMapa["rodape"][number];
  d.tabela(
    [
      {
        titulo: "Resumo",
        largura: largFixa,
        valor: (r: R) => r.rotulo,
        negrito: (r: R) => r.rotulo.startsWith("TOTAL"),
      },
      ...m.fornecedores.map((f, k): Coluna<R> => ({
        titulo: f.nome,
        largura: larg * 2,
        alinhar: "right",
        valor: (r) => r.valores[k] ?? "—",
        negrito: (r) => r.rotulo.startsWith("TOTAL"),
      })),
    ],
    m.rodape,
    { titulo: "Totais", tamanho: 7 },
  );
  d.fonte(7, "normal", COR.suave);
  d.garantir(6);
  pdf.text(
    textoPdf(
      "* item não cotado, completado pela referência ou pelo maior preço dos outros fornecedores (equalizado).",
    ),
    L.margem,
    d.y + 4,
  );
  rodapeDasPaginas(pdf, L, `Mapa de equalização — ${m.titulo}`);
  return pdf.output("blob");
}

export async function pdfOrdemCompra(
  oc: OrdemCompraRow,
  d: DetalhePedido,
  obras: Map<string, string>,
  empresa: string,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_RETRATO;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const f = d.fornecedores.get(oc.fornecedor_id);
  const pr = d.propostas.find((p) => p.id === oc.proposta_id);
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa,
    linhaEsquerda: `Obra: ${obras.get(oc.empreendimento_id) ?? ""}`,
    titulo: `Ordem de Compra ${numeroOc(oc.numero)}`,
    subtitulo: `Emitida em ${dataBr(oc.emitida_em.slice(0, 10))} · ${numeroPedido(d.pedido.numero)}`,
  });
  const dd = new Desenho(pdf, L, cabecalho);
  dd.titulo("Fornecedor");
  dd.fonte(9);
  for (const l of [
    `${f?.razao_social ?? nomeFornecedor(f)}${f?.nome_fantasia ? ` (${f.nome_fantasia})` : ""}`,
    [
      f?.documento ? `CNPJ/CPF ${formatarDocumento(f.documento)}` : "",
      f?.contato,
      f?.telefone,
      f?.email,
    ]
      .filter(Boolean)
      .join(" · "),
    [f?.cidade, f?.uf].filter(Boolean).join("/"),
  ].filter(Boolean)) {
    dd.garantir(5);
    pdf.text(textoPdf(l), L.margem, dd.y + 4);
    dd.y += 5;
  }
  dd.y += 3;
  type It = {
    descricao: string;
    unidade: string;
    quantidade: number;
    marca?: string;
    valor_unitario: number;
    total: number;
  };
  const itens = (oc.itens as unknown as It[]) ?? [];
  dd.tabela(
    [
      {
        titulo: "Item",
        largura: 80,
        valor: (i: It) => `${i.descricao}${i.marca ? ` — ${i.marca}` : ""}`,
      },
      {
        titulo: "Qtd.",
        largura: 22,
        alinhar: "right",
        valor: (i: It) => Number(i.quantidade).toLocaleString("pt-BR"),
      },
      { titulo: "Un.", largura: 14, valor: (i: It) => i.unidade || "—" },
      {
        titulo: "Unitário",
        largura: 30,
        alinhar: "right",
        valor: (i: It) => valor2(Number(i.valor_unitario)),
      },
      {
        titulo: "Total",
        largura: 34,
        alinhar: "right",
        valor: (i: It) => valor2(Number(i.total)),
        negrito: () => true,
      },
    ],
    itens,
    { titulo: "Itens" },
  );
  dd.fonte(11, "bold");
  dd.garantir(8);
  pdf.text(textoPdf(`Total: ${reais(Number(oc.valor_total))}`), L.largura - L.margem, dd.y + 5, {
    align: "right",
  });
  dd.y += 10;
  dd.titulo("Condições");
  dd.fonte(9);
  for (const l of [
    `Pagamento: ${pr?.condicao_pagamento || "a combinar"}`,
    `Prazo de entrega: ${pr?.prazo_dias !== null && pr?.prazo_dias !== undefined ? `${pr.prazo_dias} dias` : "a combinar"}`,
    `Frete: ${pr?.frete_tipo === "FOB" ? `FOB (${reais(Number(pr.frete_valor))})` : "CIF — entrega na obra"}`,
    `Impostos: ${pr?.impostos_inclusos === false ? "não inclusos no preço (incluídos no valor unitário rateado)" : "inclusos"}`,
    "Valores unitários equalizados (com frete, impostos e desconto rateados quando houver).",
    "Mencione o número desta OC na nota fiscal.",
  ]) {
    for (const t of dd.linhas(l, dd.larguraUtil)) {
      dd.garantir(5);
      pdf.text(t, L.margem, dd.y + 4);
      dd.y += 5;
    }
  }
  rodapeDasPaginas(pdf, L, `${numeroOc(oc.numero)} — ${empresa}`);
  return pdf.output("blob");
}

// Pedido de compra (OC) gerado da cotação ou avulso: fornecedor, itens e valores, condições,
// entrega e as requisições atendidas, com o QR que o almoxarife lê para receber na obra.
export async function pdfPedidoCompra(
  oc: {
    id: string;
    numero: number;
    emitida_em: string;
    valor_total: number;
    frete_tipo: string;
    frete_valor: number;
    impostos: number;
    desconto: number;
    condicao_pagamento: string;
    local_entrega: string;
    data_entrega_prevista: string | null;
    observacoes: string;
    avulso: boolean;
    justificativa_avulso: string;
    itens: {
      descricao: string;
      unidade: string;
      marca: string;
      quantidade: number;
      valor_unitario: number;
    }[];
  },
  extra: {
    obra: string;
    empresa: string;
    fornecedor: {
      razao_social: string;
      nome_fantasia: string;
      documento: string | null;
      contato: string;
      telefone: string;
      email: string;
      cidade: string;
      uf: string;
    } | null;
    cotacao: number | null;
    requisicoes: string[];
    qr: string;
  },
): Promise<Blob> {
  const [{ jsPDF }, QR] = await Promise.all([import("jspdf"), import("qrcode")]);
  const L = A4_RETRATO;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const f = extra.fornecedor;
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa: extra.empresa,
    linhaEsquerda: `Obra: ${extra.obra}`,
    titulo: `Pedido de Compra ${numeroOc(oc.numero)}`,
    subtitulo: `Emitido em ${dataBr(oc.emitida_em.slice(0, 10))}${
      extra.cotacao
        ? ` · cotação ${numeroPedido(extra.cotacao)}`
        : oc.avulso
          ? " · pedido avulso"
          : ""
    }`,
  });
  const dd = new Desenho(pdf, L, cabecalho);
  dd.titulo("Fornecedor");
  // QR no canto, ao lado do fornecedor
  const qr = await QR.toDataURL(extra.qr, { margin: 0, width: 240, errorCorrectionLevel: "M" });
  const lado = 26;
  const yQr = dd.y;
  pdf.addImage(qr, "PNG", L.largura - L.margem - lado, yQr, lado, lado);
  dd.fonte(9);
  for (const l of [
    `${f?.razao_social || f?.nome_fantasia || "—"}${f?.nome_fantasia && f.razao_social ? ` (${f.nome_fantasia})` : ""}`,
    [
      f?.documento ? `CNPJ/CPF ${formatarDocumento(f.documento)}` : "",
      f?.contato,
      f?.telefone,
      f?.email,
    ]
      .filter(Boolean)
      .join(" · "),
    [f?.cidade, f?.uf].filter(Boolean).join("/"),
  ].filter(Boolean)) {
    for (const t of dd.linhas(l, dd.larguraUtil - lado - 4)) {
      dd.garantir(5);
      pdf.text(t, L.margem, dd.y + 4);
      dd.y += 5;
    }
  }
  dd.y = Math.max(dd.y, yQr + lado) + 3;
  type It = (typeof oc.itens)[number];
  dd.tabela(
    [
      {
        titulo: "Item",
        largura: 80,
        valor: (i: It) => `${i.descricao}${i.marca ? ` — ${i.marca}` : ""}`,
      },
      {
        titulo: "Qtd.",
        largura: 22,
        alinhar: "right",
        valor: (i: It) => i.quantidade.toLocaleString("pt-BR"),
      },
      { titulo: "Un.", largura: 14, valor: (i: It) => i.unidade || "—" },
      {
        titulo: "Unitário",
        largura: 30,
        alinhar: "right",
        valor: (i: It) => valor2(i.valor_unitario),
      },
      {
        titulo: "Total",
        largura: 34,
        alinhar: "right",
        valor: (i: It) => valor2(Math.round(i.quantidade * i.valor_unitario * 100) / 100),
        negrito: () => true,
      },
    ],
    oc.itens,
    { titulo: "Itens" },
  );
  dd.fonte(11, "bold");
  dd.garantir(8);
  pdf.text(textoPdf(`Total: ${reais(oc.valor_total)}`), L.largura - L.margem, dd.y + 5, {
    align: "right",
  });
  dd.y += 10;
  dd.titulo("Condições e entrega");
  dd.fonte(9);
  for (const l of [
    `Pagamento: ${oc.condicao_pagamento || "a combinar"}`,
    `Entrega prevista: ${oc.data_entrega_prevista ? dataBr(oc.data_entrega_prevista) : "a combinar"}`,
    `Local de entrega: ${oc.local_entrega || extra.obra}`,
    `Frete: ${oc.frete_tipo === "FOB" ? `FOB (${reais(oc.frete_valor)})` : "CIF — entrega na obra"}`,
    oc.impostos ? `Impostos: ${reais(oc.impostos)}` : "",
    oc.desconto ? `Desconto: ${reais(oc.desconto)}` : "",
    oc.avulso ? `Pedido avulso (emergência): ${oc.justificativa_avulso}` : "",
    extra.requisicoes.length ? `Requisições atendidas: ${extra.requisicoes.join(", ")}` : "",
    oc.observacoes ? `Observações: ${oc.observacoes}` : "",
    "Mencione o número deste pedido na nota fiscal.",
  ].filter(Boolean)) {
    for (const t of dd.linhas(l, dd.larguraUtil)) {
      dd.garantir(5);
      pdf.text(t, L.margem, dd.y + 4);
      dd.y += 5;
    }
  }
  rodapeDasPaginas(pdf, L, `${numeroOc(oc.numero)} — ${extra.empresa}`);
  return pdf.output("blob");
}
