// Gestão de Suprimentos no Supabase: quadro único da empresa, demandas (cartões) com itens,
// cotações, comentários, anexos (bucket "suprimentos"), histórico, e-mails enviados, lead times e
// configuração. O envio de e-mail passa pela Edge Function "enviar-email-suprimentos".
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { compressImage } from "./imagens";
import { caminhoProjeto } from "./projetos";

type Tabelas = Database["public"]["Tables"];
const BUCKET = "suprimentos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export type ListaSup = Tabelas["sup_listas"]["Row"];
export type DemandaRow = Tabelas["sup_demandas"]["Row"];
export type ItemDemanda = Tabelas["sup_demanda_itens"]["Row"];
export type Cotacao = Tabelas["sup_cotacoes"]["Row"];
export type ComentarioSup = Tabelas["sup_comentarios"]["Row"];
export type AnexoSup = Tabelas["sup_anexos"]["Row"];
export type HistoricoSup = Tabelas["sup_historico"]["Row"];
export type EnvioEmail = Tabelas["sup_envios_email"]["Row"];
export type LeadTimeRow = Tabelas["sup_lead_times"]["Row"];
export type ConfigSup = Tabelas["sup_config"]["Row"];

export type CamposDemanda = Partial<
  Omit<
    DemandaRow,
    "id" | "empresa_id" | "numero" | "created_at" | "updated_at" | "concluido_em" | "quadro_id"
  >
>;

// Demanda com as contagens da face do cartão.
export interface Demanda extends Omit<DemandaRow, "valor_estimado" | "valor_comprado"> {
  valor_estimado: number | null;
  valor_comprado: number | null;
  itens: number;
  comentarios: number;
  anexos: number;
}

const COLUNAS = "*, sup_demanda_itens(count), sup_comentarios(count), sup_anexos(count)" as const;
type ComContagens = DemandaRow & {
  sup_demanda_itens: { count: number }[] | null;
  sup_comentarios: { count: number }[] | null;
  sup_anexos: { count: number }[] | null;
};
const numOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));
function normalizar(c: ComContagens): Demanda {
  const { sup_demanda_itens, sup_comentarios, sup_anexos, ...d } = c;
  return {
    ...d,
    ordem: Number(d.ordem),
    valor_estimado: numOuNulo(d.valor_estimado),
    valor_comprado: numOuNulo(d.valor_comprado),
    itens: sup_demanda_itens?.[0]?.count ?? 0,
    comentarios: sup_comentarios?.[0]?.count ?? 0,
    anexos: sup_anexos?.[0]?.count ?? 0,
  };
}

// ───────────── quadro ─────────────

// Cria (no 1º acesso) a configuração, os lead times padrão e o quadro com as listas.
export async function prepararSuprimentos(): Promise<string> {
  const { data, error } = await supabase.rpc("sup_preparar");
  falhou(error);
  return data as string;
}

export interface DadosQuadroSup {
  quadroId: string;
  listas: ListaSup[];
  demandas: Demanda[];
}

export async function carregarQuadroSup(): Promise<DadosQuadroSup> {
  const quadroId = await prepararSuprimentos();
  const [l, d] = await Promise.all([
    supabase.from("sup_listas").select("*").eq("quadro_id", quadroId).order("ordem"),
    supabase
      .from("sup_demandas")
      .select(COLUNAS)
      .eq("quadro_id", quadroId)
      .eq("arquivado", false)
      .order("ordem"),
  ]);
  falhou(l.error);
  falhou(d.error);
  return {
    quadroId,
    listas: (l.data ?? []).map((x) => ({ ...x, ordem: Number(x.ordem) })),
    demandas: ((d.data ?? []) as unknown as ComContagens[]).map(normalizar),
  };
}

