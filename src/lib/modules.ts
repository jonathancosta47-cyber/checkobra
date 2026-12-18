// Regras dos 3 módulos (AT — Assistência Técnica, Vistorias de entrega, FVS) e da área de Relatórios.
// Só lógica, sem tela e sem acesso a banco: fácil de testar e de reaproveitar.
import { pendingCount, type Delivery } from "./delivery";
import { numeroFvs, progresso, type InspecaoResumo } from "./fvs-db";
import { encerrado, numeroAt, progressoAt, ROTULO_STATUS_AT, type StatusAt } from "./assistencia";

export type Modulo = "at" | "vistorias" | "fvs";

export const MODULOS: Record<
  Modulo,
  { nome: string; nomeCurto: string; lista: string; novo: string; novoRotulo: string }
> = {
  at: {
    nome: "Assistência Técnica",
    nomeCurto: "AT",
    lista: "/at",
    novo: "/at/novo",
    novoRotulo: "Novo chamado",
  },
  vistorias: {
    nome: "Vistorias de entrega",
    nomeCurto: "Vistorias",
    lista: "/vistorias",
    novo: "/vistorias/nova",
    novoRotulo: "Nova vistoria",
  },
  fvs: { nome: "FVS", nomeCurto: "FVS", lista: "/fvs", novo: "/fvs/nova", novoRotulo: "Nova FVS" },
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const contem = (texto: string, q: string) => semAcento(texto).includes(semAcento(q.trim()));

// ───────────── módulo atual e botão "+" ─────────────

export function moduloDaRota(pathname: string): Modulo | null {
  pathname = pathname.replace(/\/+$/, "") || "/";
  for (const m of ["at", "vistorias", "fvs"] as const) {
    const base = MODULOS[m].lista;
    if (pathname === base || pathname.startsWith(base + "/")) return m;
  }
  return null;
}

// Last Planner (planejamento de curto prazo): fica fora dos 3 módulos de registros.
export const PLANEJAMENTO = {
  nome: "Prazo",
  descricao: "Last Planner",
  lista: "/planejamento",
  novo: "/planejamento/nova",
  novoRotulo: "Nova tarefa",
} as const;
export const emPlanejamento = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === PLANEJAMENTO.lista || p.startsWith(PLANEJAMENTO.lista + "/");
};

// Gestão à Vista (matriz atividades × pavimentos do cronograma, modo TV): card na Início e atalho
// no Prazo; fica fora da barra de baixo.
export const GESTAO_VISTA = {
  nome: "Gestão à Vista",
  lista: "/gestao-vista",
  descricao: "Atividades × pavimentos do cronograma",
  modulo: "gestao_vista",
} as const;
export const emGestaoVista = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === GESTAO_VISTA.lista || p.startsWith(GESTAO_VISTA.lista + "/");
};

// Orçamento e Medições (só admin e engenheiro): também fora dos 3 módulos de registros.
export const ORCAMENTO = {
  nome: "Custo",
  descricao: "Orçamento e Medições",
  lista: "/orcamento",
  novo: "/orcamento/novo",
  novoRotulo: "Novo orçamento",
} as const;
export const CONTRATO = {
  novo: "/orcamento/contratos/novo",
  novoRotulo: "Novo contrato",
} as const;
export const emContratos = (pathname: string) => pathname.startsWith("/orcamento/contratos");
// Diário de Obra (RDO): o + dentro do Diário abre o RDO de hoje ("hoje" vira a data na tela).
export const DIARIO = {
  lista: "/diario",
  novo: "/diario/hoje",
  novoRotulo: "RDO de hoje",
} as const;
export const emDiario = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === DIARIO.lista || p.startsWith(DIARIO.lista + "/");
};
// Gestão de Projetos (quadros Kanban, apontamentos e revisões): fica no início e no menu do "+"
// (a barra de baixo já está cheia).
export const PROJETOS = {
  nome: "Projetos",
  lista: "/projetos",
  descricao: "Quadros Kanban, modelos BIM, revisões e disciplinas",
} as const;
export const emProjetos = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === PROJETOS.lista || p.startsWith(PROJETOS.lista + "/");
};
// Agenda e Tarefas (Kanban da equipe, agenda, pendências, reuniões e atas): início, sino e "+".
export const TAREFAS = {
  nome: "Agenda e Tarefas",
  lista: "/tarefas",
  descricao: "Tarefas da equipe, agenda, pendências e reuniões",
} as const;
export const emTarefas = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === TAREFAS.lista || p.startsWith(TAREFAS.lista + "/");
};
// Gestão de Suprimentos (demandas de compra, lead time e pedidos): início e menu do "+".
export const SUPRIMENTOS = {
  nome: "Gestão de Suprimentos",
  lista: "/suprimentos",
  descricao: "Demandas de compra, lead time e pedidos",
} as const;
export const emSuprimentos = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === SUPRIMENTOS.lista || p.startsWith(SUPRIMENTOS.lista + "/");
};
export const emOrcamento = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === ORCAMENTO.lista || p.startsWith(ORCAMENTO.lista + "/");
};

