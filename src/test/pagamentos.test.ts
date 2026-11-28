import { describe, expect, it } from "vitest";
import {
  alertas,
  calendarioDoMes,
  fluxoDeCaixa,
  liquidoDaMedicao,
  parcelasSugeridas,
  saldoAProgramar,
  situacaoDoPagamento,
} from "@/lib/pagamentos";

const HOJE = "2026-07-15";
const p = (
  vencimento: string,
  valor: number,
  status = "programado",
  pago_em: string | null = null,
  valor_pago: number | null = null,
) => ({
  status,
  vencimento,
  valor,
  pago_em,
  valor_pago,
});

describe("situação", () => {
  it("atrasado e vence em breve são calculados pela data", () => {
    expect(situacaoDoPagamento(p("2026-07-14", 1), HOJE)).toBe("atrasado");
    expect(situacaoDoPagamento(p("2026-07-15", 1), HOJE)).toBe("vence_logo");
    expect(situacaoDoPagamento(p("2026-07-18", 1), HOJE)).toBe("vence_logo");
    expect(situacaoDoPagamento(p("2026-07-19", 1), HOJE)).toBe("programado");
    expect(situacaoDoPagamento(p("2026-07-01", 1, "pago"), HOJE)).toBe("pago");
    expect(situacaoDoPagamento(p("2026-07-01", 1, "cancelado"), HOJE)).toBe("cancelado");
  });
  it("alertas: quantidade e valor", () => {
    const a = alertas(
      [
        p("2026-07-10", 100),
        p("2026-07-12", 50.5),
        p("2026-07-16", 30),
        p("2026-07-30", 9),
        p("2026-07-01", 7, "pago"),
      ],
      HOJE,
    );
    expect(a).toEqual({
      atrasados: 2,
      valorAtrasado: 15050n,
      vencemLogo: 1,
      valorVencemLogo: 3000n,
    });
  });
});

describe("valores a pagar", () => {
  it("líquido igual ao do banco: itens arredondados, retenção sobre o bruto, descontos", () => {
    const r = liquidoDaMedicao(
      [
        { quantidade: 15.5, preco_unitario: 70 },
        { quantidade: 1, preco_unitario: 40.33 },
      ],
      5,
      100,
    );
    expect(r).toEqual({ bruto: 112533n, retencao: 5627n, liquido: 96906n }); // 969,06 (mesmo teste do banco)
  });
  it("saldo a programar ignora as canceladas", () => {
    expect(
      saldoAProgramar(96906n, [
        p("2026-08-01", 500),
        p("2026-08-01", 300, "cancelado"),
        p("2026-08-01", 100, "pago"),
      ]),
    ).toBe(36906n);
  });
  it("parcelas sugeridas: 1 em 30 dias, ou n a cada 30 dias com a sobra na última", () => {
    expect(parcelasSugeridas(96906n, "2026-07-10")).toEqual([
      { parcela: 1, vencimento: "2026-08-09", valor: 96906n },
    ]);
    expect(parcelasSugeridas(100000n, "2026-07-10", 3)).toEqual([
      { parcela: 1, vencimento: "2026-08-09", valor: 33333n },
      { parcela: 2, vencimento: "2026-09-08", valor: 33333n },
      { parcela: 3, vencimento: "2026-10-08", valor: 33334n },
    ]);
    expect(parcelasSugeridas(0n, "2026-07-10")).toEqual([]);
    expect(parcelasSugeridas(100n, "2026-07-10", 1, 30, 3)[0]!.parcela).toBe(3);
  });
});

describe("fluxo de caixa", () => {
  const lista = [
    p("2026-07-06", 100, "pago", "2026-07-07", 100),
    p("2026-07-08", 200),
    p("2026-07-20", 50, "pago", "2026-07-21", 45),
    p("2026-08-03", 300),
    p("2026-07-09", 999, "cancelado"),
  ];
  it("por semana: previsto pelo vencimento, realizado pela data paga, acumulados", () => {
    const f = fluxoDeCaixa(lista, "semana");
    expect(f.map((x) => [x.inicio, x.previsto, x.realizado])).toEqual([
      ["2026-07-06", 30000n, 10000n],
      ["2026-07-13", 0n, 0n],
      ["2026-07-20", 5000n, 4500n],
      ["2026-07-27", 0n, 0n],
      ["2026-08-03", 30000n, 0n],
    ]);
    expect(f.at(-1)).toMatchObject({ previstoAcumulado: 65000n, realizadoAcumulado: 14500n });
  });
  it("por mês", () => {
    expect(fluxoDeCaixa(lista, "mes").map((x) => [x.inicio, x.previsto, x.realizado])).toEqual([
      ["2026-07-01", 35000n, 14500n],
      ["2026-08-01", 30000n, 0n],
    ]);
    expect(fluxoDeCaixa([], "mes")).toEqual([]);
  });
});

describe("calendário", () => {
  it("semanas de segunda a domingo cobrindo o mês, com totais por dia", () => {
    const c = calendarioDoMes(
      "2026-07-01",
      [
        p("2026-07-08", 200),
        p("2026-07-08", 50),
        p("2026-07-10", 30),
        p("2026-07-09", 99, "cancelado"),
      ],
      HOJE,
    );
    expect(c[0]![0]!.data).toBe("2026-06-29"); // segunda-feira
    expect(c.at(-1)!.at(-1)!.data).toBe("2026-08-02");
    const dia8 = c.flat().find((d) => d.data === "2026-07-08")!;
    expect(dia8).toMatchObject({ total: 25000n, quantidade: 2, atrasado: true, doMes: true });
    expect(c.flat().find((d) => d.data === "2026-07-09")!.quantidade).toBe(0);
    expect(c[0]![0]!.doMes).toBe(false);
  });
});
