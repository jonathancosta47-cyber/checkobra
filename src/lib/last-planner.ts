// Last Planner: regras do planejamento de curto prazo (status das tarefas, previsto x executado,
// PPC semanal, causas de não cumprimento, restrições e curva S).
// Só lógica, sem tela e sem acesso ao banco. Datas sempre no formato "AAAA-MM-DD".
import type { Database } from "@/integrations/supabase/types";

type Tabelas = Database["public"]["Tables"];
import { compararPorSequencia, posicaoNaSequencia } from "./sequenciamento";
import { alturaPavimento } from "./vinculo-cronograma";

export type Tarefa = Pick<
  Tabelas["lp_tarefas"]["Row"],
  | "id"
  | "empreendimento_id"
  | "local_id"
  | "empreiteiro_id"
  | "agrupador"
  | "pacote"
  | "nome"
  | "inicio"
  | "termino"
  | "peso"
  | "executado"
  | "concluida_em"
  | "causa_nao_cumprimento"
  | "responsavel_empreiteiro_id"
  | "responsavel_usuario_id"
  | "responsavel_nome"
  | "acao_corretiva"
  | "codigo_sequencia"
  | "observacao"
> & {
  pavimento?: string; // chave do pavimento (lote), calculada pelo vínculo do cronograma
};
export type Avanco = Pick<Tabelas["lp_avancos"]["Row"], "tarefa_id" | "data" | "executado">;
export type Restricao = Pick<
  Tabelas["lp_restricoes"]["Row"],
  "id" | "tarefa_id" | "tipo" | "descricao" | "responsavel" | "data_limite" | "concluida_em"
>;

// ───────────── datas ─────────────

const DIA = 86_400_000;
const paraUtc = (d: string) =>
  Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const deUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const diasEntre = (de: string, ate: string) =>
  Math.round((paraUtc(ate) - paraUtc(de)) / DIA);
export const somarDias = (d: string, n: number) => deUtc(paraUtc(d) + n * DIA);
export const menor = (a: string, b: string) => (a < b ? a : b);
export const maior = (a: string, b: string) => (a > b ? a : b);

export function hojeLocal(agora = new Date()) {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}
// semana de segunda a domingo
export function inicioDaSemana(d: string) {
  const dow = new Date(paraUtc(d)).getUTCDay(); // 0 = domingo
  return somarDias(d, -((dow + 6) % 7));
}
export const fimDaSemana = (d: string) => somarDias(inicioDaSemana(d), 6);
export const inicioDoMes = (d: string) => `${d.slice(0, 7)}-01`;
export function fimDoMes(d: string) {
  const ano = Number(d.slice(0, 4));
  const mes = Number(d.slice(5, 7));
  return deUtc(Date.UTC(ano, mes, 0));
}
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (d: string) => `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(2, 4)}`;
export const dataBr = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";
export const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

// ───────────── previsto, executado e status ─────────────

export const duracao = (t: Pick<Tarefa, "inicio" | "termino">) =>
  diasEntre(t.inicio, t.termino) + 1;
export const pesoDe = (t: Pick<Tarefa, "inicio" | "termino" | "peso">) =>
  t.peso && t.peso > 0 ? t.peso : duracao(t);

// % que deveria estar pronto ao fim do dia "data" (distribuição linear entre início e término).
export function previstoEm(t: Pick<Tarefa, "inicio" | "termino">, data: string) {
  if (data < t.inicio) return 0;
  if (data >= t.termino) return 100;
  return ((diasEntre(t.inicio, data) + 1) / duracao(t)) * 100;
}

// % executado ao fim do dia "data": o último avanço registrado até lá. Do dia de hoje em diante vale o atual.
// Sem avanço registrado até a data, vale a conclusão (100% a partir do dia em que foi concluída) ou 0%.
export function executadoEm(
  t: Pick<Tarefa, "id" | "executado" | "concluida_em">,
  avancos: Avanco[],
  data: string,
  hoje: string,
) {
  if (data >= hoje) return t.executado;
  let melhor: Avanco | undefined;
  for (const a of avancos)
    if (a.tarefa_id === t.id && a.data <= data && (!melhor || a.data > melhor.data)) melhor = a;
  if (melhor) return melhor.executado;
  return t.concluida_em && t.concluida_em <= data ? 100 : 0;
}

