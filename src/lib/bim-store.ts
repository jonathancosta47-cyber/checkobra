// Modelos BIM no Supabase: tabela bim_modelos e bucket privado "modelos-bim". O envio usa upload
// retomável (TUS, pedaços de 6 MB) com progresso; baixar usa URL assinada.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  caminhoArquivo,
  ehRecusaDeTamanho,
  LimiteExcedido,
  mensagemRecusaSupabase,
  type Disciplina,
  type SchemaIfc,
} from "./bim";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export type ModeloBim = Database["public"]["Tables"]["bim_modelos"]["Row"];
const BUCKET = "modelos-bim";

export async function listarModelos(empreendimentoId: string): Promise<ModeloBim[]> {
  const { data, error } = await supabase
    .from("bim_modelos")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at", { ascending: false });
  falhou(error);
  return data ?? [];
}

export async function lerModelo(id: string): Promise<ModeloBim | null> {
  const { data, error } = await supabase.from("bim_modelos").select("*").eq("id", id).maybeSingle();
  falhou(error);
  return data;
}

export async function criarModelo(m: {
  empreendimentoId: string;
  nome: string;
  disciplina: Disciplina;
  revisao: string;
  tamanho: number;
  grupoId?: string;
  enviadoPor: string;
}): Promise<ModeloBim> {
  // a 1ª revisão abre o grupo com o próprio id (o banco recusa grupo_id de um modelo que não existe)
  const id = crypto.randomUUID();
  const { data, error } = await supabase
    .from("bim_modelos")
    .insert({
      id,
      empreendimento_id: m.empreendimentoId,
      nome: m.nome.trim(),
      disciplina: m.disciplina,
      revisao: m.revisao.trim(),
      tamanho: m.tamanho,
      enviado_por: m.enviadoPor,
      grupo_id: m.grupoId ?? id,
      status: "enviando",
    })
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function atualizarModelo(
  id: string,
  campos: Partial<{
    nome: string;
    disciplina: Disciplina;
    revisao: string;
    status: "enviando" | "convertendo" | "pronto" | "erro";
    mensagem_erro: string;
    arquivo_ifc_path: string;
    arquivo_frag_path: string;
    tamanho_frag: number;
    schema_ifc: SchemaIfc | null;
  }>,
): Promise<ModeloBim> {
  const { data, error } = await supabase
    .from("bim_modelos")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function apagarModelo(
  m: Pick<ModeloBim, "id" | "arquivo_ifc_path" | "arquivo_frag_path">,
) {
  const arquivos = [m.arquivo_ifc_path, m.arquivo_frag_path].filter((x): x is string => !!x);
  const { error } = await supabase.from("bim_modelos").delete().eq("id", m.id);
  falhou(error);
  if (arquivos.length) await supabase.storage.from(BUCKET).remove(arquivos);
}

// Envio retomável (TUS): continua de onde parou se a conexão cair; substitui se já existir.
export async function enviarArquivo(
  m: Pick<ModeloBim, "id" | "empresa_id" | "empreendimento_id">,
  ext: "ifc" | "ifc.gz" | "frag",
  corpo: Blob,
  onProgresso: (fracao: number) => void,
): Promise<string> {
  const caminho = caminhoArquivo(m.empresa_id, m.empreendimento_id, m.id, ext);
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Faça login de novo.");
  const url = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  const chave = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "");
  const { Upload } = await import("tus-js-client");
  await new Promise<void>((ok, erro) => {
    const up = new Upload(corpo, {
      endpoint: `${url}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${token}`, apikey: chave, "x-upsert": "true" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024, // exigido pelo Supabase
      metadata: {
        bucketName: BUCKET,
        objectName: caminho,
        contentType: "application/octet-stream",
        cacheControl: "3600",
      },
      onError: (e) => {
        const status = (
          e as { originalResponse?: { getStatus(): number } | null }
        ).originalResponse?.getStatus();
        erro(
          ehRecusaDeTamanho(status, e.message)
            ? new LimiteExcedido(mensagemRecusaSupabase(corpo.size), "supabase")
            : e,
        );
      },
      onProgress: (enviado, total) => onProgresso(total ? enviado / total : 0),
      onSuccess: () => ok(),
    });
    up.findPreviousUploads().then((anteriores) => {
      if (anteriores[0]) up.resumeFromPreviousUpload(anteriores[0]);
      up.start();
    }, erro);
  });
  return caminho;
}

// Baixa um arquivo do bucket (URL assinada) com progresso.
export async function baixarArquivo(caminho: string, onProgresso?: (fracao: number) => void) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 3600);
  falhou(error);
  const r = await fetch(data!.signedUrl);
  if (!r.ok || !r.body) throw new Error("Não foi possível baixar o modelo.");
  const total = Number(r.headers.get("content-length")) || 0;
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let recebido = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    recebido += value.length;
    if (total) onProgresso?.(recebido / total);
  }
  const bytes = new Uint8Array(recebido);
  let pos = 0;
  for (const p of partes) {
    bytes.set(p, pos);
    pos += p.length;
  }
  return bytes;
}

