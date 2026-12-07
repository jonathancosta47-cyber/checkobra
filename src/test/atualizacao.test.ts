import { describe, expect, it } from "vitest";
import { ehErroDeVersao, podeRecarregar } from "@/lib/atualizacao";

describe("erro de versão antiga (chunk que não existe mais)", () => {
  it("reconhece as mensagens dos navegadores", () => {
    expect(
      ehErroDeVersao(
        new TypeError("Failed to fetch dynamically imported module: https://x/assets/a-1.js"),
      ),
    ).toBe(true);
    expect(ehErroDeVersao(new TypeError("Importing a module script failed."))).toBe(true);
    expect(ehErroDeVersao(new Error("error loading dynamically imported module"))).toBe(true);
    expect(ehErroDeVersao(new Error("Unable to preload CSS for /assets/x.css"))).toBe(true);
    expect(ehErroDeVersao({ message: "'text/html' is not a valid JavaScript MIME type." })).toBe(
      true,
    );
    expect(ehErroDeVersao(new Error("Não foi possível carregar os chamados"))).toBe(false);
    expect(ehErroDeVersao(null)).toBe(false);
  });
  it("não recarrega em loop", () => {
    expect(podeRecarregar(null, 1_000_000)).toBe(true);
    expect(podeRecarregar(1_000_000, 1_005_000)).toBe(false);
    expect(podeRecarregar(1_000_000, 1_020_000)).toBe(true);
  });
});
