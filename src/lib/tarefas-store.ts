// Agenda e Tarefas no Supabase: equipes, quadros (obra, equipe, pessoal), listas, tarefas com
// checklist/comentários/anexos (bucket privado "tarefas"), histórico, pendências, notificações e
// preferências. A RLS decide o que cada pessoa vê; aqui só se lê e grava.
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { compressImage } from "./imagens";
import { proximaDaRecorrente } from "./tarefas";

type Tabelas = Database["public"]["Tables"];
export type EquipeRow = Tabelas["tar_equipes"]["Row"];
export type QuadroRow = Tabelas["tar_quadros"]["Row"];
export type ListaRow = Tabelas["tar_listas"]["Row"];
export type TarefaRow = Tabelas["tar_tarefas"]["Row"];
export type ItemChecklistTar = Tabelas["tar_checklist"]["Row"];
export type ComentarioTar = Tabelas["tar_comentarios"]["Row"];
export type AnexoTar = Tabelas["tar_anexos"]["Row"];
export type HistoricoTar = Tabelas["tar_historico"]["Row"];
export type PendenciaRow = Tabelas["tar_pendencias"]["Row"];
export type NotificacaoRow = Tabelas["tar_notificacoes"]["Row"];
export type PreferenciasRow = Tabelas["tar_preferencias"]["Row"];
export type EventoRow = Tabelas["tar_eventos"]["Row"];

const BUCKET = "tarefas";
const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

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

// ───────────── equipes ─────────────

export interface Equipe extends EquipeRow {
  membros: string[];
}
export async function listarEquipes(): Promise<Equipe[]> {
  const { data, error } = await supabase
    .from("tar_equipes")
    .select("*, tar_equipe_membros(perfil_id)")
    .order("nome");
  falhou(error);
  return (data ?? []).map(({ tar_equipe_membros, ...e }) => ({
    ...e,
    membros: (tar_equipe_membros ?? []).map((m) => m.perfil_id),
  }));
}
export type CamposEquipe = Pick<EquipeRow, "nome" | "cor" | "lider_id" | "empreendimento_id">;
export async function criarEquipe(e: CamposEquipe): Promise<EquipeRow> {
  const { data, error } = await supabase
    .from("tar_equipes")
    .insert({ ...e, nome: e.nome.trim() })
    .select("*")
    .single();
  if (error && /duplicate|unique/i.test(error.message))
    throw new Error(`Já existe a equipe “${e.nome.trim()}”.`);
  falhou(error);
  return data!;
}
export async function atualizarEquipe(
  id: string,
  campos: Partial<CamposEquipe & { ativo: boolean }>,
) {
  const { error } = await supabase.from("tar_equipes").update(campos).eq("id", id);
  falhou(error);
}
export async function apagarEquipe(id: string) {
  const { error } = await supabase.from("tar_equipes").delete().eq("id", id);
  falhou(error);
}
export async function definirMembros(equipeId: string, atuais: string[], novos: string[]) {
  const sair = atuais.filter((p) => !novos.includes(p));
  const entrar = novos.filter((p) => !atuais.includes(p));
  if (sair.length) {
    const { error } = await supabase
      .from("tar_equipe_membros")
      .delete()
      .eq("equipe_id", equipeId)
      .in("perfil_id", sair);
    falhou(error);
  }
  if (entrar.length) {
    const { error } = await supabase
      .from("tar_equipe_membros")
      .insert(entrar.map((perfil_id) => ({ equipe_id: equipeId, perfil_id })));
    falhou(error);
  }
}

// ───────────── quadros e listas ─────────────

export async function listarQuadros(): Promise<QuadroRow[]> {
  const { data, error } = await supabase
    .from("tar_quadros")
    .select("*")
    .eq("arquivado", false)
    .order("tipo")
    .order("nome");
  falhou(error);
  return data ?? [];
}
export async function criarQuadro(
  tipo: "obra" | "equipe",
  nome: string,
  alvo: { empreendimento?: string; equipe?: string },
) {
  const { data, error } = await supabase.rpc("tar_criar_quadro", {
    p_tipo: tipo,
    p_nome: nome,
    ...(alvo.empreendimento ? { p_empreendimento: alvo.empreendimento } : {}),
    ...(alvo.equipe ? { p_equipe: alvo.equipe } : {}),
  });
  falhou(error);
  return data as string;
}
export async function meuQuadro() {
  const { data, error } = await supabase.rpc("tar_meu_quadro");
  falhou(error);
  return data as string;
}
export async function renomearQuadro(id: string, nome: string) {
  const { error } = await supabase.from("tar_quadros").update({ nome: nome.trim() }).eq("id", id);
  falhou(error);
}
export async function arquivarQuadro(id: string) {
  const { error } = await supabase.from("tar_quadros").update({ arquivado: true }).eq("id", id);
  falhou(error);
}

export interface Lista extends ListaRow {
  ordem: number;
}
export async function criarLista(quadroId: string, nome: string, ordem: number): Promise<Lista> {
  const { data, error } = await supabase
    .from("tar_listas")
    .insert({ quadro_id: quadroId, nome: nome.trim(), ordem })
    .select("*")
    .single();
  falhou(error);
  return { ...data!, ordem: Number(data!.ordem) };
}
export async function atualizarLista(
  id: string,
  campos: Partial<Pick<ListaRow, "nome" | "ordem" | "limite_wip" | "conclusao">>,
) {
  const { error } = await supabase.from("tar_listas").update(campos).eq("id", id);
  falhou(error);
}
export async function apagarLista(id: string) {
  const { error } = await supabase.from("tar_listas").delete().eq("id", id);
  falhou(error);
}

