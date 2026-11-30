// Ligação entre FVS e planejamento (Last Planner + sequenciamento executivo).
// Só lógica, sem tela e sem banco.
import { posicaoNaSequencia } from "./sequenciamento";
import type { InspecaoResumo, Modelo } from "./fvs-db";

type ModeloLigavel = Pick<Modelo, "id" | "empresa_id" | "nome" | "ativo" | "atual"> & {
  codigos_sequencia?: string[];
};

export const modeloCobre = (m: Pick<ModeloLigavel, "codigos_sequencia">, codigo: string) =>
  !!codigo && (m.codigos_sequencia ?? []).includes(codigo);

// Modelos que verificam a atividade (ativos, versão atual): os da empresa antes dos padrão.
export function modelosDaAtividade<T extends ModeloLigavel>(modelos: T[], codigo: string): T[] {
  return modelos
    .filter((m) => m.ativo && m.atual && modeloCobre(m, codigo))
    .sort(
      (a, b) =>
        Number(a.empresa_id === null) - Number(b.empresa_id === null) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

// Lista para escolher o modelo de uma FVS de tarefa: recomendados primeiro, depois os demais.
export function ordenarParaTarefa<T extends ModeloLigavel>(
  modelos: T[],
  codigo: string,
): { recomendados: T[]; outros: T[] } {
  const recomendados = modelosDaAtividade(modelos, codigo);
  const ids = new Set(recomendados.map((m) => m.id));
  return { recomendados, outros: modelos.filter((m) => !ids.has(m.id)) };
}

// Atividades do sequenciamento que têm ao menos um modelo de FVS.
export function atividadesComFvs(modelos: ModeloLigavel[]): Set<string> {
  const s = new Set<string>();
  for (const m of modelos)
    if (m.ativo && m.atual) for (const c of m.codigos_sequencia ?? []) s.add(c);
  return s;
}

export type SituacaoFvs = "sem_fvs" | "em_andamento" | "com_nc" | "aprovada";
export const ROTULO_SITUACAO_FVS: Record<SituacaoFvs, string> = {
  sem_fvs: "Sem FVS",
  em_andamento: "FVS em andamento",
  com_nc: "FVS com não conformidade",
  aprovada: "FVS aprovada",
};

type FvsResumo = Pick<InspecaoResumo, "status" | "nc" | "criadaEm">;

// Situação da tarefa pelas FVS dela (vale a mais recente que não foi cancelada).
export function situacaoFvs(fvs: FvsResumo[]): SituacaoFvs {
  const validas = fvs
    .filter((f) => f.status !== "cancelada")
    .sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
  const ultima = validas[0];
  if (!ultima) return "sem_fvs";
  if (ultima.nc > 0) return "com_nc";
  if (ultima.status === "concluida") return "aprovada";
  return "em_andamento";
}

// Agrupa as FVS por tarefa (para listas e painéis).
export function fvsPorTarefa<T extends Pick<InspecaoResumo, "tarefaId">>(
  fvs: T[],
): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const f of fvs) if (f.tarefaId) m.set(f.tarefaId, [...(m.get(f.tarefaId) ?? []), f]);
  return m;
}

// Alerta para a tarefa: concluída no planejamento sem FVS aprovada (quando há modelo para a atividade).
export function alertaFvs(
  t: { executado: number },
  situacao: SituacaoFvs,
  temModelo: boolean,
): string | null {
  if (t.executado < 100) return null;
  if (situacao === "com_nc") return "Tarefa concluída, mas a FVS tem não conformidade em aberto.";
  if (situacao === "em_andamento") return "Tarefa concluída, mas a FVS ainda não foi concluída.";
  if (situacao === "sem_fvs" && temModelo)
    return "Tarefa concluída sem FVS. Abra a FVS para liberar o serviço.";
  return null;
}

// Atividade que posiciona um modelo (ou uma FVS) no sequenciamento: a primeira das atividades dele
// na ordem do sequenciamento ("" = modelo sem atividade).
export function atividadePrincipal(codigos: readonly string[] | null | undefined): string {
  let melhor = "";
  let pos = Number.MAX_SAFE_INTEGER;
  for (const c of codigos ?? []) {
    const p = posicaoNaSequencia(c);
    if (p < pos) {
      pos = p;
      melhor = c;
    }
  }
  return melhor;
}
