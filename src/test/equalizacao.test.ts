import { describe, expect, it } from "vitest";
import {
  alertaPrazo,
  consolidarItens,
  diferencaPrimeiroSegundo,
  documentoValido,
  economia,
  faltamPropostas,
  foraDaCurva,
  formatarDocumento,
  itemDeReferencia,
  menorGlobal,
  menorPorItem,
  nivelAprovacao,
  podeConcluir,
  precisaJustificar,
  ranking,
  resultadoDaCompra,
  totaisDaProposta,
  totalReferencia,
  unitarioEqualizado,
  type ItemEq,
  type PropostaEq,
} from "@/lib/equalizacao";

const itens: ItemEq[] = [
  {
    id: "cim",
    descricao: "Cimento",
    unidade: "sc",
    quantidade: 100,
    tipo_linha: "material",
    preco_referencia: 35,
    data_necessaria: "2026-12-20",
  },
  {
    id: "are",
    descricao: "Areia",
    unidade: "m³",
    quantidade: 10,
    tipo_linha: "material",
    preco_referencia: null,
    data_necessaria: "2026-12-20",
  },
  {
    id: "mo",
    descricao: "Assentamento",
    unidade: "m²",
    quantidade: 200,
    tipo_linha: "mao_de_obra",
    preco_referencia: 30,
  },
];

const prop = (
  id: string,
  precos: Record<string, number | null>,
  extra: Partial<PropostaEq> = {},
): PropostaEq => ({
  id,
  fornecedor: id,
  status: "recebida",
  frete_tipo: "CIF",
  frete_valor: 0,
  impostos_inclusos: true,
  iss_pct: 0,
  icms_pct: 0,
  ipi_pct: 0,
  desconto: 0,
  prazo_dias: 5,
  precos: Object.entries(precos).map(([item_id, v]) => ({
    item_id,
    valor_unitario: v,
    nao_cotou: v === null,
  })),
  ...extra,
});

// A: CIF, tudo cotado. B: FOB R$ 300 e não cotou a areia. C: impostos fora (ICMS 10% no material, ISS 5% na MO).
const A = prop("A", { cim: 34, are: 120, mo: 28 });
const B = prop("B", { cim: 30, are: null, mo: 27 }, { frete_tipo: "FOB", frete_valor: 300 });
const C = prop(
  "C",
  { cim: 31, are: 100, mo: 25 },
  { impostos_inclusos: false, icms_pct: 10, iss_pct: 5, desconto: 100 },
);
const todas = [A, B, C];

describe("total equalizado por fornecedor", () => {
  it("CIF sem extras", () => {
    expect(totaisDaProposta(A, itens, todas).totalEqualizado).toBe(3400 + 1200 + 5600);
  });
  it("FOB soma o frete; item não cotado completado pelo maior preço dos outros (sem referência)", () => {
    expect(unitarioEqualizado(itens[1]!, B, todas)).toEqual({ valor: 120, equalizado: true });
    const t = totaisDaProposta(B, itens, todas);
    expect(t).toMatchObject({ complemento: 1200, naoCotados: 1, frete: 300 });
    expect(t.totalEqualizado).toBe(3000 + 1200 + 5400 + 300);
    expect(t.totalCotado).toBe(3000 + 5400 + 300);
  });
  it("item não cotado com referência usa a referência", () => {
    const D = prop("D", { cim: null, are: 90, mo: 26 });
    expect(unitarioEqualizado(itens[0]!, D, [...todas, D])).toEqual({
      valor: 35,
      equalizado: true,
    });
  });
  it("impostos não inclusos: ICMS/IPI no material, ISS na mão de obra; menos o desconto", () => {
    const t = totaisDaProposta(C, itens, todas);
    // material 3100 + 1000 = 4100 → +410; MO 5000 → +250; −100
    expect(t).toMatchObject({ impostos: 660, desconto: 100 });
    expect(t.totalEqualizado).toBe(4100 + 5000 + 660 - 100);
  });
  it("ranking, 1º × 2º", () => {
    const r = ranking(itens, todas);
    expect(r.map((x) => [x.propostaId, x.totalEqualizado])).toEqual([
      ["C", 9660],
      ["B", 9900],
      ["A", 10200],
    ]);
    expect(diferencaPrimeiroSegundo(r)).toEqual({ valor: 240, percentual: 2.48 });
  });
});

