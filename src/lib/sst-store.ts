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

// ───────────── modelos de inspeção ─────────────

export type ModeloRow = Tabelas["sst_modelos"]["Row"];
export type ModeloItemRow = Tabelas["sst_modelo_itens"]["Row"];
export interface Modelo extends ModeloRow {
  itens: ModeloItemRow[];
}
export async function listarModelos(): Promise<Modelo[]> {
  const { data, error } = await supabase
    .from("sst_modelos")
    .select("*, sst_modelo_itens(*)")
    .order("nome");
  falhou(error);
  return (data ?? []).map(({ sst_modelo_itens, ...m }) => ({
    ...m,
    itens: [...(sst_modelo_itens ?? [])].sort((a, b) => a.ordem - b.ordem),
  }));
}
export async function salvarModelo(
  id: string | null,
  d: Pick<ModeloRow, "tema" | "nome" | "descricao" | "ativo">,
): Promise<string> {
  const r = id
    ? await supabase.from("sst_modelos").update(d).eq("id", id).select("id").single()
    : await supabase.from("sst_modelos").insert(d).select("id").single();
  falhou(r.error);
  return r.data!.id;
}
export async function apagarModelo(id: string) {
  const { error } = await supabase.from("sst_modelos").delete().eq("id", id);
  falhou(error);
}
export async function salvarItemModelo(
  id: string | null,
  d: Pick<ModeloItemRow, "modelo_id" | "ordem" | "texto" | "referencia_nr" | "gravidade_padrao">,
) {
  const r = id
    ? await supabase.from("sst_modelo_itens").update(d).eq("id", id)
    : await supabase.from("sst_modelo_itens").insert(d);
  falhou(r.error);
}
export async function apagarItemModelo(id: string) {
  const { error } = await supabase.from("sst_modelo_itens").delete().eq("id", id);
  falhou(error);
}

// ───────────── inspeções ─────────────

export type InspecaoRow = Tabelas["sst_inspecoes"]["Row"];
export type RespostaRow = Tabelas["sst_respostas"]["Row"];
export interface InspecaoResumo extends InspecaoRow {
  nc: number;
  graves: number;
}
export async function listarInspecoes(empreendimentoId: string): Promise<InspecaoResumo[]> {
  const { data, error } = await supabase
    .from("sst_inspecoes")
    .select("*, sst_respostas(resultado, gravidade)")
    .eq("empreendimento_id", empreendimentoId)
    .order("data", { ascending: false })
    .order("numero", { ascending: false })
    .limit(300);
  falhou(error);
  return (data ?? []).map(({ sst_respostas, ...i }) => ({
    ...i,
    nota: i.nota === null ? null : Number(i.nota),
    nc: (sst_respostas ?? []).filter((r) => r.resultado === "NC").length,
    graves: (sst_respostas ?? []).filter(
      (r) => r.gravidade === "grave_iminente" && r.resultado === "NC",
    ).length,
  }));
}

