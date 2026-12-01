import { describe, expect, it } from "vitest";
import {
  aplicarAvanco,
  causasNaoCumprimento,
  contarStatus,
  curvaS,
  executadoEm,
  filtrarTarefas,
  fimDaSemana,
  fimDoMes,
  indicadores,
  inicioDaSemana,
  porGrupo,
  ppcSemanal,
  previstoEm,
  resumoRestricoes,
  SEM_CAUSA,
  statusDaRestricao,
  statusDaTarefa,
  tarefasComRestricao,
  validarTarefa,
  type Avanco,
  type Restricao,
  type Tarefa,
} from "@/lib/last-planner";

const tarefa = (
  id: string,
  inicio: string,
  termino: string,
  executado = 0,
  extra: Partial<Tarefa> = {},
): Tarefa => ({
  id,
  empreendimento_id: "e",
  local_id: null,
  empreiteiro_id: null,
  agrupador: "Fundação",
  pacote: "Fundação / Contenção",
  nome: `Tarefa ${id}`,
  inicio,
  termino,
  peso: null,
  executado,
  concluida_em: executado >= 100 ? termino : null,
  causa_nao_cumprimento: "",
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
  codigo_sequencia: "",
  observacao: "",
  ...extra,
});
const restricao = (id: string, tarefa_id: string, extra: Partial<Restricao> = {}): Restricao => ({
  id,
  tarefa_id,
  tipo: "projeto",
  descricao: "Falta projeto",
  responsavel: "Renata",
  data_limite: "2024-11-01",
  concluida_em: null,
  ...extra,
});

describe("datas", () => {
  it("semana de segunda a domingo e fim do mês", () => {
    expect(inicioDaSemana("2024-11-06")).toBe("2024-11-04"); // quarta → segunda
    expect(inicioDaSemana("2024-11-10")).toBe("2024-11-04"); // domingo é o fim da semana
    expect(fimDaSemana("2024-11-04")).toBe("2024-11-10");
    expect(fimDoMes("2024-02-10")).toBe("2024-02-29");
    expect(fimDoMes("2024-12-31")).toBe("2024-12-31");
  });
});

describe("previsto, executado e status", () => {
  const t = tarefa("a", "2024-11-01", "2024-11-10"); // 10 dias
  it("previsto é linear entre início e término", () => {
    expect(previstoEm(t, "2024-10-31")).toBe(0);
    expect(previstoEm(t, "2024-11-01")).toBe(10);
    expect(previstoEm(t, "2024-11-05")).toBe(50);
    expect(previstoEm(t, "2024-11-10")).toBe(100);
    expect(previstoEm(t, "2024-12-01")).toBe(100);
  });

  it("executado no passado vem do histórico; de hoje em diante vale o atual", () => {
    const av: Avanco[] = [
      { tarefa_id: "a", data: "2024-11-03", executado: 20 },
      { tarefa_id: "a", data: "2024-11-06", executado: 45 },
      { tarefa_id: "outra", data: "2024-11-05", executado: 90 },
    ];
    const atual = { ...t, executado: 60 };
    expect(executadoEm(atual, av, "2024-11-02", "2024-11-08")).toBe(0);
    expect(executadoEm(atual, av, "2024-11-05", "2024-11-08")).toBe(20);
    expect(executadoEm(atual, av, "2024-11-07", "2024-11-08")).toBe(45);
    expect(executadoEm(atual, av, "2024-11-08", "2024-11-08")).toBe(60);
  });

  it("sem histórico, conta 100% a partir do dia da conclusão", () => {
    const pronta = { ...t, executado: 100, concluida_em: "2024-11-09" };
    expect(executadoEm(pronta, [], "2024-11-08", "2024-11-20")).toBe(0);
    expect(executadoEm(pronta, [], "2024-11-09", "2024-11-20")).toBe(100);
  });

  it("concluído, atrasado, alerta (abaixo do previsto) e em dia", () => {
    expect(statusDaTarefa({ ...t, executado: 100 }, "2024-12-01")).toBe("concluido");
    expect(statusDaTarefa({ ...t, executado: 90 }, "2024-11-11")).toBe("atrasado");
    // em 06/11 o previsto até ontem é 50%
    expect(statusDaTarefa({ ...t, executado: 17 }, "2024-11-06")).toBe("alerta");
    expect(statusDaTarefa({ ...t, executado: 50 }, "2024-11-06")).toBe("em_dia");
    // começa hoje: ainda não está em alerta
    expect(statusDaTarefa({ ...t, executado: 0 }, "2024-11-01")).toBe("em_dia");
    expect(statusDaTarefa({ ...t, executado: 0 }, "2024-10-20")).toBe("em_dia");
  });
});

