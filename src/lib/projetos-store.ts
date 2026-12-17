// Gestão de Projetos no Supabase: quadros, listas, cartões (com checklist, comentários, anexos e
// histórico), disciplinas e revisões de arquivos. Arquivos no bucket privado "projetos".
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { compressImage } from "./imagens";
import { arquivoRepetido, mesmaRevisao, type ArquivoConhecido } from "./pdf-projetos";
import { caminhoProjeto, type ModeloQuadro, type Movimento } from "./projetos";

type Tabelas = Database["public"]["Tables"];
const BUCKET = "projetos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export type Quadro = Tabelas["proj_quadros"]["Row"];
export type Lista = Tabelas["proj_listas"]["Row"];
export type CartaoRow = Tabelas["proj_cartoes"]["Row"];
export type DisciplinaRow = Tabelas["proj_disciplinas"]["Row"];
export type ItemChecklist = Tabelas["proj_checklist_itens"]["Row"];
export type Comentario = Tabelas["proj_comentarios"]["Row"];
export type Anexo = Tabelas["proj_anexos"]["Row"];
export type Historico = Tabelas["proj_historico"]["Row"];
export type RevisaoRow = Tabelas["proj_revisoes"]["Row"];
export type CamposCartao = Partial<
  Pick<
    CartaoRow,
    | "titulo"
    | "descricao"
    | "tipo"
    | "prioridade"
    | "disciplina_id"
    | "responsavel_id"
    | "prazo"
    | "etiquetas"
    | "arquivado"
    | "tarefa_id"
    | "codigo_sequencia"
    | "modelo_bim_id"
    | "ifc_guid"
    | "local_id"
    | "lista_id"
    | "ordem"
    | "pdf_revisao_id"
    | "pdf_pagina"
    | "pdf_marcacao_id"
  >
>;

// Cartão com as contagens que aparecem na face (checklist, comentários, anexos).
export interface Cartao extends CartaoRow {
  checklist: { feitos: number; total: number };
  comentarios: number;
  anexos: number;
}

const COLUNAS_CARTAO =
  "*, proj_checklist_itens(feito), proj_comentarios(count), proj_anexos(count)" as const;
type CartaoComContagens = CartaoRow & {
  proj_checklist_itens: { feito: boolean }[] | null;
  proj_comentarios: { count: number }[] | null;
  proj_anexos: { count: number }[] | null;
};
function comContagens(c: CartaoComContagens): Cartao {
  const { proj_checklist_itens, proj_comentarios, proj_anexos, ...resto } = c;
  const itens = proj_checklist_itens ?? [];
  return {
    ...resto,
    ordem: Number(resto.ordem),
    checklist: { feitos: itens.filter((i) => i.feito).length, total: itens.length },
    comentarios: proj_comentarios?.[0]?.count ?? 0,
    anexos: proj_anexos?.[0]?.count ?? 0,
  };
}

// ───────────── quadros ─────────────

export async function listarQuadros(empreendimentoId: string): Promise<Quadro[]> {
  const { data, error } = await supabase
    .from("proj_quadros")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("arquivado")
    .order("created_at");
  falhou(error);
  return data ?? [];
}

export async function criarQuadro(
  empreendimentoId: string,
  nome: string,
  descricao: string,
  modelo: ModeloQuadro,
): Promise<string> {
  const { data, error } = await supabase.rpc("proj_criar_quadro", {
    p_empreendimento: empreendimentoId,
    p_nome: nome.trim(),
    p_descricao: descricao.trim(),
    p_modelo: modelo,
  });
  falhou(error);
  return data as string;
}

export async function atualizarQuadro(
  id: string,
  campos: Partial<Pick<Quadro, "nome" | "descricao" | "arquivado">>,
) {
  const { error } = await supabase.from("proj_quadros").update(campos).eq("id", id);
  falhou(error);
}

export async function apagarQuadro(id: string) {
  const { error } = await supabase.from("proj_quadros").delete().eq("id", id);
  falhou(error);
}

export interface DadosQuadro {
  quadro: Quadro;
  listas: Lista[];
  cartoes: Cartao[];
}

