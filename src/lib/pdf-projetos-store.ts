// Documentos em PDF da Gestão de Projetos no Supabase: revisões com arquivo PDF (bucket privado
// "projetos"), envio retomável (TUS) com miniatura da 1ª página, marcações sobre as páginas e os
// apontamentos (cartões) ligados a elas.
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { caminhoProjeto } from "./projetos";
import { ehPdf, limitePdfMb, type MarcacaoBase, type Ponto } from "./pdf-projetos";
import {
  conferirAntesDeEnviar,
  erroDeRevisao,
  impressaoDigital,
  type CamposRevisao,
  type RevisaoRow,
} from "./projetos-store";

type Tabelas = Database["public"]["Tables"];
export type MarcacaoRow = Tabelas["proj_pdf_marcacoes"]["Row"];
export type Marcacao = MarcacaoBase & Pick<MarcacaoRow, "revisao_id" | "empreendimento_id">;
const BUCKET = "projetos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export const LIMITE_PDF_MB = limitePdfMb(import.meta.env["VITE_PDF_LIMITE_MB"]);

// ───────────── documentos ─────────────

export async function listarDocumentosPdf(empreendimentoId: string): Promise<RevisaoRow[]> {
  const { data, error } = await supabase
    .from("proj_revisoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .not("arquivo_path", "is", null)
    .order("codigo")
    .order("data", { ascending: false });
  falhou(error);
  return (data ?? []).filter((r) => ehPdf(r.arquivo_nome));
}

export interface DocumentoAberto {
  revisao: RevisaoRow;
  irmas: RevisaoRow[]; // todas as revisões do mesmo documento (inclui esta)
  disciplina: { id: string; nome: string; cor: string } | null;
  url: string;
}

export async function abrirDocumento(revisaoId: string): Promise<DocumentoAberto | null> {
  const { data: r, error } = await supabase
    .from("proj_revisoes")
    .select("*")
    .eq("id", revisaoId)
    .maybeSingle();
  falhou(error);
  if (!r?.arquivo_path) return null;
  const [irmas, disc, url] = await Promise.all([
    supabase
      .from("proj_revisoes")
      .select("*")
      .eq("empreendimento_id", r.empreendimento_id)
      .ilike(
        "codigo",
        r.codigo.trim().replace(/[%_\\]/g, (c) => `\\${c}`),
      )
      .not("arquivo_path", "is", null),
    r.disciplina_id
      ? supabase
          .from("proj_disciplinas")
          .select("id, nome, cor")
          .eq("id", r.disciplina_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    urlAssinada(r.arquivo_path),
  ]);
  falhou(irmas.error);
  return {
    revisao: r,
    irmas: (irmas.data ?? []).filter((x) => ehPdf(x.arquivo_nome)),
    disciplina: disc.data ?? null,
    url,
  };
}

export async function urlAssinada(caminho: string, segundos = 3600) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, segundos);
  falhou(error);
  return data!.signedUrl;
}

