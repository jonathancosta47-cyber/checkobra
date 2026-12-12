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
} from "./sequenciamento";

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

// Defasagem entre pavimentos que vem da nota do fluxograma: antecessora → quantos locais acima ela
// precisa ter terminado. "2 pavimentos abaixo" (ex.: encunhamento) = a atividade anda 2 pavimentos
// abaixo da antecessora; "Pavimento abaixo" (aranhas de ralo) = 1 pavimento abaixo, isto é, espera
// o contrapiso do pavimento de cima; "… do pavimento acima" (ex.: impermeabilização × distribuição
// do teto) = a antecessora citada na nota, no pavimento de cima.
const PALAVRAS_NOTA = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 3 && !["pavimento", "pavimentos", "acima", "abaixo"].includes(p));
export function defasagensDaNota(
  a: Pick<AtividadePadrao, "nota" | "depende">,
): Map<string, number> {
  const m = new Map<string, number>();
  const nota = a.nota ?? "";
  const abaixo = nota.match(/(?:(\d+)\s+)?pavimentos?\s+abaixo/i);
  if (abaixo) {
    for (const d of a.depende) m.set(d, Number(abaixo[1] ?? 1));
    return m;
  }
  if (/pavimento acima/i.test(nota)) {
    const alvo = PALAVRAS_NOTA(nota);
    let melhor = { codigo: "", nota: 0 };
    for (const d of a.depende) {
      const ps = new Set(PALAVRAS_NOTA(atividade(d)?.nome ?? ""));
      const n = alvo.filter((p) => ps.has(p)).length;
      if (n > melhor.nota) melhor = { codigo: d, nota: n };
    }
    if (melhor.codigo) m.set(melhor.codigo, 1);
  }
  return m;
}

export function gerarProgramacao(o: OpcoesProgramacao): TarefaGerada[] {
  const escolhidas = new Set(o.codigos);
  const atividades = ATIVIDADES.filter((a) => escolhidas.has(a.codigo)); // na ordem do sequenciamento
  const locais = o.locais.length ? o.locais : [{ id: null, nome: "" }];
  const defasagem = Math.max(0, Math.round(o.defasagem ?? 0));
  const antecessoras = new Map(
    atividades.map((a) => [a.codigo, antecessorasNaSelecao(a.codigo, escolhidas)]),
  );
  // término de cada atividade em cada local (os locais vêm de baixo para cima)
  const fim = locais.map(() => new Map<string, string>());
  const geradas = locais.map(() => [] as TarefaGerada[]);
  // atividade por atividade (na ordem de execução), local por local: a antecessora de um
  // pavimento acima já está calculada quando a regra da nota pede
  for (const a of atividades) {
    const acima = defasagensDaNota(a);
    locais.forEach((local, k) => {
      let inicio = somarDias(o.inicio, k * defasagem);
      for (const ant of antecessoras.get(a.codigo) ?? []) {
        const desloc = locais.length > 1 ? (acima.get(ant) ?? 0) : 0;
        const f = fim[Math.min(locais.length - 1, k + desloc)]!.get(ant);
        if (f && somarDias(f, 1) > inicio) inicio = somarDias(f, 1);
      }
      const anterior = k > 0 ? fim[k - 1]!.get(a.codigo) : undefined;
      if (o.equipeUnica && anterior && somarDias(anterior, 1) > inicio)
        inicio = somarDias(anterior, 1);
      const termino = somarDias(inicio, diasDe(a, o.dias) - 1);
      fim[k]!.set(a.codigo, termino);
      geradas[k]!.push({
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
    });
  }
  return geradas.flat(); // local por local, como antes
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