// ───────────── tarefas ─────────────

// Tarefa com as contagens da face do cartão (checklist, comentários, anexos).
export interface Tarefa extends TarefaRow {
  ordem: number;
  checklist: { feitos: number; total: number };
  comentarios: number;
  anexos: number;
}
const COLUNAS = "*, tar_checklist(feito), tar_comentarios(count), tar_anexos(count)" as const;
type ComContagens = TarefaRow & {
  tar_checklist: { feito: boolean }[] | null;
  tar_comentarios: { count: number }[] | null;
  tar_anexos: { count: number }[] | null;
};
function comContagens(t: ComContagens): Tarefa {
  const { tar_checklist, tar_comentarios, tar_anexos, ...resto } = t;
  const itens = tar_checklist ?? [];
  return {
    ...resto,
    ordem: Number(resto.ordem),
    checklist: { feitos: itens.filter((i) => i.feito).length, total: itens.length },
    comentarios: tar_comentarios?.[0]?.count ?? 0,
    anexos: tar_anexos?.[0]?.count ?? 0,
  };
}

export interface DadosQuadro {
  quadro: QuadroRow;
  listas: Lista[];
  tarefas: Tarefa[];
}
export async function carregarQuadro(quadroId: string): Promise<DadosQuadro | null> {
  const [q, l, t] = await Promise.all([
    supabase.from("tar_quadros").select("*").eq("id", quadroId).maybeSingle(),
    supabase.from("tar_listas").select("*").eq("quadro_id", quadroId).order("ordem"),
    supabase
      .from("tar_tarefas")
      .select(COLUNAS)
      .eq("quadro_id", quadroId)
      .eq("arquivada", false)
      .order("ordem"),
  ]);
  falhou(q.error);
  falhou(l.error);
  falhou(t.error);
  if (!q.data) return null;
  return {
    quadro: q.data,
    listas: (l.data ?? []).map((x) => ({ ...x, ordem: Number(x.ordem) })),
    tarefas: ((t.data ?? []) as unknown as ComContagens[]).map(comContagens),
  };
}

// "Minhas tarefas": as que são minhas (responsável ou seguidor) em qualquer quadro que eu veja,
// com o nome da lista e do quadro. Concluídas só as dos últimos 14 dias.
export interface TarefaComLocal extends Tarefa {
  lista: string;
  quadro: string;
}
export async function minhasTarefas(eu: string): Promise<TarefaComLocal[]> {
  const desde = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select(`${COLUNAS}, tar_listas(nome), tar_quadros(nome)`)
    .or(`responsavel_id.eq.${eu},seguidores.cs.{${eu}}`)
    .eq("arquivada", false)
    .order("prazo", { ascending: true, nullsFirst: false })
    .limit(1000);
  falhou(error);
  return (
    (data ?? []) as unknown as (ComContagens & {
      tar_listas: { nome: string } | null;
      tar_quadros: { nome: string } | null;
    })[]
  )
    .filter((t) => !t.concluida_em || t.concluida_em >= desde)
    .map(({ tar_listas, tar_quadros, ...t }) => ({
      ...comContagens(t),
      lista: tar_listas?.nome ?? "",
      quadro: tar_quadros?.nome ?? "",
    }));
}

// Abertas de todos os quadros visíveis (carga das equipes, PDF da semana).
export async function tarefasAbertasEmpresa(): Promise<TarefaRow[]> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select("*")
    .is("concluida_em", null)
    .eq("arquivada", false)
    .limit(2000);
  falhou(error);
  return data ?? [];
}

export type CamposTarefa = Partial<
  Pick<
    TarefaRow,
    | "titulo"
    | "descricao"
    | "lista_id"
    | "quadro_id"
    | "ordem"
    | "responsavel_id"
    | "equipe_id"
    | "seguidores"
    | "solicitante_id"
    | "prioridade"
    | "etiquetas"
    | "inicio"
    | "prazo"
    | "prazo_hora"
    | "estimativa_horas"
    | "privada"
    | "arquivada"
    | "empreendimento_id"
    | "origem"
    | "origem_id"
    | "vinculo_tipo"
    | "vinculo_id"
    | "vinculo_rotulo"
  > & { recorrencia: Json | null }
>;

export async function criarTarefa(
  t: Pick<TarefaRow, "quadro_id" | "lista_id" | "titulo"> & CamposTarefa & { criado_por: string },
): Promise<Tarefa> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .insert({ ...t, titulo: t.titulo.trim() })
    .select(COLUNAS)
    .single();
  falhou(error);
  return comContagens(data as unknown as ComContagens);
}

export async function atualizarTarefa(id: string, campos: CamposTarefa): Promise<TarefaRow> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return { ...data!, ordem: Number(data!.ordem) };
}

