// @vitest-environment node
import { describe, expect, it } from "vitest";
import { compactar, descompactar, estaCompactado } from "@/lib/bim-compactacao";

describe("compactação do IFC", () => {
  it("ida e volta idêntica e bem menor (IFC é texto repetitivo)", async () => {
    const linhas = Array.from(
      { length: 20000 },
      (_, k) => `#${k}=IFCCARTESIANPOINT((${k}.,${k * 2}.,0.));`,
    ).join("\n");
    const original = new TextEncoder().encode(
      `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${linhas}\nENDSEC;\nEND-ISO-10303-21;\n`,
    );
    const gz = await compactar(new Blob([original]));
    expect(gz.size).toBeLessThan(original.length * 0.25);
    const volta = await descompactar(gz);
    expect(volta.length).toBe(original.length);
    expect(Buffer.from(volta).equals(Buffer.from(original))).toBe(true);
  });
  it("reconhece o arquivo compactado pelo caminho", () => {
    expect(estaCompactado("e/emp/m/modelo.ifc.gz")).toBe(true);
    expect(estaCompactado("e/emp/m/modelo.ifc")).toBe(false);
    expect(estaCompactado(null)).toBe(false);
  });
});
