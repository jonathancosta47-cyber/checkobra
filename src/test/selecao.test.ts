import { describe, expect, it } from "vitest";
import {
  intervaloSelecao,
  resultadoExclusao,
  retanguloDoLaco,
  retangulosCruzam,
} from "@/lib/selecao";

describe("resultadoExclusao", () => {
  it("tudo apagado", () => {
    expect(resultadoExclusao(1, 1)).toEqual({ erro: "", mensagem: "Excluído." });
    expect(resultadoExclusao(3, 3)).toEqual({ erro: "", mensagem: "3 itens excluídos." });
  });
  it("parte ou nada apagado vira erro explicado", () => {
    expect(resultadoExclusao(3, 2).erro).toBe(
      "2 excluídos; 1 item não foi excluído (sem permissão ou já apagado).",
    );
    expect(resultadoExclusao(2, 0).erro).toBe(
      "2 itens não foram excluídos (sem permissão ou já apagados).",
    );
  });
});

describe("seleção em bloco", () => {
  const ordem = ["a", "b", "c", "d", "e"];
  it("Shift + clique marca o intervalo nos dois sentidos", () => {
    expect(intervaloSelecao(ordem, "b", "d")).toEqual(["b", "c", "d"]);
    expect(intervaloSelecao(ordem, "d", "a")).toEqual(["a", "b", "c", "d"]);
    expect(intervaloSelecao(ordem, null, "c")).toEqual(["c"]);
    expect(intervaloSelecao(ordem, "sumiu", "c")).toEqual(["c"]);
    expect(intervaloSelecao(ordem, "a", "fora")).toEqual([]);
  });
  it("laço: normaliza o retângulo e confere quem ele toca", () => {
    const laco = retanguloDoLaco(100, 100, 10, 20);
    expect(laco).toEqual({ left: 10, top: 20, right: 100, bottom: 100 });
    expect(retangulosCruzam(laco, { left: 90, top: 90, right: 150, bottom: 150 })).toBe(true);
    expect(retangulosCruzam(laco, { left: 101, top: 0, right: 150, bottom: 50 })).toBe(false);
  });
});
