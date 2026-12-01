// Modelos BIM no Supabase: tabela bim_modelos e bucket privado "modelos-bim". O envio usa upload
// retomável (TUS, pedaços de 6 MB) com progresso; baixar usa URL assinada.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { caminhoArquivo, type Disciplina, type SchemaIfc } from "./bim";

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
  const { data, error } = await supabase
    .from("bim_modelos")
    .insert({
      empreendimento_id: m.empreendimentoId,
      nome: m.nome.trim(),
      disciplina: m.disciplina,
      revisao: m.revisao.trim(),
      tamanho: m.tamanho,
      enviado_por: m.enviadoPor,
      // a 1ª revisão abre o grupo (o gatilho troca pelo próprio id)
      grupo_id: m.grupoId ?? crypto.randomUUID(),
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
  ext: "ifc" | "frag",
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
      onError: (e) => erro(e),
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
