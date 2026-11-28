// Contratos de empreiteiros (fase 2 de Orçamento e Medições): valores, saldo dos itens do orçamento
// entre os contratos, numeração, status e prévia de aditivos. Só lógica (valores em centavos e
// quantidades com 7 casas, sem erro de ponto flutuante).
import type { Database } from "@/integrations/supabase/types";
import { centavos, multiplicar, qtd7 } from "./moeda";

type Tabelas = Database["public"]["Tables"];
export type Contrato = Pick<
  Tabelas["contratos"]["Row"],
  | "id"
  | "empreendimento_id"
  | "empreiteiro_id"
  | "orcamento_id"
  | "numero"
  | "objeto"
  | "retencao_percentual"
  | "inicio"
  | "termino"
  | "status"
  | "observacoes"
  | "ativado_em"
  | "created_at"
>;
export type ItemContrato = Pick<
  Tabelas["contrato_itens"]["Row"],
  "id" | "contrato_id" | "orcamento_item_id" | "quantidade" | "preco_unitario"
>;
export type Aditivo = Pick<
  Tabelas["contrato_aditivos"]["Row"],
  "id" | "contrato_id" | "numero" | "data" | "motivo" | "novo_termino" | "status" | "aplicado_em"
>;
export type LinhaAditivo = Pick<
  Tabelas["contrato_aditivo_itens"]["Row"],
  | "id"
  | "aditivo_id"
  | "orcamento_item_id"
  | "quantidade_nova"
  | "preco_novo"
  | "quantidade_anterior"
  | "preco_anterior"
>;

export type StatusContrato = "rascunho" | "vigente" | "encerrado" | "cancelado";
export const ROTULO_STATUS_CONTRATO: Record<StatusContrato, string> = {
  rascunho: "Rascunho",
  vigente: "Vigente",
  encerrado: "Encerrado",
  cancelado: "Cancelado",
};
export const TOM_STATUS_CONTRATO: Record<StatusContrato, "aberta" | "ok" | "andamento" | "nc"> = {
  rascunho: "aberta",
  vigente: "ok",
  encerrado: "andamento",
  cancelado: "nc",
};

// Mudanças de status permitidas (o banco confere as mesmas).
export function proximosStatus(s: StatusContrato): StatusContrato[] {
  if (s === "rascunho") return ["vigente", "cancelado"];
  if (s === "vigente") return ["encerrado", "cancelado"];
  return [];
}

// "CT-001", "CT-002"... (o maior número usado + 1; ignora números fora do padrão).
export function proximoNumero(numeros: string[]): string {
  const max = numeros.reduce((m, n) => {
    const x = /^CT-(\d+)$/i.exec(n.trim());
    return x ? Math.max(m, Number(x[1])) : m;
  }, 0);
  return `CT-${String(max + 1).padStart(3, "0")}`;
}

export interface DadosContrato {
  numero: string;
  objeto: string;
  empreiteiroId: string;
  retencao: number | null;
  inicio: string;
  termino: string;
}

export function validarContrato(d: DadosContrato): string | null {
  if (!d.empreiteiroId) return "Escolha o empreiteiro.";
  if (!d.numero.trim()) return "Informe o número do contrato.";
  if (!d.objeto.trim()) return "Descreva o objeto do contrato.";
  if (d.retencao === null || Number.isNaN(d.retencao) || d.retencao < 0 || d.retencao > 100)
    return "Retenção precisa estar entre 0% e 100%.";
  if (d.inicio && d.termino && d.termino < d.inicio)
    return "O término não pode ser antes do início.";
  return null;
}

// ───────────── valores ─────────────

export interface ItemOrcado {
  id: string;
  quantidade: number; // orçada
  custo_unitario: number; // orçado (sem BDI)
}

// Valor do contrato = Σ quantidade contratada × preço contratado (cada item arredondado a centavos).
export const valorDoItem = (i: Pick<ItemContrato, "quantidade" | "preco_unitario">) =>
  multiplicar(qtd7(i.quantidade), centavos(i.preco_unitario));
export const valorDoContrato = (itens: Pick<ItemContrato, "quantidade" | "preco_unitario">[]) =>
  itens.reduce((s, i) => s + valorDoItem(i), 0n);