export async function atualizarListaSup(
  id: string,
  campos: Partial<Pick<ListaSup, "nome" | "ordem" | "limite_wip" | "conclusao">>,
) {
  const { error } = await supabase.from("sup_listas").update(campos).eq("id", id);
  falhou(error);
}
export async function criarListaSup(quadroId: string, nome: string, ordem: number) {
  const { data, error } = await supabase
    .from("sup_listas")
    .insert({ quadro_id: quadroId, nome, ordem })
    .select("*")
    .single();
  falhou(error);
  return { ...data!, ordem: Number(data!.ordem) };
}
export async function apagarListaSup(id: string) {
  const { error } = await supabase.from("sup_listas").delete().eq("id", id);
  if (error)
    throw new Error(
      /foreign key|violates/i.test(error.message)
        ? "A lista tem demandas: mova-as antes de apagar."
        : error.message,
    );
}

// ───────────── demandas ─────────────

export interface NovoItem {
  insumo_codigo: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  especificacao: string;
  tipo_linha?: "material" | "mao_de_obra";
  est_item_id?: string | null;
}

export async function criarDemanda(
  d: CamposDemanda & {
    empreendimento_id: string;
    quadro_id: string;
    lista_id: string;
    titulo: string;
    solicitante_id: string;
  },
  itens: NovoItem[],
): Promise<Demanda> {
  const { data, error } = await supabase
    .from("sup_demandas")
    .insert({ ...d, titulo: d.titulo.trim() })
    .select("*")
    .single();
  falhou(error);
  if (itens.length) {
    const { error: e2 } = await supabase.from("sup_demanda_itens").insert(
      itens.map((i, k) => ({
        demanda_id: data!.id,
        insumo_codigo: i.insumo_codigo,
        descricao: i.descricao.trim(),
        unidade: i.unidade.trim(),
        quantidade: i.quantidade,
        especificacao: i.especificacao.trim(),
        tipo_linha: i.tipo_linha ?? "material",
        est_item_id: i.est_item_id ?? null,
        ordem: k + 1,
      })),
    );
    falhou(e2);
  }
  void sincronizarRestricoes();
  return lerDemanda(data!.id).then((x) => x!);
}

export async function lerDemanda(id: string): Promise<Demanda | null> {
  const { data, error } = await supabase
    .from("sup_demandas")
    .select(COLUNAS)
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  return data ? normalizar(data as unknown as ComContagens) : null;
}

export async function atualizarDemanda(id: string, campos: CamposDemanda): Promise<DemandaRow> {
  const { data, error } = await supabase
    .from("sup_demandas")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();
  if (error)
    throw new Error(
      error.code === "42501" || /suprimentos muda/i.test(error.message)
        ? "Só o setor de suprimentos muda a situação, o pedido e o responsável da demanda."
        : error.message,
    );
  void sincronizarRestricoes();
  return { ...data!, ordem: Number(data!.ordem) };
}

export const moverDemanda = (id: string, listaId: string, ordem: number) =>
  atualizarDemanda(id, { lista_id: listaId, ordem });

export async function apagarDemanda(id: string) {
  const { data: anexos } = await supabase.from("sup_anexos").select("caminho").eq("demanda_id", id);
  const { error } = await supabase.from("sup_demandas").delete().eq("id", id);
  falhou(error);
  const caminhos = (anexos ?? []).map((a) => a.caminho);
  if (caminhos.length) await supabase.storage.from(BUCKET).remove(caminhos);
}

export async function sincronizarRestricoes() {
  await supabase.rpc("sup_sincronizar_restricoes");
}

// Contagens do card da tela de início (RLS: a obra vê as suas; suprimentos, todas).
export async function demandasParaResumo(empreendimentoId: string | null) {
  let q = supabase
    .from("sup_demandas")
    .select(
      "data_necessaria, data_limite_pedido, data_pedido, data_prevista_entrega, data_entrega_real, sup_listas(etapa)",
    )
    .eq("arquivado", false)
    .is("data_entrega_real", null);
  if (empreendimentoId) q = q.eq("empreendimento_id", empreendimentoId);
  const { data, error } = await q;
  falhou(error);
  return (data ?? []).filter(
    (d) => (d.sup_listas as { etapa: string | null } | null)?.etapa !== "cancelada",
  );
}

