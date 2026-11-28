import { describe, expect, it } from "vitest";
import { lerCsv, type Celula } from "@/lib/importar-cronograma";
import {
  casarComSinapi,
  conferirTotal,
  custoFinal,
  encontrarCabecalhoOrc,
  faltandoOrc,
  lerFonte,
  lerLinhasOrc,
  lerNumeroItem,
  montarItens,
  MODELO_ORCAMENTO_CSV,
  resumoImportacao,
  sugerirMapaOrc,
  type InfoSinapi,
} from "@/lib/importar-orcamento";

// planilha como sai de um software de orçamento: título, cabeçalho na linha 4, etapas, subtotal
const PLANILHA: Celula[][] = [
  ["ORÇAMENTO SINTÉTICO — RESIDENCIAL EXEMPLO"],
  ["BDI: 25%"],
  [],
  [
    "Item",
    "Código",
    "Banco",
    "Descrição",
    "Und",
    "Quant.",
    "Custo Unitário (R$)",
    "Preço Unit. c/ BDI",
    "Total (R$)",
  ],
  ["1", null, null, "INFRAESTRUTURA", null, null, null, null, "9.732,33"],
  ["1.1", null, null, "Fundações", null, null, null, null, "9.732,33"],
  [
    "1.1.1",
    "96527",
    "SINAPI",
    "ESCAVAÇÃO MANUAL DE VALA",
    "M3",
    "34,5",
    "92,11",
    "115,14",
    "3.972,33",
  ],
  ["1.1.2", "00096619", "SINAPI", "LASTRO DE CONCRETO MAGRO", "M2", 120, 38.4, 48, 5760],
  [null, null, null, "Subtotal INFRAESTRUTURA", null, null, null, null, "9.732,33"],
  ["2", null, null, "ALVENARIA", null, null, null, null, null],
  ["2.1", "103324", "SINAPI", null, null, "850,25", "70,00", null, null], // descrição e unidade do SINAPI
  ["2.2", "999999", "SINAPI", "Item com código errado", "UN", "1", "10,00", null, null],
  ["2.3", "COT-1", "Cotação", "Porta pronta", "UN", "abc", "850,00", null, null],
  [],
  [null, null, null, "TOTAL GERAL", null, null, null, null, "91.516,60"],
];

describe("cabeçalho e colunas", () => {
  it("acha o cabeçalho abaixo do título e sugere as colunas", () => {
    const h = encontrarCabecalhoOrc(PLANILHA);
    expect(h).toBe(3);
    const m = sugerirMapaOrc(PLANILHA[h]!.map((c) => String(c ?? "")));
    expect(m).toEqual({
      item: 0,
      codigo: 1,
      fonte: 2,
      descricao: 3,
      unidade: 4,
      quantidade: 5,
      custo: 6,
      precoBdi: 7,
      total: 8,
    });
    expect(faltandoOrc(m)).toEqual([]);
    expect(faltandoOrc(sugerirMapaOrc(["Descrição", "Valor"]))).toEqual(["Quantidade"]);
  });
});

describe("numeração e hierarquia", () => {
  it("normaliza a numeração do item", () => {
    expect(lerNumeroItem("01.02.003")).toBe("1.2.3");
    expect(lerNumeroItem(1.2)).toBe("1.2");
    expect(lerNumeroItem("3.")).toBe("3");
    expect(lerNumeroItem("A.1")).toBeNull();
    expect(lerNumeroItem(null)).toBeNull();
  });

  it("1.10 que o Excel guardou como 1.1 vira 1.10 depois do 1.9", () => {
    const dados: Celula[][] = [
      ["Item", "Descrição", "Unidade", "Quantidade"],
      [1, "Etapa", null, null],
    ];
    for (let k = 1; k <= 9; k++) dados.push([Number(`1.${k}`), `Item ${k}`, "UN", 1]);
    dados.push([1.1, "Item 10", "UN", 1]);
    const r = lerLinhasOrc(dados, 0, sugerirMapaOrc(dados[0]!.map(String)));
    expect(r.linhas.at(-1)!.numero).toBe("1.10");
  });

  it("etapas sem quantidade e sem unidade; totais separados; erros por linha", () => {
    const h = encontrarCabecalhoOrc(PLANILHA);
    const r = lerLinhasOrc(PLANILHA, h, sugerirMapaOrc(PLANILHA[h]!.map((c) => String(c ?? ""))));
    expect(r.linhas.map((l) => [l.numero, l.tipo])).toEqual([
      ["1", "etapa"],
      ["1.1", "etapa"],
      ["1.1.1", "item"],
      ["1.1.2", "item"],
      ["2", "etapa"],
      ["2.1", "item"],
      ["2.2", "item"],
      ["2.3", "item"],
    ]);
    expect(r.totais).toEqual([
      { linha: 9, rotulo: "Subtotal INFRAESTRUTURA", valor: 9732.33, geral: false },
      { linha: 15, rotulo: "TOTAL GERAL", valor: 91516.6, geral: true },
    ]);
    expect(r.linhas[2]).toMatchObject({
      quantidade: 34.5,
      custo: 92.11,
      precoBdi: 115.14,
      total: 3972.33,
    });
    expect(r.linhas[3]).toMatchObject({ codigo: "00096619", quantidade: 120, custo: 38.4 });
    expect(r.linhas[7]!.erros).toEqual(["Quantidade inválida"]);
    expect(r.linhas[5]!.erros).toEqual(["Descrição vazia"]); // antes de casar com o SINAPI
  });
});

