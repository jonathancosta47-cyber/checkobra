// Edição da planilha do orçamento (rascunho): mover itens e etapas (subir, descer, trocar de etapa),
// excluir várias linhas (com os filhos) e desfazer a última alteração. Só lógica: devolve as
// mudanças a gravar; a numeração (1, 1.1, 1.1.1) sai de renumerar() em orcamento.ts.
import type { ItemOrcamento } from "./orcamento";

type Item = Pick<ItemOrcamento, "id" | "pai_id" | "ordem" | "tipo">;
export interface Posicao {
  id: string;
  pai_id: string | null;
  ordem: number;
}

const irmaos = <T extends Item>(itens: T[], paiId: string | null) =>
  itens
    .filter((i) => (i.pai_id ?? null) === paiId)
    .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id));

// Reescreve as ordens 1..n de uma lista de irmãos e devolve só o que mudou.
function reordenar(lista: Item[], paiId: string | null): Posicao[] {
  return lista
    .map((i, k) => ({ id: i.id, pai_id: paiId, ordem: k + 1, antes: i }))
    .filter((p) => p.antes.ordem !== p.ordem || (p.antes.pai_id ?? null) !== paiId)
    .map(({ id, pai_id, ordem }) => ({ id, pai_id, ordem }));
}

// Sobe (-1) ou desce (+1) entre os irmãos. Nada a fazer no limite: [].
export function mover<T extends Item>(itens: T[], id: string, direcao: -1 | 1): Posicao[] {
  const item = itens.find((i) => i.id === id);
  if (!item) return [];
  const lista = irmaos(itens, item.pai_id ?? null);
  const k = lista.findIndex((i) => i.id === id);
  const alvo = k + direcao;
  if (alvo < 0 || alvo >= lista.length) return [];
  [lista[k], lista[alvo]] = [lista[alvo]!, lista[k]!];
  return reordenar(lista, item.pai_id ?? null);
}

export function descendentesDe<T extends Item>(itens: T[], id: string): Set<string> {
  const r = new Set<string>();
  const fila = [id];
  while (fila.length) {
    const atual = fila.pop()!;
    for (const f of itens)
      if (f.pai_id === atual && !r.has(f.id)) {
        r.add(f.id);
        fila.push(f.id);
      }
  }
  return r;
}

// Leva para outra etapa (ou para a raiz, com null), no fim dela. Não aceita ir para dentro de si
// mesma nem de um descendente, nem para um item (só etapa tem filhos).
export function trocarDeEtapa<T extends Item>(
  itens: T[],
  id: string,
  novoPai: string | null,
): { mudancas: Posicao[]; erro?: string } {
  const item = itens.find((i) => i.id === id);
  if (!item) return { mudancas: [], erro: "Linha não encontrada." };
  if ((item.pai_id ?? null) === novoPai) return { mudancas: [] };
  if (novoPai !== null) {
    const pai = itens.find((i) => i.id === novoPai);
    if (!pai || pai.tipo !== "etapa") return { mudancas: [], erro: "Escolha uma etapa." };
    if (novoPai === id || descendentesDe(itens, id).has(novoPai))
      return { mudancas: [], erro: "Uma etapa não pode ir para dentro dela mesma." };
  }
  const origem = irmaos(itens, item.pai_id ?? null).filter((i) => i.id !== id);
  const destino = [...irmaos(itens, novoPai), item];
  return { mudancas: [...reordenar(origem, item.pai_id ?? null), ...reordenar(destino, novoPai)] };
}

// Linhas a apagar: as escolhidas e tudo dentro delas.
export function comFilhos<T extends Item>(itens: T[], ids: Iterable<string>): Set<string> {
  const r = new Set<string>();
  for (const id of ids) {
    r.add(id);
    for (const d of descendentesDe(itens, id)) r.add(d);
  }
  return r;
}

// Ordem para recriar (pais antes dos filhos), usada para desfazer uma exclusão.
export function paisPrimeiro<T extends Item>(lista: T[]): T[] {
  const ids = new Set(lista.map((i) => i.id));
  const feitos = new Set<string>();
  const r: T[] = [];
  let resto = [...lista];
  while (resto.length) {
    const prontos = resto.filter((i) => !i.pai_id || !ids.has(i.pai_id) || feitos.has(i.pai_id));
    if (!prontos.length) return [...r, ...resto]; // ciclo (não deve acontecer)
    for (const i of prontos) {
      r.push(i);
      feitos.add(i.id);
    }
    resto = resto.filter((i) => !feitos.has(i.id));
  }
  return r;
}

// ───────────── desfazer (dentro da sessão) ─────────────

export type Desfazer<T> =
  | { tipo: "campos"; rotulo: string; id: string; antes: Partial<T> }
  | { tipo: "posicoes"; rotulo: string; antes: Posicao[] }
  | { tipo: "excluidos"; rotulo: string; itens: T[] }
  | { tipo: "incluido"; rotulo: string; id: string }
  | { tipo: "lote"; rotulo: string; antes: { id: string; antes: Partial<T> }[] };

// Posições de antes das linhas que vão mudar (para desfazer um mover).
export const posicoesAntes = <T extends Item>(itens: T[], mudancas: Posicao[]): Posicao[] =>
  mudancas.map((m) => {
    const i = itens.find((x) => x.id === m.id)!;
    return { id: i.id, pai_id: i.pai_id ?? null, ordem: i.ordem };
  });

// Aplica posições na lista em memória.
export const aplicarPosicoes = <T extends Item>(itens: T[], ps: Posicao[]): T[] =>
  itens.map((i) => {
    const p = ps.find((x) => x.id === i.id);
    return p ? { ...i, pai_id: p.pai_id, ordem: p.ordem } : i;
  });

// Pilha limitada (as últimas 20 alterações).
export const empilhar = <T>(pilha: Desfazer<T>[], d: Desfazer<T>, limite = 20) =>
  [...pilha, d].slice(-limite);