export async function demandasDaTarefa(tarefaId: string) {
  const { data, error } = await supabase
    .from("sup_demandas")
    .select(
      "id, numero, titulo, prioridade, data_necessaria, data_limite_pedido, data_pedido, data_prevista_entrega, data_entrega_real, fornecedor, sup_listas(nome, etapa)",
    )
    .eq("tarefa_id", tarefaId)
    .eq("arquivado", false)
    .order("numero");
  falhou(error);
  return data ?? [];
}

// ───────────── detalhe: itens, cotações, comentários, anexos, histórico, e-mails ─────────────

export interface DetalheDemanda {
  itens: ItemDemanda[];
  cotacoes: Cotacao[];
  comentarios: ComentarioSup[];
  anexos: AnexoSup[];
  historico: HistoricoSup[];
  envios: EnvioEmail[];
}

export async function carregarDetalheSup(demandaId: string): Promise<DetalheDemanda> {
  const [it, co, cm, an, hi, en] = await Promise.all([
    supabase.from("sup_demanda_itens").select("*").eq("demanda_id", demandaId).order("ordem"),
    supabase.from("sup_cotacoes").select("*").eq("demanda_id", demandaId).order("created_at"),
    supabase.from("sup_comentarios").select("*").eq("demanda_id", demandaId).order("created_at"),
    supabase.from("sup_anexos").select("*").eq("demanda_id", demandaId).order("created_at"),
    supabase.from("sup_historico").select("*").eq("demanda_id", demandaId).order("em"),
    supabase.from("sup_envios_email").select("*").eq("demanda_id", demandaId).order("enviado_em"),
  ]);
  for (const r of [it, co, cm, an, hi, en]) falhou(r.error);
  return {
    itens: (it.data ?? []).map((i) => ({
      ...i,
      quantidade: Number(i.quantidade),
      quantidade_entregue: Number(i.quantidade_entregue),
    })),
    cotacoes: (co.data ?? []).map((c) => ({ ...c, valor: numOuNulo(c.valor) })),
    comentarios: cm.data ?? [],
    anexos: an.data ?? [],
    historico: hi.data ?? [],
    envios: en.data ?? [],
  };
}

export async function salvarItem(
  demandaId: string,
  item: Partial<ItemDemanda> & { id?: string },
): Promise<ItemDemanda> {
  const campos = {
    insumo_codigo: item.insumo_codigo ?? "",
    descricao: (item.descricao ?? "").trim(),
    unidade: (item.unidade ?? "").trim(),
    quantidade: Number(item.quantidade),
    especificacao: (item.especificacao ?? "").trim(),
    quantidade_entregue: Number(item.quantidade_entregue ?? 0),
    tipo_linha: item.tipo_linha ?? "material",
    ordem: item.ordem ?? 0,
  };
  const q = item.id
    ? supabase.from("sup_demanda_itens").update(campos).eq("id", item.id)
    : supabase.from("sup_demanda_itens").insert({ ...campos, demanda_id: demandaId });
  const { data, error } = await q.select("*").single();
  falhou(error);
  return {
    ...data!,
    quantidade: Number(data!.quantidade),
    quantidade_entregue: Number(data!.quantidade_entregue),
  };
}

export async function apagarItem(id: string) {
  const { error } = await supabase.from("sup_demanda_itens").delete().eq("id", id);
  falhou(error);
}

