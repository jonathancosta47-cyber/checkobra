// Ligação orçamento × planejamento: valor orçado de cada atividade do sequenciamento, peso das
// tarefas pelo custo (dividido entre as tarefas da atividade pela duração) e cronograma
// físico-financeiro por mês (previsto pelas datas, executado pelo % executado). Só lógica.
import {
  duracao,
  executadoEm,
  fimDoMes,
  inicioDoMes,
  maior,
  menor,
  previstoEm,
  somarDias,
  type Avanco,
  type Tarefa,
} from "./last-planner";
import type { No } from "./orcamento";
import { dividir } from "./moeda";

// Valor orçado (preço com BDI, em centavos) por atividade. O item usa a própria atividade; sem
// atividade, herda a da etapa acima dele. Itens sem atividade nenhuma ficam em "".
export function valorPorAtividade(raiz: No[]): Map<string, bigint> {
  const m = new Map<string, bigint>();
  const andar = (nos: No[], herdada: string) => {
    for (const n of nos) {
      const cod = n.item.codigo_sequencia || herdada;
      if (n.filhos.length) andar(n.filhos, cod);
      else if (n.item.tipo === "item") m.set(cod, (m.get(cod) ?? 0n) + n.precoTotal);
    }
  };
  andar(raiz, "");
  return m;
}

export interface DistribuicaoPesos {
  pesos: Map<string, bigint>; // tarefa → centavos
  semValor: string[]; // tarefas cuja atividade não tem valor no orçamento
  semTarefa: { codigo: string; valor: bigint }[]; // valor orçado sem tarefa programada
  semAtividade: bigint; // valor de itens do orçamento sem atividade
}

// O valor de cada atividade é dividido entre as tarefas dela pela duração (em dias); a sobra do
// arredondamento vai para a última tarefa, para a soma bater com o orçado ao centavo.
export function distribuirPesos(
  tarefas: Pick<Tarefa, "id" | "codigo_sequencia" | "inicio" | "termino">[],
  valores: Map<string, bigint>,
): DistribuicaoPesos {
  const pesos = new Map<string, bigint>();
  const semValor: string[] = [];
  const porCodigo = new Map<string, typeof tarefas>();
  for (const t of tarefas) {
    if (!t.codigo_sequencia || !valores.get(t.codigo_sequencia)) {
      semValor.push(t.id);
      continue;
    }
    porCodigo.set(t.codigo_sequencia, [...(porCodigo.get(t.codigo_sequencia) ?? []), t]);
  }
  for (const [cod, lista] of porCodigo) {
    const valor = valores.get(cod)!;
    const ordenadas = [...lista].sort(
      (a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id),
    );
    const dias = ordenadas.map((t) => BigInt(duracao(t)));
    const totalDias = dias.reduce((s, d) => s + d, 0n);
    let distribuido = 0n;
    ordenadas.forEach((t, k) => {
      const parte =
        k === ordenadas.length - 1 ? valor - distribuido : dividir(valor * dias[k]!, totalDias);
      pesos.set(t.id, parte);
      distribuido += parte;
    });
  }
  const semTarefa = [...valores.entries()]
    .filter(([cod, v]) => cod && v > 0n && !porCodigo.has(cod))
    .map(([codigo, valor]) => ({ codigo, valor }));
  return { pesos, semValor, semTarefa, semAtividade: valores.get("") ?? 0n };
}

// Peso gravado na tarefa (reais, > 0). Tarefa sem valor no orçamento fica com peso mínimo
// (0,01) para não pesar no avanço ponderado pelo custo.
export const PESO_MINIMO = 0.01;
export function pesosParaGravar(tarefas: { id: string }[], d: DistribuicaoPesos) {
  return tarefas.map((t) => {
    const c = d.pesos.get(t.id);
    return { id: t.id, peso: c && c > 0n ? Number(c) / 100 : PESO_MINIMO };
  });
}

// ───────────── físico-financeiro ─────────────

export interface MesFinanceiro {
  mes: string; // AAAA-MM-01
  previsto: bigint; // centavos no mês
  executado: bigint | null; // null = mês futuro
  previstoAcumulado: bigint;
  executadoAcumulado: bigint | null;
}

// Previsto do mês: valor da tarefa × fração da duração dentro do mês (distribuição linear, como o
// previsto do Last Planner). Executado: valor × variação do % executado no mês (pelo histórico de
// avanços), até o mês atual.
export function fisicoFinanceiro(
  tarefas: Pick<Tarefa, "id" | "inicio" | "termino" | "executado" | "concluida_em">[],
  pesos: Map<string, bigint>,
  avancos: Avanco[],
  hoje: string,
): MesFinanceiro[] {
  const ts = tarefas.filter((t) => (pesos.get(t.id) ?? 0n) > 0n);
  if (!ts.length) return [];
  const ini = inicioDoMes(ts.reduce((m, t) => menor(m, t.inicio), ts[0]!.inicio));
  const fim = inicioDoMes(ts.reduce((m, t) => maior(m, t.termino), ts[0]!.termino));
  const meses: MesFinanceiro[] = [];
  let accP = 0n;
  let accE = 0n;
  // % (0–100, com 4 casas) × valor → centavos
  const parte = (valor: bigint, pct: number) =>
    dividir(valor * BigInt(Math.round(pct * 10_000)), 1_000_000n);
  for (let mes = ini; mes <= fim && meses.length < 120; mes = somarDias(fimDoMes(mes), 1)) {
    const fimMes = fimDoMes(mes);
    const antes = somarDias(mes, -1);
    let previsto = 0n;
    let executado = 0n;
    for (const t of ts) {
      const v = pesos.get(t.id)!;
      previsto += parte(v, previstoEm(t, fimMes)) - parte(v, previstoEm(t, antes));
      if (mes <= inicioDoMes(hoje)) {
        const ate = menor(fimMes, hoje);
        executado +=
          parte(v, executadoEm(t, avancos, ate, hoje)) -
          parte(v, executadoEm(t, avancos, antes, hoje));
      }
    }
    accP += previsto;
    const futuro = mes > inicioDoMes(hoje);
    if (!futuro) accE += executado;
    meses.push({
      mes,
      previsto,
      executado: futuro ? null : executado,
      previstoAcumulado: accP,
      executadoAcumulado: futuro ? null : accE,
    });
  }
  return meses;
}
