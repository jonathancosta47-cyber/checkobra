// AT — Assistência Técnica (pós-obra): fluxo de status (o mesmo que o banco valida), rótulos,
// garantia (entrega + prazo do sistema), SLA (horas ou dias úteis), reincidência, filtros e
// sugestões iniciais de sistemas e prazos. Só lógica, sem tela e sem banco.
import { dataBr, diasEntre, somarDias } from "./last-planner";

export type StatusAt =
  | "aberto"
  | "triagem"
  | "visita_agendada"
  | "vistoriado"
  | "em_execucao"
  | "aguardando_aceite"
  | "concluido"
  | "cancelado"
  | "improcedente";
export type Prioridade = "urgente" | "alta" | "normal" | "baixa";
export type Canal = "telefone" | "whatsapp" | "email" | "presencial" | "app";
export type Relacao = "proprietario" | "morador" | "sindico" | "administradora" | "outro";
export type Parecer = "procedente" | "improcedente" | "parcial";
export type Causa =
  "execucao" | "projeto" | "material" | "mau_uso" | "falta_manutencao" | "desgaste" | "outro";
export type SituacaoGarantia = "dentro" | "fora" | "a_verificar";
export type UnidadeSla = "horas" | "dias_uteis";
export type FaseFoto = "antes" | "durante" | "depois";

export const ROTULO_STATUS_AT: Record<StatusAt, string> = {
  aberto: "Aberto",
  triagem: "Em triagem",
  visita_agendada: "Visita agendada",
  vistoriado: "Vistoriado",
  em_execucao: "Em execução",
  aguardando_aceite: "Aguardando aceite",
  concluido: "Concluído",
  cancelado: "Cancelado",
  improcedente: "Improcedente",
};
export const TOM_STATUS_AT: Record<StatusAt, "aberta" | "andamento" | "nc" | "ok"> = {
  aberto: "aberta",
  triagem: "aberta",
  visita_agendada: "andamento",
  vistoriado: "andamento",
  em_execucao: "andamento",
  aguardando_aceite: "andamento",
  concluido: "ok",
  cancelado: "andamento",
  improcedente: "nc",
};
export const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  urgente: "Urgente",
  alta: "Alta",
  normal: "Normal",
  baixa: "Baixa",
};
export const PRIORIDADES: Prioridade[] = ["urgente", "alta", "normal", "baixa"];
export const ROTULO_CANAL: Record<Canal, string> = {
  telefone: "Telefone",
  whatsapp: "WhatsApp",
  email: "E-mail",
  presencial: "Presencial",
  app: "App",
};
export const ROTULO_RELACAO: Record<Relacao, string> = {
  proprietario: "Proprietário",
  morador: "Morador",
  sindico: "Síndico",
  administradora: "Administradora",
  outro: "Outro",
};
export const ROTULO_PARECER: Record<Parecer, string> = {
  procedente: "Procedente",
  improcedente: "Improcedente",
  parcial: "Parcialmente procedente",
};
export const ROTULO_CAUSA: Record<Causa, string> = {
  execucao: "Falha de execução",
  projeto: "Falha de projeto",
  material: "Defeito de material",
  mau_uso: "Mau uso",
  falta_manutencao: "Falta de manutenção",
  desgaste: "Desgaste natural",
  outro: "Outra",
};
export const ROTULO_FASE: Record<FaseFoto, string> = {
  antes: "Antes",
  durante: "Durante",
  depois: "Depois",
};

export const ENCERRADOS: StatusAt[] = ["concluido", "cancelado", "improcedente"];
export const encerrado = (s: StatusAt) => ENCERRADOS.includes(s);

// ───────────── fluxo (igual a public.at_transicao_valida) ─────────────

