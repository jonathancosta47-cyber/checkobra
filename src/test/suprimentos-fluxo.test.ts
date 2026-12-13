import { describe, expect, it } from "vitest";
import {
  calendarioRequisicoes,
  demandaAntigaTemPedido,
  entregaPrevista,
  etapaDaRequisicao,
  faltaCotar,
  indicadores,
  linhaDoTempo,
  numeroFormatado,
  partesEscolhidas,
  pedidoAReceber,
  pedidoDoQr,
  pedidosDaCotacao,
  proximoNumero,
  proximosStatusOc,
  qrDoPedido,
  quantidadesDosItens,
  situacaoDoPrazo,
  statusDaDemandaAntiga,
  statusDoPedidoAposRecebimento,
  statusPelasQuantidades,
  validarRecebimento,
} from "@/lib/suprimentos-fluxo";
import { podeConcluir, type PropostaEq } from "@/lib/equalizacao";

const HOJE = "2026-12-12";

describe("quantidades por item da requisição", () => {
  it("requisição dividida em duas cotações", () => {
    const q = quantidadesDosItens(
      [{ id: "a", quantidade: 100 }],
      [
        { item_id: "c1", demanda_item_id: "a", quantidade: 60, cotacao_cancelada: false },
        { item_id: "c2", demanda_item_id: "a", quantidade: 40, cotacao_cancelada: false },
      ],
      [],
    );
    expect(q.get("a")).toMatchObject({ cotada: 100, pedida: 0 });
  });

  it("cotação com duas requisições: o pedido e o recebido são rateados pelas partes", () => {
    const q = quantidadesDosItens(
      [
        { id: "a", quantidade: 60 },
        { id: "b", quantidade: 50 },
      ],
      [
        { item_id: "c1", demanda_item_id: "a", quantidade: 60, cotacao_cancelada: false },
        { item_id: "c1", demanda_item_id: "b", quantidade: 50, cotacao_cancelada: false },
      ],
      [
        {
          cotacao_item_id: "c1",
          demanda_item_id: null,
          quantidade: 110,
          quantidade_recebida: 100,
          pedido_cancelado: false,
        },
      ],
    );
    expect(q.get("a")).toEqual({
      quantidade: 60,
      cotada: 60,
      pedida: 60,
      recebida: 54.5455,
      pendente: 5.4545,
    });
    expect(q.get("b")!.recebida).toBe(45.4545);
  });

  it("cotação cancelada e pedido cancelado não contam; avulso aponta direto", () => {
    const q = quantidadesDosItens(
      [{ id: "a", quantidade: 10 }],
      [{ item_id: "c1", demanda_item_id: "a", quantidade: 10, cotacao_cancelada: true }],
      [
        {
          cotacao_item_id: null,
          demanda_item_id: "a",
          quantidade: 4,
          quantidade_recebida: 4,
          pedido_cancelado: false,
        },
        {
          cotacao_item_id: null,
          demanda_item_id: "a",
          quantidade: 6,
          quantidade_recebida: 0,
          pedido_cancelado: true,
        },
      ],
    );
    expect(q.get("a")).toMatchObject({ cotada: 0, pedida: 4, recebida: 4 });
  });
});

describe("situação da requisição", () => {
  const qs = (x: Partial<{ cotada: number; pedida: number; recebida: number }>[]) =>
    x.map((y) => ({ quantidade: 10, cotada: 0, pedida: 0, recebida: 0, pendente: 0, ...y }));
  it("pelas quantidades", () => {
    expect(statusPelasQuantidades("recebida", qs([{ cotada: 10 }]))).toBe("em_cotacao");
    expect(statusPelasQuantidades("em_cotacao", qs([{ cotada: 10, pedida: 10 }]))).toBe(
      "em_pedido",
    );
    expect(statusPelasQuantidades("em_pedido", qs([{ pedida: 10, recebida: 4 }]))).toBe(
      "entregue_parcial",
    );
    expect(statusPelasQuantidades("em_pedido", qs([{ recebida: 10 }, { recebida: 10 }]))).toBe(
      "entregue",
    );
    expect(statusPelasQuantidades("em_cotacao", qs([{}]))).toBe("recebida"); // cotação cancelada
  });
  it("recusa e rascunho não mudam pelas quantidades", () => {
    expect(statusPelasQuantidades("recusada", qs([{ cotada: 10 }]))).toBe("recusada");
    expect(statusPelasQuantidades("rascunho", qs([{ cotada: 10 }]))).toBe("rascunho");
  });
  it("etapa e linha do tempo com x de 3 propostas", () => {
    const cot = [{ id: "c", numero: 1, status: "em_cotacao", recebidas: 2 }];
    expect(etapaDaRequisicao("em_cotacao", cot, [])).toBe("cotacao");
    const l = linhaDoTempo("em_cotacao", cot, []);
    expect(l.map((p) => p.estado)).toEqual(["feito", "atual", "pendente", "pendente", "pendente"]);
    expect(l[1]!.detalhe).toBe("2 de 3");
    expect(
      etapaDaRequisicao("em_cotacao", [{ ...cot[0]!, status: "aguardando_aprovacao" }], []),
    ).toBe("aprovacao");
    expect(
      etapaDaRequisicao(
        "em_pedido",
        [],
        [{ id: "o", numero: 3, status: "emitido", data_entrega_prevista: null }],
      ),
    ).toBe("entrega");
    expect(linhaDoTempo("recusada", [], []).every((p) => p.estado === "encerrado")).toBe(true);
    expect(etapaDaRequisicao("entregue", [], [])).toBe("concluida");
  });
});