// Mover (arrastar ou "Mover para"): se caiu na lista de conclusão e é recorrente, cria a próxima
// na primeira lista do quadro. Devolve a tarefa gravada e a próxima (se houver).
export async function moverTarefa(
  t: Pick<TarefaRow, "id" | "quadro_id" | "inicio" | "prazo" | "recorrencia" | "concluida_em">,
  listaId: string,
  ordem: number,
  feriados: ReadonlySet<string> = new Set(),
): Promise<{ tarefa: TarefaRow; proxima: Tarefa | null }> {
  const tarefa = await atualizarTarefa(t.id, { lista_id: listaId, ordem });
  let proxima: Tarefa | null = null;
  if (tarefa.concluida_em && !t.concluida_em) {
    const prox = proximaDaRecorrente(t, feriados);
    if (prox) proxima = await repetirTarefa(tarefa, prox);
  }
  return { tarefa, proxima };
}

async function repetirTarefa(t: TarefaRow, datas: { inicio: string | null; prazo: string }) {
  const { data: primeira } = await supabase
    .from("tar_listas")
    .select("id")
    .eq("quadro_id", t.quadro_id)
    .eq("conclusao", false)
    .order("ordem")
    .limit(1)
    .maybeSingle();
  if (!primeira) return null;
  const { data: u } = await supabase.auth.getUser();
  return criarTarefa({
    quadro_id: t.quadro_id,
    lista_id: primeira.id,
    titulo: t.titulo,
    descricao: t.descricao,
    ordem: 0,
    responsavel_id: t.responsavel_id,
    equipe_id: t.equipe_id,
    seguidores: t.seguidores,
    solicitante_id: t.solicitante_id,
    prioridade: t.prioridade,
    etiquetas: t.etiquetas,
    inicio: datas.inicio,
    prazo: datas.prazo,
    prazo_hora: t.prazo_hora,
    estimativa_horas: t.estimativa_horas,
    recorrencia: t.recorrencia,
    privada: t.privada,
    empreendimento_id: t.empreendimento_id,
    origem: t.origem,
    origem_id: t.origem_id,
    vinculo_tipo: t.vinculo_tipo,
    vinculo_id: t.vinculo_id,
    vinculo_rotulo: t.vinculo_rotulo,
    criado_por: u.user?.id ?? "",
  });
}

export async function rebalancearLista(listaId: string) {
  const { error } = await supabase.rpc("tar_rebalancear", { p_lista: listaId });
  falhou(error);
}
export async function apagarTarefa(id: string) {
  const { data: anexos } = await supabase.from("tar_anexos").select("caminho").eq("tarefa_id", id);
  const { error } = await supabase.from("tar_tarefas").delete().eq("id", id);
  falhou(error);
  const caminhos = (anexos ?? []).map((a) => a.caminho);
  if (caminhos.length) await supabase.storage.from(BUCKET).remove(caminhos);
}

// Redistribuir: passa as tarefas abertas escolhidas para outra pessoa.
export async function reatribuir(ids: string[], para: string | null) {
  if (!ids.length) return 0;
  const { data, error } = await supabase
    .from("tar_tarefas")
    .update({ responsavel_id: para })
    .in("id", ids)
    .select("id");
  falhou(error);
  return data?.length ?? 0;
}

// ───────────── detalhe: checklist, comentários, anexos, histórico ─────────────

export interface DetalheTarefa {
  checklist: ItemChecklistTar[];
  comentarios: ComentarioTar[];
  anexos: AnexoTar[];
  historico: HistoricoTar[];
}
export async function carregarDetalhe(tarefaId: string): Promise<DetalheTarefa> {
  const [c, m, a, h] = await Promise.all([
    supabase.from("tar_checklist").select("*").eq("tarefa_id", tarefaId).order("ordem"),
    supabase.from("tar_comentarios").select("*").eq("tarefa_id", tarefaId).order("created_at"),
    supabase.from("tar_anexos").select("*").eq("tarefa_id", tarefaId).order("created_at"),
    supabase.from("tar_historico").select("*").eq("tarefa_id", tarefaId).order("em"),
  ]);
  falhou(c.error);
  falhou(m.error);
  falhou(a.error);
  falhou(h.error);
  return {
    checklist: c.data ?? [],
    comentarios: m.data ?? [],
    anexos: a.data ?? [],
    historico: h.data ?? [],
  };
}

export async function criarItemChecklist(
  tarefaId: string,
  texto: string,
  ordem: number,
  eu: string,
) {
  const { data, error } = await supabase
    .from("tar_checklist")
    .insert({ tarefa_id: tarefaId, texto: texto.trim(), ordem, criado_por: eu })
    .select("*")
    .single();
  falhou(error);
  return data!;
}
export async function marcarItemChecklist(id: string, feito: boolean) {
  const { error } = await supabase.from("tar_checklist").update({ feito }).eq("id", id);
  falhou(error);
}
export async function apagarItemChecklist(id: string) {
  const { error } = await supabase.from("tar_checklist").delete().eq("id", id);
  falhou(error);
}

export async function comentar(tarefaId: string, texto: string, mencoes: string[], eu: string) {
  const { data, error } = await supabase
    .from("tar_comentarios")
    .insert({ tarefa_id: tarefaId, texto: texto.trim(), mencoes, autor_id: eu })
    .select("*")
    .single();
  falhou(error);
  return data!;
}
export async function apagarComentario(id: string) {
  const { error } = await supabase.from("tar_comentarios").delete().eq("id", id);
  falhou(error);
}

