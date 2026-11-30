import { describe, expect, it } from "vitest";
import {
  aplicarPosicoes,
  comFilhos,
  empilhar,
  mover,
  paisPrimeiro,
  posicoesAntes,
  trocarDeEtapa,
} from "@/lib/orcamento-edicao";
import { renumerar, type ItemOrcamento } from "@/lib/orcamento";

const it_ = (id: string, pai_id: string | null, ordem: number, tipo: "etapa" | "item" = "item") =>
  ({
    id,
    pai_id,
    ordem,
    tipo,
    numero: "",
    nivel: 1,
    fonte: "PROPRIO",
    codigo: "",
    descricao: id,
    unidade: "",
    quantidade: 1,
    custo_unitario: 1,
    bdi_percentual: null,
    observacao: "",
    codigo_sequencia: "",
    agrupador: "",
  }) as ItemOrcamento;

// 1 Estrutura (E1) › 1.1 a, 1.2 b, 1.3 Sub (E2) › 1.3.1 c ; 2 Alvenaria (E3) › 2.1 d
const base = [
  it_("E1", null, 1, "etapa"),
  it_("a", "E1", 1),
  it_("b", "E1", 2),
  it_("E2", "E1", 3, "etapa"),
  it_("c", "E2", 1),
  it_("E3", null, 2, "etapa"),
  it_("d", "E3", 1),
];
const numeros = (itens: ItemOrcamento[]) => {
  const m = new Map(
    renumerar(itens.map((i) => ({ ...i, numero: "x" }))).map((x) => [x.id, x.numero]),
  );
  return Object.fromEntries(itens.map((i) => [i.id, m.get(i.id)]));
};

describe("mover e renumerar", () => {
  it("subir e descer entre irmãos, com a numeração refeita", () => {
    const m = mover(base, "b", -1);
    expect(m).toEqual([
      { id: "b", pai_id: "E1", ordem: 1 },
      { id: "a", pai_id: "E1", ordem: 2 },
    ]);
    expect(numeros(aplicarPosicoes(base, m))).toMatchObject({
      b: "1.1",
      a: "1.2",
      E2: "1.3",
      c: "1.3.1",
    });
    expect(mover(base, "a", -1)).toEqual([]); // já é o primeiro
    expect(mover(base, "E3", 1)).toEqual([]); // já é o último
    // etapa desce levando os filhos
    expect(numeros(aplicarPosicoes(base, mover(base, "E1", 1)))).toMatchObject({
      E3: "1",
      d: "1.1",
      E1: "2",
      a: "2.1",
      c: "2.3.1",
    });
  });
  it("trocar de etapa vai para o fim do destino e fecha o buraco na origem", () => {
    const r = trocarDeEtapa(base, "a", "E3");
    expect(r.erro).toBeUndefined();
    expect(numeros(aplicarPosicoes(base, r.mudancas))).toMatchObject({
      b: "1.1",
      E2: "1.2",
      c: "1.2.1",
      d: "2.1",
      a: "2.2",
    });
    expect(trocarDeEtapa(base, "E1", "E2").erro).toMatch(/dentro dela mesma/);
    expect(trocarDeEtapa(base, "E1", "E1").erro).toMatch(/dentro dela mesma/);
    expect(trocarDeEtapa(base, "a", "b").erro).toMatch(/Escolha uma etapa/);
    expect(trocarDeEtapa(base, "a", "E1").mudancas).toEqual([]); // já está lá
    expect(numeros(aplicarPosicoes(base, trocarDeEtapa(base, "c", null).mudancas))).toMatchObject({
      c: "3",
    });
  });
});

describe("excluir várias e desfazer", () => {
  it("as escolhidas levam os filhos; recriar põe os pais antes", () => {
    const fora = comFilhos(base, ["E2", "d"]);
    expect([...fora].sort()).toEqual(["E2", "c", "d"]);
    const removidos = base.filter((i) => fora.has(i.id)).reverse();
    const ordem = paisPrimeiro(removidos).map((i) => i.id);
    expect(ordem.sort()).toEqual(["E2", "c", "d"].sort());
    const o2 = paisPrimeiro(removidos).map((i) => i.id);
    expect(o2.indexOf("E2")).toBeLessThan(o2.indexOf("c")); // a etapa volta antes do filho
  });
  it("posições de antes permitem desfazer o mover; pilha limitada", () => {
    const m = mover(base, "b", -1);
    const antes = posicoesAntes(base, m);
    const depois = aplicarPosicoes(base, m);
    expect(aplicarPosicoes(depois, antes)).toEqual(base);
    let p: Parameters<typeof empilhar>[0] = [];
    for (let k = 0; k < 25; k++)
      p = empilhar(p, { tipo: "incluido", rotulo: String(k), id: String(k) });
    expect(p).toHaveLength(20);
    expect(p[0]!.rotulo).toBe("5");
  });
});
