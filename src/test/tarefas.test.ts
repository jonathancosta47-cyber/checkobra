import { describe, expect, it } from "vitest";
import {
  agendaParaRdo,
  destinoDoVinculo,
  cargaPorPessoa,
  dataEmBrasilia,
  diasDeAtraso,
  filtrarTarefas,
  indicadores,
  lerRecorrencia,
  normalizarEtiquetasTarefa,
  proximaDaRecorrente,
  proximaOcorrencia,
  proximasOcorrencias,
  rotuloRecorrencia,
  separarHoje,
  statusTarefa,
  textoPrazo,
  type Recorrencia,
  type TarefaBase,
} from "@/lib/tarefas";

// quarta-feira, 06/01/2027, 10:00
const agora = { data: "2027-01-06", hora: "10:00" };
const t = (o: Partial<TarefaBase> = {}): TarefaBase => ({
  id: Math.random().toString(36),
  titulo: "Tarefa",
  responsavel_id: null,
  equipe_id: null,
  prioridade: "media",
  etiquetas: [],
  origem: "manual",
  prazo: null,
  prazo_hora: null,
  concluida_em: null,
  ...o,
});

describe("status pelo prazo", () => {
  it("abertas: atrasada, vence hoje (com hora), nesta semana, no prazo, sem prazo", () => {
    expect(statusTarefa(t({ prazo: "2027-01-05" }), agora)).toBe("atrasada");
    expect(statusTarefa(t({ prazo: "2027-01-06" }), agora)).toBe("vence_hoje");
    expect(statusTarefa(t({ prazo: "2027-01-06", prazo_hora: "09:30:00" }), agora)).toBe(
      "atrasada",
    );
    expect(statusTarefa(t({ prazo: "2027-01-06", prazo_hora: "17:00" }), agora)).toBe("vence_hoje");
    expect(statusTarefa(t({ prazo: "2027-01-10" }), agora)).toBe("esta_semana"); // domingo
    expect(statusTarefa(t({ prazo: "2027-01-11" }), agora)).toBe("no_prazo");
    expect(statusTarefa(t(), agora)).toBe("sem_prazo");
  });

  it("concluídas: no prazo ou com atraso, pelo dia de Brasília", () => {
    // 02:00 UTC do dia 7 ainda é dia 6 em Brasília
    expect(dataEmBrasilia("2027-01-07T02:00:00Z")).toBe("2027-01-06");
    expect(
      statusTarefa(t({ prazo: "2027-01-06", concluida_em: "2027-01-07T02:00:00Z" }), agora),
    ).toBe("concluida_no_prazo");
    expect(
      statusTarefa(t({ prazo: "2027-01-06", concluida_em: "2027-01-07T15:00:00Z" }), agora),
    ).toBe("concluida_com_atraso");
  });

  it("dias de atraso e texto do prazo", () => {
    expect(diasDeAtraso(t({ prazo: "2027-01-03" }), agora.data)).toBe(3);
    expect(diasDeAtraso(t({ prazo: "2027-01-08" }), agora.data)).toBe(0);
    expect(textoPrazo(t({ prazo: "2027-01-03" }), agora)).toBe("Atrasada há 3 dias");
    expect(textoPrazo(t({ prazo: "2027-01-06", prazo_hora: "14:00" }), agora)).toBe(
      "Vence hoje às 14:00",
    );
    expect(textoPrazo(t({ prazo: "2027-01-07" }), agora)).toBe("Vence amanhã");
    expect(textoPrazo(t({ prazo: "2027-01-20" }), agora)).toBe("Vence em 20/01");
  });
});

describe("recorrência", () => {
  it("diária, semanal em dias escolhidos e mensal (meses curtos)", () => {
    const diaria: Recorrencia = { freq: "diaria", intervalo: 2 };
    expect(proximaOcorrencia(diaria, "2027-01-06")).toBe("2027-01-08");
    const segQua: Recorrencia = { freq: "semanal", intervalo: 1, dias_semana: [1, 3] };
    expect(proximaOcorrencia(segQua, "2027-01-04")).toBe("2027-01-06"); // seg → qua
    expect(proximaOcorrencia(segQua, "2027-01-06")).toBe("2027-01-11"); // qua → seg seguinte
    const quinzenal: Recorrencia = { freq: "semanal", intervalo: 2, dias_semana: [1] };
    expect(proximaOcorrencia(quinzenal, "2027-01-04")).toBe("2027-01-18");
    const mensal: Recorrencia = { freq: "mensal", intervalo: 1, dia_mes: 31 };
    expect(proximaOcorrencia(mensal, "2027-01-31")).toBe("2027-02-28");
    expect(proximaOcorrencia(mensal, "2027-02-28")).toBe("2027-03-31");
  });

  it("pula fim de semana e feriado; para no 'até'", () => {
    const r: Recorrencia = {
      freq: "diaria",
      intervalo: 1,
      pular_feriados: true,
      ate: "2027-01-12",
    };
    const feriados = new Set(["2027-01-11"]);
    expect(proximaOcorrencia(r, "2027-01-08", feriados)).toBe("2027-01-12"); // sex → (sáb, dom, feriado) → ter
    expect(proximaOcorrencia(r, "2027-01-12", feriados)).toBeNull();
    expect(
      proximasOcorrencias({ freq: "diaria", intervalo: 1, pular_feriados: true }, "2027-01-08", 3),
    ).toEqual(["2027-01-08", "2027-01-11", "2027-01-12"]);
  });

  it("lê a regra gravada, descreve e calcula a próxima tarefa", () => {
    expect(lerRecorrencia(null)).toBeNull();
    expect(lerRecorrencia({ freq: "anual" })).toBeNull();
    const r = lerRecorrencia({ freq: "semanal", intervalo: "1", dias_semana: [3, 1, 9, 1] })!;
    expect(r.dias_semana).toEqual([1, 3]);
    expect(rotuloRecorrencia(r)).toBe("Toda semana (seg, qua)");
    expect(
      rotuloRecorrencia(
        lerRecorrencia({ freq: "mensal", intervalo: 1, dia_mes: 5, ate: "2027-06-30" }),
      ),
    ).toBe("Todo mês, dia 5, até 30/06/2027");
    expect(
      proximaDaRecorrente({
        inicio: "2027-01-04",
        prazo: "2027-01-06",
        recorrencia: { freq: "semanal", intervalo: 1 },
      }),
    ).toEqual({ inicio: "2027-01-11", prazo: "2027-01-13" });
    expect(
      proximaDaRecorrente({ inicio: null, prazo: null, recorrencia: { freq: "diaria" } }),
    ).toBeNull();
  });
});

