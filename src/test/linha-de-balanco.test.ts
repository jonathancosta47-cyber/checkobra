import { describe, expect, it } from "vitest";
import type { Local } from "@/lib/empreendimentos";
import type { Tarefa } from "@/lib/last-planner";
import {
  datasReais,
  desvioDaTarefa,
  marcasDeTempo,
  montarLob,
  ordemDasLinhas,
  linhaDoLocal,
  rotuloDesvio,
} from "@/lib/linha-de-balanco";
import type { Avanco } from "@/lib/last-planner";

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
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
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

describe("datas reais e desvios", () => {
  const av = (tarefa_id: string, data: string, executado: number): Avanco => ({
    tarefa_id,
    data,
    executado,
  });
  const avancos = [
    av("a", "2026-02-03", 0), // avanço zerado não conta como início
    av("a", "2026-02-05", 20),
    av("a", "2026-02-04", 10),
    av("b", "2026-02-02", 30),
    av("outra", "2026-01-01", 50),
  ];

  it("início = primeiro avanço > 0; término = conclusão", () => {
    expect(datasReais({ id: "a", concluida_em: "2026-02-10" }, avancos, "2026-02-20")).toEqual({
      inicio: "2026-02-04",
      termino: "2026-02-10",
      emAndamento: false,
      fim: "2026-02-10",
    });
  });

  it("começou e não terminou: em andamento até hoje", () => {
    expect(datasReais({ id: "b", concluida_em: null }, avancos, "2026-02-12")).toEqual({
      inicio: "2026-02-02",
      termino: null,
      emAndamento: true,
      fim: "2026-02-12",
    });
  });

  it("não iniciada; e concluída sem avanço registrado começa e termina no mesmo dia", () => {
    expect(datasReais({ id: "c", concluida_em: null }, avancos, "2026-02-12")).toEqual({
      inicio: null,
      termino: null,
      emAndamento: false,
      fim: null,
    });
    expect(datasReais({ id: "c", concluida_em: "2026-02-09" }, avancos, "2026-02-12").inicio).toBe(
      "2026-02-09",
    );
  });

  it("desvio em dias: + atrasado, − adiantado", () => {
    const planejada = { inicio: "2026-02-02", termino: "2026-02-06" };
    const r = datasReais({ id: "a", concluida_em: "2026-02-10" }, avancos, "2026-02-20");
    expect(desvioDaTarefa(planejada, r)).toEqual({ inicio: 2, termino: 4 });
    const cedo = datasReais({ id: "b", concluida_em: "2026-02-05" }, avancos, "2026-02-20");
    expect(desvioDaTarefa({ inicio: "2026-02-04", termino: "2026-02-06" }, cedo)).toEqual({
      inicio: -2,
      termino: -1,
    });
    expect(rotuloDesvio(4)).toBe("+4 dias (atrasado)");
    expect(rotuloDesvio(-1)).toBe("−1 dia (adiantado)");
    expect(rotuloDesvio(0)).toBe("no prazo");
    expect(rotuloDesvio(null)).toBe("—");
  });

  it("na linha de balanço: ritmo real, desvio médio de término e período que cobre o real", () => {
    const e1 = t("ap.reboco", "Reboco", "p1", "2026-03-02", "2026-03-06", 100);
    const e2 = t("ap.reboco", "Reboco", "p2", "2026-03-09", "2026-03-13", 100);
    const e3 = t("ap.reboco", "Reboco", "p10", "2026-03-16", "2026-03-20", 40);
    e1.concluida_em = "2026-03-08"; // +2
    e2.concluida_em = "2026-03-17"; // +4
    const lob = montarLob([e1, e2, e3], locais, "2026-04-03", {}, [
      av(e1.id, "2026-03-03", 30),
      av(e2.id, "2026-03-16", 20), // começou 14 dias depois do 1º pav
      av(e3.id, "2026-03-30", 40), // começou 27 dias depois do 1º pav, segue em andamento
    ])!;
    const s = lob.servicos[0]!;
    expect(s.ritmo).toBe(1); // 2 pavimentos em 14 dias
    expect(s.ritmoReal).toBeCloseTo(2 / (27 / 7)); // 2 pavimentos em 27 dias
    expect(s.desvioMedioTermino).toBe(3);
    const it3 = s.itens.find((i) => i.tarefa.id === e3.id)!;
    expect(it3.real).toMatchObject({ emAndamento: true, fim: "2026-04-03" });
    expect(it3.desvio).toEqual({ inicio: 14, termino: null });
    expect(lob.fim >= "2026-04-03").toBe(true); // a faixa real em andamento cabe no gráfico
  });
});

describe("locais fora do padrão torre › pavimento", () => {
  const locs = [
    loc("tA", "torre", null, "Torre A", 1),
    loc("cob", "pavimento", "tA", "Cobertura", 30),
    loc("bar", "pavimento", "tA", "Barrilete", 29),
    loc("p3", "pavimento", "tA", "3º Pavimento", 3),
    loc("ter", "pavimento", "tA", "Térreo", 0),
    loc("ss1", "pavimento", "tA", "Subsolo 1", -1),
    loc("lazer", "area_comum", "p3", "Área de lazer do 3º", 1), // área comum dentro do pavimento
  ];
  const porId = new Map(locs.map((l) => [l.id, l]));

  it("Cobertura e Barrilete no topo, Térreo e Subsolo embaixo", () => {
    expect(ordemDasLinhas(locs).map((l) => l.rotulo)).toEqual([
      "Cobertura",
      "Barrilete",
      "3º Pavimento",
      "Térreo",
      "Subsolo 1",
      "Torre A (inteira)",
      "Empreendimento todo",
    ]);
  });

  it("área comum dentro do pavimento conta no pavimento; local desconhecido vai para Geral", () => {
    const chaves = new Set(ordemDasLinhas(locs).map((l) => l.chave));
    expect(linhaDoLocal("lazer", porId, chaves)).toBe("p3");
    expect(linhaDoLocal("sumiu", porId, chaves)).toBe("geral");
    expect(linhaDoLocal(null, porId, chaves)).toBe("geral");
  });

  it("monta sem quebrar com tarefa em área comum de pavimento (todas as faixas têm linha)", () => {
    const lob = montarLob(
      [
        t("ap.alvenaria", "Alvenaria", "p3", "2026-02-02", "2026-02-06"),
        t("ap.alvenaria", "Alvenaria", "lazer", "2026-02-09", "2026-02-13"),
      ],
      locs,
      "2026-02-10",
    )!;
    const itens = lob.servicos.flatMap((s) => s.itens);
    expect(itens.every((i) => lob.linhas[i.linha] !== undefined)).toBe(true);
    expect(lob.linhas.map((l) => l.rotulo)).toEqual(["3º Pavimento"]);
  });
});