export type StatusTarefa = "em_dia" | "concluido" | "alerta" | "atrasado";
export const STATUS_TAREFA: StatusTarefa[] = ["em_dia", "concluido", "alerta", "atrasado"];
export const ROTULO_STATUS: Record<StatusTarefa, string> = {
  em_dia: "Em dia",
  concluido: "Concluído",
  alerta: "Alerta",
  atrasado: "Atrasado",
};

// Concluído: 100%. Atrasado: passou do término sem terminar. Alerta: executado abaixo do previsto para hoje.
export function statusDaTarefa(
  t: Pick<Tarefa, "inicio" | "termino" | "executado">,
  hoje: string,
): StatusTarefa {
  if (t.executado >= 100) return "concluido";
  if (t.termino < hoje) return "atrasado";
  if (t.executado + 0.5 < previstoEm(t, somarDias(hoje, -1))) return "alerta";
  return "em_dia";
}

// Média ponderada pelo peso (ou duração) das tarefas.
function ponderado<T extends Pick<Tarefa, "inicio" | "termino" | "peso">>(
  tarefas: T[],
  valor: (t: T) => number,
) {
  let soma = 0;
  let pesos = 0;
  for (const t of tarefas) {
    const w = pesoDe(t);
    soma += w * valor(t);
    pesos += w;
  }
  return pesos ? soma / pesos : 0;
}

export const previstoAcumulado = (ts: Tarefa[], data: string) =>
  ponderado(ts, (t) => previstoEm(t, data));
export const executadoAcumulado = (ts: Tarefa[], avancos: Avanco[], data: string, hoje: string) =>
  ponderado(ts, (t) => executadoEm(t, avancos, data, hoje));

export interface Indicadores {
  executado: number;
  previsto: number;
  idp: number | null; // índice de desempenho de prazo = executado / previsto
  semana: { executado: number; previsto: number };
  mes: { executado: number; previsto: number };
}

// Avanço da obra (em % do total programado): acumulado até hoje, na semana e no mês.
export function indicadores(ts: Tarefa[], avancos: Avanco[], hoje: string): Indicadores {
  const executado = executadoAcumulado(ts, avancos, hoje, hoje);
  const previsto = previstoAcumulado(ts, hoje);
  const periodo = (ini: string, fim: string) => ({
    executado: Math.max(0, executado - executadoAcumulado(ts, avancos, somarDias(ini, -1), hoje)),
    previsto: previstoAcumulado(ts, fim) - previstoAcumulado(ts, somarDias(ini, -1)),
  });
  return {
    executado,
    previsto,
    idp: previsto > 0 ? executado / previsto : null,
    semana: periodo(inicioDaSemana(hoje), fimDaSemana(hoje)),
    mes: periodo(inicioDoMes(hoje), fimDoMes(hoje)),
  };
}

export function contarStatus(ts: Tarefa[], hoje: string): Record<StatusTarefa, number> {
  const c: Record<StatusTarefa, number> = { em_dia: 0, concluido: 0, alerta: 0, atrasado: 0 };
  for (const t of ts) c[statusDaTarefa(t, hoje)]++;
  return c;
}

export interface Grupo {
  grupo: string;
  previsto: number;
  executado: number;
  status: Record<StatusTarefa, number>;
  total: number;
}

