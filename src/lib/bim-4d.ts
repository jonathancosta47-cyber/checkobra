// Visualizador IFC — "Colorir por" (só lógica): Last Planner (4D, com linha do tempo planejado x
// real), FVS, AT e orçamento. Cada elemento tem um pavimento (da estrutura do CheckObra, pelo
// casamento dos IfcBuildingStorey) e uma atividade (pelo mapa categoria → atividade); o vínculo
// manual (bim_vinculos) tem prioridade.
import {
  executadoEm,
  previstoEm,
  inicioDaSemana,
  somarDias,
  type Avanco,
  type Tarefa,
} from "./last-planner";
import { MARCA, STATUS } from "./cores";

export interface ElementoBim {
  localId: number;
  globalId: string;
  atividade: string | null;
  pavimento: string | null; // local_id do pavimento na estrutura
}
export interface LocalMin {
  id: string;
  pai_id: string | null;
  tipo: string;
}

// local → pavimento ancestral (o próprio, se for pavimento); unidades e áreas comuns do pavimento contam.
export function pavimentoDoLocal(locais: LocalMin[]) {
  const porId = new Map(locais.map((l) => [l.id, l]));
  const cache = new Map<string, string | null>();
  return (id: string | null | undefined): string | null => {
    if (!id) return null;
    if (cache.has(id)) return cache.get(id)!;
    let atual = porId.get(id);
    let n = 0;
    while (atual && atual.tipo !== "pavimento" && n++ < 6)
      atual = atual.pai_id ? porId.get(atual.pai_id) : undefined;
    const r = atual?.tipo === "pavimento" ? atual.id : null;
    cache.set(id, r);
    return r;
  };
}

// Agrupa os elementos por uma chave (para pintar em lote: setColor por grupo).
export function agrupar<K extends string>(
  elementos: ElementoBim[],
  chave: (e: ElementoBim) => K | null,
) {
  const m = new Map<K, number[]>();
  for (const e of elementos) {
    const k = chave(e);
    if (k !== null) m.set(k, [...(m.get(k) ?? []), e.localId]);
  }
  return m;
}

// ───────────── Last Planner (4D) ─────────────

export type Situacao4d = "concluido" | "andamento" | "atrasado" | "nao_iniciado" | "sem_tarefa";
export const ROTULO_SITUACAO_4D: Record<Situacao4d, string> = {
  concluido: "Concluído",
  andamento: "Em andamento",
  atrasado: "Atrasado",
  nao_iniciado: "Não iniciado",
  sem_tarefa: "Sem tarefa",
};
// mesmas cores de status do app (concluído verde, em andamento azul, atrasado vermelho)
export const COR_SITUACAO_4D: Record<Situacao4d, string> = {
  concluido: STATUS.ok,
  andamento: STATUS.info,
  atrasado: STATUS.erro,
  nao_iniciado: STATUS.neutro,
  sem_tarefa: STATUS.vazio,
};

export type Modo4d = "real" | "planejado";

// Situação de um conjunto de tarefas numa data: "real" usa o executado até a data (avanços);
// "planejado" usa só as datas de início e término.
export function situacaoDasTarefas(
  tarefas: Tarefa[],
  avancos: Avanco[],
  data: string,
  hoje: string,
  modo: Modo4d,
): Situacao4d {
  if (!tarefas.length) return "sem_tarefa";
  if (modo === "planejado") {
    const prev = tarefas.map((t) => previstoEm(t, data));
    if (prev.every((p) => p >= 100)) return "concluido";
    if (prev.some((p) => p > 0)) return "andamento";
    return "nao_iniciado";
  }
  const ex = tarefas.map((t) => ({
    t,
    exec: executadoEm(t, avancos, data, hoje),
    prev: previstoEm(t, data),
  }));
  if (ex.every((x) => x.exec >= 100)) return "concluido";
  if (ex.some((x) => x.exec < 100 && x.prev >= 100)) return "atrasado"; // passou do término sem terminar
  if (ex.some((x) => x.exec > 0)) return "andamento";
  if (ex.some((x) => x.prev > 0)) return "atrasado"; // devia ter começado
  return "nao_iniciado";
}

export interface Contexto4d {
  tarefas: Tarefa[];
  avancos: Avanco[];
  pavimentoDe: (localId: string | null | undefined) => string | null;
  vinculos: { global_id: string; tipo: string; ref_id: string }[];
}

