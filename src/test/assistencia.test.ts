import { describe, expect, it } from "vitest";
import {
  anterioresDaUnidade,
  calcularGarantia,
  diasEmAberto,
  faltaParaIr,
  filtrarChamados,
  podeIr,
  prazoAtual,
  prazoSla,
  proximosStatus,
  rotuloAcao,
  seloSla,
  SISTEMAS_SUGERIDOS,
  SLA_SUGERIDO,
  somarAnos,
  type ChamadoLista,
  type StatusAt,
} from "@/lib/assistencia";
import { ATIVIDADES } from "@/lib/sequenciamento-padrao";

describe("fluxo de status (o mesmo do banco)", () => {
  it("caminho feliz e encerramentos", () => {
    const caminho: StatusAt[] = [
      "aberto",
      "triagem",
      "visita_agendada",
      "vistoriado",
      "em_execucao",
      "aguardando_aceite",
      "concluido",
    ];
    for (let i = 0; i < caminho.length - 1; i++)
      expect(podeIr(caminho[i]!, caminho[i + 1]!)).toBe(true);
    expect(podeIr("aberto", "em_execucao")).toBe(false);
    expect(podeIr("triagem", "vistoriado")).toBe(true); // vistoria sem agendar
    expect(podeIr("aguardando_aceite", "em_execucao")).toBe(true); // aceite recusado
    expect(podeIr("aguardando_aceite", "cancelado")).toBe(false);
    for (const fim of ["concluido", "cancelado", "improcedente"] as const)
      expect(proximosStatus(fim)).toEqual([]);
  });
  it("rótulos dos botões", () => {
    expect(rotuloAcao("aberto", "triagem")).toBe("Fazer triagem");
    expect(rotuloAcao("triagem", "visita_agendada")).toBe("Agendar visita");
    expect(rotuloAcao("vistoriado", "em_execucao")).toBe("Iniciar execução");
    expect(rotuloAcao("aguardando_aceite", "em_execucao")).toBe("Aceite recusado: refazer");
  });
  it("o que falta para cada passo", () => {
    expect(faltaParaIr("triagem", "visita_agendada", {})).toEqual(["Informe a data da visita."]);
    expect(faltaParaIr("triagem", "vistoriado", { parecer: "procedente" })).toEqual([]);
    expect(faltaParaIr("vistoriado", "em_execucao", { parecer: "improcedente" })).toHaveLength(1);
    expect(faltaParaIr("vistoriado", "improcedente", { justificativa: "ok" })).toHaveLength(1);
    expect(
      faltaParaIr("vistoriado", "improcedente", { justificativa: "Mau uso comprovado" }),
    ).toEqual([]);
    expect(faltaParaIr("aguardando_aceite", "concluido", {})).toEqual([
      "Colete a assinatura do cliente no aceite.",
    ]);
    expect(faltaParaIr("aberto", "concluido", {})[0]).toMatch(/Não dá para ir/);
  });
});

describe("garantia", () => {
  it("entrega + prazo do sistema", () => {
    expect(somarAnos("2024-02-29", 1)).toBe("2025-02-28");
    expect(somarAnos("2023-06-15", 1.5)).toBe("2024-12-15");
    expect(calcularGarantia("2023-06-15", 5, "2026-11-30")).toEqual({
      situacao: "dentro",
      ate: "2028-06-15",
      texto: "Dentro da garantia até 15/06/2028",
    });
    expect(calcularGarantia("2023-06-15", 2, "2026-11-30")).toMatchObject({
      situacao: "fora",
      ate: "2025-06-15",
    });
    expect(calcularGarantia("2023-06-15", 3, "2026-06-15").situacao).toBe("dentro"); // último dia ainda vale
    expect(calcularGarantia(null, 5, "2026-11-30").situacao).toBe("a_verificar");
    expect(calcularGarantia("2023-06-15", null, "2026-11-30").texto).toMatch(/escolha o sistema/);
  });
});

