// Reunião semanal do Planejar (Last Planner): a semana em análise (por padrão a anterior), as
// tarefas programadas para terminar nela, quais não foram cumpridas, causa, responsável e ação
// corretiva de cada uma, as atrasadas de semanas anteriores que seguem abertas e o resumo da ata.
// Causas: a lista da empresa (lp_causas) ou, sem ela, a padrão. Só lógica.
import {
  CAUSAS,
  inicioDaSemana,
  naoCumprida,
  ordemDeExecucao,
  ppcSemanal,
  somarDias,
  type Tarefa,
} from "./last-planner";
import { montarPlanoSemanal, type DadosPlano, type PlanoSemanal } from "./plano-semanal";

// ───────────── causas da empresa ─────────────

export interface CausaCadastro {
  id: string;
  nome: string;
  ordem: number;
  ativo: boolean;
}

export const causasPadrao = (): string[] => [...CAUSAS];

// Causas para escolher: as ativas da empresa (na ordem) ou a lista padrão.
export function causasEmUso(cadastro: CausaCadastro[]): string[] {
  if (!cadastro.length) return causasPadrao();
  return [...cadastro]
    .filter((c) => c.ativo)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((c) => c.nome);
}

// Para o seletor da tarefa: as em uso + a causa já gravada, se ela saiu da lista (desativada ou antiga).
export function opcoesDeCausa(emUso: string[], atual: string): string[] {
  const a = atual.trim();
  return a && !emUso.includes(a) ? [...emUso, a] : emUso;
}

export const normalizarCausa = (s: string) => s.trim().replace(/\s+/g, " ");

// Validação de uma causa nova ou renomeada (nome de 2 a 60 letras, sem repetir).
export function problemaDaCausa(
  nome: string,
  existentes: string[],
  ignorar?: string,
): string | null {
  const n = normalizarCausa(nome);
  if (n.length < 2) return "Escreva o nome da causa.";
  if (n.length > 60) return "Use até 60 letras.";
  const igual = existentes.some(
    (e) => e.toLocaleLowerCase("pt-BR") === n.toLocaleLowerCase("pt-BR") && e !== ignorar,
  );
  return igual ? "Já existe uma causa com esse nome." : null;
}

// ───────────── responsável ─────────────

export type Responsavel =
  | { tipo: "nenhum" }
  | { tipo: "empreiteiro"; id: string }
  | { tipo: "usuario"; id: string }
  | { tipo: "nome"; nome: string };

type CamposResp = Pick<
  Tarefa,
  "responsavel_empreiteiro_id" | "responsavel_usuario_id" | "responsavel_nome"
>;

export function lerResponsavel(t: CamposResp): Responsavel {
  if (t.responsavel_empreiteiro_id)
    return { tipo: "empreiteiro", id: t.responsavel_empreiteiro_id };
  if (t.responsavel_usuario_id) return { tipo: "usuario", id: t.responsavel_usuario_id };
  if (t.responsavel_nome.trim()) return { tipo: "nome", nome: t.responsavel_nome.trim() };
  return { tipo: "nenhum" };
}

export function camposDoResponsavel(r: Responsavel): CamposResp {
  return {
    responsavel_empreiteiro_id: r.tipo === "empreiteiro" ? r.id : null,
    responsavel_usuario_id: r.tipo === "usuario" ? r.id : null,
    responsavel_nome: r.tipo === "nome" ? r.nome.trim() : "",
  };
}

// Valor único para o <select>: "e:<id>", "u:<id>", "n" (escrever o nome) ou "" (ninguém).
export const valorDoResponsavel = (r: Responsavel) =>
  r.tipo === "empreiteiro"
    ? `e:${r.id}`
    : r.tipo === "usuario"
      ? `u:${r.id}`
      : r.tipo === "nome"
        ? "n"
        : "";
export function responsavelDoValor(v: string, nome = ""): Responsavel {
  if (v.startsWith("e:")) return { tipo: "empreiteiro", id: v.slice(2) };
  if (v.startsWith("u:")) return { tipo: "usuario", id: v.slice(2) };
  if (v === "n") return { tipo: "nome", nome };
  return { tipo: "nenhum" };
}

export interface Nomes {
  empreiteiro: (id: string) => string | undefined;
  usuario: (id: string) => string | undefined;
}
export function rotuloResponsavel(t: CamposResp, nomes: Nomes): string {
  const r = lerResponsavel(t);
  if (r.tipo === "empreiteiro") return nomes.empreiteiro(r.id) ?? "Empreiteiro";
  if (r.tipo === "usuario") return nomes.usuario(r.id) ?? "Usuário";
  if (r.tipo === "nome") return r.nome;
  return "";
}

// ───────────── a reunião ─────────────

