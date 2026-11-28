import { describe, expect, it } from "vitest";
import {
  alertaFvs,
  atividadesComFvs,
  fvsPorTarefa,
  modelosDaAtividade,
  ordenarParaTarefa,
  situacaoFvs,
} from "@/lib/fvs-planejamento";

const modelo = (
  id: string,
  empresa_id: string | null,
  codigos: string[],
  extra: { ativo?: boolean; atual?: boolean } = {},
) => ({
  id,
  empresa_id,
  nome: id,
  ativo: extra.ativo ?? true,
  atual: extra.atual ?? true,
  codigos_sequencia: codigos,
});
const modelos = [
  modelo("Contrapiso padrão", null, ["ap.contrapiso-seco", "sac.contrapiso"]),
  modelo("Contrapiso da empresa", "emp", ["ap.contrapiso-seco"]),
  modelo("Contrapiso antigo", "emp", ["ap.contrapiso-seco"], { ativo: false }),
  modelo("Pintura", null, ["ap.pintura-2"]),
  modelo("Sem atividade", "emp", []),
];

describe("modelos recomendados para a atividade", () => {
  it("só ativos e atuais, os da empresa antes dos padrão", () => {
    expect(modelosDaAtividade(modelos, "ap.contrapiso-seco").map((m) => m.id)).toEqual([
      "Contrapiso da empresa",
      "Contrapiso padrão",
    ]);
    expect(modelosDaAtividade(modelos, "")).toEqual([]);
  });
  it("separa recomendados dos outros", () => {
    const g = ordenarParaTarefa(modelos, "ap.pintura-2");
    expect(g.recomendados.map((m) => m.id)).toEqual(["Pintura"]);
    expect(g.outros).toHaveLength(4);
  });
  it("atividades que têm FVS", () => {
    expect([...atividadesComFvs(modelos)].sort()).toEqual([
      "ap.contrapiso-seco",
      "ap.pintura-2",
      "sac.contrapiso",
    ]);
  });
});

describe("situação da FVS da tarefa", () => {
  const f = (
    status: "rascunho" | "concluida" | "cancelada",
    nc: number,
    criadaEm: string,
    tarefaId: string | null = "t1",
  ) => ({ status, nc, criadaEm, tarefaId });
  it("vale a mais recente que não foi cancelada", () => {
    expect(situacaoFvs([])).toBe("sem_fvs");
    expect(situacaoFvs([f("rascunho", 0, "2026-01-01")])).toBe("em_andamento");
    expect(situacaoFvs([f("concluida", 2, "2026-01-01")])).toBe("com_nc");
    expect(situacaoFvs([f("concluida", 2, "2026-01-01"), f("concluida", 0, "2026-01-05")])).toBe(
      "aprovada",
    );
    expect(situacaoFvs([f("concluida", 0, "2026-01-01"), f("cancelada", 0, "2026-01-09")])).toBe(
      "aprovada",
    );
  });
  it("agrupa por tarefa", () => {
    const m = fvsPorTarefa([
      f("rascunho", 0, "a", "t1"),
      f("rascunho", 0, "b", "t2"),
      f("rascunho", 0, "c", "t1"),
      f("rascunho", 0, "d", null),
    ]);
    expect(m.get("t1")).toHaveLength(2);
    expect(m.size).toBe(2);
  });
  it("alerta quando a tarefa está 100% sem FVS aprovada", () => {
    expect(alertaFvs({ executado: 80 }, "sem_fvs", true)).toBeNull();
    expect(alertaFvs({ executado: 100 }, "aprovada", true)).toBeNull();
    expect(alertaFvs({ executado: 100 }, "sem_fvs", false)).toBeNull();
    expect(alertaFvs({ executado: 100 }, "sem_fvs", true)).toMatch(/sem FVS/);
    expect(alertaFvs({ executado: 100 }, "com_nc", true)).toMatch(/não conformidade/);
    expect(alertaFvs({ executado: 100 }, "em_andamento", false)).toMatch(/ainda não/);
  });
});
