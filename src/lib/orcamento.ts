// Orçamento: árvore de etapas e itens, totais com e sem BDI, % do total, numeração, curva ABC de
// insumos (explodindo as composições pelo analítico do SINAPI) e participação de material, mão de
// obra e equipamento. Os totais são SEMPRE calculados aqui (nunca gravados). Valores em centavos
// (BigInt) e quantidades com 7 casas — sem erro de ponto flutuante. Só lógica.
import type { Database } from "@/integrations/supabase/types";
import { aplicarBdi, centavos, dividir, multiplicar, qtd7, ESCALA_QTD } from "./moeda";
import { normalizar } from "./importar-cronograma";

type Tabelas = Database["public"]["Tables"];
export type Orcamento = Pick<
  Tabelas["orcamentos"]["Row"],
  | "id"
  | "empreendimento_id"
  | "nome"
  | "versao"
  | "origem_id"
  | "status"
  | "referencia_sinapi_id"
  | "bdi_percentual"
  | "encargos"
  | "observacoes"
  | "created_at"
  | "aprovado_em"
>;
export type ItemOrcamento = Pick<
  Tabelas["orcamento_itens"]["Row"],
  | "id"
  | "pai_id"
  | "ordem"
  | "numero"
  | "nivel"
  | "tipo"
  | "fonte"
  | "codigo"
  | "descricao"
  | "unidade"
  | "quantidade"
  | "custo_unitario"
  | "bdi_percentual"
  | "observacao"
  | "codigo_sequencia"
  | "agrupador"
>;

export type Fonte = "SINAPI" | "PROPRIO" | "COTACAO";
export const FONTES: Fonte[] = ["SINAPI", "PROPRIO", "COTACAO"];
export const ROTULO_FONTE: Record<Fonte, string> = {
  SINAPI: "SINAPI",
  PROPRIO: "Próprio",
  COTACAO: "Cotação",
};

// ───────────── árvore e totais ─────────────

export interface No {
  item: ItemOrcamento;
  filhos: No[];
  numero: string; // calculado pela posição ("1", "1.2", "1.2.3")
  nivel: number;
  bdi: number; // o do item ou o do orçamento
  custoUnitario: bigint; // centavos (etapa: 0)
  precoUnitario: bigint; // com BDI
  custoTotal: bigint;
  precoTotal: bigint;
  percentual: number; // do preço total do orçamento
}

export interface Totais {
  custo: bigint;
  preco: bigint;
  bdiValor: bigint; // preço - custo
}

const porOrdem = (a: ItemOrcamento, b: ItemOrcamento) =>
  a.ordem - b.ordem || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true });

// Item: custo total = qtd × custo unit.; preço unit. = custo unit. × (1 + BDI) arredondado a
// centavos; preço total = qtd × preço unit. (arredondado a centavos). Etapa: soma dos filhos.
export function calcularOrcamento(
  itens: ItemOrcamento[],
  bdiOrcamento: number,
): { raiz: No[]; totais: Totais; porId: Map<string, No> } {
  const filhosDe = new Map<string | null, ItemOrcamento[]>();
  const ids = new Set(itens.map((i) => i.id));
  for (const i of itens) {
    const pai = i.pai_id && ids.has(i.pai_id) ? i.pai_id : null;
    filhosDe.set(pai, [...(filhosDe.get(pai) ?? []), i]);
  }
  const porId = new Map<string, No>();
  const montar = (
    pai: string | null,
    prefixo: string,
    nivel: number,
    visitados: Set<string>,
  ): No[] =>
    (filhosDe.get(pai) ?? []).sort(porOrdem).map((item, k) => {
      const numero = prefixo ? `${prefixo}.${k + 1}` : String(k + 1);
      const filhos = visitados.has(item.id)
        ? []
        : montar(item.id, numero, nivel + 1, new Set([...visitados, item.id]));
      const bdi = item.bdi_percentual ?? bdiOrcamento;
      let no: No;
      if (item.tipo === "etapa" || filhos.length) {
        const custoTotal = filhos.reduce((s, f) => s + f.custoTotal, 0n);
        const precoTotal = filhos.reduce((s, f) => s + f.precoTotal, 0n);
        no = {
          item,
          filhos,
          numero,
          nivel,
          bdi,
          custoUnitario: 0n,
          precoUnitario: 0n,
          custoTotal,
          precoTotal,
          percentual: 0,
        };
      } else {
        const q = qtd7(item.quantidade);
        const cu = centavos(item.custo_unitario);
        const pu = aplicarBdi(cu, bdi);
        no = {
          item,
          filhos,
          numero,
          nivel,
          bdi,
          custoUnitario: cu,
          precoUnitario: pu,
          custoTotal: multiplicar(q, cu),
          precoTotal: multiplicar(q, pu),
          percentual: 0,
        };
      }
      porId.set(item.id, no);
      return no;
    });
  const raiz = montar(null, "", 1, new Set());
  const custo = raiz.reduce((s, n) => s + n.custoTotal, 0n);
  const preco = raiz.reduce((s, n) => s + n.precoTotal, 0n);
  for (const n of porId.values())
    n.percentual = preco > 0n ? Number(dividir(n.precoTotal * 1_000_000n, preco)) / 10_000 : 0;
  return { raiz, totais: { custo, preco, bdiValor: preco - custo }, porId };
}

