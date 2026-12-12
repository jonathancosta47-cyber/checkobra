// Plano semanal do Last Planner (o que a equipe leva para a reunião de segunda-feira):
// tarefas da semana, lookahead das 3 semanas seguintes, restrições pendentes, PPC e causas.
// Só monta os dados; o desenho do PDF fica em plano-semanal-pdf.ts.
import { posicaoNaSequencia } from "./sequenciamento";
import { alturaParaOrdem } from "./last-planner";
import { pavimentoDaTarefa } from "./vinculo-cronograma";
import { caminhoDoLocal, nomeDoCaminho, type Local } from "./empreendimentos";
import { antecessorasDaTarefa, type Antecessora } from "./programacao-sequencia";
import {
  causasNaoCumprimento,
  fimDaSemana,
  indicadores,
  inicioDaSemana,
  ppcSemanal,
  previstoEm,
  rotuloTipo,
  somarDias,
  statusDaRestricao,
  statusDaTarefa,
  type Avanco,
  type Restricao,
  type SemanaPpc,
  type StatusRestricao,
  type StatusTarefa,
  type Tarefa,
} from "./last-planner";

export type EscolhaSemana = "esta" | "proxima" | "data";

// Segunda-feira da semana escolhida (a data escolhida pode ser qualquer dia da semana).
export function inicioDaSemanaEscolhida(escolha: EscolhaSemana, hoje: string, data?: string) {
  if (escolha === "proxima") return somarDias(inicioDaSemana(hoje), 7);
  if (escolha === "data" && data && /^\d{4}-\d{2}-\d{2}$/.test(data)) return inicioDaSemana(data);
  return inicioDaSemana(hoje);
}

export interface LinhaTarefa {
  id: string;
  codigo: string; // atividade do sequenciamento ("" = avulsa)
  agrupador: string;
  tarefa: string;
  local: string;
  pavimento: string; // chave do pavimento ("" = não se sabe), para a ordem de execução
  empreiteiro: string;
  inicio: string;
  termino: string;
  previsto: number; // % que deveria estar pronto no domingo da semana
  executado: number; // % executado hoje
  status: StatusTarefa;
}

export interface LinhaLookahead extends LinhaTarefa {
  semana: number; // 1, 2 ou 3 (semanas depois da semana do plano)
  restricoesPendentes: number;
  antecessorasPendentes: string[]; // nomes das atividades do sequenciamento ainda não concluídas
  impedida: boolean; // tem restrição pendente ou antecessora não concluída
}

export interface LinhaRestricao {
  id: string;
  tipo: string;
  descricao: string;
  tarefa: string;
  responsavel: string;
  prazo: string | null;
  status: StatusRestricao;
}

export interface IndicadoresPlano {
  ppcAnterior: number | null; // PPC da semana anterior à do plano
  ppcMedio4: number | null; // média das últimas 4 semanas (ignora as sem tarefas programadas)
  executado: number; // acumulado até hoje (% do total programado)
  previsto: number;
  idp: number | null;
  tarefasSemana: number;
  restricoesPendentes: number;
  restricoesAtrasadas: number;
}

export interface PlanoSemanal {
  inicio: string; // segunda-feira
  fim: string; // domingo
  hoje: string;
  indicadores: IndicadoresPlano;
  tarefas: LinhaTarefa[];
  lookahead: LinhaLookahead[];
  restricoes: LinhaRestricao[];
  ppc: SemanaPpc[]; // últimas 8 semanas, a última é a semana anterior à do plano
  causas: { causa: string; qtd: number }[]; // da semana anterior
}

export interface DadosPlano {
  tarefas: Tarefa[];
  avancos: Avanco[];
  restricoes: Restricao[];
  locais: Local[];
  empreiteiros: { id: string; nome: string }[];
}

const SEM_AGRUPADOR = "Sem agrupador";

// Por agrupador (os sem agrupador por último), depois por início e nome.
// ordem do sequenciamento (frente › atividade); depois agrupador, início e nome
function porAgrupadorEInicio(a: LinhaTarefa, b: LinhaTarefa) {
  const ga = a.agrupador === SEM_AGRUPADOR ? "￿" : a.agrupador;
  const gb = b.agrupador === SEM_AGRUPADOR ? "￿" : b.agrupador;
  return (
    posicaoNaSequencia(a.codigo) - posicaoNaSequencia(b.codigo) ||
    alturaParaOrdem(a.pavimento) - alturaParaOrdem(b.pavimento) || // obra sobe: de baixo para cima
    ga.localeCompare(gb, "pt-BR") ||
    a.inicio.localeCompare(b.inicio) ||
    a.tarefa.localeCompare(b.tarefa, "pt-BR")
  );
}

const media = (vs: number[]) => (vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : null);

