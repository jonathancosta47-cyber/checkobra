// Estoque no Supabase. Toda movimentação passa pelas funções do banco (registrar_movimento,
// est_transferir, est_estornar…): o front nunca grava saldo, lote nem movimento direto.
// Arquivos (foto da NF, assinatura de quem retirou) no bucket privado "estoque".
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { comprimirParaEnvio, dataUrlParaBlob } from "./imagens";
import type { Movimento, TipoMovimento } from "./estoque";

type Tabelas = Database["public"]["Tables"];
const BUCKET = "estoque";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export type Almoxarifado = Tabelas["est_almoxarifados"]["Row"];
export type LocalEstoque = Tabelas["est_locais"]["Row"];
export type ItemEstoqueRow = Tabelas["est_itens"]["Row"];
export type ConfigEstoque = Tabelas["est_config"]["Row"];
export type TransferenciaRow = Tabelas["est_transferencias"]["Row"];
export type InventarioRow = Tabelas["est_inventarios"]["Row"];
export type RequisicaoRow = Tabelas["est_requisicoes"]["Row"];

export interface Parametro {
  item_id: string;
  almoxarifado_id: string;
  estoque_minimo: number;
  ponto_de_pedido: number;
  local_id: string | null;
}
export interface SaldoRow {
  almoxarifado_id: string;
  item_id: string;
  quantidade: number;
  custo_medio: number;
  ultima_entrada: string | null;
  ultima_saida: string | null;
}
export interface LoteRow {
  almoxarifado_id: string;
  item_id: string;
  lote: string;
  validade: string | null;
  quantidade: number;
  created_at: string;
}
export interface MovimentoRow extends Movimento {
  almoxarifado_id: string;
  empreendimento_id: string | null;
  item_id: string;
  local_id: string | null;
  usuario_id: string | null;
  observacao: string;
  demanda_id: string | null;
  nota_fiscal: string;
  fornecedor: string;
  foto_nf_path: string | null;
  tarefa_id: string | null;
  codigo_sequencia: string;
  pavimento: string;
  local_obra_id: string | null;
  empreiteiro_id: string | null;
  retirado_por: string;
  assinatura_path: string | null;
  inventario_id: string | null;
  requisicao_id: string | null;
}

// ───────────── preparo, almoxarifados e configuração ─────────────

export async function prepararEstoque(empreendimentoId: string): Promise<string> {
  const { data, error } = await supabase.rpc("est_preparar", {
    p_empreendimento: empreendimentoId,
  });
  falhou(error);
  return data as string;
}

export async function listarAlmoxarifados(): Promise<Almoxarifado[]> {
  const { data, error } = await supabase
    .from("est_almoxarifados")
    .select("*")
    .order("empreendimento_id", { nullsFirst: true })
    .order("nome");
  falhou(error);
  return data ?? [];
}

export async function salvarAlmoxarifado(
  id: string | null,
  d: Partial<Pick<Almoxarifado, "nome" | "responsavel_id" | "ativo" | "empreendimento_id">>,
) {
  const q = id
    ? supabase.from("est_almoxarifados").update(d).eq("id", id).select("*").single()
    : supabase
        .from("est_almoxarifados")
        .insert({ nome: d.nome ?? "Almoxarifado", ...d })
        .select("*")
        .single();
  const { data, error } = await q;
  falhou(error);
  return data!;
}

export async function lerConfigEstoque(empreendimentoId: string): Promise<ConfigEstoque | null> {
  const { data, error } = await supabase
    .from("est_config")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  return data;
}

