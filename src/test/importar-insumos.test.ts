import { describe, expect, it } from "vitest";
import {
  encontrarCabecalhoIns,
  faltandoIns,
  lerCategoria,
  lerLinhasIns,
  MODELO_INSUMOS_CSV,
  planoIns,
  sugerirMapaIns,
} from "@/lib/importar-insumos";
import { lerCsv } from "@/lib/importar-cronograma";

describe("importar insumos", () => {
  it("o modelo é lido inteiro: cabeçalho, mapa, números brasileiros e datas", () => {
    const t = lerCsv(MODELO_INSUMOS_CSV);
    const tabela = [t.cabecalho, ...t.linhas];
    const cab = encontrarCabecalhoIns(tabela);
    expect(cab).toBe(0);
    const mapa = sugerirMapaIns(tabela[cab]!.map((c) => String(c ?? "")));
    expect(faltandoIns(mapa)).toEqual([]);
    expect(mapa).toMatchObject({
      codigo: 0,
      descricao: 1,
      unidade: 2,
      categoria: 3,
      preco: 4,
      data: 5,
      observacao: 6,
    });
    const linhas = lerLinhasIns(tabela, cab, mapa);
    expect(linhas).toHaveLength(4);
    expect(linhas[1]).toMatchObject({
      codigo: "CIM-002",
      preco: 38.9,
      data: "2026-11-01",
      categoria: "material",
      erros: [],
    });
    expect(linhas[2]!.categoria).toBe("mao_de_obra");
    expect(linhas[3]).toMatchObject({ categoria: "equipamento", data: null, preco: 45 });
  });

  it("aponta erros: sem código, preço inválido, data inválida e código repetido", () => {
    const tabela = [
      ["Cód.", "Insumo", "Valor (R$)", "Data"],
      ["A1", "Areia", "1.234,56", "31/12/2026"],
      ["", "Sem código", "10", ""],
      ["A2", "Preço ruim", "abc", ""],
      ["A3", "Data ruim", "5", "32/13/2026"],
      ["a1", "Repetido", "7", ""],
      ["", "", "", ""],
    ];
    const mapa = sugerirMapaIns(tabela[0]!);
    expect(mapa).toMatchObject({ codigo: 0, descricao: 1, preco: 2, data: 3 });
    const l = lerLinhasIns(tabela, 0, mapa);
    expect(l.map((x) => x.erros)).toEqual([
      [],
      ["sem código"],
      ["preço inválido"],
      ["data inválida"],
      ["código repetido (linha 2)"],
    ]);
    expect(l[0]!.preco).toBe(1234.56);
  });

  it("modo adicionar ignora os códigos existentes; atualizar troca o preço deles", () => {
    const tabela = [
      ["Código", "Descrição", "Preço"],
      ["A1", "Areia", "130"],
      ["B1", "Brita", "140"],
      ["C1", "Sem preço", ""],
      ["", "Erro", "1"],
    ];
    const linhas = lerLinhasIns(tabela, 0, sugerirMapaIns(tabela[0]!));
    const existentes = [
      { id: "x", codigo: "a1" },
      { id: "y", codigo: "C1" },
    ];
    const ad = planoIns(linhas, existentes, "adicionar");
    expect(ad.inserir.map((l) => l.codigo)).toEqual(["B1"]);
    expect(ad.ignoradas.map((l) => l.codigo)).toEqual(["A1", "C1"]);
    expect(ad.atualizar).toEqual([]);
    expect(ad.comErro).toHaveLength(1);
    const at = planoIns(linhas, existentes, "atualizar");
    expect(at.atualizar.map((a) => [a.id, a.linha.preco])).toEqual([["x", 130]]);
    expect(at.ignoradas.map((l) => l.codigo)).toEqual(["C1"]); // sem preço não atualiza
    expect(at.inserir.map((l) => l.codigo)).toEqual(["B1"]);
  });

  it("tipo pelo texto", () => {
    expect(lerCategoria("MÃO DE OBRA")).toBe("mao_de_obra");
    expect(lerCategoria("Locação de equipamento")).toBe("equipamento");
    expect(lerCategoria("Serviço terceirizado")).toBe("servico");
    expect(lerCategoria("")).toBe("material");
  });
});