export async function salvarCotacao(
  c: Pick<Cotacao, "demanda_id" | "fornecedor"> &
    Partial<
      Pick<
        Cotacao,
        "valor" | "prazo_entrega_dias" | "condicao_pagamento" | "observacao" | "escolhida"
      >
    > & {
      id?: string;
    },
  anexo?: { arquivo: File; empresaId: string; empreendimentoId: string } | null,
): Promise<Cotacao> {
  let extra: Partial<Cotacao> = {};
  if (anexo) {
    const caminho = caminhoProjeto(
      anexo.empresaId,
      anexo.empreendimentoId,
      c.demanda_id,
      anexo.arquivo.name,
    );
    const up = await supabase.storage.from(BUCKET).upload(caminho, anexo.arquivo, {
      contentType: anexo.arquivo.type || "application/octet-stream",
    });
    falhou(up.error);
    extra = { anexo_path: caminho, anexo_nome: anexo.arquivo.name };
  }
  const { id, ...campos } = c;
  const q = id
    ? supabase
        .from("sup_cotacoes")
        .update({ ...campos, ...extra })
        .eq("id", id)
    : supabase.from("sup_cotacoes").insert({ ...campos, ...extra });
  const { data, error } = await q.select("*").single();
  falhou(error);
  return { ...data!, valor: numOuNulo(data!.valor) };
}

export async function apagarCotacao(c: Pick<Cotacao, "id" | "anexo_path">) {
  const { error } = await supabase.from("sup_cotacoes").delete().eq("id", c.id);
  falhou(error);
  if (c.anexo_path) await supabase.storage.from(BUCKET).remove([c.anexo_path]);
}

