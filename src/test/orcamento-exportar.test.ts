import { describe, expect, it } from "vitest";
import { calcularOrcamento, type ItemOrcamento } from "@/lib/orcamento";
import {
  COLUNAS_PLANILHA,
  gerarPdfOrcamento,
  linhasDaPlanilha,
  nomeDoArquivo,
} from "@/lib/orcamento-exportar";

let n = 0;
const item = (extra: Partial<ItemOrcamento>): ItemOrcamento => ({
  id: `i${++n}`,
  pai_id: null,
  ordem: n,
  numero: "",
  nivel: 1,
  tipo: "item",
  fonte: "SINAPI",
  codigo: "",
  descricao: `Item ${n}`,
  unidade: "M2",
  quantidade: 0,
  custo_unitario: 0,
  bdi_percentual: null,
  observacao: "",
  codigo_sequencia: "",
  agrupador: "",
  ...extra,
});

function exemplo(etapas = 2, porEtapa = 3) {
  const itens: ItemOrcamento[] = [];
  for (let e = 1; e <= etapas; e++) {
    const id = `e${e}`;
    itens.push(
      item({
        id,
        tipo: "etapa",
        descricao: `Etapa ${e} — serviços de alvenaria, revestimentos e acabamentos`,
        ordem: e,
      }),
    );
    for (let k = 1; k <= porEtapa; k++)
      itens.push(
        item({
          pai_id: id,
          ordem: k,
          codigo: String(87000 + e * 10 + k),
          descricao: `ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS FURADOS NA HORIZONTAL DE 9X19X19 CM ${e}.${k}`,
          quantidade: 12.5 * k,
          custo_unitario: 85.37 + k,
        }),
      );
  }
  return calcularOrcamento(itens, 25);
}

describe("exportar para Excel", () => {
  it("mesmo layout da importação, com etapas e total geral", () => {
    const { raiz, totais } = exemplo(1, 2);
    const l = linhasDaPlanilha(raiz, totais);
    expect(l[0]).toEqual([...COLUNAS_PLANILHA]);
    expect(l[1]).toEqual([
      "1",
      null,
      null,
      expect.stringMatching(/^Etapa 1/),
      null,
      null,
      null,
      null,
      Number(totais.preco) / 100,
    ]);
    expect(l[2]!.slice(0, 8)).toEqual([
      "1.1",
      "87011",
      "SINAPI",
      expect.any(String),
      "M2",
      12.5,
      86.37,
      107.96,
    ]);
    expect(l.at(-1)).toEqual([
      null,
      null,
      null,
      "TOTAL GERAL",
      null,
      null,
      null,
      null,
      Number(totais.preco) / 100,
    ]);
  });
  it("nome do arquivo sem acentos", () => {
    expect(nomeDoArquivo({ nome: "Orçamento Executivo — Torre A", versao: 2 }, "xlsx")).toBe(
      "orcamento-orcamento-executivo-torre-a-v2.xlsx",
    );
  });
});

describe("exportar para PDF", () => {
  it("gera várias páginas sem erro", async () => {
    const { raiz, totais } = exemplo(6, 12);
    const blob = await gerarPdfOrcamento(
      { nome: "Orçamento executivo", versao: 1, status: "rascunho", bdi_percentual: 25 },
      raiz,
      totais,
      {
        empresa: "Construtora Exemplo",
        empreendimento: "Residencial São João",
        referencia: "01/2026 · SP · não desonerado",
        emissao: "2026-11-28",
      },
    );
    const bytes = await new Promise<Uint8Array>((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
      r.onerror = falha;
      r.readAsArrayBuffer(blob);
    });
    const texto = new TextDecoder("latin1").decode(bytes);
    expect(texto.startsWith("%PDF")).toBe(true);
    expect((texto.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
    if (process.env["ORC_PDF_SAIDA"])
      (await import("node:fs")).writeFileSync(process.env["ORC_PDF_SAIDA"], bytes);
  });
});