// Barra inferior: itens que a pessoa vê (o inspetor não vê os "só gerência") e a grade
// (colunas iguais dos dois lados + o "+" de largura fixa no meio), pela quantidade real de itens.
// Com `liberado`, some o item cujo módulo não faz parte do plano.
export function itensDaBarra<T extends { soGerencia?: boolean; modulos?: string[] }>(
  esquerda: T[],
  direita: T[],
  podeGerenciar: boolean,
  liberado: (modulo: string) => boolean = () => true,
) {
  const filtrar = (l: T[]) =>
    l.filter(
      (i) => (!i.soGerencia || podeGerenciar) && (!i.modulos || i.modulos.some((m) => liberado(m))),
    );
  const e = filtrar(esquerda);
  const d = filtrar(direita);
  return {
    esquerda: e,
    direita: d,
    colunas: `repeat(${e.length},minmax(0,1fr)) 4.5rem repeat(${d.length},minmax(0,1fr))`,
  };
}

// Abas do módulo Orçamento e Medições. Para ligar Medições ou Pagamentos depois, troque
// "pronta" para true (e crie a aba na página).
export type AbaOrcamento = "orcamento" | "contratos" | "medicoes" | "pagamentos";
export const ABAS_ORCAMENTO: { v: AbaOrcamento; l: string; pronta: boolean; descricao: string }[] =
  [
    {
      v: "orcamento",
      l: "Orçamento",
      pronta: true,
      descricao: "Planilha, resumo por etapa, curva ABC e físico-financeiro.",
    },
    {
      v: "contratos",
      l: "Contratos",
      pronta: true,
      descricao: "Contratos de empreiteiros sobre os itens do orçamento aprovado, com aditivos.",
    },
    {
      v: "medicoes",
      l: "Medições",
      pronta: true,
      descricao:
        "Boletins de medição dos empreiteiros sobre os itens do orçamento aprovado: quantidade medida, saldo, retenção e aprovação.",
    },
    {
      v: "pagamentos",
      l: "Pagamentos",
      pronta: true,
      descricao:
        "Programação dos pagamentos das medições aprovadas: vencimentos, fluxo de caixa por semana e mês e previsto x realizado.",
    },
  ];

// Qualidade (Vistorias + FVS): o "+" abre o menu curto "Nova vistoria" / "Nova FVS".
export const QUALIDADE = { lista: "/qualidade", nome: "Qualidade" } as const;
export const emQualidade = (pathname: string) => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === QUALIDADE.lista || p.startsWith(QUALIDADE.lista + "/");
};

// Pendências do ícone Qualidade: vistorias com pendência + FVS com NC (dos módulos liberados).
export const pendenciasQualidade = (
  vistorias: Delivery[],
  fvs: InspecaoResumo[],
  liberado: (modulo: string) => boolean = () => true,
) =>
  (liberado("vistorias") ? vistorias.filter(vistoriaPendente).length : 0) +
  (liberado("fvs") ? fvs.filter(fvsPendente).length : 0);

// Para onde o "+" leva; null = abrir o menu de escolha (Início e Configurações).
export const destinoDoMais = (pathname: string) => {
  const m = moduloDaRota(pathname);
  if (m) return MODULOS[m].novo;
  if (emPlanejamento(pathname)) return PLANEJAMENTO.novo;
  if (emDiario(pathname)) return DIARIO.novo;
  if (emContratos(pathname)) return CONTRATO.novo;
  return emOrcamento(pathname) ? ORCAMENTO.novo : null;
};

// ───────────── pendências e progresso ─────────────

export const ncDaFvs = (f: InspecaoResumo) => f.nc;

// Chamado da AT no formato que a Início, Relatórios e o empreendimento usam.
export interface ChamadoRegistro {
  id: string;
  numero: number;
  status: StatusAt;
  solicitante_nome: string;
  sistema_nome: string;
  local_nome: string;
  aberto_em: string;
}

export const atPendente = (c: Pick<ChamadoRegistro, "status">) => !encerrado(c.status);
export const vistoriaPendente = (d: Delivery) => pendingCount(d) > 0;
export const fvsPendente = (f: InspecaoResumo) => f.nc > 0;

const pct = (feitos: number, total: number) => (total ? Math.round((feitos / total) * 100) : 0);

export const progressoChamado = (c: Pick<ChamadoRegistro, "status">) => progressoAt(c.status);
export function progressoVistoria(d: Delivery) {
  const itens = d.rooms.flatMap((r) => r.items);
  return pct(itens.filter((i) => i.result !== null).length, itens.length);
}
export const progressoFvs = (f: InspecaoResumo) => progresso(f);

// ───────────── obras (para filtros) ─────────────

export const obraDoChamado = (c: Pick<ChamadoRegistro, "local_nome">) => c.local_nome.trim();
export const obraDaVistoria = (d: Delivery) => d.unit.development.trim();
export const obraDaFvs = (f: InspecaoResumo) => f.obra.trim();

