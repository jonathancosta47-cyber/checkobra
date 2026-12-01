import { describe, expect, it } from "vitest";
import { climaVazio, editarTurno } from "@/lib/diario";
import {
  alertasDeChuva,
  CONFIG_RDO_PADRAO,
  datasImpraticaveis,
  diaDeChuva,
  efetivoDoEmpreiteiro,
  impraticaveisPorMes,
  resumoMaoDeObra,
  sugerirCausaClima,
} from "@/lib/diario-integracoes";

const chuvoso = editarTurno(climaVazio(), "tarde", { praticavel: false });
const seco = climaVazio();
const d = (
  data: string,
  impraticavel: boolean,
  efetivo: {
    origem: string;
    empreiteiro_id: string | null;
    funcao: string;
    quantidade: number;
  }[] = [],
) => ({
  data,
  status: "fechado",
  clima: impraticavel ? chuvoso : seco,
  efetivo,
});

describe("Last Planner", () => {
  const diarios = [
    d("2026-11-28", true),
    d("2026-12-02", true),
    d("2026-12-03", false),
    d("2026-12-09", true),
  ];
  it("dias impraticáveis por mês", () => {
    expect([...datasImpraticaveis(diarios)]).toEqual(["2026-11-28", "2026-12-02", "2026-12-09"]);
    expect(impraticaveisPorMes(diarios)).toEqual([
      ["2026-11", 1],
      ["2026-12", 2],
    ]);
  });
  it("sugere Clima para não cumprida sem causa com dia impraticável no prazo", () => {
    const imp = datasImpraticaveis(diarios);
    const base = {
      inicio: "2026-12-01",
      termino: "2026-12-05",
      executado: 60,
      concluida_em: null,
      causa_nao_cumprimento: "",
    };
    expect(sugerirCausaClima(base, imp, "2026-12-08")).toEqual({
      causa: "Clima",
      dias: ["2026-12-02"],
    });
    expect(
      sugerirCausaClima({ ...base, causa_nao_cumprimento: "Material" }, imp, "2026-12-08"),
    ).toBeNull();
    expect(
      sugerirCausaClima(
        { ...base, termino: "2026-12-04", inicio: "2026-12-03" },
        imp,
        "2026-12-08",
      ),
    ).toBeNull();
    expect(sugerirCausaClima(base, imp, "2026-12-04")).toBeNull(); // prazo ainda não venceu
    expect(
      sugerirCausaClima({ ...base, executado: 100, concluida_em: "2026-12-05" }, imp, "2026-12-08"),
    ).toBeNull();
  });
  it("alerta de chuva só nas frentes externas, nos dias da tarefa", () => {
    const prev = [
      { data: "2026-12-08", codigo: 3, tmin: 0, tmax: 0, chuva: 0, probabilidade: 10, ventoMax: 0 },
      {
        data: "2026-12-09",
        codigo: 61,
        tmin: 0,
        tmax: 0,
        chuva: 8,
        probabilidade: 40,
        ventoMax: 0,
      },
      {
        data: "2026-12-10",
        codigo: 95,
        tmin: 0,
        tmax: 0,
        chuva: 1,
        probabilidade: 30,
        ventoMax: 0,
      },
      { data: "2026-12-11", codigo: 2, tmin: 0, tmax: 0, chuva: 0, probabilidade: 70, ventoMax: 0 },
    ];
    expect(prev.map((p) => diaDeChuva(p))).toEqual([false, true, true, true]);
    const frenteDe = (c: string) =>
      ({ "fa.reboco": "fachada", "ap.alvenaria": "apartamento", "co.telhado": "cobertura" })[c];
    const t = (id: string, codigo: string, inicio: string, termino: string, executado = 0) => ({
      id,
      nome: id,
      codigo_sequencia: codigo,
      inicio,
      termino,
      executado,
    });
    expect(
      alertasDeChuva(
        [
          t("reboco", "fa.reboco", "2026-12-07", "2026-12-09"),
          t("alvenaria", "ap.alvenaria", "2026-12-07", "2026-12-12"),
          t("telhado", "co.telhado", "2026-12-10", "2026-12-15"),
          t("telhado-feito", "co.telhado", "2026-12-01", "2026-12-15", 100),
        ],
        prev,
        CONFIG_RDO_PADRAO,
        frenteDe,
      ),
    ).toEqual([
      { tarefa_id: "reboco", nome: "reboco", frente: "fachada", dias: ["2026-12-09"] },
      {
        tarefa_id: "telhado",
        nome: "telhado",
        frente: "cobertura",
        dias: ["2026-12-10", "2026-12-11"],
      },
    ]);
    expect(
      alertasDeChuva(
        [t("reboco", "fa.reboco", "2026-12-07", "2026-12-09")],
        prev,
        { ...CONFIG_RDO_PADRAO, frentesExternas: [] },
        frenteDe,
      ),
    ).toEqual([]);
  });
});

describe("efetivo: Medições e Relatórios", () => {
  const diarios = [
    d("2026-12-01", false, [
      { origem: "propria", empreiteiro_id: null, funcao: "Encarregado", quantidade: 1 },
      { origem: "empreiteiro", empreiteiro_id: "e1", funcao: "Pedreiro", quantidade: 6 },
      { origem: "empreiteiro", empreiteiro_id: "e2", funcao: "Pintor", quantidade: 2 },
    ]),
    d("2026-12-02", true, [
      { origem: "empreiteiro", empreiteiro_id: "e1", funcao: "Pedreiro", quantidade: 2 },
    ]),
    d("2026-12-03", true, []),
    d("2026-12-04", false, [
      { origem: "empreiteiro", empreiteiro_id: "e1", funcao: "Servente", quantidade: 4 },
    ]),
    d("2026-12-20", false, [
      { origem: "empreiteiro", empreiteiro_id: "e1", funcao: "Pedreiro", quantidade: 9 },
    ]),
  ];
  it("efetivo diário do empreiteiro no período da medição", () => {
    expect(efetivoDoEmpreiteiro(diarios, "e1", "2026-12-01", "2026-12-15")).toEqual({
      dias: [
        { data: "2026-12-01", total: 6 },
        { data: "2026-12-02", total: 2 },
        { data: "2026-12-04", total: 4 },
      ],
      homensDia: 12,
      media: 4,
      pico: 6,
    });
    expect(efetivoDoEmpreiteiro(diarios, "x", "2026-12-01", "2026-12-15")).toMatchObject({
      dias: [],
      media: 0,
      pico: 0,
    });
  });
  it("resumo: média, trabalhados x impraticáveis, histograma e funções", () => {
    const r = resumoMaoDeObra(diarios, "2026-12-01", "2026-12-15");
    expect(r).toMatchObject({
      diasComRdo: 4,
      diasTrabalhados: 3,
      diasImpraticaveis: 2,
      mediaEfetivo: 5,
      pico: 9,
      homensDia: 15,
    });
    expect(r.histograma[0]).toEqual({
      data: "2026-12-01",
      propria: 1,
      terceiros: 8,
      total: 9,
      impraticavel: false,
    });
    expect(r.porFuncao[0]).toEqual(["Pedreiro", 8]);
  });
});
