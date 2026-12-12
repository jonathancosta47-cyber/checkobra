import { describe, expect, it } from "vitest";
import { analisar, type Calendario } from "@/lib/cronograma";
import {
  montarLinhas,
  TIPO_DO_SVAR,
  TIPO_SVAR,
  type DepBase,
  type TarefaBase,
} from "@/lib/cronograma-gantt";

const CAL: Calendario = { diasTrabalho: [1, 2, 3, 4, 5], feriados: new Set() };
const HOJE = "2026-12-09";
const t = (
  id: string,
  nome: string,
  inicio: string,
  termino: string,
  extra: Partial<TarefaBase> = {},
): TarefaBase => ({
  id,
  nome,
  agrupador: "",
  pacote: "",
  inicio,
  termino,
  executado: 0,
  peso: null,
  tipo: "tarefa",
  pai_id: null,
  ordem_eap: null,
  local_id: null,
  ...extra,
});
const d = (id: string, a: string, s: string, tipo = "TI", defasagem = 0): DepBase => ({
  id,
  antecessora_id: a,
  sucessora_id: s,
  tipo,
  defasagem_dias: defasagem,
});

const TS = [
  t("a", "Fôrma", "2026-12-07", "2026-12-09", {
    agrupador: "Estrutura",
    executado: 100,
    local_id: "p1",
  }),
  t("b", "Armação", "2026-12-10", "2026-12-11", { agrupador: "Estrutura", local_id: "p1" }),
  t("r", "Instalações", "2026-12-01", "2026-12-01", { tipo: "resumo" }),
  t("c", "Elétrica", "2026-12-14", "2026-12-16", { pai_id: "r", responsavel_nome: "Equipe X" }),
  t("m", "Entrega", "2026-12-17", "2026-12-17", { tipo: "marco", pai_id: "r" }),
  t("x", "Limpeza", "2026-12-01", "2026-12-02"), // avulsa, atrasada
];
const DS = [d("1", "a", "b"), d("2", "b", "c"), d("3", "c", "m"), d("4", "a", "c", "II", 2)];

describe("linhas do Gantt", () => {
  it("EAP: resumo real com filhos, grupo por frente, avulsa; numeração e antecessoras", () => {
    const ls = montarLinhas(TS, DS, CAL, { hoje: HOJE });
    expect(ls.map((l) => [l.numero, l.nome, l.tipo, l.nivel])).toEqual([
      [1, "Limpeza", "tarefa", 0],
      [2, "Estrutura", "grupo", 0],
      [3, "Fôrma", "tarefa", 1],
      [4, "Armação", "tarefa", 1],
      [5, "Instalações", "resumo", 0],
      [6, "Elétrica", "tarefa", 1],
      [7, "Entrega", "marco", 1],
    ]);
    const por = new Map(ls.map((l) => [l.nome, l]));
    expect(por.get("Elétrica")!.antecessoras).toBe("4; 3II+2d");
    expect(por.get("Estrutura")).toMatchObject({
      inicio: "2026-12-07",
      termino: "2026-12-11",
      editavel: false,
    });
    expect(por.get("Estrutura")!.executado).toBe(60); // 3 dias a 100% + 2 dias a 0%
    expect(por.get("Instalações")).toMatchObject({ inicio: "2026-12-14", termino: "2026-12-17" });
    expect(por.get("Entrega")!.duracao).toBe(0);
    expect(por.get("Limpeza")!.status).toBe("atrasado");
    expect(por.get("Fôrma")!.status).toBe("concluido");
    // resumo vazio (ex.: tarefas apagadas) some
    const vazio = montarLinhas(
      [...TS, t("v", "Resumo vazio", "2026-12-01", "2026-12-01", { tipo: "resumo" })],
      DS,
      CAL,
      {
        hoje: HOJE,
      },
    );
    expect(vazio.map((l) => l.nome)).not.toContain("Resumo vazio");
  });
  it("caminho crítico, folga e linha de base", () => {
    const analise = analisar(TS, DS, CAL);
    const ls = montarLinhas(TS, DS, CAL, {
      hoje: HOJE,
      analise,
      base: new Map([["b", { inicio: "2026-12-09", fim: "2026-12-10" }]]),
    });
    const por = new Map(ls.map((l) => [l.nome, l]));
    expect(por.get("Armação")!.critica).toBe(true);
    expect(por.get("Armação")!.base).toEqual({ inicio: "2026-12-09", fim: "2026-12-10" });
    expect(por.get("Limpeza")!.folga).toBeGreaterThan(0);
  });
  it("filtros mantêm os resumos e grupos dos que passam", () => {
    const analise = analisar(TS, DS, CAL);
    const nomes = (f: Parameters<typeof montarLinhas>[3]["filtro"]) =>
      montarLinhas(TS, DS, CAL, { hoje: HOJE, analise, filtro: f }).map((l) => l.nome);
    expect(nomes({ frente: "Estrutura" })).toEqual(["Estrutura", "Fôrma", "Armação"]);
    expect(nomes({ local: "p1", q: "arma" })).toEqual(["Estrutura", "Armação"]);
    expect(nomes({ responsavel: "Equipe X" })).toEqual(["Instalações", "Elétrica"]);
    expect(nomes({ soAtrasadas: true })).toEqual(["Limpeza"]);
    expect(nomes({ soCriticas: true })).not.toContain("Limpeza");
  });
  it("tipos de vínculo do componente", () => {
    expect(TIPO_SVAR["TI"]).toBe("e2s");
    expect(TIPO_DO_SVAR["s2e"]).toBe("IT");
  });
});

