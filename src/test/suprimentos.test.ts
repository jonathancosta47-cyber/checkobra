import { describe, expect, it } from "vitest";
import {
  calendarioSemanal,
  categoriaSugerida,
  dataLimitePedido,
  filtrarDemandas,
  indicadoresSup,
  leadTimeDaDemanda,
  leadTimeDe,
  linhaLeadTime,
  linhasExcel,
  necessidadeDaTarefa,
  numeroSup,
  pctEntregue,
  resumoInicioSup,
  situacao,
  textoLinhaLeadTime,
  voltarDias,
  type DemandaBase,
  type LeadTime,
} from "@/lib/suprimentos";

const HOJE = "2026-12-09"; // quarta-feira
const LT: LeadTime[] = [
  { categoria: "Aço", insumo_codigo: "", palavras: "aço|vergalhão|ca-50", total: 15 },
  { categoria: "Aço", insumo_codigo: "34", palavras: "", total: 20 },
  {
    categoria: "Concreto usinado",
    insumo_codigo: "",
    palavras: "concreto usinado|concreto",
    total: 3,
  },
  { categoria: "Elevador", insumo_codigo: "", palavras: "elevador", total: 120 },
  { categoria: "Hidráulica", insumo_codigo: "", palavras: "tubo|pvc|joelho", total: 10 },
];

let n = 0;
const dem = (d: Partial<DemandaBase> = {}): DemandaBase => ({
  id: `d${++n}`,
  empreendimento_id: "e1",
  lista_id: "nova",
  titulo: "Demanda",
  descricao: "",
  ordem: 1024,
  prioridade: "media",
  categoria: "",
  solicitante_id: null,
  responsavel_id: null,
  data_necessaria: null,
  lead_time_dias: null,
  data_limite_pedido: null,
  data_pedido: null,
  data_prevista_entrega: null,
  data_entrega_real: null,
  concluido_em: null,
  fornecedor: "",
  valor_estimado: null,
  valor_comprado: null,
  arquivado: false,
  created_at: "2026-12-01T12:00:00.000Z",
  ...d,
});

describe("lead time", () => {
  it("insumo específico > categoria > padrão", () => {
    expect(leadTimeDe({ insumoCodigo: "34", categoria: "Aço" }, LT, 7)).toEqual({
      dias: 20,
      origem: "insumo",
      categoria: "Aço",
    });
    expect(leadTimeDe({ insumoCodigo: "99", categoria: "aco" }, LT, 7)).toEqual({
      dias: 15,
      origem: "categoria",
      categoria: "Aço",
    });
    expect(leadTimeDe({ categoria: "Pintura" }, LT, 7)).toEqual({
      dias: 7,
      origem: "padrao",
      categoria: "Pintura",
    });
  });
  it("categoria sugerida pela descrição (palavra mais longa vence, sem pegar pedaço de palavra)", () => {
    expect(categoriaSugerida("Vergalhão CA-50 10 mm", LT)).toBe("Aço");
    expect(categoriaSugerida("CONCRETO USINADO FCK 30", LT)).toBe("Concreto usinado");
    expect(categoriaSugerida("Tubo PVC 100 mm", LT)).toBe("Hidráulica");
    expect(categoriaSugerida("Tubulação metálica", LT)).toBeNull();
    expect(categoriaSugerida("Areia média", LT)).toBeNull();
  });
  it("lead time da demanda = item mais demorado", () => {
    const r = leadTimeDaDemanda(
      [{ descricao: "Concreto usinado fck 30" }, { descricao: "Vergalhão CA-50" }],
      null,
      LT,
      7,
    );
    expect(r).toMatchObject({ dias: 15, categoria: "Aço" });
    expect(leadTimeDaDemanda([], "Elevador", LT, 7).dias).toBe(120);
    expect(leadTimeDaDemanda([{ descricao: "Areia" }], null, LT, 7)).toMatchObject({
      dias: 7,
      origem: "padrao",
    });
  });
});

