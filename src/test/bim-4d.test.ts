import { describe, expect, it } from "vitest";
import type { Tarefa } from "@/lib/last-planner";
import {
  chamadosPorPavimento,
  coresAt,
  coresFvs,
  coresLastPlanner,
  coresOrcamento,
  ESCALA_ORCAMENTO,
  COR_SEM_VALOR,
  pavimentoDoLocal,
  semanasDoPlano,
  situacaoDasFvs,
  situacaoDasTarefas,
  tarefasDoElemento,
  type Contexto4d,
  type ElementoBim,
} from "@/lib/bim-4d";

const t = (
  id: string,
  local: string,
  codigo: string,
  inicio: string,
  termino: string,
  executado = 0,
  concluida_em: string | null = null,
): Tarefa => ({
  id,
  empreendimento_id: "e",
  local_id: local,
  empreiteiro_id: null,
  agrupador: "",
  pacote: "",
  nome: id,
  inicio,
  termino,
  peso: null,
  executado,
  concluida_em,
  causa_nao_cumprimento: "",
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
  codigo_sequencia: codigo,
  observacao: "",
});

const locais = [
  { id: "torre", pai_id: null, tipo: "torre" },
  { id: "p1", pai_id: "torre", tipo: "pavimento" },
  { id: "p2", pai_id: "torre", tipo: "pavimento" },
  { id: "ap101", pai_id: "p1", tipo: "unidade" },
];
const pavimentoDe = pavimentoDoLocal(locais);
const el = (
  localId: number,
  pav: string | null,
  atv: string | null,
  globalId = `g${localId}`,
): ElementoBim => ({ localId, globalId, atividade: atv, pavimento: pav });

describe("pavimento do local", () => {
  it("unidade conta no pavimento; torre não tem pavimento", () => {
    expect(pavimentoDe("ap101")).toBe("p1");
    expect(pavimentoDe("p2")).toBe("p2");
    expect(pavimentoDe("torre")).toBeNull();
    expect(pavimentoDe(null)).toBeNull();
  });
});

describe("Last Planner 4D", () => {
  const hoje = "2026-12-10";
  it("situação real: concluído, atrasado, em andamento, não iniciado", () => {
    expect(
      situacaoDasTarefas(
        [t("a", "p1", "x", "2026-12-01", "2026-12-05", 100, "2026-12-05")],
        [],
        hoje,
        hoje,
        "real",
      ),
    ).toBe("concluido");
    expect(
      situacaoDasTarefas(
        [t("a", "p1", "x", "2026-12-01", "2026-12-05", 60)],
        [],
        hoje,
        hoje,
        "real",
      ),
    ).toBe("atrasado");
    expect(
      situacaoDasTarefas(
        [t("a", "p1", "x", "2026-12-08", "2026-12-20", 20)],
        [],
        hoje,
        hoje,
        "real",
      ),
    ).toBe("andamento");
    expect(
      situacaoDasTarefas(
        [t("a", "p1", "x", "2026-12-08", "2026-12-20", 0)],
        [],
        hoje,
        hoje,
        "real",
      ),
    ).toBe("atrasado");
    expect(
      situacaoDasTarefas([t("a", "p1", "x", "2026-12-15", "2026-12-20")], [], hoje, hoje, "real"),
    ).toBe("nao_iniciado");
    expect(situacaoDasTarefas([], [], hoje, hoje, "real")).toBe("sem_tarefa");
  });
  it("linha do tempo: real pelos avanços até a data; planejado pelas datas", () => {
    const tarefa = t("a", "p1", "x", "2026-12-01", "2026-12-08", 100, "2026-12-08");
    const avancos = [
      { tarefa_id: "a", data: "2026-12-03", executado: 30 },
      { tarefa_id: "a", data: "2026-12-08", executado: 100 },
    ];
    expect(situacaoDasTarefas([tarefa], avancos, "2026-12-02", hoje, "real")).toBe("atrasado"); // devia ter começado
    expect(situacaoDasTarefas([tarefa], avancos, "2026-12-04", hoje, "real")).toBe("andamento");
    expect(situacaoDasTarefas([tarefa], avancos, "2026-12-08", hoje, "real")).toBe("concluido");
    expect(situacaoDasTarefas([tarefa], avancos, "2026-11-30", hoje, "planejado")).toBe(
      "nao_iniciado",
    );
    expect(situacaoDasTarefas([tarefa], avancos, "2026-12-04", hoje, "planejado")).toBe(
      "andamento",
    );
    expect(situacaoDasTarefas([tarefa], avancos, "2026-12-09", hoje, "planejado")).toBe(
      "concluido",
    );
  });
  it("tarefas do elemento: pavimento (inclui unidades) + atividade; vínculo manual tem prioridade", () => {
    const tarefas = [
      t("alv-p1", "ap101", "ap.alvenaria", "2026-12-01", "2026-12-05", 100, "2026-12-05"),
      t("alv-p2", "p2", "ap.alvenaria", "2026-12-01", "2026-12-20", 0),
      t("est-p1", "p1", "ap.estrutura", "2026-11-01", "2026-11-10", 100, "2026-11-10"),
    ];
    const ctx: Contexto4d = {
      tarefas,
      avancos: [],
      pavimentoDe,
      vinculos: [{ global_id: "manual", tipo: "tarefa", ref_id: "alv-p2" }],
    };
    expect(tarefasDoElemento(el(1, "p1", "ap.alvenaria"), ctx).map((x) => x.id)).toEqual([
      "alv-p1",
    ]);
    expect(tarefasDoElemento(el(2, "p1", "ap.alvenaria", "manual"), ctx).map((x) => x.id)).toEqual([
      "alv-p2",
    ]);
    const cores = coresLastPlanner(
      [
        el(1, "p1", "ap.alvenaria"),
        el(2, "p2", "ap.alvenaria"),
        el(3, "p1", "ap.estrutura"),
        el(4, null, "ap.alvenaria"),
        el(5, "p1", "ap.alvenaria", "manual"),
      ],
      ctx,
      hoje,
      hoje,
      "real",
    );
    expect(Object.fromEntries(cores)).toEqual({
      concluido: [1, 3],
      atrasado: [2, 5],
      sem_tarefa: [4],
    });
  });
  it("semanas do plano (segundas-feiras)", () => {
    expect(semanasDoPlano([t("a", "p1", "x", "2026-12-02", "2026-12-17")], "2026-12-10")).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    expect(semanasDoPlano([], "2026-12-10")).toEqual(["2026-12-07"]);
  });
});