describe("vencedores", () => {
  it("menor preço por item divide entre fornecedores (só quem cotou)", () => {
    expect(menorPorItem(itens, todas)).toEqual({ cim: "B", are: "C", mo: "C" });
  });
  it("menor preço global: tudo com o 1º; o que ele não cotou vai para o menor do item", () => {
    // ranking: C 9660 é o 1º
    expect(menorGlobal(itens, todas)).toEqual({ cim: "C", are: "C", mo: "C" });
    const soB = menorGlobal(itens, [A, B]);
    expect(soB).toEqual({ cim: "B", are: "A", mo: "B" });
  });
  it("compra dividida: frete, impostos e desconto proporcionais; unitários com rateio", () => {
    const r = resultadoDaCompra(itens, todas, { cim: "B", are: "C", mo: "C" });
    const b = r.porFornecedor.find((f) => f.propostaId === "B")!;
    const c = r.porFornecedor.find((f) => f.propostaId === "C")!;
    expect(b).toMatchObject({ subtotal: 3000, frete: 300, total: 3300 });
    // C ganhou 1000 + 5000 de 9100 cotados: desconto 100 × 6000/9100
    expect(c).toMatchObject({ subtotal: 6000, impostos: 350, desconto: 65.93 });
    expect(r.total).toBe(r2(3300 + 6000 + 350 - 65.93));
    expect(r.unitarios["cim"]).toBe(33); // 30 × 3300/3000
  });
  it("justificativa quando não é o menor preço", () => {
    expect(precisaJustificar(itens, todas, { cim: "A", are: "A", mo: "A" }, "global")).toBe(true);
    expect(precisaJustificar(itens, todas, menorGlobal(itens, todas), "global")).toBe(false);
  });
});

const r2 = (n: number) => Math.round(n * 100) / 100;

describe("mão de obra com ajuste de escopo", () => {
  it("ajuste manual entra no total (e no rateio)", () => {
    const sem = prop("E", { mo: 24 });
    const com = prop(
      "E",
      { mo: 24 },
      { ajustes: [{ valor: 800, justificativa: "Não inclui encargos" }] },
    );
    const so = [itens[2]!];
    expect(
      totaisDaProposta(com, so, [com]).totalEqualizado -
        totaisDaProposta(sem, so, [sem]).totalEqualizado,
    ).toBe(800);
    expect(resultadoDaCompra(so, [com], { mo: "E" }).unitarios["mo"]).toBe(28); // (4800 + 800) / 200
  });
});

describe("regra dos 3 fornecedores", () => {
  it("faltam N; exceção exige justificativa", () => {
    const duas = [A, B, { ...C, status: "desclassificada" }];
    expect(faltamPropostas(duas)).toBe(1);
    expect(podeConcluir(duas)).toEqual({ ok: false, erro: "Faltam 1 proposta" });
    expect(podeConcluir(duas, { motivo: "urgencia", justificativa: "curta" }).ok).toBe(false);
    expect(
      podeConcluir(duas, { motivo: "urgencia", justificativa: "Obra parada sem cimento" }),
    ).toEqual({
      ok: true,
      excecao: true,
    });
    expect(podeConcluir(todas)).toEqual({ ok: true, excecao: false });
    expect(nivelAprovacao(1000, { comprador: 5000, engenheiro: 50000 }, true)).toBe("admin");
  });
});