// Tarefas do elemento: as vinculadas manualmente ou as do seu pavimento + atividade.
export function tarefasDoElemento(e: ElementoBim, ctx: Contexto4d): Tarefa[] {
  const manuais = ctx.vinculos
    .filter((v) => v.tipo === "tarefa" && v.global_id === e.globalId)
    .map((v) => v.ref_id);
  if (manuais.length) return ctx.tarefas.filter((t) => manuais.includes(t.id));
  if (!e.atividade || !e.pavimento) return [];
  return ctx.tarefas.filter(
    (t) => t.codigo_sequencia === e.atividade && ctx.pavimentoDe(t.local_id) === e.pavimento,
  );
}

export function coresLastPlanner(
  elementos: ElementoBim[],
  ctx: Contexto4d,
  data: string,
  hoje: string,
  modo: Modo4d,
) {
  const cache = new Map<string, Situacao4d>(); // mesma combinação pavimento+atividade = mesma situação
  return agrupar<Situacao4d>(elementos, (e) => {
    const manual = ctx.vinculos.some((v) => v.tipo === "tarefa" && v.global_id === e.globalId);
    const k = manual ? `g:${e.globalId}` : `${e.pavimento}|${e.atividade}`;
    if (!cache.has(k))
      cache.set(k, situacaoDasTarefas(tarefasDoElemento(e, ctx), ctx.avancos, data, hoje, modo));
    return cache.get(k)!;
  });
}

// Semanas (segundas-feiras) do período das tarefas, para a linha do tempo e o "reproduzir".
export function semanasDoPlano(
  tarefas: Pick<Tarefa, "inicio" | "termino">[],
  hoje: string,
): string[] {
  if (!tarefas.length) return [inicioDaSemana(hoje)];
  const ini = inicioDaSemana(
    tarefas.reduce((m, t) => (t.inicio < m ? t.inicio : m), tarefas[0]!.inicio),
  );
  const fim = tarefas.reduce((m, t) => (t.termino > m ? t.termino : m), tarefas[0]!.termino);
  const r: string[] = [];
  for (let d = ini; d <= fim && r.length < 520; d = somarDias(d, 7)) r.push(d);
  return r;
}

// ───────────── FVS ─────────────

export type SituacaoFvs = "aprovada" | "nc" | "andamento" | "sem_fvs";
export const ROTULO_SITUACAO_FVS: Record<SituacaoFvs, string> = {
  aprovada: "Aprovada",
  nc: "Com NC",
  andamento: "Em andamento",
  sem_fvs: "Sem FVS",
};
export const COR_SITUACAO_FVS: Record<SituacaoFvs, string> = {
  aprovada: STATUS.ok,
  nc: STATUS.erro,
  andamento: STATUS.info,
  sem_fvs: STATUS.vazio,
};
export interface FvsMin {
  id: string;
  localId: string;
  status: string; // rascunho | concluida | cancelada
  nc: number;
  tarefaId?: string | null;
  codigos: string[]; // atividades que o modelo de FVS verifica
}

export function situacaoDasFvs(lista: FvsMin[]): SituacaoFvs {
  const validas = lista.filter((f) => f.status !== "cancelada");
  if (!validas.length) return "sem_fvs";
  if (validas.some((f) => f.nc > 0)) return "nc";
  if (validas.some((f) => f.status !== "concluida")) return "andamento";
  return "aprovada";
}

export function coresFvs(elementos: ElementoBim[], fvs: FvsMin[], ctx: Contexto4d) {
  const tarefaPorId = new Map(ctx.tarefas.map((t) => [t.id, t]));
  const daCombinacao = (pav: string | null, atv: string | null) =>
    fvs.filter((f) => {
      if (!pav || !atv || ctx.pavimentoDe(f.localId) !== pav) return false;
      const t = f.tarefaId ? tarefaPorId.get(f.tarefaId) : undefined;
      return f.codigos.includes(atv) || t?.codigo_sequencia === atv;
    });
  const cache = new Map<string, SituacaoFvs>();
  return agrupar<SituacaoFvs>(elementos, (e) => {
    const manuais = ctx.vinculos
      .filter((v) => v.tipo === "fvs" && v.global_id === e.globalId)
      .map((v) => v.ref_id);
    if (manuais.length) return situacaoDasFvs(fvs.filter((f) => manuais.includes(f.id)));
    const k = `${e.pavimento}|${e.atividade}`;
    if (!cache.has(k)) cache.set(k, situacaoDasFvs(daCombinacao(e.pavimento, e.atividade)));
    return cache.get(k)!;
  });
}

