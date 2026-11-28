import { describe, expect, it } from "vitest";
import type { Local } from "@/lib/empreendimentos";
import type { Tarefa } from "@/lib/last-planner";
import { marcasDeTempo, montarLob, ordemDasLinhas } from "@/lib/linha-de-balanco";

const loc = (
  id: string,
  tipo: Local["tipo"],
  pai_id: string | null,
  nome = id,
  ordem = 0,
): Local => ({ id, empreendimento_id: "e", pai_id, tipo, nome, ordem });
const locais = [
  loc("tA", "torre", null, "Torre A", 1),
  loc("p1", "pavimento", "tA", "1º pavimento", 1),
  loc("p2", "pavimento", "tA", "2º pavimento", 2),
  loc("p10", "pavimento", "tA", "10º pavimento", 10),
  loc("ter", "pavimento", "tA", "Térreo", 0),
  loc("u101", "unidade", "p1", "101", 1),
  loc("hall", "area_comum", "tA", "Hall", 50),
  loc("pisc", "area_comum", null, "Piscina", 99),
];
let n = 0;
const t = (
  codigo: string,
  pacote: string,
  local: string | null,
  inicio: string,
  termino: string,
  executado = 0,
  agrupador = "Apartamento",
): Tarefa => ({
  id: `t${++n}`,
  empreendimento_id: "e",
  local_id: local,
  empreiteiro_id: null,
  agrupador,
  pacote,
  nome: pacote,
  inicio,
  termino,
  peso: null,
  executado,
  concluida_em: null,
  causa_nao_cumprimento: "",
  observacao: "",
  codigo_sequencia: codigo,
});

describe("ordem das linhas", () => {
  it("do pavimento mais alto ao térreo, áreas e torre inteira depois, geral por último", () => {
    expect(ordemDasLinhas(locais).map((l) => l.rotulo)).toEqual([
      "10º pavimento",
      "2º pavimento",
      "1º pavimento",
      "Térreo",
      "Hall",
      "Torre A (inteira)",
      "Piscina",
      "Empreendimento todo",
    ]);
  });
});

describe("montar a linha de balanço", () => {
  const ts = [
    t("ap.emboco-int", "Emboço interno", "p2", "2026-02-09", "2026-02-13", 0),
    t("ap.emboco-int", "Emboço interno", "p1", "2026-02-02", "2026-02-06", 100),
    t("ap.alvenaria", "Alvenarias", "u101", "2026-01-26", "2026-01-30", 50), // unidade → linha do pavimento
    t("", "Limpeza do canteiro", null, "2026-01-27", "2026-01-28", 0),
    t("fac.textura", "Textura", null, "2026-03-02", "2026-03-20", 0, "Fachada"),
  ];
  const lob = montarLob(ts, locais, "2026-02-10", { agrupador: "Apartamento" })!;

  it("só as linhas com tarefas, na ordem da estrutura", () => {
    expect(lob.linhas.map((l) => l.chave)).toEqual(["p2", "p1", "geral"]);
  });

  it("serviços na ordem do sequenciamento (cor fixa), avulsos no fim", () => {
    expect(lob.servicos.map((s) => [s.nome, s.slot])).toEqual([
      ["Alvenarias", 0],
      ["Emboço interno", 1],
      ["Limpeza do canteiro", 2],
    ]);
  });

  it("itens do primeiro local ao último, executado ponderado e ritmo", () => {
    const emb = lob.servicos[1]!;
    expect(emb.itens.map((i) => i.linha)).toEqual([1, 0]); // 1º pav (linha 1) antes do 2º (linha 0)
    expect(emb.executado).toBe(50);
    expect(emb.ritmo).toBe(1); // 1 pavimento em 7 dias
    expect(lob.servicos[0]!.ritmo).toBeNull(); // um local só
  });

  it("período começa na segunda-feira e tem folga no fim", () => {
    expect(lob.inicio).toBe("2026-01-26");
    expect(lob.fim > "2026-02-13").toBe(true);
    expect(montarLob(ts, locais, "2026-02-10", { agrupador: "Inexistente" })).toBeNull();
  });

  it("status atrasado vem da data de hoje", () => {
    expect(lob.servicos[0]!.atrasados).toBe(1); // alvenaria venceu em 30/01 com 50%
  });
});

describe("marcas de tempo", () => {
  it("segundas-feiras e viradas de mês", () => {
    const m = marcasDeTempo("2026-01-26", "2026-02-15");
    expect(m.semanas).toEqual(["2026-01-26", "2026-02-02", "2026-02-09"]);
    expect(m.meses).toEqual(["2026-01-26", "2026-02-01"]);
  });
});