// Previsto x executado e status por agrupador ou por pacote (o PDF mostra os dois).
export function porGrupo(ts: Tarefa[], chave: "agrupador" | "pacote", hoje: string): Grupo[] {
  const mapa = new Map<string, Tarefa[]>();
  for (const t of ts) {
    const g = t[chave].trim() || "Sem " + chave;
    mapa.set(g, [...(mapa.get(g) ?? []), t]);
  }
  return [...mapa.entries()]
    .map(([grupo, lista]) => ({
      grupo,
      previsto: ponderado(lista, (t) => previstoEm(t, hoje)),
      executado: ponderado(lista, (t) => t.executado),
      status: contarStatus(lista, hoje),
      total: lista.length,
      posicao: Math.min(...lista.map((t) => posicaoNaSequencia(t.codigo_sequencia))),
    }))
    .sort(
      (a, b) =>
        a.posicao - b.posicao || // ordem do sequenciamento (a atividade mais cedo do grupo)
        b.previsto - a.previsto ||
        b.executado - a.executado ||
        a.grupo.localeCompare(b.grupo, "pt-BR"),
    )
    .map(({ posicao: _p, ...g }) => g);
}

// ───────────── PPC e causas ─────────────

export interface SemanaPpc {
  inicio: string;
  fim: string;
  planejadas: number;
  cumpridas: number;
  ppc: number | null; // % do planejado concluído (null = nada programado para terminar na semana)
}

// PPC: das tarefas programadas para terminar na semana, quantas foram concluídas até o fim dela.
export function ppcSemanal(ts: Tarefa[], hoje: string, semanas = 8): SemanaPpc[] {
  const atual = inicioDaSemana(hoje);
  return Array.from({ length: semanas }, (_, k) => {
    const inicio = somarDias(atual, -7 * (semanas - 1 - k));
    const fim = somarDias(inicio, 6);
    const doPeriodo = ts.filter((t) => t.termino >= inicio && t.termino <= fim);
    const cumpridas = doPeriodo.filter(
      (t) => t.executado >= 100 && t.concluida_em !== null && t.concluida_em <= fim,
    ).length;
    return {
      inicio,
      fim,
      planejadas: doPeriodo.length,
      cumpridas,
      ppc: doPeriodo.length ? (cumpridas / doPeriodo.length) * 100 : null,
    };
  });
}

export const CAUSAS = [
  "Projeto / definição",
  "Material",
  "Mão de obra",
  "Equipamento",
  "Clima",
  "Tarefa anterior não concluída",
  "Empreiteiro",
  "Mudança de prioridade",
  "Outros",
] as const;
export const SEM_CAUSA = "Sem causa informada";

// Não cumpriu: o término já passou e não foi concluída até ele.
export const naoCumprida = (t: Tarefa, hoje: string) =>
  t.termino < hoje &&
  !(t.executado >= 100 && t.concluida_em !== null && t.concluida_em <= t.termino);

export function causasNaoCumprimento(ts: Tarefa[], hoje: string) {
  const c = new Map<string, number>();
  for (const t of ts)
    if (naoCumprida(t, hoje))
      c.set(
        t.causa_nao_cumprimento.trim() || SEM_CAUSA,
        (c.get(t.causa_nao_cumprimento.trim() || SEM_CAUSA) ?? 0) + 1,
      );
  return [...c.entries()]
    .map(([causa, qtd]) => ({ causa, qtd }))
    .sort((a, b) => b.qtd - a.qtd || a.causa.localeCompare(b.causa, "pt-BR"));
}

// ───────────── restrições ─────────────

export type TipoRestricao =
  | "projeto"
  | "material"
  | "mao_de_obra"
  | "equipamento"
  | "contratacao"
  | "informacao"
  | "aprovacao"
  | "outro";
export const TIPOS_RESTRICAO: TipoRestricao[] = [
  "projeto",
  "material",
  "mao_de_obra",
  "equipamento",
  "contratacao",
  "informacao",
  "aprovacao",
  "outro",
];
export const ROTULO_TIPO: Record<TipoRestricao, string> = {
  projeto: "Projeto",
  material: "Material",
  mao_de_obra: "Mão de obra",
  equipamento: "Equipamento",
  contratacao: "Contratação",
  informacao: "Informação",
  aprovacao: "Aprovação / licença",
  outro: "Outro",
};
export const rotuloTipo = (t: string) => ROTULO_TIPO[t as TipoRestricao] ?? "Outro";

