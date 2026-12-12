// Gestão à Vista no Supabase: itens do cronograma com o % das tarefas, início real (primeiro
// avanço), linha de base mais recente; links de TV (gv_links) e leitura anônima pelo token.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { listarLocais } from "./empreendimentos-store";
import type { ItemGV } from "./gestao-vista";
import { catalogoPadrao, ordemDaSequencia, type Catalogo } from "./sequenciamento";
import { chavesDaObra, datasReais, regrasDe, type AtividadeSeq } from "./vinculo-cronograma";
import {
  caminhos,
  emPaginas,
  linhasDaObra,
  listarRegras,
  type LinhaVinculo,
} from "./vinculo-store";

export type LinkTv = Pick<
  Database["public"]["Tables"]["gv_links"]["Row"],
  "id" | "nome" | "torre" | "token" | "expira_em" | "revogado_em" | "created_at"
>;

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export async function carregarGestaoVista(
  empreendimentoId: string,
  seq: AtividadeSeq[],
): Promise<ItemGV[]> {
  const [linhas, locais, regras, avancos, base] = await Promise.all([
    linhasDaObra(empreendimentoId),
    listarLocais([empreendimentoId]),
    listarRegras(empreendimentoId),
    emPaginas<{ tarefa_id: string; data: string; executado: number }>((de, ate) =>
      supabase
        .from("lp_avancos")
        .select("tarefa_id, data, executado")
        .eq("empreendimento_id", empreendimentoId)
        .gt("executado", 0)
        .order("id")
        .range(de, ate),
    ),
    linhaDeBaseRecente(empreendimentoId),
  ]);
  // chave gravada; se ainda não foi calculada (tarefa nova), calcula na hora
  const calculadas = chavesDaObra(linhas, caminhos(locais), seq, regrasDe(regras));
  const reais = datasReais(avancos.map((a) => ({ ...a, executado: Number(a.executado) })));
  return linhas
    .filter((l) => l.tipo !== "resumo" && !l.fora_do_cronograma_em)
    .map((l) => paraItem(l, calculadas.get(l.id), reais.get(l.id) ?? null, base.get(l.id)));
}

function paraItem(
  l: LinhaVinculo,
  c: { torre: string; pavimento: string; atividade: string } | undefined,
  inicioReal: string | null,
  base: { inicio: string; fim: string } | undefined,
): ItemGV {
  return {
    id: l.id,
    nome: l.nome,
    torre: l.torre || c?.torre || "",
    pavimento: l.pavimento || c?.pavimento || "",
    atividade: l.atividade_chave || c?.atividade || "",
    inicio: l.inicio,
    termino: l.termino,
    executado: l.executado,
    peso: l.peso,
    concluidaEm: l.concluida_em,
    inicioReal,
    baseInicio: base?.inicio ?? null,
    baseFim: base?.fim ?? null,
    ordemEap: l.ordem_eap == null ? null : Number(l.ordem_eap),
  };
}

