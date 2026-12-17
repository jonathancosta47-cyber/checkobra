// Acesso ao Supabase da AT — Assistência Técnica. O banco confere o fluxo de status, as
// permissões (RLS) e grava a linha do tempo das mudanças de status.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { comprimirParaEnvio } from "./imagens";
import { listarLocais } from "./empreendimentos-store";
import { caminhoDoLocal, nomeDoCaminho } from "./empreendimentos";
import {
  SISTEMAS_SUGERIDOS,
  SLA_SUGERIDO,
  feriadosNacionais,
  type FaseFoto,
  type Prioridade,
  type RegraSla,
  type StatusAt,
} from "./assistencia";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

type Tabelas = Database["public"]["Tables"];
export type SistemaAt = Tabelas["at_sistemas"]["Row"];

// ───────────── configuração: sistemas e prazos de garantia ─────────────

export async function listarSistemas(): Promise<SistemaAt[]> {
  const { data, error } = await supabase
    .from("at_sistemas")
    .select("*")
    .order("ordem")
    .order("nome");
  falhou(error);
  return data ?? [];
}

// Carrega as sugestões iniciais (só as que a empresa ainda não tem, pelo nome).
export async function usarSistemasSugeridos(existentes: SistemaAt[]) {
  const nomes = new Set(existentes.map((s) => s.nome.trim().toLowerCase()));
  const novos = SISTEMAS_SUGERIDOS.filter((s) => !nomes.has(s.nome.toLowerCase())).map((s, k) => ({
    nome: s.nome,
    prazo_anos: s.prazoAnos,
    codigos_sequencia: s.codigos,
    ordem: existentes.length + k,
    revisado: false,
  }));
  if (!novos.length) return 0;
  const { error } = await supabase.from("at_sistemas").insert(novos);
  falhou(error);
  return novos.length;
}

export async function salvarSistema(
  s: Pick<SistemaAt, "nome" | "prazo_anos" | "codigos_sequencia" | "ativo"> & {
    id?: string;
    ordem?: number;
  },
) {
  // salvar pela tela = revisado pela empresa
  const campos = { ...s, nome: s.nome.trim(), revisado: true };
  const { error } = s.id
    ? await supabase.from("at_sistemas").update(campos).eq("id", s.id)
    : await supabase.from("at_sistemas").insert(campos);
  falhou(error);
}

export async function apagarSistema(id: string) {
  const { error } = await supabase.from("at_sistemas").delete().eq("id", id);
  falhou(error);
}

// ───────────── configuração: SLA ─────────────

// Regras da empresa; para as prioridades sem regra, a sugestão (marcada como não salva).
export async function lerSla(): Promise<{ regras: RegraSla[]; salvas: Prioridade[] }> {
  const { data, error } = await supabase
    .from("at_sla")
    .select("prioridade, atendimento_valor, atendimento_unidade, solucao_valor, solucao_unidade");
  falhou(error);
  const salvas = (data ?? []) as RegraSla[];
  return {
    regras: SLA_SUGERIDO.map((s) => salvas.find((r) => r.prioridade === s.prioridade) ?? s),
    salvas: salvas.map((r) => r.prioridade),
  };
}

export async function salvarSla(regras: RegraSla[], empresaId: string) {
  const { error } = await supabase.from("at_sla").upsert(
    regras.map((r) => ({ ...r, empresa_id: empresaId })),
    { onConflict: "empresa_id,prioridade" },
  );
  falhou(error);
}

// ───────────── chamados ─────────────

// status e prioridade vêm do banco como texto (check constraint); aqui ficam com o tipo certo
type TiposAt<T> = Omit<T, "status" | "prioridade"> & { status: StatusAt; prioridade: Prioridade };
export type Chamado = TiposAt<Tabelas["at_chamados"]["Row"]>;
export type CamposChamado = Partial<Tabelas["at_chamados"]["Update"]>;

