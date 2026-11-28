// Boletim de medição (fase 3 de Orçamento e Medições): por item do contrato, o anterior aprovado,
// o medido no período, o acumulado, o saldo e o % físico; valores bruto, retenção, descontos e
// líquido; sugestão da quantidade pelo % executado do Last Planner; período sugerido e regras de
// envio e aprovação (as mesmas que o banco confere). Só lógica, em centavos e 7 casas.
import type { Database } from "@/integrations/supabase/types";
import { aplicarBdi, centavos, dividir, multiplicar, qtd7, ESCALA_QTD } from "./moeda";
import {
  duracao,
  executadoEm,
  fimDoMes,
  somarDias,
  type Avanco,
  type Tarefa,
} from "./last-planner";
import type { ItemContrato } from "./contratos";

type Tabelas = Database["public"]["Tables"];
export type Medicao = Pick<
  Tabelas["medicoes"]["Row"],
  | "id"
  | "empreendimento_id"
  | "contrato_id"
  | "numero"
  | "periodo_inicio"
  | "periodo_fim"
  | "status"
  | "descontos"
  | "descricao_descontos"
  | "observacoes"
  | "enviada_em"
  | "enviada_por"
  | "aprovada_em"
  | "aprovada_por"
  | "motivo_rejeicao"
  | "created_at"
>;
export type ItemMedicao = Pick<
  Tabelas["medicao_itens"]["Row"],
  | "id"
  | "medicao_id"
  | "contrato_item_id"
  | "quantidade"
  | "quantidade_sugerida"
  | "justificativa"
  | "observacao"
>;
export type Anexo = Pick<
  Tabelas["medicao_anexos"]["Row"],
  "id" | "medicao_id" | "medicao_item_id" | "caminho" | "tipo" | "nome" | "legenda" | "created_at"
>;

export type StatusMedicao = "rascunho" | "enviada" | "aprovada" | "rejeitada";
export const ROTULO_STATUS_MEDICAO: Record<StatusMedicao, string> = {
  rascunho: "Rascunho",
  enviada: "Enviada",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
};
export const TOM_STATUS_MEDICAO: Record<StatusMedicao, "aberta" | "andamento" | "ok" | "nc"> = {
  rascunho: "aberta",
  enviada: "andamento",
  aprovada: "ok",
  rejeitada: "nc",
};

// Quem pode aprovar ou rejeitar: o admin da empresa, ou um engenheiro diferente de quem enviou.
export function podeAprovar(
  m: Pick<Medicao, "status" | "enviada_por">,
  usuario: { id: string; papel: string },
): boolean {
  if (m.status !== "enviada") return false;
  if (usuario.papel === "admin_empresa") return true;
  return usuario.papel === "engenheiro" && m.enviada_por !== usuario.id;
}

// ───────────── boletim ─────────────

export interface LinhaBoletim {
  contratoItemId: string;
  orcamentoItemId: string;
  contratado: bigint; // quantidade (7 casas)
  preco: bigint; // preço contratado (centavos)
  anterior: bigint; // aprovado nas medições anteriores
  periodo: bigint; // medido nesta medição
  acumulado: bigint;
  saldo: bigint; // contratado − acumulado (negativo = acima do contratado)
  fisico: number; // acumulado ÷ contratado, em %
  valorPeriodo: bigint; // período × preço (centavos)
  valorAcumulado: bigint;
  acima: boolean;
  item: ItemMedicao | null; // linha gravada nesta medição (null = ainda não medido)
}

// Itens do contrato no boletim da medição atual. "Anterior" = medições APROVADAS de número menor.
export function linhasDoBoletim(
  itensContrato: Pick<ItemContrato, "id" | "orcamento_item_id" | "quantidade" | "preco_unitario">[],
  medicoes: (Pick<Medicao, "id" | "numero" | "status"> & {
    itens: Pick<ItemMedicao, "contrato_item_id" | "quantidade">[];
  })[],
  atual: Pick<Medicao, "id" | "numero">,
  itensAtual: ItemMedicao[],
): LinhaBoletim[] {
  const anteriores = new Map<string, bigint>();
  for (const m of medicoes)
    if (m.status === "aprovada" && m.numero < atual.numero && m.id !== atual.id)
      for (const i of m.itens)
        anteriores.set(
          i.contrato_item_id,
          (anteriores.get(i.contrato_item_id) ?? 0n) + qtd7(i.quantidade),
        );
  const doAtual = new Map(itensAtual.map((i) => [i.contrato_item_id, i]));
  return itensContrato.map((ci) => {
    const contratado = qtd7(ci.quantidade);
    const preco = centavos(ci.preco_unitario);
    const anterior = anteriores.get(ci.id) ?? 0n;
    const item = doAtual.get(ci.id) ?? null;
    const periodo = item ? qtd7(item.quantidade) : 0n;
    const acumulado = anterior + periodo;
    return {
      contratoItemId: ci.id,
      orcamentoItemId: ci.orcamento_item_id,
      contratado,
      preco,
      anterior,
      periodo,
      acumulado,
      saldo: contratado - acumulado,
      fisico: contratado > 0n ? Number(dividir(acumulado * 1_000_000n, contratado)) / 10_000 : 0,
      valorPeriodo: multiplicar(periodo, preco),
      valorAcumulado: multiplicar(acumulado, preco),
      acima: acumulado > contratado,
      item,
    };
  });
}