describe("referência, economia, fora da curva e prazo", () => {
  it("economia vs referência", () => {
    expect(totalReferencia(itens)).toBe(3500 + 6000);
    expect(economia(9000, 9500)).toEqual({ valor: 500, percentual: 5.26 });
    expect(economia(9000, null)).toBeNull();
  });
  it("preço mais de 30% fora da média do item", () => {
    const X = prop("X", { cim: 60 });
    const r = foraDaCurva([itens[0]!], [A, B, C, X]);
    expect(r.map((f) => f.propostaId)).toEqual(["X"]);
    expect(r[0]!.desvio).toBeGreaterThan(30);
  });
  it("prazo de entrega depois da data necessária", () => {
    expect(alertaPrazo({ prazo_dias: 15 }, itens, "2026-12-12")).toEqual({
      entrega: "2026-12-27",
      atrasados: ["Cimento", "Areia"],
    });
    expect(alertaPrazo({ prazo_dias: 3 }, itens, "2026-12-12")).toBeNull();
  });
  it("alçadas", () => {
    const a = { comprador: 5000, engenheiro: 50000 };
    expect([
      nivelAprovacao(5000, a, false),
      nivelAprovacao(5000.01, a, false),
      nivelAprovacao(60000, a, false),
    ]).toEqual(["comprador", "engenheiro", "admin"]);
  });
});

describe("requisições → pedido", () => {
  it("consolida itens iguais da mesma obra; obras diferentes ficam separadas", () => {
    const r = consolidarItens([
      {
        id: "1",
        empreendimento_id: "O1",
        descricao: "Cimento CP-II",
        unidade: "sc",
        quantidade: 50,
        data_necessaria: "2026-12-20",
      },
      {
        id: "2",
        empreendimento_id: "O1",
        descricao: "cimento  cp-ii",
        unidade: "SC",
        quantidade: 30,
        data_necessaria: "2026-12-15",
      },
      {
        id: "3",
        empreendimento_id: "O2",
        descricao: "Cimento CP-II",
        unidade: "sc",
        quantidade: 10,
      },
    ]);
    expect(r.map((i) => [i.empreendimento_id, i.quantidade, i.data_necessaria, i.origens])).toEqual(
      [
        ["O1", 80, "2026-12-15", ["1", "2"]],
        ["O2", 10, null, ["3"]],
      ],
    );
  });
});

describe("CPF/CNPJ", () => {
  it("valida dígitos e formata", () => {
    expect(documentoValido("11.222.333/0001-81")).toBe(true);
    expect(documentoValido("11222333000182")).toBe(false);
    expect(documentoValido("529.982.247-25")).toBe(true);
    expect(documentoValido("111.111.111-11")).toBe(false);
    expect(formatarDocumento("11222333000181")).toBe("11.222.333/0001-81");
  });
});

describe("referência pelo orçamento vigente", () => {
  const orc = [
    {
      id: "o1",
      empreendimento_id: "O1",
      codigo: "1379",
      descricao: "Cimento CP-II",
      unidade: "kg",
      custo_unitario: 0.8,
      codigo_sequencia: "",
    },
    {
      id: "o2",
      empreendimento_id: "O1",
      codigo: "",
      descricao: "Assentamento de porcelanato",
      unidade: "m²",
      custo_unitario: 30,
      codigo_sequencia: "PISO",
    },
    {
      id: "o3",
      empreendimento_id: "O2",
      codigo: "1379",
      descricao: "Cimento",
      unidade: "kg",
      custo_unitario: 0.9,
      codigo_sequencia: "",
    },
  ];
  const base = {
    empreendimento_id: "O1",
    insumo_codigo: "",
    descricao: "",
    unidade: "",
    codigo_sequencia: "",
    tipo_linha: "material" as const,
  };
  it("pelo código do insumo, na mesma obra", () => {
    expect(itemDeReferencia({ ...base, insumo_codigo: "1379", descricao: "x" }, orc)?.id).toBe(
      "o1",
    );
    expect(
      itemDeReferencia({ ...base, empreendimento_id: "O2", insumo_codigo: "1379" }, orc)?.id,
    ).toBe("o3");
  });
  it("pela descrição ou, na mão de obra, pelo serviço e unidade", () => {
    expect(itemDeReferencia({ ...base, descricao: "cimento cp-ii" }, orc)?.id).toBe("o1");
    expect(
      itemDeReferencia(
        {
          ...base,
          tipo_linha: "mao_de_obra",
          descricao: "Assentar piso",
          unidade: "m2".replace("2", "²"),
          codigo_sequencia: "PISO",
        },
        orc,
      )?.id,
    ).toBe("o2");
    expect(itemDeReferencia({ ...base, descricao: "Brita" }, orc)).toBeNull();
  });
});