describe("prazo e indicadores", () => {
  const base = {
    data_necessaria: "2026-12-30",
    data_limite_pedido: "2026-12-15",
    data_prevista_entrega: null,
  };
  it("situação do prazo", () => {
    expect(situacaoDoPrazo({ ...base, status: "recebida" }, HOJE)).toBe("no_prazo");
    expect(situacaoDoPrazo({ ...base, status: "recebida", data_limite_pedido: HOJE }, HOJE)).toBe(
      "pedir_hoje",
    );
    expect(
      situacaoDoPrazo({ ...base, status: "em_cotacao", data_limite_pedido: "2026-12-01" }, HOJE),
    ).toBe("pedido_atrasado");
    expect(
      situacaoDoPrazo({ ...base, status: "em_pedido", data_prevista_entrega: "2026-12-10" }, HOJE),
    ).toBe("entrega_atrasada");
    expect(situacaoDoPrazo({ ...base, status: "entregue" }, HOJE)).toBe("concluida");
  });
  it("contadores", () => {
    const i = indicadores({
      requisicoes: [
        { status: "enviada", data_limite_pedido: "2026-12-14" },
        { status: "em_cotacao", data_limite_pedido: "2026-12-20" },
        { status: "entregue", data_limite_pedido: "2026-12-13" },
      ],
      cotacoes: [
        {
          id: "a",
          numero: 1,
          status: "em_cotacao",
          recebidas: 2,
          convidados: 4,
          prazo_propostas: "2026-12-13",
        },
        {
          id: "b",
          numero: 2,
          status: "aguardando_aprovacao",
          recebidas: 3,
          convidados: 3,
          prazo_propostas: null,
        },
      ],
      pedidos: [
        { id: "o", numero: 1, status: "enviado", data_entrega_prevista: "2026-12-10" },
        { id: "p", numero: 2, status: "entregue", data_entrega_prevista: "2026-12-01" },
      ],
      divergenciasAbertas: 1,
      hoje: HOJE,
      fimDaSemana: "2026-12-13",
    });
    expect(i).toEqual({
      aguardandoSuprimentos: 1,
      cotacoesAbertas: 1,
      convitesSemResposta: 2,
      prazoPropostasVencendo: 1,
      cotacoesMenosDe3: 1,
      aguardandoAprovacao: 1,
      pedidosAtrasados: 1,
      divergencias: 1,
      aPedirSemana: 0,
    });
  });
});

describe("cotação", () => {
  const prop = (id: string, status = "recebida"): PropostaEq => ({
    id,
    fornecedor: id,
    status,
    frete_tipo: "CIF",
    frete_valor: 0,
    impostos_inclusos: true,
    iss_pct: 0,
    icms_pct: 0,
    ipi_pct: 0,
    desconto: 0,
    prazo_dias: null,
    precos: [],
  });
  it("2 de 3 propostas: bloqueado", () => {
    expect(podeConcluir([prop("a"), prop("b"), prop("c", "convidado")])).toEqual({
      ok: false,
      erro: "Faltam 1 proposta",
    });
  });
  it("cotação dividida em dois pedidos (um por fornecedor × obra; mão de obra à parte)", () => {
    const g = pedidosDaCotacao(
      [
        { id: "cim", empreendimento_id: "O1", tipo_linha: "material" },
        { id: "are", empreendimento_id: "O1", tipo_linha: "material" },
        { id: "mo", empreendimento_id: "O1", tipo_linha: "mao_de_obra" },
      ],
      { cim: "B", are: "C", mo: "C" },
    );
    expect(g.map((x) => [x.propostaId, x.tipo, x.itens])).toEqual([
      ["B", "material", ["cim"]],
      ["C", "material", ["are"]],
      ["C", "mao_de_obra", ["mo"]],
    ]);
  });
  it("numeração", () => {
    expect(proximoNumero([1, 7, 3])).toBe(8);
    expect(proximoNumero([])).toBe(1);
    expect(numeroFormatado("OC", 8)).toBe("OC-0008");
  });
});

describe("recebimento", () => {
  it("parcial com divergência mantém o pedido aberto", () => {
    expect(
      statusDoPedidoAposRecebimento(
        [
          { quantidade: 110, quantidade_recebida: 100 },
          { quantidade: 10, quantidade_recebida: 0 },
        ],
        "enviado",
      ),
    ).toBe("entregue_parcial");
    expect(
      statusDoPedidoAposRecebimento(
        [{ quantidade: 10, quantidade_recebida: 10 }],
        "entregue_parcial",
      ),
    ).toBe("entregue");
    expect(
      validarRecebimento([
        { descricao: "Cimento", pendente: 10, quantidade: 8, divergencia: "falta" },
      ]),
    ).toBeNull();
    expect(
      validarRecebimento([
        { descricao: "Cimento", pendente: 10, quantidade: 12, divergencia: null },
      ]),
    ).toMatch(/mais que o pendente/);
    expect(
      validarRecebimento([
        { descricao: "Cimento", pendente: 10, quantidade: 0, divergencia: null },
      ]),
    ).toMatch(/Informe/);
  });
});