export type StatusRestricao = "aberta" | "atrasada" | "concluida";
export const ROTULO_STATUS_RESTRICAO: Record<StatusRestricao, string> = {
  aberta: "Aberta",
  atrasada: "Atrasada",
  concluida: "Concluída",
};

export function statusDaRestricao(
  r: Pick<Restricao, "data_limite" | "concluida_em">,
  hoje: string,
): StatusRestricao {
  if (r.concluida_em) return "concluida";
  if (r.data_limite && r.data_limite < hoje) return "atrasada";
  return "aberta";
}

export function resumoRestricoes(rs: Restricao[], hoje: string) {
  const status: Record<StatusRestricao, number> = { aberta: 0, atrasada: 0, concluida: 0 };
  const tipos = new Map<string, number>();
  for (const r of rs) {
    const s = statusDaRestricao(r, hoje);
    status[s]++;
    if (s !== "concluida") tipos.set(rotuloTipo(r.tipo), (tipos.get(rotuloTipo(r.tipo)) ?? 0) + 1);
  }
  return {
    status,
    pendentes: status.aberta + status.atrasada,
    porTipo: [...tipos.entries()]
      .map(([tipo, qtd]) => ({ tipo, qtd }))
      .sort((a, b) => b.qtd - a.qtd),
  };
}

// Tarefas que começam nas próximas semanas e ainda têm restrição pendente (o "lookahead").
export function tarefasComRestricao(ts: Tarefa[], rs: Restricao[], hoje: string) {
  const pend = new Set(
    rs.filter((r) => statusDaRestricao(r, hoje) !== "concluida").map((r) => r.tarefa_id),
  );
  return ts.filter((t) => pend.has(t.id) && t.executado < 100);
}

// ───────────── curva S ─────────────

export interface PontoCurva {
  mes: string; // AAAA-MM-01
  previsto: number; // acumulado ao fim do mês
  real: number | null; // acumulado (só até o mês atual)
}

export function curvaS(ts: Tarefa[], avancos: Avanco[], hoje: string): PontoCurva[] {
  if (!ts.length) return [];
  const ini = inicioDoMes(ts.reduce((m, t) => menor(m, t.inicio), ts[0]!.inicio));
  const fim = inicioDoMes(ts.reduce((m, t) => maior(m, t.termino), ts[0]!.termino));
  const pontos: PontoCurva[] = [];
  for (let mes = ini; mes <= fim && pontos.length < 120; mes = somarDias(fimDoMes(mes), 1)) {
    const fimMes = fimDoMes(mes);
    pontos.push({
      mes,
      previsto: previstoAcumulado(ts, fimMes),
      real:
        mes <= inicioDoMes(hoje)
          ? executadoAcumulado(ts, avancos, menor(fimMes, hoje), hoje)
          : null,
    });
  }
  return pontos;
}

// ───────────── lista e filtros ─────────────

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export type Periodo = "semana" | "proximas" | "mes" | "todas";
export const PERIODOS: { v: Periodo; l: string }[] = [
  { v: "semana", l: "Esta semana" },
  { v: "proximas", l: "Próximas 4 semanas" },
  { v: "mes", l: "Este mês" },
  { v: "todas", l: "Todas" },
];

export function intervaloDoPeriodo(p: Periodo, hoje: string): [string, string] | null {
  if (p === "semana") return [inicioDaSemana(hoje), fimDaSemana(hoje)];
  if (p === "proximas") return [inicioDaSemana(hoje), somarDias(inicioDaSemana(hoje), 27)];
  if (p === "mes") return [inicioDoMes(hoje), fimDoMes(hoje)];
  return null;
}