// Linhas na ordem da planilha, pulando os filhos das etapas recolhidas.
export function linhasVisiveis(raiz: No[], recolhidas: Set<string>): No[] {
  const r: No[] = [];
  const andar = (ns: No[]) => {
    for (const n of ns) {
      r.push(n);
      if (!recolhidas.has(n.item.id)) andar(n.filhos);
    }
  };
  andar(raiz);
  return r;
}

export const todasAsLinhas = (raiz: No[]) => linhasVisiveis(raiz, new Set());

// Numeração e nível gravados (para exportar e para quem lê o banco) a partir da posição na árvore.
export function renumerar(itens: ItemOrcamento[]) {
  const { porId } = calcularOrcamento(itens, 0);
  return itens
    .map((i) => ({
      id: i.id,
      numero: porId.get(i.id)?.numero ?? i.numero,
      nivel: porId.get(i.id)?.nivel ?? i.nivel,
    }))
    .filter((x) => {
      const i = itens.find((y) => y.id === x.id)!;
      return i.numero !== x.numero || i.nivel !== x.nivel;
    });
}

// Próxima ordem dentro de um pai (para adicionar no fim).
export const proximaOrdem = (itens: ItemOrcamento[], paiId: string | null) =>
  itens.filter((i) => (i.pai_id ?? null) === paiId).reduce((m, i) => Math.max(m, i.ordem), 0) + 1;

// Total por etapa de primeiro nível (resumo e PDF).
export const totaisPorEtapa = (raiz: No[]) =>
  raiz.map((n) => ({
    numero: n.numero,
    descricao: n.item.descricao,
    custo: n.custoTotal,
    preco: n.precoTotal,
    percentual: n.percentual,
  }));

// ───────────── troca de referência SINAPI ─────────────

export interface DiferencaItem {
  id: string;
  numero: string;
  codigo: string;
  descricao: string;
  antigo: bigint; // custo unitário em centavos
  novo: bigint | null; // null = código não existe na nova referência
  diferencaTotal: bigint; // no custo total do item
}

export function diferencaDeReferencia(
  nos: No[],
  novosCustos: Map<string, number | null>,
): { itens: DiferencaItem[]; totalAntigo: bigint; totalNovo: bigint } {
  const itens: DiferencaItem[] = [];
  let totalAntigo = 0n;
  let totalNovo = 0n;
  for (const n of nos) {
    if (n.item.tipo !== "item" || n.item.fonte !== "SINAPI" || !n.item.codigo) continue;
    const custo = novosCustos.get(n.item.codigo);
    const novo = custo === undefined || custo === null ? null : centavos(custo);
    const q = qtd7(n.item.quantidade);
    const totNovo = novo === null ? n.custoTotal : multiplicar(q, novo);
    totalAntigo += n.custoTotal;
    totalNovo += totNovo;
    if (novo === null || novo !== n.custoUnitario)
      itens.push({
        id: n.item.id,
        numero: n.numero,
        codigo: n.item.codigo,
        descricao: n.item.descricao,
        antigo: n.custoUnitario,
        novo,
        diferencaTotal: totNovo - n.custoTotal,
      });
  }
  return { itens, totalAntigo, totalNovo };
}

// ───────────── curva ABC e participação ─────────────

export type Categoria = "material" | "mao_obra" | "equipamento" | "outros";
export const ROTULO_CATEGORIA: Record<Categoria, string> = {
  material: "Material",
  mao_obra: "Mão de obra",
  equipamento: "Equipamento",
  outros: "Serviços e outros",
};
export function categoriaDaClasse(classe: string): Categoria {
  const c = normalizar(classe);
  if (/mao de obra|\bmo\b/.test(c)) return "mao_obra";
  if (/equipament/.test(c)) return "equipamento";
  if (/materia/.test(c)) return "material";
  return "outros";
}

export interface ItemAnaliticoAbc {
  tipo: "insumo" | "composicao";
  item_codigo: string;
  coeficiente: number;
}
export interface InfoInsumo {
  descricao: string;
  unidade: string;
  classe: string;
  preco: number | null;
}

export interface LinhaAbc {
  chave: string;
  codigo: string;
  descricao: string;
  unidade: string;
  categoria: Categoria;
  quantidade: bigint; // 7 casas
  custoUnitario: bigint; // centavos
  total: bigint; // centavos
  percentual: number;
  acumulado: number;
  classe: "A" | "B" | "C";
}

