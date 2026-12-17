import { describe, expect, it } from "vitest";
import { resultadoExclusao } from "@/lib/selecao";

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