export async function carregarQuadro(quadroId: string): Promise<DadosQuadro | null> {
  const [q, l, c] = await Promise.all([
    supabase.from("proj_quadros").select("*").eq("id", quadroId).maybeSingle(),
    supabase.from("proj_listas").select("*").eq("quadro_id", quadroId).order("ordem"),
    supabase
      .from("proj_cartoes")
      .select(COLUNAS_CARTAO)
      .eq("quadro_id", quadroId)
      .eq("arquivado", false)
      .order("ordem"),
  ]);
  falhou(q.error);
  falhou(l.error);
  falhou(c.error);
  if (!q.data) return null;
  return {
    quadro: q.data,
    listas: (l.data ?? []).map((x) => ({ ...x, ordem: Number(x.ordem) })),
    cartoes: ((c.data ?? []) as unknown as CartaoComContagens[]).map(comContagens),
  };
}

// ───────────── listas ─────────────

export async function criarLista(
  l: Pick<Lista, "empreendimento_id" | "quadro_id" | "nome" | "ordem">,
): Promise<Lista> {
  const { data, error } = await supabase.from("proj_listas").insert(l).select("*").single();
  falhou(error);
  return { ...data!, ordem: Number(data!.ordem) };
}

export async function atualizarLista(
  id: string,
  campos: Partial<Pick<Lista, "nome" | "ordem" | "limite_wip" | "conclusao">>,
) {
  const { error } = await supabase.from("proj_listas").update(campos).eq("id", id);
  falhou(error);
}

export async function apagarLista(id: string) {
  const { error } = await supabase.from("proj_listas").delete().eq("id", id);
  falhou(error);
}

// ───────────── cartões ─────────────

export async function criarCartao(
  c: Pick<CartaoRow, "empreendimento_id" | "quadro_id" | "lista_id" | "titulo" | "ordem"> &
    CamposCartao & { criado_por: string },
): Promise<Cartao> {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .insert({ ...c, titulo: c.titulo.trim() })
    .select(COLUNAS_CARTAO)
    .single();
  falhou(error);
  return comContagens(data as unknown as CartaoComContagens);
}

export async function atualizarCartao(id: string, campos: CamposCartao): Promise<CartaoRow> {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return { ...data!, ordem: Number(data!.ordem) };
}

export const moverCartao = (id: string, listaId: string, ordem: number) =>
  atualizarCartao(id, { lista_id: listaId, ordem });

export async function rebalancearLista(listaId: string) {
  const { error } = await supabase.rpc("proj_rebalancear", { p_lista: listaId });
  falhou(error);
}

export async function apagarCartao(id: string) {
  const { data: anexos } = await supabase.from("proj_anexos").select("caminho").eq("cartao_id", id);
  const { error } = await supabase.from("proj_cartoes").delete().eq("id", id);
  falhou(error);
  const caminhos = (anexos ?? []).map((a) => a.caminho);
  if (caminhos.length) await supabase.storage.from(BUCKET).remove(caminhos);
}

// Todos os cartões do empreendimento (indicadores, tela de início).
export async function listarCartoesDoEmpreendimento(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .select(
      "id, quadro_id, lista_id, titulo, descricao, ordem, tipo, prioridade, disciplina_id, responsavel_id, prazo, etiquetas, concluido_em, arquivado, created_at",
    )
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  return (data ?? []).map((c) => ({ ...c, ordem: Number(c.ordem) }));
}

// Só as contagens do card da tela de início.
export async function cartoesParaResumo(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .select("prazo, concluido_em, arquivado")
    .eq("empreendimento_id", empreendimentoId)
    .eq("arquivado", false)
    .is("concluido_em", null);
  falhou(error);
  return data ?? [];
}

export async function historicoDoEmpreendimento(empreendimentoId: string): Promise<Movimento[]> {
  const { data, error } = await supabase
    .from("proj_historico")
    .select("cartao_id, de_lista_id, para_lista_id, em, proj_cartoes!inner(empreendimento_id)")
    .eq("proj_cartoes.empreendimento_id", empreendimentoId);
  falhou(error);
  return (data ?? []).map(({ cartao_id, de_lista_id, para_lista_id, em }) => ({
    cartao_id,
    de_lista_id,
    para_lista_id,
    em,
  }));
}

