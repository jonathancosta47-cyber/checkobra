// Composições próprias da empresa: custo (material, mão de obra, equipamento e serviço) calculado
// a partir dos itens — insumos SINAPI, composições SINAPI e insumos/composições próprias, inclusive
// aninhadas —, árvore analítica e detecção de ciclo. Só lógica, em centavos (cada linha é
// coeficiente × preço arredondado a centavos, e a composição é a soma das linhas).
import { categoriaDaClasse } from "./orcamento";
import { centavos, multiplicar, qtd7 } from "./moeda";

export type Categoria = "material" | "mao_de_obra" | "equipamento" | "servico";
export const ROTULO_CATEGORIA_INSUMO: Record<Categoria, string> = {
  material: "Material",
  mao_de_obra: "Mão de obra",
  equipamento: "Equipamento",
  servico: "Serviço",
};
export const CATEGORIAS: Categoria[] = ["material", "mao_de_obra", "equipamento", "servico"];

export type Origem = "sinapi_insumo" | "sinapi_composicao" | "proprio";
export interface ItemComposicao {
  origem: Origem;
  sinapi_codigo: string;
  proprio_id: string | null;
  coeficiente: number | string;
}
export interface Proprio {
  id: string;
  tipo: "insumo" | "composicao";
  codigo: string;
  descricao: string;
  unidade: string;
  categoria: Categoria;
  preco: number | string | null;
}
export interface InsumoSinapiPreco {
  descricao: string;
  unidade: string;
  classe: string;
  preco: number | string | null;
}
export interface ComposicaoSinapiPreco {
  descricao: string;
  unidade: string;
  custo_total: number | string | null;
  custo_material: number | string | null;
  custo_mao_obra: number | string | null;
  custo_equipamento: number | string | null;
}
export interface Contexto {
  proprios: Map<string, Proprio>;
  itensDe: Map<string, ItemComposicao[]>; // composição própria → itens
  sinapiInsumos: Map<string, InsumoSinapiPreco>;
  sinapiComposicoes: Map<string, ComposicaoSinapiPreco>;
}

export interface Custo {
  material: bigint;
  mao_de_obra: bigint;
  equipamento: bigint;
  servico: bigint;
  total: bigint;
}
export interface NoAnalitico {
  origem: Origem;
  codigo: string;
  descricao: string;
  unidade: string;
  coeficiente: number;
  custoUnitario: bigint | null; // null = sem preço (falta na referência ou no cadastro)
  custoTotal: bigint;
  filhos: NoAnalitico[]; // só composições próprias abrem os filhos
}

const zero = (): Custo => ({
  material: 0n,
  mao_de_obra: 0n,
  equipamento: 0n,
  servico: 0n,
  total: 0n,
});
const somar = (a: Custo, b: Custo): Custo => ({
  material: a.material + b.material,
  mao_de_obra: a.mao_de_obra + b.mao_de_obra,
  equipamento: a.equipamento + b.equipamento,
  servico: a.servico + b.servico,
  total: a.total + b.total,
});
const daCategoria = (cat: Categoria, valor: bigint): Custo => ({
  ...zero(),
  [cat]: valor,
  total: valor,
});
const categoriaSinapi = (classe: string): Categoria => {
  const c = categoriaDaClasse(classe);
  return c === "mao_obra"
    ? "mao_de_obra"
    : c === "equipamento"
      ? "equipamento"
      : c === "material"
        ? "material"
        : "servico";
};
// coeficiente × valor (centavos), arredondado a centavos
const vezes = (coef: number | string, valor: bigint) => multiplicar(qtd7(coef), valor);
// reparte o custo de uma composição pelo coeficiente, mantendo a soma igual ao total
function escalar(c: Custo, coef: number | string): Custo {
  const material = vezes(coef, c.material);
  const mao_de_obra = vezes(coef, c.mao_de_obra);
  const equipamento = vezes(coef, c.equipamento);
  const total = vezes(coef, c.total);
  return {
    material,
    mao_de_obra,
    equipamento,
    servico: total - material - mao_de_obra - equipamento,
    total,
  };
}

export interface ResultadoComposicao {
  custo: Custo;
  arvore: NoAnalitico[];
  faltando: string[]; // códigos sem preço
  ciclo: boolean;
}

