import { describe, expect, it } from "vitest";
import {
  aplicarBdi,
  centavos,
  dividir,
  multiplicar,
  paraInteiro,
  percentual,
  qtd7,
  quantidade,
  reais,
} from "@/lib/moeda";

describe("conversão sem erro de ponto flutuante", () => {
  it("centavos arredondando meio para cima pelo texto decimal", () => {
    expect(centavos(1.005)).toBe(101n); // em float 1.005 é 1.00499999…
    expect(centavos("1,005")).toBe(101n);
    expect(centavos(0.1 + 0.2)).toBe(30n);
    expect(centavos(1234.564)).toBe(123456n);
    expect(centavos(-2.345)).toBe(-235n);
    expect(centavos(null)).toBe(0n);
    expect(centavos("abc")).toBe(0n);
  });
  it("quantidades com 7 casas", () => {
    expect(qtd7(8.12345675)).toBe(81234568n);
    expect(qtd7(0.0000001)).toBe(1n); // 1e-7 sem notação científica
    expect(qtd7("12")).toBe(120000000n);
    expect(paraInteiro("25,5432", 4)).toBe(255432n);
  });
  it("divisão arredondada", () => {
    expect(dividir(5n, 2n)).toBe(3n);
    expect(dividir(-5n, 2n)).toBe(-3n);
    expect(dividir(4n, 3n)).toBe(1n);
    expect(dividir(1n, 0n)).toBe(0n);
  });
});

describe("cálculos de orçamento", () => {
  it("quantidade × custo unitário arredondado a centavos", () => {
    // 3,3333333 × R$ 10,00 = 33,333333 → R$ 33,33
    expect(multiplicar(qtd7(3.3333333), centavos(10))).toBe(3333n);
    // 0,0122 × R$ 480,12 = 5,857464 → R$ 5,86
    expect(multiplicar(qtd7(0.0122), centavos(480.12))).toBe(586n);
    // 2,5 × R$ 0,03 = 0,075 → R$ 0,08 (meio para cima)
    expect(multiplicar(qtd7(2.5), centavos(0.03))).toBe(8n);
  });
  it("BDI sobre o preço, com até 4 casas", () => {
    expect(aplicarBdi(centavos(100), 25)).toBe(12500n);
    expect(aplicarBdi(centavos(480.12), 22.12)).toBe(58632n); // 480,12 × 1,2212 = 586,322… → 586,32
    expect(aplicarBdi(centavos(10), "25,5432")).toBe(1255n); // 12,55432 → 12,55
    expect(aplicarBdi(centavos(10), null)).toBe(1000n);
  });
});

describe("formatação", () => {
  it("reais, quantidade e percentual em português", () => {
    const nb = (s: string) => s.split(String.fromCharCode(160)).join(" "); // espaço fixo do Intl
    expect(nb(reais(123456n))).toBe("R$ 1.234,56");
    expect(nb(reais(0.1 + 0.2))).toBe("R$ 0,30");
    expect(reais(null)).toBe("—");
    expect(quantidade(1.1)).toBe("1,1");
    expect(quantidade(81234568n)).toBe("8,1234568");
    expect(percentual(12.345)).toBe("12,35%");
  });
});