export function montarPlanoSemanal(d: DadosPlano, semana: string, hoje: string): PlanoSemanal {
  const inicio = inicioDaSemana(semana);
  const fim = fimDaSemana(inicio);
  const empreiteiros = new Map(d.empreiteiros.map((e) => [e.id, e.nome]));
  const nomeLocal = (id: string | null) =>
    id ? nomeDoCaminho(caminhoDoLocal(d.locais, id)) || "—" : "Empreendimento todo";

  const linha = (t: Tarefa): LinhaTarefa => ({
    id: t.id,
    codigo: t.codigo_sequencia,
    agrupador: t.agrupador.trim() || SEM_AGRUPADOR,
    tarefa: t.nome,
    local: nomeLocal(t.local_id),
    pavimento: pavimentoDaTarefa(t, d.locais),
    empreiteiro: (t.empreiteiro_id && empreiteiros.get(t.empreiteiro_id)) || "—",
    inicio: t.inicio,
    termino: t.termino,
    previsto: previstoEm(t, fim),
    executado: t.executado,
    status: statusDaTarefa(t, hoje),
  });

  const dentro = (data: string, de: string, ate: string) => data >= de && data <= ate;

  // 3. tarefas da semana: começam ou terminam dentro dela
  const tarefas = d.tarefas
    .filter((t) => dentro(t.inicio, inicio, fim) || dentro(t.termino, inicio, fim))
    .map(linha)
    .sort(porAgrupadorEInicio);

  // 4. lookahead: começam nas 3 semanas seguintes
  const pendentesPorTarefa = new Map<string, number>();
  for (const r of d.restricoes)
    if (statusDaRestricao(r, hoje) !== "concluida")
      pendentesPorTarefa.set(r.tarefa_id, (pendentesPorTarefa.get(r.tarefa_id) ?? 0) + 1);
  const iniLook = somarDias(fim, 1);
  const fimLook = somarDias(fim, 21);
  const lookahead = d.tarefas
    .filter((t) => dentro(t.inicio, iniLook, fimLook))
    .map((t): LinhaLookahead => {
      const antecessorasPendentes = antecessorasDaTarefa(t, d.tarefas)
        .filter((a: Antecessora) => a.situacao === "pendente")
        .map((a) => a.nome);
      const restricoesPendentes = pendentesPorTarefa.get(t.id) ?? 0;
      return {
        ...linha(t),
        semana: Math.floor((Date.parse(t.inicio) - Date.parse(iniLook)) / (7 * 86_400_000)) + 1,
        restricoesPendentes,
        antecessorasPendentes,
        impedida: restricoesPendentes > 0 || antecessorasPendentes.length > 0,
      };
    })
    .sort((a, b) => a.semana - b.semana || porAgrupadorEInicio(a, b));

  // 5. restrições pendentes: atrasadas primeiro, depois pelo prazo (sem prazo por último)
  const nomes = new Map(d.tarefas.map((t) => [t.id, t.nome]));
  const restricoes = d.restricoes
    .map((r): LinhaRestricao => ({
      id: r.id,
      tipo: rotuloTipo(r.tipo),
      descricao: r.descricao,
      tarefa: nomes.get(r.tarefa_id) ?? "—",
      responsavel: r.responsavel.trim() || "—",
      prazo: r.data_limite,
      status: statusDaRestricao(r, hoje),
    }))
    .filter((r) => r.status !== "concluida")
    .sort(
      (a, b) =>
        Number(b.status === "atrasada") - Number(a.status === "atrasada") ||
        (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") ||
        a.descricao.localeCompare(b.descricao, "pt-BR"),
    );

  // 2 e 6. PPC: as 8 semanas que terminam na semana anterior à do plano
  const anterior = somarDias(inicio, -7);
  const ppc = ppcSemanal(d.tarefas, anterior, 8);
  // média das 4 últimas semanas do calendário (as sem tarefas programadas não entram)
  const ultimas4 = ppc
    .slice(-4)
    .filter((s) => s.ppc !== null)
    .map((s) => s.ppc as number);
  const ind = indicadores(d.tarefas, d.avancos, hoje);
  const doAnterior = d.tarefas.filter((t) => dentro(t.termino, anterior, somarDias(anterior, 6)));
  // causas: só das tarefas da semana anterior que não cumpriram (até hoje, se a semana ainda não acabou)
  const causas = causasNaoCumprimento(doAnterior, hoje).filter((c) => c.qtd > 0);

  return {
    inicio,
    fim,
    hoje,
    indicadores: {
      ppcAnterior: ppc[ppc.length - 1]?.ppc ?? null,
      ppcMedio4: media(ultimas4),
      executado: ind.executado,
      previsto: ind.previsto,
      idp: ind.idp,
      tarefasSemana: tarefas.length,
      restricoesPendentes: restricoes.length,
      restricoesAtrasadas: restricoes.filter((r) => r.status === "atrasada").length,
    },
    tarefas,
    lookahead,
    restricoes,
    ppc,
    causas,
  };
}

// "plano-semanal-<empreendimento>-<aaaa-mm-dd>.pdf", sem acentos nem espaços.
export function nomeArquivoPlano(empreendimento: string, inicio: string) {
  const slug =
    empreendimento
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "empreendimento";
  return `plano-semanal-${slug}-${inicio}.pdf`;
}
