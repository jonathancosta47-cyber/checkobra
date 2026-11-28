import { describe, expect, it } from "vitest";
import {
  itensAcimaDoOrcado,
  previaDoAditivo,
  proximoNumero,
  proximoNumeroAditivo,
  proximosStatus,
  quantidadeSugerida,
  saldoDosItens,
  validarContrato,
  valorDoContrato,
  valorOrcadoDosItens,
  type ItemOrcado,
} from "@/lib/contratos";

describe("numeração, status e validação", () => {
  it("próximo número CT-00n", () => {
    expect(proximoNumero([])).toBe("CT-001");
    expect(proximoNumero(["CT-001", "CT-009", "Contrato antigo"])).toBe("CT-010");
    expect(proximoNumero(["ct-120"])).toBe("CT-121");
    expect(proximoNumeroAditivo([{ numero: 1 }, { numero: 3 }])).toBe(4);
  });
  it("mudanças de status permitidas", () => {
    expect(proximosStatus("rascunho")).toEqual(["vigente", "cancelado"]);
    expect(proximosStatus("vigente")).toEqual(["encerrado", "cancelado"]);
    expect(proximosStatus("encerrado")).toEqual([]);
    expect(proximosStatus("cancelado")).toEqual([]);
  });
  it("valida os dados do contrato", () => {
    const ok = {
      numero: "CT-001",
      objeto: "Alvenaria",
      empreiteiroId: "e",
      retencao: 5,
      inicio: "2026-06-01",
      termino: "2026-12-31",
    };
    expect(validarContrato(ok)).toBeNull();
    expect(validarContrato({ ...ok, empreiteiroId: "" })).toMatch(/empreiteiro/);
    expect(validarContrato({ ...ok, objeto: " " })).toMatch(/objeto/);
    expect(validarContrato({ ...ok, retencao: 120 })).toMatch(/Retenção/);
    expect(validarContrato({ ...ok, retencao: null })).toMatch(/Retenção/);
    expect(validarContrato({ ...ok, termino: "2026-01-01" })).toMatch(/término/);
  });
});

describe("valores", () => {
  const orcados = new Map<string, ItemOrcado>([
    ["a", { id: "a", quantidade: 100, custo_unitario: 75.89 }],
    ["b", { id: "b", quantidade: 10, custo_unitario: 42 }],
  ]);
  it("valor do contrato item a item, arredondado a centavos", () => {
    const itens = [
      { orcamento_item_id: "a", quantidade: 50.1234567, preco_unitario: 70 }, // 3.508,641969 → 3.508,64
      { orcamento_item_id: "b", quantidade: 2.5, preco_unitario: 0.03 }, // 0,075 → 0,08
    ];
    expect(valorDoContrato(itens)).toBe(350864n + 8n);
    // pelo orçamento: 50,1234567 × 75,89 = 3.803,87… → 3.803,87; 2,5 × 42 = 105,00
    expect(valorOrcadoDosItens(itens, orcados)).toBe(380387n + 10500n);
  });
});

describe("saldo dos itens entre contratos", () => {
  const orcados: ItemOrcado[] = [
    { id: "a", quantidade: 100, custo_unitario: 75.89 },
    { id: "b", quantidade: 10, custo_unitario: 42 },
  ];
  const contratados = [
    { contrato_id: "c1", orcamento_item_id: "a", quantidade: 60, status: "vigente" },
    { contrato_id: "c2", orcamento_item_id: "a", quantidade: 50, status: "rascunho" },
    { contrato_id: "c3", orcamento_item_id: "a", quantidade: 999, status: "cancelado" }, // não conta
    { contrato_id: "c2", orcamento_item_id: "b", quantidade: 4, status: "rascunho" },
  ];
  it("orçado, outros contratos, este contrato e saldo", () => {
    const s = saldoDosItens(orcados, contratados, "c2");
    expect(s.get("a")).toEqual({
      orcado: 1000000000n,
      outros: 600000000n,
      aqui: 500000000n,
      saldo: -100000000n,
    });
    expect(s.get("b")!.saldo).toBe(60000000n);
    expect(itensAcimaDoOrcado(s)).toEqual(["a"]);
  });
  it("quantidade sugerida: o saldo, ou o orçado se não sobrou", () => {
    const s = saldoDosItens(orcados, contratados, "novo");
    expect(quantidadeSugerida(s.get("a"))).toBe(100); // saldo -10 → sugere o orçado
    expect(quantidadeSugerida(s.get("b"))).toBe(6);
    expect(quantidadeSugerida(undefined)).toBe(0);
  });
});

describe("prévia do aditivo", () => {
  const itens = [{ orcamento_item_id: "a", quantidade: 40, preco_unitario: 70 }];
  const linhas = [
    {
      orcamento_item_id: "a",
      quantidade_nova: 55,
      preco_novo: 72.5,
      quantidade_anterior: null,
      preco_anterior: null,
    },
    {
      orcamento_item_id: "b",
      quantidade_nova: 10,
      preco_novo: 40,
      quantidade_anterior: null,
      preco_anterior: null,
    },
  ];
  it("antes de aplicar, compara com os itens atuais do contrato", () => {
    const p = previaDoAditivo(itens, linhas, false);
    expect(p.linhas[0]).toMatchObject({
      antes: { quantidade: 40, preco: 70 },
      depois: { quantidade: 55, preco: 72.5 },
      diferenca: 398750n - 280000n,
    });
    expect(p.linhas[1]).toMatchObject({ antes: null, diferenca: 40000n });
    expect(p.diferenca).toBe(118750n + 40000n);
  });
  it("depois de aplicado, usa os valores anteriores guardados", () => {
    const aplicadas = [
      { ...linhas[0]!, quantidade_anterior: 40, preco_anterior: 70 },
      { ...linhas[1]! },
    ];
    const itensDepois = [
      { orcamento_item_id: "a", quantidade: 55, preco_unitario: 72.5 },
      { orcamento_item_id: "b", quantidade: 10, preco_unitario: 40 },
    ];
    expect(previaDoAditivo(itensDepois, aplicadas, true).diferenca).toBe(158750n);
  });
});
