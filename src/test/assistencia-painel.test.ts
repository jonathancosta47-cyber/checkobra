import { describe, expect, it } from "vitest";
import {
  custosPor,
  indicadores,
  licoesAprendidas,
  pareto,
  paretoPorCausa,
  paretoPorSistema,
  porUnidade,
  totalDoCusto,
  type ChamadoPainel,
} from "@/lib/assistencia-painel";
import { SLA_SUGERIDO } from "@/lib/assistencia";

const c = (p: Partial<ChamadoPainel>): ChamadoPainel => ({
  id: "x",
  status: "aberto",
  prioridade: "normal",
  aberto_em: "2026-11-02T10:00:00",
  triagem_em: null,
  concluido_em: null,
  local_id: "u1",
  local_nome: "Apto 101",
  sistema_nome: "Impermeabilização",
  codigo_sequencia: "",
  parecer: null,
  causa: null,
  empreiteiro_id: null,
  ...p,
});

const lista = [
  c({ id: "a", triagem_em: "2026-11-02T16:00:00" }), // aberto há muito → SLA vencido (normal: 2 dias úteis)
  c({
    id: "b",
    status: "concluido",
    triagem_em: "2026-11-03T10:00:00",
    concluido_em: "2026-11-12T10:00:00",
    parecer: "procedente",
    causa: "execucao",
    codigo_sequencia: "ap.imperm-umida",
    empreiteiro_id: "e1",
  }),
  c({
    id: "c",
    status: "improcedente",
    local_id: "u2",
    local_nome: "Apto 202",
    sistema_nome: "Pintura interna",
    parecer: "improcedente",
    causa: "mau_uso",
  }),
  c({
    id: "d",
    status: "em_execucao",
    aberto_em: "2026-11-25T10:00:00",
    triagem_em: "2026-11-25T12:00:00",
    parecer: "parcial",
    causa: "execucao",
    codigo_sequencia: "ap.imperm-umida",
  }),
  c({
    id: "e",
    status: "concluido",
    local_id: "u2",
    local_nome: "Apto 202",
    sistema_nome: "Revestimentos cerâmicos e rejuntes",
    aberto_em: "2026-10-01T10:00:00",
    concluido_em: "2026-10-05T10:00:00",
    parecer: "procedente",
    causa: "material",
    codigo_sequencia: "ap.ceramica",
  }),
];
const AGORA = new Date("2026-11-30T10:00:00");

describe("indicadores", () => {
  it("abertos, SLA vencido, concluídos no mês, tempos médios e % procedente", () => {
    const i = indicadores(lista, SLA_SUGERIDO, AGORA);
    expect(i.abertos).toBe(2); // a, d
    expect(i.slaVencido).toBe(1); // a (d está dentro dos 15 dias úteis)
    expect(i.concluidosNoMes).toBe(1); // b (e foi em outubro)
    expect(i.mediaAtendimentoHoras).toBeCloseTo((6 + 24 + 2) / 3, 5);
    expect(i.mediaSolucaoDias).toBeCloseTo((10 + 4) / 2, 5);
    expect(i.pctProcedente).toBeCloseTo(75, 5); // b, d (parcial), e de 4 com parecer
    expect(indicadores([], SLA_SUGERIDO, AGORA)).toMatchObject({
      mediaAtendimentoHoras: null,
      pctProcedente: null,
    });
  });
});

describe("Pareto e unidades", () => {
  it("maiores primeiro com % acumulado", () => {
    expect(pareto(["b", "a", "b", "c", "b", "a"])).toEqual([
      { rotulo: "b", qtd: 3, pctAcumulado: 50 },
      { rotulo: "a", qtd: 2, pctAcumulado: 83 },
      { rotulo: "c", qtd: 1, pctAcumulado: 100 },
    ]);
    expect(paretoPorSistema(lista)[0]).toEqual({
      rotulo: "Impermeabilização",
      qtd: 3,
      pctAcumulado: 60,
    });
    expect(paretoPorCausa(lista).map((p) => [p.rotulo, p.qtd])).toEqual([
      ["Falha de execução", 2],
      ["Defeito de material", 1],
      ["Mau uso", 1],
    ]);
  });
  it("chamados por unidade com reincidência no mesmo sistema", () => {
    expect(porUnidade(lista)).toEqual([
      {
        local_id: "u1",
        local_nome: "Apto 101",
        qtd: 3,
        reincidencias: 2,
        sistemaReincidente: ["Impermeabilização"],
      },
      { local_id: "u2", local_nome: "Apto 202", qtd: 2, reincidencias: 0, sistemaReincidente: [] },
    ]);
  });
});

describe("custos e lições aprendidas", () => {
  const custos = [
    { chamado_id: "b", material: 120.5, mao_de_obra: 300, empreiteiro: 0 },
    { chamado_id: "d", material: "80.10", mao_de_obra: 0, empreiteiro: 500 },
    { chamado_id: "e", material: 40, mao_de_obra: 0, empreiteiro: 0 },
    { chamado_id: "fora", material: 999, mao_de_obra: 0, empreiteiro: 0 }, // de outro empreendimento
  ];
  it("soma em centavos por causa e por empreiteiro", () => {
    expect(totalDoCusto(custos[1]!)).toBe(58010n);
    expect(custosPor(lista, custos, "causa", () => "")).toEqual([
      { rotulo: "Falha de execução", total: 100060n },
      { rotulo: "Defeito de material", total: 4000n },
    ]);
    expect(
      custosPor(lista, custos, "empreiteiro", (id) => (id === "e1" ? "Impermeabiliza Já" : "?")),
    ).toEqual([
      { rotulo: "Equipe própria", total: 62010n },
      { rotulo: "Impermeabiliza Já", total: 42050n },
    ]);
  });
  it("atividades com mais chamados procedentes por falha de execução", () => {
    expect(licoesAprendidas(lista)).toEqual([{ codigo: "ap.imperm-umida", qtd: 2 }]);
  });
});
