// Programação a partir do sequenciamento executivo padrão: transforma as atividades escolhidas
// (e os locais) em tarefas do Last Planner com datas que respeitam as antecessoras.
// Só lógica, sem tela e sem banco.
import { somarDias, type DadosTarefa, type Tarefa } from "./last-planner";
import {
  antecessorasNaSelecao,
  atividade,
  ATIVIDADES,
  nomeFrente,
  type AtividadePadrao,
} from "./sequenciamento-padrao";

export interface LocalProgramacao {
  id: string | null; // null = empreendimento todo
  nome: string;
}

export interface OpcoesProgramacao {
  codigos: string[]; // atividades escolhidas
  locais: LocalProgramacao[]; // na ordem de execução (ex.: do 1º pavimento para cima)
  inicio: string; // AAAA-MM-DD
  dias?: Record<string, number>; // duração por atividade (senão a sugerida)
  defasagem?: number; // dias entre o começo de um local e o do seguinte
  equipeUnica?: boolean; // a mesma equipe faz a atividade local por local (não começa antes de acabar no anterior)
}

export type TarefaGerada = DadosTarefa & { codigoSequencia: string };

const diasDe = (a: AtividadePadrao, dias?: Record<string, number>) => {
  const d = dias?.[a.codigo];
  return d && d > 0 ? Math.round(d) : a.dias;
};

export function gerarProgramacao(o: OpcoesProgramacao): TarefaGerada[] {
  const escolhidas = new Set(o.codigos);
  const atividades = ATIVIDADES.filter((a) => escolhidas.has(a.codigo)); // na ordem do sequenciamento
  const locais = o.locais.length ? o.locais : [{ id: null, nome: "" }];
  const defasagem = Math.max(0, Math.round(o.defasagem ?? 0));
  const antecessoras = new Map(
    atividades.map((a) => [a.codigo, antecessorasNaSelecao(a.codigo, escolhidas)]),
  );
  const fimNoLocalAnterior = new Map<string, string>(); // codigo → término no local anterior
  const saida: TarefaGerada[] = [];

  locais.forEach((local, k) => {
    const inicioLocal = somarDias(o.inicio, k * defasagem);
    const fim = new Map<string, string>(); // término de cada atividade neste local
    for (const a of atividades) {
      let inicio = inicioLocal;
      for (const ant of antecessoras.get(a.codigo) ?? []) {
        const f = fim.get(ant);
        if (f && somarDias(f, 1) > inicio) inicio = somarDias(f, 1);
      }
      const anterior = fimNoLocalAnterior.get(a.codigo);
      if (o.equipeUnica && anterior && somarDias(anterior, 1) > inicio)
        inicio = somarDias(anterior, 1);
      const termino = somarDias(inicio, diasDe(a, o.dias) - 1);
      fim.set(a.codigo, termino);
      saida.push({
        codigoSequencia: a.codigo,
        agrupador: nomeFrente(a.frente),
        pacote: a.nome,
        nome: local.nome ? `${a.nome} – ${local.nome}` : a.nome,
        inicio,
        termino,
        peso: null,
        localId: local.id,
        empreiteiroId: null,
        observacao: a.nota ?? "",
      });
    }
    for (const [c, f] of fim) fimNoLocalAnterior.set(c, f);
  });
  return saida;
}

// Resumo para mostrar antes de salvar.
export function resumoProgramacao(ts: TarefaGerada[]) {
  if (!ts.length) return null;
  const inicio = ts.reduce((m, t) => (t.inicio < m ? t.inicio : m), ts[0]!.inicio);
  const termino = ts.reduce((m, t) => (t.termino > m ? t.termino : m), ts[0]!.termino);
  return { tarefas: ts.length, inicio, termino };
}

// ───────────── antecessoras de uma tarefa já programada ─────────────

export interface Antecessora {
  codigo: string;
  nome: string;
  frente: string;
  tarefas: Tarefa[]; // tarefas programadas dessa atividade (no mesmo local, se houver)
  situacao: "concluida" | "pendente" | "nao_programada";
}

export function antecessorasDaTarefa(
  t: Pick<Tarefa, "codigo_sequencia" | "local_id">,
  todas: Tarefa[],
): Antecessora[] {
  const a = t.codigo_sequencia ? atividade(t.codigo_sequencia) : undefined;
  if (!a) return [];
  return a.depende.map((cod) => {
    const ant = atividade(cod)!;
    const daAtividade = todas.filter((x) => x.codigo_sequencia === cod);
    const mesmoLocal = daAtividade.filter((x) => x.local_id === t.local_id);
    const tarefas = mesmoLocal.length ? mesmoLocal : daAtividade;
    const situacao: Antecessora["situacao"] = !tarefas.length
      ? "nao_programada"
      : tarefas.every((x) => x.executado >= 100)
        ? "concluida"
        : "pendente";
    return { codigo: cod, nome: ant.nome, frente: nomeFrente(ant.frente), tarefas, situacao };
  });
}

// A tarefa pode começar? (todas as antecessoras programadas estão concluídas)
export const liberadaPelaSequencia = (ants: Antecessora[]) =>
  ants.every((x) => x.situacao !== "pendente");
