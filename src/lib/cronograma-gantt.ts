// Linhas do Gantt (EAP): resumos reais (pai_id) e, para quem não tem pai, um grupo por frente
// (agrupador), numeração estilo MS Project, antecessoras em texto, status do Last Planner,
// caminho crítico, linha de base e filtros. Só lógica, sem tela e sem banco.
import { ordemDeExecucao, statusDaTarefa, type StatusTarefa } from "./last-planner";
import { posicaoNaSequencia } from "./sequenciamento";
import {
  duracaoUtil,
  resumos,
  textoPredecessoras,
  type Analise,
  type Calendario,
} from "./cronograma";
import { semAcento } from "./projetos";

export interface TarefaBase {
  id: string;
  nome: string;
  agrupador: string;
  pacote: string;
  inicio: string;
  termino: string;
  executado: number;
  peso: number | null;
  tipo: string;
  pai_id: string | null;
  ordem_eap: number | null;
  local_id: string | null;
  responsavel_nome?: string;
  responsavel_usuario_id?: string | null;
  responsavel_empreiteiro_id?: string | null;
  empreiteiro_id?: string | null;
  concluida_em?: string | null;
  pavimento?: string; // chave do pavimento (lote): "pav:12", "terreo"…
  codigo_sequencia?: string;
}

export interface DepBase {
  id: string;
  antecessora_id: string;
  sucessora_id: string;
  tipo: string;
  defasagem_dias: number;
}

export type TipoLinha = "tarefa" | "marco" | "resumo" | "grupo";

export interface LinhaGantt {
  id: string; // id da tarefa ou "g:<agrupador>" (grupo virtual)
  numero: number;
  nome: string;
  nivel: number;
  pai: string | null;
  tipo: TipoLinha;
  inicio: string;
  termino: string;
  duracao: number; // dias úteis
  executado: number;
  status: StatusTarefa;
  critica: boolean;
  folga: number | null;
  base: { inicio: string; fim: string } | null;
  antecessoras: string;
  editavel: boolean; // grupos e resumos são derivados dos filhos
  // realizado (vem das tarefas do Prazo): primeiro avanço e conclusão
  inicioReal?: string | null;
  terminoReal?: string | null;
  // pavimento (lote): da tarefa; no resumo/grupo, quando todas as de baixo são do mesmo
  pavimento: string;
}

export interface FiltroCrono {
  frente?: string;
  local?: string;
  pavimento?: string; // chave do pavimento (lote)
  responsavel?: string; // nome do responsável
  soCriticas?: boolean;
  soAtrasadas?: boolean;
  q?: string;
}

export const filtroCronoAtivo = (f: FiltroCrono) =>
  !!(
    f.frente ||
    f.local ||
    f.pavimento ||
    f.responsavel ||
    f.soCriticas ||
    f.soAtrasadas ||
    f.q?.trim()
  );

export const responsavelDe = (t: Pick<TarefaBase, "responsavel_nome">) =>
  (t.responsavel_nome ?? "").trim();

const porEap = (a: TarefaBase, b: TarefaBase) =>
  (a.ordem_eap ?? Number.MAX_SAFE_INTEGER) - (b.ordem_eap ?? Number.MAX_SAFE_INTEGER) ||
  a.inicio.localeCompare(b.inicio) ||
  a.nome.localeCompare(b.nome, "pt-BR");
// sequência executiva → pavimento (de baixo para cima) → início (a mesma do resto do app)
const porSequencia = ordemDeExecucao<TarefaBase>(
  (t) => t.codigo_sequencia,
  (t) => t.pavimento ?? "",
);
// A obra tem EAP (importada do MS Project)? Então a ordem padrão é a da EAP.
export const temEap = (ts: Pick<TarefaBase, "tipo" | "ordem_eap">[]) =>
  ts.some((t) => t.tipo === "resumo" || t.ordem_eap !== null);

