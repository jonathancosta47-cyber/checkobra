// Edição direta na planilha do orçamento: as alterações ficam pendentes (os totais já mudam na
// tela) até "Salvar planilha"; e o índice de correção (INCC, IPCA…) aplicado aos custos unitários.
// Só lógica, sem tela e sem banco.
import { centavos, centavosParaNumero, dividir, paraInteiro } from "./moeda";
import { lerNumero } from "./importar-cronograma";
import { descendentesDe } from "./orcamento-edicao";
import type { Fonte, ItemOrcamento } from "./orcamento";

export type CampoEditavel =
  "descricao" | "codigo" | "unidade" | "fonte" | "quantidade" | "custo_unitario";
export type Alteracao = Partial<Pick<ItemOrcamento, CampoEditavel>>;
export type Pendentes = ReadonlyMap<string, Alteracao>;

// Registra a edição de um campo; se voltou ao valor gravado, deixa de ser pendente.
export function registrarEdicao(
  pendentes: Pendentes,
  original: ItemOrcamento,
  campos: Alteracao,
): Map<string, Alteracao> {
  const n = new Map(pendentes);
  const atual: Record<string, unknown> = { ...(n.get(original.id) ?? {}) };
  for (const [k, v] of Object.entries(campos)) {
    const gravado = original[k as CampoEditavel];
    const igual =
      typeof v === "number" ? Number(gravado) === v : String(gravado ?? "") === String(v ?? "");
    if (igual) delete atual[k];
    else atual[k] = v;
  }
  if (Object.keys(atual).length) n.set(original.id, atual as Alteracao);
  else n.delete(original.id);
  return n;
}

// Itens como aparecem na tela (gravado + pendente).
export const aplicarPendentes = (itens: ItemOrcamento[], p: Pendentes): ItemOrcamento[] =>
  p.size ? itens.map((i) => (p.has(i.id) ? { ...i, ...p.get(i.id) } : i)) : itens;

// Tira das pendências o que já não existe (linhas excluídas) ou o que acabou de ser gravado.
export function limparPendentes(
  p: Pendentes,
  existentes: Iterable<string>,
  gravados?: { id: string; campos: string[] },
): Map<string, Alteracao> {
  const ids = new Set(existentes);
  const n = new Map<string, Alteracao>();
  for (const [id, alt] of p) {
    if (!ids.has(id)) continue;
    const resto: Record<string, unknown> = { ...alt };
    if (gravados?.id === id) for (const c of gravados.campos) delete resto[c];
    if (Object.keys(resto).length) n.set(id, resto as Alteracao);
  }
  return n;
}

// Lista para gravar, com o valor de antes (para desfazer depois de salvar).
export function paraGravar(itens: ItemOrcamento[], p: Pendentes) {
  return [...p].flatMap(([id, d]) => {
    const i = itens.find((x) => x.id === id);
    if (!i) return [];
    const antes = Object.fromEntries(
      Object.keys(d).map((k) => [k, i[k as CampoEditavel]]),
    ) as Alteracao;
    return [{ id, d, antes }];
  });
}

// ───────────── leitura do que foi digitado na célula ─────────────

export type Leitura<T> = { ok: true; valor: T } | { ok: false; erro: string };

export function lerCampo(campo: CampoEditavel, texto: string): Leitura<string | number> {
  const t = texto.trim();
  if (campo === "descricao")
    return t ? { ok: true, valor: t } : { ok: false, erro: "A descrição não pode ficar vazia." };
  if (campo === "codigo" || campo === "unidade") return { ok: true, valor: t };
  if (campo === "fonte")
    return ["SINAPI", "PROPRIO", "COTACAO"].includes(t)
      ? { ok: true, valor: t as Fonte }
      : { ok: false, erro: "Fonte inválida." };
  const n = t === "" ? 0 : lerNumero(t);
  if (n === null || Number.isNaN(n) || n < 0)
    return { ok: false, erro: "Digite um número igual ou maior que zero." };
  return campo === "quantidade"
    ? { ok: true, valor: Math.round(n * 1e7) / 1e7 } // até 7 casas
    : { ok: true, valor: centavosParaNumero(centavos(n)) }; // centavos, meio para cima
}

// ───────────── índice de correção ─────────────

// Percentual (4 casas) a partir do percentual digitado ou dos números-índice (base → atual).
export function percentualDoIndice(
  e: { modo: "percentual"; percentual: string } | { modo: "numeros"; base: string; atual: string },
): Leitura<number> {
  if (e.modo === "percentual") {
    const p = lerNumero(e.percentual.trim().replace(/%$/, ""));
    if (p === null || Number.isNaN(p)) return { ok: false, erro: "Digite o percentual." };
    if (p <= -100) return { ok: false, erro: "O percentual precisa ser maior que -100%." };
    return { ok: true, valor: Math.round(p * 1e4) / 1e4 };
  }
  const b = lerNumero(e.base.trim());
  const a = lerNumero(e.atual.trim());
  if (b === null || a === null || Number.isNaN(b) || Number.isNaN(a) || b <= 0 || a <= 0)
    return { ok: false, erro: "Digite o índice da data-base e o atual (maiores que zero)." };
  return { ok: true, valor: Math.round((a / b - 1) * 100 * 1e4) / 1e4 };
}

export interface EscopoIndice {
  etapaId?: string | null; // só os itens dentro desta etapa
  fonte?: Fonte | "todas";
}

// Novo custo unitário de cada item atingido: custo × (1 + p%), arredondado a centavos.
export function corrigirCustos(
  itens: ItemOrcamento[],
  percentual: number,
  escopo: EscopoIndice = {},
): { id: string; antes: number; depois: number }[] {
  const dentro = escopo.etapaId ? descendentesDe(itens, escopo.etapaId) : null;
  const fator = 1_000_000n + paraInteiro(percentual, 4); // 3,25% → 1_032_500
  const temFilho = new Set(itens.map((i) => i.pai_id).filter(Boolean));
  return itens
    .filter(
      (i) =>
        i.tipo === "item" &&
        !temFilho.has(i.id) &&
        (!dentro || dentro.has(i.id)) &&
        (!escopo.fonte || escopo.fonte === "todas" || i.fonte === escopo.fonte),
    )
    .map((i) => {
      const antes = centavos(i.custo_unitario);
      const depois = dividir(antes * fator, 1_000_000n);
      return {
        id: i.id,
        antes: centavosParaNumero(antes),
        depois: centavosParaNumero(depois < 0n ? 0n : depois),
      };
    })
    .filter((x) => x.antes !== x.depois);
}

// Linha para o histórico nas observações do orçamento.
export function notaDoIndice(p: {
  nome: string;
  percentual: number;
  itens: number;
  data: string; // AAAA-MM-DD
  onde?: string;
}) {
  const [a, m, d] = p.data.split("-");
  const pct = p.percentual.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  const sinal = p.percentual > 0 ? "+" : "";
  return `${d}/${m}/${a} — índice de correção ${p.nome || "sem nome"} ${sinal}${pct}% aplicado nos custos unitários de ${p.itens} ${p.itens === 1 ? "item" : "itens"}${p.onde ? ` (${p.onde})` : ""}.`;
}
