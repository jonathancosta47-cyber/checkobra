import { describe, expect, it } from "vitest";
import {
  analisar,
  defasagemDoMsp,
  desvios,
  diaUtil,
  duracaoUtil,
  ehDiaUtil,
  lerPredecessoras,
  ordenar,
  reprogramar,
  reprogramarAPartirDeHoje,
  resumos,
  somarDiasUteis,
  terminoPorDuracao,
  textoPredecessoras,
  type Calendario,
  type TarefaCrono,
  type Vinculo,
} from "@/lib/cronograma";

// dezembro/2026: 07 (seg) … 11 (sex), 14 (seg) … 18 (sex), 25 (sex) é Natal
const CAL: Calendario = { diasTrabalho: [1, 2, 3, 4, 5], feriados: new Set(["2026-12-25"]) };
const t = (
  id: string,
  inicio: string,
  termino: string,
  extra: Partial<TarefaCrono> = {},
): TarefaCrono => ({
  id,
  inicio,
  termino,
  ...extra,
});
const v = (a: string, s: string, tipo = "TI", defasagem = 0): Vinculo => ({
  antecessora_id: a,
  sucessora_id: s,
  tipo,
  defasagem_dias: defasagem,
});

describe("calendário", () => {
  it("dias úteis, fim de semana e feriado", () => {
    expect(ehDiaUtil("2026-12-07", CAL)).toBe(true);
    expect(ehDiaUtil("2026-12-12", CAL)).toBe(false); // sábado
    expect(ehDiaUtil("2026-12-25", CAL)).toBe(false); // Natal
    expect(diaUtil("2026-12-12", CAL)).toBe("2026-12-14");
    expect(diaUtil("2026-12-12", CAL, -1)).toBe("2026-12-11");
    expect(somarDiasUteis("2026-12-11", 1, CAL)).toBe("2026-12-14");
    expect(somarDiasUteis("2026-12-14", -1, CAL)).toBe("2026-12-11");
    // feriado no meio: 23 (qua), 24 (qui), 25 (Natal), 28 (seg)
    expect(somarDiasUteis("2026-12-23", 2, CAL)).toBe("2026-12-28");
    expect(duracaoUtil("2026-12-21", "2026-12-31", CAL)).toBe(8);
    expect(terminoPorDuracao("2026-12-07", 5, CAL)).toBe("2026-12-11");
    expect(terminoPorDuracao("2026-12-12", 0, CAL)).toBe("2026-12-14"); // marco no próximo dia útil
    // sábado trabalhado
    expect(
      somarDiasUteis("2026-12-11", 1, { diasTrabalho: [1, 2, 3, 4, 5, 6], feriados: new Set() }),
    ).toBe("2026-12-12");
  });
});

