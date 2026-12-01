import { describe, expect, it } from "vitest";
import {
  calcularOrcamento,
  contarItens,
  custoPorM2,
  etapasDaArvore,
  filtrarArvore,
  orcamentoVigente,
  situacaoDo,
  todasAsLinhas,
  type ItemOrcamento,
} from "@/lib/orcamento";
import { ABAS_ORCAMENTO, destinoDoMais, itensDaBarra } from "@/lib/modules";
import { DIREITA, ESQUERDA } from "@/components/barra-itens";

const orc = (
  id: string,
  status: "rascunho" | "aprovado",
  aprovado_em: string | null,
  created_at = "2026-01-01T00:00:00Z",
  substituido = false,
) => ({
  id,
  status,
  aprovado_em,
  created_at,
  substituido,
});

describe("orçamento vigente", () => {
  it("é o aprovado não substituído; os outros aprovados ficam substituídos", () => {
    const lista = [
      orc("v1", "aprovado", "2026-02-01T10:00:00Z", undefined, true),
      orc("v2", "aprovado", "2026-03-01T10:00:00Z"),
      orc("v3", "rascunho", null),
    ];
    const v = orcamentoVigente(lista);
    expect(v?.id).toBe("v2");
    expect(lista.map((o) => situacaoDo(o, v?.id ?? null))).toEqual([
      "substituido",
      "vigente",
      "rascunho",
    ]);
    expect(orcamentoVigente([orc("r", "rascunho", null)])).toBeNull();
    // excluído o vigente, o substituído não volta a valer sozinho
    expect(orcamentoVigente(lista.filter((o) => o.id !== "v2"))).toBeNull();
  });
});

describe("custo por m²", () => {
  it("preço com BDI ÷ área, arredondado a centavos", () => {
    expect(custoPorM2(100000000n, 400)).toBe(250000n); // R$ 1.000.000,00 / 400 m² = R$ 2.500,00
    expect(custoPorM2(100000n, 3)).toBe(33333n); // 1.000 / 3 = 333,33
    expect(custoPorM2(100n, null)).toBeNull();
    expect(custoPorM2(100n, 0)).toBeNull();
  });
});

let n = 0;
const item = (e: Partial<ItemOrcamento>): ItemOrcamento => ({
  id: `i${++n}`,
  pai_id: null,
  ordem: n,
  numero: "",
  nivel: 1,
  tipo: "item",
  fonte: "SINAPI",
  codigo: "",
  descricao: `Item ${n}`,
  unidade: "UN",
  quantidade: 1,
  custo_unitario: 10,
  bdi_percentual: null,
  observacao: "",
  codigo_sequencia: "",
  agrupador: "",
  ...e,
});
const ITENS = [
  item({ id: "e1", tipo: "etapa", descricao: "Infraestrutura" }),
  item({ id: "e11", pai_id: "e1", tipo: "etapa", descricao: "Fundações" }),
  item({ id: "a", pai_id: "e11", codigo: "96527", descricao: "Escavação manual de vala" }),
  item({
    id: "b",
    pai_id: "e11",
    fonte: "COTACAO",
    codigo: "COT-1",
    descricao: "Estaca pré-moldada",
  }),
  item({ id: "e2", tipo: "etapa", descricao: "Alvenaria" }),
  item({ id: "c", pai_id: "e2", codigo: "103324", descricao: "Alvenaria de vedação" }),
  item({ id: "d", pai_id: "e2", fonte: "PROPRIO", codigo: "P-1", descricao: "Verga" }),
];
const { raiz } = calcularOrcamento(ITENS, 25);
const ids = (r: ReturnType<typeof filtrarArvore>) => todasAsLinhas(r).map((x) => x.item.id);

describe("filtros da planilha", () => {
  it("sem filtro, a árvore inteira", () => {
    expect(ids(filtrarArvore(raiz, {}))).toEqual(["e1", "e11", "a", "b", "e2", "c", "d"]);
    expect(contarItens(raiz)).toBe(4);
  });
  it("busca por código ou descrição (sem acento) mantém as etapas acima", () => {
    expect(ids(filtrarArvore(raiz, { q: "ESCAVACAO" }))).toEqual(["e1", "e11", "a"]);
    expect(ids(filtrarArvore(raiz, { q: "103324" }))).toEqual(["e2", "c"]);
    expect(ids(filtrarArvore(raiz, { q: "nada disso" }))).toEqual([]);
  });
  it("filtro por fonte e por etapa (com os totais originais)", () => {
    expect(ids(filtrarArvore(raiz, { fonte: "COTACAO" }))).toEqual(["e1", "e11", "b"]);
    expect(ids(filtrarArvore(raiz, { etapaId: "e2" }))).toEqual(["e2", "c", "d"]);
    expect(ids(filtrarArvore(raiz, { etapaId: "e2", fonte: "SINAPI" }))).toEqual(["e2", "c"]);
    const so = filtrarArvore(raiz, { fonte: "COTACAO" });
    expect(so[0]!.precoTotal).toBe(raiz[0]!.precoTotal);
  });
  it("etapas para o filtro, de todos os níveis", () => {
    expect(etapasDaArvore(raiz).map((e) => e.rotulo)).toEqual([
      "1 Infraestrutura",
      "1.1 Fundações",
      "2 Alvenaria",
    ]);
  });
});

describe("barra inferior e módulo", () => {
  it("barra real: Diário, Planejar, Orçar | + | Vistorias, FVS, AT; o inspetor não vê Orçar", () => {
    expect(ESQUERDA.map((i) => [i.to, i.label])).toEqual([
      ["/diario", "Diário"],
      ["/planejamento", "Planejar"],
      ["/orcamento", "Orçar"],
    ]);
    expect(DIREITA.map((i) => [i.to, i.label])).toEqual([
      ["/vistorias", "Vistorias"],
      ["/fvs", "FVS"],
      ["/at", "AT"],
    ]);
    const g = itensDaBarra(ESQUERDA, DIREITA, true);
    expect(g.esquerda.map((i) => i.to)).toEqual(["/diario", "/planejamento", "/orcamento"]);
    expect(g.colunas).toBe("repeat(3,minmax(0,1fr)) 5.25rem repeat(3,minmax(0,1fr))");
    const i = itensDaBarra(ESQUERDA, DIREITA, false);
    expect(i.esquerda.map((x) => x.to)).toEqual(["/diario", "/planejamento"]);
    expect(i.direita.map((x) => x.to)).toEqual(["/vistorias", "/fvs", "/at"]);
    expect(i.colunas).toBe("repeat(2,minmax(0,1fr)) 5.25rem repeat(3,minmax(0,1fr))");
    // rótulos curtos: o maior ("Vistorias", 9 letras) já cabia a 360 px com 6 itens
    expect(Math.max(...[...ESQUERDA, ...DIREITA].map((x) => x.label.length))).toBeLessThanOrEqual(
      9,
    );
  });
  it("o + leva a Novo orçamento dentro do módulo", () => {
    expect(destinoDoMais("/orcamento")).toBe("/orcamento/novo");
    expect(destinoDoMais("/orcamento/abc")).toBe("/orcamento/novo");
    expect(destinoDoMais("/orcamentos")).toBeNull();
    expect(destinoDoMais("/orcamento/contratos/abc")).toBe("/orcamento/contratos/novo");
  });
  it("todas as abas do módulo estão prontas", () => {
    expect(ABAS_ORCAMENTO.map((a) => [a.v, a.pronta])).toEqual([
      ["orcamento", true],
      ["contratos", true],
      ["medicoes", true],
      ["pagamentos", true],
    ]);
  });
});
