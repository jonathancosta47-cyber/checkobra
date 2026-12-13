import { describe, expect, it } from "vitest";
import {
  esc,
  linkDemanda,
  montarEmailDivergencia,
  montarEmailPedidoFornecedor,
  montarEmailDemanda,
  montarEmailDiario,
  montarEmailStatus,
  normalizarEmails,
  selecionarAvisosDiarios,
  type DemandaAviso,
  type DemandaEmail,
} from "../../supabase/functions/_shared/suprimentos-email";

const HOJE = "2026-12-09";
const APP = "https://checkobra.com.br/";
const D: DemandaEmail = {
  id: "abc-123",
  numero: 12,
  titulo: "Vergalhão CA-50 <10 mm>",
  obra: "Residencial Aurora",
  prioridade: "urgente",
  solicitante: "Mestre José",
  responsavel: "Ana Compras",
  data_necessaria: "2026-12-20",
  lead_time_dias: 15,
  data_limite_pedido: "2026-12-05",
  observacoes: "Entregar pela manhã\nportão 2",
  itens: [
    { descricao: "Vergalhão CA-50 10 mm", unidade: "kg", quantidade: 1250.5 },
    { descricao: "Arame recozido", unidade: "kg", quantidade: 20, especificacao: "BWG 18" },
  ],
};

describe("e-mail da demanda", () => {
  it("assunto, itens, datas, prioridade, solicitante e link", () => {
    const e = montarEmailDemanda(D, { appUrl: APP, hoje: HOJE });
    expect(e.assunto).toBe(
      "[Urgente] SUP-0012 · Vergalhão CA-50 <10 mm> — Residencial Aurora (pedir hoje)",
    );
    expect(e.html).toContain("Vergalhão CA-50 &lt;10 mm&gt;"); // escapa HTML
    expect(e.html).toContain("1.250,5");
    expect(e.html).toContain("BWG 18");
    expect(e.html).toContain("20/12/2026");
    expect(e.html).toContain("Mestre José");
    expect(e.html).toContain("Entregar pela manhã<br>portão 2");
    expect(e.html).toContain('href="https://checkobra.com.br/suprimentos/requisicoes?req=abc-123"');
    expect(e.texto).toContain(
      "Abrir no CheckObra: https://checkobra.com.br/suprimentos/requisicoes?req=abc-123",
    );
  });
  it("data limite em vermelho só se for hoje ou já passou", () => {
    const vencida = montarEmailDemanda(D, { appUrl: APP, hoje: HOJE }).html;
    expect(vencida).toMatch(
      /color:#b91c1c;font-weight:bold;font-size:16px">05\/12\/2026 — vence hoje/,
    );
    const futura = montarEmailDemanda(
      { ...D, data_limite_pedido: "2026-12-15", prioridade: "media" },
      { appUrl: APP, hoje: HOJE },
    );
    expect(futura.html).not.toContain("#b91c1c");
    expect(futura.assunto).toBe("[Média] SUP-0012 · Vergalhão CA-50 <10 mm> — Residencial Aurora");
  });
  it("aviso ao solicitante: pedido emitido e entregue", () => {
    const p = montarEmailStatus(
      {
        ...D,
        numero_pedido: "OC-77",
        fornecedor: "Gerdau",
        data_pedido: "2026-12-04",
        data_prevista_entrega: "2026-12-18",
      },
      "pedido_emitido",
      { appUrl: APP },
    );
    expect(p.assunto).toContain("pedido emitido");
    expect(p.html).toContain("OC-77");
    expect(p.html).toContain("18/12/2026");
    const e = montarEmailStatus({ ...D, data_entrega_real: "2026-12-17" }, "entregue", {
      appUrl: APP,
    });
    expect(e.assunto).toContain("entregue");
    expect(e.html).toContain("17/12/2026");
  });
});