// Lista: sem as assinaturas e o conteúdo da OS antiga (pesados).
const COLUNAS_LISTA =
  "id, numero, status, prioridade, canal, empreendimento_id, local_id, solicitante_nome, solicitante_telefone, solicitante_email, solicitante_documento, solicitante_relacao, descricao, sistema_id, sistema_nome, codigo_sequencia, garantia, garantia_ate, responsavel_id, responsavel_nome, empreiteiro_id, aberto_em, triagem_em, visita_agendada_para, vistoriado_em, execucao_inicio, concluido_em, aceite_em, encerrado_em, parecer, causa, criado_por";
export type ChamadoResumo = TiposAt<
  Pick<
    Chamado,
    | "id"
    | "numero"
    | "status"
    | "prioridade"
    | "canal"
    | "empreendimento_id"
    | "local_id"
    | "solicitante_nome"
    | "solicitante_telefone"
    | "solicitante_email"
    | "solicitante_documento"
    | "solicitante_relacao"
    | "descricao"
    | "sistema_id"
    | "sistema_nome"
    | "codigo_sequencia"
    | "garantia"
    | "garantia_ate"
    | "responsavel_id"
    | "responsavel_nome"
    | "empreiteiro_id"
    | "aberto_em"
    | "triagem_em"
    | "visita_agendada_para"
    | "vistoriado_em"
    | "execucao_inicio"
    | "concluido_em"
    | "aceite_em"
    | "encerrado_em"
    | "parecer"
    | "causa"
    | "criado_por"
  >
>;

export interface ChamadoComLocal extends ChamadoResumo {
  local_nome: string;
}

export async function listarChamados(empreendimentoId: string): Promise<ChamadoResumo[]> {
  const { data, error } = await supabase
    .from("at_chamados")
    .select(COLUNAS_LISTA)
    .eq("empreendimento_id", empreendimentoId)
    .order("aberto_em", { ascending: false });
  falhou(error);
  return (data ?? []) as ChamadoResumo[];
}

// Chamados com o nome do local (torre › pavimento › unidade, ou área comum).
export async function listarChamadosComLocal(empreendimentoId: string): Promise<ChamadoComLocal[]> {
  const [cs, locais] = await Promise.all([
    listarChamados(empreendimentoId),
    listarLocais([empreendimentoId]),
  ]);
  return cs.map((c) => {
    const caminho = caminhoDoLocal(locais, c.local_id);
    return { ...c, local_nome: caminho.length ? nomeDoCaminho(caminho) : "Local removido" };
  });
}

export async function chamadosDaUnidade(localId: string): Promise<ChamadoResumo[]> {
  const { data, error } = await supabase
    .from("at_chamados")
    .select(COLUNAS_LISTA)
    .eq("local_id", localId)
    .order("aberto_em", { ascending: false });
  falhou(error);
  return (data ?? []) as ChamadoResumo[];
}

export async function lerChamado(id: string): Promise<Chamado | null> {
  const { data, error } = await supabase.from("at_chamados").select("*").eq("id", id).maybeSingle();
  falhou(error);
  return data as Chamado | null;
}

export async function criarChamado(campos: Tabelas["at_chamados"]["Insert"]): Promise<Chamado> {
  // numero: o banco calcula (AT #1, #2... por empresa)
  const { data, error } = await supabase.from("at_chamados").insert(campos).select("*").single();
  falhou(error);
  return data as Chamado;
}

export async function atualizarChamado(id: string, campos: CamposChamado): Promise<Chamado> {
  const { data, error } = await supabase
    .from("at_chamados")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return data as Chamado;
}

const BUCKET_FOTOS = "at-fotos";

export async function apagarChamado(id: string, fotos: { caminho: string }[]) {
  const { error } = await supabase.from("at_chamados").delete().eq("id", id);
  falhou(error);
  if (fotos.length) await supabase.storage.from(BUCKET_FOTOS).remove(fotos.map((f) => f.caminho));
}

