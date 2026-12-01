import { describe, expect, it } from "vitest";
import type { Avanco, Tarefa } from "@/lib/last-planner";
import {
  executadoPonderado,
  linhasDoBoletim,
  nomeArquivoAnexo,
  periodoSugerido,
  podeAprovar,
  problemasParaEnviar,
  proximoNumeroMedicao,
  sugestaoPeloPlanner,
  totaisDoBoletim,
  type ItemMedicao,
} from "@/lib/medicoes";

const itensContrato = [
  { id: "ca", orcamento_item_id: "a", quantidade: 100, preco_unitario: 70 },
  { id: "cb", orcamento_item_id: "b", quantidade: 10, preco_unitario: 40.33 },
];
const im = (contrato_item_id: string, quantidade: number, justificativa = ""): ItemMedicao => ({
  id: `i-${contrato_item_id}`,
  medicao_id: "m3",
  contrato_item_id,
  quantidade,
  quantidade_sugerida: null,
  justificativa,
  observacao: "",
});
const medicoes = [
  { id: "m1", numero: 1, status: "aprovada", itens: [{ contrato_item_id: "ca", quantidade: 30 }] },
  {
    id: "m2",
    numero: 2,
    status: "aprovada",
    itens: [
      { contrato_item_id: "ca", quantidade: 50 },
      { contrato_item_id: "cb", quantidade: 2.5 },
    ],
  },
  {
    id: "mx",
    numero: 9,
    status: "rejeitada",
    itens: [{ contrato_item_id: "ca", quantidade: 999 }],
  }, // não conta
];

describe("boletim", () => {
  it("anterior aprovado, período, acumulado, saldo, % físico e valores", () => {
    const l = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, [
      im("ca", 15.5),
      im("cb", 1),
    ]);
    expect(l[0]).toMatchObject({
      anterior: 800000000n,
      periodo: 155000000n,
      acumulado: 955000000n,
      saldo: 45000000n,
      fisico: 95.5,
      valorPeriodo: 108500n, // 15,5 × 70
      acima: false,
    });
    expect(l[1]).toMatchObject({
      anterior: 25000000n,
      acumulado: 35000000n,
      fisico: 35,
      valorPeriodo: 4033n,
    });
  });

  it("acima do contratado e o que impede enviar", () => {
    const l = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, [im("ca", 25)]);
    expect(l[0]!.acima).toBe(true);
    expect(l[0]!.saldo).toBe(-50000000n);
    expect(problemasParaEnviar(l)).toEqual([
      "1 item passa do contratado: escreva a justificativa.",
    ]);
    const comJust = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, [
      im("ca", 25, "aditivo em andamento"),
    ]);
    expect(problemasParaEnviar(comJust)).toEqual([]);
    const vazio = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, []);
    expect(problemasParaEnviar(vazio)).toEqual([
      "Informe a quantidade medida de pelo menos um item.",
    ]);
  });

  it("totais: bruto item a item, retenção, descontos e líquido", () => {
    const l = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, [
      im("ca", 15.5),
      im("cb", 1),
    ]);
    const t = totaisDoBoletim(l, 5, "100,00");
    expect(t.bruto).toBe(108500n + 4033n);
    expect(t.retencao).toBe(5627n); // 1.125,33 × 5% = 56,2665 → 56,27
    expect(t.descontos).toBe(10000n);
    expect(t.liquido).toBe(112533n - 5627n - 10000n);
    expect(t.contratado).toBe(700000n + 40330n);
    expect(t.acumulado).toBe(668500n + 14116n); // 95,5 × 70 + 3,5 × 40,33 = 141,155 → 141,16
    expect(t.fisicoFinanceiro).toBeCloseTo(92.2, 2); // 6.826,16 ÷ 7.403,30
  });
});

describe("aprovação", () => {
  const m = { status: "enviada", enviada_por: "eng1" };
  it("admin aprova qualquer uma; engenheiro só se não foi quem enviou; inspetor nunca", () => {
    expect(podeAprovar(m, { id: "eng1", papel: "engenheiro" })).toBe(false);
    expect(podeAprovar(m, { id: "eng2", papel: "engenheiro" })).toBe(true);
    expect(podeAprovar(m, { id: "eng1", papel: "admin_empresa" })).toBe(true);
    expect(podeAprovar(m, { id: "x", papel: "inspetor" })).toBe(false);
    expect(podeAprovar({ ...m, status: "rascunho" }, { id: "eng2", papel: "engenheiro" })).toBe(
      false,
    );
  });
});

