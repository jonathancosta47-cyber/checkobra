// Programação de pagamentos (fase 4 de Orçamento e Medições): situação das parcelas (atrasado é
// calculado), parcelas sugeridas, saldo a programar, líquido e retido (o MESMO cálculo do banco),
// alertas de vencimento, fluxo de caixa por semana e por mês e calendário. Só lógica, em centavos.
import type { Database } from "@/integrations/supabase/types";
import { aplicarBdi, centavos, dividir } from "./moeda";
import { valorDoItem } from "./contratos";
import { diasEntre, fimDoMes, inicioDaSemana, inicioDoMes, somarDias } from "./last-planner";

type Tabelas = Database["public"]["Tables"];
export type Pagamento = Pick<
  Tabelas["pagamentos"]["Row"],
  | "id"
  | "empreendimento_id"
  | "contrato_id"
  | "medicao_id"
  | "tipo"
  | "parcela"
  | "vencimento"
  | "valor"
  | "forma"
  | "status"
  | "pago_em"
  | "valor_pago"
  | "comprovante_caminho"
  | "observacao"
>;

export type Forma = "pix" | "boleto" | "transferencia" | "outro";
export const ROTULO_FORMA: Record<Forma, string> = {
  pix: "PIX",
  boleto: "Boleto",
  transferencia: "Transferência",
  outro: "Outro",
};

export type Situacao = "programado" | "vence_logo" | "atrasado" | "pago" | "cancelado";
export const ROTULO_SITUACAO_PAGAMENTO: Record<Situacao, string> = {
  programado: "Programado",
  vence_logo: "Vence em breve",
  atrasado: "Atrasado",
  pago: "Pago",
  cancelado: "Cancelado",
};
export const TOM_SITUACAO_PAGAMENTO: Record<Situacao, "aberta" | "andamento" | "nc" | "ok"> = {
  programado: "aberta",
  vence_logo: "andamento",
  atrasado: "nc",
  pago: "ok",
  cancelado: "andamento",
};
export const DIAS_ALERTA = 3; // "vence em breve": até 3 dias

export function situacaoDoPagamento(
  p: Pick<Pagamento, "status" | "vencimento">,
  hoje: string,
): Situacao {
  if (p.status === "pago") return "pago";
  if (p.status === "cancelado") return "cancelado";
  if (p.vencimento < hoje) return "atrasado";
  if (diasEntre(hoje, p.vencimento) <= DIAS_ALERTA) return "vence_logo";
  return "programado";
}

// ───────────── valores a pagar (iguais ao banco) ─────────────

// Líquido da medição: Σ itens (cada um arredondado) − retenção arredondada − descontos.
export function liquidoDaMedicao(
  itens: { quantidade: number; preco_unitario: number }[],
  retencaoPercentual: number | string,
  descontos: number | string,
) {
  const bruto = itens.reduce((s, i) => s + valorDoItem(i), 0n);
  const retencao = aplicarBdi(bruto, retencaoPercentual) - bruto;
  return { bruto, retencao, liquido: bruto - retencao - centavos(descontos) };
}

export const somaProgramada = (pagamentos: Pick<Pagamento, "status" | "valor">[]) =>
  pagamentos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + centavos(p.valor), 0n);

// O que ainda falta programar (líquido ou retido − parcelas não canceladas).
export const saldoAProgramar = (total: bigint, pagamentos: Pick<Pagamento, "status" | "valor">[]) =>
  total - somaProgramada(pagamentos);

export interface ParcelaSugerida {
  parcela: number;
  vencimento: string;
  valor: bigint;
}

// Divide o valor em n parcelas (a sobra do arredondamento vai na última); a 1ª vence "dias" depois da
// data base e as seguintes, a cada 30 dias.
export function parcelasSugeridas(
  total: bigint,
  base: string,
  n = 1,
  dias = 30,
  primeira = 1,
): ParcelaSugerida[] {
  if (total <= 0n || n < 1) return [];
  const parte = dividir(total, BigInt(n));
  return Array.from({ length: n }, (_, k) => ({
    parcela: primeira + k,
    vencimento: somarDias(base, dias + 30 * k),
    valor: k === n - 1 ? total - parte * BigInt(n - 1) : parte,
  }));
}