const nomeSeguro = (nome: string) =>
  (nome || "arquivo")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-80);

export async function anexar(
  t: Pick<TarefaRow, "id" | "empresa_id">,
  arquivo: File,
  eu: string,
): Promise<AnexoTar> {
  let corpo: Blob = arquivo;
  let nome = arquivo.name || "arquivo";
  let tipo = arquivo.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(tipo)) {
    corpo = await (await fetch(await compressImage(arquivo))).blob();
    tipo = "image/jpeg";
    nome = nome.replace(/\.[^.]+$/, "") + ".jpg";
  }
  const caminho = `${t.empresa_id}/tarefa/${t.id}/${Date.now()}-${nomeSeguro(nome)}`;
  const up = await supabase.storage.from(BUCKET).upload(caminho, corpo, { contentType: tipo });
  falhou(up.error);
  const { data, error } = await supabase
    .from("tar_anexos")
    .insert({
      tarefa_id: t.id,
      nome,
      caminho,
      tamanho: corpo.size,
      tipo_mime: tipo,
      enviado_por: eu,
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    falhou(error);
  }
  return data!;
}
export async function apagarAnexo(a: Pick<AnexoTar, "id" | "caminho">) {
  const { error } = await supabase.from("tar_anexos").delete().eq("id", a.id);
  falhou(error);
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

// ───────────── pendências ─────────────

export async function listarPendencias(): Promise<PendenciaRow[]> {
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("tar_pendencias")
    .select("*")
    .eq("dono_id", u.user?.id ?? "")
    .in("status", ["caixa", "reuniao"])
    .order("created_at", { ascending: false });
  falhou(error);
  return data ?? [];
}

export async function anotarPendencia(p: {
  empresaId: string;
  dono: string;
  texto: string;
  empreendimentoId: string | null;
  foto?: File | null;
  audio?: Blob | null;
}): Promise<PendenciaRow> {
  let foto_path: string | null = null;
  let audio_path: string | null = null;
  const base = `${p.empresaId}/pendencia/${p.dono}/${Date.now()}`;
  if (p.foto) {
    const corpo = await (await fetch(await compressImage(p.foto))).blob();
    foto_path = `${base}-foto.jpg`;
    falhou(
      (await supabase.storage.from(BUCKET).upload(foto_path, corpo, { contentType: "image/jpeg" }))
        .error,
    );
  }
  if (p.audio) {
    const ext = p.audio.type.includes("mp4")
      ? "m4a"
      : p.audio.type.includes("ogg")
        ? "ogg"
        : "webm";
    audio_path = `${base}-audio.${ext}`;
    falhou(
      (
        await supabase.storage
          .from(BUCKET)
          .upload(audio_path, p.audio, { contentType: p.audio.type || "audio/webm" })
      ).error,
    );
  }
  const { data, error } = await supabase
    .from("tar_pendencias")
    .insert({
      texto: p.texto.trim(),
      empreendimento_id: p.empreendimentoId,
      foto_path,
      audio_path,
      dono_id: p.dono,
    })
    .select("*")
    .single();
  if (error) {
    const sobras = [foto_path, audio_path].filter((x): x is string => !!x);
    if (sobras.length) await supabase.storage.from(BUCKET).remove(sobras);
    falhou(error);
  }
  return data!;
}

export async function triarPendencia(
  id: string,
  status: "tarefa" | "compromisso" | "reuniao" | "arquivada" | "caixa",
  destinoId: string | null = null,
) {
  const { error } = await supabase
    .from("tar_pendencias")
    .update({
      status,
      destino_id: destinoId,
      triada_em: status === "caixa" ? null : new Date().toISOString(),
    })
    .eq("id", id);
  falhou(error);
}
export async function apagarPendencia(p: Pick<PendenciaRow, "id" | "foto_path" | "audio_path">) {
  const { error } = await supabase.from("tar_pendencias").delete().eq("id", p.id);
  falhou(error);
  const arquivos = [p.foto_path, p.audio_path].filter((x): x is string => !!x);
  if (arquivos.length) await supabase.storage.from(BUCKET).remove(arquivos);
}

// ───────────── agenda (o necessário para o "Hoje") ─────────────

export async function eventosDoPeriodo(de: string, ate: string): Promise<EventoRow[]> {
  const { data, error } = await supabase
    .from("tar_eventos")
    .select("*")
    .eq("cancelado", false)
    .lt("inicio", ate)
    .gt("fim", de)
    .order("inicio");
  falhou(error);
  return data ?? [];
}

// ───────────── notificações e preferências ─────────────

export async function listarNotificacoes(limite = 30): Promise<NotificacaoRow[]> {
  const { data, error } = await supabase
    .from("tar_notificacoes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limite);
  falhou(error);
  return data ?? [];
}
export async function contarNaoLidas() {
  const { count, error } = await supabase
    .from("tar_notificacoes")
    .select("id", { count: "exact", head: true })
    .is("lida_em", null);
  falhou(error);
  return count ?? 0;
}
export async function marcarLidas(ids: string[] | "todas") {
  let q = supabase
    .from("tar_notificacoes")
    .update({ lida_em: new Date().toISOString() })
    .is("lida_em", null);
  if (ids !== "todas") {
    if (!ids.length) return;
    q = q.in("id", ids);
  }
  const { error } = await q;
  falhou(error);
}

export async function lerPreferencias(): Promise<PreferenciasRow | null> {
  const { data, error } = await supabase.from("tar_preferencias").select("*").maybeSingle();
  falhou(error);
  return data;
}
export async function salvarPreferencias(
  eu: string,
  campos: Partial<
    Pick<PreferenciasRow, "emails" | "resumo_diario" | "resumo_hora" | "agenda_mostra_prazos">
  >,
) {
  const { error } = await supabase
    .from("tar_preferencias")
    .upsert({ perfil_id: eu, ...campos }, { onConflict: "perfil_id" });
  falhou(error);
}

// Primeira lista aberta (não de conclusão) do quadro: onde entram as tarefas novas.
export async function primeiraLista(quadroId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("tar_listas")
    .select("id")
    .eq("quadro_id", quadroId)
    .eq("conclusao", false)
    .order("ordem")
    .limit(1)
    .maybeSingle();
  falhou(error);
  return data?.id ?? null;
}

// Nome do quadro para mostrar: "Minhas tarefas", "Equipe Suprimentos", "Obra · <nome>".
export function nomeDoQuadro(
  q: Pick<QuadroRow, "tipo" | "nome" | "equipe_id" | "empreendimento_id">,
  equipes: Map<string, string>,
  obras: Map<string, string>,
) {
  if (q.tipo === "pessoal") return "Minhas tarefas (pessoal)";
  if (q.tipo === "equipe")
    return `${q.nome} · equipe ${equipes.get(q.equipe_id ?? "") ?? ""}`.trim();
  return `${q.nome} · ${obras.get(q.empreendimento_id ?? "") ?? "obra"}`;
}

// Uma tarefa pelo id (link de notificação/e-mail), com as contagens.
export async function lerTarefa(id: string): Promise<Tarefa | null> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select(COLUNAS)
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  return data ? comContagens(data as unknown as ComContagens) : null;
}

// ───────────── compromissos (criação rápida; a agenda completa vem depois) ─────────────

export type ParticipanteRow = Tabelas["tar_evento_participantes"]["Row"];
export interface EventoComParticipantes extends EventoRow {
  participantes: ParticipanteRow[];
}
export async function eventosComParticipantes(
  de: string,
  ate: string,
): Promise<EventoComParticipantes[]> {
  const { data, error } = await supabase
    .from("tar_eventos")
    .select("*, tar_evento_participantes(*)")
    .eq("cancelado", false)
    .lt("inicio", ate)
    .gt("fim", de)
    .order("inicio");
  falhou(error);
  return (data ?? []).map(({ tar_evento_participantes, ...e }) => ({
    ...e,
    participantes: tar_evento_participantes ?? [],
  }));
}

export async function criarCompromisso(e: {
  titulo: string;
  tipo: string;
  inicio: string; // ISO
  fim: string; // ISO
  dia_inteiro: boolean;
  local: string;
  empreendimento_id: string | null;
  organizador_id: string;
  participantes: string[]; // perfis
}): Promise<EventoRow> {
  const { participantes, ...campos } = e;
  const { data, error } = await supabase
    .from("tar_eventos")
    .insert({ ...campos, titulo: campos.titulo.trim() })
    .select("*")
    .single();
  falhou(error);
  const outros = participantes.filter((p) => p !== e.organizador_id);
  if (outros.length) {
    const r = await supabase
      .from("tar_evento_participantes")
      .insert(outros.map((perfil_id) => ({ evento_id: data!.id, perfil_id })));
    falhou(r.error);
  }
  return data!;
}

// Reuniões dos últimos 30 dias que ainda não têm ata aprovada (aviso no "Hoje").
export async function reunioesSemAta(): Promise<EventoRow[]> {
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("tar_eventos")
    .select("*, tar_atas(status)")
    .eq("tipo", "reuniao")
    .eq("cancelado", false)
    .gte("inicio", desde)
    .lt("inicio", new Date().toISOString())
    .order("inicio", { ascending: false });
  falhou(error);
  return (
    (data ?? []) as unknown as (EventoRow & {
      tar_atas: { status: string }[] | { status: string } | null;
    })[]
  )
    .filter((e) => {
      const a = Array.isArray(e.tar_atas) ? e.tar_atas[0] : e.tar_atas;
      return !a || a.status !== "aprovada";
    })
    .map(({ tar_atas: _a, ...e }) => e as EventoRow);
}

// Quem dos convidados internos já tem compromisso no horário (aviso de conflito).
export async function ocupados(pessoas: string[], inicio: string, fim: string) {
  if (!pessoas.length) return [];
  const { data, error } = await supabase.rpc("tar_ocupados", {
    p_pessoas: pessoas,
    p_inicio: inicio,
    p_fim: fim,
  });
  falhou(error);
  return (data ?? []) as { perfil_id: string; inicio: string; fim: string }[];
}

// ───────────── agenda ─────────────

export type CamposEvento = Partial<
  Pick<
    EventoRow,
    | "titulo"
    | "tipo"
    | "inicio"
    | "fim"
    | "dia_inteiro"
    | "local"
    | "link"
    | "pauta"
    | "lembretes"
    | "cancelado"
    | "empreendimento_id"
    | "modelo_reuniao"
  > & { recorrencia: Json | null }
>;
export async function lerEvento(id: string): Promise<EventoComParticipantes | null> {
  const { data, error } = await supabase
    .from("tar_eventos")
    .select("*, tar_evento_participantes(*)")
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!data) return null;
  const { tar_evento_participantes, ...e } = data;
  return { ...e, participantes: tar_evento_participantes ?? [] };
}
export async function criarEvento(
  e: Pick<EventoRow, "titulo" | "inicio" | "fim"> & CamposEvento & { organizador_id: string },
): Promise<EventoRow> {
  const { data, error } = await supabase
    .from("tar_eventos")
    .insert({ ...e, titulo: e.titulo.trim() })
    .select("*")
    .single();
  falhou(error);
  return data!;
}
export async function atualizarEvento(id: string, campos: CamposEvento) {
  const { error } = await supabase.from("tar_eventos").update(campos).eq("id", id);
  falhou(error);
}
export async function apagarEvento(id: string) {
  const { error } = await supabase.from("tar_eventos").delete().eq("id", id);
  falhou(error);
}

