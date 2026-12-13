// Segurança do Trabalho no Supabase: trabalhadores (CPF à parte, só para a gestão SST), documentos
// com validade (ASO só para a gestão SST), situação calculada no banco, documentos da obra e da
// empreiteira, PGR, requisitos por função, papéis e arquivos no bucket privado "sst"
// (<empresa>/<obra|geral>/...; ASO em .../saude/...).
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { comprimirParaEnvio, dataUrlParaBlob } from "./imagens";
import type { Situacao } from "./sst";

type Tabelas = Database["public"]["Tables"];
export type TrabalhadorRow = Tabelas["sst_trabalhadores"]["Row"];
export type DocTrabRow = Tabelas["sst_docs_trabalhador"]["Row"];
export type DocEmpreiteiraRow = Tabelas["sst_docs_empreiteira"]["Row"];
export type DocObraRow = Tabelas["sst_docs_obra"]["Row"];
export type RiscoRow = Tabelas["sst_riscos"]["Row"];
export type RequisitoRow = Tabelas["sst_requisitos_funcao"]["Row"];
export type ConfigSst = Tabelas["sst_config"]["Row"];

const BUCKET = "sst";
const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

// ───────────── preparo, configuração e papéis ─────────────

export async function prepararSst() {
  const { error } = await supabase.rpc("sst_preparar");
  falhou(error);
}
export async function lerConfigSst(): Promise<ConfigSst | null> {
  const { data, error } = await supabase.from("sst_config").select("*").maybeSingle();
  falhou(error);
  return data;
}
export async function salvarConfigSst(
  campos: Partial<Omit<ConfigSst, "empresa_id" | "updated_at">>,
) {
  const cfg = await lerConfigSst();
  if (!cfg) throw new Error("Abra o módulo de Segurança uma vez antes de configurar.");
  const { error } = await supabase
    .from("sst_config")
    .update(campos)
    .eq("empresa_id", cfg.empresa_id);
  falhou(error);
}

// Só o admin muda papéis (RLS de perfis). Tirar o papel volta para inspetor.
export async function definirPapelSst(
  perfilId: string,
  papel: "tecnico_seguranca" | "engenheiro_seguranca" | null,
) {
  const { error } = await supabase
    .from("perfis")
    .update({ papel: papel ?? "inspetor" })
    .eq("id", perfilId);
  falhou(error);
}

export async function listarRequisitos(): Promise<RequisitoRow[]> {
  const { data, error } = await supabase
    .from("sst_requisitos_funcao")
    .select("*")
    .order("funcao")
    .order("requisito");
  falhou(error);
  return data ?? [];
}
export async function adicionarRequisito(funcao: string, requisito: string) {
  const { error } = await supabase
    .from("sst_requisitos_funcao")
    .insert({ funcao: funcao.trim(), requisito });
  falhou(error);
}
export async function removerRequisito(id: string) {
  const { error } = await supabase.from("sst_requisitos_funcao").delete().eq("id", id);
  falhou(error);
}

// ───────────── arquivos ─────────────

