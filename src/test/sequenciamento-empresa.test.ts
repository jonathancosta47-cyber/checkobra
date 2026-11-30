import { afterEach, describe, expect, it } from "vitest";
import {
  agruparPorSequencia,
  linhasPeloSequenciamento,
  ATIVIDADES,
  atividade,
  catalogoPadrao,
  compararPorSequencia,
  definirCatalogo,
  FRENTES,
  novoCodigo,
  ordenarSugestoes,
  podeSerAntecessora,
  problemasDoCatalogo,
  restaurarPadrao,
  rotuloAtividade,
  type Catalogo,
} from "@/lib/sequenciamento";
import { ATIVIDADES as PADRAO } from "@/lib/sequenciamento-padrao";

afterEach(() => definirCatalogo(null));

const empresa = (): Catalogo => ({
  frentes: [
    {
      id: "apartamento",
      nome: "Unidades",
      descricao: "",
      porPavimento: true,
      ordem: 1,
      ativo: true,
    },
    {
      id: "infraestrutura",
      nome: "Infra",
      descricao: "",
      porPavimento: false,
      ordem: 2,
      ativo: true,
    },
  ],
  atividades: [
    {
      codigo: "ap.alvenaria",
      frente: "apartamento",
      nome: "Alvenaria",
      depende: [],
      dias: 5,
      ordem: 2,
      ativo: true,
    },
    {
      codigo: "ap.estrutura",
      frente: "apartamento",
      nome: "Estrutura",
      depende: [],
      dias: 7,
      ordem: 1,
      ativo: true,
    },
    {
      codigo: "ap.ceramica",
      frente: "apartamento",
      nome: "Cerâmica",
      depende: ["ap.alvenaria"],
      dias: 4,
      ordem: 3,
      ativo: false,
    },
    {
      codigo: "inf.locacao",
      frente: "infraestrutura",
      nome: "Locação",
      depende: [],
      dias: 2,
      ordem: 1,
      ativo: true,
    },
  ],
});

describe("catálogo em uso: padrão ou da empresa", () => {
  it("sem versão da empresa, é o padrão TH inteiro", () => {
    expect(ATIVIDADES.map((a) => a.codigo)).toEqual(PADRAO.map((a) => a.codigo));
    expect(catalogoPadrao().atividades).toHaveLength(PADRAO.length);
  });
  it("com versão da empresa: ordem dela, só ativas na lista, desativadas e antigas ainda com nome", () => {
    definirCatalogo(empresa());
    expect(FRENTES.map((f) => f.id)).toEqual(["apartamento", "infraestrutura"]);
    expect(ATIVIDADES.map((a) => a.codigo)).toEqual([
      "ap.estrutura",
      "ap.alvenaria",
      "inf.locacao",
    ]);
    expect(rotuloAtividade("ap.ceramica")).toBe("Cerâmica (Unidades)"); // desativada
    expect(atividade("ap.pintura-2")?.nome).toBe(
      PADRAO.find((a) => a.codigo === "ap.pintura-2")!.nome,
    ); // só no padrão
    expect(rotuloAtividade("xx.qualquer")).toBe("xx.qualquer");
  });
  it("ordem comum: frente › atividade; sem atividade no fim; desempate pelo local", () => {
    definirCatalogo(empresa());
    const tarefas = [
      { c: "inf.locacao", local: "A" },
      { c: "", local: "B" },
      { c: "ap.alvenaria", local: "2" },
      { c: "ap.alvenaria", local: "1" },
      { c: "ap.estrutura", local: "9" },
    ];
    expect(
      tarefas
        .sort(
          compararPorSequencia(
            (t) => t.c,
            (a, b) => a.local.localeCompare(b.local),
          ),
        )
        .map((t) => `${t.c}:${t.local}`),
    ).toEqual(["ap.estrutura:9", "ap.alvenaria:1", "ap.alvenaria:2", "inf.locacao:A", ":B"]);
  });
});

describe("edição", () => {
  it("código novo nunca repete um existente", () => {
    let n = 0;
    const sequencia = [0.1, 0.1, 0.2];
    const c = novoCodigo(
      "apartamento",
      [
        "apartamento.n-" +
          Math.floor(0.1 * 36 ** 5)
            .toString(36)
            .padStart(5, "0"),
      ],
      () => sequencia[n++]!,
    );
    expect(c).toBe(
      "apartamento.n-" +
        Math.floor(0.2 * 36 ** 5)
          .toString(36)
          .padStart(5, "0"),
    );
    expect(c).toMatch(/^[a-z0-9_]+\.[a-z0-9-]+$/);
  });
  it("problemas: antecessora inexistente e ciclo; antecessora possível sem ciclo", () => {
    const a = [
      { codigo: "a", nome: "A", depende: [] as string[] },
      { codigo: "b", nome: "B", depende: ["a"] },
      { codigo: "c", nome: "C", depende: ["b", "z"] },
    ];
    expect(problemasDoCatalogo(a)).toEqual(["C: antecessora z não existe."]);
    expect(
      problemasDoCatalogo([
        ...a.slice(0, 2),
        { codigo: "a2", nome: "A2", depende: ["b"] },
        { ...a[0]!, depende: ["a2"] },
      ]),
    ).toEqual([expect.stringMatching(/^Ciclo nas antecessoras/)]);
    expect(podeSerAntecessora(a, "a", "b")).toBe(false); // b já depende de a
    expect(podeSerAntecessora(a, "b", "a")).toBe(true);
    expect(podeSerAntecessora(a, "a", "a")).toBe(false);
    expect(problemasDoCatalogo(catalogoPadrao().atividades)).toEqual([]); // o padrão é válido
  });
  it("restaurar o padrão não apaga: as da empresa ficam desativadas", () => {
    const r = restaurarPadrao({
      frentes: [
        ...catalogoPadrao().frentes,
        {
          id: "piscina",
          nome: "Piscina",
          descricao: "",
          porPavimento: false,
          ordem: 99,
          ativo: true,
        },
      ],
      atividades: [
        ...catalogoPadrao().atividades,
        {
          codigo: "piscina.n-aaaaa",
          frente: "piscina",
          nome: "Revestir piscina",
          depende: ["ap.ceramica"],
          dias: 3,
          ordem: 1,
          ativo: true,
        },
      ],
    });
    expect(r.atividades.find((a) => a.codigo === "piscina.n-aaaaa")).toMatchObject({
      ativo: false,
    });
    expect(r.frentes.find((f) => f.id === "piscina")).toMatchObject({ ativo: false });
    expect(r.atividades.filter((a) => a.ativo)).toHaveLength(PADRAO.length);
  });
});

