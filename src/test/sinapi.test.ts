import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import readXlsxFile from "read-excel-file/node";
import type { Celula } from "@/lib/importar-cronograma";
import {
  classificarAba,
  detectarMapa,
  encontrarCabecalho,
  lerArquivoSinapi,
  lerCodigo,
  lerValor,
  lotes,
  mesParaData,
  rotuloReferencia,
  type Aba,
} from "@/lib/sinapi";

let abas: Aba[] = [];
beforeAll(async () => {
  const sheets = await readXlsxFile(resolve(__dirname, "fixtures/sinapi-exemplo.xlsx"));
  abas = sheets.map((s) => ({ nome: s.sheet, dados: s.data as Celula[][] }));
});
const aba = (nome: string) => abas.find((a) => a.nome === nome)!;

describe("abas do SINAPI", () => {
  it("classifica pelo nome (formato novo) e ignora as sem encargos", () => {
    expect(abas.map((a) => [a.nome, classificarAba(a).tipo, classificarAba(a).desonerado])).toEqual(
      [
        ["Menu", null, null],
        ["ISD", "insumos", false],
        ["ICD", "insumos", true],
        ["CSD", "composicoes", false],
        ["ISE", null, null],
        ["Analítico", "analitico", null],
      ],
    );
  });

  it("classifica pelo cabeçalho quando o nome não diz (formato antigo)", () => {
    const dados: Celula[][] = [
      ["PREÇOS DE INSUMOS - NÃO DESONERADO"],
      [],
      ["Código", "Descrição do insumo", "Unidade", "Preço mediano (R$)"],
      ["370", "AREIA", "M3", "98,10"],
    ];
    expect(classificarAba({ nome: "SINAPI_Preco_Ref_Insumos_SP", dados })).toEqual({
      tipo: "insumos",
      desonerado: false,
    });
  });
});

describe("cabeçalho e colunas", () => {
  it("acha a linha de cabeçalho abaixo dos títulos", () => {
    expect(encontrarCabecalho(aba("ISD").dados)).toBe(5);
    expect(encontrarCabecalho(aba("CSD").dados)).toBe(5);
    expect(encontrarCabecalho([["sem cabeçalho"], ["nada"]])).toBe(-1);
  });

  it("colunas pelos nomes e UF em colunas (ignora colunas novas como o IVA)", () => {
    const m = detectarMapa(aba("ISD").dados, "insumos");
    expect(m.colunas).toMatchObject({ classe: 0, codigo: 1, descricao: 2, unidade: 3, origem: 4 });
    expect(m.ufs).toEqual({ AC: 5, SP: 6 });
    expect(m.faltando).toEqual([]);
  });

  it("composições com a UF mesclada sobre Custo e %AS: vale a coluna do custo", () => {
    const m = detectarMapa(aba("CSD").dados, "composicoes");
    expect(m.ufs).toEqual({ AC: 4, SP: 6 });
    expect(m.colunas).toMatchObject({ grupo: 0, codigo: 1, descricao: 2, unidade: 3 });
  });

  it("analítico: composição, tipo, código do item e coeficiente", () => {
    const m = detectarMapa(aba("Analítico").dados, "analitico");
    expect(m.colunas).toMatchObject({ composicao: 1, tipoItem: 2, itemCodigo: 3, coeficiente: 6 });
    expect(m.faltando).toEqual([]);
  });

  it("formato antigo: uma coluna de preço e coluna UF", () => {
    const m = detectarMapa(
      [["Código", "Descrição", "Unidade", "UF", "Preço mediano (R$)"]],
      "insumos",
    );
    expect(m.colunas).toMatchObject({ codigo: 0, descricao: 1, unidade: 2, uf: 3, preco: 4 });
    expect(m.ufs).toEqual({});
  });
});

describe("valores", () => {
  it("números no formato brasileiro, com arredondamento", () => {
    expect(lerValor("1.234,56")).toBe(1234.56);
    expect(lerValor("0,82")).toBe(0.82);
    expect(lerValor(25.4)).toBe(25.4);
    expect(lerValor("1,005")).toBe(1.01); // meio para cima
    expect(lerValor("8,12345674", 7)).toBe(8.1234567);
    expect(lerValor("")).toBeNull();
    expect(lerValor("abc")).toBeNull();
  });
  it("códigos sem zeros à esquerda", () => {
    expect(lerCodigo("00000370")).toBe("370");
    expect(lerCodigo(1379)).toBe("1379");
    expect(lerCodigo("103324.0")).toBe("103324");
    expect(lerCodigo("MATERIAIS")).toBeNull();
    expect(lerCodigo(null)).toBeNull();
  });
});