export interface NovoParticipante {
  perfil_id?: string;
  equipe_id?: string;
  nome?: string;
  email?: string;
}
export async function adicionarParticipantes(
  eventoId: string,
  ps: NovoParticipante[],
): Promise<ParticipanteRow[]> {
  if (!ps.length) return [];
  const { data, error } = await supabase
    .from("tar_evento_participantes")
    .insert(
      ps.map((p) => ({
        evento_id: eventoId,
        perfil_id: p.perfil_id ?? null,
        equipe_id: p.equipe_id ?? null,
        nome: (p.nome ?? "").trim(),
        email: (p.email ?? "").trim().toLowerCase(),
      })),
    )
    .select("*");
  falhou(error);
  return data ?? [];
}
export async function removerParticipante(id: string) {
  const { error } = await supabase.from("tar_evento_participantes").delete().eq("id", id);
  falhou(error);
}
export async function responderConvite(
  eventoId: string,
  resposta: "aceito" | "recusado" | "talvez",
) {
  const { error } = await supabase.rpc("tar_responder_convite", {
    p_evento: eventoId,
    p_resposta: resposta,
  });
  falhou(error);
}

// Prazos das tarefas que aparecem na agenda (opção liga/desliga): as abertas com prazo no período.
export async function prazosNoPeriodo(de: string, ate: string): Promise<TarefaRow[]> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select("*")
    .is("concluida_em", null)
    .eq("arquivada", false)
    .gte("prazo", de)
    .lte("prazo", ate)
    .limit(500);
  falhou(error);
  return data ?? [];
}