export function montarLinhas(
  tarefas: TarefaBase[],
  deps: DepBase[],
  cal: Calendario,
  o: {
    hoje: string;
    analise?: Analise | null;
    base?: Map<string, { inicio: string; fim: string }> | null | undefined;
    filtro?: FiltroCrono | undefined;
    reais?: Map<string, string> | undefined; // início real (primeiro avanço) por tarefa
    // "eap": a da EAP (MS Project); "sequencia": a do sequenciamento executivo.
    // Sem informar: EAP se a obra tiver, senão sequência.
    ordem?: "eap" | "sequencia" | undefined;
  },
): LinhaGantt[] {
  const pelaSequencia = (o.ordem ?? (temEap(tarefas) ? "eap" : "sequencia")) === "sequencia";
  const porOrdem = pelaSequencia ? porSequencia : porEap;
  const f = o.filtro ?? {};
  const termo = semAcento(f.q?.trim() ?? "");
  const ids = new Set(tarefas.map((t) => t.id));
  const filhos = new Map<string, TarefaBase[]>();
  const raiz: TarefaBase[] = [];
  const grupos = new Map<string, TarefaBase[]>();
  for (const t of tarefas) {
    if (t.pai_id && ids.has(t.pai_id)) filhos.set(t.pai_id, [...(filhos.get(t.pai_id) ?? []), t]);
    else if (t.tipo !== "resumo" && t.agrupador.trim()) {
      const g = t.agrupador.trim();
      grupos.set(g, [...(grupos.get(g) ?? []), t]);
    } else raiz.push(t);
  }
  const agregados = resumos(tarefas);
  // posição na sequência de um bloco (a atividade mais cedo dele, descendo pela EAP)
  const posicaoMinima = (ts: TarefaBase[]): number =>
    Math.min(
      ...ts.map((t) =>
        t.tipo === "resumo" && filhos.get(t.id)?.length
          ? posicaoMinima(filhos.get(t.id)!)
          : posicaoNaSequencia(t.codigo_sequencia),
      ),
    );

  // filtro (as folhas que passam; resumos e grupos aparecem se algum descendente passar)
  const passa = (t: TarefaBase) => {
    if (t.tipo === "resumo") return false;
    if (f.frente && t.agrupador.trim() !== f.frente) return false;
    if (f.local && t.local_id !== f.local) return false;
    if (f.pavimento && (t.pavimento ?? "") !== f.pavimento) return false;
    if (f.responsavel && responsavelDe(t) !== f.responsavel) return false;
    if (f.soCriticas && !o.analise?.tarefas.get(t.id)?.critica) return false;
    if (f.soAtrasadas && statusDaTarefa(t, o.hoje) !== "atrasado") return false;
    if (termo && !semAcento(`${t.nome} ${t.pacote} ${t.agrupador}`).includes(termo)) return false;
    return true;
  };
  const ativo = filtroCronoAtivo(f);

  const linhas: LinhaGantt[] = [];
  const numero = new Map<string, number>();
  const folha = (t: TarefaBase, nivel: number, pai: string | null) => {
    const a = o.analise?.tarefas.get(t.id);
    const marco = t.tipo === "marco";
    linhas.push({
      id: t.id,
      numero: 0,
      nome: t.nome,
      nivel,
      pai,
      tipo: marco ? "marco" : "tarefa",
      inicio: t.inicio,
      termino: t.termino,
      duracao: marco ? 0 : duracaoUtil(t.inicio, t.termino, cal),
      executado: t.executado,
      status: statusDaTarefa(t, o.hoje),
      critica: !!a?.critica,
      folga: a ? a.folgaTotal : null,
      base: o.base?.get(t.id) ?? null,
      antecessoras: "",
      editavel: true,
      inicioReal: o.reais?.get(t.id) ?? null,
      terminoReal: t.concluida_em ?? null,
      pavimento: t.pavimento ?? "",
    });
  };
  // devolve se algo foi incluído
  const no = (t: TarefaBase, nivel: number, pai: string | null): boolean => {
    const fs = filhos.get(t.id);
    if (t.tipo !== "resumo" && !fs?.length) {
      if (ativo && !passa(t)) return false;
      folha(t, nivel, pai);
      return true;
    }
    const pos = linhas.length;
    const ag = agregados.get(t.id) ?? {
      inicio: t.inicio,
      termino: t.termino,
      executado: t.executado,
    };
    linhas.push({
      id: t.id,
      numero: 0,
      nome: t.nome,
      nivel,
      pai,
      tipo: "resumo",
      inicio: ag.inicio,
      termino: ag.termino,
      duracao: duracaoUtil(ag.inicio, ag.termino, cal),
      executado: ag.executado,
      status: statusDaTarefa({ ...ag }, o.hoje),
      critica: false,
      folga: null,
      base: o.base?.get(t.id) ?? null,
      antecessoras: "",
      editavel: false,
      pavimento: "",
    });
    let algum = false;
    for (const c of [...(fs ?? [])].sort(porOrdem)) algum = no(c, nivel + 1, t.id) || algum;
    // resumo sem nenhuma tarefa abaixo (ou nenhuma que passe no filtro) não aparece
    if (!algum) linhas.splice(pos, 1);
    return algum;
  };
  const grupo = (nome: string, ts: TarefaBase[]) => {
    const id = `g:${nome}`;
    const pos = linhas.length;
    linhas.push({
      id,
      numero: 0,
      nome,
      nivel: 0,
      pai: null,
      tipo: "grupo",
      inicio: "",
      termino: "",
      duracao: 0,
      executado: 0,
      status: "em_dia",
      critica: false,
      folga: null,
      base: null,
      antecessoras: "",
      editavel: false,
      pavimento: "",
    });
    let algum = false;
    for (const t of [...ts].sort(porOrdem)) algum = no(t, 1, id) || algum;
    if (!algum) {
      linhas.splice(pos, 1);
      return;
    }
    // datas e % do grupo pelas tarefas incluídas
    const dele = linhas.filter((l) => l.pai === id);
    const g = linhas[pos]!;
    g.inicio = dele.reduce((m, l) => (l.inicio < m ? l.inicio : m), dele[0]!.inicio);
    g.termino = dele.reduce((m, l) => (l.termino > m ? l.termino : m), dele[0]!.termino);
    g.duracao = duracaoUtil(g.inicio, g.termino, cal);
    const pesos = dele.map((l) => Math.max(1, l.duracao));
    const total = pesos.reduce((s, p) => s + p, 0);
    g.executado = total
      ? Math.round((dele.reduce((s, l, i) => s + l.executado * pesos[i]!, 0) / total) * 10) / 10
      : 0;
    g.status = statusDaTarefa(
      { inicio: g.inicio, termino: g.termino, executado: g.executado },
      o.hoje,
    );
  };

  // ordem: resumos/avulsas da raiz e grupos por frente, pela data de início
  const blocos: { inicio: string; render: () => void }[] = [
    ...raiz.map((t) => ({
      posicao: pelaSequencia ? posicaoMinima([t]) : 0,
      inicio: (agregados.get(t.id) ?? t).inicio,
      render: () => void no(t, 0, null),
    })),
    ...[...grupos.entries()].map(([nome, ts]) => ({
      posicao: pelaSequencia ? posicaoMinima(ts) : 0,
      inicio: ts.reduce((m, t) => (t.inicio < m ? t.inicio : m), ts[0]!.inicio),
      render: () => grupo(nome, ts),
    })),
  ].sort((a, b) => a.posicao - b.posicao || a.inicio.localeCompare(b.inicio));
  for (const b of blocos) b.render();

  // pavimento do resumo/grupo: o mesmo de todas as linhas abaixo (de baixo para cima)
  for (let i = linhas.length - 1; i >= 0; i--) {
    const l = linhas[i]!;
    if (l.tipo !== "resumo" && l.tipo !== "grupo") continue;
    const pavs = new Set(linhas.filter((x) => x.pai === l.id).map((x) => x.pavimento));
    if (pavs.size === 1) l.pavimento = [...pavs][0]!;
  }

  linhas.forEach((l, i) => {
    l.numero = i + 1;
    numero.set(l.id, i + 1);
  });
  const antecessoras = new Map<string, DepBase[]>();
  for (const d of deps)
    antecessoras.set(d.sucessora_id, [...(antecessoras.get(d.sucessora_id) ?? []), d]);
  for (const l of linhas) {
    const ds = antecessoras.get(l.id);
    if (!ds) continue;
    l.antecessoras = textoPredecessoras(
      ds
        .filter((d) => numero.has(d.antecessora_id))
        .map((d) => ({
          codigo: String(numero.get(d.antecessora_id)),
          tipo: d.tipo,
          defasagem: d.defasagem_dias,
        })),
    );
  }
  return linhas;
}

// Gantt (SVAR): vínculo do app ↔ tipo do componente
export const TIPO_SVAR: Record<string, "e2s" | "s2s" | "e2e" | "s2e"> = {
  TI: "e2s",
  II: "s2s",
  TT: "e2e",
  IT: "s2e",
};
export const TIPO_DO_SVAR: Record<string, "TI" | "II" | "TT" | "IT"> = {
  e2s: "TI",
  s2s: "II",
  e2e: "TT",
  s2e: "IT",
};
