// Diário de Obra ligado aos outros módulos (só lógica):
//  • Last Planner: dias impraticáveis, sugestão de causa "Clima" para tarefa não cumprida e alerta
//    de chuva prevista nas frentes externas.
//  • Medições: efetivo diário de um empreiteiro no período.
//  • Relatórios: efetivo médio, dias trabalhados x impraticáveis e histograma de mão de obra.
import { REGRA_PADRAO, ehTempestade, type DiaPrevisao, type RegraPraticavel } from "./clima";
import { diaImpraticavel, lerClima } from "./diario";
import { naoCumprida, type Tarefa } from "./last-planner";

export const FRENTES_EXTERNAS_PADRAO = [
  "fachada",
  "cobertura",
  "areas_descobertas",
  "area_externa",
  "floreiras",
  "sacadas",
];

export interface ConfigRdo {
  frentesExternas: string[];
  regra: RegraPraticavel;
  agendaTarefas: boolean; // compromissos e tarefas concluídas do dia (Agenda e Tarefas) no RDO
}
export const CONFIG_RDO_PADRAO: ConfigRdo = {
  frentesExternas: FRENTES_EXTERNAS_PADRAO,
  regra: REGRA_PADRAO,
  agendaTarefas: true,
};

export interface DiarioResumo {
  data: string;
  status: string;
  clima: unknown;
}

// ───────────── Last Planner ─────────────

export const datasImpraticaveis = (diarios: DiarioResumo[]) =>
  new Set(diarios.filter((d) => diaImpraticavel(lerClima(d.clima))).map((d) => d.data));

// Dias impraticáveis em cada mês (AAAA-MM), para o painel.
export function impraticaveisPorMes(diarios: DiarioResumo[]) {
  const m = new Map<string, number>();
  for (const d of datasImpraticaveis(diarios))
    m.set(d.slice(0, 7), (m.get(d.slice(0, 7)) ?? 0) + 1);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
}

// Tarefa não cumprida, sem causa, com dia impraticável dentro do prazo dela: sugere "Clima".
export function sugerirCausaClima(
  t: Pick<Tarefa, "inicio" | "termino" | "executado" | "concluida_em" | "causa_nao_cumprimento">,
  impraticaveis: Set<string>,
  hoje: string,
): { causa: "Clima"; dias: string[] } | null {
  if (!naoCumprida(t as Tarefa, hoje) || t.causa_nao_cumprimento) return null;
  const dias = [...impraticaveis].filter((d) => d >= t.inicio && d <= t.termino).sort();
  return dias.length ? { causa: "Clima", dias } : null;
}

// Chuva prevista que atrapalha: probabilidade ≥ 60%, chuva ≥ limite da regra ou tempestade.
export const diaDeChuva = (d: DiaPrevisao, regra: RegraPraticavel = REGRA_PADRAO) =>
  (d.probabilidade ?? 0) >= 60 ||
  (d.chuva ?? 0) >= regra.chuvaMm ||
  (regra.tempestade && ehTempestade(d.codigo));

export interface AlertaChuva {
  tarefa_id: string;
  nome: string;
  frente: string;
  dias: string[];
}

// Tarefas em andamento ou a começar, em frente externa, com chuva prevista nos dias delas.
export function alertasDeChuva(
  tarefas: Pick<Tarefa, "id" | "nome" | "inicio" | "termino" | "executado" | "codigo_sequencia">[],
  previsao: DiaPrevisao[],
  cfg: ConfigRdo,
  frenteDe: (codigo: string) => string | undefined,
): AlertaChuva[] {
  const chuvosos = previsao.filter((d) => diaDeChuva(d, cfg.regra)).map((d) => d.data);
  if (!chuvosos.length) return [];
  const externas = new Set(cfg.frentesExternas);
  const r: AlertaChuva[] = [];
  for (const t of tarefas) {
    if (t.executado >= 100 || !t.codigo_sequencia) continue;
    const frente = frenteDe(t.codigo_sequencia);
    if (!frente || !externas.has(frente)) continue;
    const dias = chuvosos.filter((d) => d >= t.inicio && d <= t.termino);
    if (dias.length) r.push({ tarefa_id: t.id, nome: t.nome, frente, dias });
  }
  return r.sort(
    (a, b) => a.dias[0]!.localeCompare(b.dias[0]!) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

// ───────────── efetivo (Medições e Relatórios) ─────────────

export interface DiarioComEfetivo extends DiarioResumo {
  efetivo: { origem: string; empreiteiro_id: string | null; funcao: string; quantidade: number }[];
}

// Efetivo diário de um empreiteiro no período (só dias com RDO).
export function efetivoDoEmpreiteiro(
  diarios: DiarioComEfetivo[],
  empreiteiroId: string,
  de: string,
  ate: string,
) {
  const dias = diarios
    .filter((d) => d.data >= de && d.data <= ate)
    .map((d) => ({
      data: d.data,
      total: d.efetivo
        .filter((e) => e.empreiteiro_id === empreiteiroId)
        .reduce((s, e) => s + e.quantidade, 0),
    }))
    .filter((d) => d.total > 0)
    .sort((a, b) => a.data.localeCompare(b.data));
  const soma = dias.reduce((s, d) => s + d.total, 0);
  return {
    dias,
    homensDia: soma,
    media: dias.length ? soma / dias.length : 0,
    pico: Math.max(0, ...dias.map((d) => d.total)),
  };
}

// Resumo para Relatórios: efetivo médio, pico, dias com RDO, trabalhados e impraticáveis,
// histograma por dia (própria x terceiros) e por função.
export function resumoMaoDeObra(diarios: DiarioComEfetivo[], de: string, ate: string) {
  const doPeriodo = diarios
    .filter((d) => d.data >= de && d.data <= ate)
    .sort((a, b) => a.data.localeCompare(b.data));
  const histograma = doPeriodo.map((d) => {
    const propria = d.efetivo
      .filter((e) => e.origem === "propria")
      .reduce((s, e) => s + e.quantidade, 0);
    const total = d.efetivo.reduce((s, e) => s + e.quantidade, 0);
    return {
      data: d.data,
      propria,
      terceiros: total - propria,
      total,
      impraticavel: diaImpraticavel(lerClima(d.clima)),
    };
  });
  const trabalhados = histograma.filter((h) => h.total > 0);
  const porFuncao = new Map<string, number>();
  for (const d of doPeriodo)
    for (const e of d.efetivo)
      porFuncao.set(e.funcao, (porFuncao.get(e.funcao) ?? 0) + e.quantidade);
  return {
    diasComRdo: doPeriodo.length,
    diasTrabalhados: trabalhados.length,
    diasImpraticaveis: histograma.filter((h) => h.impraticavel).length,
    mediaEfetivo: trabalhados.length
      ? trabalhados.reduce((s, h) => s + h.total, 0) / trabalhados.length
      : 0,
    pico: Math.max(0, ...histograma.map((h) => h.total)),
    homensDia: histograma.reduce((s, h) => s + h.total, 0),
    histograma,
    porFuncao: [...porFuncao.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"),
    ),
  };
}