export async function enviarArquivoSst(p: {
  empresaId: string;
  obraId: string | null;
  pasta: string; // ex.: "trabalhadores/<id>", "saude", "docs-obra"
  arquivo: File | string; // File ou data URL
}): Promise<string> {
  let corpo: Blob;
  let tipo: string;
  if (typeof p.arquivo === "string") {
    corpo = await dataUrlParaBlob(p.arquivo);
    tipo = corpo.type || "image/png";
  } else if (p.arquivo.type.startsWith("image/")) {
    corpo = await comprimirParaEnvio(p.arquivo);
    tipo = "image/jpeg";
  } else {
    corpo = p.arquivo;
    tipo = p.arquivo.type || "application/octet-stream";
  }
  const ext =
    tipo === "image/jpeg"
      ? "jpg"
      : tipo === "image/png"
        ? "png"
        : tipo === "application/pdf"
          ? "pdf"
          : (typeof p.arquivo !== "string" && p.arquivo.name.split(".").pop()) || "bin";
  const caminho = `${p.empresaId}/${p.obraId ?? "geral"}/${p.pasta}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, corpo, { contentType: tipo });
  falhou(error);
  return caminho;
}
export async function urlArquivoSst(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 3600);
  falhou(error);
  return data?.signedUrl ?? "";
}
export async function urlsArquivosSst(caminhos: string[]): Promise<Record<string, string>> {
  if (!caminhos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(caminhos, 3600);
  falhou(error);
  return Object.fromEntries((data ?? []).map((d) => [d.path ?? "", d.signedUrl ?? ""]));
}
export async function abrirArquivoSst(caminho: string) {
  const url = await urlArquivoSst(caminho);
  if (url) window.open(url, "_blank", "noopener");
}

// ───────────── trabalhadores ─────────────

export interface Trabalhador extends TrabalhadorRow {
  obras: string[];
  docs: DocTrabRow[]; // ASO só vem para a gestão SST
  situacao: Situacao;
  motivos: string[];
}

export async function listarTrabalhadores(): Promise<Trabalhador[]> {
  const { data, error } = await supabase
    .from("sst_trabalhadores")
    .select("*, sst_trabalhador_obras(empreendimento_id), sst_docs_trabalhador(*)")
    .order("nome");
  falhou(error);
  const linhas = (data ?? []) as (TrabalhadorRow & {
    sst_trabalhador_obras: { empreendimento_id: string }[] | null;
    sst_docs_trabalhador: DocTrabRow[] | null;
  })[];
  const ids = linhas.map((t) => t.id);
  const sit = new Map<string, { situacao: Situacao; motivos: string[] }>();
  for (let k = 0; k < ids.length; k += 300) {
    const { data: s, error: e2 } = await supabase.rpc("sst_situacoes", {
      p_ids: ids.slice(k, k + 300),
    });
    falhou(e2);
    for (const x of s ?? [])
      sit.set(x.trabalhador_id, { situacao: x.situacao as Situacao, motivos: x.motivos ?? [] });
  }
  return linhas.map(({ sst_trabalhador_obras, sst_docs_trabalhador, ...t }) => ({
    ...t,
    obras: (sst_trabalhador_obras ?? []).map((o) => o.empreendimento_id),
    docs: sst_docs_trabalhador ?? [],
    situacao: sit.get(t.id)?.situacao ?? "pendente",
    motivos: sit.get(t.id)?.motivos ?? [],
  }));
}

export type DadosTrabalhador = Pick<
  TrabalhadorRow,
  "nome" | "funcao" | "empreiteiro_id" | "ativo" | "observacao"
> & {
  foto_path?: string | null;
};
export async function salvarTrabalhador(
  id: string | null,
  d: DadosTrabalhador,
  obras: string[],
): Promise<string> {
  const campos = { ...d, nome: d.nome.trim(), funcao: d.funcao.trim() };
  const r = id
    ? await supabase.from("sst_trabalhadores").update(campos).eq("id", id).select("id").single()
    : await supabase.from("sst_trabalhadores").insert(campos).select("id").single();
  falhou(r.error);
  const tid = r.data!.id;
  // obras: tira as que saíram e põe as novas (só as que a pessoa enxerga entram no RLS)
  const { data: atuais, error: e1 } = await supabase
    .from("sst_trabalhador_obras")
    .select("empreendimento_id")
    .eq("trabalhador_id", tid);
  falhou(e1);
  const tem = new Set((atuais ?? []).map((x) => x.empreendimento_id));
  const sair = [...tem].filter((o) => !obras.includes(o));
  const entrar = obras.filter((o) => !tem.has(o));
  if (sair.length) {
    const { error } = await supabase
      .from("sst_trabalhador_obras")
      .delete()
      .eq("trabalhador_id", tid)
      .in("empreendimento_id", sair);
    falhou(error);
  }
  if (entrar.length) {
    const { error } = await supabase
      .from("sst_trabalhador_obras")
      .insert(entrar.map((empreendimento_id) => ({ trabalhador_id: tid, empreendimento_id })));
    falhou(error);
  }
  return tid;
}
export async function apagarTrabalhador(id: string) {
  const { error } = await supabase.from("sst_trabalhadores").delete().eq("id", id);
  if (error)
    throw new Error(
      /foreign key|violates/i.test(error.message)
        ? "O trabalhador já está em PT: marque como inativo em vez de apagar."
        : error.message,
    );
}

// CPF (só a gestão SST lê e grava)
export async function lerCpf(trabalhadorId: string): Promise<string> {
  const { data, error } = await supabase
    .from("sst_trabalhador_sigilo")
    .select("cpf")
    .eq("trabalhador_id", trabalhadorId)
    .maybeSingle();
  falhou(error);
  return data?.cpf ?? "";
}
export async function salvarCpf(trabalhadorId: string, cpf: string) {
  const { error } = await supabase
    .from("sst_trabalhador_sigilo")
    .upsert({ trabalhador_id: trabalhadorId, cpf: cpf || null });
  if (error)
    throw new Error(
      /sst_sigilo_cpf|duplicate/i.test(error.message)
        ? "Já existe um trabalhador com este CPF."
        : error.message,
    );
}

export type DadosDocTrab = Pick<DocTrabRow, "tipo" | "emissao" | "validade" | "observacao">;
export async function salvarDocTrabalhador(
  trabalhadorId: string,
  d: DadosDocTrab,
  arquivo: { empresaId: string; arquivo: File } | null,
) {
  const arquivo_path = arquivo
    ? await enviarArquivoSst({
        empresaId: arquivo.empresaId,
        obraId: null,
        pasta: d.tipo.startsWith("aso_") ? "saude" : `trabalhadores/${trabalhadorId}`,
        arquivo: arquivo.arquivo,
      })
    : null;
  const { error } = await supabase
    .from("sst_docs_trabalhador")
    .insert({ ...d, trabalhador_id: trabalhadorId, arquivo_path });
  falhou(error);
}
export async function apagarDocTrabalhador(d: Pick<DocTrabRow, "id" | "arquivo_path">) {
  const { error } = await supabase.from("sst_docs_trabalhador").delete().eq("id", d.id);
  falhou(error);
  if (d.arquivo_path) await supabase.storage.from(BUCKET).remove([d.arquivo_path]);
}

// ───────────── documentos da empreiteira e da obra ─────────────

export async function listarDocsEmpreiteira(): Promise<DocEmpreiteiraRow[]> {
  const { data, error } = await supabase
    .from("sst_docs_empreiteira")
    .select("*")
    .order("created_at", { ascending: false });
  falhou(error);
  return data ?? [];
}
export async function salvarDocEmpreiteira(
  d: Pick<
    DocEmpreiteiraRow,
    "empreiteiro_id" | "tipo" | "numero" | "emissao" | "validade" | "observacao"
  >,
  arquivo: { empresaId: string; arquivo: File } | null,
) {
  const arquivo_path = arquivo
    ? await enviarArquivoSst({
        empresaId: arquivo.empresaId,
        obraId: null,
        pasta: `empreiteiras/${d.empreiteiro_id}`,
        arquivo: arquivo.arquivo,
      })
    : null;
  const { error } = await supabase.from("sst_docs_empreiteira").insert({ ...d, arquivo_path });
  falhou(error);
}
export async function apagarDocEmpreiteira(d: Pick<DocEmpreiteiraRow, "id" | "arquivo_path">) {
  const { error } = await supabase.from("sst_docs_empreiteira").delete().eq("id", d.id);
  falhou(error);
  if (d.arquivo_path) await supabase.storage.from(BUCKET).remove([d.arquivo_path]);
}

export async function listarDocsObra(empreendimentoId: string): Promise<DocObraRow[]> {
  const { data, error } = await supabase
    .from("sst_docs_obra")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("tipo")
    .order("versao", { ascending: false });
  falhou(error);
  return data ?? [];
}
// Cada envio é uma versão nova (o banco numera); as anteriores ficam no histórico.
export async function novaVersaoDocObra(
  d: Pick<
    DocObraRow,
    | "empreendimento_id"
    | "tipo"
    | "titulo"
    | "responsavel"
    | "art_rrt"
    | "emissao"
    | "validade"
    | "observacao"
    | "fase"
  >,
  arquivo: { empresaId: string; arquivo: File } | null,
) {
  const arquivo_path = arquivo
    ? await enviarArquivoSst({
        empresaId: arquivo.empresaId,
        obraId: d.empreendimento_id,
        pasta: "docs-obra",
        arquivo: arquivo.arquivo,
      })
    : null;
  const { error } = await supabase.from("sst_docs_obra").insert({ ...d, arquivo_path });
  falhou(error);
}
export async function apagarDocObra(d: Pick<DocObraRow, "id" | "arquivo_path">) {
  const { error } = await supabase.from("sst_docs_obra").delete().eq("id", d.id);
  falhou(error);
  if (d.arquivo_path) await supabase.storage.from(BUCKET).remove([d.arquivo_path]);
}

// ───────────── PGR ─────────────

export async function listarRiscos(empreendimentoId: string): Promise<RiscoRow[]> {
  const { data, error } = await supabase
    .from("sst_riscos")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("ordem")
    .order("created_at");
  falhou(error);
  return data ?? [];
}
export type DadosRisco = Pick<
  RiscoRow,
  "etapa" | "perigo" | "fonte" | "risco" | "tipo" | "severidade" | "probabilidade" | "medidas"
>;
export async function salvarRisco(
  id: string | null,
  empreendimentoId: string,
  d: DadosRisco,
  ordem: number,
) {
  const r = id
    ? await supabase.from("sst_riscos").update(d).eq("id", id)
    : await supabase
        .from("sst_riscos")
        .insert({ ...d, empreendimento_id: empreendimentoId, ordem });
  falhou(r.error);
}
export async function apagarRisco(id: string) {
  const { error } = await supabase.from("sst_riscos").delete().eq("id", id);
  falhou(error);
}

// fases das tarefas do Prazo (para sugerir revisar o PGR)
export async function tarefasParaFase(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .select("nome, agrupador, pacote, inicio, termino")
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  return data ?? [];
}