// Semana em análise na reunião de hoje: a semana anterior (a reunião é no começo da semana).
export const semanaEmAnalise = (hoje: string) => somarDias(inicioDaSemana(hoje), -7);

export interface LinhaReuniao {
  tarefa: Tarefa;
  cumpriu: boolean;
  causa: string;
  responsavel: string; // rótulo
  acao: string;
  pendente: boolean; // não cumprida sem causa ou sem responsável
}

export function montarReuniao(tarefas: Tarefa[], semana: string, hoje: string, nomes: Nomes) {
  const fim = somarDias(semana, 6);
  // "hoje" para julgar o cumprimento: depois do fim da semana, conta o fim (não o dia de hoje)
  const ref = hoje > fim ? somarDias(fim, 1) : hoje;
  const linha = (t: Tarefa, cumpriu: boolean): LinhaReuniao => {
    const responsavel = rotuloResponsavel(t, nomes);
    const causa = t.causa_nao_cumprimento.trim();
    return {
      tarefa: t,
      cumpriu,
      causa,
      responsavel,
      acao: t.acao_corretiva.trim(),
      pendente: !cumpriu && (!causa || !responsavel),
    };
  };
  // não cumpridas primeiro; dentro delas, a ordem de execução (sequência → pavimento → início)
  const execucao = ordemDeExecucao<Tarefa>(
    (t) => t.codigo_sequencia,
    (t) => t.pavimento ?? "",
  );
  const ordem = (a: LinhaReuniao, b: LinhaReuniao) =>
    Number(a.cumpriu) - Number(b.cumpriu) || execucao(a.tarefa, b.tarefa);

  const daSemana = tarefas
    .filter((t) => t.termino >= semana && t.termino <= fim)
    .map((t) => linha(t, !naoCumprida(t, ref)))
    .sort(ordem);
  // atrasadas de antes: término antes da semana e ainda não concluídas
  const anteriores = tarefas
    .filter((t) => t.termino < semana && t.executado < 100)
    .map((t) => linha(t, false))
    .sort(ordem);

  const planejadas = daSemana.length;
  const cumpridas = daSemana.filter((l) => l.cumpriu).length;
  const naoCumpridas = [...daSemana, ...anteriores].filter((l) => !l.cumpriu);
  return {
    semana,
    fim,
    daSemana,
    anteriores,
    planejadas,
    cumpridas,
    ppc: planejadas ? (cumpridas / planejadas) * 100 : null,
    pendentes: naoCumpridas.filter((l) => l.pendente).length,
    porCausa: contar(naoCumpridas.map((l) => l.causa || "Sem causa informada")),
    porResponsavel: contar(naoCumpridas.map((l) => l.responsavel || "Sem responsável")),
  };
}
export type Reuniao = ReturnType<typeof montarReuniao>;

function contar(xs: string[]) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
}

// ───────────── reunião no formato do Plano semanal ─────────────

export interface InfoReuniao {
  cumpriu: boolean | null; // null = não termina na semana
  precisaCausa: boolean; // não cumpriu ou está atrasada
  causa: string;
  responsavel: string;
  acao: string;
}

// O plano da semana em análise (mesmas seções e linhas do PDF "Plano semanal"), com o PPC e as
// causas da própria semana, e o cumprimento / causa / responsável / ação de cada linha.
export function montarReuniaoNoPlano(d: DadosPlano, semana: string, hoje: string, nomes: Nomes) {
  const reuniao = montarReuniao(d.tarefas, semana, hoje, nomes);
  const base = montarPlanoSemanal(d, semana, hoje);
  const ppc = ppcSemanal(d.tarefas, semana, 8);
  const plano: PlanoSemanal = {
    ...base,
    indicadores: { ...base.indicadores, ppcAnterior: reuniao.ppc },
    ppc,
    causas: reuniao.porCausa.map(([causa, qtd]) => ({ causa, qtd })),
  };
  const porId = new Map(reuniao.daSemana.map((l) => [l.tarefa.id, l]));
  const tarefaPorId = new Map(d.tarefas.map((t) => [t.id, t]));
  const info = new Map<string, InfoReuniao>();
  for (const l of base.tarefas) {
    const t = tarefaPorId.get(l.id);
    if (!t) continue;
    const r = porId.get(l.id);
    const cumpriu = r ? r.cumpriu : null;
    info.set(l.id, {
      cumpriu,
      precisaCausa: cumpriu === false || l.status === "atrasado",
      causa: t.causa_nao_cumprimento.trim(),
      responsavel: rotuloResponsavel(t, nomes),
      acao: t.acao_corretiva.trim(),
    });
  }
  return { plano, reuniao, info };
}
export type ReuniaoNoPlano = ReturnType<typeof montarReuniaoNoPlano>;