describe("fonte", () => {
  it("SINAPI, cotação e próprio", () => {
    expect(lerFonte("SINAPI", "1")).toBe("SINAPI");
    expect(lerFonte("Cotação de mercado", "")).toBe("COTACAO");
    expect(lerFonte("Composição própria", "CP-1")).toBe("PROPRIO");
    expect(lerFonte("", "87292")).toBe("SINAPI"); // sem fonte, código numérico do SINAPI
    expect(lerFonte("", "AB-1")).toBe("PROPRIO");
  });
});

describe("casar com o SINAPI e montar o orçamento", () => {
  const h = encontrarCabecalhoOrc(PLANILHA);
  const lida = lerLinhasOrc(PLANILHA, h, sugerirMapaOrc(PLANILHA[h]!.map((c) => String(c ?? ""))));
  const base = new Map<string, InfoSinapi>([
    ["96527", { custo: 92.11, descricao: "ESCAVAÇÃO MANUAL DE VALA", unidade: "M3" }],
    ["96619", { custo: 38.4, descricao: "LASTRO", unidade: "M2" }],
    ["103324", { custo: 75.89, descricao: "ALVENARIA DE VEDAÇÃO 9X19X19", unidade: "M2" }],
  ]);
  // a linha 2.1 não tem descrição: o SINAPI preenche e o erro some
  const linhas = casarComSinapi(lida.linhas, base);

  it("preenche os vazios, marca divergência e avisa o código não encontrado", () => {
    const alv = linhas.find((l) => l.codigo === "103324")!;
    expect(alv).toMatchObject({
      descricao: "ALVENARIA DE VEDAÇÃO 9X19X19",
      unidade: "M2",
      divergente: true,
      erros: [],
    });
    expect(linhas.find((l) => l.codigo === "96619")).toMatchObject({
      divergente: false,
      codigo: "96619",
    });
    const errado = linhas.find((l) => l.codigo === "999999")!;
    expect(errado.fonte).toBe("PROPRIO");
    expect(errado.avisos[0]).toMatch(/não encontrado/);
    expect(resumoImportacao(linhas)).toMatchObject({
      etapas: 3,
      itens: 4,
      comErro: 1,
      sinapi: 3,
      divergentes: 1,
      naoEncontrados: 1,
    });
  });

  it("custo final: planilha ou SINAPI, e derivado do preço com BDI quando falta", () => {
    const alv = linhas.find((l) => l.codigo === "103324")!;
    expect(custoFinal(alv, false, 25)).toBe(70);
    expect(custoFinal(alv, true, 25)).toBe(75.89);
    const semCusto = { ...alv, custo: null, sinapi: null, precoBdi: 52.5 };
    expect(custoFinal(semCusto, false, 25)).toBe(42);
  });

  it("monta a árvore pela numeração e confere o total da planilha", () => {
    let id = 0;
    const itens = montarItens(linhas, {
      usarSinapi: () => true,
      bdi: 25,
      novoId: () => `n${++id}`,
    });
    const por = Object.fromEntries(itens.map((i) => [i.numero, i]));
    expect(itens).toHaveLength(7); // a linha com erro fica de fora
    expect(por["1.1"]!.pai_id).toBe(por["1"]!.id);
    expect(por["1.1.1"]!.pai_id).toBe(por["1.1"]!.id);
    expect(por["2.1"]).toMatchObject({
      pai_id: por["2"]!.id,
      nivel: 2,
      custo_unitario: 75.89,
      fonte: "SINAPI",
    });
    const c = conferirTotal(lida, itens, 25);
    expect(c.planilha).toBe(91516.6);
    // 9.732,33 + 850,25 × 94,86 + 1 × 12,50 = 90.399,55 (a porta com erro não entra)
    expect(c.calculado).toBe(90399.55);
    expect(c.diferenca).toBe(-1117.05);
  });

  it("o modelo de planilha é lido de volta sem erros e bate com o total", () => {
    const t = lerCsv(MODELO_ORCAMENTO_CSV);
    const dados = [t.cabecalho, ...t.linhas] as Celula[][];
    const hh = encontrarCabecalhoOrc(dados);
    const l = lerLinhasOrc(dados, hh, sugerirMapaOrc(t.cabecalho));
    expect(l.linhas.every((x) => !x.erros.length)).toBe(true);
    let id = 0;
    const itens = montarItens(casarComSinapi(l.linhas, new Map()), {
      usarSinapi: () => false,
      bdi: 25,
      novoId: () => `m${++id}`,
    });
    expect(conferirTotal(l, itens, 25).diferenca).toBe(0);
  });
});

describe("atividade do sequenciamento", () => {
  it("sugerida pelo nome ao importar", () => {
    const dados: Celula[][] = [
      ["Item", "Descrição", "Unidade", "Quantidade"],
      ["1", "Revestimento", null, null],
      ["1.1", "Emboço interno", "M2", 100],
      ["1.2", "Reunião com a prefeitura", "UN", 1],
    ];
    const l = lerLinhasOrc(dados, 0, sugerirMapaOrc(dados[0]!.map(String)));
    let id = 0;
    const itens = montarItens(casarComSinapi(l.linhas, new Map()), {
      usarSinapi: () => false,
      bdi: 0,
      novoId: () => `a${++id}`,
    });
    expect(itens.map((i) => i.codigo_sequencia)).toEqual(["", "ap.emboco-int", ""]);
  });
});
