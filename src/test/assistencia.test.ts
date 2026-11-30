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