describe("indicadores ponderados pela duração", () => {
  // A: 10 dias, concluída; B: 30 dias, 0% (começa depois de hoje)
  const ts = [
    tarefa("A", "2024-11-01", "2024-11-10", 100),
    tarefa("B", "2024-11-11", "2024-12-10", 0),
  ];
  it("acumulado, IDP e contagem de status", () => {
    const i = indicadores(ts, [], "2024-11-10");
    expect(i.previsto).toBeCloseTo(25); // 10 de 40 dias
    expect(i.executado).toBeCloseTo(25);
    expect(i.idp).toBeCloseTo(1);
    expect(contarStatus(ts, "2024-11-10")).toEqual({
      em_dia: 1,
      concluido: 1,
      alerta: 0,
      atrasado: 0,
    });
  });

  it("peso informado substitui a duração", () => {
    const comPeso = [
      tarefa("A", "2024-11-01", "2024-11-10", 100, { peso: 3 }),
      tarefa("B", "2024-11-11", "2024-12-10", 0, { peso: 1 }),
    ];
    expect(indicadores(comPeso, [], "2024-11-10").executado).toBeCloseTo(75);
  });

  it("executado da semana usa o histórico do começo da semana", () => {
    const av: Avanco[] = [{ tarefa_id: "A", data: "2024-11-03", executado: 30 }];
    // semana de 04/11 a 10/11: A foi de 30% para 100% → 70% de 10/40 = 17,5% da obra
    const i = indicadores(ts, av, "2024-11-10");
    expect(i.semana.executado).toBeCloseTo(17.5);
  });

  it("por agrupador e por pacote", () => {
    const g = porGrupo(
      [...ts, tarefa("C", "2024-11-01", "2024-11-05", 50, { agrupador: "" })],
      "agrupador",
      "2024-11-10",
    );
    expect(g.map((x) => x.grupo)).toEqual(["Sem agrupador", "Fundação"]);
    expect(g[0]!.status.atrasado).toBe(1);
    expect(g[1]!.total).toBe(2);
  });
});

describe("PPC e causas de não cumprimento", () => {
  const ts = [
    tarefa("ok", "2024-11-01", "2024-11-06", 100, { concluida_em: "2024-11-06" }),
    tarefa("tarde", "2024-11-01", "2024-11-07", 100, { concluida_em: "2024-11-12" }),
    tarefa("nao", "2024-11-01", "2024-11-08", 40, { causa_nao_cumprimento: "Material" }),
    tarefa("semcausa", "2024-11-01", "2024-11-05", 0),
    tarefa("futura", "2024-11-20", "2024-11-25", 0),
  ];
  it("PPC = concluídas até o fim da semana / programadas para terminar nela", () => {
    const s = ppcSemanal(ts, "2024-11-13", 2);
    expect(s.map((x) => x.inicio)).toEqual(["2024-11-04", "2024-11-11"]);
    expect(s[0]).toMatchObject({ planejadas: 4, cumpridas: 1, ppc: 25 });
    expect(s[1]).toMatchObject({ planejadas: 0, ppc: null });
  });

  it("causas: só o que venceu sem ser concluído no prazo", () => {
    expect(causasNaoCumprimento(ts, "2024-11-13")).toEqual([
      { causa: SEM_CAUSA, qtd: 2 }, // "tarde" (concluída depois do término) e "semcausa"
      { causa: "Material", qtd: 1 },
    ]);
  });
});