export async function comentarSup(
  demandaId: string,
  texto: string,
  mencoes: string[],
  autorId: string,
) {
  const { data, error } = await supabase
    .from("sup_comentarios")
    .insert({ demanda_id: demandaId, texto: texto.trim(), mencoes, autor_id: autorId })
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function apagarComentarioSup(id: string) {
  const { error } = await supabase.from("sup_comentarios").delete().eq("id", id);
  falhou(error);
}

export async function anexarSup(
  d: Pick<DemandaRow, "id" | "empresa_id" | "empreendimento_id">,
  arquivo: File,
  categoria: AnexoSup["categoria"],
  enviadoPor: string,
): Promise<AnexoSup> {
  let corpo: Blob = arquivo;
  let nome = arquivo.name || "arquivo";
  let tipo = arquivo.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(tipo)) {
    corpo = await (await fetch(await compressImage(arquivo))).blob();
    tipo = "image/jpeg";
    nome = nome.replace(/\.[^.]+$/, "") + ".jpg";
  }
  const caminho = caminhoProjeto(d.empresa_id, d.empreendimento_id, d.id, nome);
  const up = await supabase.storage.from(BUCKET).upload(caminho, corpo, { contentType: tipo });
  falhou(up.error);
  const { data, error } = await supabase
    .from("sup_anexos")
    .insert({
      demanda_id: d.id,
      nome,
      caminho,
      tamanho: corpo.size,
      tipo_mime: tipo,
      categoria,
      enviado_por: enviadoPor,
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    throw new Error(error.message);
  }
  return data!;
}

export async function apagarAnexoSup(a: Pick<AnexoSup, "id" | "caminho">) {
  const { data, error } = await supabase.from("sup_anexos").delete().eq("id", a.id).select("id");
  falhou(error);
  if (!data?.length) throw new Error("Só quem enviou (ou suprimentos/admin) pode apagar.");
  await supabase.storage.from(BUCKET).remove([a.caminho]);
}

export async function urlsSup(caminhos: string[]): Promise<Record<string, string>> {
  const validos = [...new Set(caminhos.filter(Boolean))];
  if (!validos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(validos, 3600);
  if (error) return {};
  const pares: [string, string][] = [];
  for (const d of data ?? []) if (d.path && d.signedUrl) pares.push([d.path, d.signedUrl]);
  return Object.fromEntries(pares);
}

export async function baixarSup(caminho: string, nome: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(caminho, 600, { download: nome });
  falhou(error);
  return data!.signedUrl;
}

// ───────────── pessoas, configuração e lead times ─────────────

export interface Pessoa {
  id: string;
  nome: string;
  papel: string;
}

export async function listarPessoasSup(): Promise<Pessoa[]> {
  const { data, error } = await supabase
    .from("perfis")
    .select("id, nome, papel")
    .eq("ativo", true)
    .order("nome");
  falhou(error);
  return data ?? [];
}

export const compradores = (ps: Pessoa[]) =>
  ps.filter((p) => p.papel === "suprimentos" || p.papel === "admin_empresa");

export async function definirPapelSuprimentos(perfilId: string, comprador: boolean) {
  const { error } = await supabase
    .from("perfis")
    .update({ papel: comprador ? "suprimentos" : "inspetor" })
    .eq("id", perfilId);
  falhou(error);
}

export async function lerConfigSup(): Promise<ConfigSup> {
  await prepararSuprimentos();
  const { data, error } = await supabase.from("sup_config").select("*").maybeSingle();
  falhou(error);
  return data!;
}

export async function salvarConfigSup(
  campos: Partial<Omit<ConfigSup, "empresa_id" | "updated_at">>,
) {
  const { data: cfg } = await supabase.from("sup_config").select("empresa_id").maybeSingle();
  const { error } = await supabase
    .from("sup_config")
    .update(campos)
    .eq("empresa_id", cfg!.empresa_id);
  falhou(error);
}

export async function listarLeadTimes(): Promise<LeadTimeRow[]> {
  const { data, error } = await supabase
    .from("sup_lead_times")
    .select("*")
    .order("categoria")
    .order("insumo_codigo");
  falhou(error);
  return data ?? [];
}

export type CamposLeadTime = Pick<
  LeadTimeRow,
  | "categoria"
  | "insumo_codigo"
  | "insumo_descricao"
  | "palavras"
  | "prazo_cotacao"
  | "prazo_aprovacao"
  | "prazo_entrega"
>;

export async function salvarLeadTime(l: CamposLeadTime & { id?: string }) {
  const { id, ...campos } = l;
  const q = id
    ? supabase.from("sup_lead_times").update(campos).eq("id", id)
    : supabase.from("sup_lead_times").insert(campos);
  const { error } = await q;
  if (error)
    throw new Error(
      /duplicate|unique/i.test(error.message)
        ? "Já existe esse lead time (categoria/insumo)."
        : error.message,
    );
}

export async function apagarLeadTime(id: string) {
  const { error } = await supabase.from("sup_lead_times").delete().eq("id", id);
  falhou(error);
}

export async function feriadosSup(): Promise<Set<string>> {
  const { feriadosParaSla } = await import("./assistencia-store");
  return feriadosParaSla().catch(() => new Set<string>());
}

// ───────────── busca de insumos (cadastro da empresa + SINAPI mais recente) ─────────────

export interface InsumoBusca {
  codigo: string;
  descricao: string;
  unidade: string;
  fonte: "empresa" | "sinapi";
}

export async function buscarInsumosSup(termo: string, limite = 15): Promise<InsumoBusca[]> {
  const t = termo.trim();
  if (t.length < 2) return [];
  const palavras = t
    .split(/\s+/)
    .filter((p) => p.length > 1)
    .slice(0, 4);
  let qe = supabase
    .from("insumos_empresa")
    .select("codigo, descricao, unidade")
    .eq("tipo", "insumo");
  for (const p of palavras) qe = qe.ilike("descricao", `%${p}%`);
  const ref = await supabase
    .from("sinapi_referencias")
    .select("id")
    .order("mes_referencia", { ascending: false })
    .limit(1)
    .maybeSingle();
  let qs = ref.data
    ? supabase
        .from("sinapi_insumos")
        .select("codigo, descricao, unidade")
        .eq("referencia_id", ref.data.id)
    : null;
  if (qs) for (const p of palavras) qs = qs.ilike("descricao", `%${p}%`);
  const [e, s] = await Promise.all([
    qe.limit(limite),
    qs ? qs.limit(limite) : Promise.resolve({ data: [], error: null }),
  ]);
  return [
    ...(e.data ?? []).map((x) => ({ ...x, fonte: "empresa" as const })),
    ...((s.data ?? []) as { codigo: string; descricao: string; unidade: string }[]).map((x) => ({
      ...x,
      fonte: "sinapi" as const,
    })),
  ].slice(0, limite);
}

// Itens do orçamento aprovado do empreendimento (para "Criar a partir do orçamento").
export async function itensDoOrcamentoVigente(empreendimentoId: string) {
  const { data: orcs, error } = await supabase
    .from("orcamentos")
    .select("id, nome, status, aprovado_em, created_at, substituido")
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  const { orcamentoVigente } = await import("./orcamento");
  const vig =
    orcamentoVigente(orcs ?? []) ??
    (orcs ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!vig) return { orcamento: null, itens: [] };
  const { data: itens, error: e2 } = await supabase
    .from("orcamento_itens")
    .select(
      "id, numero, codigo, descricao, unidade, quantidade, custo_unitario, codigo_sequencia, tipo",
    )
    .eq("orcamento_id", vig.id)
    .eq("tipo", "item")
    .order("ordem");
  falhou(e2);
  return {
    orcamento: vig,
    itens: (itens ?? []).map((i) => ({
      ...i,
      quantidade: Number(i.quantidade),
      custo_unitario: Number(i.custo_unitario),
    })),
  };
}

// ───────────── e-mail (Edge Function) ─────────────

export const NAO_CONFIGURADO = "Envio de e-mail não configurado";

async function chamarFuncao<T>(corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("enviar-email-suprimentos", {
    body: corpo,
  });
  if (error) {
    // o corpo da resposta de erro traz a mensagem clara da função
    const ctx = (error as { context?: Response }).context;
    let msg = error.message;
    try {
      const j = ctx ? await ctx.json() : null;
      if (j?.erro) msg = j.erro;
      if (j && j.configurado === false) msg = `${NAO_CONFIGURADO}. ${j.erro ?? ""}`.trim();
    } catch {
      /* sem corpo */
    }
    if (/Failed to send a request|FunctionsFetchError|404/i.test(msg))
      msg = `${NAO_CONFIGURADO}: a função de e-mail ainda não foi publicada no Supabase.`;
    throw new Error(msg);
  }
  return data as T;
}

export const emailConfigurado = () =>
  chamarFuncao<{ configurado: boolean; mensagem: string }>({ tipo: "config" });

export interface PedidoEnvio {
  demanda_id: string;
  responsavel_id?: string | null;
  destinatarios_ids?: string[];
  emails?: string[];
  mensagem?: string;
}

export const previaEmail = (p: PedidoEnvio) =>
  chamarFuncao<{
    previa: { assunto: string; html: string };
    para: string[];
    copia: string[];
    configurado: boolean;
  }>({
    tipo: "demanda",
    previa: true,
    ...p,
  });

export const enviarEmailDemanda = (p: PedidoEnvio) =>
  chamarFuncao<{ ok: true; para: string[]; copia: string[] }>({ tipo: "demanda", ...p });

export const avisarStatus = (
  demandaId: string,
  evento: "em_cotacao" | "pedido_emitido" | "entregue" | "entregue_parcial",
) => chamarFuncao<{ ok: true }>({ tipo: "status", demanda_id: demandaId, evento });

// Pedido de compra: avisa os solicitantes das requisições atendidas (emitido ou chegou na obra).
export const avisarPedido = (ocId: string, evento: "pedido_emitido" | "entregue") =>
  chamarFuncao<{ ok: true; enviados: number }>({ tipo: "aviso_oc", oc_id: ocId, evento });

// Envia o pedido de compra (PDF em anexo) ao e-mail do fornecedor e marca como enviado.
export const enviarPedidoFornecedor = (ocId: string, pdfBase64: string, mensagem = "") =>
  chamarFuncao<{ ok: true; para: string[] }>({
    tipo: "pedido_fornecedor",
    oc_id: ocId,
    pdf: pdfBase64,
    mensagem,
  });

// Divergência no recebimento: avisa o comprador do pedido (e o e-mail do setor).
export const avisarDivergencia = (ocId: string, recebimentoId: string) =>
  chamarFuncao<{ ok: true }>({ tipo: "divergencia", oc_id: ocId, recebimento_id: recebimentoId });

// Os avisos automáticos não travam o fluxo: falha (ou e-mail não configurado) vira só um texto.
export async function avisoSilencioso(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