describe("arquivo inteiro", () => {
  it("lê as UF escolhidas do regime escolhido, monta o analítico com custos e lista as ignoradas", () => {
    const r = lerArquivoSinapi(abas, { ufs: ["SP"], desonerado: false });
    expect(r.referencias).toHaveLength(1);
    const sp = r.referencias[0]!;
    expect(sp.uf).toBe("SP");
    expect(sp.insumos.map((i) => [i.codigo, i.preco, i.origem_preco])).toEqual([
      ["370", 98.1, "C"],
      ["1379", 0.71, "CR"],
      ["4750", 25.4, "C"],
      ["10535", 2.98, "AS"],
    ]);
    expect(sp.composicoes.map((c) => [c.codigo, c.custo_total, c.grupo])).toEqual([
      ["87292", 480.12, "ARGAMASSAS"],
      ["103324", 1010, "ALVENARIA"],
    ]);
    expect(sp.itens).toHaveLength(5);
    expect(sp.itens[2]).toEqual({
      composicao_codigo: "87292",
      tipo: "insumo",
      item_codigo: "4750",
      coeficiente: 8.1234567,
      custo_unitario: 25.4,
    });
    expect(sp.itens[3]).toMatchObject({
      tipo: "composicao",
      item_codigo: "87292",
      custo_unitario: 480.12,
    });

    // títulos de seção, totais e o tipo de item estranho ficam de fora, com o motivo
    expect(r.ignoradas).toEqual(
      expect.arrayContaining([
        { aba: "ISD", linha: 7, motivo: "Linha de título ou seção (sem código)" },
        { aba: "ISD", linha: 10, motivo: "Linha de título ou seção (sem código)" },
        { aba: "ISD", linha: 13, motivo: "Linha de total" },
        { aba: "CSD", linha: 9, motivo: "Linha de total" },
        { aba: "Analítico", linha: 13, motivo: "Tipo do item desconhecido (SERVIÇO)" },
      ]),
    );
    const resumo = Object.fromEntries(r.abas.map((a) => [a.nome, a.motivo ?? "lida"]));
    expect(resumo).toMatchObject({
      ISD: "lida",
      CSD: "lida",
      Analítico: "lida",
      ICD: "Desonerado (você escolheu não desonerado)",
      ISE: "Aba sem encargos sociais (não usada)",
    });
  });

  it("várias UF de uma vez e o preço da UF certa", () => {
    const r = lerArquivoSinapi(abas, { ufs: ["AC", "SP"], desonerado: false });
    expect(r.referencias.map((x) => x.uf)).toEqual(["AC", "SP"]);
    expect(r.referencias[0]!.insumos.find((i) => i.codigo === "4750")!.preco).toBe(1234.56);
  });

  it("desonerado usa as abas com desoneração", () => {
    const r = lerArquivoSinapi(abas, { ufs: ["SP"], desonerado: true });
    expect(r.referencias[0]!.insumos).toEqual([
      expect.objectContaining({ codigo: "370", preco: 97 }),
    ]);
    expect(r.referencias[0]!.composicoes).toEqual([]);
  });

  it("UF que não está no arquivo vira aviso", () => {
    const r = lerArquivoSinapi(abas, { ufs: ["RS"], desonerado: false });
    expect(r.referencias).toEqual([]);
    expect(r.avisos.join(" ")).toMatch(/não tem as UF RS/);
  });
});

describe("utilidades", () => {
  it("lotes de até 1000, mês e rótulo", () => {
    expect(lotes(Array.from({ length: 2500 })).map((l) => l.length)).toEqual([1000, 1000, 500]);
    expect(mesParaData("2026-01")).toBe("2026-01-01");
    expect(mesParaData("01/2026")).toBeNull();
    expect(rotuloReferencia({ mes_referencia: "2026-01-01", uf: "SP", desonerado: false })).toBe(
      "01/2026 · SP · não desonerado",
    );
  });
});