export async function listarCartoesDaTarefa(tarefaId: string) {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .select(
      "id, quadro_id, lista_id, titulo, ordem, tipo, prioridade, disciplina_id, responsavel_id, prazo, etiquetas, concluido_em, arquivado, created_at, proj_listas(nome)",
    )
    .eq("tarefa_id", tarefaId)
    .eq("arquivado", false)
    .order("created_at");
  falhou(error);
  return (data ?? []).map((c) => ({ ...c, ordem: Number(c.ordem) }));
}

// ───────────── checklist, comentários, anexos, histórico ─────────────

export interface DetalheCartao {
  checklist: ItemChecklist[];
  comentarios: Comentario[];
  anexos: Anexo[];
  historico: Historico[];
}

export async function carregarDetalhe(cartaoId: string): Promise<DetalheCartao> {
  const [ch, co, an, hi] = await Promise.all([
    supabase.from("proj_checklist_itens").select("*").eq("cartao_id", cartaoId).order("ordem"),
    supabase.from("proj_comentarios").select("*").eq("cartao_id", cartaoId).order("created_at"),
    supabase.from("proj_anexos").select("*").eq("cartao_id", cartaoId).order("created_at"),
    supabase.from("proj_historico").select("*").eq("cartao_id", cartaoId).order("em"),
  ]);
  falhou(ch.error);
  falhou(co.error);
  falhou(an.error);
  falhou(hi.error);
  return {
    checklist: ch.data ?? [],
    comentarios: co.data ?? [],
    anexos: an.data ?? [],
    historico: hi.data ?? [],
  };
}

