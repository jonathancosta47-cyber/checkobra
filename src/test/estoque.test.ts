import { describe, expect, it } from "vitest";
import {
  consumirFefo,
  consumoMedioDiario,
  consumoPor,
  curvaAbc,
  custoDaEntrada,
  custoMedioAposEntrada,
  desperdicio,
  diferencasInventario,
  emTransito,
  estornoDe,
  kardex,
  podeEstornar,
  pontoDePedidoSugerido,
  previstoReal,
  quantidadeDeReposicao,
  saldoDosMovimentos,
  situacaoDoItem,
  situacoesDoItem,
  sugerirReposicao,
  validarSaida,
  type Movimento,
} from "@/lib/estoque";

const HOJE = "2026-12-12";
let n = 0;
const m = (p: Partial<Movimento> & Pick<Movimento, "tipo" | "quantidade">): Movimento => ({
  id: `m${++n}`,
  sinal: ["entrada", "devolucao", "transferencia_entrada", "ajuste_mais"].includes(p.tipo) ? 1 : -1,
  custo_unitario: 0,
  lote: "",
  validade: null,
  data: HOJE,
  created_at: String(n).padStart(4, "0"),
  ...p,
});

describe("custo médio e saldo", () => {
  it("custo médio ponderado nas entradas", () => {
    expect(custoMedioAposEntrada({ quantidade: 10, custoMedio: 5 }, 10, 7)).toBe(6);
    expect(custoMedioAposEntrada({ quantidade: 3, custoMedio: 10 }, 1, 2)).toBe(8);
    // zerado ou negativo: vale o custo da entrada
    expect(custoMedioAposEntrada({ quantidade: -2, custoMedio: 5 }, 10, 8)).toBe(8);
  });

  it("devolução entra pelo custo médio", () => {
    expect(custoDaEntrada("devolucao", { quantidade: 5, custoMedio: 6 }, 99)).toBe(6);
    expect(custoDaEntrada("ajuste_mais", { quantidade: 5, custoMedio: 6 }, null)).toBe(6);
    expect(custoDaEntrada("entrada", { quantidade: 5, custoMedio: 6 }, 9)).toBe(9);
  });

  it("saldo a partir do livro razão (com estorno de entrada e de saída)", () => {
    const e1 = m({ tipo: "entrada", quantidade: 10, custo_unitario: 5 });
    const e2 = m({ tipo: "entrada", quantidade: 10, custo_unitario: 7 });
    const s1 = m({ tipo: "saida", quantidade: 5, custo_unitario: 6 });
    expect(saldoDosMovimentos([e1, e2, s1])).toEqual({ quantidade: 15, custoMedio: 6 });
    const est = { ...estornoDe(e2), id: "x", data: HOJE, created_at: "9999" };
    // tira os 10 a 7: sobra 5 a (15×6 − 10×7)/5 = 4
    expect(saldoDosMovimentos([e1, e2, s1, est as Movimento])).toEqual({
      quantidade: 5,
      custoMedio: 4,
    });
  });

  it("kardex com saldo acumulado", () => {
    const k = kardex([
      m({ tipo: "entrada", quantidade: 4, custo_unitario: 10, data: "2026-12-01" }),
      m({ tipo: "saida", quantidade: 1, custo_unitario: 10, data: "2026-12-02" }),
    ]);
    expect(k.map((l) => [l.saldo, l.valor])).toEqual([
      [4, 40],
      [3, -10],
    ]);
  });
});

describe("saída, FEFO e estorno", () => {
  it("valida saída acima do saldo", () => {
    expect(validarSaida(5, 6, { unidade: "sc" })).toEqual({
      ok: false,
      erro: "Saldo insuficiente: há 5 sc.",
    });
    expect(validarSaida(5, 6, { permiteNegativo: true })).toEqual({ ok: true, negativo: true });
    expect(validarSaida(5, 5)).toEqual({ ok: true, negativo: false });
    expect(validarSaida(5, 0).ok).toBe(false);
  });

  it("FEFO: vence primeiro sai primeiro; lote vencido não sai", () => {
    const lotes = [
      { lote: "A", validade: "2026-12-01", quantidade: 5 }, // vencido
      { lote: "C", validade: "2027-02-01", quantidade: 5 },
      { lote: "SV", validade: null, quantidade: 5 },
      { lote: "B", validade: "2026-12-20", quantidade: 5 },
    ];
    expect(consumirFefo(lotes, 7, HOJE)).toEqual({
      retiradas: [
        { lote: "B", validade: "2026-12-20", quantidade: 5 },
        { lote: "C", validade: "2027-02-01", quantidade: 2 },
      ],
      falta: 0,
    });
    expect(consumirFefo(lotes, 20, HOJE).falta).toBe(5);
    expect(consumirFefo(lotes, 1, HOJE, { incluirVencidos: true }).retiradas[0]!.lote).toBe("A");
  });

  it("estorno: sinal contrário, uma vez só; transferência recebida não estorna", () => {
    const s = m({ tipo: "saida", quantidade: 2, custo_unitario: 6, lote: "C" });
    expect(estornoDe(s)).toMatchObject({
      tipo: "estorno",
      sinal: 1,
      quantidade: 2,
      custo_unitario: 6,
      lote: "C",
    });
    expect(podeEstornar(s, []).ok).toBe(true);
    expect(podeEstornar(s, [{ estorna_id: s.id }]).ok).toBe(false);
    expect(podeEstornar(m({ tipo: "transferencia_saida", quantidade: 1 }), [], true).ok).toBe(
      false,
    );
    expect(podeEstornar(m({ tipo: "transferencia_entrada", quantidade: 1 }), []).ok).toBe(false);
  });
});

