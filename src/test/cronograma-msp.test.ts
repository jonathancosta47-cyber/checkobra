import { describe, expect, it } from "vitest";
import { gerarXmlMsProject } from "@/lib/cronograma-msp";
import { lerMsProject } from "@/lib/importar-cronograma";
import type { LinhaGantt } from "@/lib/cronograma-gantt";

const l = (
  numero: number,
  nome: string,
  tipo: LinhaGantt["tipo"],
  nivel: number,
  inicio: string,
  termino: string,
  duracao: number,
): LinhaGantt => ({
  id: `t${numero}`,
  numero,
  nome,
  nivel,
  pai: null,
  tipo,
  inicio,
  termino,
  duracao,
  executado: 50,
  status: "em_dia",
  critica: false,
  folga: null,
  base: null,
  antecessoras: "",
  editavel: tipo !== "grupo",
  pavimento: "",
});

describe("XML do MS Project", () => {
  const linhas = [
    l(1, "Estrutura & lajes", "grupo", 0, "2026-12-07", "2026-12-11", 5),
    l(2, "Fôrma", "tarefa", 1, "2026-12-07", "2026-12-09", 3),
    l(3, "Armação", "tarefa", 1, "2026-12-10", "2026-12-11", 2),
    l(4, "Concretagem", "marco", 1, "2026-12-14", "2026-12-14", 0),
  ];
  const deps = [
    { id: "1", antecessora_id: "t2", sucessora_id: "t3", tipo: "TI", defasagem_dias: 0 },
    { id: "2", antecessora_id: "t3", sucessora_id: "t4", tipo: "II", defasagem_dias: 2 },
  ];
  it("gera tarefas com EAP, marco, % e predecessoras com tipo e defasagem", () => {
    const xml = gerarXmlMsProject(linhas, deps, "Obra A");
    expect(xml).toContain("<Name>Estrutura &amp; lajes</Name>");
    expect(xml).toContain("<Summary>1</Summary>");
    expect(xml).toContain("<Milestone>1</Milestone>");
    expect(xml).toContain("<PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag>");
    expect(xml).toContain(
      "<PredecessorUID>3</PredecessorUID><Type>3</Type><LinkLag>9600</LinkLag>",
    );
  });
  it("o importador do app lê de volta (com as predecessoras)", () => {
    const r = lerMsProject(gerarXmlMsProject(linhas, deps, "Obra A"), "um_dia");
    expect(r.linhas.map((x) => [x.tarefa, x.agrupador, x.inicio, x.termino])).toEqual([
      ["Fôrma", "Estrutura & lajes", "2026-12-07", "2026-12-09"],
      ["Armação", "Estrutura & lajes", "2026-12-10", "2026-12-11"],
      ["Concretagem", "Estrutura & lajes", "2026-12-14", "2026-12-14"],
    ]);
    expect(r.linhas.map((x) => [x.chave, x.predecessoras])).toEqual([
      ["2", []],
      ["3", [{ ref: "2", tipo: "TI", defasagem: 0 }]],
      ["4", [{ ref: "3", tipo: "II", defasagem: 2 }]],
    ]);
  });

  it('pavimento (lote) vai no Texto1 "Pavimento" e volta na importação', () => {
    const comPav = linhas.map((x) => (x.id === "t2" ? { ...x, pavimento: "pav:12" } : x));
    const xml = gerarXmlMsProject(comPav, deps, "Obra A");
    expect(xml).toContain("<Alias>Pavimento</Alias>");
    const r = lerMsProject(xml, "um_dia");
    expect(r.linhas.map((x) => [x.tarefa, x.local])).toEqual([
      ["Fôrma", "12º Pav."],
      ["Armação", ""],
      ["Concretagem", ""],
    ]);
  });

  it("lê um campo personalizado chamado Lote do MS Project", () => {
    const xml = `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project">
      <ExtendedAttributes>
        <ExtendedAttribute><FieldID>188743734</FieldID><FieldName>Text2</FieldName><Alias>Lote</Alias></ExtendedAttribute>
        <ExtendedAttribute><FieldID>188743731</FieldID><FieldName>Text1</FieldName><Alias>Fornecedor</Alias></ExtendedAttribute>
      </ExtendedAttributes>
      <Tasks>
        <Task><UID>1</UID><Name>Alvenaria</Name><OutlineLevel>1</OutlineLevel><Start>2027-01-04T08:00:00</Start><Finish>2027-01-08T17:00:00</Finish>
          <ExtendedAttribute><FieldID>188743731</FieldID><Value>ACME</Value></ExtendedAttribute>
          <ExtendedAttribute><FieldID>188743734</FieldID><Value>Térreo</Value></ExtendedAttribute></Task>
        <Task><UID>2</UID><Name>Contrapiso</Name><OutlineLevel>1</OutlineLevel><Start>2027-01-11T08:00:00</Start><Finish>2027-01-12T17:00:00</Finish></Task>
      </Tasks></Project>`;
    expect(lerMsProject(xml).linhas.map((x) => x.local)).toEqual(["Térreo", ""]);
  });
});