describe("CPM: folgas e caminho crítico", () => {
  it("TI simples: a cadeia mais longa é crítica; a paralela tem folga", () => {
    const ts = [
      t("A", "2026-12-07", "2026-12-09"), // 3 dias
      t("B", "2026-12-10", "2026-12-11"), // 2 dias, depois de A
      t("C", "2026-12-10", "2026-12-10"), // 1 dia, depois de A
      t("D", "2026-12-14", "2026-12-15"), // depois de B e C
    ];
    const r = analisar(ts, [v("A", "B"), v("A", "C"), v("B", "D"), v("C", "D")], CAL);
    expect(r.ciclo).toBeNull();
    expect(r.termino).toBe("2026-12-15");
    expect(
      [...r.tarefas.values()]
        .filter((x) => x.critica)
        .map((x) => x.id)
        .sort(),
    ).toEqual(["A", "B", "D"]);
    expect(r.tarefas.get("C")).toMatchObject({
      folgaTotal: 1,
      folgaLivre: 1,
      inicioTarde: "2026-12-11",
    });
  });

  it("II, TT e IT com defasagem (inclusive negativa)", () => {
    // II+1: B começa 1 dia útil depois do início de A
    const ii = reprogramar(
      [t("A", "2026-12-07", "2026-12-11"), t("B", "2026-12-07", "2026-12-08")],
      [v("A", "B", "II", 1)],
      CAL,
      {},
    );
    expect(ii.mudancas).toEqual([
      {
        id: "B",
        inicio: "2026-12-08",
        termino: "2026-12-09",
        antes: { inicio: "2026-12-07", termino: "2026-12-08" },
      },
    ]);
    // TT: B termina junto com A (sexta 11)
    const tt = reprogramar(
      [t("A", "2026-12-07", "2026-12-11"), t("B", "2026-12-07", "2026-12-08")],
      [v("A", "B", "TT")],
      CAL,
      {},
    );
    expect(tt.mudancas[0]).toMatchObject({ id: "B", inicio: "2026-12-10", termino: "2026-12-11" });
    // IT: B termina quando A começa (fim de B ≥ início de A + 2)
    const it_ = reprogramar(
      [t("A", "2026-12-14", "2026-12-18"), t("B", "2026-12-07", "2026-12-07")],
      [v("A", "B", "IT", 2)],
      CAL,
      {},
    );
    expect(it_.mudancas[0]).toMatchObject({ id: "B", inicio: "2026-12-15", termino: "2026-12-15" });
    // TI −2: B pode começar 2 dias úteis antes do fim de A (sobreposição)
    const neg = reprogramar(
      [t("A", "2026-12-07", "2026-12-11"), t("B", "2026-12-07", "2026-12-08")],
      [v("A", "B", "TI", -2)],
      CAL,
      {},
    );
    expect(neg.mudancas[0]).toMatchObject({ id: "B", inicio: "2026-12-10", termino: "2026-12-11" });
  });

  it("marco tem duração zero", () => {
    const r = analisar(
      [t("A", "2026-12-07", "2026-12-09"), t("M", "2026-12-10", "2026-12-10", { tipo: "marco" })],
      [v("A", "M")],
      CAL,
    );
    expect(r.tarefas.get("M")).toMatchObject({ critica: true, inicioCedo: "2026-12-10" });
  });

  it("ciclo: devolve as tarefas envolvidas sem travar", () => {
    const vs = [v("A", "B"), v("B", "C"), v("C", "A"), v("C", "D")];
    const o = ordenar(["A", "B", "C", "D"], vs);
    expect(o.ciclo?.sort()).toEqual(["A", "B", "C"]);
    const r = analisar(
      [
        t("A", "2026-12-07", "2026-12-07"),
        t("B", "2026-12-08", "2026-12-08"),
        t("C", "2026-12-09", "2026-12-09"),
        t("D", "2026-12-10", "2026-12-10"),
      ],
      vs,
      CAL,
    );
    expect(r.ciclo?.length).toBe(3);
    expect(reprogramar([t("A", "2026-12-07", "2026-12-07")], vs, CAL, {}).ciclo).toBeNull(); // só A existe: sem ciclo
  });
});

describe("reprogramar", () => {
  const ts = [
    t("A", "2026-12-07", "2026-12-09"),
    t("B", "2026-12-10", "2026-12-11"),
    t("C", "2026-12-14", "2026-12-14"),
    t("X", "2026-12-21", "2026-12-22"), // folgada: não muda
  ];
  const vs = [v("A", "B"), v("B", "C"), v("A", "X")];
  it("mover A dois dias empurra B e C (pulando o fim de semana), mantendo a duração", () => {
    const r = reprogramar(ts, vs, CAL, { A: { inicio: "2026-12-09", termino: "2026-12-11" } });
    expect(r.mudancas.map((m) => [m.id, m.inicio, m.termino])).toEqual([
      ["A", "2026-12-09", "2026-12-11"],
      ["B", "2026-12-14", "2026-12-15"],
      ["C", "2026-12-16", "2026-12-16"],
    ]);
  });
  it("feriado no meio alonga a data de término, não a duração", () => {
    const r = reprogramar(
      [t("A", "2026-12-21", "2026-12-23"), t("B", "2026-12-24", "2026-12-28")],
      [v("A", "B")],
      CAL,
      {
        A: { inicio: "2026-12-22", termino: "2026-12-24" },
      },
    );
    // B tem 2 dias úteis (24 e 28): começa no 28 (25 é Natal) e termina no 29
    expect(r.mudancas.find((m) => m.id === "B")).toMatchObject({
      inicio: "2026-12-28",
      termino: "2026-12-29",
    });
  });
  it("a partir de hoje: quem não começou e ficou para trás vai para hoje", () => {
    const r = reprogramarAPartirDeHoje(
      [
        t("A", "2026-12-01", "2026-12-03", { executado: 0 }),
        t("B", "2026-12-04", "2026-12-04"),
        t("F", "2026-12-01", "2026-12-02", { executado: 50 }),
      ],
      [v("A", "B")],
      CAL,
      "2026-12-09",
    );
    expect(r.mudancas.map((m) => [m.id, m.inicio, m.termino])).toEqual([
      ["A", "2026-12-09", "2026-12-11"],
      ["B", "2026-12-14", "2026-12-14"],
    ]);
  });
});