describe("sugestões pela descrição", () => {
  it("ordena as composições mais parecidas com a atividade", () => {
    const candidatos = [
      { codigo: "1", descricao: "PINTURA LÁTEX ACRÍLICA EM PAREDES, DUAS DEMÃOS" },
      { codigo: "2", descricao: "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 14X9X19 CM" },
      { codigo: "3", descricao: "ALVENARIA ESTRUTURAL DE BLOCOS DE CONCRETO" },
      { codigo: "4", descricao: "CHAPISCO EM ALVENARIA" },
    ];
    expect(ordenarSugestoes("Alvenaria de vedação", candidatos).map((c) => c.codigo)).toEqual([
      "2",
      "3",
      "4",
    ]);
    expect(ordenarSugestoes("de da do", candidatos)).toEqual([]);
  });
});

describe("orçamento pelo sequenciamento", () => {
  it("agrupa por frente › atividade na ordem; sem atividade à parte", () => {
    definirCatalogo(empresa());
    const linhas = [
      { id: "1", c: "inf.locacao" },
      { id: "2", c: "ap.alvenaria" },
      { id: "3", c: "" },
      { id: "4", c: "ap.estrutura" },
      { id: "5", c: "ap.alvenaria" },
      { id: "6", c: "nao.existe" },
    ];
    const r = agruparPorSequencia(linhas, (l) => l.c);
    expect(
      r.grupos.map((g) => [g.nome, g.atividades.map((a) => [a.nome, a.itens.map((i) => i.id)])]),
    ).toEqual([
      [
        "Unidades",
        [
          ["Estrutura", ["4"]],
          ["Alvenaria", ["2", "5"]],
        ],
      ],
      ["Infra", [["Locação", ["1"]]]],
    ]);
    expect(r.semAtividade.map((i) => i.id)).toEqual(["3", "6"]);
  });
  it("etapas viram frentes e itens viram atividades, com a composição escolhida", () => {
    definirCatalogo(empresa());
    const l = linhasPeloSequenciamento(
      ["inf.locacao", "ap.alvenaria", "ap.estrutura"],
      new Map([
        [
          "ap.alvenaria",
          {
            fonte: "SINAPI" as const,
            codigo: "103324",
            descricao: "ALVENARIA DE VEDAÇÃO",
            unidade: "M2",
            custo: 75.89,
          },
        ],
      ]),
    );
    expect(l.map((x) => [x.tipo, x.descricao, x.pai, x.codigo_sequencia, x.codigo])).toEqual([
      ["etapa", "Unidades", null, "", ""],
      ["item", "Estrutura", "f:apartamento", "ap.estrutura", ""],
      ["item", "ALVENARIA DE VEDAÇÃO", "f:apartamento", "ap.alvenaria", "103324"],
      ["etapa", "Infra", null, "", ""],
      ["item", "Locação", "f:infraestrutura", "inf.locacao", ""],
    ]);
    expect(l[2]).toMatchObject({ fonte: "SINAPI", unidade: "M2", custo_unitario: 75.89 });
  });
});

describe("FVS e Planejar na ordem do sequenciamento", () => {
  it("modelo fica na primeira das suas atividades; tarefas seguem frente › atividade › local", async () => {
    const { atividadePrincipal } = await import("@/lib/fvs-planejamento");
    const { filtrarTarefas } = await import("@/lib/last-planner");
    definirCatalogo(empresa());
    expect(atividadePrincipal(["inf.locacao", "ap.alvenaria"])).toBe("ap.alvenaria");
    expect(atividadePrincipal([])).toBe("");
    const t = (
      id: string,
      codigo_sequencia: string,
      local_id: string | null,
      inicio = "2026-12-01",
    ) =>
      ({
        id,
        codigo_sequencia,
        local_id,
        inicio,
        termino: inicio,
        nome: id,
        agrupador: "",
        pacote: "",
        executado: 0,
        concluida_em: null,
        peso: null,
      }) as unknown as Parameters<typeof filtrarTarefas>[0][number];
    const lista = [
      t("x", "", null, "2026-11-01"),
      t("loc", "inf.locacao", null),
      t("alv2", "ap.alvenaria", "u2"),
      t("alv1", "ap.alvenaria", "u1", "2026-12-09"),
      t("est", "ap.estrutura", "u9"),
    ];
    const ordem = new Map([
      ["u1", 0],
      ["u2", 1],
      ["u9", 2],
    ]);
    expect(filtrarTarefas(lista, {}, "2026-12-01", ordem).map((x) => x.id)).toEqual([
      "est",
      "alv1",
      "alv2",
      "loc",
      "x",
    ]);
  });
});