const unicas = (xs: string[]) =>
  [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
export const obrasDasVistorias = (ds: Delivery[]) => unicas(ds.map(obraDaVistoria));
export const obrasDasFvs = (fs: InspecaoResumo[]) => unicas(fs.map(obraDaFvs));
export const modelosDasFvs = (fs: InspecaoResumo[]) => unicas(fs.map((f) => f.modelo));

// ───────────── filtros de cada módulo ─────────────

export type FiltroPendencia = "todas" | "com" | "sem";
export function filtrarVistorias(
  list: Delivery[],
  f: { q?: string; pendencia?: FiltroPendencia; obra?: string },
) {
  return list.filter(
    (d) =>
      (!f.pendencia ||
        f.pendencia === "todas" ||
        (f.pendencia === "com") === vistoriaPendente(d)) &&
      (!f.obra || obraDaVistoria(d) === f.obra) &&
      (!f.q ||
        contem(`${d.unit.development} ${d.unit.tower} ${d.unit.apartment} ${d.unit.buyer}`, f.q)),
  );
}

export type FiltroStatusFvs = "todas" | "rascunho" | "concluida";
export function filtrarFvs(
  list: InspecaoResumo[],
  f: { q?: string; nc?: FiltroPendencia; obra?: string; modelo?: string; status?: FiltroStatusFvs },
) {
  return list.filter(
    (i) =>
      (!f.nc || f.nc === "todas" || (f.nc === "com") === fvsPendente(i)) &&
      (!f.status || f.status === "todas" || i.status === f.status) &&
      (!f.obra || obraDaFvs(i) === f.obra) &&
      (!f.modelo || i.modelo === f.modelo) &&
      (!f.q || contem(`${i.numero} ${i.modelo} ${i.obra} ${i.local}`, f.q)),
  );
}

// ───────────── visão geral: Início e Relatórios ─────────────

export interface Registro {
  modulo: Modulo;
  id: string;
  titulo: string;
  detalhe: string;
  obra: string;
  data: string; // ISO
  pendente: boolean;
  situacao: string;
  pdfPath?: string | null; // PDF oficial salvo (FVS concluída)
}

export function registros(
  chamados: ChamadoRegistro[],
  vistorias: Delivery[],
  fvs: InspecaoResumo[],
): Registro[] {
  return [
    ...chamados.map((c) => ({
      modulo: "at" as const,
      id: c.id,
      titulo: `${numeroAt(c.numero)} · ${c.solicitante_nome || "Sem solicitante"}`,
      detalhe: [c.local_nome, c.sistema_nome].filter(Boolean).join(" · ") || "—",
      obra: obraDoChamado(c),
      data: c.aberto_em,
      pendente: atPendente(c),
      situacao: ROTULO_STATUS_AT[c.status],
    })),
    ...vistorias.map((d) => ({
      modulo: "vistorias" as const,
      id: d.id,
      titulo: `${d.unit.development || "Empreendimento"} · Apto ${d.unit.apartment || "—"}`,
      detalhe: [d.unit.tower, d.unit.buyer].filter(Boolean).join(" · ") || "—",
      obra: obraDaVistoria(d),
      data: d.createdAt,
      pendente: vistoriaPendente(d),
      situacao: d.result || (pendingCount(d) ? `${pendingCount(d)} pendências` : "Em vistoria"),
    })),
    ...fvs.map((i) => ({
      modulo: "fvs" as const,
      id: i.id,
      titulo: `${numeroFvs(i.numero)} · ${i.modelo || "Sem modelo"}`,
      detalhe: [i.obra, i.local].filter(Boolean).join(" · ") || "—",
      obra: obraDaFvs(i),
      data: i.criadaEm,
      pendente: fvsPendente(i),
      situacao: i.nc ? `${i.nc} NC` : i.status === "rascunho" ? "Em andamento" : "Conforme",
      pdfPath: i.pdfPath,
    })),
  ];
}

const maisRecentes = (a: Registro, b: Registro) => b.data.localeCompare(a.data);
export const atividadesRecentes = (todos: Registro[], n = 5) =>
  [...todos].sort(maisRecentes).slice(0, n);

export const contarPendencias = (todos: Registro[]): Record<Modulo, number> => ({
  at: todos.filter((r) => r.modulo === "at" && r.pendente).length,
  vistorias: todos.filter((r) => r.modulo === "vistorias" && r.pendente).length,
  fvs: todos.filter((r) => r.modulo === "fvs" && r.pendente).length,
});

// Data local (AAAA-MM-DD) de um ISO, para o filtro de período.
export function dataLocal(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function filtrarRelatorios(
  todos: Registro[],
  f: { modulo?: Modulo | "todos"; obra?: string; de?: string; ate?: string },
) {
  return todos
    .filter((r) => {
      const dia = dataLocal(r.data);
      return (
        (!f.modulo || f.modulo === "todos" || r.modulo === f.modulo) &&
        (!f.obra || contem(r.obra, f.obra)) &&
        (!f.de || dia >= f.de) &&
        (!f.ate || dia <= f.ate)
      );
    })
    .sort(maisRecentes);
}