describe("migração da demanda antiga", () => {
  it("situação pela lista; com fornecedor/OC vira também cotação e pedido", () => {
    expect(statusDaDemandaAntiga("transito")).toBe("em_pedido");
    expect(statusDaDemandaAntiga("nova")).toBe("recebida");
    expect(statusDaDemandaAntiga("cancelada")).toBe("cancelada");
    expect(
      demandaAntigaTemPedido({ fornecedor: "Gerdau", numero_pedido: "", etapa: "transito" }),
    ).toBe(true);
    expect(
      demandaAntigaTemPedido({ fornecedor: "Gerdau", numero_pedido: "", etapa: "cotacao" }),
    ).toBe(false);
    expect(demandaAntigaTemPedido({ fornecedor: "", numero_pedido: "", etapa: "entregue" })).toBe(
      false,
    );
  });
});

describe("caixa de entrada da cotação", () => {
  it("falta cotar desconta as cotações e não fica negativo", () => {
    expect(faltaCotar({ quantidade: 10, cotada: 4 })).toBe(6);
    expect(faltaCotar({ quantidade: 10, cotada: 12 })).toBe(0);
  });
  it("parte escolhida: vazio leva o que falta, limita ao que falta e zero sai", () => {
    const itens = [
      { id: "a", quantidade: 10, cotada: 4 },
      { id: "b", quantidade: 5, cotada: 0 },
      { id: "c", quantidade: 3, cotada: 0 },
      { id: "d", quantidade: 2, cotada: 2 },
    ];
    const r = partesEscolhidas(itens, { b: 9, c: 0 });
    expect([...r]).toEqual([
      ["a", 6],
      ["b", 5],
    ]);
    expect(partesEscolhidas(itens, { a: 2.5 }).get("a")).toBe(2.5);
  });
});

describe("pedido de compra", () => {
  it("QR do pedido ida e volta; outros códigos não são pedido", () => {
    const id = "0f0e0d0c-0b0a-4000-8000-000000000001";
    expect(pedidoDoQr(qrDoPedido(id))).toBe(id);
    expect(pedidoDoQr(`checkobra:item:${id}`)).toBeNull();
    expect(pedidoDoQr("7891234567890")).toBeNull();
  });
  it("a receber e próximos passos do comprador", () => {
    expect(pedidoAReceber("entregue_parcial")).toBe(true);
    expect(pedidoAReceber("entregue")).toBe(false);
    expect(pedidoAReceber("cancelado")).toBe(false);
    expect(proximosStatusOc("emitido")).toEqual(["enviado", "confirmado", "em_transito"]);
    expect(proximosStatusOc("confirmado")).toEqual(["em_transito"]);
    expect(proximosStatusOc("entregue_parcial")).toEqual([]);
  });
});

describe("painel de acompanhamento", () => {
  it("entrega prevista: a mais cedo dos pedidos abertos", () => {
    expect(
      entregaPrevista([
        { id: "1", numero: 1, status: "entregue", data_entrega_prevista: "2026-12-01" },
        { id: "2", numero: 2, status: "enviado", data_entrega_prevista: "2026-12-20" },
        { id: "3", numero: 3, status: "confirmado", data_entrega_prevista: "2026-12-18" },
      ]),
    ).toBe("2026-12-18");
    expect(entregaPrevista([])).toBeNull();
  });
  it("calendário: vencido entra na semana atual; com pedido não aparece em 'pedir'", () => {
    const base = { data_necessaria: null, entrega_prevista: null };
    const sem = calendarioRequisicoes(
      [
        { ...base, id: "a", status: "recebida", data_limite_pedido: "2026-12-01" },
        { ...base, id: "b", status: "em_pedido", data_limite_pedido: "2026-12-14" },
        { ...base, id: "c", status: "em_cotacao", data_limite_pedido: "2026-12-22" },
        { ...base, id: "d", status: "cancelada", data_limite_pedido: "2026-12-14" },
        {
          id: "e",
          status: "em_pedido",
          data_limite_pedido: null,
          data_necessaria: "2026-12-23",
          entrega_prevista: "2026-12-16",
        },
      ],
      HOJE, // sábado: semana atual vai de 07 a 13/12
      3,
    );
    expect(sem[0]!.pedir.map((r) => r.id)).toEqual(["a"]);
    expect(sem[1]!.pedir.map((r) => r.id)).toEqual([]);
    expect(sem[1]!.chegam.map((r) => r.id)).toEqual(["e"]);
    expect(sem[2]!.pedir.map((r) => r.id)).toEqual(["c"]);
    expect(sem[2]!.necessarias.map((r) => r.id)).toEqual(["e"]);
  });
});