export async function salvarConfigEstoque(
  empreendimentoId: string,
  d: Partial<
    Pick<ConfigEstoque, "permite_saldo_negativo" | "reposicao" | "exige_aprovacao_requisicao">
  >,
) {
  const { data, error } = await supabase
    .from("est_config")
    .update(d)
    .eq("empreendimento_id", empreendimentoId)
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function listarLocais(almoxIds: string[]): Promise<LocalEstoque[]> {
  if (!almoxIds.length) return [];
  const { data, error } = await supabase
    .from("est_locais")
    .select("*")
    .in("almoxarifado_id", almoxIds)
    .order("nome");
  falhou(error);
  return data ?? [];
}

export async function salvarLocal(
  id: string | null,
  almoxarifadoId: string,
  nome: string,
  ativo = true,
) {
  const q = id
    ? supabase.from("est_locais").update({ nome, ativo }).eq("id", id).select("*").single()
    : supabase
        .from("est_locais")
        .insert({ almoxarifado_id: almoxarifadoId, nome })
        .select("*")
        .single();
  const { data, error } = await q;
  falhou(error);
  return data!;
}

// ───────────── itens e parâmetros ─────────────

export async function listarItensEstoque(): Promise<ItemEstoqueRow[]> {
  const r: ItemEstoqueRow[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("est_itens")
      .select("*")
      .order("nome")
      .range(de, de + 999);
    falhou(error);
    r.push(...(data ?? []));
    if (!data || data.length < 1000) return r;
  }
}

export type DadosItemEstoque = Partial<
  Pick<
    ItemEstoqueRow,
    | "insumo_id"
    | "codigo"
    | "nome"
    | "unidade"
    | "categoria"
    | "controla_lote"
    | "controla_validade"
    | "codigo_barras"
    | "ativo"
  >
>;
export async function salvarItemEstoque(id: string | null, d: DadosItemEstoque) {
  const q = id
    ? supabase.from("est_itens").update(d).eq("id", id).select("*").single()
    : supabase
        .from("est_itens")
        .insert({ nome: d.nome ?? "", ...d })
        .select("*")
        .single();
  const { data, error } = await q;
  if (error?.code === "23505")
    throw new Error("Já existe um item com esse código ou código de barras.");
  falhou(error);
  return data!;
}

export async function salvarParametro(p: Parametro) {
  const { error } = await supabase.from("est_parametros").upsert(p);
  falhou(error);
}

// ───────────── saldo (tela principal) ─────────────

export interface DadosSaldo {
  saldos: SaldoRow[];
  lotes: LoteRow[];
  parametros: Parametro[];
}

export async function carregarSaldos(almoxIds: string[]): Promise<DadosSaldo> {
  if (!almoxIds.length) return { saldos: [], lotes: [], parametros: [] };
  const [s, l, p] = await Promise.all([
    supabase.from("est_saldos").select("*").in("almoxarifado_id", almoxIds),
    supabase.from("est_lotes").select("*").in("almoxarifado_id", almoxIds).gt("quantidade", 0),
    supabase.from("est_parametros").select("*").in("almoxarifado_id", almoxIds),
  ]);
  falhou(s.error ?? l.error ?? p.error);
  return {
    saldos: (s.data ?? []).map((x) => ({
      almoxarifado_id: x.almoxarifado_id,
      item_id: x.item_id,
      quantidade: n(x.quantidade),
      custo_medio: n(x.custo_medio),
      ultima_entrada: x.ultima_entrada,
      ultima_saida: x.ultima_saida,
    })),
    lotes: (l.data ?? []).map((x) => ({
      almoxarifado_id: x.almoxarifado_id,
      item_id: x.item_id,
      lote: x.lote,
      validade: x.validade,
      quantidade: n(x.quantidade),
      created_at: x.created_at,
    })),
    parametros: (p.data ?? []).map((x) => ({
      item_id: x.item_id,
      almoxarifado_id: x.almoxarifado_id,
      estoque_minimo: n(x.estoque_minimo),
      ponto_de_pedido: n(x.ponto_de_pedido),
      local_id: x.local_id,
    })),
  };
}

// ───────────── movimentos ─────────────

const normalizarMov = (x: Tabelas["est_movimentos"]["Row"]): MovimentoRow => ({
  ...x,
  tipo: x.tipo as TipoMovimento,
  sinal: (x.sinal === 1 ? 1 : -1) as 1 | -1,
  quantidade: n(x.quantidade),
  custo_unitario: n(x.custo_unitario),
});

export async function movimentosDoItem(almoxarifadoId: string, itemId: string) {
  const { data, error } = await supabase
    .from("est_movimentos")
    .select("*")
    .eq("almoxarifado_id", almoxarifadoId)
    .eq("item_id", itemId)
    .order("data")
    .order("created_at")
    .limit(5000);
  falhou(error);
  return (data ?? []).map(normalizarMov);
}

// Movimentos de um período (relatórios, consumo, RDO). Sem almoxarifado: todos os da obra.
export async function movimentosDoPeriodo(f: {
  empreendimentoId?: string | null;
  almoxIds?: string[];
  de: string;
  ate: string;
  tipos?: TipoMovimento[];
  tarefaId?: string;
}): Promise<MovimentoRow[]> {
  const r: MovimentoRow[] = [];
  for (let de = 0; ; de += 1000) {
    let q = supabase
      .from("est_movimentos")
      .select("*")
      .gte("data", f.de)
      .lte("data", f.ate)
      .order("data")
      .order("created_at")
      .range(de, de + 999);
    if (f.empreendimentoId) q = q.eq("empreendimento_id", f.empreendimentoId);
    if (f.almoxIds?.length) q = q.in("almoxarifado_id", f.almoxIds);
    if (f.tipos?.length) q = q.in("tipo", f.tipos);
    if (f.tarefaId) q = q.eq("tarefa_id", f.tarefaId);
    const { data, error } = await q;
    falhou(error);
    r.push(...(data ?? []).map(normalizarMov));
    if (!data || data.length < 1000) return r;
  }
}

export async function movimentosDaTarefa(tarefaId: string) {
  const { data, error } = await supabase
    .from("est_movimentos")
    .select("*")
    .eq("tarefa_id", tarefaId)
    .order("data")
    .order("created_at");
  falhou(error);
  return (data ?? []).map(normalizarMov);
}

export interface ResultadoMovimento {
  ids: string[];
  saldo: number;
  negativo: boolean;
  demanda_reposicao: string | null;
}

export interface DadosMovimento {
  tipo: "entrada" | "saida" | "devolucao" | "ajuste_mais" | "ajuste_menos";
  almoxarifado_id: string;
  item_id: string;
  quantidade: number;
  custo_unitario?: number | null;
  lote?: string;
  validade?: string | null;
  local_id?: string | null;
  data?: string;
  observacao?: string;
  nota_fiscal?: string;
  fornecedor?: string;
  foto_nf_path?: string | null;
  tarefa_id?: string | null;
  codigo_sequencia?: string;
  pavimento?: string;
  local_obra_id?: string | null;
  empreiteiro_id?: string | null;
  retirado_por?: string;
  assinatura_path?: string | null;
}

// Mensagem do banco sem o prefixo técnico.
const limpar = (e: { message: string } | null) => {
  if (e) throw new Error(e.message.replace(/^.*?ERROR:\s*/i, ""));
};

export async function registrarMovimento(d: DadosMovimento): Promise<ResultadoMovimento> {
  const { data, error } = await supabase.rpc("registrar_movimento", {
    p: d as unknown as Database["public"]["Functions"]["registrar_movimento"]["Args"]["p"],
  });
  limpar(error);
  const r = data as unknown as ResultadoMovimento;
  return { ...r, saldo: n(r.saldo) };
}

export async function estornarMovimento(id: string, motivo: string) {
  const { error } = await supabase.rpc("est_estornar", { p_movimento: id, p_motivo: motivo });
  limpar(error);
}

// ───────────── transferências ─────────────

export async function transferir(
  origem: string,
  destino: string,
  itens: { item_id: string; quantidade: number; lote?: string; validade?: string | null }[],
  observacao = "",
): Promise<string> {
  const { data, error } = await supabase.rpc("est_transferir", {
    p_origem: origem,
    p_destino: destino,
    p_itens:
      itens as unknown as Database["public"]["Functions"]["est_transferir"]["Args"]["p_itens"],
    p_observacao: observacao,
  });
  limpar(error);
  return data as string;
}

export async function receberTransferencia(id: string) {
  const { error } = await supabase.rpc("est_receber_transferencia", { p_transferencia: id });
  limpar(error);
}

export async function listarTransferencias(almoxIds: string[]): Promise<TransferenciaRow[]> {
  if (!almoxIds.length) return [];
  const lista = almoxIds.join(",");
  const { data, error } = await supabase
    .from("est_transferencias")
    .select("*")
    .or(`origem_id.in.(${lista}),destino_id.in.(${lista})`)
    .order("enviado_em", { ascending: false })
    .limit(200);
  falhou(error);
  return data ?? [];
}

export async function movimentosDasTransferencias(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("est_movimentos")
    .select("*")
    .in("transferencia_id", ids);
  falhou(error);
  return (data ?? []).map(normalizarMov);
}

// ───────────── recebimento de demanda ─────────────

export interface ItemRecebimento {
  demanda_item_id: string | null;
  item_id: string;
  quantidade: number;
  custo_unitario: number | null;
  lote?: string;
  validade?: string | null;
  local_id?: string | null;
}
export async function receberDemanda(p: {
  demandaId: string;
  almoxarifadoId: string;
  itens: ItemRecebimento[];
  notaFiscal: string;
  fornecedor: string;
  fotoNfPath: string | null;
  data?: string;
}) {
  const { data, error } = await supabase.rpc("est_receber_demanda", {
    p_demanda: p.demandaId,
    p_almox: p.almoxarifadoId,
    p_itens:
      p.itens as unknown as Database["public"]["Functions"]["est_receber_demanda"]["Args"]["p_itens"],
    p_nota_fiscal: p.notaFiscal,
    p_fornecedor: p.fornecedor,
    ...(p.fotoNfPath ? { p_foto_nf_path: p.fotoNfPath } : {}),
    ...(p.data ? { p_data: p.data } : {}),
  });
  limpar(error);
  return data as number;
}

// ───────────── inventário ─────────────

export interface ItemInventario {
  id: string;
  item_id: string;
  lote: string;
  validade: string | null;
  quantidade_sistema: number;
  quantidade_contada: number | null;
  justificativa: string;
}

export async function listarInventarios(almoxIds: string[]): Promise<InventarioRow[]> {
  if (!almoxIds.length) return [];
  const { data, error } = await supabase
    .from("est_inventarios")
    .select("*")
    .in("almoxarifado_id", almoxIds)
    .order("created_at", { ascending: false })
    .limit(100);
  falhou(error);
  return data ?? [];
}

export async function itensDoInventario(id: string): Promise<ItemInventario[]> {
  const { data, error } = await supabase
    .from("est_inventario_itens")
    .select("id, item_id, lote, validade, quantidade_sistema, quantidade_contada, justificativa")
    .eq("inventario_id", id);
  falhou(error);
  return (data ?? []).map((x) => ({
    ...x,
    quantidade_sistema: n(x.quantidade_sistema),
    quantidade_contada: x.quantidade_contada === null ? null : n(x.quantidade_contada),
  }));
}

export async function abrirInventario(
  almox: string,
  escopo: "todos" | "categoria" | "local",
  filtro = "",
) {
  const { data, error } = await supabase.rpc("est_abrir_inventario", {
    p_almox: almox,
    p_escopo: escopo,
    p_filtro: filtro,
  });
  limpar(error);
  return data as string;
}

export async function contarItem(
  id: string,
  d: { quantidade_contada?: number | null; justificativa?: string },
  usuario: string,
) {
  const { error } = await supabase
    .from("est_inventario_itens")
    .update({ ...d, contado_por: usuario, contado_em: new Date().toISOString() })
    .eq("id", id);
  falhou(error);
}

export async function incluirNoInventario(
  inventarioId: string,
  itemId: string,
  qtd: number,
  usuario: string,
) {
  const { error } = await supabase.from("est_inventario_itens").insert({
    inventario_id: inventarioId,
    item_id: itemId,
    quantidade_contada: qtd,
    contado_por: usuario,
    contado_em: new Date().toISOString(),
  });
  if (error?.code === "23505") throw new Error("Esse item já está na contagem.");
  falhou(error);
}

export async function mudarStatusInventario(
  id: string,
  status: "aberta" | "contada" | "cancelada",
) {
  const { error } = await supabase.rpc("est_inventario_status", {
    p_inventario: id,
    p_status: status,
  });
  limpar(error);
}

export async function aprovarInventario(id: string) {
  const { data, error } = await supabase.rpc("est_aprovar_inventario", { p_inventario: id });
  limpar(error);
  return data as number;
}

// ───────────── requisições ─────────────

export interface Requisicao extends RequisicaoRow {
  itens: { id: string; item_id: string; quantidade: number; quantidade_atendida: number }[];
}

export async function listarRequisicoes(almoxIds: string[]): Promise<Requisicao[]> {
  if (!almoxIds.length) return [];
  const { data, error } = await supabase
    .from("est_requisicoes")
    .select("*, est_requisicao_itens(id, item_id, quantidade, quantidade_atendida)")
    .in("almoxarifado_id", almoxIds)
    .order("created_at", { ascending: false })
    .limit(200);
  falhou(error);
  return (data ?? []).map(({ est_requisicao_itens, ...r }) => ({
    ...r,
    itens: (est_requisicao_itens ?? []).map((i) => ({
      ...i,
      quantidade: n(i.quantidade),
      quantidade_atendida: n(i.quantidade_atendida),
    })),
  }));
}

export async function criarRequisicao(
  d: {
    almoxarifado_id: string;
    tarefa_id: string | null;
    codigo_sequencia: string;
    pavimento: string;
    empreiteiro_id: string | null;
    necessaria_em: string | null;
    observacao: string;
  },
  itens: { item_id: string; quantidade: number }[],
) {
  const { data, error } = await supabase.from("est_requisicoes").insert(d).select("id").single();
  falhou(error);
  const { error: e2 } = await supabase
    .from("est_requisicao_itens")
    .insert(itens.map((i) => ({ ...i, requisicao_id: data!.id })));
  falhou(e2);
  return data!.id;
}

export async function decidirRequisicao(
  id: string,
  decisao: "aprovada" | "recusada" | "cancelada",
  motivo = "",
) {
  const { error } = await supabase.rpc("est_decidir_requisicao", {
    p_requisicao: id,
    p_decisao: decisao,
    p_motivo: motivo,
  });
  limpar(error);
}

export async function atenderRequisicao(
  id: string,
  itens: { requisicao_item_id: string; quantidade: number }[],
  retiradoPor: string,
  assinaturaPath: string | null,
) {
  const { data, error } = await supabase.rpc("est_atender_requisicao", {
    p_requisicao: id,
    p_itens:
      itens as unknown as Database["public"]["Functions"]["est_atender_requisicao"]["Args"]["p_itens"],
    p_retirado_por: retiradoPor,
    ...(assinaturaPath ? { p_assinatura_path: assinaturaPath } : {}),
  });
  limpar(error);
  return ((data as { demandas_reposicao?: string[] } | null)?.demandas_reposicao ?? []).filter(
    Boolean,
  );
}

// ───────────── arquivos ─────────────

// Foto da NF (comprimida) ou assinatura (PNG em data URL). Caminho: <empresa>/<obra|central>/…
export async function enviarArquivoEstoque(
  empresaId: string,
  empreendimentoId: string | null,
  arquivo: File | string,
  prefixo: "nf" | "assinatura",
): Promise<string> {
  const pasta = `${empresaId}/${empreendimentoId ?? "central"}`;
  let corpo: Blob;
  let tipo: string;
  if (typeof arquivo === "string") {
    corpo = await dataUrlParaBlob(arquivo);
    tipo = "image/png";
  } else if (arquivo.type.startsWith("image/")) {
    corpo = await comprimirParaEnvio(arquivo);
    tipo = "image/jpeg";
  } else {
    corpo = arquivo;
    tipo = arquivo.type || "application/octet-stream";
  }
  const ext = tipo === "image/png" ? "png" : tipo === "image/jpeg" ? "jpg" : "pdf";
  const caminho = `${pasta}/${prefixo}-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, corpo, { contentType: tipo });
  falhou(error);
  return caminho;
}

export async function urlArquivoEstoque(caminho: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 3600);
  falhou(error);
  return data?.signedUrl ?? "";
}

// ───────────── papel almoxarife ─────────────

// Só o admin muda papéis (RLS de perfis). Tirar o papel volta para inspetor.
export async function definirPapelAlmoxarife(perfilId: string, almoxarife: boolean) {
  const { error } = await supabase
    .from("perfis")
    .update({ papel: almoxarife ? "almoxarife" : "inspetor" })
    .eq("id", perfilId);
  falhou(error);
}

// ───────────── aviso da reposição automática ─────────────

// E-mail da demanda de reposição para quem é de suprimentos (sem ninguém: os admins), pela mesma
// Edge Function das demandas (o e-mail do setor vai em cópia). Devolve o texto para a tela.
export async function avisarReposicao(demandaIds: string[]): Promise<string> {
  if (!demandaIds.length) return "";
  const { listarPessoasSup, enviarEmailDemanda } = await import("./suprimentos-store");
  const pessoas = await listarPessoasSup();
  const sup = pessoas.filter((p) => p.papel === "suprimentos");
  const para = (sup.length ? sup : pessoas.filter((p) => p.papel === "admin_empresa")).map(
    (p) => p.id,
  );
  try {
    for (const id of demandaIds)
      await enviarEmailDemanda({
        demanda_id: id,
        destinatarios_ids: para,
        mensagem:
          "Reposição automática de estoque: o item chegou ao ponto de pedido no almoxarifado da obra.",
      });
    return "Suprimentos foi avisado por e-mail.";
  } catch (e) {
    return `Aviso por e-mail não enviado: ${e instanceof Error ? e.message : String(e)}`;
  }
}

// ───────────── reposição sugerida ─────────────

// Itens do estoque que já têm demanda de compra aberta nesta obra (para não duplicar).
export async function itensComDemandaAberta(empreendimentoId: string): Promise<Set<string>> {
  // duas consultas simples (a embutida em dois níveis pesa demais na checagem de tipos)
  const [l, d] = await Promise.all([
    supabase.from("sup_listas").select("id, etapa"),
    supabase
      .from("sup_demandas")
      .select("id, lista_id")
      .eq("empreendimento_id", empreendimentoId)
      .eq("arquivado", false),
  ]);
  falhou(l.error ?? d.error);
  const fechadas = new Set(
    (l.data ?? [])
      .filter((x) => x.etapa === "entregue" || x.etapa === "cancelada")
      .map((x) => x.id),
  );
  const abertas = (d.data ?? []).filter((x) => !fechadas.has(x.lista_id)).map((x) => x.id);
  if (!abertas.length) return new Set();
  const r = new Set<string>();
  for (let k = 0; k < abertas.length; k += 200) {
    const { data, error } = await supabase
      .from("sup_demanda_itens")
      .select("est_item_id")
      .in("demanda_id", abertas.slice(k, k + 200))
      .not("est_item_id", "is", null);
    falhou(error);
    for (const x of data ?? []) if (x.est_item_id) r.add(x.est_item_id);
  }
  return r;
}

// Cria a demanda de reposição em "Nova demanda" (modo "sugerir": a pessoa confirma).
export async function criarDemandaReposicao(p: {
  empreendimentoId: string;
  solicitanteId: string;
  item: ItemEstoqueRow;
  quantidade: number;
  dataNecessaria: string;
  dataLimitePedido: string;
  leadTime: number;
  prioridade: "alta" | "media";
  descricao: string;
}): Promise<string> {
  const { data: lista, error: e1 } = await supabase
    .from("sup_listas")
    .select("id, quadro_id")
    .eq("etapa", "nova")
    .maybeSingle();
  falhou(e1);
  if (!lista)
    throw new Error("Abra a Gestão de Suprimentos uma vez para criar o quadro de demandas.");
  const { data: d, error: e2 } = await supabase
    .from("sup_demandas")
    .insert({
      empreendimento_id: p.empreendimentoId,
      quadro_id: lista.quadro_id,
      lista_id: lista.id,
      titulo: `Reposição de estoque: ${p.item.nome}`.slice(0, 200),
      descricao: p.descricao,
      prioridade: p.prioridade,
      categoria: p.item.categoria,
      solicitante_id: p.solicitanteId,
      data_necessaria: p.dataNecessaria,
      data_limite_pedido: p.dataLimitePedido,
      lead_time_dias: p.leadTime,
    })
    .select("id")
    .single();
  falhou(e2);
  const { error: e3 } = await supabase.from("sup_demanda_itens").insert({
    demanda_id: d!.id,
    descricao: p.item.nome,
    unidade: p.item.unidade,
    quantidade: p.quantidade,
    est_item_id: p.item.id,
  });
  falhou(e3);
  return d!.id;
}

// ───────────── previsto do orçamento (consumo previsto × real) ─────────────

// Quantidade prevista de cada insumo no orçamento vigente da obra, por serviço (codigo_sequencia
// do item do orçamento): explode as composições SINAPI pelo analítico, como na curva ABC.
export async function previstoDoOrcamento(
  empreendimentoId: string,
): Promise<{ orcamento: string | null; previstos: import("./estoque").Previsto[] }> {
  const os = await import("./orcamento-store");
  const o = await import("./orcamento");
  const vig = await os.vigenteDoEmpreendimento(empreendimentoId);
  if (!vig) return { orcamento: null, previstos: [] };
  const dados = await os.lerOrcamento(vig.id);
  if (!dados) return { orcamento: null, previstos: [] };
  const { raiz } = o.calcularOrcamento(dados.itens, Number(dados.orcamento.bdi_percentual));
  const folhas = o.todasAsLinhas(raiz).filter((n) => n.item.tipo === "item" && !n.filhos.length);
  const codigos = folhas
    .filter((n) => n.item.fonte === "SINAPI" && n.item.codigo)
    .map((n) => n.item.codigo);
  const abc = dados.orcamento.referencia_sinapi_id
    ? await os.dadosParaAbc(dados.orcamento.referencia_sinapi_id, codigos)
    : { analitico: new Map(), insumos: new Map() };
  const porServico = new Map<string, typeof folhas>();
  for (const n of folhas) {
    const k = n.item.codigo_sequencia ?? "";
    porServico.set(k, [...(porServico.get(k) ?? []), n]);
  }
  const previstos: import("./estoque").Previsto[] = [];
  for (const [cs, nos] of porServico)
    for (const l of o.explodirInsumos(nos, abc.analitico, abc.insumos))
      previstos.push({
        insumo: l.codigo,
        descricao: l.descricao,
        unidade: l.unidade,
        codigoSequencia: cs,
        quantidade: Number(l.quantidade) / 1e7,
        custoUnitario: Number(l.custoUnitario) / 100,
      });
  return { orcamento: `${vig.nome} v${vig.versao}`, previstos };
}

export async function movimentosPorIds(ids: string[]): Promise<MovimentoRow[]> {
  const r: MovimentoRow[] = [];
  for (let k = 0; k < ids.length; k += 200) {
    const { data, error } = await supabase
      .from("est_movimentos")
      .select("*")
      .in("id", ids.slice(k, k + 200));
    falhou(error);
    r.push(...(data ?? []).map(normalizarMov));
  }
  return r;
}

// Consumo (saídas menos estornos de saída) do período, com o tipo do movimento estornado resolvido.
export async function consumoDoPeriodo(f: {
  empreendimentoId?: string | null;
  almoxIds?: string[];
  de: string;
  ate: string;
  tarefaId?: string;
}): Promise<MovimentoRow[]> {
  const movs = await movimentosDoPeriodo({ ...f, tipos: ["saida", "estorno"] });
  const porId = new Map(movs.map((m) => [m.id, m]));
  const faltam = movs
    .filter((m) => m.tipo === "estorno" && m.estorna_id && !porId.has(m.estorna_id))
    .map((m) => m.estorna_id!);
  for (const m of await movimentosPorIds([...new Set(faltam)])) porId.set(m.id, m);
  return movs.filter(
    (m) =>
      m.tipo === "saida" ||
      (m.tipo === "estorno" && porId.get(m.estorna_id ?? "")?.tipo === "saida"),
  );
}

// ───────────── RDO ─────────────

// Recebido e consumido no dia na obra (para o diário). Sem o módulo, o RLS devolve vazio.
export async function estoqueDoDiaDaObra(empreendimentoId: string, data: string) {
  const { estoqueDoDia } = await import("./estoque");
  const { rotuloPavimento } = await import("./vinculo-cronograma");
  const movs = await movimentosDoPeriodo({
    empreendimentoId,
    de: data,
    ate: data,
    tipos: ["entrada", "transferencia_entrada", "saida", "estorno"],
  });
  if (!movs.length) return [];
  const ids = [...new Set(movs.map((m) => m.item_id))];
  const { data: itens, error } = await supabase
    .from("est_itens")
    .select("id, nome, unidade")
    .in("id", ids);
  falhou(error);
  return estoqueDoDia(movs, new Map((itens ?? []).map((i) => [i.id, i])), rotuloPavimento);
}

// ───────────── cards de início ─────────────

// Alertas do estoque de uma obra (ou de todas as que a pessoa vê, com null).
export async function alertasEstoque(empreendimentoId: string | null, hoje: string) {
  const { contarAlertas } = await import("./estoque");
  let q = supabase.from("est_almoxarifados").select("id").eq("ativo", true);
  if (empreendimentoId) q = q.eq("empreendimento_id", empreendimentoId);
  const { data, error } = await q;
  falhou(error);
  const ids = (data ?? []).map((a) => a.id);
  if (!ids.length) return null;
  return contarAlertas(await carregarSaldos(ids), hoje);
}

// Itens do almoxarifado da obra no ponto de pedido (ou abaixo do mínimo), com a quantidade de
// reposição sugerida, para o atalho "Do estoque abaixo do mínimo" da nova requisição.
export async function itensParaRepor(empreendimentoId: string) {
  const { quantidadeDeReposicao } = await import("./estoque");
  const { data, error } = await supabase
    .from("est_almoxarifados")
    .select("id")
    .eq("ativo", true)
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  const ids = (data ?? []).map((a) => a.id);
  if (!ids.length) return [];
  const [s, abertos] = await Promise.all([
    carregarSaldos(ids),
    itensComDemandaAberta(empreendimentoId),
  ]);
  const saldo = new Map<string, number>();
  for (const x of s.saldos) saldo.set(x.item_id, (saldo.get(x.item_id) ?? 0) + x.quantidade);
  const pontos = new Map<string, { minimo: number; ponto: number }>();
  for (const p of s.parametros) {
    const a = pontos.get(p.item_id) ?? { minimo: 0, ponto: 0 };
    pontos.set(p.item_id, {
      minimo: a.minimo + p.estoque_minimo,
      ponto: a.ponto + p.ponto_de_pedido,
    });
  }
  const repor = [...pontos].filter(([id, p]) => {
    const q = saldo.get(id) ?? 0;
    const ref = p.ponto > 0 ? p.ponto : p.minimo;
    return ref > 0 && q <= ref;
  });
  if (!repor.length) return [];
  const { data: itens, error: e2 } = await supabase
    .from("est_itens")
    .select("id, codigo, nome, unidade, categoria")
    .in(
      "id",
      repor.map(([id]) => id),
    );
  falhou(e2);
  return (itens ?? [])
    .map((i) => {
      const p = pontos.get(i.id)!;
      const q = saldo.get(i.id) ?? 0;
      const ref = p.ponto > 0 ? p.ponto : p.minimo;
      return {
        ...i,
        saldo: q,
        minimo: p.minimo,
        quantidade: quantidadeDeReposicao(q, ref),
        abaixoMinimo: q < p.minimo,
        jaPedido: abertos.has(i.id),
      };
    })
    .sort(
      (a, b) => Number(b.abaixoMinimo) - Number(a.abaixoMinimo) || a.nome.localeCompare(b.nome),
    );
}