describe("SLA", () => {
  it("horas corridas e dias úteis (pula sábado e domingo, até o fim do dia)", () => {
    const sexta = "2026-11-27T10:00:00";
    expect(prazoSla(sexta, 4, "horas").getHours()).toBe(14);
    const d = prazoSla(sexta, 2, "dias_uteis"); // seg 30/11 e ter 01/12
    expect([d.getDate(), d.getMonth() + 1, d.getHours()]).toEqual([1, 12, 23]);
  });
  it("atendimento até a triagem, depois solução; selo no prazo, vence hoje ou vencido", () => {
    const base = {
      prioridade: "normal" as const,
      aberto_em: "2026-11-27T10:00:00",
      triagem_em: null,
    };
    expect(prazoAtual({ ...base, status: "aberto" }, SLA_SUGERIDO)!.tipo).toBe("atendimento");
    expect(prazoAtual({ ...base, status: "triagem" }, SLA_SUGERIDO)!.tipo).toBe("solucao");
    expect(prazoAtual({ ...base, status: "concluido" }, SLA_SUGERIDO)).toBeNull();
    // normal: 1º atendimento em 2 dias úteis → ter 01/12 23:59
    expect(
      seloSla({ ...base, status: "aberto" }, SLA_SUGERIDO, new Date("2026-11-30T09:00:00")),
    ).toBe("no_prazo");
    expect(
      seloSla({ ...base, status: "aberto" }, SLA_SUGERIDO, new Date("2026-12-01T09:00:00")),
    ).toBe("vence_hoje");
    expect(
      seloSla({ ...base, status: "aberto" }, SLA_SUGERIDO, new Date("2026-12-02T00:30:00")),
    ).toBe("vencido");
    expect(seloSla({ ...base, status: "aberto" }, [], new Date())).toBeNull();
  });
  it("dias em aberto até hoje ou até o encerramento", () => {
    expect(
      diasEmAberto({ aberto_em: "2026-11-20T10:00:00" }, new Date("2026-11-30T08:00:00")),
    ).toBe(10);
    expect(
      diasEmAberto({ aberto_em: "2026-11-20T10:00:00", concluido_em: "2026-11-22T18:00:00" }),
    ).toBe(2);
  });
});

const ch = (p: Partial<ChamadoLista>): ChamadoLista => ({
  id: "x",
  numero: 1,
  local_id: "u1",
  local_nome: "Apto 101",
  sistema_nome: "Impermeabilização",
  status: "aberto",
  prioridade: "normal",
  aberto_em: "2026-11-27T10:00:00",
  triagem_em: null,
  descricao: "Infiltração no banheiro",
  solicitante_nome: "Maria",
  responsavel_id: null,
  criado_por: null,
  ...p,
});

describe("reincidência e filtros", () => {
  const lista = [
    ch({ id: "a", aberto_em: "2026-01-10T10:00:00" }),
    ch({ id: "b", sistema_nome: "Pintura interna", aberto_em: "2026-05-10T10:00:00" }),
    ch({ id: "c", local_id: "u2", local_nome: "Apto 202" }),
    ch({ id: "d", status: "concluido", prioridade: "urgente", responsavel_id: "eu", numero: 7 }),
  ];
  it("anteriores da mesma unidade e do mesmo sistema (sem acento e maiúsculas)", () => {
    const r = anterioresDaUnidade(lista, "u1", "impermeabilizacao", "d");
    expect(r.todos.map((c) => c.id)).toEqual(["b", "a"]);
    expect(r.mesmoSistema.map((c) => c.id)).toEqual(["a"]);
    expect(anterioresDaUnidade(lista, "u1", "").mesmoSistema).toEqual([]);
  });
  it("busca, status, prioridade, sistema, unidade, SLA vencido e minhas", () => {
    const agora = new Date("2026-12-10T10:00:00");
    const ids = (f: Parameters<typeof filtrarChamados>[1]) =>
      filtrarChamados(lista, f, SLA_SUGERIDO, agora).map((c) => c.id);
    expect(ids({ status: "abertos" })).toEqual(["a", "b", "c"]);
    expect(ids({ status: "concluido" })).toEqual(["d"]);
    expect(ids({ prioridade: "urgente" })).toEqual(["d"]);
    expect(ids({ sistema: "Pintura interna" })).toEqual(["b"]);
    expect(ids({ localId: "u2" })).toEqual(["c"]);
    expect(ids({ slaVencido: true })).toEqual(["a", "b", "c"]);
    expect(ids({ minhas: "eu" })).toEqual(["d"]);
    expect(ids({ q: "apto 202" })).toEqual(["c"]);
    expect(ids({ q: "7" })).toEqual(["d"]);
  });
});

describe("sugestões iniciais", () => {
  it("todas as atividades ligadas existem no sequenciamento padrão", () => {
    const codigos = new Set(ATIVIDADES.map((a) => a.codigo));
    for (const s of SISTEMAS_SUGERIDOS)
      for (const c of s.codigos) expect(codigos.has(c), `${s.nome}: ${c}`).toBe(true);
    expect(new Set(SISTEMAS_SUGERIDOS.map((s) => s.nome)).size).toBe(SISTEMAS_SUGERIDOS.length);
    expect(SLA_SUGERIDO.map((r) => r.prioridade)).toEqual(["urgente", "alta", "normal", "baixa"]);
  });
});

