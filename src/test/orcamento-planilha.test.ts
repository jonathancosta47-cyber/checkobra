import { describe, expect, it } from "vitest";
import {
  aplicarPendentes,
  corrigirCustos,
  lerCampo,
  limparPendentes,
  notaDoIndice,
  paraGravar,
  percentualDoIndice,
  registrarEdicao,
} from "@/lib/orcamento-planilha";
import { calcularOrcamento, type ItemOrcamento } from "@/lib/orcamento";

const item = (
  id: string,
  pai_id: string | null,
  d: Partial<ItemOrcamento> = {},
): ItemOrcamento => ({
  id,
  pai_id,
  ordem: 1,
  tipo: "item",
  numero: "",
  nivel: 1,
  fonte: "PROPRIO",
  codigo: "",
  descricao: id,
  unidade: "m²",
  quantidade: 10,
  custo_unitario: 100,
  bdi_percentual: null,
  observacao: "",
  codigo_sequencia: "",
  agrupador: "",
  ...d,
});

const itens = [
  item("E1", null, { tipo: "etapa" }),
  item("a", "E1", { custo_unitario: 100 }),
  item("b", "E1", { custo_unitario: 33.33, fonte: "SINAPI", ordem: 2 }),
  item("E2", null, { tipo: "etapa", ordem: 2 }),
  item("c", "E2", { custo_unitario: 10 }),
];

describe("alterações pendentes", () => {
  it("registra, junta campos e some quando volta ao valor gravado", () => {
    let p = registrarEdicao(new Map(), itens[1]!, { quantidade: 12 });
    p = registrarEdicao(p, itens[1]!, { custo_unitario: 110 });
    expect(p.get("a")).toEqual({ quantidade: 12, custo_unitario: 110 });
    p = registrarEdicao(p, itens[1]!, { quantidade: 10 });
    expect(p.get("a")).toEqual({ custo_unitario: 110 });
    p = registrarEdicao(p, itens[1]!, { custo_unitario: 100 });
    expect(p.size).toBe(0);
  });

  it("os totais da tela já usam o valor pendente", () => {
    const p = registrarEdicao(new Map(), itens[1]!, { quantidade: 20 });
    const { totais } = calcularOrcamento(aplicarPendentes(itens, p), 0);
    // 20×100 + 10×33,33 + 10×10
    expect(totais.custo).toBe(243330n);
  });

  it("monta o lote para gravar com o valor de antes (para desfazer)", () => {
    const p = registrarEdicao(new Map(), itens[4]!, { descricao: "Novo", custo_unitario: 12 });
    expect(paraGravar(itens, p)).toEqual([
      {
        id: "c",
        d: { descricao: "Novo", custo_unitario: 12 },
        antes: { descricao: "c", custo_unitario: 10 },
      },
    ]);
  });

  it("limpa linhas excluídas e campos já gravados", () => {
    let p = registrarEdicao(new Map(), itens[1]!, { quantidade: 1, descricao: "x" });
    p = registrarEdicao(p, itens[4]!, { quantidade: 2 });
    const l = limparPendentes(p, ["a", "b"], { id: "a", campos: ["descricao"] });
    expect([...l]).toEqual([["a", { quantidade: 1 }]]);
  });
});

describe("lerCampo", () => {
  it("aceita número no formato brasileiro e arredonda", () => {
    expect(lerCampo("quantidade", "1.234,56789012")).toEqual({ ok: true, valor: 1234.5678901 });
    expect(lerCampo("custo_unitario", "12,345")).toEqual({ ok: true, valor: 12.35 });
    expect(lerCampo("custo_unitario", "")).toEqual({ ok: true, valor: 0 });
  });
  it("recusa negativo, texto e descrição vazia", () => {
    expect(lerCampo("quantidade", "-1").ok).toBe(false);
    expect(lerCampo("custo_unitario", "abc").ok).toBe(false);
    expect(lerCampo("descricao", "   ").ok).toBe(false);
    expect(lerCampo("fonte", "XYZ").ok).toBe(false);
    expect(lerCampo("unidade", " m³ ")).toEqual({ ok: true, valor: "m³" });
  });
});

describe("índice de correção", () => {
  it("percentual digitado ou pelos números-índice", () => {
    expect(percentualDoIndice({ modo: "percentual", percentual: "3,25%" })).toEqual({
      ok: true,
      valor: 3.25,
    });
    expect(percentualDoIndice({ modo: "numeros", base: "1.000,00", atual: "1.032,5" })).toEqual({
      ok: true,
      valor: 3.25,
    });
    expect(percentualDoIndice({ modo: "percentual", percentual: "-100" }).ok).toBe(false);
    expect(percentualDoIndice({ modo: "numeros", base: "0", atual: "10" }).ok).toBe(false);
  });

  it("corrige os custos unitários, arredondando a centavos", () => {
    expect(corrigirCustos(itens, 3.25)).toEqual([
      { id: "a", antes: 100, depois: 103.25 },
      { id: "b", antes: 33.33, depois: 34.41 }, // 34,4132…
      { id: "c", antes: 10, depois: 10.33 }, // 10,325 → meio para cima
    ]);
  });

  it("respeita a etapa e a fonte escolhidas e não mexe em etapas", () => {
    expect(corrigirCustos(itens, 10, { etapaId: "E1" }).map((x) => x.id)).toEqual(["a", "b"]);
    expect(corrigirCustos(itens, 10, { fonte: "SINAPI" }).map((x) => x.id)).toEqual(["b"]);
  });

  it("deflação reduz o custo", () => {
    expect(corrigirCustos([itens[1]!], -1.5)).toEqual([{ id: "a", antes: 100, depois: 98.5 }]);
  });

  it("anota o índice nas observações", () => {
    expect(
      notaDoIndice({ nome: "INCC-DI", percentual: 3.25, itens: 2, data: "2026-12-12", onde: "x" }),
    ).toBe(
      "12/12/2026 — índice de correção INCC-DI +3,25% aplicado nos custos unitários de 2 itens (x).",
    );
  });
});
