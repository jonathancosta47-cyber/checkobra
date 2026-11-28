// Linha de balanço (LOB): cada serviço vira uma faixa que sobe pelos locais (pavimentos) ao longo
// do tempo. Eixo vertical = locais, eixo horizontal = datas. Só lógica, sem tela e sem banco.
import {
  diasEntre,
  inicioDaSemana,
  somarDias,
  statusDaTarefa,
  type StatusTarefa,
  type Tarefa,
} from "./last-planner";
import { filhosDe, type Local } from "./empreendimentos";
import { ATIVIDADES } from "./sequenciamento-padrao";

export interface LinhaLob {
  chave: string; // id do local, ou "geral"
  rotulo: string;
  grupo: string; // torre (ou "Áreas comuns" / "Geral")
}

export interface ItemLob {
  tarefa: Tarefa;
  linha: number; // índice da linha (0 = topo)
  status: StatusTarefa;
}

export interface ServicoLob {
  chave: string;
  nome: string;
  slot: number; // 0, 1, 2... (cor = slot % 8; a partir do 9º, tracejado)
  itens: ItemLob[]; // ordenados de baixo para cima (do primeiro local executado ao último)
  executado: number; // média ponderada pela duração
  ritmo: number | null; // locais por semana (início do primeiro → início do último)
  atrasados: number;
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
  return m ? Number(m[0]) : -1; // sem número (térreo, subsolo) fica embaixo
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
      .sort((a, b) => numero(b.nome) - numero(a.nome) || b.ordem - a.ordem);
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

// Em qual linha a tarefa entra: unidade conta no seu pavimento; sem local, em "Geral".
function linhaDoLocal(localId: string | null, porId: Map<string, Local>): string {
  if (!localId) return "geral";
  const l = porId.get(localId);
  if (!l) return "geral";
  if (l.tipo === "unidade" && l.pai_id) return l.pai_id;
  return l.id;
}

const POS_CATALOGO = new Map(ATIVIDADES.map((a, i) => [a.codigo, i]));

export function montarLob(
  tarefas: Tarefa[],
  locais: Local[],
  hoje: string,
  filtro: { agrupador?: string } = {},
): Lob | null {
  const ts = tarefas.filter((t) => !filtro.agrupador || t.agrupador === filtro.agrupador);
  if (!ts.length) return null;
  const porId = new Map(locais.map((l) => [l.id, l]));
  const todas = ordemDasLinhas(locais);
  const usadas = new Set(ts.map((t) => linhaDoLocal(t.local_id, porId)));
  const linhas = todas.filter((l) => usadas.has(l.chave));
  const idxLinha = new Map(linhas.map((l, i) => [l.chave, i]));

  const grupos = new Map<string, Tarefa[]>();
  for (const t of ts) grupos.set(chaveServico(t), [...(grupos.get(chaveServico(t)) ?? []), t]);

  const servicos: Omit<ServicoLob, "slot">[] = [...grupos.entries()].map(([chave, lista]) => {
    const itens = lista
      .map((tarefa) => ({
        tarefa,
        linha: idxLinha.get(linhaDoLocal(tarefa.local_id, porId))!,
        status: statusDaTarefa(tarefa, hoje),
      }))
      .sort((a, b) => a.tarefa.inicio.localeCompare(b.tarefa.inicio) || b.linha - a.linha);
    const pesos = itens.reduce((s, i) => s + diasEntre(i.tarefa.inicio, i.tarefa.termino) + 1, 0);
    const executado = pesos
      ? itens.reduce(
          (s, i) => s + (diasEntre(i.tarefa.inicio, i.tarefa.termino) + 1) * i.tarefa.executado,
          0,
        ) / pesos
      : 0;
    const locaisDistintos = new Set(itens.map((i) => i.linha)).size;
    const primeiro = itens[0]!.tarefa.inicio;
    const ultimo = itens[itens.length - 1]!.tarefa.inicio;
    const semanas = diasEntre(primeiro, ultimo) / 7;
    return {
      chave,
      nome: lista[0]!.pacote.trim() || lista[0]!.nome.trim(),
      itens,
      executado,
      ritmo: locaisDistintos > 1 && semanas > 0 ? (locaisDistintos - 1) / semanas : null,
      atrasados: itens.filter((i) => i.status === "atrasado").length,
    };
  });
  // ordem fixa (e cor fixa): a do sequenciamento padrão; avulsas pela data de início
  servicos.sort((a, b) => {
    const pa = POS_CATALOGO.get(a.chave) ?? Number.MAX_SAFE_INTEGER;
    const pb = POS_CATALOGO.get(b.chave) ?? Number.MAX_SAFE_INTEGER;
    return (
      pa - pb ||
      a.itens[0]!.tarefa.inicio.localeCompare(b.itens[0]!.tarefa.inicio) ||
      a.nome.localeCompare(b.nome, "pt-BR")
    );
  });

  const primeiro = ts.reduce((m, t) => (t.inicio < m ? t.inicio : m), ts[0]!.inicio);
  const ultimo = ts.reduce((m, t) => (t.termino > m ? t.termino : m), ts[0]!.termino);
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