describe("FVS, AT e orçamento", () => {
  it("situação das FVS e por pavimento + atividade (pelo modelo ou pela tarefa)", () => {
    expect(situacaoDasFvs([])).toBe("sem_fvs");
    expect(
      situacaoDasFvs([{ id: "1", localId: "p1", status: "concluida", nc: 0, codigos: [] }]),
    ).toBe("aprovada");
    expect(
      situacaoDasFvs([{ id: "1", localId: "p1", status: "concluida", nc: 2, codigos: [] }]),
    ).toBe("nc");
    expect(
      situacaoDasFvs([{ id: "1", localId: "p1", status: "rascunho", nc: 0, codigos: [] }]),
    ).toBe("andamento");
    const ctx: Contexto4d = {
      tarefas: [t("tc", "p2", "ap.contrapiso-seco", "2026-12-01", "2026-12-02")],
      avancos: [],
      pavimentoDe,
      vinculos: [],
    };
    const fvs = [
      { id: "f1", localId: "ap101", status: "concluida", nc: 0, codigos: ["ap.alvenaria"] },
      { id: "f2", localId: "p2", status: "concluida", nc: 1, codigos: [], tarefaId: "tc" },
    ];
    const cores = coresFvs(
      [el(1, "p1", "ap.alvenaria"), el(2, "p2", "ap.contrapiso-seco"), el(3, "p2", "ap.alvenaria")],
      fvs,
      ctx,
    );
    expect(Object.fromEntries(cores)).toEqual({ aprovada: [1], nc: [2], sem_fvs: [3] });
  });
  it("AT: abertos por pavimento e reincidência no mesmo sistema", () => {
    const chamados = [
      { id: "c1", local_id: "ap101", sistema_id: "hid", aberto: true },
      { id: "c2", local_id: "p1", sistema_id: "hid", aberto: false },
      { id: "c3", local_id: "p2", sistema_id: "ele", aberto: true },
    ];
    expect(chamadosPorPavimento(chamados, pavimentoDe).get("p1")).toEqual({
      abertos: 1,
      reincidente: true,
    });
    const ctx: Contexto4d = { tarefas: [], avancos: [], pavimentoDe, vinculos: [] };
    const cores = coresAt([el(1, "p1", null), el(2, "p2", null), el(3, null, null)], chamados, ctx);
    expect(Object.fromEntries(cores)).toEqual({ reincidente: [1], poucos: [2], sem_chamado: [3] });
  });
  it("orçamento: 5 faixas de uma cor pelo valor da atividade; sem valor em cinza", () => {
    const valores = new Map<string, bigint>([
      ["a", 100n],
      ["b", 200n],
      ["c", 300n],
      ["d", 400n],
      ["e", 50_000n],
    ]);
    const cores = coresOrcamento(
      [el(1, "p1", "a"), el(2, "p1", "e"), el(3, "p1", "z"), el(4, "p1", null)],
      valores,
    );
    expect(cores.get(ESCALA_ORCAMENTO[0]!)).toEqual([1]);
    expect(cores.get(ESCALA_ORCAMENTO[4]!)).toEqual([2]);
    expect(cores.get(COR_SEM_VALOR)).toEqual([3, 4]);
  });
});