// Custo unitário de uma composição própria (por unidade da composição).
export function custoDaComposicao(
  id: string,
  ctx: Contexto,
  memo = new Map<string, ResultadoComposicao>(),
): ResultadoComposicao {
  const pronto = memo.get(id);
  if (pronto) return pronto;
  const emAndamento: ResultadoComposicao = { custo: zero(), arvore: [], faltando: [], ciclo: true };
  memo.set(id, emAndamento); // se voltar aqui antes de terminar, é ciclo
  let custo = zero();
  const arvore: NoAnalitico[] = [];
  const faltando: string[] = [];
  let ciclo = false;
  for (const it of ctx.itensDe.get(id) ?? []) {
    const coef = Number(it.coeficiente);
    if (it.origem === "sinapi_insumo") {
      const s = ctx.sinapiInsumos.get(it.sinapi_codigo);
      const unit = s && s.preco !== null ? centavos(s.preco) : null;
      if (unit === null) faltando.push(it.sinapi_codigo);
      const linha = unit === null ? 0n : vezes(coef, unit);
      custo = somar(custo, daCategoria(categoriaSinapi(s?.classe ?? ""), linha));
      arvore.push({
        origem: it.origem,
        codigo: it.sinapi_codigo,
        descricao: s?.descricao ?? "(não encontrado na referência)",
        unidade: s?.unidade ?? "",
        coeficiente: coef,
        custoUnitario: unit,
        custoTotal: linha,
        filhos: [],
      });
    } else if (it.origem === "sinapi_composicao") {
      const s = ctx.sinapiComposicoes.get(it.sinapi_codigo);
      const unit = s && s.custo_total !== null ? centavos(s.custo_total) : null;
      if (unit === null) faltando.push(it.sinapi_codigo);
      const partes: Custo = s
        ? (() => {
            const material = centavos(s.custo_material ?? 0);
            const mao_de_obra = centavos(s.custo_mao_obra ?? 0);
            const equipamento = centavos(s.custo_equipamento ?? 0);
            const total = unit ?? 0n;
            return {
              material,
              mao_de_obra,
              equipamento,
              servico: total - material - mao_de_obra - equipamento,
              total,
            };
          })()
        : zero();
      const linha = escalar(partes, coef);
      custo = somar(custo, linha);
      arvore.push({
        origem: it.origem,
        codigo: it.sinapi_codigo,
        descricao: s?.descricao ?? "(não encontrada na referência)",
        unidade: s?.unidade ?? "",
        coeficiente: coef,
        custoUnitario: unit,
        custoTotal: linha.total,
        filhos: [],
      });
    } else {
      const p = it.proprio_id ? ctx.proprios.get(it.proprio_id) : undefined;
      if (!p) {
        faltando.push("(insumo apagado)");
        continue;
      }
      if (p.tipo === "composicao") {
        const sub = custoDaComposicao(p.id, ctx, memo);
        if (sub.ciclo) ciclo = true;
        faltando.push(...sub.faltando);
        const linha = escalar(sub.custo, coef);
        custo = somar(custo, linha);
        arvore.push({
          origem: it.origem,
          codigo: p.codigo,
          descricao: p.descricao,
          unidade: p.unidade,
          coeficiente: coef,
          custoUnitario: sub.custo.total,
          custoTotal: linha.total,
          filhos: sub.arvore,
        });
      } else {
        const unit = p.preco === null ? null : centavos(p.preco);
        if (unit === null) faltando.push(p.codigo);
        const linha = unit === null ? 0n : vezes(coef, unit);
        custo = somar(custo, daCategoria(p.categoria, linha));
        arvore.push({
          origem: it.origem,
          codigo: p.codigo,
          descricao: p.descricao,
          unidade: p.unidade,
          coeficiente: coef,
          custoUnitario: unit,
          custoTotal: linha,
          filhos: [],
        });
      }
    }
  }
  const r = { custo, arvore, faltando: [...new Set(faltando)], ciclo };
  memo.set(id, r);
  return r;
}

// Adicionar "filho" (composição própria) em "composicao" criaria um ciclo?
export function criaCiclo(
  composicao: string,
  filho: string,
  itensDe: Map<string, ItemComposicao[]>,
): boolean {
  if (composicao === filho) return true;
  const vistos = new Set<string>();
  const pilha = [filho];
  while (pilha.length) {
    const atual = pilha.pop()!;
    if (atual === composicao) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const i of itensDe.get(atual) ?? []) if (i.proprio_id) pilha.push(i.proprio_id);
  }
  return false;
}

// Itens de uma composição SINAPI copiados para uma composição própria (para ajustar coeficientes).
export const itensDeSinapi = (
  analitico: { tipo: "insumo" | "composicao"; codigo: string; coeficiente: number }[],
): ItemComposicao[] =>
  analitico.map((a) => ({
    origem: a.tipo === "insumo" ? "sinapi_insumo" : "sinapi_composicao",
    sinapi_codigo: a.codigo,
    proprio_id: null,
    coeficiente: a.coeficiente,
  }));
