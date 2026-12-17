import { describe, expect, it } from "vitest";
import { recorteQuadrado } from "@/lib/imagens";

describe("recorteQuadrado", () => {
  it("foto deitada: corta as laterais, mantém a altura", () => {
    expect(recorteQuadrado(4000, 3000)).toEqual({ sx: 500, sy: 0, lado: 3000 });
  });
  it("foto em pé: corta em cima e embaixo, mantém a largura", () => {
    expect(recorteQuadrado(3000, 4000)).toEqual({ sx: 0, sy: 500, lado: 3000 });
  });
  it("já quadrada: não corta", () => {
    expect(recorteQuadrado(1200, 1200)).toEqual({ sx: 0, sy: 0, lado: 1200 });
  });
});
