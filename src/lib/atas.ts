// Reuniões e atas: regras puras. Modelos de reunião (pauta padrão e o que puxar sozinho), assuntos
// automáticos (tarefas atrasadas, restrições e atrasos do Prazo, pendências marcadas para a
// reunião), presença, itens de ação → tarefas e o fluxo rascunho → revisão → aprovada.
import { somarDias } from "./last-planner";
import { diasDeAtraso, type Agora, type TarefaBase, statusTarefa } from "./tarefas";

export type ModeloReuniao = "obra_semanal" | "projetistas" | "cliente" | "seguranca";
export interface DefModelo {
  v: ModeloReuniao;
  l: string;
  titulo: string;
  pauta: string[];
  puxa: { tarefas: boolean; prazo: boolean; pendencias: boolean };
}
export const MODELOS_REUNIAO: DefModelo[] = [
  {
    v: "obra_semanal",
    l: "Reunião de obra semanal",
    titulo: "Reunião de obra",
    pauta: [
      "Andamento da semana",
      "Restrições e atrasos",
      "Suprimentos",
      "Segurança",
      "Próxima semana",
    ],
    puxa: { tarefas: true, prazo: true, pendencias: true },
  },
  {
    v: "projetistas",
    l: "Reunião com projetistas",
    titulo: "Reunião com projetistas",
    pauta: ["Pendências de projeto", "Compatibilização", "Revisões e entregas", "Próximos passos"],
    puxa: { tarefas: true, prazo: false, pendencias: true },
  },
  {
    v: "cliente",
    l: "Reunião com cliente",
    titulo: "Reunião com cliente",
    pauta: ["Andamento da obra", "Solicitações do cliente", "Prazos e entregas", "Próximos passos"],
    puxa: { tarefas: false, prazo: false, pendencias: true },
  },
  {
    v: "seguranca",
    l: "Reunião de segurança",
    titulo: "Reunião de segurança",
    pauta: [
      "Ocorrências da semana",
      "Inspeções e não conformidades",
      "Treinamentos e DDS",
      "Ações",
    ],
    puxa: { tarefas: true, prazo: false, pendencias: true },
  },
];
export const modelo = (v: string | null | undefined) =>
  MODELOS_REUNIAO.find((m) => m.v === v) ?? null;

export interface Assunto {
  titulo: string;
  anotacoes: string;
  decisoes: string[];
  origem?: "pauta" | "tarefas" | "prazo" | "pendencias" | "avulso" | undefined;
}
export interface Presenca {
  nome: string;
  perfil_id?: string | null;
  participante_id?: string | null;
  presente: boolean;
}
export interface ItemAcao {
  id?: string;
  descricao: string;
  responsavel_id: string | null;
  prazo: string | null;
  tarefa_id?: string | null;
}

export function lerAssuntos(v: unknown): Assunto[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      titulo: String(x["titulo"] ?? "").slice(0, 200),
      anotacoes: String(x["anotacoes"] ?? ""),
      decisoes: Array.isArray(x["decisoes"])
        ? x["decisoes"].map(String).filter((d) => d.trim())
        : [],
      ...(typeof x["origem"] === "string" ? { origem: x["origem"] as Assunto["origem"] } : {}),
    }))
    .filter((a) => a.titulo.trim() || a.anotacoes.trim() || a.decisoes.length);
}
export function lerPresencas(v: unknown): Presenca[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !!x["nome"])
    .map((x) => ({
      nome: String(x["nome"]).slice(0, 120),
      perfil_id: typeof x["perfil_id"] === "string" ? x["perfil_id"] : null,
      participante_id: typeof x["participante_id"] === "string" ? x["participante_id"] : null,
      presente: x["presente"] === true,
    }));
}

// Lista de presença a partir dos convidados (o organizador primeiro), mantendo o que já foi marcado.
export function presencasDosConvidados(
  convidados: { participante_id?: string | null; perfil_id?: string | null; nome: string }[],
  atuais: Presenca[],
): Presenca[] {
  const chave = (p: { perfil_id?: string | null; participante_id?: string | null; nome: string }) =>
    p.perfil_id ?? p.participante_id ?? p.nome.trim().toLowerCase();
  const marcadas = new Map(atuais.map((p) => [chave(p), p.presente]));
  const vistas = new Set<string>();
  const out: Presenca[] = [];
  for (const c of [...convidados, ...atuais]) {
    const k = chave(c);
    if (!c.nome.trim() || vistas.has(k)) continue;
    vistas.add(k);
    out.push({
      nome: c.nome,
      perfil_id: c.perfil_id ?? null,
      participante_id: c.participante_id ?? null,
      presente: marcadas.get(k) ?? false,
    });
  }
  return out;
}

// ───────────── assuntos automáticos ─────────────

export interface RestricaoPrazo {
  descricao: string;
  responsavel: string;
  data_limite: string | null;
  concluida_em: string | null;
  tarefa?: string; // nome da tarefa do Prazo
}
export interface AtrasoPrazo {
  tarefa: string;
  termino: string;
  responsavel: string;
}