// Exclui vários chamados (fotos e histórico vão junto). Devolve quantos o banco apagou.
export async function apagarChamados(ids: string[]) {
  if (!ids.length) return 0;
  const fotos = await supabase.from("at_fotos").select("chamado_id, caminho").in("chamado_id", ids);
  falhou(fotos.error);
  const { data, error } = await supabase.from("at_chamados").delete().in("id", ids).select("id");
  falhou(error);
  // só as fotos dos chamados que o banco de fato apagou
  const apagados = new Set((data ?? []).map((d) => d.id));
  const caminhos = (fotos.data ?? [])
    .filter((f) => apagados.has(f.chamado_id))
    .map((f) => f.caminho);
  if (caminhos.length) await supabase.storage.from(BUCKET_FOTOS).remove(caminhos);
  return data?.length ?? 0;
}

// ───────────── pessoas (responsável) ─────────────

export interface Pessoa {
  id: string;
  nome: string;
  papel: string;
}
export async function listarPessoas(): Promise<Pessoa[]> {
  const { data, error } = await supabase
    .from("perfis")
    .select("id, nome, papel")
    .eq("ativo", true)
    .order("nome");
  falhou(error);
  return data ?? [];
}

// ───────────── linha do tempo ─────────────

export type Evento = Pick<
  Tabelas["at_eventos"]["Row"],
  "id" | "autor_id" | "tipo" | "status_de" | "status_para" | "comentario" | "created_at" | "publico"
>;
export async function listarEventos(chamadoId: string): Promise<Evento[]> {
  const { data, error } = await supabase
    .from("at_eventos")
    .select("id, autor_id, tipo, status_de, status_para, comentario, created_at, publico")
    .eq("chamado_id", chamadoId)
    .order("created_at");
  falhou(error);
  return data ?? [];
}
// publico = o cliente vê pelo link de acompanhamento
export async function comentar(
  chamadoId: string,
  comentario: string,
  {
    tipo = "comentario",
    publico = false,
  }: { tipo?: "comentario" | "edicao"; publico?: boolean } = {},
) {
  const { error } = await supabase
    .from("at_eventos")
    .insert({ chamado_id: chamadoId, comentario, tipo, publico });
  falhou(error);
}

// ───────────── fotos ─────────────

export interface FotoAt {
  id: string;
  fase: FaseFoto;
  caminho: string;
  legenda: string;
  url: string;
  enviado_por: string | null;
}

export async function listarFotos(chamadoId: string): Promise<FotoAt[]> {
  const { data, error } = await supabase
    .from("at_fotos")
    .select("id, fase, caminho, legenda, enviado_por")
    .eq("chamado_id", chamadoId)
    .order("created_at");
  falhou(error);
  const linhas = data ?? [];
  if (!linhas.length) return [];
  const { data: links } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrls(
    linhas.map((l) => l.caminho),
    3600,
  );
  return linhas.map((l, k) => ({
    ...l,
    fase: l.fase as FaseFoto,
    url: links?.[k]?.signedUrl ?? "",
  }));
}

export async function enviarFotoAt(p: {
  empresaId: string;
  chamado: Pick<Chamado, "id" | "empreendimento_id">;
  fase: FaseFoto;
  arquivo: File;
}) {
  const corpo = await comprimirParaEnvio(p.arquivo);
  const caminho = `${p.empresaId}/${p.chamado.empreendimento_id}/${p.chamado.id}/${p.fase}-${crypto.randomUUID()}.jpg`;
  const { error: e1 } = await supabase.storage
    .from(BUCKET_FOTOS)
    .upload(caminho, corpo, { contentType: "image/jpeg" });
  falhou(e1);
  const { error } = await supabase
    .from("at_fotos")
    .insert({ chamado_id: p.chamado.id, fase: p.fase, caminho });
  if (error) {
    await supabase.storage.from(BUCKET_FOTOS).remove([caminho]);
    throw new Error(error.message);
  }
}