describe("resumos, linha de base e predecessoras", () => {
  it("resumo: menor início, maior término e % ponderado (peso, senão duração)", () => {
    const r = resumos([
      t("R", "2026-12-01", "2026-12-01", { tipo: "resumo" }),
      t("S", "2026-12-01", "2026-12-01", { tipo: "resumo", pai_id: "R" }),
      t("a", "2026-12-07", "2026-12-08", { pai_id: "S", executado: 100, peso: 3 }),
      t("b", "2026-12-10", "2026-12-15", { pai_id: "S", executado: 0, peso: 1 }),
      t("c", "2026-12-01", "2026-12-04", { pai_id: "R", executado: 50 }), // 4 dias
    ]);
    expect(r.get("S")).toEqual({ inicio: "2026-12-07", termino: "2026-12-15", executado: 75 });
    expect(r.get("R")).toMatchObject({ inicio: "2026-12-01", termino: "2026-12-15" });
    expect(r.get("R")!.executado).toBeCloseTo((75 * 4 + 50 * 4) / 8, 1);
  });
  it("desvio contra a linha de base por tarefa e do projeto", () => {
    const d = desvios(
      [
        t("A", "2026-12-09", "2026-12-11"),
        t("B", "2026-12-14", "2026-12-18"),
        t("N", "2026-12-01", "2026-12-01"),
      ],
      [
        { tarefa_id: "A", inicio: "2026-12-07", fim: "2026-12-09" },
        { tarefa_id: "B", inicio: "2026-12-10", fim: "2026-12-15" },
      ],
    );
    expect(d.porTarefa.get("A")).toEqual({ inicio: 2, termino: 2 });
    expect(d.projeto).toBe(3);
    expect(d.semBase).toBe(1);
  });
  it("predecessoras em texto e do MS Project", () => {
    expect(lerPredecessoras("3; 5FS+2; 7SS-1d, 9TT+3 dias, 4IT")).toEqual([
      { ref: "3", tipo: "TI", defasagem: 0 },
      { ref: "5", tipo: "TI", defasagem: 2 },
      { ref: "7", tipo: "II", defasagem: -1 },
      { ref: "9", tipo: "TT", defasagem: 3 },
      { ref: "4", tipo: "IT", defasagem: 0 },
    ]);
    expect(
      textoPredecessoras([
        { codigo: "3", tipo: "TI", defasagem: 0 },
        { codigo: "7", tipo: "II", defasagem: -1 },
      ]),
    ).toBe("3; 7II-1d");
    expect(defasagemDoMsp(9600)).toBe(2);
  });
});

describe("desempenho", () => {
  it("1.000 tarefas com vínculos: análise e reprogramação em menos de 1 s", () => {
    const ts: TarefaCrono[] = [];
    const vs: Vinculo[] = [];
    let d = "2027-01-04";
    for (let i = 0; i < 1000; i++) {
      const fim = somarDiasUteis(d, 2, CAL);
      ts.push(t(`t${i}`, d, fim));
      if (i > 0) vs.push(v(`t${i - 1}`, `t${i}`));
      if (i > 10 && i % 7 === 0) vs.push(v(`t${i - 10}`, `t${i}`, "II", 1));
      d = somarDiasUteis(fim, 1, CAL);
    }
    const t0 = performance.now();
    const a = analisar(ts, vs, CAL);
    const r = reprogramar(ts, vs, CAL, { t0: { inicio: "2027-01-06", termino: "2027-01-08" } });
    const ms = performance.now() - t0;
    expect(a.ciclo).toBeNull();
    expect(a.tarefas.size).toBe(1000);
    expect(r.mudancas.length).toBe(1000); // a cadeia inteira anda 2 dias
    expect(ms).toBeLessThan(1000);
  });
});