describe("datas", () => {
  it("data limite em dias corridos e úteis (pula fim de semana e feriado)", () => {
    expect(dataLimitePedido("2026-12-30", 15, { diasUteis: false })).toBe("2026-12-15");
    // 30/12 (qua) − 5 dias úteis = 23/12 (qua); com feriado em 25/12 (sex) = 22/12 (ter)
    expect(dataLimitePedido("2026-12-30", 5, { diasUteis: true })).toBe("2026-12-23");
    expect(
      dataLimitePedido("2026-12-30", 5, { diasUteis: true, feriados: new Set(["2026-12-25"]) }),
    ).toBe("2026-12-22");
    expect(dataLimitePedido(null, 5, { diasUteis: false })).toBeNull();
    expect(dataLimitePedido("2026-12-30", null, { diasUteis: false })).toBeNull();
    // 0 dia útil caindo no domingo recua para sexta
    expect(voltarDias("2026-12-13", 0, { diasUteis: true })).toBe("2026-12-11");
  });
  it("sugestão pelo planejamento: início da tarefa − folga", () => {
    expect(necessidadeDaTarefa("2026-12-20", 2, { diasUteis: false })).toBe("2026-12-18");
    expect(necessidadeDaTarefa("2026-12-21", 2, { diasUteis: true })).toBe("2026-12-17"); // seg − 2 úteis = qui
  });
});

describe("situação", () => {
  it("no prazo, pedir hoje, pedido atrasado, entrega atrasada, entregue no prazo/atrasado", () => {
    expect(situacao(dem({ data_limite_pedido: "2026-12-10" }), HOJE)).toBe("no_prazo");
    expect(situacao(dem({ data_limite_pedido: HOJE }), HOJE)).toBe("pedir_hoje");
    expect(situacao(dem({ data_limite_pedido: "2026-12-08" }), HOJE)).toBe("pedido_atrasado");
    expect(
      situacao(dem({ data_pedido: "2026-12-01", data_prevista_entrega: "2026-12-08" }), HOJE),
    ).toBe("entrega_atrasada");
    expect(
      situacao(dem({ data_pedido: "2026-12-01", data_prevista_entrega: "2026-12-12" }), HOJE),
    ).toBe("aguardando_entrega");
    expect(
      situacao(dem({ data_prevista_entrega: "2026-12-08", data_entrega_real: "2026-12-08" }), HOJE),
    ).toBe("entregue_no_prazo");
    expect(
      situacao(dem({ data_prevista_entrega: "2026-12-08", data_entrega_real: "2026-12-09" }), HOJE),
    ).toBe("entregue_com_atraso");
    expect(situacao(dem(), HOJE)).toBe("sem_data");
    expect(situacao(dem({ data_limite_pedido: "2026-12-01" }), HOJE, true)).toBe("cancelada");
  });
  it("linha de lead time: verde, âmbar, vermelho", () => {
    expect(
      linhaLeadTime(dem({ data_limite_pedido: "2026-12-24", lead_time_dias: 30 }), HOJE),
    ).toEqual({
      dias: 15,
      cor: "verde",
      fracao: 0.5,
    });
    expect(
      linhaLeadTime(dem({ data_limite_pedido: "2026-12-11", lead_time_dias: 30 }), HOJE)?.cor,
    ).toBe("ambar");
    expect(
      linhaLeadTime(dem({ data_limite_pedido: "2026-12-08", lead_time_dias: 30 }), HOJE),
    ).toEqual({
      dias: -1,
      cor: "vermelho",
      fracao: 0,
    });
    expect(linhaLeadTime(dem({ data_limite_pedido: HOJE, data_pedido: HOJE }), HOJE)).toBeNull();
    expect(textoLinhaLeadTime(-1)).toBe("pedido atrasado 1 dia");
    expect(textoLinhaLeadTime(0)).toBe("pedir hoje");
    expect(textoLinhaLeadTime(5)).toBe("pedir em 5 dias");
  });
});