export async function apagarFotoAt(f: Pick<FotoAt, "id" | "caminho">) {
  const { error } = await supabase.from("at_fotos").delete().eq("id", f.id);
  falhou(error);
  await supabase.storage.from(BUCKET_FOTOS).remove([f.caminho]);
}

// ───────────── custos (só admin e engenheiro; para os outros o banco não devolve nada) ─────────────

export type Custos = Pick<
  Tabelas["at_custos"]["Row"],
  "material" | "mao_de_obra" | "empreiteiro" | "materiais" | "observacao"
>;
export async function lerCustos(chamadoId: string): Promise<Custos | null> {
  const { data, error } = await supabase
    .from("at_custos")
    .select("material, mao_de_obra, empreiteiro, materiais, observacao")
    .eq("chamado_id", chamadoId)
    .maybeSingle();
  falhou(error);
  return data;
}
export async function salvarCustos(chamadoId: string, c: Custos) {
  const { error } = await supabase
    .from("at_custos")
    .upsert({ chamado_id: chamadoId, ...c }, { onConflict: "chamado_id" });
  falhou(error);
}
export async function custosDosChamados(chamadoIds: string[]) {
  if (!chamadoIds.length) return [];
  const { data, error } = await supabase
    .from("at_custos")
    .select("chamado_id, material, mao_de_obra, empreiteiro")
    .in("chamado_id", chamadoIds);
  falhou(error);
  return data ?? [];
}

// ───────────── data de entrega (vistoria de entrega da unidade) ─────────────

