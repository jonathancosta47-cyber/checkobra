// Acesso ao Supabase para as medições (boletins), itens e anexos (só admin e engenheiro; o banco
// confere RLS, fluxo de status e quem aprova). Os valores são calculados em medicoes.ts.
import { supabase } from "@/integrations/supabase/client";
import { valorDoItem, type Contrato, type ItemContrato } from "./contratos";
import { comprimirParaEnvio } from "./imagens";
import {
  nomeArquivoAnexo,
  type Anexo,
  type ItemMedicao,
  type Medicao,
  type StatusMedicao,
} from "./medicoes";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const BUCKET = "medicoes";
const COLUNAS_MEDICAO =
  "id, empreendimento_id, contrato_id, numero, periodo_inicio, periodo_fim, status, descontos, descricao_descontos, observacoes, enviada_em, enviada_por, aprovada_em, aprovada_por, motivo_rejeicao, created_at";
const COLUNAS_ITEM =
  "id, medicao_id, contrato_item_id, quantidade, quantidade_sugerida, justificativa, observacao";
const COLUNAS_ANEXO = "id, medicao_id, medicao_item_id, caminho, tipo, nome, legenda, created_at";

export interface MedicaoResumo extends Medicao {
  contratoNumero: string;
  empreiteiro: string;
  bruto: bigint; // do período
}

export async function listarMedicoes(empreendimentoId: string): Promise<MedicaoResumo[]> {
  const { data, error } = await supabase
    .from("medicoes")
    .select(`${COLUNAS_MEDICAO}, contratos(numero, empreiteiros(nome))`)
    .eq("empreendimento_id", empreendimentoId)
    .order("periodo_fim", { ascending: false });
  falhou(error);
  const lista = data ?? [];
  if (!lista.length) return [];
  const ids = lista.map((m) => m.id);
  const { data: itens, error: e2 } = await supabase
    .from("medicao_itens")
    .select("medicao_id, quantidade, contrato_itens(preco_unitario)")
    .in("medicao_id", ids);
  falhou(e2);
  return lista.map((m) => {
    const { contratos, ...resto } = m as typeof m & {
      contratos: { numero: string; empreiteiros: { nome: string } | null } | null;
    };
    const bruto = (itens ?? [])
      .filter((i) => i.medicao_id === m.id)
      .reduce((s, i) => {
        const preco =
          (i as unknown as { contrato_itens: { preco_unitario: number } | null }).contrato_itens
            ?.preco_unitario ?? 0;
        return s + valorDoItem({ quantidade: i.quantidade, preco_unitario: preco });
      }, 0n);
    return {
      ...resto,
      contratoNumero: contratos?.numero ?? "—",
      empreiteiro: contratos?.empreiteiros?.nome ?? "—",
      bruto,
    };
  });
}

// Medições de um contrato, com os itens (para o "anterior" do boletim).
export async function medicoesDoContrato(contratoId: string) {
  const { data, error } = await supabase
    .from("medicoes")
    .select(`${COLUNAS_MEDICAO}, medicao_itens(${COLUNAS_ITEM})`)
    .eq("contrato_id", contratoId)
    .order("numero");
  falhou(error);
  return (data ?? []).map((m) => {
    const { medicao_itens, ...resto } = m as typeof m & { medicao_itens: ItemMedicao[] };
    return { ...resto, itens: medicao_itens ?? [] };
  });
}

export async function lerMedicao(id: string): Promise<{
  medicao: Medicao;
  contrato: Contrato;
  empreiteiro: string;
  itensContrato: ItemContrato[];
  medicoes: Awaited<ReturnType<typeof medicoesDoContrato>>;
  anexos: Anexo[];
} | null> {
  const { data: m, error } = await supabase
    .from("medicoes")
    .select(COLUNAS_MEDICAO)
    .eq("id", id)
    .maybeSingle();
  falhou(error);
  if (!m) return null;
  const [c, ic, todas, an] = await Promise.all([
    supabase
      .from("contratos")
      .select(
        "id, empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto, retencao_percentual, inicio, termino, status, observacoes, ativado_em, created_at, empreiteiros(nome)",
      )
      .eq("id", m.contrato_id)
      .single(),
    supabase
      .from("contrato_itens")
      .select("id, contrato_id, orcamento_item_id, quantidade, preco_unitario")
      .eq("contrato_id", m.contrato_id)
      .order("created_at"),
    medicoesDoContrato(m.contrato_id),
    supabase.from("medicao_anexos").select(COLUNAS_ANEXO).eq("medicao_id", id).order("created_at"),
  ]);
  falhou(c.error);
  falhou(ic.error);
  falhou(an.error);
  const { empreiteiros, ...contrato } = c.data as typeof c.data & {
    empreiteiros: { nome: string } | null;
  };
  return {
    medicao: m,
    contrato,
    empreiteiro: empreiteiros?.nome ?? "—",
    itensContrato: ic.data ?? [],
    medicoes: todas,
    anexos: an.data ?? [],
  };
}

export async function criarMedicao(p: {
  empreendimentoId: string;
  contratoId: string;
  numero: number;
  inicio: string;
  fim: string;
}): Promise<Medicao> {
  const { data, error } = await supabase
    .from("medicoes")
    .insert({
      empreendimento_id: p.empreendimentoId,
      contrato_id: p.contratoId,
      numero: p.numero,
      periodo_inicio: p.inicio,
      periodo_fim: p.fim,
    })
    .select(COLUNAS_MEDICAO)
    .single();
  falhou(error);
  return data!;
}