// Explode cada item até os insumos: composição SINAPI → itens do analítico (× coeficiente, em
// qualquer profundidade); insumo SINAPI → ele mesmo; próprio/cotação ou código sem analítico →
// entra como insumo com o custo do item. Soma as quantidades do mesmo insumo.
export function explodirInsumos(
  nos: No[],
  analitico: Map<string, ItemAnaliticoAbc[]>,
  insumos: Map<string, InfoInsumo>,
): Omit<LinhaAbc, "percentual" | "acumulado" | "classe">[] {
  const acc = new Map<string, Omit<LinhaAbc, "percentual" | "acumulado" | "classe">>();
  const somar = (
    chave: string,
    base: Omit<LinhaAbc, "percentual" | "acumulado" | "classe" | "quantidade" | "total">,
    q: bigint,
  ) => {
    const atual = acc.get(chave);
    if (atual) atual.quantidade += q;
    else acc.set(chave, { ...base, quantidade: q, total: 0n });
  };
  const descer = (codigo: string, q: bigint, profundidade: number) => {
    for (const it of analitico.get(codigo) ?? []) {
      const qi = dividir(q * qtd7(it.coeficiente), ESCALA_QTD);
      if (it.tipo === "composicao" && profundidade < 12 && analitico.has(it.item_codigo)) {
        descer(it.item_codigo, qi, profundidade + 1);
        continue;
      }
      const info = insumos.get(it.item_codigo);
      somar(
        `S${it.item_codigo}`,
        {
          chave: `S${it.item_codigo}`,
          codigo: it.item_codigo,
          descricao: info?.descricao ?? `Item ${it.item_codigo}`,
          unidade: info?.unidade ?? "",
          categoria: categoriaDaClasse(info?.classe ?? ""),
          custoUnitario: centavos(info?.preco ?? 0),
        },
        qi,
      );
    }
  };
  for (const n of todasAsLinhas(nos)) {
    const i = n.item;
    if (i.tipo !== "item" || n.filhos.length) continue;
    const q = qtd7(i.quantidade);
    if (i.fonte === "SINAPI" && i.codigo && analitico.has(i.codigo)) {
      descer(i.codigo, q, 0);
      continue;
    }
    const info = i.fonte === "SINAPI" ? insumos.get(i.codigo) : undefined;
    const chave = i.fonte === "SINAPI" && i.codigo ? `S${i.codigo}` : `P${i.codigo || i.id}`;
    somar(
      chave,
      {
        chave,
        codigo: i.codigo,
        descricao: info?.descricao ?? i.descricao,
        unidade: info?.unidade ?? i.unidade,
        categoria: categoriaDaClasse(info?.classe ?? ""),
        custoUnitario:
          info?.preco !== undefined && info.preco !== null ? centavos(info.preco) : n.custoUnitario,
      },
      q,
    );
  }
  return [...acc.values()].map((l) => ({
    ...l,
    total: multiplicar(l.quantidade, l.custoUnitario),
  }));
}

// A: até 80% do custo acumulado; B: até 95%; C: o resto. Ordena do maior para o menor.
export function curvaAbc(
  linhas: Omit<LinhaAbc, "percentual" | "acumulado" | "classe">[],
): LinhaAbc[] {
  const total = linhas.reduce((s, l) => s + l.total, 0n);
  let acumulado = 0;
  return [...linhas]
    .sort((a, b) =>
      b.total > a.total ? 1 : b.total < a.total ? -1 : a.codigo.localeCompare(b.codigo),
    )
    .map((l) => {
      const percentual = total > 0n ? Number(dividir(l.total * 1_000_000n, total)) / 10_000 : 0;
      const antes = acumulado;
      acumulado = Math.round((acumulado + percentual) * 10_000) / 10_000;
      const classe: LinhaAbc["classe"] = antes < 80 ? "A" : antes < 95 ? "B" : "C";
      return { ...l, percentual, acumulado, classe };
    });
}

export function participacao(abc: LinhaAbc[]) {
  const total = abc.reduce((s, l) => s + l.total, 0n);
  const por: Record<Categoria, bigint> = {
    material: 0n,
    mao_obra: 0n,
    equipamento: 0n,
    outros: 0n,
  };
  for (const l of abc) por[l.categoria] += l.total;
  return (Object.keys(por) as Categoria[]).map((c) => ({
    categoria: c,
    total: por[c],
    percentual: total > 0n ? Number(dividir(por[c] * 1_000_000n, total)) / 10_000 : 0,
  }));
}

export function resumoAbc(abc: LinhaAbc[]) {
  return (["A", "B", "C"] as const).map((c) => {
    const ls = abc.filter((l) => l.classe === c);
    return {
      classe: c,
      itens: ls.length,
      total: ls.reduce((s, l) => s + l.total, 0n),
      percentual: Math.round(ls.reduce((s, l) => s + l.percentual, 0) * 100) / 100,
    };
  });
}

// ───────────── validação ─────────────

export function validarOrcamento(d: { nome: string; bdi: string }) {
  if (!d.nome.trim()) return "Informe o nome do orçamento.";
  const b = Number(d.bdi.replace(",", "."));
  if (d.bdi.trim() && (!Number.isFinite(b) || b < 0 || b > 1000)) return "BDI inválido.";
  return null;
}

export const rotuloVersao = (o: Pick<Orcamento, "nome" | "versao">) => `${o.nome} · v${o.versao}`;