describe("transferência em trânsito", () => {
  it("conta só as saídas de transferências não recebidas e não estornadas", () => {
    const movs = [
      {
        id: "1",
        tipo: "transferencia_saida" as const,
        quantidade: 4,
        transferencia_id: "T1",
        item_id: "areia",
      },
      {
        id: "2",
        tipo: "transferencia_saida" as const,
        quantidade: 2,
        transferencia_id: "T1",
        item_id: "areia",
      },
      {
        id: "3",
        tipo: "estorno" as const,
        quantidade: 2,
        estorna_id: "2",
        transferencia_id: "T1",
        item_id: "areia",
      },
      {
        id: "4",
        tipo: "transferencia_saida" as const,
        quantidade: 9,
        transferencia_id: "T2",
        item_id: "areia",
      },
    ];
    const r = emTransito(movs, [
      { id: "T1", status: "em_transito" },
      { id: "T2", status: "recebida" },
    ]);
    expect(r.get("areia")).toBe(4);
  });
});

describe("situação do item", () => {
  const base = {
    saldo: 20,
    estoqueMinimo: 5,
    pontoDePedido: 10,
    ultimaSaida: "2026-12-10",
    ultimaEntrada: null,
  };
  it("ok, ponto de pedido, mínimo e zerado", () => {
    expect(situacaoDoItem(base, HOJE)).toBe("ok");
    expect(situacaoDoItem({ ...base, saldo: 10 }, HOJE)).toBe("abaixo_ponto");
    expect(situacaoDoItem({ ...base, saldo: 4 }, HOJE)).toBe("abaixo_minimo");
    expect(situacaoDoItem({ ...base, saldo: 0 }, HOJE)).toBe("zerado");
  });
  it("vencido, vencendo em 30 dias e parado", () => {
    expect(
      situacoesDoItem(
        { ...base, lotes: [{ lote: "A", validade: "2026-12-01", quantidade: 1 }] },
        HOJE,
      ),
    ).toEqual(["vencido"]);
    expect(
      situacaoDoItem(
        { ...base, lotes: [{ lote: "B", validade: "2027-01-05", quantidade: 1 }] },
        HOJE,
      ),
    ).toBe("vencendo");
    expect(situacaoDoItem({ ...base, ultimaSaida: "2026-10-01" }, HOJE)).toBe("parado");
    // zerado não é "parado"
    expect(situacoesDoItem({ ...base, saldo: 0, ultimaSaida: "2026-01-01" }, HOJE)).toEqual([
      "zerado",
    ]);
  });
});

describe("reposição", () => {
  it("consumo médio diário dos últimos 30 dias, descontando estorno de saída", () => {
    const movs = [
      m({ tipo: "saida", quantidade: 30, data: "2026-12-01" }),
      m({ tipo: "saida", quantidade: 30, data: "2026-12-12" }),
      m({ tipo: "estorno", sinal: 1, quantidade: 15, data: "2026-12-12" }),
      m({ tipo: "saida", quantidade: 100, data: "2026-11-01" }), // fora da janela
    ];
    expect(consumoMedioDiario(movs, HOJE)).toBe(1.5);
  });
  it("ponto de pedido sugerido = consumo diário × lead time + mínimo", () => {
    expect(pontoDePedidoSugerido(1.5, 15, 10)).toBe(32.5);
  });
  it("sugestão: quantidade até 2 × ponto, data pelo lead time, sem duplicar demanda aberta", () => {
    expect(quantidadeDeReposicao(8, 10)).toBe(12);
    expect(
      sugerirReposicao(
        { saldo: 3, estoqueMinimo: 4, pontoDePedido: 10, leadTime: 15 },
        HOJE,
        false,
      ),
    ).toEqual({
      quantidade: 17,
      dataNecessaria: "2026-12-27",
      prioridade: "alta",
    });
    expect(
      sugerirReposicao({ saldo: 3, estoqueMinimo: 4, pontoDePedido: 10, leadTime: 15 }, HOJE, true),
    ).toBeNull();
    expect(
      sugerirReposicao(
        { saldo: 11, estoqueMinimo: 4, pontoDePedido: 10, leadTime: 15 },
        HOJE,
        false,
      ),
    ).toBeNull();
  });
});