// ───────────── reuniões e atas ─────────────

export type AtaRow = Tabelas["tar_atas"]["Row"];
export type ItemAtaRow = Tabelas["tar_ata_itens"]["Row"];
export interface ReuniaoComAta extends EventoRow {
  ata: Pick<AtaRow, "id" | "status"> | null;
}
export async function listarReunioes(de: string, ate: string): Promise<ReuniaoComAta[]> {
  const { data, error } = await supabase
    .from("tar_eventos")
    .select("*, tar_atas(id, status)")
    .eq("tipo", "reuniao")
    .gte("inicio", de)
    .lte("inicio", ate)
    .order("inicio", { ascending: false });
  falhou(error);
  return ((data ?? []) as unknown as (EventoRow & { tar_atas: AtaRow[] | AtaRow | null })[]).map(
    ({ tar_atas, ...e }) => {
      const a = Array.isArray(tar_atas) ? tar_atas[0] : tar_atas;
      return { ...e, ata: a ? { id: a.id, status: a.status } : null };
    },
  );
}

export interface AtaCompleta {
  ata: AtaRow;
  itens: ItemAtaRow[];
}
export async function lerAta(eventoId: string): Promise<AtaCompleta | null> {
  const { data, error } = await supabase
    .from("tar_atas")
    .select("*, tar_ata_itens(*)")
    .eq("evento_id", eventoId)
    .maybeSingle();
  falhou(error);
  if (!data) return null;
  const { tar_ata_itens, ...ata } = data;
  return { ata, itens: (tar_ata_itens ?? []).sort((a, b) => a.ordem - b.ordem) };
}
export async function criarAta(
  eventoId: string,
  campos: Pick<AtaRow, "modelo"> & { presencas: NonNullable<Json>; assuntos: NonNullable<Json> },
): Promise<AtaRow> {
  const { data, error } = await supabase
    .from("tar_atas")
    .insert({ evento_id: eventoId, ...campos })
    .select("*")
    .single();
  falhou(error);
  return data!;
}
export async function salvarAta(
  id: string,
  campos: Partial<{
    presencas: NonNullable<Json>;
    assuntos: NonNullable<Json>;
    status: string;
    enviada_revisao_em: string | null;
    aprovada_por: string | null;
    aprovada_em: string | null;
  }>,
) {
  const { error } = await supabase.from("tar_atas").update(campos).eq("id", id);
  falhou(error);
}