describe("indicadores", () => {
  const ds = [
    dem({ data_limite_pedido: "2026-12-11" }), // a pedir esta semana
    dem({ data_limite_pedido: "2026-12-08" }), // pedido atrasado
    dem({ data_pedido: "2026-12-02", data_prevista_entrega: "2026-12-05" }), // entrega atrasada
    dem({
      categoria: "Aço",
      created_at: "2026-11-20T12:00:00.000Z",
      data_prevista_entrega: "2026-12-05",
      data_entrega_real: "2026-12-05",
      valor_estimado: 1000,
      valor_comprado: 900,
    }),
    dem({
      categoria: "Aço",
      created_at: "2026-11-25T12:00:00.000Z",
      data_prevista_entrega: "2026-12-01",
      data_entrega_real: "2026-12-05",
      valor_estimado: 500,
      valor_comprado: 550,
    }),
    dem({ lista_id: "cancelada", data_limite_pedido: "2026-12-01" }),
  ];
  it("abertas, a pedir na semana, atrasadas, % no prazo, lead time real e economia", () => {
    const r = indicadoresSup(ds, new Set(["cancelada"]), LT, 7, HOJE);
    expect(r).toMatchObject({
      abertas: 3,
      aPedirSemana: 1,
      atrasadas: 2,
      pctNoPrazo: 50,
      entregues: 2,
      economia: 50,
    });
    expect(r.leadTimePorCategoria).toEqual([
      { categoria: "Aço", realMedio: 12.5, cadastrado: 15, entregas: 2 },
    ]);
    expect(resumoInicioSup(ds.slice(0, 5), HOJE)).toEqual({
      abertas: 3,
      aPedirSemana: 1,
      atrasadas: 2,
    });
  });
  it("filtros por situação, obra, responsável, fornecedor, categoria e texto", () => {
    const lista = [
      dem({
        titulo: "Vergalhão",
        categoria: "Aço",
        responsavel_id: "u1",
        data_limite_pedido: "2026-12-01",
      }),
      dem({
        titulo: "Elevador social",
        empreendimento_id: "e2",
        fornecedor: "Atlas",
        data_limite_pedido: "2027-03-01",
      }),
      dem({ titulo: "Arquivada", arquivado: true }),
    ];
    const t = (f: Parameters<typeof filtrarDemandas>[1]) =>
      filtrarDemandas(lista, f, new Set(), HOJE).map((d) => d.titulo);
    expect(t({})).toEqual(["Vergalhão", "Elevador social"]);
    expect(t({ situacao: "atrasadas" })).toEqual(["Vergalhão"]);
    expect(t({ situacao: "no_prazo" })).toEqual(["Elevador social"]);
    expect(t({ obra: "e2" })).toEqual(["Elevador social"]);
    expect(t({ responsavel: "sem" })).toEqual(["Elevador social"]);
    expect(t({ fornecedor: "atlas" })).toEqual(["Elevador social"]);
    expect(t({ categoria: "aco" })).toEqual(["Vergalhão"]);
    expect(t({ q: "elevador" })).toEqual(["Elevador social"]);
  });
  it("calendário: o que pedir e o que chega por semana (vencidos na semana atual)", () => {
    const c = calendarioSemanal(ds, new Set(["cancelada"]), HOJE, 2);
    expect(c.map((s) => s.semana)).toEqual(["2026-12-07", "2026-12-14"]);
    expect(c[0]!.aPedir).toHaveLength(2);
    expect(c[0]!.chegam).toHaveLength(1);
    expect(c[1]!.aPedir).toHaveLength(0);
  });
  it("itens entregues, número e linhas do Excel", () => {
    expect(
      pctEntregue([
        { quantidade: 10, quantidade_entregue: 10 },
        { quantidade: 10, quantidade_entregue: 15 },
        { quantidade: 20, quantidade_entregue: 0 },
      ]),
    ).toBe(50);
    expect(numeroSup(7)).toBe("SUP-0007");
    const x = linhasExcel(
      [{ ...dem({ titulo: "Aço", data_limite_pedido: "2026-12-01" }), numero: 3 }],
      { obra: () => "Obra A", pessoa: () => "—", lista: () => "Nova demanda" },
      new Set(),
      HOJE,
    );
    expect(x[0]![0]).toBe("Nº");
    expect(x[1]!.slice(0, 5)).toEqual([
      "SUP-0003",
      "Aço",
      "Obra A",
      "Pedido atrasado",
      "Nova demanda",
    ]);
  });
});
