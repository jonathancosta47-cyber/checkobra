// Diário de Obra (RDO): clima confirmado por turno (a partir do automático), efetivo e totais,
// atividades sugeridas pelo Last Planner (na ordem do sequenciamento), validação para fechar,
// avanços a lançar nas tarefas, estado de cada dia no calendário e dias corridos. Só lógica.
import {
  TURNOS,
  praticavelPelaRegra,
  type DiaObservado,
  type RegraPraticavel,
  type Turno,
  type TurnoClima,
} from "./clima";
import { compararPorSequencia } from "./sequenciamento";

// ───────────── clima do RDO ─────────────

export interface TurnoConfirmado {
  turno: Turno;
  condicao: number | null; // código WMO
  chuva: number | null; // mm
  praticavel: boolean;
  alterado: boolean; // diferente do automático
}
export interface ClimaRdo {
  automatico: DiaObservado | null;
  obtido_em: string | null;
  turnos: TurnoConfirmado[];
  confirmado: boolean;
}

export const climaVazio = (): ClimaRdo => ({
  automatico: null,
  obtido_em: null,
  turnos: TURNOS.map(({ turno }) => ({
    turno,
    condicao: null,
    chuva: null,
    praticavel: true,
    alterado: false,
  })),
  confirmado: false,
});

// Lê o jsonb do banco (tolerante a campos faltando).
export function lerClima(j: unknown): ClimaRdo {
  const c = (j ?? {}) as Partial<ClimaRdo>;
  const base = climaVazio();
  return {
    automatico: c.automatico ?? null,
    obtido_em: c.obtido_em ?? null,
    turnos: base.turnos.map((t) => ({
      ...t,
      ...(c.turnos ?? []).find((x) => x.turno === t.turno),
    })),
    confirmado: !!c.confirmado,
  };
}

// Aplica o automático: preenche os turnos que a pessoa não alterou (os alterados ficam).
// A sugestão do automático é recalculada com a regra da empresa (o cache do servidor usa a padrão).
const sugerido = (a: TurnoClima, regra?: RegraPraticavel) =>
  regra ? praticavelPelaRegra(a.chuva, a.tempestade, regra) : a.praticavelSugerido;

export function aplicarAutomatico(
  atual: ClimaRdo,
  auto: DiaObservado,
  obtidoEm: string,
  regra?: RegraPraticavel,
): ClimaRdo {
  return {
    ...atual,
    automatico: auto,
    obtido_em: obtidoEm,
    turnos: atual.turnos.map((t) => {
      if (t.alterado) return t;
      const a = auto.turnos.find((x) => x.turno === t.turno);
      return a
        ? {
            turno: t.turno,
            condicao: a.codigo,
            chuva: a.chuva,
            praticavel: sugerido(a, regra),
            alterado: false,
          }
        : t;
    }),
  };
}

// Edição manual de um turno: marca como alterado se ficou diferente do automático.
export function editarTurno(
  atual: ClimaRdo,
  turno: Turno,
  campos: Partial<Omit<TurnoConfirmado, "turno" | "alterado">>,
  regra?: RegraPraticavel,
): ClimaRdo {
  return {
    ...atual,
    turnos: atual.turnos.map((t) => {
      if (t.turno !== turno) return t;
      const novo = { ...t, ...campos };
      const a = atual.automatico?.turnos.find((x) => x.turno === turno);
      const alterado =
        !a ||
        novo.condicao !== a.codigo ||
        novo.chuva !== a.chuva ||
        novo.praticavel !== sugerido(a, regra);
      return { ...novo, alterado };
    }),
  };
}

// Sugestão de praticável de um turno digitado à mão (mesma regra do automático).
export const sugerirPraticavel = (
  chuva: number | null,
  condicao: number | null,
  regra?: RegraPraticavel,
) => praticavelPelaRegra(chuva ?? 0, (condicao ?? 0) >= 95, regra);

export const diaImpraticavel = (c: ClimaRdo) => c.turnos.some((t) => !t.praticavel);
export const turnosImpraticaveis = (c: ClimaRdo) => c.turnos.filter((t) => !t.praticavel).length;

// ───────────── efetivo ─────────────

export interface LinhaEfetivo {
  origem: "propria" | "empreiteiro" | (string & {});
  empreiteiro_id: string | null;
  funcao: string;
  quantidade: number;
  horas: number | null;
}
export const FUNCOES = [
  "Pedreiro",
  "Servente",
  "Carpinteiro",
  "Armador",
  "Eletricista",
  "Encanador",
  "Pintor",
  "Gesseiro",
  "Azulejista",
  "Encarregado",
  "Mestre de obras",
  "Engenheiro",
  "Técnico de segurança",
  "Operador de máquina",
];

export function totaisEfetivo(linhas: LinhaEfetivo[], nomeEmpreiteiro: (id: string) => string) {
  const total = linhas.reduce((s, l) => s + l.quantidade, 0);
  const propria = linhas
    .filter((l) => l.origem === "propria")
    .reduce((s, l) => s + l.quantidade, 0);
  const porEmpreiteiro = new Map<string, number>();
  for (const l of linhas)
    if (l.origem === "empreiteiro" && l.empreiteiro_id)
      porEmpreiteiro.set(
        nomeEmpreiteiro(l.empreiteiro_id),
        (porEmpreiteiro.get(nomeEmpreiteiro(l.empreiteiro_id)) ?? 0) + l.quantidade,
      );
  const porFuncao = new Map<string, number>();
  for (const l of linhas) porFuncao.set(l.funcao, (porFuncao.get(l.funcao) ?? 0) + l.quantidade);
  const homensHora = linhas.reduce((s, l) => s + l.quantidade * (l.horas ?? 0), 0);
  return {
    total,
    propria,
    terceiros: total - propria,
    porEmpreiteiro: [...porEmpreiteiro.entries()],
    porFuncao: [...porFuncao.entries()],
    homensHora,
  };
}