describe("restrições", () => {
  const rs = [
    restricao("r1", "t1"),
    restricao("r2", "t1", { data_limite: "2024-12-01", tipo: "material" }),
    restricao("r3", "t2", { concluida_em: "2024-10-30" }),
    restricao("r4", "t3", { data_limite: null, tipo: "xyz" }),
  ];
  it("status: concluída, atrasada (prazo vencido) ou aberta", () => {
    expect(rs.map((r) => statusDaRestricao(r, "2024-11-05"))).toEqual([
      "atrasada",
      "aberta",
      "concluida",
      "aberta",
    ]);
  });
  it("resumo por status e por tipo (só as pendentes)", () => {
    const r = resumoRestricoes(rs, "2024-11-05");
    expect(r.status).toEqual({ aberta: 2, atrasada: 1, concluida: 1 });
    expect(r.pendentes).toBe(3);
    expect(r.porTipo).toEqual([
      { tipo: "Projeto", qtd: 1 },
      { tipo: "Material", qtd: 1 },
      { tipo: "Outro", qtd: 1 },
    ]);
  });
  it("tarefas não concluídas com restrição pendente", () => {
    const ts = [
      tarefa("t1", "2024-11-10", "2024-11-12"),
      tarefa("t2", "2024-11-10", "2024-11-12"),
      tarefa("t3", "2024-11-01", "2024-11-02", 100),
    ];
    expect(tarefasComRestricao(ts, rs, "2024-11-05").map((t) => t.id)).toEqual(["t1"]);
  });
});

describe("curva S", () => {
  it("previsto acumulado por mês e real só até o mês atual", () => {
    const ts = [
      tarefa("A", "2024-10-01", "2024-10-31", 100),
      tarefa("B", "2024-11-01", "2024-12-31", 20),
    ];
    const av: Avanco[] = [{ tarefa_id: "A", data: "2024-10-31", executado: 100 }];
    const c = curvaS(ts, av, "2024-11-15");
    expect(c.map((p) => p.mes)).toEqual(["2024-10-01", "2024-11-01", "2024-12-01"]);
    expect(c[0]!.previsto).toBeCloseTo((31 / 92) * 100);
    expect(c[0]!.real).toBeCloseTo((31 / 92) * 100);
    expect(c[2]!.previsto).toBeCloseTo(100);
    expect(c[2]!.real).toBeNull();
    expect(curvaS([], [], "2024-11-15")).toEqual([]);
  });
});

describe("lista, formulário e avanço", () => {
  const ts = [
    tarefa("1", "2024-11-04", "2024-11-06", 0, { nome: "Escavação SS1" }),
    tarefa("2", "2024-11-20", "2024-11-25", 0, { nome: "Estacas", agrupador: "Estrutura" }),
    tarefa("3", "2024-10-01", "2024-10-05", 100, { nome: "Limpeza" }),
  ];
  it("filtra por período, status, agrupador e busca sem acento", () => {
    const hoje = "2024-11-05";
    expect(filtrarTarefas(ts, { periodo: "semana" }, hoje).map((t) => t.id)).toEqual(["1"]);
    expect(filtrarTarefas(ts, { periodo: "proximas" }, hoje).map((t) => t.id)).toEqual(["1", "2"]);
    expect(filtrarTarefas(ts, { status: "concluido" }, hoje).map((t) => t.id)).toEqual(["3"]);
    expect(filtrarTarefas(ts, { agrupador: "Estrutura" }, hoje).map((t) => t.id)).toEqual(["2"]);
    expect(filtrarTarefas(ts, { q: "escavacao" }, hoje).map((t) => t.id)).toEqual(["1"]);
  });

  it("valida a tarefa", () => {
    const ok = {
      agrupador: "",
      pacote: "",
      nome: "X",
      inicio: "2024-11-01",
      termino: "2024-11-02",
      peso: null,
      localId: null,
      empreiteiroId: null,
      observacao: "",
    };
    expect(validarTarefa(ok)).toBeNull();
    expect(validarTarefa({ ...ok, nome: " " })).toMatch(/nome/);
    expect(validarTarefa({ ...ok, termino: "2024-10-01" })).toMatch(/término/);
    expect(validarTarefa({ ...ok, inicio: "" })).toMatch(/datas/);
    expect(validarTarefa({ ...ok, peso: 0 })).toMatch(/peso/);
  });

  it("avanço limita 0–100 e marca o dia da conclusão", () => {
    expect(aplicarAvanco({ executado: 0, concluida_em: null }, 130, "2024-11-05")).toEqual({
      executado: 100,
      concluida_em: "2024-11-05",
    });
    expect(
      aplicarAvanco({ executado: 100, concluida_em: "2024-11-01" }, 100, "2024-11-05"),
    ).toEqual({ executado: 100, concluida_em: "2024-11-01" });
    expect(aplicarAvanco({ executado: 100, concluida_em: "2024-11-01" }, 80, "2024-11-05")).toEqual(
      { executado: 80, concluida_em: null },
    );
    expect(aplicarAvanco({ executado: 10, concluida_em: null }, -5, "2024-11-05")).toEqual({
      executado: 0,
      concluida_em: null,
    });
  });
});
