import { describe, expect, it } from "vitest";
import {
  calcularOrcamento,
  categoriaDaClasse,
  curvaAbc,
  diferencaDeReferencia,
  explodirInsumos,
  linhasVisiveis,
  participacao,
  proximaOrdem,
  renumerar,
  resumoAbc,
  todasAsLinhas,
  totaisPorEtapa,
  type InfoInsumo,
  type ItemAnaliticoAbc,
  type ItemOrcamento,
} from "@/lib/orcamento";

let n = 0;
const item = (extra: Partial<ItemOrcamento>): ItemOrcamento => ({
  id: `i${++n}`,
  pai_id: null,
  ordem: n,
  numero: "",
  nivel: 1,
  tipo: "item",
  fonte: "PROPRIO",
  codigo: "",
  descricao: `Item ${n}`,
  unidade: "UN",
  quantidade: 0,
  custo_unitario: 0,
  bdi_percentual: null,
  observacao: "",
  codigo_sequencia: "",
  agrupador: "",
  ...extra,
});

// 1 Alvenaria
//   1.1 Argamassa (SINAPI 87292) 12,3456789 m³ × 480,12
//   1.2 Bloco (próprio) 100 × 3,33 com BDI próprio de 10%
// 2 Pintura
//   2.1 Pintura 50 m² × 10,01
const etapa1 = item({ id: "e1", tipo: "etapa", descricao: "Alvenaria", ordem: 1 });
const arg = item({
  id: "a",
  pai_id: "e1",
  ordem: 1,
  fonte: "SINAPI",
  codigo: "87292",
  quantidade: 12.3456789,
  custo_unitario: 480.12,
  unidade: "M3",
});
const bloco = item({
  id: "b",
  pai_id: "e1",
  ordem: 2,
  quantidade: 100,
  custo_unitario: 3.33,
  bdi_percentual: 10,
});
const etapa2 = item({ id: "e2", tipo: "etapa", descricao: "Pintura", ordem: 2 });
const pint = item({
  id: "p",
  pai_id: "e2",
  ordem: 1,
  quantidade: 50,
  custo_unitario: 10.01,
  codigo: "PINT",
});
const ITENS = [pint, bloco, etapa2, arg, etapa1]; // fora de ordem de propósito

describe("totais", () => {
  const { raiz, totais, porId } = calcularOrcamento(ITENS, 25);

  it("numera pela posição e soma as etapas", () => {
    expect(todasAsLinhas(raiz).map((x) => [x.numero, x.item.id, x.nivel])).toEqual([
      ["1", "e1", 1],
      ["1.1", "a", 2],
      ["1.2", "b", 2],
      ["2", "e2", 1],
      ["2.1", "p", 2],
    ]);
  });

  it("item: qtd × custo e preço com BDI arredondados a centavos", () => {
    const a = porId.get("a")!;
    expect(a.custoTotal).toBe(592741n); // 12,3456789 × 480,12 = 5927,40735… → 5.927,41
    expect(a.precoUnitario).toBe(60015n); // 480,12 × 1,25 = 600,15
    expect(a.precoTotal).toBe(740926n); // 12,3456789 × 600,15 = 7409,2592… → 7.409,26
    const b = porId.get("b")!;
    expect(b.bdi).toBe(10);
    expect(b.precoUnitario).toBe(366n); // 3,33 × 1,10 = 3,663 → 3,66
    expect(b.precoTotal).toBe(36600n);
  });

  it("etapas e total geral com e sem BDI", () => {
    expect(porId.get("e1")!.custoTotal).toBe(592741n + 33300n);
    expect(porId.get("e1")!.precoTotal).toBe(740926n + 36600n);
    expect(totais.custo).toBe(592741n + 33300n + 50050n);
    expect(totais.preco).toBe(740926n + 36600n + 62550n); // 10,01 × 1,25 = 12,5125 → 12,51 × 50
    expect(totais.bdiValor).toBe(totais.preco - totais.custo);
  });

  it("% do total soma 100 nas etapas", () => {
    const soma = raiz.reduce((s, x) => s + x.percentual, 0);
    expect(soma).toBeCloseTo(100, 3);
    expect(totaisPorEtapa(raiz).map((e) => e.descricao)).toEqual(["Alvenaria", "Pintura"]);
  });

  it("etapas recolhidas escondem os filhos", () => {
    expect(linhasVisiveis(raiz, new Set(["e1"])).map((x) => x.item.id)).toEqual(["e1", "e2", "p"]);
  });

  it("orçamento vazio", () => {
    const r = calcularOrcamento([], 25);
    expect(r.totais).toEqual({ custo: 0n, preco: 0n, bdiValor: 0n });
  });
});

describe("numeração gravada e ordem", () => {
  it("só devolve os itens cujo número ou nível mudou", () => {
    const mudou = renumerar([
      { ...etapa1, numero: "1", nivel: 1 },
      { ...arg, numero: "1.1", nivel: 2 },
      { ...bloco, numero: "9", nivel: 1 },
    ]);
    expect(mudou).toEqual([{ id: "b", numero: "1.2", nivel: 2 }]);
  });
  it("próxima ordem dentro do pai", () => {
    expect(proximaOrdem(ITENS, "e1")).toBe(3);
    expect(proximaOrdem(ITENS, null)).toBe(3);
    expect(proximaOrdem(ITENS, "inexistente")).toBe(1);
  });
});