// Grava os itens de ação: apaga os removidos, atualiza os existentes e insere os novos.
export async function salvarItensAta(
  ataId: string,
  itens: {
    id?: string;
    descricao: string;
    responsavel_id: string | null;
    prazo: string | null;
    tarefa_id?: string | null;
  }[],
  antigos: string[],
): Promise<ItemAtaRow[]> {
  const manter = new Set(itens.map((i) => i.id).filter(Boolean));
  const sair = antigos.filter((id) => !manter.has(id));
  if (sair.length) falhou((await supabase.from("tar_ata_itens").delete().in("id", sair)).error);
  const out: ItemAtaRow[] = [];
  for (const [ordem, i] of itens.entries()) {
    const campos = {
      descricao: i.descricao.trim(),
      responsavel_id: i.responsavel_id,
      prazo: i.prazo,
      ordem,
      tarefa_id: i.tarefa_id ?? null,
    };
    const r = i.id
      ? await supabase.from("tar_ata_itens").update(campos).eq("id", i.id).select("*").single()
      : await supabase
          .from("tar_ata_itens")
          .insert({ ata_id: ataId, ...campos })
          .select("*")
          .single();
    falhou(r.error);
    out.push(r.data!);
  }
  return out;
}

// Pendências marcadas "para a próxima reunião" na obra (as minhas e as dos outros que eu vejo).
export async function pendenciasParaReuniao(empreendimentoId: string): Promise<PendenciaRow[]> {
  const { data, error } = await supabase
    .from("tar_pendencias")
    .select("*")
    .eq("status", "reuniao")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at");
  falhou(error);
  return data ?? [];
}

// Tarefas abertas dos quadros da obra (para a pauta e o PDF da semana).
export async function tarefasDaObra(empreendimentoId: string): Promise<TarefaRow[]> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .eq("arquivada", false)
    .limit(2000);
  falhou(error);
  return data ?? [];
}

// ───────────── PDF da semana ─────────────

// Tarefas que podem entrar no PDF (abertas e concluídas a partir de `desde`), com lista e quadro.
export async function tarefasParaSemana(
  desde: string,
): Promise<(TarefaRow & { quadro: string; tipo_quadro: string })[]> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select("*, tar_quadros(nome, tipo)")
    .eq("arquivada", false)
    .or(`concluida_em.is.null,concluida_em.gte.${desde}`)
    .limit(3000);
  falhou(error);
  return (
    (data ?? []) as unknown as (TarefaRow & {
      tar_quadros: { nome: string; tipo: string } | null;
    })[]
  ).map(({ tar_quadros, ...t }) => ({
    ...t,
    quadro: tar_quadros?.nome ?? "",
    tipo_quadro: tar_quadros?.tipo ?? "",
  }));
}
export async function atasDoPeriodo(de: string, ate: string) {
  const { data, error } = await supabase
    .from("tar_eventos")
    .select(
      "id, titulo, inicio, empreendimento_id, tar_atas(status, assuntos, tar_ata_itens(descricao, responsavel_id, prazo))",
    )
    .eq("tipo", "reuniao")
    .eq("cancelado", false)
    .gte("inicio", de)
    .lte("inicio", ate);
  falhou(error);
  return (data ?? []) as unknown as {
    id: string;
    titulo: string;
    inicio: string;
    empreendimento_id: string | null;
    tar_atas:
      | {
          status: string;
          assuntos: Json;
          tar_ata_itens: {
            descricao: string;
            responsavel_id: string | null;
            prazo: string | null;
          }[];
        }[]
      | {
          status: string;
          assuntos: Json;
          tar_ata_itens: {
            descricao: string;
            responsavel_id: string | null;
            prazo: string | null;
          }[];
        }
      | null;
  }[];
}

// Eventos para a agenda do período: os que tocam o período e os recorrentes que começaram antes
// (as repetições são calculadas na tela).
export async function eventosDaAgenda(de: string, ate: string): Promise<EventoComParticipantes[]> {
  const [noPeriodo, recorrentes] = await Promise.all([
    eventosComParticipantes(de, ate),
    supabase
      .from("tar_eventos")
      .select("*, tar_evento_participantes(*)")
      .eq("cancelado", false)
      .not("recorrencia", "is", null)
      .lt("inicio", de),
  ]);
  falhou(recorrentes.error);
  const extra = (recorrentes.data ?? []).map(({ tar_evento_participantes, ...e }) => ({
    ...e,
    participantes: tar_evento_participantes ?? [],
  }));
  const vistos = new Set(noPeriodo.map((e) => e.id));
  return [...noPeriodo, ...extra.filter((e) => !vistos.has(e.id))];
}

// ───────────── e-mails (Edge Function "enviar-email-suprimentos") ─────────────