// A vistoria de entrega mais recente aprovada da unidade (senão, a mais recente com data).
export async function entregaDaUnidade(localId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("delivery_inspections")
    .select("data, created_at")
    .eq("local_id", localId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return null;
  const comData = (data ?? [])
    .map((d) => d.data as { unit?: { date?: string }; result?: string } | null)
    .filter((d): d is { unit: { date: string }; result?: string } =>
      /^\d{4}-\d{2}-\d{2}$/.test(d?.unit?.date ?? ""),
    );
  const aprovada = comData.find((d) => (d.result ?? "").startsWith("Aprovado"));
  return (aprovada ?? comData[0])?.unit.date ?? null;
}

// ───────────── rastreabilidade: FVS e tarefas do local ─────────────

export interface FvsDoLocal {
  id: string;
  numero: number;
  status: string;
  data: string;
  modelo: string;
  codigos: string[];
  empreiteiro: string | null;
  inspetorId: string | null;
}
export interface TarefaDoLocal {
  id: string;
  nome: string;
  codigo: string;
  inicio: string;
  termino: string;
  concluidaEm: string | null;
  executado: number;
  empreiteiro: string | null;
}

export async function rastreabilidade(
  localId: string,
): Promise<{ fvs: FvsDoLocal[]; tarefas: TarefaDoLocal[] }> {
  const [i, t, e] = await Promise.all([
    supabase
      .from("inspecoes")
      .select(
        "id, numero, status, created_at, concluida_em, inspetor_id, empreiteiro_id, modelos_fvs(nome, codigos_sequencia)",
      )
      .eq("local_id", localId)
      .order("created_at", { ascending: false }),
    supabase
      .from("lp_tarefas")
      .select(
        "id, nome, codigo_sequencia, inicio, termino, concluida_em, executado, empreiteiro_id",
      )
      .eq("local_id", localId)
      .order("termino", { ascending: false }),
    supabase.from("empreiteiros").select("id, nome"),
  ]);
  falhou(i.error);
  falhou(t.error);
  const nomes = new Map((e.data ?? []).map((x) => [x.id, x.nome]));
  return {
    fvs: (i.data ?? []).map((r) => {
      const m = r.modelos_fvs as unknown as { nome: string; codigos_sequencia: string[] } | null;
      return {
        id: r.id,
        numero: r.numero,
        status: r.status,
        data: (r.concluida_em ?? r.created_at).slice(0, 10),
        modelo: m?.nome ?? "—",
        codigos: m?.codigos_sequencia ?? [],
        empreiteiro: r.empreiteiro_id ? (nomes.get(r.empreiteiro_id) ?? null) : null,
        inspetorId: r.inspetor_id,
      };
    }),
    tarefas: (t.data ?? []).map((r) => ({
      id: r.id,
      nome: r.nome,
      codigo: r.codigo_sequencia,
      inicio: r.inicio,
      termino: r.termino,
      concluidaEm: r.concluida_em,
      executado: Number(r.executado),
      empreiteiro: r.empreiteiro_id ? (nomes.get(r.empreiteiro_id) ?? null) : null,
    })),
  };
}

// ───────────── link do cliente (portal: só acompanhamento) ─────────────

export const linkDoCliente = (token: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/acompanhar/${token}`;

// Novo link: o anterior deixa de funcionar.
export async function renovarLinkDoCliente(chamadoId: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return atualizarChamado(chamadoId, { token_publico: token });
}

export interface ChamadoPublico {
  numero: number;
  status: StatusAt;
  empresa: string;
  empreendimento: string;
  local: string;
  sistema: string;
  descricao: string;
  garantia: string;
  garantia_ate: string | null;
  aberto_em: string;
  triagem_em: string | null;
  visita_agendada_para: string | null;
  vistoriado_em: string | null;
  parecer: string | null;
  execucao_inicio: string | null;
  concluido_em: string | null;
  encerrado_em: string | null;
  justificativa: string;
  solucao: string;
  eventos: {
    tipo: string;
    status_de: string | null;
    status_para: string | null;
    comentario: string;
    em: string;
  }[];
}

// Funciona sem login: o banco só devolve o que o cliente pode ver.
export async function chamadoPublico(token: string): Promise<ChamadoPublico | null> {
  const { data, error } = await supabase.rpc("chamado_publico", { p_token: token });
  falhou(error);
  return (data as unknown as ChamadoPublico | null) ?? null;
}

// ───────────── feriados (SLA em dias úteis) ─────────────

export interface Feriado {
  data: string;
  nome: string;
}
export async function listarFeriadosDaEmpresa(): Promise<Feriado[]> {
  const { data, error } = await supabase.from("at_feriados").select("data, nome").order("data");
  falhou(error);
  return data ?? [];
}
export async function salvarFeriado(f: Feriado, empresaId: string) {
  const { error } = await supabase
    .from("at_feriados")
    .upsert(
      { ...f, nome: f.nome.trim(), empresa_id: empresaId },
      { onConflict: "empresa_id,data" },
    );
  falhou(error);
}
export async function apagarFeriado(data: string) {
  const { error } = await supabase.from("at_feriados").delete().eq("data", data);
  falhou(error);
}
// Nacionais (do ano anterior ao seguinte) + os da empresa.
export async function feriadosParaSla(): Promise<Set<string>> {
  const ano = new Date().getFullYear();
  const nacionais = [ano - 1, ano, ano + 1].flatMap((a) => feriadosNacionais(a).map((f) => f.data));
  const daEmpresa = await listarFeriadosDaEmpresa().catch(() => []);
  return new Set([...nacionais, ...daEmpresa.map((f) => f.data)]);
}

// ───────────── prazo por empreendimento e entrega das áreas comuns ─────────────

export interface AjustePrazo {
  sistema_id: string;
  prazo_anos: number;
}
export async function listarPrazosDoEmpreendimento(
  empreendimentoId: string,
): Promise<AjustePrazo[]> {
  const { data, error } = await supabase
    .from("at_prazos_empreendimento")
    .select("sistema_id, prazo_anos")
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  return data ?? [];
}
// prazo null = volta a usar o prazo da empresa
export async function salvarPrazoDoEmpreendimento(
  empreendimentoId: string,
  sistemaId: string,
  prazo: number | null,
) {
  const { error } =
    prazo === null
      ? await supabase
          .from("at_prazos_empreendimento")
          .delete()
          .eq("empreendimento_id", empreendimentoId)
          .eq("sistema_id", sistemaId)
      : await supabase
          .from("at_prazos_empreendimento")
          .upsert(
            { empreendimento_id: empreendimentoId, sistema_id: sistemaId, prazo_anos: prazo },
            { onConflict: "empreendimento_id,sistema_id" },
          );
  falhou(error);
}

export async function lerEntregaAreasComuns(empreendimentoId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("empreendimentos")
    .select("entrega_areas_comuns")
    .eq("id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  return data?.entrega_areas_comuns ?? null;
}
export async function salvarEntregaAreasComuns(empreendimentoId: string, data: string | null) {
  const { error } = await supabase
    .from("empreendimentos")
    .update({ entrega_areas_comuns: data })
    .eq("id", empreendimentoId);
  falhou(error);
}

// ───────────── cobrança do reparo ao empreiteiro ─────────────

export type Cobranca = Pick<
  Tabelas["at_cobrancas"]["Row"],
  | "id"
  | "chamado_id"
  | "contrato_id"
  | "valor"
  | "descricao"
  | "status"
  | "medicao_id"
  | "aprovada_em"
>;
const COLUNAS_COBRANCA =
  "id, chamado_id, contrato_id, valor, descricao, status, medicao_id, aprovada_em";

export async function lerCobranca(chamadoId: string): Promise<Cobranca | null> {
  const { data, error } = await supabase
    .from("at_cobrancas")
    .select(COLUNAS_COBRANCA)
    .eq("chamado_id", chamadoId)
    .maybeSingle();
  falhou(error);
  return data;
}

export async function proporCobranca(c: {
  empreendimento_id: string;
  chamado_id: string;
  contrato_id: string;
  valor: number;
  descricao: string;
}) {
  const { error } = await supabase.from("at_cobrancas").insert(c);
  falhou(error);
}

export async function atualizarCobranca(
  id: string,
  campos: Partial<Pick<Cobranca, "status" | "valor" | "descricao">>,
) {
  const { error } = await supabase.from("at_cobrancas").update(campos).eq("id", id);
  falhou(error);
}

export async function apagarCobranca(id: string) {
  const { error } = await supabase.from("at_cobrancas").delete().eq("id", id);
  falhou(error);
}

export interface CobrancaDoContrato extends Cobranca {
  chamadoNumero: number;
}
// Aprovadas (para descontar) e as já descontadas nesta medição.
export async function cobrancasDoContrato(
  contratoId: string,
  medicaoId: string,
): Promise<CobrancaDoContrato[]> {
  const { data, error } = await supabase
    .from("at_cobrancas")
    .select(`${COLUNAS_COBRANCA}, at_chamados(numero)`)
    .eq("contrato_id", contratoId)
    .in("status", ["aprovada", "descontada"]);
  falhou(error);
  return (data ?? [])
    .filter((c) => c.status === "aprovada" || c.medicao_id === medicaoId)
    .map((c) => {
      const { at_chamados, ...resto } = c as typeof c & { at_chamados: { numero: number } | null };
      return { ...resto, chamadoNumero: at_chamados?.numero ?? 0 };
    });
}

export async function descontarCobranca(cobrancaId: string, medicaoId: string) {
  const { error } = await supabase.rpc("descontar_cobranca", {
    p_cobranca: cobrancaId,
    p_medicao: medicaoId,
  });
  falhou(error);
}
export async function removerCobrancaDaMedicao(cobrancaId: string) {
  const { error } = await supabase.rpc("remover_cobranca_da_medicao", { p_cobranca: cobrancaId });
  falhou(error);
}

// Chamados em aberto do empreendimento (card da tela de início).
export async function contarChamadosAbertos(empreendimentoId: string): Promise<number> {
  const { count, error } = await supabase
    .from("at_chamados")
    .select("id", { count: "exact", head: true })
    .eq("empreendimento_id", empreendimentoId)
    .not("status", "in", "(concluido,cancelado,improcedente)");
  falhou(error);
  return count ?? 0;
}