export interface TotaisBoletim {
  bruto: bigint; // do período
  retencao: bigint;
  descontos: bigint;
  liquido: bigint;
  contratado: bigint; // valor total do contrato
  acumulado: bigint; // valor medido até esta medição
  fisicoFinanceiro: number; // acumulado ÷ contratado (valor), em %
}

// Bruto = soma dos itens (cada um arredondado); retenção = bruto × % do contrato.
export function totaisDoBoletim(
  linhas: LinhaBoletim[],
  retencaoPercentual: number | string,
  descontos: number | string,
): TotaisBoletim {
  const bruto = linhas.reduce((s, l) => s + l.valorPeriodo, 0n);
  // aplicarBdi(x, -r) não serve (BDI é acréscimo); retenção = bruto × r / 100
  const retencao = aplicarBdi(bruto, retencaoPercentual) - bruto;
  const desc = centavos(descontos);
  const contratado = linhas.reduce((s, l) => s + multiplicar(l.contratado, l.preco), 0n);
  const acumulado = linhas.reduce((s, l) => s + l.valorAcumulado, 0n);
  return {
    bruto,
    retencao,
    descontos: desc,
    liquido: bruto - retencao - desc,
    contratado,
    acumulado,
    fisicoFinanceiro:
      contratado > 0n ? Number(dividir(acumulado * 1_000_000n, contratado)) / 10_000 : 0,
  };
}

// O que impede enviar (o banco confere o mesmo).
export function problemasParaEnviar(linhas: LinhaBoletim[]): string[] {
  const p: string[] = [];
  if (!linhas.some((l) => l.periodo > 0n))
    p.push("Informe a quantidade medida de pelo menos um item.");
  const sem = linhas.filter(
    (l) => l.acima && l.periodo > 0n && !(l.item?.justificativa ?? "").trim(),
  );
  if (sem.length)
    p.push(
      `${sem.length} ${sem.length === 1 ? "item passa" : "itens passam"} do contratado: escreva a justificativa.`,
    );
  return p;
}

// ───────────── sugestões ─────────────

// Período sugerido para a próxima medição: começa no dia seguinte ao fim da última (ou no início do
// contrato, ou no 1º dia do mês de hoje) e vai até o fim daquele mês.
export function periodoSugerido(
  ultimaFim: string | null,
  inicioContrato: string | null,
  hoje: string,
): { inicio: string; fim: string } {
  const inicio = ultimaFim ? somarDias(ultimaFim, 1) : (inicioContrato ?? `${hoje.slice(0, 7)}-01`);
  return { inicio, fim: fimDoMes(inicio) };
}

export const proximoNumeroMedicao = (medicoes: Pick<Medicao, "numero">[]) =>
  medicoes.reduce((m, x) => Math.max(m, x.numero), 0) + 1;

// % executado (0–100) das tarefas, ponderado pela duração, ao fim do dia "data".
export function executadoPonderado(
  tarefas: Pick<Tarefa, "id" | "inicio" | "termino" | "executado" | "concluida_em">[],
  avancos: Avanco[],
  data: string,
  hoje: string,
): number {
  let soma = 0;
  let pesos = 0;
  for (const t of tarefas) {
    const w = duracao(t);
    soma += w * executadoEm(t, avancos, data, hoje);
    pesos += w;
  }
  return pesos ? soma / pesos : 0;
}

// Sugestão do Last Planner para o período: contratado × (% executado no fim do período − % no dia
// anterior ao início), com as tarefas da mesma atividade do sequenciamento. Nunca negativa;
// null quando não há tarefas ligadas.
export function sugestaoPeloPlanner(
  contratado: number,
  tarefas: Pick<Tarefa, "id" | "inicio" | "termino" | "executado" | "concluida_em">[],
  avancos: Avanco[],
  periodo: { inicio: string; fim: string },
  hoje: string,
): number | null {
  if (!tarefas.length) return null;
  const antes = executadoPonderado(tarefas, avancos, somarDias(periodo.inicio, -1), hoje);
  const depois = executadoPonderado(tarefas, avancos, periodo.fim, hoje);
  const delta = Math.max(0, depois - antes);
  // em 7 casas, sem float acumulado: contratado × delta% (delta com 4 casas)
  const q = dividir(qtd7(contratado) * BigInt(Math.round(delta * 10_000)), 1_000_000n);
  return Number(q) / Number(ESCALA_QTD);
}

export const nomeArquivoAnexo = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-80) || "arquivo";