describe("troca de referência", () => {
  it("mostra a diferença por item SINAPI e os códigos que sumiram", () => {
    const { raiz } = calcularOrcamento(ITENS, 25);
    const d = diferencaDeReferencia(todasAsLinhas(raiz), new Map([["87292", 500]]));
    expect(d.itens).toEqual([
      {
        id: "a",
        numero: "1.1",
        codigo: "87292",
        descricao: arg.descricao,
        antigo: 48012n,
        novo: 50000n,
        diferencaTotal: 617284n - 592741n, // 12,3456789 × 500 = 6172,84
      },
    ]);
    expect(diferencaDeReferencia(todasAsLinhas(raiz), new Map()).itens[0]!.novo).toBeNull();
  });
});

describe("curva ABC e participação", () => {
  // 87292 (argamassa) = 1,11 m³ areia + 180 kg cimento + 8,1234567 h pedreiro
  // 103324 (alvenaria) = 0,0122 × 87292 + 0,9 h pedreiro
  const analitico = new Map<string, ItemAnaliticoAbc[]>([
    [
      "87292",
      [
        { tipo: "insumo", item_codigo: "370", coeficiente: 1.11 },
        { tipo: "insumo", item_codigo: "1379", coeficiente: 180 },
        { tipo: "insumo", item_codigo: "4750", coeficiente: 8.1234567 },
      ],
    ],
    [
      "103324",
      [
        { tipo: "composicao", item_codigo: "87292", coeficiente: 0.0122 },
        { tipo: "insumo", item_codigo: "4750", coeficiente: 0.9 },
      ],
    ],
  ]);
  const insumos = new Map<string, InfoInsumo>([
    ["370", { descricao: "AREIA", unidade: "M3", classe: "MATERIAL", preco: 98.1 }],
    ["1379", { descricao: "CIMENTO", unidade: "KG", classe: "MATERIAL", preco: 0.71 }],
    ["4750", { descricao: "PEDREIRO", unidade: "H", classe: "MAO DE OBRA", preco: 25.4 }],
  ]);

  it("explode composições em qualquer profundidade e soma o mesmo insumo", () => {
    const itens = [
      item({ id: "x", fonte: "SINAPI", codigo: "103324", quantidade: 100, custo_unitario: 1 }),
      item({ id: "y", fonte: "SINAPI", codigo: "87292", quantidade: 1, custo_unitario: 1 }),
      item({
        id: "z",
        fonte: "COTACAO",
        codigo: "COT-1",
        descricao: "Porta",
        quantidade: 2,
        custo_unitario: 850,
      }),
    ];
    const { raiz } = calcularOrcamento(itens, 0);
    const ex = explodirInsumos(raiz, analitico, insumos);
    const por = Object.fromEntries(ex.map((l) => [l.codigo, l]));
    // pedreiro: 100 × 0,9 + 100 × 0,0122 × 8,1234567 + 1 × 8,1234567 = 90 + 9,9106172 + 8,1234567
    expect(Number(por["4750"]!.quantidade) / 1e7).toBeCloseTo(108.0340739, 6);
    // areia: 100 × 0,0122 × 1,11 + 1,11 = 1,3542 + 1,11
    expect(Number(por["370"]!.quantidade) / 1e7).toBeCloseTo(2.4642, 7);
    expect(por["370"]!.total).toBe(24174n); // 2,4642 × 98,10 = 241,738… → 241,74
    expect(por["COT-1"]).toMatchObject({ descricao: "Porta", total: 170000n, categoria: "outros" });
  });

  it("classifica A/B/C por 80/15/5% e calcula a participação", () => {
    const abc = curvaAbc([
      {
        chave: "1",
        codigo: "1",
        descricao: "",
        unidade: "",
        categoria: "material",
        quantidade: 0n,
        custoUnitario: 0n,
        total: 70000n,
      },
      {
        chave: "2",
        codigo: "2",
        descricao: "",
        unidade: "",
        categoria: "mao_obra",
        quantidade: 0n,
        custoUnitario: 0n,
        total: 15000n,
      },
      {
        chave: "3",
        codigo: "3",
        descricao: "",
        unidade: "",
        categoria: "material",
        quantidade: 0n,
        custoUnitario: 0n,
        total: 10000n,
      },
      {
        chave: "4",
        codigo: "4",
        descricao: "",
        unidade: "",
        categoria: "equipamento",
        quantidade: 0n,
        custoUnitario: 0n,
        total: 5000n,
      },
    ]);
    expect(abc.map((l) => [l.codigo, l.percentual, l.acumulado, l.classe])).toEqual([
      ["1", 70, 70, "A"],
      ["2", 15, 85, "A"], // começa abaixo de 80%: ainda A
      ["3", 10, 95, "B"],
      ["4", 5, 100, "C"],
    ]);
    expect(resumoAbc(abc).map((r) => [r.classe, r.itens, r.percentual])).toEqual([
      ["A", 2, 85],
      ["B", 1, 10],
      ["C", 1, 5],
    ]);
    expect(participacao(abc).map((p) => [p.categoria, p.percentual])).toEqual([
      ["material", 80],
      ["mao_obra", 15],
      ["equipamento", 5],
      ["outros", 0],
    ]);
  });

  it("categoria pela classe do insumo", () => {
    expect(categoriaDaClasse("MAO DE OBRA")).toBe("mao_obra");
    expect(categoriaDaClasse("Mão de obra")).toBe("mao_obra");
    expect(categoriaDaClasse("EQUIPAMENTO PARA AQUISIÇÃO")).toBe("equipamento");
    expect(categoriaDaClasse("MATERIAL")).toBe("material");
    expect(categoriaDaClasse("SERVICOS")).toBe("outros");
  });
});
