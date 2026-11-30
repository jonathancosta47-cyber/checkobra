// Excluir várias tarefas do Planejar de uma vez: seleção (marcar, todas as filtradas, limpar), divisão
// em lotes para o banco e o resumo do que acontece (avanços e restrições vão junto; FVS ligadas
// ficam, sem a ligação). Só lógica.

export const LOTE_EXCLUSAO = 200;

export function emLotes<T>(itens: readonly T[], tamanho = LOTE_EXCLUSAO): T[][] {
  if (tamanho < 1) throw new Error("lote inválido");
  const r: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) r.push(itens.slice(i, i + tamanho));
  return r;
}

export const alternar = (sel: ReadonlySet<string>, id: string) => {
  const n = new Set(sel);
  if (n.has(id)) n.delete(id);
  else n.add(id);
  return n;
};

// Marca todas as filtradas (somando às já marcadas); se todas já estavam, desmarca só elas.
export function selecionarFiltradas(sel: ReadonlySet<string>, filtradas: readonly string[]) {
  const todas = filtradas.length > 0 && filtradas.every((id) => sel.has(id));
  const n = new Set(sel);
  for (const id of filtradas) {
    if (todas) n.delete(id);
    else n.add(id);
  }
  return n;
}

export const todasMarcadas = (sel: ReadonlySet<string>, filtradas: readonly string[]) =>
  filtradas.length > 0 && filtradas.every((id) => sel.has(id));

export interface ResumoExclusao {
  tarefas: number;
  avancos: number;
  restricoes: number;
  fvs: number;
}

export function resumoExclusao(
  ids: ReadonlySet<string>,
  avancos: readonly { tarefa_id: string }[],
  restricoes: readonly { tarefa_id: string }[],
  fvsLigadas: number,
): ResumoExclusao {
  return {
    tarefas: ids.size,
    avancos: avancos.filter((a) => ids.has(a.tarefa_id)).length,
    restricoes: restricoes.filter((r) => ids.has(r.tarefa_id)).length,
    fvs: fvsLigadas,
  };
}

export function textoDoResumo(r: ResumoExclusao) {
  const p = (n: number, um: string, varios: string) =>
    `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
  const partes = [
    `${p(r.tarefas, "tarefa será excluída", "tarefas serão excluídas")}, sem como desfazer.`,
    r.avancos || r.restricoes
      ? `Vão junto ${p(r.avancos, "registro de avanço", "registros de avanço")} e ${p(r.restricoes, "restrição", "restrições")}.`
      : "",
    r.fvs
      ? `${p(r.fvs, "FVS ligada continua", "FVS ligadas continuam")}, mas perde${r.fvs === 1 ? "" : "m"} a ligação com a tarefa.`
      : "",
  ];
  return partes.filter(Boolean);
}