// Ordem: a do sequenciamento (frente › atividade), depois o local (ordem da estrutura, se vier),
// o início e o nome. Tarefas sem atividade vêm depois.
export function filtrarTarefas(
  ts: Tarefa[],
  f: { q?: string; status?: StatusTarefa | "todos"; agrupador?: string; periodo?: Periodo },
  hoje: string,
  ordemLocal?: Map<string, number>,
  pavimentoDe?: (t: Tarefa) => string, // desempate pelo pavimento, de baixo para cima
) {
  const intervalo = f.periodo ? intervaloDoPeriodo(f.periodo, hoje) : null;
  const q = f.q ? semAcento(f.q.trim()) : "";
  return ts
    .filter(
      (t) =>
        (!f.status || f.status === "todos" || statusDaTarefa(t, hoje) === f.status) &&
        (!f.agrupador || t.agrupador === f.agrupador) &&
        (!intervalo || (t.inicio <= intervalo[1] && t.termino >= intervalo[0])) &&
        (!q || semAcento(`${t.nome} ${t.agrupador} ${t.pacote}`).includes(q)),
    )
    .sort(
      compararPorSequencia(
        (t) => t.codigo_sequencia,
        (a, b) =>
          (pavimentoDe ? alturaParaOrdem(pavimentoDe(a)) - alturaParaOrdem(pavimentoDe(b)) : 0) ||
          (ordemLocal
            ? (ordemLocal.get(a.local_id ?? "") ?? 1e9) - (ordemLocal.get(b.local_id ?? "") ?? 1e9)
            : 0) ||
          a.inicio.localeCompare(b.inicio) ||
          a.termino.localeCompare(b.termino) ||
          a.nome.localeCompare(b.nome, "pt-BR"),
      ),
    );
}

// Pavimento para ordenar a execução: de baixo para cima (Subsolo, Térreo, 1º…); sem pavimento no fim.
export const alturaParaOrdem = (pavimento: string) =>
  pavimento ? alturaPavimento(pavimento) : Number.MAX_SAFE_INTEGER;

// Ordem de execução única (tela e PDF): sequência executiva → pavimento (de baixo para cima) →
// início → término → nome (natural: "1/2" antes de "2/2").
export const ordemDeExecucao = <
  T extends { inicio: string; termino?: string; nome?: string; tarefa?: string },
>(
  codigoDe: (t: T) => string | null | undefined,
  pavimentoDe: (t: T) => string = () => "",
) =>
  compararPorSequencia<T>(
    codigoDe,
    (a, b) =>
      alturaParaOrdem(pavimentoDe(a)) - alturaParaOrdem(pavimentoDe(b)) ||
      a.inicio.localeCompare(b.inicio) ||
      (a.termino ?? "").localeCompare(b.termino ?? "") ||
      (a.nome ?? a.tarefa ?? "").localeCompare(b.nome ?? b.tarefa ?? "", "pt-BR", {
        numeric: true,
      }),
  );

export const agrupadores = (ts: Tarefa[]) =>
  [...new Set(ts.map((t) => t.agrupador.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
export const pacotes = (ts: Tarefa[]) =>
  [...new Set(ts.map((t) => t.pacote.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );

// ───────────── formulário ─────────────

export interface DadosTarefa {
  agrupador: string;
  pacote: string;
  nome: string;
  inicio: string;
  termino: string;
  peso: number | null;
  localId: string | null;
  empreiteiroId: string | null;
  observacao: string;
}

const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;
export function validarTarefa(d: DadosTarefa): string | null {
  if (!d.nome.trim()) return "Informe o nome da tarefa.";
  if (!DATA_OK.test(d.inicio) || !DATA_OK.test(d.termino))
    return "Informe as datas de início e término.";
  if (d.termino < d.inicio) return "O término não pode ser antes do início.";
  if (d.peso !== null && !(d.peso > 0))
    return "O peso precisa ser maior que zero (ou deixe em branco para usar a duração).";
  return null;
}

// Novo % executado: entre 0 e 100; ao chegar a 100 registra o dia da conclusão (e mantém se já tinha).
export function aplicarAvanco(
  t: Pick<Tarefa, "executado" | "concluida_em">,
  novo: number,
  hoje: string,
) {
  const executado = Math.max(0, Math.min(100, Math.round(novo)));
  return { executado, concluida_em: executado >= 100 ? (t.concluida_em ?? hoje) : null };
}

export const pct1 = (v: number) =>
  `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
export const pct0 = (v: number) => `${Math.round(v)}%`;