describe("filtros, Hoje, carga e indicadores", () => {
  const lista = [
    t({
      id: "a",
      titulo: "Cotar aço",
      prazo: "2027-01-04",
      responsavel_id: "u1",
      prioridade: "alta",
      etiquetas: ["Compras"],
    }),
    t({ id: "b", titulo: "Ata", prazo: "2027-01-06", responsavel_id: "u2", origem: "ata" }),
    t({ id: "c", titulo: "Relatório", prazo: "2027-01-08", responsavel_id: "u1" }),
    t({
      id: "d",
      titulo: "Feito",
      prazo: "2027-01-05",
      concluida_em: "2027-01-05T12:00:00Z",
      responsavel_id: "u1",
    }),
    t({ id: "e", titulo: "Atrasou", prazo: "2027-01-02", concluida_em: "2027-01-05T12:00:00Z" }),
  ];
  it("filtra por texto, responsável, etiqueta, origem e prazo", () => {
    const ids = (f: Parameters<typeof filtrarTarefas>[1]) =>
      filtrarTarefas(lista, f, agora).map((x) => x.id);
    expect(ids({ texto: "aco" })).toEqual(["a"]);
    expect(ids({ responsavel: "u1", prazo: "abertas" })).toEqual(["a", "c"]);
    expect(ids({ etiqueta: "compras" })).toEqual(["a"]);
    expect(ids({ origem: "ata" })).toEqual(["b"]);
    expect(ids({ prazo: "atrasadas" })).toEqual(["a"]);
    expect(ids({ prazo: "semana" })).toEqual(["b", "c"]);
    expect(ids({ responsavel: "sem" })).toEqual(["e"]);
  });
  it("Hoje separa atrasadas, de hoje e da semana", () => {
    const h = separarHoje(lista, agora);
    expect(h.atrasadas.map((x) => x.id)).toEqual(["a"]);
    expect(h.hoje.map((x) => x.id)).toEqual(["b"]);
    expect(h.semana.map((x) => x.id)).toEqual(["c"]);
  });
  it("carga por pessoa e indicadores do período", () => {
    expect(cargaPorPessoa(lista, ["u1", "u2"], agora)).toEqual([
      { pessoa: "u1", abertas: 2, atrasadas: 1, semana: 1 },
      { pessoa: "u2", abertas: 1, atrasadas: 0, semana: 1 },
    ]);
    expect(indicadores(lista, "2027-01-04", "2027-01-10", agora)).toEqual({
      concluidas: 2,
      noPrazo: 1,
      comAtraso: 1,
      percNoPrazo: 50,
      atrasadas: 1,
      abertas: 3,
    });
  });
  it("etiquetas sem repetir", () => {
    expect(normalizarEtiquetasTarefa(" Compras, compras ,  Urgente  cliente ,")).toEqual([
      "Compras",
      "Urgente cliente",
    ]);
  });
});

describe("link de volta para o item de origem", () => {
  it("cada módulo abre o próprio item", () => {
    expect(destinoDoVinculo("at", "x")).toBe("/at/x");
    expect(destinoDoVinculo("sst_inspecao", "x")).toBe("/seguranca/inspecoes?i=x");
    expect(destinoDoVinculo("requisicao", "x")).toBe("/suprimentos/requisicoes?req=x");
    expect(destinoDoVinculo("projeto", "c", { quadroId: "q" })).toBe("/projetos/q?cartao=c");
    expect(destinoDoVinculo("projeto", "c")).toBe("/projetos");
    expect(destinoDoVinculo(null, "x")).toBeNull();
    expect(destinoDoVinculo("pedido", "x")).toBeNull();
  });
});

describe("Agenda e Tarefas no RDO", () => {
  it("compromissos com hora de Brasília e tarefas concluídas com o responsável", () => {
    const r = agendaParaRdo(
      [
        {
          titulo: "Vistoria da prefeitura",
          tipo: "vistoria",
          inicio: "2027-01-06T17:00:00Z",
          dia_inteiro: false,
          local: "Torre A",
        },
        {
          titulo: "Concretagem",
          tipo: "compromisso",
          inicio: "2027-01-06T03:00:00Z",
          dia_inteiro: true,
          local: "",
        },
      ],
      [
        { titulo: "Enviar medição", responsavel_id: "u" },
        { titulo: "Sem dono", responsavel_id: null },
      ],
      (id) => (id === "u" ? "Ana" : ""),
    );
    expect(r.compromissos).toEqual([
      "14:00 · Vistoria: Vistoria da prefeitura (Torre A)",
      "Dia inteiro · Compromisso: Concretagem",
    ]);
    expect(r.concluidas).toEqual(["Enviar medição — Ana", "Sem dono"]);
  });
});
