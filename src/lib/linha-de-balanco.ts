// Linha de balanço (LOB): cada serviço vira uma faixa que sobe pelos locais (pavimentos) ao longo
// do tempo. Eixo vertical = locais, eixo horizontal = datas. Só lógica, sem tela e sem banco.
import {
  diasEntre,
  inicioDaSemana,
  maior,
  menor,
  somarDias,
  statusDaTarefa,
  type Avanco,
  type StatusTarefa,
  type Tarefa,
} from "./last-planner";
import { filhosDe, type Local } from "./empreendimentos";
import { posicaoNaSequencia } from "./sequenciamento";
import { alturaPavimento, chavePavimento } from "./vinculo-cronograma";

export interface LinhaLob {
  chave: string; // id do local, ou "geral"
  rotulo: string;
  grupo: string; // torre (ou "Áreas comuns" / "Geral")
}

// ───────────── executado real ─────────────

export interface DatasReais {
  inicio: string | null; // primeiro avanço > 0 (ou a conclusão, se concluiu sem avanço registrado)
  termino: string | null; // concluida_em
  emAndamento: boolean; // começou e não terminou: a faixa real vai até hoje, tracejada
  fim: string | null; // até onde desenhar a faixa real (término ou hoje)
}

export function datasReais(
  t: Pick<Tarefa, "id" | "concluida_em">,
  avancos: Pick<Avanco, "tarefa_id" | "data" | "executado">[],
  hoje: string,
): DatasReais {
  let inicio: string | null = null;
  for (const a of avancos)
    if (a.tarefa_id === t.id && a.executado > 0 && (!inicio || a.data < inicio)) inicio = a.data;
  const termino = t.concluida_em;
  if (termino) inicio = inicio ? menor(inicio, termino) : termino;
  const emAndamento = !!inicio && !termino;
  return { inicio, termino, emAndamento, fim: termino ?? (inicio ? maior(inicio, hoje) : null) };
}

// Desvio em dias corridos: + atrasado, − adiantado, 0 no prazo (null = ainda não aconteceu).
export interface Desvio {
  inicio: number | null;
  termino: number | null;
}
export const desvioDaTarefa = (t: Pick<Tarefa, "inicio" | "termino">, r: DatasReais): Desvio => ({
  inicio: r.inicio ? diasEntre(t.inicio, r.inicio) : null,
  termino: r.termino ? diasEntre(t.termino, r.termino) : null,
});

export function rotuloDesvio(dias: number | null): string {
  if (dias === null) return "—";
  if (dias === 0) return "no prazo";
  const n = Math.abs(Math.round(dias));
  return `${dias > 0 ? "+" : "−"}${n} ${n === 1 ? "dia" : "dias"} (${dias > 0 ? "atrasado" : "adiantado"})`;
}

export interface ItemLob {
  tarefa: Tarefa;
  linha: number; // índice da linha (0 = topo)
  status: StatusTarefa;
  real: DatasReais;
  desvio: Desvio;
}

export interface ServicoLob {
  chave: string;
  nome: string;
  slot: number; // 0, 1, 2... (cor = slot % 8; a partir do 9º, tracejado)
  itens: ItemLob[]; // ordenados de baixo para cima (do primeiro local executado ao último)
  executado: number; // média ponderada pela duração
  ritmo: number | null; // locais por semana (início do primeiro → início do último)
  ritmoReal: number | null; // o mesmo, pelas datas reais de início dos locais já começados
  desvioMedioTermino: number | null; // média dos desvios de término das tarefas concluídas
  atrasados: number;
}

// Pavimentos por semana entre o primeiro e o último local (null se só um local ou mesmo dia).
function ritmoDe(itens: { linha: number; data: string }[]): number | null {
  if (!itens.length) return null;
  const ordenados = [...itens].sort((a, b) => a.data.localeCompare(b.data));
  const locais = new Set(ordenados.map((i) => i.linha)).size;
  const semanas = diasEntre(ordenados[0]!.data, ordenados[ordenados.length - 1]!.data) / 7;
  return locais > 1 && semanas > 0 ? (locais - 1) / semanas : null;
}

