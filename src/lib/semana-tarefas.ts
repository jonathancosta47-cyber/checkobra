// PDF da semana de Agenda e Tarefas: monta os dados (puro, testado). Agenda dia a dia, tarefas
// concluídas na semana, em andamento, atrasadas (com responsável e dias de atraso), programadas
// para a próxima semana, reuniões realizadas (decisões e itens de ação) e indicadores (no prazo %,
// atrasadas, por equipe). O desenho fica em semana-tarefas-pdf.ts.
import { horaEmBrasilia, ocorrencias, type EventoBase } from "./agenda";
import { somarDias } from "./last-planner";
import {
  dataEmBrasilia,
  diasDeAtraso,
  indicadores,
  porUrgencia,
  statusTarefa,
  type Agora,
  type Indicadores,
  type TarefaBase,
} from "./tarefas";

export interface TarefaSemana extends TarefaBase {
  inicio?: string | null;
  responsavel: string; // nome
  equipe: string; // nome
  quadro: string;
}
export interface EventoSemana extends EventoBase {
  local: string;
  tipo: string;
}
export interface ReuniaoSemana {
  titulo: string;
  inicio: string;
  status: string;
  decisoes: { assunto: string; decisao: string }[];
  itens: { descricao: string; responsavel: string; prazo: string | null }[];
}

export interface DadosSemana {
  inicio: string; // segunda
  fim: string; // domingo
  agenda: {
    dia: string;
    eventos: { hora: string; titulo: string; local: string; tipo: string }[];
  }[];
  concluidas: (TarefaSemana & { noPrazo: boolean | null })[];
  andamento: TarefaSemana[];
  atrasadas: (TarefaSemana & { dias: number })[];
  proxima: TarefaSemana[];
  reunioes: ReuniaoSemana[];
  indicadores: Indicadores;
  porEquipe: {
    equipe: string;
    concluidas: number;
    percNoPrazo: number | null;
    atrasadas: number;
    abertas: number;
  }[];
}

export function montarSemana(
  inicio: string,
  d: { tarefas: TarefaSemana[]; eventos: EventoSemana[]; reunioes: ReuniaoSemana[] },
  agora: Agora,
): DadosSemana {
  const fim = somarDias(inicio, 6);
  // referência das atrasadas: hoje, ou o fim da semana se ela já passou
  const ref: Agora = agora.data > fim ? { data: somarDias(fim, 1), hora: "00:00" } : agora;
  const occ = ocorrencias(d.eventos, inicio, fim);
  const agenda = Array.from({ length: 7 }, (_, i) => {
    const dia = somarDias(inicio, i);
    return {
      dia,
      eventos: occ
        .filter((o) => dataEmBrasilia(o.inicio) === dia)
        .map((o) => ({
          hora: o.evento.dia_inteiro ? "Dia" : horaEmBrasilia(o.inicio),
          titulo: o.evento.titulo,
          local: o.evento.local,
          tipo: o.evento.tipo,
        })),
    };
  });
  const naSemana = (iso: string | null) => {
    if (!iso) return false;
    const x = dataEmBrasilia(iso);
    return x >= inicio && x <= fim;
  };
  const concluidas = d.tarefas
    .filter((t) => naSemana(t.concluida_em))
    .map((t) => ({
      ...t,
      noPrazo: t.prazo ? dataEmBrasilia(t.concluida_em!) <= t.prazo : null,
    }))
    .sort((a, b) => a.concluida_em!.localeCompare(b.concluida_em!));
  const abertas = d.tarefas.filter((t) => !t.concluida_em);
  const atrasadas = abertas
    .filter((t) => statusTarefa(t, ref) === "atrasada")
    .map((t) => ({ ...t, dias: diasDeAtraso(t, ref.data) }))
    .sort((a, b) => b.dias - a.dias || porUrgencia(a, b));
  const idsAtrasadas = new Set(atrasadas.map((t) => t.id));
  const proxIni = somarDias(fim, 1);
  const proxFim = somarDias(fim, 7);
  const proxima = abertas
    .filter((t) => !idsAtrasadas.has(t.id) && t.prazo && t.prazo >= proxIni && t.prazo <= proxFim)
    .sort(porUrgencia);
  const idsProxima = new Set(proxima.map((t) => t.id));
  const andamento = abertas
    .filter(
      (t) =>
        !idsAtrasadas.has(t.id) &&
        !idsProxima.has(t.id) &&
        (!t.inicio || t.inicio <= fim) &&
        (!t.prazo || t.prazo <= fim || (t.inicio ?? "") <= fim),
    )
    .sort(porUrgencia);
  const reunioes = d.reunioes
    .filter((r) => naSemana(r.inicio))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const equipes = [...new Set(d.tarefas.map((t) => t.equipe || "Sem equipe"))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
  const porEquipe = equipes.map((eq) => {
    const i = indicadores(
      d.tarefas.filter((t) => (t.equipe || "Sem equipe") === eq),
      inicio,
      fim,
      ref,
    );
    return {
      equipe: eq,
      concluidas: i.concluidas,
      percNoPrazo: i.percNoPrazo,
      atrasadas: i.atrasadas,
      abertas: i.abertas,
    };
  });
  return {
    inicio,
    fim,
    agenda,
    concluidas,
    andamento,
    atrasadas,
    proxima,
    reunioes,
    indicadores: indicadores(d.tarefas, inicio, fim, ref),
    porEquipe,
  };
}

export const nomeArquivoSemana = (rotulo: string, inicio: string) =>
  `semana-${rotulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()}-${inicio}.pdf`;