async function linhaDeBaseRecente(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("lp_linhas_base")
    .select("id")
    .eq("empreendimento_id", empreendimentoId)
    .order("criada_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  falhou(error);
  const m = new Map<string, { inicio: string; fim: string }>();
  if (!data) return m;
  const ts = await emPaginas<{ tarefa_id: string; inicio: string; fim: string }>((de, ate) =>
    supabase
      .from("lp_linha_base_tarefas")
      .select("tarefa_id, inicio, fim")
      .eq("linha_base_id", data.id)
      .order("tarefa_id")
      .range(de, ate),
  );
  for (const t of ts) m.set(t.tarefa_id, { inicio: t.inicio, fim: t.fim });
  return m;
}

// ───────────── ordem das colunas da obra ─────────────

// [] = padrão (ordem do sequenciamento executivo).
export async function lerOrdemColunas(empreendimentoId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("lp_configuracoes")
    .select("gv_ordem_colunas")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  const v = data?.gv_ordem_colunas;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export async function salvarOrdemColunas(empreendimentoId: string, ordem: string[]) {
  const { error } = await supabase
    .from("lp_configuracoes")
    .upsert(
      { empreendimento_id: empreendimentoId, gv_ordem_colunas: ordem },
      { onConflict: "empreendimento_id" },
    );
  falhou(error);
}

// ───────────── links de TV ─────────────

export async function listarLinksTv(empreendimentoId: string): Promise<LinkTv[]> {
  const { data, error } = await supabase
    .from("gv_links")
    .select("id, nome, torre, token, expira_em, revogado_em, created_at")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at", { ascending: false });
  falhou(error);
  return data ?? [];
}

export async function criarLinkTv(
  empreendimentoId: string,
  o: { nome: string; torre: string; dias: number | null },
): Promise<LinkTv> {
  const { data, error } = await supabase
    .from("gv_links")
    .insert({
      empreendimento_id: empreendimentoId,
      nome: o.nome.trim().slice(0, 80),
      torre: o.torre,
      expira_em: o.dias ? new Date(Date.now() + o.dias * 864e5).toISOString() : null,
    })
    .select("id, nome, torre, token, expira_em, revogado_em, created_at")
    .single();
  falhou(error);
  return data!;
}

export async function revogarLinkTv(id: string) {
  const { error } = await supabase
    .from("gv_links")
    .update({ revogado_em: new Date().toISOString() })
    .eq("id", id);
  falhou(error);
}

export const urlDaTv = (token: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/tv/${token}`;

export interface DadosTv {
  empresa: string;
  empreendimento: string;
  torre: string;
  nome: string;
  geradoEm: string;
  ordemColunas: string[];
  sequencia: AtividadeSeq[];
  itens: ItemGV[];
}

// Leitura sem login pelo token (null = link inválido, revogado ou vencido).
export async function dadosDaTv(token: string): Promise<DadosTv | null> {
  const { data, error } = await supabase.rpc("gv_dados", { p_token: token });
  falhou(error);
  if (!data) return null;
  const d = data as unknown as {
    empresa: string;
    empreendimento: string;
    torre: string;
    nome: string;
    gerado_em: string;
    ordem_colunas?: unknown;
    sequencia: {
      codigo: string;
      nome: string;
      frente: string;
      frente_ordem?: number;
      depende?: string[];
    }[];
    itens: {
      id: string;
      nome: string;
      torre: string;
      pavimento: string;
      atividade_chave: string;
      inicio: string;
      termino: string;
      executado: number;
      peso: number | null;
      concluida_em: string | null;
      ordem_eap: number | null;
      inicio_real: string | null;
      base_inicio: string | null;
      base_fim: string | null;
    }[];
  };
  // mesma ordem de execução do app: o catálogo da empresa (ou o padrão) pela ordemDaSequencia
  const cat: Catalogo = d.sequencia.length
    ? {
        frentes: [
          ...new Map(d.sequencia.map((a) => [a.frente, a.frente_ordem ?? 0])).entries(),
        ].map(([id, ordem]) => ({
          id,
          nome: id,
          descricao: "",
          porPavimento: false,
          ordem,
          ativo: true,
        })),
        atividades: d.sequencia.map((a, k) => ({
          codigo: a.codigo,
          frente: a.frente,
          nome: a.nome,
          depende: a.depende ?? [],
          dias: 1,
          ordem: k,
          ativo: true,
        })),
      }
    : catalogoPadrao();
  let pos: Map<string, number>;
  try {
    pos = ordemDaSequencia(cat);
  } catch {
    pos = new Map(cat.atividades.map((a, k) => [a.codigo, k]));
  }
  const sequencia = [...cat.atividades]
    .sort((a, b) => (pos.get(a.codigo) ?? 1e9) - (pos.get(b.codigo) ?? 1e9))
    .map((a) => ({ codigo: a.codigo, nome: a.nome, frente: a.frente }));
  return {
    empresa: d.empresa,
    empreendimento: d.empreendimento,
    torre: d.torre,
    nome: d.nome,
    geradoEm: d.gerado_em,
    ordemColunas: Array.isArray(d.ordem_colunas)
      ? d.ordem_colunas.filter((x): x is string => typeof x === "string")
      : [],
    sequencia,
    itens: d.itens.map((i) => ({
      id: i.id,
      nome: i.nome,
      torre: i.torre,
      pavimento: i.pavimento,
      atividade: i.atividade_chave,
      inicio: i.inicio,
      termino: i.termino,
      executado: Number(i.executado),
      peso: i.peso == null ? null : Number(i.peso),
      concluidaEm: i.concluida_em,
      inicioReal: i.inicio_real,
      baseInicio: i.base_inicio,
      baseFim: i.base_fim,
      ordemEap: i.ordem_eap == null ? null : Number(i.ordem_eap),
    })),
  };
}