describe("progresso e rastreabilidade", () => {
  it("progresso pela etapa; encerrado = 100", async () => {
    const { progressoAt } = await import("@/lib/assistencia");
    expect(progressoAt("aberto")).toBe(0);
    expect(progressoAt("vistoriado")).toBe(50);
    expect(progressoAt("aguardando_aceite")).toBe(83);
    expect(progressoAt("improcedente")).toBe(100);
  });
  it("só os registros das atividades do chamado (ou todos, sem atividade)", async () => {
    const { ligadosAsAtividades } = await import("@/lib/assistencia");
    const fvs = [
      { id: "1", codigos: ["ap.ceramica"] },
      { id: "2", codigos: ["ap.pintura-2"] },
    ];
    expect(
      ligadosAsAtividades(fvs, (f) => f.codigos, ["ap.ceramica"]).ligados.map((f) => f.id),
    ).toEqual(["1"]);
    expect(ligadosAsAtividades(fvs, (f) => f.codigos, [""])).toEqual({
      ligados: fvs,
      filtrado: false,
    });
  });
});

describe("agenda de visitas", () => {
  it("agrupa por dia (hora local), em ordem, só visitas agendadas e do técnico escolhido", async () => {
    const { visitasDaSemana } = await import("@/lib/assistencia");
    const v = (
      id: string,
      quando: string | null,
      resp: string | null,
      status: StatusAt = "visita_agendada",
    ) => ({
      id,
      status,
      visita_agendada_para: quando ? new Date(quando).toISOString() : null,
      responsavel_id: resp,
    });
    const lista = [
      v("b", "2026-11-30T15:00:00", "t1"),
      v("a", "2026-11-30T09:00:00", "t2"),
      v("c", "2026-12-02T10:00:00", null),
      v("d", "2026-11-30T10:00:00", "t1", "vistoriado"), // já vistoriado: sai da agenda
      v("e", "2026-12-08T10:00:00", "t1"), // semana seguinte
    ];
    const semana = visitasDaSemana(lista, "2026-11-30");
    expect(semana).toHaveLength(7);
    expect(semana[0]!.visitas.map((x) => x.id)).toEqual(["a", "b"]);
    expect(semana[2]!.visitas.map((x) => x.id)).toEqual(["c"]);
    expect(semana.flatMap((g) => g.visitas).map((x) => x.id)).not.toContain("e");
    expect(visitasDaSemana(lista, "2026-11-30", 7, "t1")[0]!.visitas.map((x) => x.id)).toEqual([
      "b",
    ]);
    expect(visitasDaSemana(lista, "2026-11-30", 7, "")[2]!.visitas.map((x) => x.id)).toEqual(["c"]);
    expect(visitasDaSemana(lista, "2026-12-02", 1)).toEqual([
      { dia: "2026-12-02", visitas: [lista[2]] },
    ]);
  });
});

describe("PDFs da AT", () => {
  it("gera comprovante de abertura, laudo (com improcedência) e termo de aceite", async () => {
    const { gerarPdfAt, nomeArquivoAt } = await import("@/lib/assistencia-pdf");
    const chamado = {
      id: "c1",
      numero: 12,
      status: "improcedente",
      prioridade: "alta",
      canal: "whatsapp",
      solicitante_nome: "Maria Souza",
      solicitante_telefone: "11 99999-0000",
      solicitante_email: "maria@exemplo.com",
      solicitante_documento: "123.456.789-00",
      solicitante_relacao: "proprietario",
      descricao: "Infiltração no teto do banheiro social, mancha crescendo há 2 semanas.",
      sistema_nome: "Impermeabilização",
      garantia: "dentro",
      garantia_ate: "2028-06-15",
      aberto_em: "2026-11-20T10:00:00Z",
      vistoriado_em: "2026-11-22T14:00:00Z",
      execucao_inicio: null,
      concluido_em: null,
      aceite_em: null,
      parecer: "improcedente",
      causa: "mau_uso",
      parecer_texto: "Ralo obstruído por resíduos de obra do proprietário.",
      justificativa:
        "Dano causado por obstrução do ralo pelo morador; não há falha da impermeabilização.",
      execucao_por: null,
      solucao: "Limpeza do ralo e troca do rejunte.",
      checklist: [{ text: "Teste de estanqueidade", result: "C" }],
      abertura_assinatura: null,
      abertura_nome: "",
      tecnico_assinatura: null,
      tecnico_nome: "Carlos",
      aceite_assinatura: null,
      aceite_nome: "",
    } as unknown as Parameters<typeof gerarPdfAt>[1]["chamado"];
    for (const tipo of ["abertura", "laudo", "conclusao"] as const) {
      const blob = await gerarPdfAt(tipo, {
        empresa: "Construtora Exemplo",
        empreendimento: "Residencial Aurora",
        local: "Torre A › 3º › Apto 301",
        chamado,
        responsavel: "Carlos",
        empreiteiro: "",
        fotos: [],
        emissao: "2026-11-30",
      });
      const bytes = await new Promise<Uint8Array>((ok, falha) => {
        const r = new FileReader();
        r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
        r.onerror = falha;
        r.readAsArrayBuffer(blob);
      });
      expect(new TextDecoder("latin1").decode(bytes).startsWith("%PDF"), tipo).toBe(true);
      if (process.env["AT_PDF"])
        (await import("node:fs")).writeFileSync(`${process.env["AT_PDF"]}/at-${tipo}.pdf`, bytes);
    }
    expect(nomeArquivoAt("laudo", 12)).toBe("laudo-AT-0012.pdf");
    expect(nomeArquivoAt("conclusao", 12)).toBe("termo-aceite-AT-0012.pdf");
  });
});

