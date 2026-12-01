// Diário de Obra no Supabase. O banco garante: um RDO por dia, edição só em rascunho (também nos
// filhos), fechar/reabrir só admin/engenheiro, e o mínimo para fechar.
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { comprimirParaEnvio } from "./imagens";
import type { ClimaRdo } from "./diario";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

type Tabelas = Database["public"]["Tables"];
export type Diario = Tabelas["rdo_diarios"]["Row"];
export type Efetivo = Tabelas["rdo_efetivo"]["Row"];
export type Equipamento = Tabelas["rdo_equipamentos"]["Row"];
export type AtividadeDiario = Tabelas["rdo_atividades"]["Row"];
export type Ocorrencia = Tabelas["rdo_ocorrencias"]["Row"];
export type Material = Tabelas["rdo_materiais"]["Row"];
export type FotoDiario = Tabelas["rdo_fotos"]["Row"] & { url: string };
export type Assinatura = Tabelas["rdo_assinaturas"]["Row"];

export type TabelaFilha =
  "rdo_efetivo" | "rdo_equipamentos" | "rdo_atividades" | "rdo_ocorrencias" | "rdo_materiais";

export interface DiarioCompleto {
  diario: Diario;
  efetivo: Efetivo[];
  equipamentos: Equipamento[];
  atividades: AtividadeDiario[];
  ocorrencias: Ocorrencia[];
  materiais: Material[];
  fotos: FotoDiario[];
  assinaturas: Assinatura[];
}

const BUCKET = "rdo-fotos";

// Dias do mês (para o calendário) e os últimos RDOs.
export async function listarDiarios(empreendimentoId: string, de: string, ate: string) {
  const { data, error } = await supabase
    .from("rdo_diarios")
    .select("id, data, numero, status, clima")
    .eq("empreendimento_id", empreendimentoId)
    .gte("data", de)
    .lte("data", ate)
    .order("data");
  falhou(error);
  return data ?? [];
}
export async function ultimosDiarios(empreendimentoId: string, n = 8) {
  const { data, error } = await supabase
    .from("rdo_diarios")
    .select("id, data, numero, status, clima")
    .eq("empreendimento_id", empreendimentoId)
    .order("data", { ascending: false })
    .limit(n);
  falhou(error);
  return data ?? [];
}

async function filhos(diarioId: string) {
  const [ef, eq, at, oc, ma, fo, as] = await Promise.all([
    supabase.from("rdo_efetivo").select("*").eq("diario_id", diarioId),
    supabase.from("rdo_equipamentos").select("*").eq("diario_id", diarioId),
    supabase.from("rdo_atividades").select("*").eq("diario_id", diarioId).order("ordem"),
    supabase.from("rdo_ocorrencias").select("*").eq("diario_id", diarioId).order("horario"),
    supabase.from("rdo_materiais").select("*").eq("diario_id", diarioId),
    supabase.from("rdo_fotos").select("*").eq("diario_id", diarioId).order("created_at"),
    supabase.from("rdo_assinaturas").select("*").eq("diario_id", diarioId),
  ]);
  for (const r of [ef, eq, at, oc, ma, fo, as]) falhou(r.error);
  const fotos = fo.data ?? [];
  const links = fotos.length
    ? (
        await supabase.storage.from(BUCKET).createSignedUrls(
          fotos.map((f) => f.caminho),
          3600,
        )
      ).data
    : [];
  return {
    efetivo: ef.data ?? [],
    equipamentos: eq.data ?? [],
    atividades: at.data ?? [],
    ocorrencias: oc.data ?? [],
    materiais: ma.data ?? [],
    fotos: fotos.map((f, k) => ({ ...f, url: links?.[k]?.signedUrl ?? "" })),
    assinaturas: as.data ?? [],
  };
}

export async function lerDiarioPorData(
  empreendimentoId: string,
  data: string,
): Promise<DiarioCompleto | null> {
  const { data: d, error } = await supabase
    .from("rdo_diarios")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .eq("data", data)
    .maybeSingle();
  falhou(error);
  if (!d) return null;
  return { diario: d, ...(await filhos(d.id)) };
}

export async function lerDiarioPorId(id: string): Promise<DiarioCompleto | null> {
  const { data: d, error } = await supabase
    .from("rdo_diarios")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!d) return null;
  return { diario: d, ...(await filhos(d.id)) };
}

export async function criarDiario(
  empreendimentoId: string,
  data: string,
  criadoPor: string,
): Promise<Diario> {
  const { data: d, error } = await supabase
    .from("rdo_diarios")
    .insert({ empreendimento_id: empreendimentoId, data, criado_por: criadoPor })
    .select("*")
    .single();
  falhou(error);
  return d!;
}

export async function atualizarDiario(
  id: string,
  campos: Partial<Omit<Tabelas["rdo_diarios"]["Update"], "clima">> & { clima?: ClimaRdo },
): Promise<Diario> {
  const { clima, ...resto } = campos;
  const { data, error } = await supabase
    .from("rdo_diarios")
    .update({ ...resto, ...(clima ? { clima: clima as unknown as Json } : {}) })
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return data!;
}