describe("consumo previsto × real", () => {
  const previstos = [
    {
      insumo: "1379",
      descricao: "Cimento",
      unidade: "kg",
      codigoSequencia: "CONTRAPISO",
      quantidade: 1000,
    },
    {
      insumo: "1379",
      descricao: "Cimento",
      unidade: "kg",
      codigoSequencia: "REBOCO",
      quantidade: 500,
    },
  ];
  const consumos = [
    {
      insumo: "1379",
      itemId: "c",
      descricao: "Cimento",
      unidade: "kg",
      codigoSequencia: "CONTRAPISO",
      pavimento: "pav:1",
      quantidade: 600,
      custo: 1,
    },
    {
      insumo: "1379",
      itemId: "c",
      descricao: "Cimento",
      unidade: "kg",
      codigoSequencia: "CONTRAPISO",
      pavimento: "pav:2",
      quantidade: 550,
      custo: 1.2,
    },
    {
      insumo: "",
      itemId: "luva",
      descricao: "Luva",
      unidade: "par",
      codigoSequencia: "",
      pavimento: "",
      quantidade: 3,
      custo: 10,
    },
  ];
  it("por insumo e serviço, com desperdício %", () => {
    const r = previstoReal(previstos, consumos);
    const contrapiso = r.find((l) => l.codigoSequencia === "CONTRAPISO")!;
    expect(contrapiso).toMatchObject({
      previsto: 1000,
      real: 1150,
      diferenca: 150,
      desperdicio: 15,
      valorReal: 1260,
    });
    expect(r.find((l) => l.codigoSequencia === "REBOCO")).toMatchObject({
      real: 0,
      desperdicio: -100,
    });
    expect(r.find((l) => l.insumo === "")).toMatchObject({
      previsto: 0,
      real: 3,
      desperdicio: null,
    });
  });
  it("sem separar por serviço soma o insumo inteiro", () => {
    const r = previstoReal(previstos, consumos, false);
    expect(r.find((l) => l.insumo === "1379")).toMatchObject({ previsto: 1500, real: 1150 });
  });
  it("consumo por pavimento valorizado e desperdício do grupo", () => {
    expect(consumoPor(consumos, "pavimento").map((g) => [g.chave, g.valor])).toEqual([
      ["pav:2", 660],
      ["pav:1", 600],
      ["", 30],
    ]);
    expect(desperdicio(1000, 1150)).toBe(15);
    expect(desperdicio(0, 5)).toBeNull();
  });
});

describe("curva ABC por valor de consumo", () => {
  it("A até 80%, B até 95%, C o resto", () => {
    const r = curvaAbc([
      { itemId: "a", descricao: "Aço", valor: 700 },
      { itemId: "b", descricao: "Cimento", valor: 150 },
      { itemId: "c", descricao: "Areia", valor: 100 },
      { itemId: "d", descricao: "Prego", valor: 50 },
      { itemId: "z", descricao: "Sem consumo", valor: 0 },
    ]);
    expect(r.map((l) => [l.itemId, l.classe])).toEqual([
      ["a", "A"],
      ["b", "A"],
      ["c", "B"],
      ["d", "C"],
    ]);
    expect(r[3]!.acumulado).toBe(100);
  });
});

describe("inventário", () => {
  it("sobra, falta, faltando contar e sem justificativa", () => {
    const r = diferencasInventario([
      {
        item_id: "areia",
        lote: "",
        quantidade_sistema: 6,
        quantidade_contada: 8,
        justificativa: "",
      },
      {
        item_id: "cimento",
        lote: "C",
        quantidade_sistema: 3,
        quantidade_contada: 2,
        justificativa: "quebra",
      },
      {
        item_id: "brita",
        lote: "",
        quantidade_sistema: 4,
        quantidade_contada: 4,
        justificativa: "",
      },
      {
        item_id: "prego",
        lote: "",
        quantidade_sistema: 1,
        quantidade_contada: null,
        justificativa: "",
      },
    ]);
    expect(r.sobras.map((l) => [l.item_id, l.diferenca, l.ajuste])).toEqual([
      ["areia", 2, "ajuste_mais"],
    ]);
    expect(r.faltas.map((l) => [l.item_id, l.diferenca, l.ajuste])).toEqual([
      ["cimento", -1, "ajuste_menos"],
    ]);
    expect(r.faltaContar).toBe(1);
    expect(r.semJustificativa).toBe(1);
  });
});