// ───────────── AT ─────────────

export type SituacaoAt = "reincidente" | "muitos" | "poucos" | "sem_chamado";
export const ROTULO_SITUACAO_AT: Record<SituacaoAt, string> = {
  reincidente: "Reincidência",
  muitos: "3 ou mais abertos",
  poucos: "1 ou 2 abertos",
  sem_chamado: "Sem chamado aberto",
};
export const COR_SITUACAO_AT: Record<SituacaoAt, string> = {
  reincidente: "#7F1D1D",
  muitos: STATUS.erro,
  poucos: STATUS.alerta,
  sem_chamado: STATUS.vazio,
};
export interface ChamadoMin {
  id: string;
  local_id: string;
  sistema_id: string | null;
  aberto: boolean;
}

// Chamados abertos por pavimento e reincidência (2+ chamados no mesmo sistema e pavimento).
export function chamadosPorPavimento(
  chamados: ChamadoMin[],
  pavimentoDe: (id: string) => string | null,
) {
  const m = new Map<string, { abertos: number; reincidente: boolean }>();
  const sistemas = new Map<string, number>();
  for (const c of chamados) {
    const p = pavimentoDe(c.local_id);
    if (!p) continue;
    if (c.sistema_id)
      sistemas.set(`${p}|${c.sistema_id}`, (sistemas.get(`${p}|${c.sistema_id}`) ?? 0) + 1);
    const atual = m.get(p) ?? { abertos: 0, reincidente: false };
    if (c.aberto) atual.abertos++;
    m.set(p, atual);
  }
  for (const [k, n] of sistemas) if (n > 1) m.get(k.split("|")[0]!)!.reincidente = true;
  return m;
}

export function coresAt(elementos: ElementoBim[], chamados: ChamadoMin[], ctx: Contexto4d) {
  const porPav = chamadosPorPavimento(chamados, (id) => ctx.pavimentoDe(id));
  const abertosPorId = new Set(chamados.filter((c) => c.aberto).map((c) => c.id));
  return agrupar<SituacaoAt>(elementos, (e) => {
    const manuais = ctx.vinculos.filter(
      (v) => v.tipo === "at" && v.global_id === e.globalId && abertosPorId.has(v.ref_id),
    );
    if (manuais.length) return manuais.length >= 3 ? "muitos" : "poucos";
    const p = e.pavimento ? porPav.get(e.pavimento) : undefined;
    if (!p || (!p.abertos && !p.reincidente)) return "sem_chamado";
    if (p.reincidente) return "reincidente";
    return p.abertos >= 3 ? "muitos" : "poucos";
  });
}

// ───────────── orçamento (mapa de calor, uma cor só) ─────────────

export const ESCALA_ORCAMENTO = ["#FCEBD3", "#F6CF96", "#EDA95A", "#C97D25", "#8C540A"]; // claro → escuro
export const COR_SEM_VALOR = MARCA.coluna;

// Valor orçado (centavos) por atividade; classes por quantis (5 faixas) para a escala de uma cor.
export function faixasDeValor(valores: Map<string, bigint>) {
  const ordenados = [...valores.values()]
    .filter((v) => v > 0n)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const limites = [0.2, 0.4, 0.6, 0.8].map(
    (q) =>
      ordenados[
        Math.min(ordenados.length - 1, Math.max(0, Math.floor(q * ordenados.length) - 1))
      ] ?? 0n,
  );
  return (v: bigint | undefined) => {
    if (!v || v <= 0n) return -1;
    let k = 0;
    while (k < limites.length && v > limites[k]!) k++;
    return k;
  };
}

export function coresOrcamento(elementos: ElementoBim[], valorPorAtividade: Map<string, bigint>) {
  const faixa = faixasDeValor(valorPorAtividade);
  return agrupar<string>(elementos, (e) => {
    const k = faixa(e.atividade ? valorPorAtividade.get(e.atividade) : undefined);
    return k < 0 ? COR_SEM_VALOR : ESCALA_ORCAMENTO[k]!;
  });
}
