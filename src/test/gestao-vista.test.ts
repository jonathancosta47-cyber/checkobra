import { describe, expect, it } from "vitest";
import {
  agregar,
  chaveCelula,
  contarStatusGV,
  FRENTE_PADRAO,
  FRENTE_SEM,
  matrizEmTabela,
  montarMatriz,
  statusGV,
  type ItemGV,
} from "@/lib/gestao-vista";
import type { AtividadeSeq } from "@/lib/vinculo-cronograma";

const SEQ: AtividadeSeq[] = [
  { codigo: "ap.estrutura", nome: "Estrutura", frente: "apartamento" },
  { codigo: "ap.alvenaria", nome: "Elevação Alvenaria", frente: "apartamento" },
  { codigo: "fa.reboco", nome: "Reboco externo", frente: "fachada" },
];
const HOJE = "2027-03-10";

let n = 0;
const item = (pavimento: string, atividade: string, extra: Partial<ItemGV> = {}): ItemGV => ({
  id: `i${++n}`,
  nome: atividade,
  torre: "",
  pavimento,
  atividade,
  inicio: "2027-03-01",
  termino: "2027-03-20",
  executado: 0,
  peso: null,
  concluidaEm: null,
  inicioReal: null,
  baseInicio: null,
  baseFim: null,
  ordemEap: null,
  ...extra,
});

describe("status da célula", () => {
  it.each([
    [{ inicio: "2027-03-01", termino: "2027-03-05", executado: 100 }, "concluido"],
    [{ inicio: "2027-03-01", termino: "2027-03-05", executado: 50 }, "atrasado"],
    [{ inicio: "2027-03-01", termino: "2027-03-20", executado: 0 }, "vencido"],
    [{ inicio: "2027-03-15", termino: "2027-03-20", executado: 0 }, "futuro"],
    [{ inicio: "2027-03-15", termino: "2027-03-20", executado: null }, "futuro"],
    [{ inicio: "2027-03-01", termino: "2027-03-20", executado: 5 }, "alerta"],
    [{ inicio: "2027-03-01", termino: "2027-03-20", executado: 60 }, "em_dia"],
  ] as const)("%o → %s", (c, s) => {
    expect(statusGV(c, HOJE)).toBe(s);
  });
});

describe("montarMatriz", () => {
  it("colunas na ordem da sequência e as de fora depois (EAP/início); linhas de cima para baixo", () => {
    const m = montarMatriz(
      [
        item("terreo", "gesso", { nome: "Gesso - Térreo", inicio: "2027-04-01", ordemEap: 9 }),
        item("pav:2", "ap.alvenaria"),
        item("pav:1", "ap.estrutura"),
        item("cobertura", "impermeabilizacao", { nome: "Impermeabilização", ordemEap: 3 }),
        item("subsolo:1", "ap.estrutura"),
        item("caixa_dagua", "ap.estrutura"),
      ],
      { hoje: HOJE, sequencia: SEQ },
    );
    expect(m.colunas.map((c) => c.rotulo)).toEqual([
      "Estrutura",
      "Elevação Alvenaria",
      "Impermeabilização",
      "Gesso",
    ]);
    expect(m.linhas.map((l) => l.rotulo)).toEqual([
      "Cobertura",
      "Caixa d'água",
      "02º Pav.",
      "01º Pav.",
      "Térreo",
      "Subsolo 1",
    ]);
  });

  it("célula com mais de um item: menor início e % ponderado pela duração", () => {
    const a = item("pav:1", "ap.alvenaria", {
      inicio: "2027-03-05",
      termino: "2027-03-14",
      executado: 100,
    }); // 10 dias
    const b = item("pav:1", "ap.alvenaria", {
      inicio: "2027-03-01",
      termino: "2027-03-30",
      executado: 20,
    }); // 30 dias
    const c = agregar([a, b], HOJE);
    expect(c.inicio).toBe("2027-03-01");
    expect(c.termino).toBe("2027-03-30");
    expect(c.executado).toBeCloseTo((10 * 100 + 30 * 20) / 40);
    const m = montarMatriz([a, b], { hoje: HOJE, sequencia: SEQ });
    expect(m.celulas.get(chaveCelula("pav:1", "ap.alvenaria"))?.itens).toHaveLength(2);
  });

  it("sem tarefa vinculada: % fica nulo (traço)", () => {
    const c = agregar([item("pav:1", "x", { executado: null })], HOJE);
    expect(c.executado).toBeNull();
    expect(
      matrizEmTabela(
        montarMatriz([item("pav:1", "x", { executado: null })], { hoje: HOJE, sequencia: SEQ }),
        {
          termino: false,
          inicioReal: false,
          base: false,
        },
      )[1],
    ).toEqual(["01º Pav.", "01/03/27 · —"]);
  });

  it("filtros por torre e por frente; itens sem pavimento ou atividade ficam fora", () => {
    const itens = [
      item("pav:1", "ap.alvenaria", { torre: "torre a" }),
      item("pav:1", "fa.reboco", { torre: "torre b" }),
      item("", "ap.alvenaria"),
    ];
    expect(montarMatriz(itens, { hoje: HOJE, sequencia: SEQ }).torres).toEqual([
      "",
      "torre a",
      "torre b",
    ]);
    expect(montarMatriz(itens, { hoje: HOJE, sequencia: SEQ, torre: "torre a" }).celulas.size).toBe(
      1,
    );
    const f = montarMatriz(itens, { hoje: HOJE, sequencia: SEQ, frente: "fachada" });
    expect(f.colunas.map((c) => c.chave)).toEqual(["fa.reboco"]);
    expect(montarMatriz(itens, { hoje: HOJE, sequencia: SEQ }).frentes).toEqual([
      "apartamento",
      "fachada",
    ]);
  });

  it("tabela para o Excel com término, início real e base", () => {
    const m = montarMatriz(
      [
        item("pav:1", "ap.alvenaria", {
          executado: 40,
          inicioReal: "2027-03-02",
          baseInicio: "2027-02-25",
        }),
      ],
      { hoje: HOJE, sequencia: SEQ },
    );
    expect(matrizEmTabela(m, { termino: true, inicioReal: true, base: true })).toEqual([
      ["Pavimento", "Elevação Alvenaria"],
      ["01º Pav.", "01/03/27 · 40%\nFim 20/03/27\nReal 02/03/27\nBase 25/02/27"],
    ]);
    expect(contarStatusGV(m).em_dia + contarStatusGV(m).alerta).toBe(1);
  });
});