export function assuntosAutomaticos(
  m: DefModelo | null,
  d: {
    tarefas: (TarefaBase & { responsavel?: string })[];
    restricoes: RestricaoPrazo[];
    atrasosPrazo: AtrasoPrazo[];
    pendencias: { texto: string }[];
  },
  agora: Agora,
): Assunto[] {
  const puxa = m?.puxa ?? { tarefas: true, prazo: true, pendencias: true };
  const out: Assunto[] = (m?.pauta ?? []).map((t) => ({
    titulo: t,
    anotacoes: "",
    decisoes: [],
    origem: "pauta" as const,
  }));
  const data = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "sem prazo");
  if (puxa.tarefas) {
    const atrasadas = d.tarefas.filter((t) => statusTarefa(t, agora) === "atrasada");
    if (atrasadas.length)
      out.push({
        titulo: `Tarefas atrasadas (${atrasadas.length})`,
        anotacoes: atrasadas
          .map(
            (t) =>
              `• ${t.titulo}${t.responsavel ? ` — ${t.responsavel}` : ""} (${diasDeAtraso(t, agora.data)} dias)`,
          )
          .join("\n"),
        decisoes: [],
        origem: "tarefas",
      });
  }
  if (puxa.prazo) {
    const limite = somarDias(agora.data, 7);
    const restr = d.restricoes.filter(
      (r) => !r.concluida_em && (!r.data_limite || r.data_limite <= limite),
    );
    if (restr.length)
      out.push({
        titulo: `Restrições do Prazo (${restr.length})`,
        anotacoes: restr
          .map(
            (r) =>
              `• ${r.descricao}${r.tarefa ? ` [${r.tarefa}]` : ""} — ${r.responsavel || "sem responsável"} — ${data(r.data_limite)}`,
          )
          .join("\n"),
        decisoes: [],
        origem: "prazo",
      });
    if (d.atrasosPrazo.length)
      out.push({
        titulo: `Atividades atrasadas no Prazo (${d.atrasosPrazo.length})`,
        anotacoes: d.atrasosPrazo
          .map(
            (a) =>
              `• ${a.tarefa} — término ${data(a.termino)}${a.responsavel ? ` — ${a.responsavel}` : ""}`,
          )
          .join("\n"),
        decisoes: [],
        origem: "prazo",
      });
  }
  if (puxa.pendencias && d.pendencias.length)
    out.push({
      titulo: `Pendências trazidas para a reunião (${d.pendencias.length})`,
      anotacoes: d.pendencias.map((p) => `• ${p.texto.trim()}`).join("\n"),
      decisoes: [],
      origem: "pendencias",
    });
  return out;
}

// ───────────── itens de ação → tarefas ─────────────

export const itemValido = (i: ItemAcao) => i.descricao.trim().length > 0;

// Campos da tarefa de cada item ainda sem tarefa (os com tarefa só atualizam responsável/prazo).
export function tarefasDosItens(
  itens: ItemAcao[],
  reuniao: { titulo: string; dia: string },
): {
  item: ItemAcao;
  titulo: string;
  descricao: string;
  responsavel_id: string | null;
  prazo: string | null;
}[] {
  return itens
    .filter((i) => itemValido(i) && !i.tarefa_id)
    .map((i) => ({
      item: i,
      titulo: i.descricao.trim().slice(0, 200),
      descricao: `Item de ação da ata "${reuniao.titulo}" de ${reuniao.dia.slice(8, 10)}/${reuniao.dia.slice(5, 7)}/${reuniao.dia.slice(0, 4)}.`,
      responsavel_id: i.responsavel_id,
      prazo: i.prazo,
    }));
}

// ───────────── fluxo da ata ─────────────

export type StatusAta = "rascunho" | "revisao" | "aprovada";
export const ROTULO_STATUS_ATA: Record<StatusAta, string> = {
  rascunho: "Rascunho",
  revisao: "Em revisão",
  aprovada: "Aprovada",
};

// O que falta para enviar à revisão (vazio = pode).
export function faltasParaRevisao(a: {
  presencas: Presenca[];
  assuntos: Assunto[];
  itens: ItemAcao[];
}) {
  const f: string[] = [];
  if (!a.presencas.some((p) => p.presente)) f.push("marque quem esteve presente");
  if (!a.assuntos.some((s) => s.anotacoes.trim() || s.decisoes.length) && !a.itens.some(itemValido))
    f.push("anote algum assunto, decisão ou item de ação");
  if (a.itens.some((i) => itemValido(i) && !i.responsavel_id))
    f.push("todo item de ação precisa de responsável");
  return f;
}

export function proximoStatus(atual: StatusAta, acao: "enviar" | "aprovar" | "voltar"): StatusAta {
  if (acao === "enviar" && atual === "rascunho") return "revisao";
  if (acao === "aprovar" && atual === "revisao") return "aprovada";
  if (acao === "voltar" && atual === "revisao") return "rascunho";
  return atual;
}

// Resumo das decisões (para o PDF da semana e o e-mail).
export function decisoesDaAta(assuntos: Assunto[]) {
  return assuntos.flatMap((a) => a.decisoes.map((d) => ({ assunto: a.titulo, decisao: d })));
}