describe("sugestões", () => {
  it("período: depois da última medição até o fim do mês", () => {
    expect(periodoSugerido("2026-06-30", "2026-06-01", "2026-07-15")).toEqual({
      inicio: "2026-07-01",
      fim: "2026-07-31",
    });
    expect(periodoSugerido(null, "2026-06-10", "2026-07-15")).toEqual({
      inicio: "2026-06-10",
      fim: "2026-06-30",
    });
    expect(periodoSugerido(null, null, "2026-07-15")).toEqual({
      inicio: "2026-07-01",
      fim: "2026-07-31",
    });
    expect(proximoNumeroMedicao([{ numero: 1 }, { numero: 2 }])).toBe(3);
  });

  const tarefa = (id: string, inicio: string, termino: string, executado: number): Tarefa => ({
    id,
    empreendimento_id: "e",
    local_id: null,
    empreiteiro_id: null,
    agrupador: "",
    pacote: "",
    nome: id,
    inicio,
    termino,
    peso: null,
    executado,
    concluida_em: executado >= 100 ? termino : null,
    causa_nao_cumprimento: "",
    responsavel_empreiteiro_id: null,
    responsavel_usuario_id: null,
    responsavel_nome: "",
    acao_corretiva: "",
    codigo_sequencia: "ap.alvenaria",
    observacao: "",
  });
  // duas tarefas de mesma duração: 10 dias cada
  const ts = [
    tarefa("t1", "2026-06-01", "2026-06-10", 100),
    tarefa("t2", "2026-06-11", "2026-06-20", 60),
  ];
  const avancos: Avanco[] = [
    { tarefa_id: "t1", data: "2026-05-31", executado: 0 },
    { tarefa_id: "t1", data: "2026-06-10", executado: 100 },
    { tarefa_id: "t2", data: "2026-06-20", executado: 40 },
  ];

  it("% executado ponderado pela duração", () => {
    expect(executadoPonderado(ts, avancos, "2026-06-30", "2026-07-15")).toBe(70); // (100 + 40) / 2
    expect(executadoPonderado(ts, avancos, "2026-05-31", "2026-07-15")).toBe(0);
  });

  it("quantidade sugerida = contratado × avanço do período", () => {
    expect(
      sugestaoPeloPlanner(
        100,
        ts,
        avancos,
        { inicio: "2026-06-01", fim: "2026-06-30" },
        "2026-07-15",
      ),
    ).toBe(70);
    // período seguinte: de 70% para 80% (o atual: (100 + 60) / 2)
    expect(
      sugestaoPeloPlanner(
        100,
        ts,
        avancos,
        { inicio: "2026-07-01", fim: "2026-07-31" },
        "2026-07-15",
      ),
    ).toBe(10);
    expect(
      sugestaoPeloPlanner(
        100,
        [],
        avancos,
        { inicio: "2026-06-01", fim: "2026-06-30" },
        "2026-07-15",
      ),
    ).toBeNull();
  });

  it("nome do anexo seguro para o Storage", () => {
    expect(nomeArquivoAnexo("Foto da laje — 3º pav.JPG")).toBe("Foto-da-laje-3-pav.JPG");
  });
});

describe("PDF do boletim", () => {
  it("gera o PDF com itens, totais e justificativas", async () => {
    const { gerarPdfBoletim, nomeArquivoBoletim } = await import("@/lib/medicoes-pdf");
    const linhas = linhasDoBoletim(itensContrato, medicoes, { id: "m3", numero: 3 }, [
      im("ca", 25, "Área a mais no térreo"),
      im("cb", 1),
    ]).map((l, k) => ({
      ...l,
      numero: `1.${k + 1}`,
      descricao: `Serviço ${k + 1}`,
      unidade: "M2",
    }));
    const blob = await gerarPdfBoletim({
      empresa: "Construtora Exemplo",
      empreendimento: "Residencial Jardins",
      contrato: { numero: "CT-001", objeto: "Alvenaria", retencao: 5 },
      empreiteiro: "Alvenarias Silva",
      medicao: {
        numero: 3,
        periodo_inicio: "2026-08-01",
        periodo_fim: "2026-08-31",
        status: "enviada",
        descricao_descontos: "",
        observacoes: "Conferido em campo",
      },
      linhas,
      totais: totaisDoBoletim(linhas, 5, 0),
      emissao: "2026-09-02",
    });
    const bytes = await new Promise<Uint8Array>((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
      r.onerror = falha;
      r.readAsArrayBuffer(blob);
    });
    expect(new TextDecoder("latin1").decode(bytes).startsWith("%PDF")).toBe(true);
    expect(nomeArquivoBoletim("CT-001", 3)).toBe("boletim-CT-001-medicao-3.pdf");
    if (process.env["BM_PDF"])
      (await import("node:fs")).writeFileSync(process.env["BM_PDF"], bytes);
  });
});