describe("ordem das colunas", () => {
  const its = [
    item("pav:1", "fora", { nome: "Fora da sequência", ordemEap: 1 }),
    item("pav:1", "fa.reboco"),
    item("pav:1", "ap.alvenaria"),
    item("pav:1", "ap.estrutura"),
  ];
  it("sequência primeiro; fora da sequência depois", () => {
    expect(montarMatriz(its, { hoje: HOJE, sequencia: SEQ }).colunas.map((c) => c.chave)).toEqual([
      "ap.estrutura",
      "ap.alvenaria",
      "fa.reboco",
      "fora",
    ]);
  });
  it("ordem personalizada da obra vem antes; o que não está nela segue a sequência", () => {
    const m = montarMatriz(its, { hoje: HOJE, sequencia: SEQ, ordem: ["fora", "ap.alvenaria"] });
    expect(m.colunas.map((c) => c.chave)).toEqual([
      "fora",
      "ap.alvenaria",
      "ap.estrutura",
      "fa.reboco",
    ]);
  });
  it("frente padrão: apartamento + fora da sequência", () => {
    const m = montarMatriz(its, {
      hoje: HOJE,
      sequencia: SEQ,
      frente: FRENTE_PADRAO,
      incluirSemFrente: true,
    });
    expect(m.colunas.map((c) => c.chave)).toEqual(["ap.estrutura", "ap.alvenaria", "fora"]);
    expect(
      montarMatriz(its, { hoje: HOJE, sequencia: SEQ, frente: FRENTE_SEM }).colunas.map(
        (c) => c.chave,
      ),
    ).toEqual(["fora"]);
  });
  it("mesma atividade em etapas: 1/2 antes de 2/2", () => {
    const m = montarMatriz(
      [
        item("pav:1", "drywall 2 2", { nome: "DW (2/2)" }),
        item("pav:1", "drywall 1 2", { nome: "DW (1/2)" }),
      ],
      { hoje: HOJE, sequencia: SEQ },
    );
    expect(m.colunas.map((c) => c.chave)).toEqual(["drywall 1 2", "drywall 2 2"]);
  });
});

describe("cabeçalho pela sequência executiva", () => {
  it("com a frente escolhida, todas as atividades dela viram coluna, na ordem; sem vínculo depois", () => {
    const m = montarMatriz(
      [item("pav:1", "ap.alvenaria"), item("pav:1", "chap int", { nome: "CHAP INT" })],
      {
        hoje: HOJE,
        sequencia: SEQ,
        frente: FRENTE_PADRAO,
        incluirSemFrente: true,
        todasDaFrente: true,
      },
    );
    expect(m.colunas.map((c) => [c.chave, c.rotulo])).toEqual([
      ["ap.estrutura", "Estrutura"],
      ["ap.alvenaria", "Elevação Alvenaria"],
      ["chap int", "CHAP INT"],
    ]);
    expect(m.celulas.has(chaveCelula("pav:1", "ap.estrutura"))).toBe(false); // coluna vazia
  });
});