describe("feriados, prazo por empreendimento e entrega das áreas comuns", () => {
  it("Páscoa e feriados nacionais (Consciência Negra desde 2024)", async () => {
    const { pascoa, feriadosNacionais } = await import("@/lib/assistencia");
    expect(pascoa(2024)).toBe("2024-03-31");
    expect(pascoa(2025)).toBe("2025-04-20");
    expect(pascoa(2026)).toBe("2026-04-05");
    const f26 = feriadosNacionais(2026);
    expect(f26.find((f) => f.nome === "Sexta-feira Santa")!.data).toBe("2026-04-03");
    expect(f26.map((f) => f.data)).toContain("2026-11-20");
    expect(feriadosNacionais(2023).map((f) => f.data)).not.toContain("2023-11-20");
    expect(f26).toHaveLength(10);
  });
  it("dias úteis pulam os feriados", () => {
    // qui 19/11/2026 + 1 dia útil: sex 20/11 é feriado → seg 23/11
    const sem = prazoSla("2026-11-19T10:00:00", 1, "dias_uteis");
    const com = prazoSla("2026-11-19T10:00:00", 1, "dias_uteis", new Set(["2026-11-20"]));
    expect(sem.getDate()).toBe(20);
    expect(com.getDate()).toBe(23);
    const c = {
      status: "aberto" as const,
      prioridade: "normal" as const,
      aberto_em: "2026-11-18T10:00:00",
      triagem_em: null,
    };
    // normal: 2 dias úteis → sem feriado vence sex 20; com feriado, seg 23
    expect(seloSla(c, SLA_SUGERIDO, new Date("2026-11-21T10:00:00"))).toBe("vencido");
    expect(seloSla(c, SLA_SUGERIDO, new Date("2026-11-21T10:00:00"), new Set(["2026-11-20"]))).toBe(
      "no_prazo",
    );
  });
  it("prazo do empreendimento sobrepõe o da empresa; entrega por tipo de local", async () => {
    const { prazoDoSistema, entregaParaGarantia } = await import("@/lib/assistencia");
    const s = { id: "s1", prazo_anos: 5 };
    expect(prazoDoSistema(s, [])).toBe(5);
    expect(prazoDoSistema(s, [{ sistema_id: "s1", prazo_anos: "10.0" }])).toBe(10);
    expect(prazoDoSistema(null, [])).toBeNull();
    const base = { vistoria: "2023-06-15", areasComuns: "2023-01-10", manual: "" };
    expect(entregaParaGarantia({ ...base, tipoLocal: "unidade" })).toEqual({
      data: "2023-06-15",
      origem: "vistoria",
    });
    expect(entregaParaGarantia({ ...base, tipoLocal: "area_comum" })).toEqual({
      data: "2023-01-10",
      origem: "empreendimento",
    });
    expect(
      entregaParaGarantia({
        tipoLocal: "area_comum",
        vistoria: null,
        areasComuns: null,
        manual: "2022-12-01",
      }),
    ).toEqual({
      data: "2022-12-01",
      origem: "manual",
    });
    expect(
      entregaParaGarantia({ tipoLocal: "unidade", vistoria: null, areasComuns: null, manual: "" })
        .data,
    ).toBeNull();
  });
});

describe("portal do cliente", () => {
  it("etapas feitas, a atual e as próximas", async () => {
    const { etapasDoCliente } = await import("@/lib/assistencia");
    const e = etapasDoCliente({
      status: "aguardando_aceite",
      aberto_em: "2026-11-20T10:00:00Z",
      triagem_em: "2026-11-21T10:00:00Z",
      visita_agendada_para: null,
      vistoriado_em: "2026-11-22T10:00:00Z",
      execucao_inicio: "2026-11-24T10:00:00Z",
      concluido_em: null,
    });
    expect(e.map((x) => [x.rotulo, x.feita, x.atual])).toEqual([
      ["Chamado recebido", true, false],
      ["Análise da equipe", true, false],
      ["Vistoria técnica", true, false],
      ["Reparo", true, false],
      ["Aguardando seu aceite", false, true],
    ]);
  });
});