// Cria a inspeção copiando os itens do modelo (texto e referência ficam guardados na resposta).
export async function criarInspecao(p: {
  empreendimentoId: string;
  modelo: Modelo;
  localId: string | null;
  localTexto: string;
  empreiteiroId: string | null;
  inspetorId: string;
}): Promise<string> {
  const { data, error } = await supabase
    .from("sst_inspecoes")
    .insert({
      empreendimento_id: p.empreendimentoId,
      modelo_id: p.modelo.id,
      modelo_nome: p.modelo.nome,
      tema: p.modelo.tema,
      local_id: p.localId,
      local_texto: p.localTexto,
      empreiteiro_id: p.empreiteiroId,
      inspetor_id: p.inspetorId,
    })
    .select("id")
    .single();
  falhou(error);
  const id = data!.id;
  if (p.modelo.itens.length) {
    const { error: e2 } = await supabase.from("sst_respostas").insert(
      p.modelo.itens.map((i) => ({
        inspecao_id: id,
        ordem: i.ordem,
        texto: i.texto,
        referencia_nr: i.referencia_nr,
        empreiteiro_id: p.empreiteiroId,
      })),
    );
    if (e2) {
      await supabase.from("sst_inspecoes").delete().eq("id", id);
      throw new Error(e2.message);
    }
  }
  return id;
}
export async function lerInspecao(
  id: string,
): Promise<{ inspecao: InspecaoRow; respostas: RespostaRow[] } | null> {
  const [i, r] = await Promise.all([
    supabase.from("sst_inspecoes").select("*").eq("id", id).maybeSingle(),
    supabase.from("sst_respostas").select("*").eq("inspecao_id", id).order("ordem"),
  ]);
  falhou(i.error ?? r.error);
  if (!i.data) return null;
  return {
    inspecao: { ...i.data, nota: i.data.nota === null ? null : Number(i.data.nota) },
    respostas: r.data ?? [],
  };
}
export async function salvarResposta(
  id: string,
  campos: Partial<
    Pick<RespostaRow, "resultado" | "gravidade" | "observacao" | "empreiteiro_id" | "fotos">
  >,
) {
  const { error } = await supabase.from("sst_respostas").update(campos).eq("id", id);
  falhou(error);
}
export async function atualizarInspecao(
  id: string,
  campos: Partial<
    Pick<InspecaoRow, "status" | "observacoes" | "assinatura" | "empreiteiro_id" | "local_texto">
  >,
) {
  const { error } = await supabase.from("sst_inspecoes").update(campos).eq("id", id);
  if (error)
    throw new Error(
      error.code === "42501"
        ? "Sem permissão: só a Segurança do Trabalho faz isso."
        : error.message,
    );
}
export async function apagarInspecao(id: string) {
  const { error } = await supabase.from("sst_inspecoes").delete().eq("id", id);
  falhou(error);
}

// Fotos de registros apagados: tenta tirar do Storage (só a Segurança do Trabalho pode; se a
// regra recusar, o arquivo fica, sem atrapalhar a exclusão).
async function tirarArquivosSst(caminhos: string[]) {
  const validos = [...new Set(caminhos.filter(Boolean))];
  if (validos.length) await supabase.storage.from(BUCKET).remove(validos);
}

// Exclui várias inspeções (só em andamento, pela regra do banco). Devolve quantas apagou.
export async function apagarInspecoes(ids: string[]) {
  if (!ids.length) return 0;
  const fotos = await supabase
    .from("sst_respostas")
    .select("inspecao_id, fotos")
    .in("inspecao_id", ids);
  falhou(fotos.error);
  const { data, error } = await supabase.from("sst_inspecoes").delete().in("id", ids).select("id");
  falhou(error);
  const apagadas = new Set((data ?? []).map((d) => d.id));
  await tirarArquivosSst(
    (fotos.data ?? []).filter((r) => apagadas.has(r.inspecao_id)).flatMap((r) => r.fotos),
  );
  return data?.length ?? 0;
}

// ───────────── ações ─────────────