export async function urlParaBaixar(caminho: string, nomeArquivo: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(caminho, 600, { download: nomeArquivo });
  falhou(error);
  return data!.signedUrl;
}

// ───────────── parte 2: pavimentos, mapa de categorias e vínculos ─────────────

export type PavimentoBim = Database["public"]["Tables"]["bim_pavimentos"]["Row"];

export async function listarPavimentosBim(modeloId: string): Promise<PavimentoBim[]> {
  const { data, error } = await supabase
    .from("bim_pavimentos")
    .select("*")
    .eq("modelo_id", modeloId)
    .order("elevacao");
  falhou(error);
  return data ?? [];
}

export async function salvarPavimentosBim(
  modeloId: string,
  linhas: {
    storey_local_id: number;
    global_id: string;
    nome_ifc: string;
    elevacao: number | null;
    local_id: string | null;
  }[],
) {
  if (!linhas.length) return;
  const { error } = await supabase.from("bim_pavimentos").upsert(
    linhas.map((l) => ({ ...l, modelo_id: modeloId })),
    { onConflict: "modelo_id,storey_local_id" },
  );
  falhou(error);
}

export async function ligarPavimento(id: string, localId: string | null) {
  const { error } = await supabase
    .from("bim_pavimentos")
    .update({ local_id: localId })
    .eq("id", id);
  falhou(error);
}

// pavimentos de vários modelos (para o 4D e as ações)
export async function pavimentosDosModelos(modeloIds: string[]): Promise<PavimentoBim[]> {
  if (!modeloIds.length) return [];
  const { data, error } = await supabase
    .from("bim_pavimentos")
    .select("*")
    .in("modelo_id", modeloIds);
  falhou(error);
  return data ?? [];
}

export type RegraMapaBim = Database["public"]["Tables"]["bim_mapa_categorias"]["Row"];

export async function listarMapaBim(): Promise<RegraMapaBim[]> {
  const { data, error } = await supabase.from("bim_mapa_categorias").select("*").order("ordem");
  falhou(error);
  return data ?? [];
}
export async function inserirRegrasBim(
  regras: { categoria_ifc: string; palavras: string; atividade_codigo: string; ordem: number }[],
) {
  if (!regras.length) return;
  const { error } = await supabase.from("bim_mapa_categorias").insert(regras);
  falhou(error);
}
export async function atualizarRegraBim(
  id: string,
  campos: { palavras?: string; atividade_codigo?: string; ordem?: number },
) {
  const { error } = await supabase.from("bim_mapa_categorias").update(campos).eq("id", id);
  falhou(error);
}
export async function apagarRegraBim(id: string) {
  const { error } = await supabase.from("bim_mapa_categorias").delete().eq("id", id);
  falhou(error);
}

export type VinculoBim = Database["public"]["Tables"]["bim_vinculos"]["Row"];
export type TipoVinculo = "tarefa" | "fvs" | "at" | "orcamento_item";

export async function vinculosDosModelos(modeloIds: string[]): Promise<VinculoBim[]> {
  if (!modeloIds.length) return [];
  const { data, error } = await supabase
    .from("bim_vinculos")
    .select("*")
    .in("modelo_id", modeloIds);
  falhou(error);
  return data ?? [];
}
export async function vinculosDoRegistro(tipo: TipoVinculo, refId: string): Promise<VinculoBim[]> {
  const { data, error } = await supabase
    .from("bim_vinculos")
    .select("*")
    .eq("tipo", tipo)
    .eq("ref_id", refId);
  falhou(error);
  return data ?? [];
}
export async function criarVinculo(v: {
  modeloId: string;
  globalId: string;
  tipo: TipoVinculo;
  refId: string;
  criadoPor: string;
}) {
  const { error } = await supabase.from("bim_vinculos").insert({
    modelo_id: v.modeloId,
    global_id: v.globalId,
    tipo: v.tipo,
    ref_id: v.refId,
    criado_por: v.criadoPor,
  });
  if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
}
export async function apagarVinculo(id: string) {
  const { error } = await supabase.from("bim_vinculos").delete().eq("id", id);
  falhou(error);
}

// Nº de modelos (não revisões) prontos do empreendimento (card Projetos da tela de início).
export async function contarModelosProntos(empreendimentoId: string): Promise<number> {
  const { data, error } = await supabase
    .from("bim_modelos")
    .select("grupo_id")
    .eq("empreendimento_id", empreendimentoId)
    .eq("status", "pronto");
  falhou(error);
  return new Set((data ?? []).map((m) => m.grupo_id)).size;
}
