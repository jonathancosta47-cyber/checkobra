import { describe, expect, it } from "vitest";
import {
  criaCiclo,
  custoDaComposicao,
  itensDeSinapi,
  type Contexto,
  type ItemComposicao,
  type Proprio,
} from "@/lib/composicoes";

const p = (
  id: string,
  tipo: "insumo" | "composicao",
  categoria: Proprio["categoria"],
  preco: number | null,
): Proprio => ({
  id,
  tipo,
  codigo: id.toUpperCase(),
  descricao: id,
  unidade: "un",
  categoria,
  preco,
});
const s = (
  codigo: string,
  coef: number,
  origem: ItemComposicao["origem"] = "sinapi_insumo",
): ItemComposicao => ({
  origem,
  sinapi_codigo: codigo,
  proprio_id: null,
  coeficiente: coef,
});
const pr = (id: string, coef: number): ItemComposicao => ({
  origem: "proprio",
  sinapi_codigo: "",
  proprio_id: id,
  coeficiente: coef,
});

// Argamassa (própria) = 0,25 sc cimento SINAPI (R$ 40,00) + 0,9 m3 areia própria (R$ 120,00) + 2 h servente (R$ 25,50)
// Alvenaria (própria) = 12,5 blocos SINAPI (R$ 3,37) + 0,012 m3 argamassa (própria) + 1 composição SINAPI de chapisco
const ctx = (): Contexto => ({
  proprios: new Map([
    ["areia", p("areia", "insumo", "material", 120)],
    ["arg", p("arg", "composicao", "material", null)],
    ["alv", p("alv", "composicao", "material", null)],
    ["sem", p("sem", "insumo", "material", null)],
  ]),
  itensDe: new Map([
    ["arg", [s("00367", 0.25), pr("areia", 0.9), s("88316", 2)]],
    ["alv", [s("07258", 12.5), pr("arg", 0.012), s("87878", 1, "sinapi_composicao")]],
  ]),
  sinapiInsumos: new Map([
    ["00367", { descricao: "Cimento CP-II", unidade: "sc", classe: "MATERIAL", preco: 40 }],
    ["88316", { descricao: "Servente", unidade: "h", classe: "MAO DE OBRA", preco: 25.5 }],
    ["07258", { descricao: "Bloco cerâmico", unidade: "un", classe: "MATERIAL", preco: 3.37 }],
  ]),
  sinapiComposicoes: new Map([
    [
      "87878",
      {
        descricao: "Chapisco",
        unidade: "m2",
        custo_total: 4.1,
        custo_material: 1.2,
        custo_mao_obra: 2.5,
        custo_equipamento: 0.4,
      },
    ],
  ]),
});

describe("custo de composição própria", () => {
  it("soma as linhas por categoria", () => {
    const r = custoDaComposicao("arg", ctx());
    // 0,25 × 40 = 10,00 (material); 0,9 × 120 = 108,00 (material); 2 × 25,50 = 51,00 (mão de obra)
    expect(r.custo).toEqual({
      material: 11800n,
      mao_de_obra: 5100n,
      equipamento: 0n,
      servico: 0n,
      total: 16900n,
    });
    expect(r.arvore.map((n) => [n.codigo, n.custoTotal])).toEqual([
      ["00367", 1000n],
      ["AREIA", 10800n],
      ["88316", 5100n],
    ]);
    expect(r.faltando).toEqual([]);
  });
  it("aninhada: composição própria dentro de outra e composição SINAPI repartida", () => {
    const r = custoDaComposicao("alv", ctx());
    // blocos 12,5 × 3,37 = 42,13 (42,125 → 42,13); argamassa 0,012 × 169,00 = 2,03 (material 1,42; MO 0,61);
    // chapisco 1 × 4,10 (material 1,20; MO 2,50; equipamento 0,40)
    expect(r.custo.total).toBe(4213n + 203n + 410n);
    expect(r.custo.mao_de_obra).toBe(61n + 250n);
    expect(r.custo.equipamento).toBe(40n);
    expect(r.custo.material + r.custo.mao_de_obra + r.custo.equipamento + r.custo.servico).toBe(
      r.custo.total,
    );
    expect(r.arvore[1]!.filhos.map((f) => f.codigo)).toEqual(["00367", "AREIA", "88316"]);
  });
  it("sem preço entra como zero e vai para a lista de faltando", () => {
    const c = ctx();
    c.itensDe.set("x", [pr("sem", 2), s("99999", 1)]);
    c.proprios.set("x", p("x", "composicao", "material", null));
    const r = custoDaComposicao("x", c);
    expect(r.custo.total).toBe(0n);
    expect(r.faltando).toEqual(["SEM", "99999"]);
  });
});

describe("ciclo", () => {
  it("detecta ciclo direto e indireto (e o cálculo não trava)", () => {
    const itens = new Map<string, ItemComposicao[]>([
      ["a", [pr("b", 1)]],
      ["b", [pr("c", 1)]],
      ["c", []],
    ]);
    expect(criaCiclo("a", "a", itens)).toBe(true);
    expect(criaCiclo("c", "a", itens)).toBe(true); // c passaria a usar a, que usa b, que usa c
    expect(criaCiclo("a", "c", itens)).toBe(false);
    const c = ctx();
    c.proprios.set("a", p("a", "composicao", "material", null));
    c.proprios.set("b", p("b", "composicao", "material", null));
    c.itensDe.set("a", [pr("b", 1)]);
    c.itensDe.set("b", [pr("a", 1)]);
    expect(custoDaComposicao("a", c).ciclo).toBe(true);
  });
  it("duplicar de uma composição SINAPI copia os itens com os coeficientes", () => {
    expect(
      itensDeSinapi([
        { tipo: "insumo", codigo: "00367", coeficiente: 0.25 },
        { tipo: "composicao", codigo: "87878", coeficiente: 1 },
      ]),
    ).toEqual([s("00367", 0.25), s("87878", 1, "sinapi_composicao")]);
  });
});