export type AcaoRow = Tabelas["sst_acoes"]["Row"];
export async function listarAcoes(empreendimentoId: string): Promise<AcaoRow[]> {
  const { data, error } = await supabase
    .from("sst_acoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("numero", { ascending: false })
    .limit(500);
  falhou(error);
  return data ?? [];
}
// Uma ação por não conformidade da inspeção (não duplica se já existir para a resposta).
export async function acoesDasNaoConformidades(
  inspecao: Pick<InspecaoRow, "id" | "empreendimento_id" | "empreiteiro_id">,
  respostas: RespostaRow[],
  prazo: (gravidade: string) => string,
): Promise<number> {
  const ncs = respostas.filter((r) => r.resultado === "NC");
  if (!ncs.length) return 0;
  const { data: ja, error } = await supabase
    .from("sst_acoes")
    .select("resposta_id")
    .in(
      "resposta_id",
      ncs.map((r) => r.id),
    );
  falhou(error);
  const tem = new Set((ja ?? []).map((a) => a.resposta_id));
  const novas = ncs
    .filter((r) => !tem.has(r.id))
    .map((r) => ({
      empreendimento_id: inspecao.empreendimento_id,
      origem: "inspecao",
      resposta_id: r.id,
      descricao: `${r.texto}${r.observacao ? ` — ${r.observacao}` : ""}`.slice(0, 1000),
      gravidade: r.gravidade,
      empreiteiro_id: r.empreiteiro_id ?? inspecao.empreiteiro_id,
      prazo: prazo(r.gravidade ?? "media"),
    }));
  if (!novas.length) return 0;
  const { error: e2 } = await supabase.from("sst_acoes").insert(novas);
  falhou(e2);
  return novas.length;
}
export async function criarAcao(
  d: Pick<
    AcaoRow,
    "empreendimento_id" | "origem" | "descricao" | "prazo" | "responsavel_texto" | "empreiteiro_id"
  > &
    Partial<Pick<AcaoRow, "risco_id" | "ocorrencia_id" | "gravidade" | "responsavel_id">>,
) {
  const { error } = await supabase.from("sst_acoes").insert(d);
  falhou(error);
}
export async function atualizarAcao(
  id: string,
  campos: Partial<
    Pick<
      AcaoRow,
      | "status"
      | "correcao"
      | "correcao_fotos"
      | "prazo"
      | "responsavel_texto"
      | "responsavel_id"
      | "descricao"
    >
  >,
) {
  const { error } = await supabase.from("sst_acoes").update(campos).eq("id", id);
  if (error)
    throw new Error(
      error.code === "42501" ? "Só a Segurança do Trabalho verifica a ação." : error.message,
    );
}

// ───────────── paralisação (grave e iminente) ─────────────

export type ParalisacaoRow = Tabelas["sst_paralisacoes"]["Row"];
export async function listarParalisacoes(empreendimentoId: string): Promise<ParalisacaoRow[]> {
  const { data, error } = await supabase
    .from("sst_paralisacoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("inicio", { ascending: false });
  falhou(error);
  return data ?? [];
}
export async function registrarParalisacao(
  d: Pick<
    ParalisacaoRow,
    "empreendimento_id" | "inspecao_id" | "resposta_id" | "local_id" | "tarefa_id" | "descricao"
  >,
): Promise<number> {
  const { data, error } = await supabase.from("sst_paralisacoes").insert(d).select("id").single();
  falhou(error);
  const { count } = await supabase
    .from("lp_restricoes")
    .select("id", { count: "exact", head: true })
    .eq("sst_paralisacao_id", data!.id);
  return count ?? 0;
}
export async function liberarParalisacao(id: string, obs: string) {
  const { error } = await supabase
    .from("sst_paralisacoes")
    .update({ liberada_em: new Date().toISOString(), obs_liberacao: obs })
    .eq("id", id);
  if (error)
    throw new Error(
      error.code === "42501" ? "Só a Segurança do Trabalho libera a frente." : error.message,
    );
}
// tarefas do Prazo em andamento (para escolher qual paralisar)
export async function tarefasEmAndamento(empreendimentoId: string, hoje: string) {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .select("id, nome, local_id, inicio, termino")
    .eq("empreendimento_id", empreendimentoId)
    .lte("inicio", hoje)
    .gte("termino", hoje)
    .is("concluida_em", null)
    .order("inicio");
  falhou(error);
  return data ?? [];
}

// ───────────── e-mail ao empreiteiro (Edge Function) ─────────────

export async function avisarEmpreiteiros(inspecaoId: string): Promise<{ enviados: number }> {
  const { data, error } = await supabase.functions.invoke("enviar-email-suprimentos", {
    body: { tipo: "sst_nc", inspecao_id: inspecaoId },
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
    throw new Error(msg);
  }
  return data as { enviados: number };
}

// Não conformidades das inspeções concluídas da obra (para reincidência e conformidade por tema).
export async function respostasDaObra(empreendimentoId: string, desde: string | null = null) {
  let q = supabase
    .from("sst_inspecoes")
    .select(
      "id, tema, empreiteiro_id, data, status, sst_respostas(resultado, empreiteiro_id, gravidade)",
    )
    .eq("empreendimento_id", empreendimentoId)
    .neq("status", "rascunho");
  if (desde) q = q.gte("data", desde);
  const { data, error } = await q;
  falhou(error);
  return (data ?? []).flatMap((i) =>
    (i.sst_respostas ?? []).map((r) => ({
      inspecao_id: i.id,
      tema: i.tema,
      data: i.data,
      resultado: r.resultado as "C" | "NC" | "NA" | null,
      gravidade: r.gravidade,
      empreiteiro_id: r.empreiteiro_id ?? i.empreiteiro_id,
    })),
  );
}

// ───────────── permissão de trabalho ─────────────

export type PtRow = Tabelas["sst_pts"]["Row"];
export interface Pt extends PtRow {
  equipe: { trabalhador_id: string; papel: string }[];
}
export async function listarPts(empreendimentoId: string): Promise<Pt[]> {
  const { data, error } = await supabase
    .from("sst_pts")
    .select("*, sst_pt_equipe(trabalhador_id, papel)")
    .eq("empreendimento_id", empreendimentoId)
    .order("inicio", { ascending: false })
    .limit(300);
  falhou(error);
  return (data ?? []).map(({ sst_pt_equipe, ...p }) => ({ ...p, equipe: sst_pt_equipe ?? [] }));
}
export type DadosPt = Pick<
  PtRow,
  "tipo" | "local_texto" | "servico" | "empreiteiro_id" | "inicio" | "fim" | "apr" | "checklist"
>;
export async function salvarPt(
  id: string | null,
  empreendimentoId: string,
  d: DadosPt,
): Promise<string> {
  const r = id
    ? await supabase.from("sst_pts").update(d).eq("id", id).select("id").single()
    : await supabase
        .from("sst_pts")
        .insert({ ...d, empreendimento_id: empreendimentoId })
        .select("id")
        .single();
  if (r.error)
    throw new Error(
      /sst_pts_check|fim > inicio/i.test(r.error.message)
        ? "O fim da PT precisa ser depois do início e em até 24 horas (um turno)."
        : r.error.message,
    );
  return r.data!.id;
}
// Troca a equipe (só em rascunho). O banco recusa quem não está apto ou sem o treinamento do tipo.
export async function definirEquipePt(ptId: string, ids: string[]) {
  const { data: atuais, error } = await supabase
    .from("sst_pt_equipe")
    .select("trabalhador_id")
    .eq("pt_id", ptId);
  falhou(error);
  const tem = new Set((atuais ?? []).map((x) => x.trabalhador_id));
  const sair = [...tem].filter((x) => !ids.includes(x));
  if (sair.length) {
    const { error: e1 } = await supabase
      .from("sst_pt_equipe")
      .delete()
      .eq("pt_id", ptId)
      .in("trabalhador_id", sair);
    falhou(e1);
  }
  for (const t of ids.filter((x) => !tem.has(x))) {
    const { error: e2 } = await supabase
      .from("sst_pt_equipe")
      .insert({ pt_id: ptId, trabalhador_id: t });
    falhou(e2);
  }
}
export async function mudarPt(
  id: string,
  campos: Partial<Pick<PtRow, "status" | "assinaturas" | "encerramento" | "motivo_cancelamento">>,
) {
  const { error } = await supabase.from("sst_pts").update(campos).eq("id", id);
  falhou(error);
}

// ───────────── EPI ─────────────

export type EpiRow = Tabelas["sst_epis"]["Row"];
export type EpiMovRow = Tabelas["sst_epi_movs"]["Row"];
export async function listarEpis(): Promise<EpiRow[]> {
  const { data, error } = await supabase.from("sst_epis").select("*").order("nome");
  falhou(error);
  return data ?? [];
}
export async function salvarEpi(
  id: string | null,
  d: Pick<EpiRow, "nome" | "ca" | "ca_validade" | "troca_dias" | "est_item_id" | "ativo">,
) {
  const r = id
    ? await supabase.from("sst_epis").update(d).eq("id", id)
    : await supabase.from("sst_epis").insert(d);
  falhou(r.error);
}
export async function listarMovsEpi(empreendimentoId: string): Promise<EpiMovRow[]> {
  const { data, error } = await supabase
    .from("sst_epi_movs")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .order("data", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  falhou(error);
  return (data ?? []).map((m) => ({ ...m, quantidade: Number(m.quantidade) }));
}
// Entrega/troca/devolução com assinatura ou foto. Com o Estoque liberado e o EPI ligado a um item,
// a entrega e a troca dão baixa no almoxarifado da obra (a devolução volta ao estoque).
export async function registrarEpi(p: {
  empresaId: string;
  empreendimentoId: string;
  trabalhador: { id: string; nome: string };
  epi: EpiRow;
  tipo: "entrega" | "troca" | "devolucao";
  quantidade: number;
  data: string;
  assinatura: string | null;
  foto: File | null;
  observacao: string;
  baixarEstoque: boolean;
}): Promise<{ estoque: "feito" | "sem_item" | "desligado" | string }> {
  const foto_path = p.foto
    ? await enviarArquivoSst({
        empresaId: p.empresaId,
        obraId: p.empreendimentoId,
        pasta: "epi",
        arquivo: p.foto,
      })
    : null;
  let est_movimento_id: string | null = null;
  let estoque: string = p.baixarEstoque ? (p.epi.est_item_id ? "feito" : "sem_item") : "desligado";
  if (p.baixarEstoque && p.epi.est_item_id) {
    try {
      const { prepararEstoque, registrarMovimento } = await import("./estoque-store");
      const almox = await prepararEstoque(p.empreendimentoId);
      const r = await registrarMovimento({
        tipo: p.tipo === "devolucao" ? "devolucao" : "saida",
        almoxarifado_id: almox,
        item_id: p.epi.est_item_id,
        quantidade: p.quantidade,
        data: p.data,
        observacao: `EPI (${p.tipo}) — ${p.trabalhador.nome}`.slice(0, 200),
        retirado_por: p.trabalhador.nome,
      });
      est_movimento_id = r.ids[0] ?? null;
    } catch (e) {
      estoque = e instanceof Error ? e.message : String(e);
    }
  }
  const { error } = await supabase.from("sst_epi_movs").insert({
    empreendimento_id: p.empreendimentoId,
    trabalhador_id: p.trabalhador.id,
    epi_id: p.epi.id,
    tipo: p.tipo,
    quantidade: p.quantidade,
    data: p.data,
    ca: p.epi.ca,
    ca_validade: p.epi.ca_validade,
    assinatura: p.assinatura,
    foto_path,
    est_movimento_id,
    observacao: p.observacao,
  });
  falhou(error);
  return { estoque };
}

// itens do estoque (para ligar o EPI)
export async function itensDoEstoque() {
  const { data, error } = await supabase
    .from("est_itens")
    .select("id, nome, unidade, codigo")
    .eq("ativo", true)
    .order("nome");
  falhou(error);
  return data ?? [];
}

// ───────────── DDS ─────────────

export type DdsRow = Tabelas["sst_dds"]["Row"];
export type TemaDdsRow = Tabelas["sst_temas_dds"]["Row"];
export interface Dds extends DdsRow {
  presentes: string[];
}
export async function listarTemasDds(): Promise<TemaDdsRow[]> {
  const { data, error } = await supabase
    .from("sst_temas_dds")
    .select("*")
    .eq("ativo", true)
    .order("titulo");
  falhou(error);
  return data ?? [];
}
export async function listarDds(empreendimentoId: string, desde?: string): Promise<Dds[]> {
  let q = supabase
    .from("sst_dds")
    .select("*, sst_dds_presencas(trabalhador_id)")
    .eq("empreendimento_id", empreendimentoId)
    .order("data", { ascending: false });
  if (desde) q = q.gte("data", desde);
  const { data, error } = await q.limit(500);
  falhou(error);
  return (data ?? []).map(({ sst_dds_presencas, ...d }) => ({
    ...d,
    presentes: (sst_dds_presencas ?? []).map((p) => p.trabalhador_id),
  }));
}
export async function salvarDds(
  id: string | null,
  d: Pick<
    DdsRow,
    "empreendimento_id" | "data" | "tema" | "tema_id" | "conteudo" | "duracao_min" | "observacao"
  > & {
    foto_path?: string | null;
  },
  presentes: string[],
): Promise<string> {
  const r = id
    ? await supabase.from("sst_dds").update(d).eq("id", id).select("id").single()
    : await supabase.from("sst_dds").insert(d).select("id").single();
  falhou(r.error);
  const ddsId = r.data!.id;
  const { error: e1 } = await supabase.from("sst_dds_presencas").delete().eq("dds_id", ddsId);
  falhou(e1);
  if (presentes.length) {
    const { error: e2 } = await supabase
      .from("sst_dds_presencas")
      .insert(presentes.map((trabalhador_id) => ({ dds_id: ddsId, trabalhador_id })));
    falhou(e2);
  }
  return ddsId;
}
export async function apagarDds(id: string) {
  const { error } = await supabase.from("sst_dds").delete().eq("id", id);
  falhou(error);
}

// Exclui vários DDS (as presenças vão junto). Devolve quantos apagou.
export async function apagarVariosDds(ids: string[]) {
  if (!ids.length) return 0;
  const { data, error } = await supabase
    .from("sst_dds")
    .delete()
    .in("id", ids)
    .select("id, foto_path");
  falhou(error);
  await tirarArquivosSst((data ?? []).map((d) => d.foto_path ?? ""));
  return data?.length ?? 0;
}

// ───────────── RDO: segurança do dia (automático) ─────────────

export async function segurancaDoDia(empreendimentoId: string, data: string) {
  const [d, o] = await Promise.all([
    supabase
      .from("sst_dds")
      .select("id, tema, duracao_min, sst_dds_presencas(count)")
      .eq("empreendimento_id", empreendimentoId)
      .eq("data", data),
    supabase
      .from("sst_ocorrencias")
      .select("id, numero, tipo, descricao")
      .eq("empreendimento_id", empreendimentoId)
      .eq("data", data),
  ]);
  // sem o módulo (RLS restritiva) volta vazio
  return {
    dds: (d.data ?? []).map((x) => ({
      id: x.id,
      tema: x.tema,
      duracao: x.duracao_min,
      presentes: (x.sst_dds_presencas as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
    })),
    ocorrencias: o.data ?? [],
  };
}

// ───────────── ocorrências ─────────────

export type OcorrenciaRow = Tabelas["sst_ocorrencias"]["Row"];
// Exclui várias ocorrências (as ações ligadas vão junto). Devolve quantas apagou.
export async function apagarOcorrencias(ids: string[]) {
  if (!ids.length) return 0;
  const { data, error } = await supabase
    .from("sst_ocorrencias")
    .delete()
    .in("id", ids)
    .select("id, fotos");
  falhou(error);
  await tirarArquivosSst((data ?? []).flatMap((o) => o.fotos));
  return data?.length ?? 0;
}

export async function listarOcorrencias(empreendimentoId: string | null): Promise<OcorrenciaRow[]> {
  let q = supabase.from("sst_ocorrencias").select("*").order("data", { ascending: false });
  if (empreendimentoId) q = q.eq("empreendimento_id", empreendimentoId);
  const { data, error } = await q.limit(1000);
  falhou(error);
  return data ?? [];
}
export type DadosOcorrencia = Pick<
  OcorrenciaRow,
  | "tipo"
  | "data"
  | "hora"
  | "local_texto"
  | "trabalhador_id"
  | "empreiteiro_id"
  | "descricao"
  | "parte_corpo"
  | "gravidade"
  | "cat_emitida"
  | "cat_numero"
  | "dias_perdidos"
  | "dias_debitados"
  | "testemunhas"
  | "fotos"
>;
export async function salvarOcorrencia(
  id: string | null,
  empreendimentoId: string,
  registradoPor: string,
  d: DadosOcorrencia,
): Promise<string> {
  const campos = { ...d, cat_numero: d.cat_emitida ? d.cat_numero : "" };
  const r = id
    ? await supabase.from("sst_ocorrencias").update(campos).eq("id", id).select("id").single()
    : await supabase
        .from("sst_ocorrencias")
        .insert({ ...campos, empreendimento_id: empreendimentoId, registrado_por: registradoPor })
        .select("id")
        .single();
  falhou(r.error);
  return r.data!.id;
}
export async function investigarOcorrencia(
  id: string,
  campos: Partial<Pick<OcorrenciaRow, "investigacao" | "licoes" | "status">>,
) {
  const { error } = await supabase.from("sst_ocorrencias").update(campos).eq("id", id);
  if (error)
    throw new Error(
      error.code === "42501" ? "Só a Segurança do Trabalho encerra a ocorrência." : error.message,
    );
}
export async function acoesDaOcorrencia(ocorrenciaId: string): Promise<AcaoRow[]> {
  const { data, error } = await supabase
    .from("sst_acoes")
    .select("*")
    .eq("ocorrencia_id", ocorrenciaId)
    .order("numero");
  falhou(error);
  return data ?? [];
}

// ───────────── indicadores e Modo TV ─────────────

export interface IndicadoresSst {
  hoje: string;
  dias_sem_acidente: number;
  ultimo_acidente: string | null;
  horas_homem_12m: number;
  acidentes_afastamento_12m: number;
  dias_perdidos_12m: number;
  tf: number | null;
  tg: number | null;
  conformidade_30d: number | null;
  por_tema_30d: { tema: string; pct: number; itens: number }[];
  inspecoes_30d: number;
  acoes_abertas: number;
  acoes_atrasadas: number;
  paralisacoes: number;
  dds_mes: number;
  presencas_mes: number;
  pts_vigentes: number;
  pts_mes: number;
  trabalhadores: number;
  bloqueados: number;
  docs_vencendo_30d: number;
}
// sem o módulo (ou sem ver a obra) volta null
export async function indicadoresSst(empreendimentoId: string): Promise<IndicadoresSst | null> {
  const { data, error } = await supabase.rpc("sst_indicadores", { p_emp: empreendimentoId });
  falhou(error);
  return (data as unknown as IndicadoresSst | null) ?? null;
}

export interface LinkTvSst {
  id: string;
  nome: string;
  token: string;
  expira_em: string | null;
  revogado_em: string | null;
  created_at: string;
}
const COLUNAS_TV = "id, nome, token, expira_em, revogado_em, created_at";
export async function listarLinksTvSst(empreendimentoId: string): Promise<LinkTvSst[]> {
  const { data, error } = await supabase
    .from("sst_tv_links")
    .select(COLUNAS_TV)
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at", { ascending: false });
  falhou(error);
  return data ?? [];
}
export async function criarLinkTvSst(empreendimentoId: string, nome: string, dias: number | null) {
  const { data, error } = await supabase
    .from("sst_tv_links")
    .insert({
      empreendimento_id: empreendimentoId,
      nome: nome.trim().slice(0, 80),
      expira_em: dias ? new Date(Date.now() + dias * 864e5).toISOString() : null,
    })
    .select(COLUNAS_TV)
    .single();
  falhou(error);
  return data as LinkTvSst;
}
export async function revogarLinkTvSst(id: string) {
  const { error } = await supabase
    .from("sst_tv_links")
    .update({ revogado_em: new Date().toISOString() })
    .eq("id", id);
  falhou(error);
}
export const urlTvSst = (token: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/tv-seguranca/${token}`;
export async function dadosTvSst(token: string): Promise<{
  empresa: string;
  empreendimento: string;
  nome: string;
  indicadores: IndicadoresSst;
} | null> {
  const { data, error } = await supabase.rpc("sst_tv_dados", { p_token: token });
  falhou(error);
  return (
    (data as unknown as {
      empresa: string;
      empreendimento: string;
      nome: string;
      indicadores: IndicadoresSst;
    } | null) ?? null
  );
}