const FLUXO: Record<StatusAt, StatusAt[]> = {
  aberto: ["triagem", "cancelado"],
  triagem: ["visita_agendada", "vistoriado", "improcedente", "cancelado"],
  visita_agendada: ["vistoriado", "cancelado"],
  vistoriado: ["em_execucao", "improcedente", "cancelado"],
  em_execucao: ["aguardando_aceite", "cancelado"],
  aguardando_aceite: ["concluido", "em_execucao"],
  concluido: [],
  cancelado: [],
  improcedente: [],
};
export const proximosStatus = (s: StatusAt) => FLUXO[s];
export const podeIr = (de: StatusAt, para: StatusAt) => FLUXO[de].includes(para);

// Rótulo do botão que leva a cada passo (o "voltar à execução" só sai do aguardando aceite).
export function rotuloAcao(de: StatusAt, para: StatusAt) {
  if (de === "aguardando_aceite" && para === "em_execucao") return "Aceite recusado: refazer";
  return {
    aberto: "Reabrir",
    triagem: "Fazer triagem",
    visita_agendada: "Agendar visita",
    vistoriado: "Registrar vistoria",
    em_execucao: "Iniciar execução",
    aguardando_aceite: "Enviar para aceite",
    concluido: "Concluir",
    cancelado: "Cancelar chamado",
    improcedente: "Encerrar como improcedente",
  }[para];
}

export interface CamposPasso {
  visita_agendada_para?: string | null;
  parecer?: Parecer | null;
  justificativa?: string | null;
  aceite_assinatura?: string | null;
}

// O que falta para dar o passo (as mesmas exigências do banco), em texto para a tela.
export function faltaParaIr(de: StatusAt, para: StatusAt, c: CamposPasso): string[] {
  if (!podeIr(de, para))
    return [`Não dá para ir de "${ROTULO_STATUS_AT[de]}" para "${ROTULO_STATUS_AT[para]}".`];
  const f: string[] = [];
  if (para === "visita_agendada" && !c.visita_agendada_para) f.push("Informe a data da visita.");
  if (para === "vistoriado" && !c.parecer) f.push("Registre o parecer da vistoria.");
  if (para === "em_execucao" && c.parecer !== "procedente" && c.parecer !== "parcial")
    f.push("Só chamado procedente (ou parcial) vai para execução.");
  if (
    (para === "cancelado" || para === "improcedente") &&
    (c.justificativa ?? "").trim().length < 5
  )
    f.push("Escreva a justificativa (ao menos 5 letras).");
  if (para === "concluido" && !c.aceite_assinatura)
    f.push("Colete a assinatura do cliente no aceite.");
  return f;
}

// ───────────── garantia ─────────────

