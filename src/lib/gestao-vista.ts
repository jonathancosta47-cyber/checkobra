// Gestão à Vista: matriz atividades (colunas) × pavimentos (linhas) a partir dos itens do
// cronograma, com o % vindo das tarefas do Prazo. Só regras puras (a tela, o PDF, o Excel e a TV
// usam a mesma matriz).
import { pesoDe, statusDaTarefa } from "./last-planner";
import {
  alturaPavimento,
  rotuloDaAtividade,
  rotuloPavimento,
  type AtividadeSeq,
} from "./vinculo-cronograma";

export interface ItemGV {
  id: string;
  nome: string;
  torre: string;
  pavimento: string;
  atividade: string;
  inicio: string;
  termino: string;
  executado: number | null; // null = sem tarefa vinculada (só a data, "—" no %)
  peso: number | null;
  concluidaEm: string | null;
  inicioReal: string | null;
  baseInicio: string | null;
  baseFim: string | null;
  ordemEap: number | null;
}

export type StatusGV = "concluido" | "em_dia" | "alerta" | "atrasado" | "vencido" | "futuro";
export const STATUS_GV: StatusGV[] = [
  "concluido",
  "em_dia",
  "alerta",
  "atrasado",
  "vencido",
  "futuro",
];
export const ROTULO_STATUS_GV: Record<StatusGV, string> = {
  concluido: "Concluído",
  em_dia: "Em dia",
  alerta: "Alerta",
  atrasado: "Atrasado",
  vencido: "Não iniciado (início vencido)",
  futuro: "Futuro",
};

// Concluído → atrasado (passou do término) → início vencido sem avanço → futuro → alerta/em dia.
export function statusGV(
  c: { inicio: string; termino: string; executado: number | null },
  hoje: string,
): StatusGV {
  const ex = c.executado ?? 0;
  if (ex >= 100) return "concluido";
  if (c.termino < hoje) return "atrasado";
  if (ex <= 0) return c.inicio < hoje ? "vencido" : "futuro";
  return statusDaTarefa({ inicio: c.inicio, termino: c.termino, executado: ex }, hoje);
}

export interface CelulaGV {
  pavimento: string;
  atividade: string;
  itens: ItemGV[];
  inicio: string;
  termino: string;
  executado: number | null;
  inicioReal: string | null;
  baseInicio: string | null;
  status: StatusGV;
}

export interface ColunaGV {
  chave: string;
  rotulo: string;
  frente: string; // "" quando a atividade não está na sequência
}
export interface LinhaGV {
  chave: string;
  rotulo: string;
}
export interface MatrizGV {
  colunas: ColunaGV[];
  linhas: LinhaGV[];
  celulas: Map<string, CelulaGV>;
  torres: string[];
  frentes: string[];
}

// Filtro de frente "fora da sequência" (atividades sem código do sequenciamento).
export const FRENTE_SEM = "_sem";
// Padrão da tela: a frente Apartamento (por pavimento) e as atividades fora da sequência.
export const FRENTE_PADRAO = "apartamento";

export const chaveCelula = (pavimento: string, atividade: string) => `${pavimento}|${atividade}`;

const minimo = (xs: (string | null)[]) =>
  xs.reduce<string | null>((m, x) => (x && (!m || x < m) ? x : m), null);

// Mais de um item na mesma célula: menor início, maior término e % ponderado pelo peso (ou
// duração) dos itens que têm tarefa.
export function agregar(itens: ItemGV[], hoje: string): Omit<CelulaGV, "pavimento" | "atividade"> {
  const inicio = minimo(itens.map((i) => i.inicio))!;
  const termino = itens.reduce((m, i) => (i.termino > m ? i.termino : m), itens[0]!.termino);
  const comTarefa = itens.filter((i) => i.executado !== null);
  let executado: number | null = null;
  if (comTarefa.length) {
    let soma = 0;
    let pesos = 0;
    for (const i of comTarefa) {
      const w = pesoDe(i);
      soma += w * (i.executado as number);
      pesos += w;
    }
    executado = pesos ? soma / pesos : 0;
  }
  return {
    itens,
    inicio,
    termino,
    executado,
    inicioReal: minimo(itens.map((i) => i.inicioReal)),
    baseInicio: minimo(itens.map((i) => i.baseInicio)),
    status: statusGV({ inicio, termino, executado }, hoje),
  };
}