export async function apagarDiario(id: string, fotos: { caminho: string }[]) {
  const { error } = await supabase.from("rdo_diarios").delete().eq("id", id);
  falhou(error);
  if (fotos.length) await supabase.storage.from(BUCKET).remove(fotos.map((f) => f.caminho));
}

export async function fecharDiario(id: string) {
  return atualizarDiario(id, { status: "fechado" });
}

export async function reabrirDiario(id: string, motivo: string) {
  const { error } = await supabase.rpc("reabrir_rdo", { p_diario: id, p_motivo: motivo });
  falhou(error);
}

// ───────────── filhos (efetivo, equipamentos, atividades, ocorrências, materiais) ─────────────

// (o cliente do Supabase não tipa tabela variável: o nome é fixado só para a chamada)
export async function inserirFilhos<T extends TabelaFilha>(
  tabela: T,
  linhas: Tabelas[T]["Insert"][],
) {
  if (!linhas.length) return [];
  const { data, error } = await supabase
    .from(tabela as "rdo_efetivo")
    .insert(linhas as never)
    .select("*");
  falhou(error);
  return (data ?? []) as unknown as Tabelas[T]["Row"][];
}
export async function atualizarFilho<T extends TabelaFilha>(
  tabela: T,
  id: string,
  campos: Tabelas[T]["Update"],
) {
  const { data, error } = await supabase
    .from(tabela as "rdo_efetivo")
    .update(campos as never)
    .eq("id", id)
    .select("*")
    .single();
  falhou(error);
  return data as unknown as Tabelas[T]["Row"];
}
export async function apagarFilho(tabela: TabelaFilha, id: string) {
  const { error } = await supabase.from(tabela).delete().eq("id", id);
  falhou(error);
}

// O RDO anterior com efetivo (para copiar).
export async function efetivoDoDiaAnterior(empreendimentoId: string, data: string) {
  const { data: d, error } = await supabase
    .from("rdo_diarios")
    .select("id, data")
    .eq("empreendimento_id", empreendimentoId)
    .lt("data", data)
    .order("data", { ascending: false })
    .limit(10);
  falhou(error);
  for (const x of d ?? []) {
    const { data: ef } = await supabase.from("rdo_efetivo").select("*").eq("diario_id", x.id);
    if (ef?.length) return { data: x.data, efetivo: ef };
  }
  return null;
}

// ───────────── fotos e assinaturas ─────────────

export async function enviarFotoDiario(p: {
  empresaId: string;
  diario: Pick<Diario, "id" | "empreendimento_id">;
  arquivo: File;
  legenda: string;
}) {
  const corpo = await comprimirParaEnvio(p.arquivo);
  const caminho = `${p.empresaId}/${p.diario.empreendimento_id}/${p.diario.id}/${crypto.randomUUID()}.jpg`;
  const { error: e1 } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, corpo, { contentType: "image/jpeg" });
  falhou(e1);
  const { error } = await supabase
    .from("rdo_fotos")
    .insert({ diario_id: p.diario.id, caminho, legenda: p.legenda.trim() });
  if (error) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    throw new Error(error.message);
  }
}
export async function legendarFoto(id: string, legenda: string) {
  const { error } = await supabase
    .from("rdo_fotos")
    .update({ legenda: legenda.trim() })
    .eq("id", id);
  falhou(error);
}
export async function apagarFotoDiario(f: { id: string; caminho: string }) {
  const { error } = await supabase.from("rdo_fotos").delete().eq("id", f.id);
  falhou(error);
  await supabase.storage.from(BUCKET).remove([f.caminho]);
}

export async function salvarAssinatura(
  diarioId: string,
  a: { papel: string; nome: string; cargo: string; assinatura: string },
) {
  const { error } = await supabase
    .from("rdo_assinaturas")
    .upsert(
      { diario_id: diarioId, ...a, assinado_em: new Date().toISOString() },
      { onConflict: "diario_id,papel" },
    );
  falhou(error);
}
export async function apagarAssinatura(diarioId: string, papel: string) {
  const { error } = await supabase
    .from("rdo_assinaturas")
    .delete()
    .eq("diario_id", diarioId)
    .eq("papel", papel);
  falhou(error);
}

// Data de início da obra (para os dias corridos): a primeira tarefa do Planejar ou o primeiro RDO.
export async function inicioDaObra(empreendimentoId: string): Promise<string | null> {
  const [t, d] = await Promise.all([
    supabase
      .from("lp_tarefas")
      .select("inicio")
      .eq("empreendimento_id", empreendimentoId)
      .order("inicio")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("rdo_diarios")
      .select("data")
      .eq("empreendimento_id", empreendimentoId)
      .order("data")
      .limit(1)
      .maybeSingle(),
  ]);
  const datas = [t.data?.inicio, d.data?.data].filter((x): x is string => !!x).sort();
  return datas[0] ?? null;
}