export interface Lob {
  linhas: LinhaLob[];
  servicos: ServicoLob[];
  inicio: string; // segunda-feira antes da primeira tarefa
  fim: string;
  dias: number;
}

const numero = (nome: string) => {
  const m = nome.match(/\d+/);
  return m ? Number(m[0]) : -1;
};
// Altura do pavimento pelo nome: Cobertura, Caixa d'água, Barrilete, … 10º … 1º, Térreo, Subsolos;
// nome que não diz o pavimento vai pelo número que tiver (ou para baixo).
const altura = (nome: string) => {
  const k = chavePavimento(nome);
  if (k) return alturaPavimento(k);
  const n = numero(nome);
  return n >= 0 ? 1000 + n : -10_000;
};

export const chaveServico = (t: Pick<Tarefa, "codigo_sequencia" | "pacote" | "nome">) =>
  t.codigo_sequencia || t.pacote.trim() || t.nome.trim();

// Ordem das linhas: por torre, do pavimento mais alto (topo) ao mais baixo; áreas comuns da torre
// e a torre inteira em seguida; depois as áreas comuns gerais e, por fim, "Geral" (sem local).
export function ordemDasLinhas(locais: Local[]): LinhaLob[] {
  const linhas: LinhaLob[] = [];
  const torres = filhosDe(locais, null).filter((l) => l.tipo === "torre");
  for (const torre of torres) {
    const filhos = filhosDe(locais, torre.id);
    const pavs = filhos
      .filter((l) => l.tipo === "pavimento")
      .sort((a, b) => altura(b.nome) - altura(a.nome) || b.ordem - a.ordem);
    for (const p of pavs) linhas.push({ chave: p.id, rotulo: p.nome, grupo: torre.nome });
    for (const a of filhos.filter((l) => l.tipo === "area_comum"))
      linhas.push({ chave: a.id, rotulo: a.nome, grupo: torre.nome });
    linhas.push({ chave: torre.id, rotulo: `${torre.nome} (inteira)`, grupo: torre.nome });
  }
  for (const a of filhosDe(locais, null).filter((l) => l.tipo === "area_comum"))
    linhas.push({ chave: a.id, rotulo: a.nome, grupo: "Áreas comuns" });
  linhas.push({ chave: "geral", rotulo: "Empreendimento todo", grupo: "Geral" });
  return linhas;
}

// Em qual linha a tarefa entra: no próprio local, se ele for uma linha; senão no local de cima que
// for (unidade e área comum dentro do pavimento contam no pavimento); sem local, em "Geral".
export function linhaDoLocal(
  localId: string | null,
  porId: Map<string, Local>,
  chaves: ReadonlySet<string>,
): string {
  let l = localId ? porId.get(localId) : undefined;
  for (let i = 0; l && i < 6; i++) {
    if (chaves.has(l.id)) return l.id;
    l = l.pai_id ? porId.get(l.pai_id) : undefined;
  }
  return "geral";
}

