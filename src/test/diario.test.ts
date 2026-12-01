import { describe, expect, it } from "vitest";
import dia from "./fixtures/open-meteo-dia.json";
import { lerDiaObservado } from "@/lib/clima";
import {
  aplicarAutomatico,
  avancosParaLancar,
  climaVazio,
  copiarEfetivo,
  diaDaSemana,
  diaImpraticavel,
  diasCorridos,
  editarTurno,
  estadoDosDias,
  faltaParaFechar,
  lerClima,
  sugerirPraticavel,
  tarefasDoDia,
  totaisEfetivo,
} from "@/lib/diario";

const auto = lerDiaObservado(dia, "2026-12-07")!;

describe("clima do RDO", () => {
  it("o automático preenche os turnos; o que a pessoa alterou é mantido", () => {
    const c = aplicarAutomatico(climaVazio(), auto, "2026-12-07T15:00:00Z");
    expect(c.turnos.map((t) => [t.turno, t.condicao, t.chuva, t.praticavel, t.alterado])).toEqual([
      ["manha", 3, 0.4, true, false],
      ["tarde", 61, 12.8, false, false],
      ["noite", 61, 1.5, true, false],
    ]);
    expect(diaImpraticavel(c)).toBe(true);
    const ed = editarTurno(c, "tarde", { praticavel: true });
    expect(ed.turnos[1]).toMatchObject({ praticavel: true, alterado: true });
    // voltar ao valor automático tira a marca de alterado
    expect(editarTurno(ed, "tarde", { praticavel: false }).turnos[1]!.alterado).toBe(false);
    // atualizar o clima de novo não passa por cima do turno alterado
    const de_novo = aplicarAutomatico(ed, auto, "2026-12-07T16:00:00Z");
    expect(de_novo.turnos[1]).toMatchObject({ praticavel: true, alterado: true });
    expect(de_novo.obtido_em).toBe("2026-12-07T16:00:00Z");
  });
  it("lê o jsonb do banco tolerante a faltas; sugestão para turno digitado", () => {
    expect(lerClima(null).turnos).toHaveLength(3);
    expect(
      lerClima({ confirmado: true, turnos: [{ turno: "noite", praticavel: false }] }).turnos[2]!
        .praticavel,
    ).toBe(false);
    expect(sugerirPraticavel(6, 61)).toBe(false);
    expect(sugerirPraticavel(0, 95)).toBe(false);
    expect(sugerirPraticavel(null, 3)).toBe(true);
  });
});

describe("efetivo", () => {
  const linhas = [
    {
      origem: "propria" as const,
      empreiteiro_id: null,
      funcao: "Encarregado",
      quantidade: 1,
      horas: 8,
    },
    {
      origem: "empreiteiro" as const,
      empreiteiro_id: "e1",
      funcao: "Pedreiro",
      quantidade: 4,
      horas: 8,
    },
    {
      origem: "empreiteiro" as const,
      empreiteiro_id: "e1",
      funcao: "Servente",
      quantidade: 3,
      horas: null,
    },
    {
      origem: "empreiteiro" as const,
      empreiteiro_id: "e2",
      funcao: "Pedreiro",
      quantidade: 2,
      horas: 9,
    },
  ];
  it("totais por origem, empreiteiro e função; homens-hora", () => {
    const t = totaisEfetivo(linhas, (id) => (id === "e1" ? "Alvenarias Silva" : "Reboco Ltda"));
    expect(t).toMatchObject({ total: 10, propria: 1, terceiros: 9, homensHora: 8 + 32 + 18 });
    expect(t.porEmpreiteiro).toEqual([
      ["Alvenarias Silva", 7],
      ["Reboco Ltda", 2],
    ]);
    expect(t.porFuncao).toContainEqual(["Pedreiro", 6]);
  });
  it("copiar do dia anterior leva só os campos", () => {
    expect(copiarEfetivo([{ ...linhas[1]!, id: "x" } as never])).toEqual([linhas[1]]);
  });
});

describe("atividades e avanços", () => {
  const t = (
    id: string,
    inicio: string,
    termino: string,
    executado = 0,
    concluida_em: string | null = null,
    codigo = "",
  ) => ({
    id,
    nome: id,
    inicio,
    termino,
    executado,
    codigo_sequencia: codigo,
    local_id: null,
    empreiteiro_id: null,
    concluida_em,
  });
  it("previstas para o dia, sem as concluídas antes, na ordem do sequenciamento", () => {
    const lista = [
      t("alv", "2026-12-01", "2026-12-10", 30, null, "ap.alvenaria"),
      t("est", "2026-12-05", "2026-12-08", 0, null, "ap.estrutura"),
      t("fora", "2026-12-08", "2026-12-09"),
      t("feita", "2026-12-01", "2026-12-10", 100, "2026-12-04"),
      t("avulsa", "2026-12-07", "2026-12-07"),
    ];
    expect(tarefasDoDia(lista, "2026-12-07").map((x) => x.id)).toEqual(["est", "alv", "avulsa"]);
  });
  it("avanço a lançar: atual + o do dia, até 100; só executadas e com avanço", () => {
    const tarefas = [t("a", "", "", 30), t("b", "", "", 95), t("c", "", "", 10)];
    expect(
      avancosParaLancar(
        [
          { tarefa_id: "a", executou: true, avanco_no_dia: 15 },
          { tarefa_id: "b", executou: true, avanco_no_dia: 10 },
          { tarefa_id: "c", executou: false, avanco_no_dia: 20 },
          { tarefa_id: null, executou: true, avanco_no_dia: 50 },
          { tarefa_id: "a", executou: true, avanco_no_dia: 5 },
        ],
        tarefas,
      ),
    ).toEqual([
      { tarefa_id: "a", nome: "a", antes: 30, depois: 50 },
      { tarefa_id: "b", nome: "b", antes: 95, depois: 100 },
    ]);
  });
});

describe("fechar, calendário e cabeçalho", () => {
  it("o mínimo para fechar: clima confirmado e efetivo (ou justificativa)", () => {
    expect(
      faltaParaFechar({ clima: climaVazio(), efetivo: 0, justificativaSemEfetivo: "" }),
    ).toHaveLength(2);
    expect(
      faltaParaFechar({
        clima: { ...climaVazio(), confirmado: true },
        efetivo: 3,
        justificativaSemEfetivo: "",
      }),
    ).toEqual([]);
    expect(
      faltaParaFechar({
        clima: { ...climaVazio(), confirmado: true },
        efetivo: 0,
        justificativaSemEfetivo: "Chuva forte o dia todo",
      }),
    ).toEqual([]);
  });
  it("estado de cada dia, ícone e impraticável", () => {
    const m = estadoDosDias([
      { data: "2026-12-07", status: "fechado", clima: aplicarAutomatico(climaVazio(), auto, "x") },
      { data: "2026-12-08", status: "rascunho", clima: {} },
    ]);
    expect(m.get("2026-12-07")).toEqual({ estado: "fechado", impraticavel: true, condicao: 61 });
    expect(m.get("2026-12-08")).toEqual({
      estado: "rascunho",
      impraticavel: false,
      condicao: null,
    });
  });
  it("dias corridos desde o início da obra e dia da semana", () => {
    expect(diasCorridos("2026-12-01", "2026-12-01")).toBe(1);
    expect(diasCorridos("2026-11-01", "2026-12-07")).toBe(37);
    expect(diasCorridos(null, "2026-12-07")).toBeNull();
    expect(diaDaSemana("2026-12-07")).toBe("segunda-feira");
  });
});