// Quanto os mesmos itens custariam pelo orçamento (quantidade contratada × custo orçado).
export function valorOrcadoDosItens(
  itens: Pick<ItemContrato, "orcamento_item_id" | "quantidade">[],
  orcados: Map<string, ItemOrcado>,
): bigint {
  return itens.reduce((s, i) => {
    const o = orcados.get(i.orcamento_item_id);
    return s + (o ? multiplicar(qtd7(i.quantidade), centavos(o.custo_unitario)) : 0n);
  }, 0n);
}

export interface SaldoItem {
  orcado: bigint; // quantidade orçada (7 casas)
  outros: bigint; // contratada em outros contratos (não cancelados)
  aqui: bigint; // contratada neste contrato
  saldo: bigint; // orçado − outros − aqui (negativo = passou do orçado)
}

// Saldo de cada item do orçamento entre os contratos. Contratos cancelados não contam.
export function saldoDosItens(
  orcados: ItemOrcado[],
  contratados: (Pick<ItemContrato, "contrato_id" | "orcamento_item_id" | "quantidade"> & {
    status: string;
  })[],
  contratoAtual: string | null,
): Map<string, SaldoItem> {
  const m = new Map<string, SaldoItem>();
  for (const o of orcados) {
    const q = qtd7(o.quantidade);
    m.set(o.id, { orcado: q, outros: 0n, aqui: 0n, saldo: q });
  }
  for (const c of contratados) {
    if (c.status === "cancelado") continue;
    const s = m.get(c.orcamento_item_id);
    if (!s) continue;
    const q = qtd7(c.quantidade);
    if (c.contrato_id === contratoAtual) s.aqui += q;
    else s.outros += q;
    s.saldo = s.orcado - s.outros - s.aqui;
  }
  return m;
}

// Itens deste contrato que, somados aos outros contratos, passam do orçado.
export const itensAcimaDoOrcado = (saldos: Map<string, SaldoItem>) =>
  [...saldos.entries()].filter(([, s]) => s.aqui > 0n && s.saldo < 0n).map(([id]) => id);

// Quantidade sugerida ao incluir um item: o saldo (se positivo) ou a quantidade orçada.
export function quantidadeSugerida(s: SaldoItem | undefined): number {
  if (!s) return 0;
  const q = s.saldo > 0n ? s.saldo : s.orcado;
  return Number(q) / 1e7;
}

// ───────────── aditivos ─────────────

export interface LinhaPreviaAditivo {
  orcamento_item_id: string;
  antes: { quantidade: number; preco: number } | null; // null = item novo no contrato
  depois: { quantidade: number; preco: number };
  diferenca: bigint; // no valor do item (centavos)
}

// Prévia: como cada item fica e quanto o contrato muda (aplicado, usa os valores anteriores
// guardados nas linhas).
export function previaDoAditivo(
  itensContrato: Pick<ItemContrato, "orcamento_item_id" | "quantidade" | "preco_unitario">[],
  linhas: Pick<
    LinhaAditivo,
    | "orcamento_item_id"
    | "quantidade_nova"
    | "preco_novo"
    | "quantidade_anterior"
    | "preco_anterior"
  >[],
  aplicado: boolean,
) {
  const atuais = new Map(itensContrato.map((i) => [i.orcamento_item_id, i]));
  const linhasPrevia: LinhaPreviaAditivo[] = linhas.map((l) => {
    const atual = atuais.get(l.orcamento_item_id);
    const antes = aplicado
      ? l.quantidade_anterior === null || l.preco_anterior === null
        ? null
        : { quantidade: Number(l.quantidade_anterior), preco: Number(l.preco_anterior) }
      : atual
        ? { quantidade: Number(atual.quantidade), preco: Number(atual.preco_unitario) }
        : null;
    const depois = { quantidade: Number(l.quantidade_nova), preco: Number(l.preco_novo) };
    const vAntes = antes
      ? valorDoItem({ quantidade: antes.quantidade, preco_unitario: antes.preco })
      : 0n;
    const vDepois = valorDoItem({ quantidade: depois.quantidade, preco_unitario: depois.preco });
    return { orcamento_item_id: l.orcamento_item_id, antes, depois, diferenca: vDepois - vAntes };
  });
  return {
    linhas: linhasPrevia,
    diferenca: linhasPrevia.reduce((s, l) => s + l.diferenca, 0n),
  };
}

export const proximoNumeroAditivo = (aditivos: Pick<Aditivo, "numero">[]) =>
  aditivos.reduce((m, a) => Math.max(m, a.numero), 0) + 1;