export async function criarItemChecklist(
  cartaoId: string,
  texto: string,
  ordem: number,
  criadoPor: string,
): Promise<ItemChecklist> {
  const { data, error } = await supabase
    .from("proj_checklist_itens")
    .insert({ cartao_id: cartaoId, texto: texto.trim(), ordem, criado_por: criadoPor })
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function marcarItemChecklist(id: string, feito: boolean) {
  const { error } = await supabase.from("proj_checklist_itens").update({ feito }).eq("id", id);
  falhou(error);
}

export async function apagarItemChecklist(id: string) {
  const { data, error } = await supabase
    .from("proj_checklist_itens")
    .delete()
    .eq("id", id)
    .select("id");
  falhou(error);
  if (!data?.length) throw new Error("Só quem criou o item (ou admin/engenheiro) pode apagá-lo.");
}

export async function comentar(
  cartaoId: string,
  texto: string,
  mencoes: string[],
  autorId: string,
): Promise<Comentario> {
  const { data, error } = await supabase
    .from("proj_comentarios")
    .insert({ cartao_id: cartaoId, texto: texto.trim(), mencoes, autor_id: autorId })
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function apagarComentario(id: string) {
  const { error } = await supabase.from("proj_comentarios").delete().eq("id", id);
  falhou(error);
}

// Anexo: foto é reduzida no aparelho; outros arquivos vão como estão.
export async function anexar(
  c: Pick<CartaoRow, "id" | "empresa_id" | "empreendimento_id">,
  arquivo: File,
  enviadoPor: string,
): Promise<Anexo> {
  let corpo: Blob = arquivo;
  let nome = arquivo.name || "arquivo";
  let tipo = arquivo.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(tipo)) {
    corpo = await (await fetch(await compressImage(arquivo))).blob();
    tipo = "image/jpeg";
    nome = nome.replace(/\.[^.]+$/, "") + ".jpg";
  }
  const caminho = caminhoProjeto(c.empresa_id, c.empreendimento_id, c.id, nome);
  const up = await supabase.storage
    .from(BUCKET)
    .upload(caminho, corpo, { contentType: tipo, upsert: false });
  falhou(up.error);
  const { data, error } = await supabase
    .from("proj_anexos")
    .insert({
      cartao_id: c.id,
      nome,
      caminho,
      tamanho: corpo.size,
      tipo_mime: tipo,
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

export async function apagarAnexo(a: Pick<Anexo, "id" | "caminho">) {
  const { data, error } = await supabase.from("proj_anexos").delete().eq("id", a.id).select("id");
  falhou(error);
  if (!data?.length) throw new Error("Só quem enviou o anexo (ou admin/engenheiro) pode apagá-lo.");
  await supabase.storage.from(BUCKET).remove([a.caminho]);
}

export async function urlsDosArquivos(caminhos: string[]): Promise<Record<string, string>> {
  const validos = [...new Set(caminhos.filter(Boolean))];
  if (!validos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(validos, 3600);
  if (error) return {};
  const pares: [string, string][] = [];
  for (const d of data ?? []) if (d.path && d.signedUrl) pares.push([d.path, d.signedUrl]);
  return Object.fromEntries(pares);
}

export async function urlParaBaixar(caminho: string, nome: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(caminho, 600, { download: nome });
  falhou(error);
  return data!.signedUrl;
}

// ───────────── disciplinas ─────────────

export async function listarDisciplinas(empreendimentoId: string): Promise<DisciplinaRow[]> {
  const { data, error } = await supabase
    .from("proj_disciplinas")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("ordem")
    .order("nome");
  falhou(error);
  return data ?? [];
}

export type CamposDisciplina = Pick<
  DisciplinaRow,
  "nome" | "empresa_projetista" | "responsavel" | "email" | "cor" | "ordem"
>;

export async function criarDisciplina(empreendimentoId: string, d: CamposDisciplina) {
  const { data, error } = await supabase
    .from("proj_disciplinas")
    .insert({ ...d, nome: d.nome.trim(), empreendimento_id: empreendimentoId })
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function atualizarDisciplina(id: string, d: Partial<CamposDisciplina>) {
  const { error } = await supabase.from("proj_disciplinas").update(d).eq("id", id);
  falhou(error);
}

export async function apagarDisciplina(id: string) {
  const { error } = await supabase.from("proj_disciplinas").delete().eq("id", id);
  falhou(error);
}

// Move documentos para outra pasta (disciplina): muda todas as revisões passadas. null = sem
// disciplina. Devolve quantas revisões o banco alterou.
export async function moverParaDisciplina(revisaoIds: string[], disciplinaId: string | null) {
  if (!revisaoIds.length) return 0;
  const { data, error } = await supabase
    .from("proj_revisoes")
    .update({ disciplina_id: disciplinaId })
    .in("id", revisaoIds)
    .select("id");
  falhou(error);
  return data?.length ?? 0;
}

// ───────────── revisões de arquivos ─────────────

export async function listarRevisoes(empreendimentoId: string): Promise<RevisaoRow[]> {
  const { data, error } = await supabase
    .from("proj_revisoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("codigo")
    .order("data", { ascending: false });
  falhou(error);
  return data ?? [];
}

export type CamposRevisao = Pick<
  RevisaoRow,
  "disciplina_id" | "codigo" | "titulo" | "revisao" | "data" | "status" | "observacao"
>;

// Impressão digital (SHA-256, hex) do conteúdo. null onde o navegador não calcula (página sem
// HTTPS): aí a conferência fica só pelo nome e tamanho.
export async function impressaoDigital(arquivo: Blob): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  try {
    const h = await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer());
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

// Revisões do empreendimento (com ou sem arquivo), para conferir repetidos antes de subir.
export async function arquivosDoEmpreendimento(
  empreendimentoId: string,
): Promise<ArquivoConhecido[]> {
  const { data, error } = await supabase
    .from("proj_revisoes")
    .select("codigo, revisao, arquivo_nome, tamanho, arquivo_sha256")
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  return data ?? [];
}

// Recusa antes do envio: mesmo arquivo já enviado, ou código + revisão que já existe.
export async function conferirAntesDeEnviar(
  empreendimentoId: string,
  r: { codigo: string; revisao: string },
  arquivo: File,
  hash: string | null,
) {
  const conhecidos = await arquivosDoEmpreendimento(empreendimentoId);
  const igual = arquivoRepetido({ nome: arquivo.name, tamanho: arquivo.size, hash }, conhecidos);
  if (igual)
    throw new Error(
      `${arquivo.name}: este arquivo já foi enviado como ${igual.codigo} ${igual.revisao}.`,
    );
  if (conhecidos.some((c) => mesmaRevisao(c, r)))
    throw new Error(`${r.codigo} ${r.revisao}: essa revisão já existe.`);
}

// Erro do insert traduzido (os dois índices únicos de proj_revisoes).
export function erroDeRevisao(mensagem: string, r: { codigo: string; revisao: string }) {
  if (/proj_revisoes_mesmo_arquivo/.test(mensagem)) return "Este arquivo já foi enviado.";
  if (/duplicate|unique/i.test(mensagem))
    return `${r.codigo} ${r.revisao}: essa revisão já existe.`;
  return mensagem;
}

export async function criarRevisao(
  empresaId: string,
  empreendimentoId: string,
  r: CamposRevisao,
  arquivo: File | null,
  enviadoPor: string,
) {
  let arquivo_path: string | null = null;
  const arquivo_sha256 = arquivo ? await impressaoDigital(arquivo) : null;
  if (arquivo) await conferirAntesDeEnviar(empreendimentoId, r, arquivo, arquivo_sha256);
  if (arquivo) {
    arquivo_path = caminhoProjeto(empresaId, empreendimentoId, "revisoes", arquivo.name);
    const up = await supabase.storage.from(BUCKET).upload(arquivo_path, arquivo, {
      contentType: arquivo.type || "application/octet-stream",
      upsert: false,
    });
    falhou(up.error);
  }
  const { data, error } = await supabase
    .from("proj_revisoes")
    .insert({
      ...r,
      codigo: r.codigo.trim(),
      revisao: r.revisao.trim(),
      empreendimento_id: empreendimentoId,
      arquivo_path,
      arquivo_nome: arquivo?.name ?? "",
      tamanho: arquivo?.size ?? 0,
      arquivo_sha256,
      enviado_por: enviadoPor,
    })
    .select("*")
    .single();
  if (error) {
    if (arquivo_path) await supabase.storage.from(BUCKET).remove([arquivo_path]);
    throw new Error(erroDeRevisao(error.message, r));
  }
  return data!;
}

export async function atualizarRevisao(id: string, campos: Partial<CamposRevisao>) {
  const { error } = await supabase.from("proj_revisoes").update(campos).eq("id", id);
  falhou(error);
}

export async function apagarRevisao(
  r: Pick<RevisaoRow, "id" | "arquivo_path"> & { miniatura_path?: string | null },
) {
  await apagarRevisoes([r]);
}

// Apaga várias revisões de uma vez: registros (as marcações vão junto; os apontamentos ficam,
// só perdem o vínculo com o PDF), arquivos, miniaturas e a cópia no aparelho.
export async function apagarRevisoes(
  rs: (Pick<RevisaoRow, "id" | "arquivo_path"> & { miniatura_path?: string | null })[],
) {
  if (!rs.length) return;
  const { data, error } = await supabase
    .from("proj_revisoes")
    .delete()
    .in(
      "id",
      rs.map((r) => r.id),
    )
    .select("id");
  falhou(error);
  if ((data?.length ?? 0) < rs.length)
    throw new Error("Algumas revisões não foram apagadas (sem permissão ou já apagadas).");
  const arquivos = rs
    .flatMap((r) => [r.arquivo_path, r.miniatura_path])
    .filter((x): x is string => !!x);
  if (arquivos.length) await supabase.storage.from(BUCKET).remove(arquivos);
  const cache = await import("./pdf-cache");
  for (const r of rs) if (r.arquivo_path) await cache.tirarDoAparelho(r.arquivo_path);
}

// ───────────── opções dos vínculos do cartão ─────────────

export interface OpcoesVinculo {
  tarefas: { id: string; nome: string; inicio: string; codigo_sequencia: string }[];
  modelos: { id: string; nome: string; revisao: string; grupo_id: string; created_at: string }[];
  locais: { id: string; nome: string; tipo: string; pai_id: string | null; ordem: number }[];
}

export async function opcoesDeVinculo(empreendimentoId: string): Promise<OpcoesVinculo> {
  const [t, m, l] = await Promise.all([
    supabase
      .from("lp_tarefas")
      .select("id, nome, inicio, codigo_sequencia")
      .eq("empreendimento_id", empreendimentoId)
      .neq("tipo", "resumo")
      .order("inicio"),
    supabase
      .from("bim_modelos")
      .select("id, nome, revisao, grupo_id, created_at")
      .eq("empreendimento_id", empreendimentoId)
      .eq("status", "pronto")
      .order("created_at", { ascending: false }),
    supabase
      .from("locais")
      .select("id, nome, tipo, pai_id, ordem")
      .eq("empreendimento_id", empreendimentoId)
      .order("ordem"),
  ]);
  falhou(t.error);
  falhou(m.error);
  falhou(l.error);
  return { tarefas: t.data ?? [], modelos: m.data ?? [], locais: l.data ?? [] };
}