describe("pavimento (lote) no Gantt", () => {
  const ts = [
    t("r5", "5º Pavimento", "2026-12-01", "2026-12-01", { tipo: "resumo" }),
    t("a5", "Alvenaria", "2026-12-07", "2026-12-09", { pai_id: "r5", pavimento: "pav:5" }),
    t("c5", "Contrapiso", "2026-12-10", "2026-12-11", { pai_id: "r5", pavimento: "pav:5" }),
    t("rm", "Instalações", "2026-12-01", "2026-12-01", { tipo: "resumo" }),
    t("e1", "Elétrica 1º", "2026-12-14", "2026-12-16", { pai_id: "rm", pavimento: "pav:1" }),
    t("e2", "Elétrica 2º", "2026-12-14", "2026-12-16", { pai_id: "rm", pavimento: "pav:2" }),
    t("g", "Mobilização", "2026-12-01", "2026-12-02"),
  ];

  it("tarefa mostra o seu; resumo só quando todas as de baixo são do mesmo pavimento", () => {
    const p = new Map(montarLinhas(ts, [], CAL, { hoje: HOJE }).map((l) => [l.id, l.pavimento]));
    expect(p.get("a5")).toBe("pav:5");
    expect(p.get("r5")).toBe("pav:5");
    expect(p.get("rm")).toBe("");
    expect(p.get("g")).toBe("");
  });

  it("filtro por pavimento mantém os resumos acima", () => {
    const ls = montarLinhas(ts, [], CAL, { hoje: HOJE, filtro: { pavimento: "pav:2" } });
    expect(ls.map((l) => l.id)).toEqual(["rm", "e2"]);
    expect(ls[0]!.pavimento).toBe("pav:2");
  });
});

describe("ordem da grade do Cronograma", () => {
  const sem = [
    t("p", "Pintura 2ª", "2026-12-01", "2026-12-02", { codigo_sequencia: "ap.pintura-2" }),
    t("e", "Estrutura", "2026-12-10", "2026-12-11", { codigo_sequencia: "ap.estrutura" }),
  ];
  it("sem EAP: pela sequência executiva", () => {
    expect(montarLinhas(sem, [], CAL, { hoje: HOJE }).map((l) => l.id)).toEqual(["e", "p"]);
  });
  it("com EAP: a da EAP, e pela sequência quando pedir", () => {
    const comEap = sem.map((x, k) => ({ ...x, ordem_eap: k + 1 }));
    expect(montarLinhas(comEap, [], CAL, { hoje: HOJE }).map((l) => l.id)).toEqual(["p", "e"]);
    expect(
      montarLinhas(comEap, [], CAL, { hoje: HOJE, ordem: "sequencia" }).map((l) => l.id),
    ).toEqual(["e", "p"]);
  });
});