export function montarMatriz(
  todos: ItemGV[],
  o: {
    hoje: string;
    sequencia: AtividadeSeq[]; // na ordem de execução (ordemDaSequencia)
    torre?: string;
    frente?: string; // "" = todas; FRENTE_SEM = só as fora da sequência
    incluirSemFrente?: boolean; // com a frente escolhida, mostra também as fora da sequência
    // cabeçalho = sequenciamento: com uma frente escolhida, todas as atividades dela viram coluna,
    // mesmo sem tarefa ainda (a primeira linha fica igual à sequência executiva)
    todasDaFrente?: boolean;
    ordem?: readonly string[]; // ordem da obra (arrastada na tela); o que não estiver nela vem depois
  },
): MatrizGV {
  const torres = [...new Set(todos.map((i) => i.torre))].sort();
  const posSeq = new Map(o.sequencia.map((a, k) => [a.codigo, k]));
  const frenteDe = (chave: string) => o.sequencia.find((a) => a.codigo === chave)?.frente ?? "";
  const itens = todos.filter(
    (i) =>
      i.pavimento &&
      i.atividade &&
      (o.torre === undefined || o.torre === "*" || i.torre === o.torre) &&
      (!o.frente ||
        frenteDe(i.atividade) === (o.frente === FRENTE_SEM ? "" : o.frente) ||
        (o.incluirSemFrente && frenteDe(i.atividade) === "")),
  );
  const frentes = [...new Set(todos.map((i) => frenteDe(i.atividade)))]
    .filter(Boolean)
    .sort((a, b) => {
      const pa = o.sequencia.findIndex((s) => s.frente === a);
      const pb = o.sequencia.findIndex((s) => s.frente === b);
      return pa - pb;
    });

  // colunas: ordem da obra → ordem do sequenciamento → EAP → início no cronograma
  const posObra = new Map((o.ordem ?? []).map((c, k) => [c, k]));
  const porAtividade = new Map<string, ItemGV[]>();
  for (const i of itens)
    porAtividade.set(i.atividade, [...(porAtividade.get(i.atividade) ?? []), i]);
  const frenteFixa = o.todasDaFrente && o.frente && o.frente !== FRENTE_SEM ? o.frente : "";
  if (frenteFixa)
    for (const a of o.sequencia)
      if (a.frente === frenteFixa && !porAtividade.has(a.codigo)) porAtividade.set(a.codigo, []);
  const colunas: ColunaGV[] = [...porAtividade.entries()]
    .map(([chave, lista]) => ({
      chave,
      rotulo: rotuloDaAtividade(chave, o.sequencia, lista[0]?.nome),
      frente: frenteDe(chave),
      obra: posObra.get(chave) ?? Infinity,
      pos: posSeq.get(chave) ?? Infinity,
      eap: lista.length ? Math.min(...lista.map((i) => i.ordemEap ?? Infinity)) : Infinity,
      inicio: minimo(lista.map((i) => i.inicio)) ?? "",
    }))
    .sort(
      (a, b) =>
        (a.obra === b.obra ? 0 : a.obra - b.obra) ||
        (a.pos === b.pos ? 0 : a.pos - b.pos) ||
        (a.eap === b.eap ? 0 : a.eap - b.eap) ||
        a.inicio.localeCompare(b.inicio) ||
        a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true }),
    )
    .map(({ chave, rotulo, frente }) => ({ chave, rotulo, frente }));

  const linhas: LinhaGV[] = [...new Set(itens.map((i) => i.pavimento))]
    .sort((a, b) => alturaPavimento(b) - alturaPavimento(a) || a.localeCompare(b))
    .map((chave) => ({ chave, rotulo: rotuloPavimento(chave) }));

  const grupos = new Map<string, ItemGV[]>();
  for (const i of itens) {
    const k = chaveCelula(i.pavimento, i.atividade);
    grupos.set(k, [...(grupos.get(k) ?? []), i]);
  }
  const celulas = new Map<string, CelulaGV>();
  for (const [k, lista] of grupos) {
    celulas.set(k, {
      pavimento: lista[0]!.pavimento,
      atividade: lista[0]!.atividade,
      ...agregar(lista, o.hoje),
    });
  }
  return { colunas, linhas, celulas, torres, frentes };
}

export const dataGV = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "";
export const pctGV = (v: number | null) => (v === null ? "—" : `${Math.round(v)}%`);

export interface OpcoesGV {
  termino: boolean;
  inicioReal: boolean;
  base: boolean;
}

// Texto de uma célula (PDF, Excel e leitores de tela): início previsto e %, mais o que estiver ligado.
export function linhasDaCelula(c: CelulaGV, o: OpcoesGV): string[] {
  const l = [`${dataGV(c.inicio)} · ${pctGV(c.executado)}`];
  if (o.termino) l.push(`Fim ${dataGV(c.termino)}`);
  if (o.inicioReal) l.push(`Real ${c.inicioReal ? dataGV(c.inicioReal) : "—"}`);
  if (o.base) l.push(`Base ${c.baseInicio ? dataGV(c.baseInicio) : "—"}`);
  return l;
}

// Matriz em texto (cabeçalho + uma linha por pavimento) para o Excel.
export function matrizEmTabela(m: MatrizGV, o: OpcoesGV): string[][] {
  return [
    ["Pavimento", ...m.colunas.map((c) => c.rotulo)],
    ...m.linhas.map((l) => [
      l.rotulo,
      ...m.colunas.map((c) => {
        const cel = m.celulas.get(chaveCelula(l.chave, c.chave));
        return cel ? linhasDaCelula(cel, o).join("\n") : "";
      }),
    ]),
  ];
}

export function contarStatusGV(m: MatrizGV): Record<StatusGV, number> {
  const r = Object.fromEntries(STATUS_GV.map((s) => [s, 0])) as Record<StatusGV, number>;
  for (const c of m.celulas.values()) r[c.status]++;
  return r;
}