// ───────────── alertas ─────────────

export function alertas(
  pagamentos: Pick<Pagamento, "status" | "vencimento" | "valor">[],
  hoje: string,
) {
  const atrasados = pagamentos.filter((p) => situacaoDoPagamento(p, hoje) === "atrasado");
  const logo = pagamentos.filter((p) => situacaoDoPagamento(p, hoje) === "vence_logo");
  return {
    atrasados: atrasados.length,
    valorAtrasado: atrasados.reduce((s, p) => s + centavos(p.valor), 0n),
    vencemLogo: logo.length,
    valorVencemLogo: logo.reduce((s, p) => s + centavos(p.valor), 0n),
  };
}

// ───────────── fluxo de caixa ─────────────

export interface PeriodoCaixa {
  inicio: string;
  fim: string;
  previsto: bigint; // parcelas não canceladas, pelo vencimento
  realizado: bigint; // pagas, pela data de pagamento (valor pago)
  previstoAcumulado: bigint;
  realizadoAcumulado: bigint;
}

// Agrupa por semana (segunda a domingo) ou por mês, do primeiro ao último movimento.
export function fluxoDeCaixa(
  pagamentos: Pick<Pagamento, "status" | "vencimento" | "valor" | "pago_em" | "valor_pago">[],
  por: "semana" | "mes",
): PeriodoCaixa[] {
  const validos = pagamentos.filter((p) => p.status !== "cancelado");
  if (!validos.length) return [];
  const datas = validos.flatMap((p) => [p.vencimento, ...(p.pago_em ? [p.pago_em] : [])]).sort();
  const inicioDe = (d: string) => (por === "semana" ? inicioDaSemana(d) : inicioDoMes(d));
  const fimDe = (d: string) => (por === "semana" ? somarDias(d, 6) : fimDoMes(d));
  const r: PeriodoCaixa[] = [];
  let accP = 0n;
  let accR = 0n;
  for (
    let ini = inicioDe(datas[0]!);
    ini <= datas.at(-1)! && r.length < 400;
    ini = somarDias(fimDe(ini), 1)
  ) {
    const fim = fimDe(ini);
    const dentro = (d: string | null) => !!d && d >= ini && d <= fim;
    const previsto = validos
      .filter((p) => dentro(p.vencimento))
      .reduce((s, p) => s + centavos(p.valor), 0n);
    const realizado = validos
      .filter((p) => p.status === "pago" && dentro(p.pago_em))
      .reduce((s, p) => s + centavos(p.valor_pago ?? p.valor), 0n);
    accP += previsto;
    accR += realizado;
    r.push({
      inicio: ini,
      fim,
      previsto,
      realizado,
      previstoAcumulado: accP,
      realizadoAcumulado: accR,
    });
  }
  return r;
}

// ───────────── calendário ─────────────

export interface DiaCalendario {
  data: string;
  doMes: boolean;
  total: bigint;
  quantidade: number;
  atrasado: boolean;
}

// Semanas (segunda a domingo) que cobrem o mês, com o total a pagar de cada dia.
export function calendarioDoMes(
  mes: string, // AAAA-MM-01
  pagamentos: Pick<Pagamento, "status" | "vencimento" | "valor">[],
  hoje: string,
): DiaCalendario[][] {
  const inicio = inicioDaSemana(mes);
  const fim = somarDias(inicioDaSemana(fimDoMes(mes)), 6);
  const semanas: DiaCalendario[][] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 7)) {
    semanas.push(
      Array.from({ length: 7 }, (_, k) => {
        const data = somarDias(d, k);
        const doDia = pagamentos.filter((p) => p.status !== "cancelado" && p.vencimento === data);
        return {
          data,
          doMes: data.slice(0, 7) === mes.slice(0, 7),
          total: doDia.reduce((s, p) => s + centavos(p.valor), 0n),
          quantidade: doDia.length,
          atrasado: doDia.some((p) => situacaoDoPagamento(p, hoje) === "atrasado"),
        };
      }),
    );
  }
  return semanas;
}
