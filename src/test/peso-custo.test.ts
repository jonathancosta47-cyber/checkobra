import { describe, expect, it } from "vitest";
import { calcularOrcamento, type ItemOrcamento } from "@/lib/orcamento";
import type { Avanco, Tarefa } from "@/lib/last-planner";
import {
  distribuirPesos,
  fisicoFinanceiro,
  pesosParaGravar,
  PESO_MINIMO,
  valorPorAtividade,
} from "@/lib/peso-custo";

let n = 0;
const item = (e: Partial<ItemOrcamento>): ItemOrcamento => ({
  id: `i${++n}`,
  pai_id: null,
  ordem: n,
  numero: "",
  nivel: 1,
  tipo: "item",
  fonte: "PROPRIO",
  codigo: "",
  descricao: `Item ${n}`,
  unidade: "UN",
  quantidade: 1,
  custo_unitario: 0,
  bdi_percentual: null,
  observacao: "",
  codigo_sequencia: "",
  agrupador: "",
  ...e,
});
const tarefa = (
  id: string,
  codigo: string,
  inicio: string,
  termino: string,
  extra: Partial<Tarefa> = {},
): Tarefa => ({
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
  executado: 0,
  concluida_em: null,
  causa_nao_cumprimento: "",
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
  codigo_sequencia: codigo,
  observacao: "",
  ...extra,
});

describe("valor orçado por atividade", () => {
  it("o item usa a própria atividade ou herda a da etapa; soma o preço com BDI", () => {
    const itens = [
      item({ id: "e1", tipo: "etapa", codigo_sequencia: "ap.alvenaria" }),
      item({ pai_id: "e1", custo_unitario: 100 }), // herda: 125,00 com BDI
      item({ pai_id: "e1", custo_unitario: 40, codigo_sequencia: "ap.encunhamento" }), // 50,00
      item({ custo_unitario: 8 }), // sem atividade: 10,00
    ];
    const { raiz } = calcularOrcamento(itens, 25);
    expect(Object.fromEntries(valorPorAtividade(raiz))).toEqual({
      "ap.alvenaria": 12500n,
      "ap.encunhamento": 5000n,
      "": 1000n,
    });
  });
});

describe("distribuição do custo entre as tarefas", () => {
  it("divide pela duração e a soma bate com o orçado ao centavo", () => {
    const valores = new Map([
      ["ap.alvenaria", 100000n], // R$ 1.000,00
      ["ap.reboco", 50000n], // sem tarefa programada
      ["", 777n],
    ]);
    const ts = [
      tarefa("p1", "ap.alvenaria", "2026-03-02", "2026-03-04"), // 3 dias
      tarefa("p2", "ap.alvenaria", "2026-03-05", "2026-03-11"), // 7 dias
      tarefa("p3", "ap.alvenaria", "2026-03-12", "2026-03-13"), // 2 dias
      tarefa("x", "ap.pintura", "2026-03-02", "2026-03-04"), // atividade sem valor
      tarefa("y", "", "2026-03-02", "2026-03-04"), // avulsa
    ];
    const d = distribuirPesos(ts, valores);
    expect(d.pesos.get("p1")).toBe(25000n); // 3/12
    expect(d.pesos.get("p2")).toBe(58333n); // 7/12 = 583,333… → 583,33
    expect(d.pesos.get("p3")).toBe(16667n); // a sobra vai para a última
    expect([...d.pesos.values()].reduce((s, v) => s + v, 0n)).toBe(100000n);
    expect(d.semValor).toEqual(["x", "y"]);
    expect(d.semTarefa).toEqual([{ codigo: "ap.reboco", valor: 50000n }]);
    expect(d.semAtividade).toBe(777n);
    expect(pesosParaGravar(ts, d)).toEqual([
      { id: "p1", peso: 250 },
      { id: "p2", peso: 583.33 },
      { id: "p3", peso: 166.67 },
      { id: "x", peso: PESO_MINIMO },
      { id: "y", peso: PESO_MINIMO },
    ]);
  });
});

describe("físico-financeiro por mês", () => {
  // tarefa de 1/3 a 30/4 (61 dias) valendo R$ 6.100,00; hoje = 15/4
  const t = tarefa("t", "ap.alvenaria", "2026-03-01", "2026-04-30", { executado: 60 });
  const pesos = new Map([["t", 610000n]]);
  const avancos: Avanco[] = [
    { tarefa_id: "t", data: "2026-03-20", executado: 30 },
    { tarefa_id: "t", data: "2026-03-31", executado: 40 },
  ];
  const meses = fisicoFinanceiro([t], pesos, avancos, "2026-04-15");

  it("previsto pelas datas, proporcional aos dias do mês", () => {
    expect(meses.map((m) => m.mes)).toEqual(["2026-03-01", "2026-04-01"]);
    expect(meses[0]!.previsto).toBe(310000n); // 31 de 61 dias
    expect(meses[1]!.previsto).toBe(300000n);
    expect(meses[1]!.previstoAcumulado).toBe(610000n);
  });

  it("executado pela variação do % executado no mês, até hoje", () => {
    expect(meses[0]!.executado).toBe(244000n); // 40% em março
    expect(meses[1]!.executado).toBe(122000n); // de 40% para 60% (o atual) em abril
    expect(meses[1]!.executadoAcumulado).toBe(366000n);
  });

  it("meses futuros sem executado; sem tarefas com valor, vazio", () => {
    const m = fisicoFinanceiro([t], pesos, avancos, "2026-03-10");
    expect(m[1]).toMatchObject({ executado: null, executadoAcumulado: null });
    expect(fisicoFinanceiro([t], new Map(), avancos, "2026-04-15")).toEqual([]);
  });
});