export async function urlsDasMiniaturas(caminhos: string[]): Promise<Record<string, string>> {
  const validos = [...new Set(caminhos.filter(Boolean))];
  if (!validos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(validos, 3600);
  if (error) return {};
  const pares: [string, string][] = [];
  for (const d of data ?? []) if (d.path && d.signedUrl) pares.push([d.path, d.signedUrl]);
  return Object.fromEntries(pares);
}

export async function baixarOriginal(caminho: string, nome: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(caminho, 600, { download: nome });
  falhou(error);
  return data!.signedUrl;
}

export async function bytesDoArquivo(caminho: string) {
  const { lerDoAparelho } = await import("./pdf-cache");
  const guardado = await lerDoAparelho(caminho);
  if (guardado) return guardado;
  const { data, error } = await supabase.storage.from(BUCKET).download(caminho);
  falhou(error);
  return data!.arrayBuffer();
}

// Envio retomável (TUS): continua de onde parou se a conexão cair.
async function enviarTus(caminho: string, corpo: Blob, onProgresso: (f: number) => void) {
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
      headers: { authorization: `Bearer ${token}`, apikey: chave, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024, // exigido pelo Supabase
      metadata: {
        bucketName: BUCKET,
        objectName: caminho,
        contentType: "application/pdf",
        cacheControl: "3600",
      },
      onError: (e) => {
        const status = (
          e as { originalResponse?: { getStatus(): number } | null }
        ).originalResponse?.getStatus();
        erro(
          status === 413 || /maximum size|too large|exceed/i.test(e.message)
            ? new Error(
                "O servidor recusou o arquivo pelo tamanho. Confira o limite de upload do Supabase.",
              )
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
}

// Envia um PDF como revisão de um documento: arquivo (TUS), miniatura da 1ª página e o registro.
export async function enviarPdf(
  empresaId: string,
  empreendimentoId: string,
  campos: CamposRevisao,
  arquivo: File,
  enviadoPor: string,
  onProgresso: (fracao: number) => void,
  hash?: string | null, // impressão digital já calculada ao pôr na lista
): Promise<RevisaoRow> {
  if (!ehPdf(arquivo.name, arquivo.type)) throw new Error(`${arquivo.name}: não é um PDF.`);
  if (arquivo.size > LIMITE_PDF_MB * 1024 * 1024)
    throw new Error(`${arquivo.name}: o limite é ${LIMITE_PDF_MB} MB por arquivo.`);
  // miniatura antes do envio: se o PDF estiver corrompido, avisa sem gastar o upload
  const { miniaturaDoPdf } = await import("./pdfjs");
  let mini: Awaited<ReturnType<typeof miniaturaDoPdf>>;
  try {
    mini = await miniaturaDoPdf(arquivo);
  } catch {
    throw new Error(
      `${arquivo.name}: o PDF não abriu (arquivo corrompido ou protegido por senha).`,
    );
  }
  const arquivo_sha256 = hash === undefined ? await impressaoDigital(arquivo) : hash;
  // confere no banco agora (outra pessoa pode ter enviado enquanto a lista era montada)
  await conferirAntesDeEnviar(empreendimentoId, campos, arquivo, arquivo_sha256);
  const caminho = caminhoProjeto(empresaId, empreendimentoId, "documentos", arquivo.name);
  onProgresso(0.01); // conferido e com miniatura: começa a subir
  await enviarTus(caminho, arquivo, (f) => onProgresso(0.01 + f * 0.94));
  let miniatura_path: string | null = null;
  if (mini.miniatura) {
    miniatura_path = caminhoProjeto(empresaId, empreendimentoId, "miniaturas", "pagina1.jpg");
    const up = await supabase.storage
      .from(BUCKET)
      .upload(miniatura_path, mini.miniatura, { contentType: "image/jpeg", upsert: false });
    if (up.error) miniatura_path = null; // sem miniatura a lista mostra o ícone
  }
  const { data, error } = await supabase
    .from("proj_revisoes")
    .insert({
      ...campos,
      codigo: campos.codigo.trim(),
      revisao: campos.revisao.trim(),
      empreendimento_id: empreendimentoId,
      arquivo_path: caminho,
      arquivo_nome: arquivo.name,
      tamanho: arquivo.size,
      paginas: mini.paginas,
      miniatura_path,
      arquivo_sha256,
      enviado_por: enviadoPor,
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage
      .from(BUCKET)
      .remove([caminho, ...(miniatura_path ? [miniatura_path] : [])]);
    throw new Error(erroDeRevisao(error.message, campos));
  }
  // já fica no aparelho: abrir logo depois do envio não baixa de novo
  void import("./pdf-cache").then((c) => c.guardarNoAparelho(caminho, arquivo));
  onProgresso(1);
  return data!;
}

// ───────────── marcações ─────────────

const paraMarcacao = (m: MarcacaoRow): Marcacao => ({
  ...m,
  pontos: Array.isArray(m.pontos) ? (m.pontos as unknown as Ponto[]) : [],
});

export async function listarMarcacoes(revisaoId: string): Promise<Marcacao[]> {
  const { data, error } = await supabase
    .from("proj_pdf_marcacoes")
    .select("*")
    .eq("revisao_id", revisaoId)
    .order("pagina")
    .order("created_at");
  falhou(error);
  return (data ?? []).map(paraMarcacao);
}

export async function criarMarcacao(
  m: Pick<
    Marcacao,
    "empreendimento_id" | "revisao_id" | "pagina" | "tipo" | "pontos" | "texto" | "cor"
  >,
  autorId: string,
): Promise<Marcacao> {
  const { data, error } = await supabase
    .from("proj_pdf_marcacoes")
    .insert({
      ...m,
      pontos: m.pontos.map(([x, y]) => [round(x), round(y)]) as unknown as NonNullable<Json>,
      autor_id: autorId,
    })
    .select("*")
    .single();
  falhou(error);
  return paraMarcacao(data!);
}
const round = (n: number) => Math.round(n * 100) / 100;

export async function atualizarMarcacao(id: string, campos: { texto?: string; cor?: string }) {
  const { data, error } = await supabase
    .from("proj_pdf_marcacoes")
    .update(campos)
    .eq("id", id)
    .select("id");
  falhou(error);
  if (!data?.length)
    throw new Error("Só quem fez a marcação (ou admin/engenheiro) pode alterá-la.");
}

export async function apagarMarcacao(id: string) {
  const { data, error } = await supabase
    .from("proj_pdf_marcacoes")
    .delete()
    .eq("id", id)
    .select("id");
  falhou(error);
  if (!data?.length) throw new Error("Só quem fez a marcação (ou admin/engenheiro) pode apagá-la.");
}

// Apontamentos (cartões) ligados a uma revisão.
export async function apontamentosDoDocumento(revisaoId: string) {
  const { data, error } = await supabase
    .from("proj_cartoes")
    .select("id, quadro_id, titulo, prioridade, concluido_em, pdf_marcacao_id, pdf_pagina")
    .eq("pdf_revisao_id", revisaoId)
    .eq("arquivado", false)
    .order("created_at");
  falhou(error);
  return data ?? [];
}

export async function nomesDosPerfis(ids: string[]): Promise<Record<string, string>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (!unicos.length) return {};
  const { data } = await supabase.from("perfis").select("id, nome").in("id", unicos);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.nome]));
}

// Anexo do Kanban em PDF (só leitura no visualizador).
export async function abrirAnexoPdf(anexoId: string) {
  const { data, error } = await supabase
    .from("proj_anexos")
    .select("id, cartao_id, nome, caminho, tipo_mime")
    .eq("id", anexoId)
    .maybeSingle();
  falhou(error);
  if (!data || !ehPdf(data.nome, data.tipo_mime)) return null;
  return { anexo: data, url: await urlAssinada(data.caminho) };
}