// Soma anos (e meses, para prazos fracionados como 1,5 ano) a uma data AAAA-MM-DD; 29/02 vira 28/02.
export function somarAnos(data: string, anos: number) {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  const meses = Math.round(anos * 12);
  const alvoMes = m - 1 + meses;
  const ano = a + Math.floor(alvoMes / 12);
  const mes = ((alvoMes % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const dia = Math.min(d, ultimo);
  return `${ano}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function calcularGarantia(
  entrega: string | null | undefined,
  prazoAnos: number | null | undefined,
  hoje: string,
): { situacao: SituacaoGarantia; ate: string | null; texto: string } {
  if (!entrega || !prazoAnos)
    return {
      situacao: "a_verificar",
      ate: null,
      texto: !entrega
        ? "Garantia a verificar: informe a data de entrega"
        : "Garantia a verificar: escolha o sistema",
    };
  const ate = somarAnos(entrega, prazoAnos);
  return hoje <= ate
    ? { situacao: "dentro", ate, texto: `Dentro da garantia até ${dataBr(ate)}` }
    : { situacao: "fora", ate, texto: `Fora da garantia (venceu em ${dataBr(ate)})` };
}

// ───────────── SLA ─────────────

export interface RegraSla {
  prioridade: Prioridade;
  atendimento_valor: number;
  atendimento_unidade: UnidadeSla;
  solucao_valor: number;
  solucao_unidade: UnidadeSla;
}

// ───────────── feriados (para os dias úteis) ─────────────

const iso = (a: number, m: number, d: number) =>
  `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano).
export function pascoa(ano: number) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(ano, mes, dia);
}

// Feriados nacionais (Lei 662/1949 e alterações; Consciência Negra desde 2024) e a Sexta-feira
// Santa. Pontos facultativos (Carnaval, Corpus Christi) ficam de fora: a empresa cadastra se quiser.
export function feriadosNacionais(ano: number): { data: string; nome: string }[] {
  const fixos: [number, number, string][] = [
    [1, 1, "Confraternização Universal"],
    [4, 21, "Tiradentes"],
    [5, 1, "Dia do Trabalho"],
    [9, 7, "Independência do Brasil"],
    [10, 12, "Nossa Senhora Aparecida"],
    [11, 2, "Finados"],
    [11, 15, "Proclamação da República"],
    ...(ano >= 2024
      ? ([[11, 20, "Dia Nacional de Zumbi e da Consciência Negra"]] as [number, number, string][])
      : []),
    [12, 25, "Natal"],
  ];
  return [
    ...fixos.map(([m, d, nome]) => ({ data: iso(ano, m, d), nome })),
    { data: somarDias(pascoa(ano), -2), nome: "Sexta-feira Santa" },
  ].sort((a, b) => a.data.localeCompare(b.data));
}

const SEM_FERIADOS: ReadonlySet<string> = new Set();

// Prazo a partir de um instante: horas corridas, ou dias úteis (seg a sex, fora os feriados)
// contados a partir do dia seguinte, até o fim do dia (23:59:59 local).
export function prazoSla(
  inicio: string,
  valor: number,
  unidade: UnidadeSla,
  feriados: ReadonlySet<string> = SEM_FERIADOS,
): Date {
  const d = new Date(inicio);
  if (unidade === "horas") return new Date(d.getTime() + valor * 3600_000);
  const r = new Date(d);
  let faltam = valor;
  while (faltam > 0) {
    r.setDate(r.getDate() + 1);
    const dia = r.getDay();
    if (
      dia !== 0 &&
      dia !== 6 &&
      !feriados.has(iso(r.getFullYear(), r.getMonth() + 1, r.getDate()))
    )
      faltam--;
  }
  r.setHours(23, 59, 59, 999);
  return r;
}

export type SeloSla = "no_prazo" | "vence_hoje" | "vencido";
export const ROTULO_SELO_SLA: Record<SeloSla, string> = {
  no_prazo: "No prazo",
  vence_hoje: "Vence hoje",
  vencido: "SLA vencido",
};

const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export interface ChamadoSla {
  status: StatusAt;
  prioridade: Prioridade;
  aberto_em: string;
  triagem_em: string | null;
}

// Prazo que está correndo: 1º atendimento (até a triagem) e, depois, solução. Encerrado: nenhum.
export function prazoAtual(
  c: ChamadoSla,
  regras: RegraSla[],
  feriados: ReadonlySet<string> = SEM_FERIADOS,
): { tipo: "atendimento" | "solucao"; ate: Date } | null {
  if (encerrado(c.status)) return null;
  const r = regras.find((x) => x.prioridade === c.prioridade);
  if (!r) return null;
  return c.status === "aberto"
    ? {
        tipo: "atendimento",
        ate: prazoSla(c.aberto_em, r.atendimento_valor, r.atendimento_unidade, feriados),
      }
    : {
        tipo: "solucao",
        ate: prazoSla(c.aberto_em, r.solucao_valor, r.solucao_unidade, feriados),
      };
}

export function seloSla(
  c: ChamadoSla,
  regras: RegraSla[],
  agora = new Date(),
  feriados: ReadonlySet<string> = SEM_FERIADOS,
): SeloSla | null {
  const p = prazoAtual(c, regras, feriados);
  if (!p) return null;
  if (agora > p.ate) return "vencido";
  return mesmoDia(agora, p.ate) ? "vence_hoje" : "no_prazo";
}

// Dias corridos desde a abertura (até o encerramento, se encerrado).
export function diasEmAberto(
  c: { aberto_em: string; concluido_em?: string | null; encerrado_em?: string | null },
  agora = new Date(),
) {
  const fim = c.concluido_em ?? c.encerrado_em ?? agora.toISOString();
  const local = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  return Math.max(0, diasEntre(local(c.aberto_em), local(fim)));
}

// ───────────── reincidência ─────────────

export interface ChamadoBase {
  id: string;
  local_id: string;
  sistema_nome: string;
  status: StatusAt;
  aberto_em: string;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Chamados anteriores da mesma unidade (mais recentes primeiro) e os do mesmo sistema.
export function anterioresDaUnidade<T extends ChamadoBase>(
  todos: T[],
  localId: string,
  sistema: string,
  excetoId?: string,
) {
  const mesmos = todos
    .filter((c) => c.local_id === localId && c.id !== excetoId)
    .sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
  const s = normalizar(sistema);
  return {
    todos: mesmos,
    mesmoSistema: s ? mesmos.filter((c) => normalizar(c.sistema_nome) === s) : [],
  };
}

// ───────────── filtros da lista ─────────────

export interface FiltrosAt {
  q?: string;
  status?: StatusAt | "abertos" | "todos";
  prioridade?: Prioridade | "todas";
  sistema?: string;
  localId?: string;
  slaVencido?: boolean;
  minhas?: string | null; // id do usuário
}

export interface ChamadoLista extends ChamadoBase, ChamadoSla {
  numero: number;
  descricao: string;
  solicitante_nome: string;
  local_nome: string;
  responsavel_id: string | null;
  criado_por: string | null;
}

export function filtrarChamados<T extends ChamadoLista>(
  lista: T[],
  f: FiltrosAt,
  regras: RegraSla[],
  agora = new Date(),
  feriados: ReadonlySet<string> = SEM_FERIADOS,
) {
  const q = f.q ? normalizar(f.q) : "";
  return lista.filter(
    (c) =>
      (!f.status ||
        f.status === "todos" ||
        (f.status === "abertos" ? !encerrado(c.status) : c.status === f.status)) &&
      (!f.prioridade || f.prioridade === "todas" || c.prioridade === f.prioridade) &&
      (!f.sistema || c.sistema_nome === f.sistema) &&
      (!f.localId || c.local_id === f.localId) &&
      (!f.slaVencido || seloSla(c, regras, agora, feriados) === "vencido") &&
      (!f.minhas || c.responsavel_id === f.minhas || c.criado_por === f.minhas) &&
      (!q ||
        normalizar(
          `${c.numero} ${c.descricao} ${c.solicitante_nome} ${c.local_nome} ${c.sistema_nome}`,
        ).includes(q)),
  );
}

export const numeroAt = (n: number) => `AT #${String(n).padStart(4, "0")}`;

// ───────────── sugestões iniciais (a empresa revisa) ─────────────

// Valores de partida inspirados nas tabelas de prazos de garantia da ABNT NBR 17170 e no Anexo D da
// NBR 15575. NÃO são prazos legais: cada empresa revisa e ajusta na configuração.
export const SISTEMAS_SUGERIDOS: { nome: string; prazoAnos: number; codigos: string[] }[] = [
  {
    nome: "Estrutura e fundações",
    prazoAnos: 5,
    codigos: ["inf.fund-superficiais", "ap.estrutura"],
  },
  {
    nome: "Impermeabilização",
    prazoAnos: 5,
    codigos: [
      "ap.imperm-umida",
      "acd.imperm",
      "cob.imperm",
      "gar.imperm-cisternas",
      "fac.imperm-esquadrias",
    ],
  },
  {
    nome: "Vedações (alvenaria e drywall)",
    prazoAnos: 5,
    codigos: ["ap.alvenaria", "ap.drywall-chapa", "ap.encunhamento"],
  },
  {
    nome: "Instalações hidráulicas e de gás (tubulações)",
    prazoAnos: 3,
    codigos: [
      "ap.prumada-hid",
      "ap.distrib-hid-parede",
      "ap.distrib-hidross-teto",
      "ap.gas",
      "ap.ralos",
    ],
  },
  { nome: "Metais, louças e registros", prazoAnos: 1, codigos: ["ap.metais", "ap.loucas"] },
  {
    nome: "Instalações elétricas (fiação e quadros)",
    prazoAnos: 3,
    codigos: ["ap.fiacao", "ap.quadros", "ap.infra-eletrica-alv"],
  },
  {
    nome: "Tomadas, interruptores e luminárias",
    prazoAnos: 1,
    codigos: ["ap.acab-eletricos", "ap.luminarias"],
  },
  {
    nome: "Revestimentos cerâmicos e rejuntes",
    prazoAnos: 2,
    codigos: ["ap.ceramica", "acd.porcelanato", "hall.porcelanato"],
  },
  {
    nome: "Revestimentos de argamassa e gesso",
    prazoAnos: 2,
    codigos: ["ap.emboco-int", "ap.forro-gesso", "ap.contrapiso-seco"],
  },
  {
    nome: "Esquadrias de alumínio",
    prazoAnos: 2,
    codigos: ["ap.esquadrias-aluminio", "ap.contramarco"],
  },
  { nome: "Portas e esquadrias de madeira", prazoAnos: 1, codigos: ["ap.esquadrias-madeira"] },
  {
    nome: "Pintura interna",
    prazoAnos: 2,
    codigos: ["ap.massa-pintura-1", "ap.pintura-2", "hall.pintura"],
  },
  {
    nome: "Fachada (revestimento e pintura externa)",
    prazoAnos: 3,
    codigos: ["fac.chapisco-emboco", "fac.textura", "fac.porcelanato", "fac.pu-juntas"],
  },
  { nome: "Cobertura e telhado", prazoAnos: 3, codigos: ["cob.cobertura", "cob.calhas"] },
  {
    nome: "Equipamentos (elevadores, bombas, portões)",
    prazoAnos: 1,
    codigos: ["elev.liberacao", "gar.bombas", "gar.gerador"],
  },
  {
    nome: "Áreas comuns e paisagismo",
    prazoAnos: 1,
    codigos: ["flor.plantio", "ext.grama", "acd.soleiras"],
  },
];

export const SLA_SUGERIDO: RegraSla[] = [
  {
    prioridade: "urgente",
    atendimento_valor: 4,
    atendimento_unidade: "horas",
    solucao_valor: 2,
    solucao_unidade: "dias_uteis",
  },
  {
    prioridade: "alta",
    atendimento_valor: 24,
    atendimento_unidade: "horas",
    solucao_valor: 7,
    solucao_unidade: "dias_uteis",
  },
  {
    prioridade: "normal",
    atendimento_valor: 2,
    atendimento_unidade: "dias_uteis",
    solucao_valor: 15,
    solucao_unidade: "dias_uteis",
  },
  {
    prioridade: "baixa",
    atendimento_valor: 5,
    atendimento_unidade: "dias_uteis",
    solucao_valor: 30,
    solucao_unidade: "dias_uteis",
  },
];

export const rotuloPrazo = (valor: number, unidade: UnidadeSla) =>
  unidade === "horas"
    ? `${valor} ${valor === 1 ? "hora" : "horas"}`
    : `${valor} ${valor === 1 ? "dia útil" : "dias úteis"}`;

// ───────────── progresso e rastreabilidade ─────────────

const PASSOS: StatusAt[] = [
  "aberto",
  "triagem",
  "visita_agendada",
  "vistoriado",
  "em_execucao",
  "aguardando_aceite",
  "concluido",
];
// Barra de progresso do card: posição no caminho até o aceite (encerrado = 100).
export function progressoAt(s: StatusAt) {
  if (encerrado(s)) return 100;
  return Math.round((PASSOS.indexOf(s) / (PASSOS.length - 1)) * 100);
}

// Registros (FVS ou tarefas) ligados às atividades do chamado: a atividade escolhida ou, sem ela,
// as atividades do sistema. Sem nenhuma atividade, mostra todos os do local.
export function ligadosAsAtividades<T>(
  itens: T[],
  codigosDe: (i: T) => string[],
  codigos: string[],
) {
  const alvo = new Set(codigos.filter(Boolean));
  if (!alvo.size) return { ligados: itens, filtrado: false };
  return { ligados: itens.filter((i) => codigosDe(i).some((c) => alvo.has(c))), filtrado: true };
}

// ───────────── agenda de visitas ─────────────

// Visitas agendadas (chamados em "visita agendada") por dia, a partir de "inicio" (AAAA-MM-DD),
// na hora local; com "tecnico", só as dele ("" = sem responsável).
export function visitasDaSemana<
  T extends {
    status: StatusAt;
    visita_agendada_para: string | null;
    responsavel_id: string | null;
  },
>(chamados: T[], inicio: string, dias = 7, tecnico: string | null = null) {
  const diaLocal = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const visitas = chamados
    .filter(
      (c) =>
        c.status === "visita_agendada" &&
        c.visita_agendada_para &&
        (tecnico === null || (c.responsavel_id ?? "") === tecnico),
    )
    .sort((a, b) => a.visita_agendada_para!.localeCompare(b.visita_agendada_para!));
  return Array.from({ length: dias }, (_, k) => {
    const dia = somarDias(inicio, k);
    return { dia, visitas: visitas.filter((c) => diaLocal(c.visita_agendada_para!) === dia) };
  });
}

// ───────────── prazo e data de entrega efetivos ─────────────

// Prazo do sistema neste empreendimento: o ajuste do empreendimento, se houver; senão, o da empresa.
export function prazoDoSistema(
  sistema: { id: string; prazo_anos: number | string } | null,
  ajustes: { sistema_id: string; prazo_anos: number | string }[],
): number | null {
  if (!sistema) return null;
  const a = ajustes.find((x) => x.sistema_id === sistema.id);
  return Number(a ? a.prazo_anos : sistema.prazo_anos);
}

// Data de entrega para a garantia: unidade → vistoria de entrega (senão, informada); área comum →
// data de entrega das áreas comuns do empreendimento (senão, informada).
export function entregaParaGarantia(p: {
  tipoLocal: string;
  vistoria: string | null;
  areasComuns: string | null;
  manual: string;
}): { data: string | null; origem: "vistoria" | "empreendimento" | "manual" | null } {
  if (p.tipoLocal === "area_comum" && p.areasComuns)
    return { data: p.areasComuns, origem: "empreendimento" };
  if (p.tipoLocal !== "area_comum" && p.vistoria) return { data: p.vistoria, origem: "vistoria" };
  return p.manual ? { data: p.manual, origem: "manual" } : { data: null, origem: null };
}

// ───────────── portal: etapas que o cliente acompanha ─────────────

export function etapasDoCliente(c: {
  status: string;
  aberto_em: string;
  triagem_em: string | null;
  visita_agendada_para: string | null;
  vistoriado_em: string | null;
  execucao_inicio: string | null;
  concluido_em: string | null;
}) {
  const lista = [
    { rotulo: "Chamado recebido", em: c.aberto_em },
    { rotulo: "Análise da equipe", em: c.triagem_em },
    { rotulo: "Vistoria técnica", em: c.vistoriado_em },
    { rotulo: "Reparo", em: c.execucao_inicio },
    {
      rotulo: c.status === "aguardando_aceite" ? "Aguardando seu aceite" : "Concluído",
      em: c.concluido_em,
    },
  ];
  const atual = lista.findIndex((e) => !e.em);
  return lista.map((e, k) => ({ rotulo: e.rotulo, em: e.em, feita: !!e.em, atual: k === atual }));
}