export function montarLob(
  tarefas: Tarefa[],
  locais: Local[],
  hoje: string,
  filtro: { agrupador?: string } = {},
  avancos: Pick<Avanco, "tarefa_id" | "data" | "executado">[] = [],
): Lob | null {
  const ts = tarefas.filter((t) => !filtro.agrupador || t.agrupador === filtro.agrupador);
  if (!ts.length) return null;
  const porId = new Map(locais.map((l) => [l.id, l]));
  const todas = ordemDasLinhas(locais);
  const chaves = new Set(todas.map((l) => l.chave));
  const usadas = new Set(ts.map((t) => linhaDoLocal(t.local_id, porId, chaves)));
  const linhas = todas.filter((l) => usadas.has(l.chave));
  const idxLinha = new Map(linhas.map((l, i) => [l.chave, i]));

  const grupos = new Map<string, Tarefa[]>();
  for (const t of ts) grupos.set(chaveServico(t), [...(grupos.get(chaveServico(t)) ?? []), t]);

  const servicos: Omit<ServicoLob, "slot">[] = [...grupos.entries()].map(([chave, lista]) => {
    const itens = lista
      .map((tarefa) => {
        const real = datasReais(tarefa, avancos, hoje);
        return {
          tarefa,
          linha: idxLinha.get(linhaDoLocal(tarefa.local_id, porId, chaves))!,
          status: statusDaTarefa(tarefa, hoje),
          real,
          desvio: desvioDaTarefa(tarefa, real),
        };
      })
      .sort((a, b) => a.tarefa.inicio.localeCompare(b.tarefa.inicio) || b.linha - a.linha);
    const pesos = itens.reduce((s, i) => s + diasEntre(i.tarefa.inicio, i.tarefa.termino) + 1, 0);
    const executado = pesos
      ? itens.reduce(
          (s, i) => s + (diasEntre(i.tarefa.inicio, i.tarefa.termino) + 1) * i.tarefa.executado,
          0,
        ) / pesos
      : 0;
    const desviosTermino = itens
      .map((i) => i.desvio.termino)
      .filter((d): d is number => d !== null);
    return {
      chave,
      nome: lista[0]!.pacote.trim() || lista[0]!.nome.trim(),
      itens,
      executado,
      ritmo: ritmoDe(itens.map((i) => ({ linha: i.linha, data: i.tarefa.inicio }))),
      ritmoReal: ritmoDe(
        itens.filter((i) => i.real.inicio).map((i) => ({ linha: i.linha, data: i.real.inicio! })),
      ),
      desvioMedioTermino: desviosTermino.length
        ? desviosTermino.reduce((s, d) => s + d, 0) / desviosTermino.length
        : null,
      atrasados: itens.filter((i) => i.status === "atrasado").length,
    };
  });
  // ordem fixa (e cor fixa): a do sequenciamento padrão; avulsas pela data de início
  servicos.sort((a, b) => {
    const pa = posicaoNaSequencia(a.chave) ?? Number.MAX_SAFE_INTEGER;
    const pb = posicaoNaSequencia(b.chave) ?? Number.MAX_SAFE_INTEGER;
    return (
      pa - pb ||
      a.itens[0]!.tarefa.inicio.localeCompare(b.itens[0]!.tarefa.inicio) ||
      a.nome.localeCompare(b.nome, "pt-BR")
    );
  });

  // o período cobre o planejado e o real (tarefa atrasada pode terminar depois do previsto)
  let primeiro = ts[0]!.inicio;
  let ultimo = ts[0]!.termino;
  for (const s of servicos)
    for (const i of s.itens) {
      primeiro = menor(
        primeiro,
        i.real.inicio ? menor(i.tarefa.inicio, i.real.inicio) : i.tarefa.inicio,
      );
      ultimo = maior(ultimo, i.real.fim ? maior(i.tarefa.termino, i.real.fim) : i.tarefa.termino);
    }
  const inicio = inicioDaSemana(primeiro);
  const fim = somarDias(inicioDaSemana(ultimo), 13); // folga de uma semana depois do fim
  return {
    linhas,
    servicos: servicos.map((s, slot) => ({ ...s, slot })),
    inicio,
    fim,
    dias: diasEntre(inicio, fim) + 1,
  };
}

// Segundas-feiras do período (para a grade) e o primeiro dia de cada mês (para o cabeçalho).
export function marcasDeTempo(inicio: string, fim: string) {
  const semanas: string[] = [];
  for (let d = inicioDaSemana(inicio); d <= fim; d = somarDias(d, 7))
    if (d >= inicio) semanas.push(d);
  const meses: string[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1))
    if (d === inicio || d.endsWith("-01")) meses.push(d);
  return { semanas, meses };
}