export interface ResultadoEmail {
  ok?: boolean;
  configurado?: boolean;
  enviados?: number;
  erro?: string;
}
async function chamarEmail(corpo: Record<string, unknown>): Promise<ResultadoEmail> {
  const { data, error } = await supabase.functions.invoke("enviar-email-suprimentos", {
    body: corpo,
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let msg = error.message;
    try {
      const j = ctx ? await ctx.json() : null;
      if (j?.erro) msg = j.erro;
    } catch {
      /* sem corpo */
    }
    if (/Failed to send a request|FunctionsFetchError|404/i.test(msg))
      msg = "A função de e-mail ainda não foi publicada no Supabase.";
    throw new Error(msg);
  }
  return (data ?? {}) as ResultadoEmail;
}
// Texto curto para a tela depois de um envio.
export function avisoDoEnvio(r: ResultadoEmail, oQue: string) {
  if (r.configurado === false) return `${oQue}: e-mail ainda não configurado (só aviso no app).`;
  if (r.enviados === 0) return "";
  return r.enviados
    ? `${oQue} por e-mail para ${r.enviados} ${r.enviados === 1 ? "pessoa" : "pessoas"}.`
    : "";
}

export const enviarConvites = (
  eventoId: string,
  situacao: "novo" | "remarcado" | "cancelado",
  participantes?: string[],
) =>
  chamarEmail({
    tipo: "tarefas_convite",
    evento_id: eventoId,
    situacao,
    ...(participantes ? { participantes } : {}),
  });
export const enviarAtaAprovada = (eventoId: string, pdfBase64: string) =>
  chamarEmail({ tipo: "tarefas_ata", evento_id: eventoId, pdf: pdfBase64 });
export const enviarPdfSemanaEmail = (p: {
  pdf: string;
  emails: string[];
  rotulo: string;
  inicio: string;
  fim: string;
  mensagem: string;
}) => chamarEmail({ tipo: "tarefas_pdf", ...p });

export async function paraBase64(blob: Blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

// envio automático da semana
export type EnvioPdfRow = Tabelas["tar_envios_pdf"]["Row"];
export async function listarEnviosPdf(): Promise<EnvioPdfRow[]> {
  const { data, error } = await supabase.from("tar_envios_pdf").select("*").order("created_at");
  falhou(error);
  return data ?? [];
}
export async function criarEnvioPdf(
  e: Pick<
    EnvioPdfRow,
    "recorte_tipo" | "recorte_id" | "rotulo" | "dia_semana" | "hora" | "destinatarios"
  >,
) {
  const { error } = await supabase.from("tar_envios_pdf").insert(e);
  falhou(error);
}
export async function alterarEnvioPdf(id: string, campos: Partial<Pick<EnvioPdfRow, "ativo">>) {
  const { error } = await supabase.from("tar_envios_pdf").update(campos).eq("id", id);
  falhou(error);
}
export async function apagarEnvioPdf(id: string) {
  const { error } = await supabase.from("tar_envios_pdf").delete().eq("id", id);
  falhou(error);
}

// link .ics privado (assinar no Google/Outlook)
export const linkIcs = (token: string) =>
  `${String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "")}/functions/v1/enviar-email-suprimentos?ics=${token}`;
export async function novoLinkIcs(eu: string) {
  const token = crypto.randomUUID();
  const { error } = await supabase
    .from("tar_preferencias")
    .upsert({ perfil_id: eu, ics_token: token }, { onConflict: "perfil_id" });
  falhou(error);
  return token;
}

// convite externo (página pública, sem login)
export interface ConvitePublico {
  titulo: string;
  inicio: string;
  fim: string;
  dia_inteiro: boolean;
  local: string;
  link: string;
  organizador: string;
  empresa: string;
  nome: string;
  resposta: string;
  cancelado: boolean;
}
export async function lerConvite(token: string): Promise<ConvitePublico | null> {
  const { data, error } = await supabase.rpc("tar_convite_por_token", { p_token: token });
  if (error) return null;
  return ((data ?? []) as ConvitePublico[])[0] ?? null;
}
export async function responderConviteExterno(
  token: string,
  resposta: "aceito" | "recusado" | "talvez",
) {
  const { data, error } = await supabase.rpc("tar_responder_convite_externo", {
    p_token: token,
    p_resposta: resposta,
  });
  falhou(error);
  return data === true;
}

// ───────────── vínculos com os outros módulos ─────────────

export async function tarefasDoVinculo(tipo: string, id: string): Promise<TarefaRow[]> {
  const { data, error } = await supabase
    .from("tar_tarefas")
    .select("*")
    .eq("vinculo_tipo", tipo)
    .eq("vinculo_id", id)
    .eq("arquivada", false)
    .order("created_at");
  falhou(error);
  return data ?? [];
}
export async function quadroDoCartaoProjeto(cartaoId: string): Promise<string | null> {
  const { data } = await supabase
    .from("proj_cartoes")
    .select("quadro_id")
    .eq("id", cartaoId)
    .maybeSingle();
  return data?.quadro_id ?? null;
}

// Agenda e Tarefas no RDO do dia: compromissos da obra no dia e tarefas da obra concluídas no dia.
export async function agendaDoDiaDaObra(empreendimentoId: string, dia: string) {
  const ini = new Date(`${dia}T00:00:00-03:00`).toISOString();
  const fim = new Date(`${dia}T23:59:59-03:00`).toISOString();
  const [e, t] = await Promise.all([
    supabase
      .from("tar_eventos")
      .select("id, titulo, tipo, inicio, fim, dia_inteiro, local")
      .eq("empreendimento_id", empreendimentoId)
      .eq("cancelado", false)
      .lt("inicio", fim)
      .gt("fim", ini)
      .order("inicio"),
    supabase
      .from("tar_tarefas")
      .select("id, titulo, responsavel_id, concluida_em")
      .eq("empreendimento_id", empreendimentoId)
      .gte("concluida_em", ini)
      .lte("concluida_em", fim)
      .order("concluida_em"),
  ]);
  falhou(e.error);
  falhou(t.error);
  return { eventos: e.data ?? [], concluidas: t.data ?? [] };
}