describe("avisos diários", () => {
  const base = (d: Partial<DemandaAviso>): DemandaAviso => ({
    id: Math.random().toString(36).slice(2),
    numero: 1,
    titulo: "x",
    obra: "Obra",
    responsavel_id: "u1",
    data_limite_pedido: null,
    data_pedido: null,
    data_prevista_entrega: null,
    data_entrega_real: null,
    encerrada: false,
    ...d,
  });
  it("seleciona pedidos em até 3 dias (ou vencidos) e entregas atrasadas, por responsável", () => {
    const g = selecionarAvisosDiarios(
      [
        base({ titulo: "vence em 3", data_limite_pedido: "2026-12-12" }),
        base({ titulo: "vence em 4", data_limite_pedido: "2026-12-13" }),
        base({ titulo: "vencido", data_limite_pedido: "2026-12-01" }),
        base({ titulo: "já pedido", data_limite_pedido: "2026-12-01", data_pedido: "2026-12-01" }),
        base({
          titulo: "atrasada",
          data_pedido: "2026-12-01",
          data_prevista_entrega: "2026-12-08",
        }),
        base({
          titulo: "entregue",
          data_pedido: "2026-12-01",
          data_prevista_entrega: "2026-12-08",
          data_entrega_real: "2026-12-08",
        }),
        base({ titulo: "sem resp", responsavel_id: null, data_limite_pedido: "2026-12-01" }),
        base({ titulo: "cancelada", encerrada: true, data_limite_pedido: "2026-12-01" }),
        base({ titulo: "outro", responsavel_id: "u2", data_limite_pedido: HOJE }),
      ],
      HOJE,
    );
    expect([...g.keys()]).toEqual(["u1", "u2"]);
    expect(g.get("u1")!.pedir.map((d) => d.titulo)).toEqual(["vencido", "vence em 3"]);
    expect(g.get("u1")!.entregasAtrasadas.map((d) => d.titulo)).toEqual(["atrasada"]);
    const e = montarEmailDiario(g.get("u1")!, { appUrl: APP, hoje: HOJE, nome: "Ana" });
    expect(e.assunto).toBe("Suprimentos 09/12/2026: 2 a pedir (1 vencendo), 1 entregas atrasadas");
    expect(e.html).toContain("Bom dia, Ana.");
  });
  it("e-mails livres e utilidades", () => {
    expect(normalizarEmails("a@x.com, B@Y.com.br; errado  a@x.com")).toEqual({
      validos: ["a@x.com", "b@y.com.br"],
      invalidos: ["errado"],
    });
    expect(esc(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
    expect(linkDemanda("https://a.b///", "1 2")).toBe(
      "https://a.b/suprimentos/requisicoes?req=1%202",
    );
  });
});

describe("convite de cotação ao fornecedor", () => {
  it("assunto com o pedido, link e validade; escapa o HTML", async () => {
    const { montarEmailConvite } =
      await import("../../supabase/functions/_shared/suprimentos-email");
    const e = montarEmailConvite({
      empresa: "Construtora X",
      fornecedor: "Casa <do> Piso",
      pedidoNumero: 7,
      titulo: "Piso",
      obras: "Residencial A",
      prazoPropostas: "2026-12-20",
      expiraEm: "2026-12-26",
      link: "https://app/proposta/abc",
      itens: [{ descricao: "Porcelanato", unidade: "m²", quantidade: 100 }],
    });
    expect(e.assunto).toBe("Pedido de cotação PC-0007 · Piso — Construtora X");
    expect(e.html).toContain("https://app/proposta/abc");
    expect(e.html).toContain("Casa &lt;do&gt; Piso");
    expect(e.html).toContain("20/12/2026");
    expect(e.texto).toContain("26/12/2026");
  });
});

describe("fluxo da obra", () => {
  it("em cotação e entregue em parte, com os pedidos de compra", () => {
    const c = montarEmailStatus({ ...D, responsavel: "Ana" }, "em_cotacao", { appUrl: APP });
    expect(c.assunto).toContain("em cotação");
    expect(c.html).toContain("Ana");
    const e = montarEmailStatus({ ...D, data_entrega_real: "2026-12-17" }, "entregue_parcial", {
      appUrl: APP,
      pedidos: [{ numero: 3, fornecedor: "Gerdau <SA>", entrega: "2026-12-20" }],
    });
    expect(e.assunto).toContain("entregue em parte");
    expect(e.html).toContain("OC-0003");
    expect(e.html).toContain("Gerdau &lt;SA&gt;");
    expect(e.html).toContain("/suprimentos/requisicoes?req=");
  });
  it("pedido ao fornecedor e divergência ao comprador", () => {
    const p = montarEmailPedidoFornecedor({
      empresa: "Construtora",
      fornecedor: "Gerdau",
      numero: 12,
      obra: "Aurora",
      local: "",
      entrega: "2026-12-20",
      pagamento: "28 dias",
      total: 1234.5,
      itens: [{ descricao: "Aço", unidade: "kg", quantidade: 100, valor_unitario: 12.345 }],
    });
    expect(p.assunto).toBe("Pedido de compra OC-0012 — Construtora");
    expect(p.html).toContain("20/12/2026");
    expect(p.html).toContain("Aurora");
    const d = montarEmailDivergencia(
      {
        ocId: "x",
        numero: 12,
        obra: "Aurora",
        fornecedor: "Gerdau",
        recebidoPor: "Almox",
        notaFiscal: "123",
        divergencias: [{ tipo: "avaria", item: "Cimento", quantidade: 3, observacao: "rasgados" }],
      },
      { appUrl: APP },
    );
    expect(d.assunto).toContain("OC-0012");
    expect(d.html).toContain("Avaria");
    expect(d.html).toContain("/suprimentos/pedidos?oc=x");
    expect(d.texto).toContain("rasgados");
  });
});
