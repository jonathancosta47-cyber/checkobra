import { describe, expect, it } from "vitest";
import {
  alternar,
  emLotes,
  LOTE_EXCLUSAO,
  resumoExclusao,
  selecionarFiltradas,
  textoDoResumo,
  todasMarcadas,
} from "@/lib/exclusao-tarefas";

describe("seleção", () => {
  it("marca e desmarca uma", () => {
    const s = alternar(new Set(), "a");
    expect([...s]).toEqual(["a"]);
    expect([...alternar(s, "a")]).toEqual([]);
  });
  it("todas as filtradas somam às marcadas; de novo, desmarca só as filtradas", () => {
    const antes = new Set(["x"]);
    const s = selecionarFiltradas(antes, ["a", "b"]);
    expect([...s].sort()).toEqual(["a", "b", "x"]);
    expect(todasMarcadas(s, ["a", "b"])).toBe(true);
    expect([...selecionarFiltradas(s, ["a", "b"])]).toEqual(["x"]);
    expect([...selecionarFiltradas(new Set(), [])]).toEqual([]);
    expect(todasMarcadas(new Set(), [])).toBe(false);
  });
  it("limpar é um conjunto vazio; selecionar todas sem filtro marca a lista inteira", () => {
    const todas = Array.from({ length: 450 }, (_, k) => `t${k}`);
    expect(selecionarFiltradas(new Set(), todas).size).toBe(450);
  });
});

describe("lotes", () => {
  it("no máximo 200 ids por chamada, na ordem", () => {
    const ids = Array.from({ length: 450 }, (_, k) => k);
    const l = emLotes(ids);
    expect(LOTE_EXCLUSAO).toBe(200);
    expect(l.map((x) => x.length)).toEqual([200, 200, 50]);
    expect(l.flat()).toEqual(ids);
    expect(emLotes([])).toEqual([]);
    expect(emLotes([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(() => emLotes([1], 0)).toThrow();
  });
});

describe("resumo", () => {
  it("conta avanços e restrições das tarefas escolhidas e explica as FVS", () => {
    const r = resumoExclusao(
      new Set(["a", "b"]),
      [{ tarefa_id: "a" }, { tarefa_id: "a" }, { tarefa_id: "c" }],
      [{ tarefa_id: "b" }],
      3,
    );
    expect(r).toEqual({ tarefas: 2, avancos: 2, restricoes: 1, fvs: 3 });
    expect(textoDoResumo(r)).toEqual([
      "2 tarefas serão excluídas, sem como desfazer.",
      "Vão junto 2 registros de avanço e 1 restrição.",
      "3 FVS ligadas continuam, mas perdem a ligação com a tarefa.",
    ]);
    expect(textoDoResumo({ tarefas: 1, avancos: 0, restricoes: 0, fvs: 1 })).toEqual([
      "1 tarefa será excluída, sem como desfazer.",
      "1 FVS ligada continua, mas perde a ligação com a tarefa.",
    ]);
  });
});