export async function atualizarMedicao(
  id: string,
  campos: Partial<
    Pick<
      Medicao,
      "periodo_inicio" | "periodo_fim" | "descontos" | "descricao_descontos" | "observacoes"
    >
  >,
): Promise<Medicao> {
  const { data, error } = await supabase
    .from("medicoes")
    .update(campos)
    .eq("id", id)
    .select(COLUNAS_MEDICAO)
    .single();
  falhou(error);
  return data!;
}

export async function mudarStatusMedicao(
  id: string,
  status: StatusMedicao,
  motivo?: string,
): Promise<Medicao> {
  const { data, error } = await supabase
    .from("medicoes")
    .update({ status, ...(motivo !== undefined ? { motivo_rejeicao: motivo } : {}) })
    .eq("id", id)
    .select(COLUNAS_MEDICAO)
    .single();
  falhou(error);
  return data!;
}

export async function apagarMedicao(id: string) {
  const { data: anexos } = await supabase
    .from("medicao_anexos")
    .select("caminho")
    .eq("medicao_id", id);
  const { error } = await supabase.from("medicoes").delete().eq("id", id);
  falhou(error);
  if (anexos?.length) await supabase.storage.from(BUCKET).remove(anexos.map((a) => a.caminho));
}

export async function salvarItemMedicao(
  medicaoId: string,
  contratoItemId: string,
  campos: { quantidade: number; quantidade_sugerida?: number | null; justificativa?: string },
): Promise<ItemMedicao> {
  const { data, error } = await supabase
    .from("medicao_itens")
    .upsert(
      { medicao_id: medicaoId, contrato_item_id: contratoItemId, ...campos },
      { onConflict: "medicao_id,contrato_item_id" },
    )
    .select(COLUNAS_ITEM)
    .single();
  falhou(error);
  return data!;
}

// Grava várias quantidades de uma vez (ex.: "usar todas as sugestões").
export async function salvarItensMedicao(
  medicaoId: string,
  linhas: { contrato_item_id: string; quantidade: number; quantidade_sugerida: number | null }[],
): Promise<ItemMedicao[]> {
  if (!linhas.length) return [];
  const { data, error } = await supabase
    .from("medicao_itens")
    .upsert(
      linhas.map((l) => ({ medicao_id: medicaoId, ...l })),
      { onConflict: "medicao_id,contrato_item_id" },
    )
    .select(COLUNAS_ITEM);
  falhou(error);
  return data ?? [];
}

// ───────────── anexos ─────────────

export async function enviarAnexo(p: {
  empresaId: string;
  empreendimentoId: string;
  medicaoId: string;
  medicaoItemId: string | null;
  arquivo: File;
}): Promise<Anexo> {
  const ehImagem = p.arquivo.type.startsWith("image/");
  const corpo = ehImagem ? await comprimirParaEnvio(p.arquivo) : p.arquivo;
  const nome = nomeArquivoAnexo(p.arquivo.name);
  const caminho = `${p.empresaId}/${p.empreendimentoId}/${p.medicaoId}/${crypto.randomUUID()}-${ehImagem ? nome.replace(/\.[^.]+$/, "") + ".jpg" : nome}`;
  const { error: e1 } = await supabase.storage.from(BUCKET).upload(caminho, corpo, {
    contentType: ehImagem ? "image/jpeg" : p.arquivo.type || "application/pdf",
  });
  falhou(e1);
  const { data, error } = await supabase
    .from("medicao_anexos")
    .insert({
      medicao_id: p.medicaoId,
      medicao_item_id: p.medicaoItemId,
      caminho,
      tipo: ehImagem ? "foto" : "documento",
      nome: p.arquivo.name.slice(0, 200),
    })
    .select(COLUNAS_ANEXO)
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    falhou(error);
  }
  return data!;
}

export async function apagarAnexo(a: Pick<Anexo, "id" | "caminho">) {
  const { error } = await supabase.from("medicao_anexos").delete().eq("id", a.id);
  falhou(error);
  await supabase.storage.from(BUCKET).remove([a.caminho]);
}

export async function linksDosAnexos(caminhos: string[]): Promise<Record<string, string>> {
  if (!caminhos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(caminhos, 3600);
  if (error) return {};
  const pares: [string, string][] = [];
  for (const d of data ?? []) if (d.path && d.signedUrl) pares.push([d.path, d.signedUrl]);
  return Object.fromEntries(pares);
}

// FVS concluídas no período ligadas às tarefas informadas (só informativo no boletim).
export async function fvsDasTarefas(
  tarefaIds: string[],
  periodo: { inicio: string; fim: string },
): Promise<{ id: string; numero: number; tarefa_id: string; concluida_em: string }[]> {
  if (!tarefaIds.length) return [];
  const { data, error } = await supabase
    .from("inspecoes")
    .select("id, numero, tarefa_id, concluida_em")
    .in("tarefa_id", tarefaIds)
    .eq("status", "concluida")
    .gte("concluida_em", `${periodo.inicio}T00:00:00`)
    .lte("concluida_em", `${periodo.fim}T23:59:59`);
  falhou(error);
  return (data ?? []) as { id: string; numero: number; tarefa_id: string; concluida_em: string }[];
}