// Copiar o efetivo do dia anterior (só os campos; ids novos ficam por conta do banco).
export const copiarEfetivo = (anterior: LinhaEfetivo[]): LinhaEfetivo[] =>
  anterior.map(({ origem, empreiteiro_id, funcao, quantidade, horas }) => ({
    origem,
    empreiteiro_id,
    funcao,
    quantidade,
    horas,
  }));

// ───────────── atividades do Last Planner ─────────────

export interface TarefaDoDia {
  id: string;
  nome: string;
  inicio: string;
  termino: string;
  executado: number;
  codigo_sequencia: string;
  local_id: string | null;
  empreiteiro_id: string | null;
  concluida_em: string | null;
}

// Previstas para o dia (início ≤ data ≤ término) e ainda não concluídas antes dele, na ordem do
// sequenciamento.
export const tarefasDoDia = <T extends TarefaDoDia>(tarefas: T[], data: string) =>
  tarefas
    .filter(
      (t) => t.inicio <= data && data <= t.termino && !(t.concluida_em && t.concluida_em < data),
    )
    .sort(
      compararPorSequencia(
        (t) => t.codigo_sequencia,
        (a, b) => a.inicio.localeCompare(b.inicio) || a.nome.localeCompare(b.nome, "pt-BR"),
      ),
    );

export interface AtividadeRdo {
  tarefa_id: string | null;
  executou: boolean;
  avanco_no_dia: number | null;
}

// Avanços a lançar ao fechar: atividade ligada a tarefa, executada e com avanço; o novo executado
// é o atual + o do dia (até 100).
export function avancosParaLancar(
  atividades: AtividadeRdo[],
  tarefas: Pick<TarefaDoDia, "id" | "nome" | "executado">[],
) {
  const porId = new Map(tarefas.map((t) => [t.id, t]));
  const somas = new Map<string, number>();
  for (const a of atividades)
    if (a.tarefa_id && a.executou && a.avanco_no_dia && a.avanco_no_dia > 0)
      somas.set(a.tarefa_id, (somas.get(a.tarefa_id) ?? 0) + a.avanco_no_dia);
  return [...somas.entries()]
    .filter(([id]) => porId.has(id))
    .map(([id, soma]) => {
      const t = porId.get(id)!;
      return {
        tarefa_id: id,
        nome: t.nome,
        antes: t.executado,
        depois: Math.min(100, Math.round(t.executado + soma)),
      };
    })
    .filter((x) => x.depois !== x.antes);
}

// ───────────── fechar ─────────────

export function faltaParaFechar(p: {
  clima: ClimaRdo;
  efetivo: number;
  justificativaSemEfetivo: string;
}): string[] {
  const f: string[] = [];
  if (!p.clima.confirmado) f.push("Confirme o clima dos turnos.");
  if (p.efetivo === 0 && p.justificativaSemEfetivo.trim().length < 5)
    f.push("Informe o efetivo ou justifique o dia sem efetivo.");
  return f;
}

// ───────────── calendário e cabeçalho ─────────────

export type EstadoDia = "sem_rdo" | "rascunho" | "fechado";
export const ROTULO_ESTADO_DIA: Record<EstadoDia, string> = {
  sem_rdo: "Sem RDO",
  rascunho: "Rascunho",
  fechado: "Fechado",
};

export function estadoDosDias(
  diarios: { data: string; status: string; clima: unknown }[],
): Map<string, { estado: EstadoDia; impraticavel: boolean; condicao: number | null }> {
  const m = new Map<
    string,
    { estado: EstadoDia; impraticavel: boolean; condicao: number | null }
  >();
  for (const d of diarios) {
    const c = lerClima(d.clima);
    const cond =
      c.turnos.find((t) => t.turno === "tarde")?.condicao ??
      c.turnos.find((t) => t.condicao !== null)?.condicao ??
      null;
    m.set(d.data, {
      estado: d.status === "fechado" ? "fechado" : "rascunho",
      impraticavel: diaImpraticavel(c),
      condicao: cond,
    });
  }
  return m;
}

const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
// Dias corridos desde o início da obra (o 1º dia conta como 1); null sem data de início.
export const diasCorridos = (inicioObra: string | null | undefined, data: string) =>
  inicioObra ? Math.round((utc(data) - utc(inicioObra)) / 86400000) + 1 : null;

const SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
export const diaDaSemana = (data: string) => SEMANA[new Date(utc(data)).getUTCDay()]!;

export const ROTULO_OCORRENCIA: Record<string, string> = {
  acidente: "Acidente",
  incidente: "Incidente",
  paralisacao: "Paralisação",
  visita: "Visita",
  entrega: "Entrega",
  fiscalizacao: "Fiscalização",
  outro: "Outro",
};
export const ROTULO_SITUACAO_EQUIP: Record<string, string> = {
  operando: "Operando",
  parado: "Parado",
  manutencao: "Em manutenção",
};
export const ROTULO_PAPEL_ASSINATURA: Record<string, string> = {
  responsavel: "Responsável técnico",
  encarregado: "Encarregado",
  fiscal: "Fiscal / cliente",
};
