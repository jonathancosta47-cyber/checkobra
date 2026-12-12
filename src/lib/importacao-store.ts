// Acesso ao Supabase para a importação de cronograma: grava as tarefas em lotes,
// registra a importação e desfaz (apaga as tarefas daquela importação).
import { supabase } from "@/integrations/supabase/client";
import { emLotes, type Formato } from "./importar-cronograma";
import {
  camposDaReimportacao,
  casarImportacao,
  cronogramaAntigo,
  type CronogramaAntigo,
} from "./vinculo-cronograma";
import { idsComAvanco, linhasDaObra } from "./vinculo-store";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface Importacao {
  id: string;
  arquivo: string;
  formato: string;
  total: number;
  importadas: number;
  created_at: string;
}

export interface TarefaImportada {
  agrupador: string;
  pacote: string;
  nome: string;
  inicio: string;
  termino: string;
  executado: number;
  peso: number | null;
  localId: string | null;
  localTexto?: string | undefined; // texto do lote/local como veio no arquivo
  empreiteiroId: string | null;
  codigoSequencia: string;
  concluidaEm: string | null;
  chave?: string; // para ligar as predecessoras dentro da importação
  paiChave?: string | null | undefined; // resumo do MS Project acima desta tarefa
  ordem?: number | undefined; // posição na EAP do arquivo
  marco?: boolean | undefined;
  predecessoras?: { ref: string; tipo: "TI" | "II" | "TT" | "IT"; defasagem: number }[];
  // chaves do vínculo (src/lib/vinculo-cronograma.ts)
  torre?: string | undefined;
  pavimento?: string | undefined;
  atividade?: string | undefined;
}

export async function listarImportacoes(empreendimentoId: string): Promise<Importacao[]> {
  const { data, error } = await supabase
    .from("lp_importacoes")
    .select("id, arquivo, formato, total, importadas, created_at")
    .eq("empreendimento_id", empreendimentoId)
    .order("created_at", { ascending: false })
    .limit(20);
  falhou(error);
  return data ?? [];
}

// Modo "Substituir": prévia do que sai (para o aviso antes de apagar).
export async function previaCronogramaAntigo(empreendimentoId: string): Promise<CronogramaAntigo> {
  const [linhas, comAvanco] = await Promise.all([
    linhasDaObra(empreendimentoId),
    idsComAvanco(empreendimentoId),
  ]);
  return cronogramaAntigo(linhas, comAvanco);
}

// Modo "Substituir": apaga o cronograma atual inteiro (itens importados, resumos da EAP, os que
// ficaram "fora do cronograma" e as tarefas do Prazo vinculadas a eles, com avanços e restrições;
// FVS ficam sem a ligação). Tarefas criadas à mão ou pelo sequenciamento que não são do
// cronograma ficam (as que estavam abaixo de um resumo apagado sobem para a raiz).
export async function apagarCronogramaAntigo(empreendimentoId: string): Promise<CronogramaAntigo> {
  const antigo = await previaCronogramaAntigo(empreendimentoId);
  for (const ids of emLotes(antigo.soltar, 150)) {
    const { error } = await supabase.from("lp_tarefas").update({ pai_id: null }).in("id", ids);
    falhou(error);
  }
  for (const ids of emLotes(antigo.apagar, 150)) {
    const { error } = await supabase
      .from("lp_tarefas")
      .delete()
      .eq("empreendimento_id", empreendimentoId)
      .in("id", ids);
    falhou(error);
  }
  const { error: e2 } = await supabase
    .from("lp_importacoes")
    .delete()
    .eq("empreendimento_id", empreendimentoId);
  falhou(e2);
  return antigo;
}

// Registra a importação e grava as tarefas em lotes de no máximo 500.
// Modo "atualizar" (reimportar o cronograma): casa cada tarefa do arquivo com a linha que já existe
// — primeiro pelo UID do MS Project, depois por torre + pavimento + atividade — e só muda as datas,
// a EAP e o UID; os avanços, causas, restrições e FVS continuam. O que sumiu do arquivo fica
// marcado "fora do cronograma" (nunca é apagado). Só as linhas novas ficam ligadas à importação
// (desfazer apaga só elas).
// Se um lote falhar, para ali: o que já entrou fica ligado à importação (dá para desfazer).
export async function importarTarefas(p: {
  empreendimentoId: string;
  arquivo: string;
  formato: Formato;
  total: number;
  tarefas: TarefaImportada[];
  modo?: "adicionar" | "atualizar";
  // tarefas-resumo do MS Project (EAP), em ordem de nível: a mãe antes das filhas
  resumos?: {
    chave: string;
    nome: string;
    paiChave: string | null;
    nivel: number;
    ordem: number;
    inicio: string;
    termino: string;
  }[];
  aoAvancar?: (gravadas: number) => void;
}): Promise<{
  importacaoId: string;
  importadas: number;
  atualizadas: number;
  porUid: number;
  porChave: number;
  foraDoCronograma: number;
  erro: string | null;
  vinculos: number;
}> {
  const atualizar = p.modo === "atualizar";
  const existentes = await linhasDaObra(p.empreendimentoId);
  const uidsUsados = new Set(existentes.map((e) => e.uid_externo).filter(Boolean));
  const { data: imp, error } = await supabase
    .from("lp_importacoes")
    .insert({
      empreendimento_id: p.empreendimentoId,
      arquivo: p.arquivo.slice(0, 200),
      formato: p.formato,
      total: p.total,
    })
    .select("id")
    .single();
  falhou(error);
  const importacaoId = imp!.id;
  let importadas = 0;
  let atualizadas = 0;
  let erro: string | null = null;
  const idDaChave = new Map<string, string>();
  // UID só entra se ainda não existe na obra (no modo "adicionar" o mesmo arquivo pode entrar 2x)
  const uidNovo = (chave: string | undefined) =>
    chave && (atualizar || !uidsUsados.has(chave)) ? chave.slice(0, 64) : null;

  // EAP: grava os resumos primeiro, nível por nível (a mãe já tem id quando a filha é gravada)
  const idDoResumo = new Map<string, string>();
  const resumoExistente = new Map(
    atualizar
      ? existentes
          .filter((e) => e.tipo === "resumo" && e.uid_externo)
          .map((e) => [e.uid_externo!, e])
      : [],
  );
  const niveis = [...new Set((p.resumos ?? []).map((r) => r.nivel))].sort((a, b) => a - b);
  for (const nivel of niveis) {
    const doNivel = (p.resumos ?? []).filter((r) => r.nivel === nivel);
    const campos = (r: (typeof doNivel)[number]) => ({
      empreendimento_id: p.empreendimentoId,
      nome: r.nome.trim() || "Resumo",
      inicio: r.inicio,
      termino: r.termino,
      tipo: "resumo",
      pai_id: (r.paiChave && idDoResumo.get(r.paiChave)) || null,
      ordem_eap: r.ordem,
      fora_do_cronograma_em: null,
    });
    for (const lote of emLotes(
      doNivel.filter((r) => resumoExistente.has(r.chave)),
      500,
    )) {
      if (erro) break;
      const { error: er } = await supabase.from("lp_tarefas").upsert(
        lote.map((r) => ({
          id: resumoExistente.get(r.chave)!.id,
          ...campos(r),
          uid_externo: r.chave,
        })),
        { onConflict: "id" },
      );
      if (er) {
        erro = `Não foi possível atualizar a EAP: ${er.message}`;
        break;
      }
      for (const r of lote) idDoResumo.set(r.chave, resumoExistente.get(r.chave)!.id);
    }
    for (const lote of emLotes(
      doNivel.filter((r) => !resumoExistente.has(r.chave)),
      500,
    )) {
      if (erro) break;
      const { data: criados, error: er } = await supabase
        .from("lp_tarefas")
        .insert(
          lote.map((r) => ({
            ...campos(r),
            uid_externo: uidNovo(r.chave),
            origem: "importacao",
            importacao_id: importacaoId,
          })),
        )
        .select("id");
      if (er) {
        erro = `Não foi possível gravar a EAP: ${er.message}`;
        break;
      }
      (criados ?? []).forEach((c, k) => idDoResumo.set(lote[k]!.chave, c.id));
    }
  }

  // casamento com o que já existe (só no "atualizar")
  const casamento = atualizar
    ? casarImportacao(
        p.tarefas.map((t, k) => ({
          chave: t.chave ?? `#${k}`,
          torre: t.torre ?? "",
          pavimento: t.pavimento ?? "",
          atividade: t.atividade ?? "",
          inicio: t.inicio,
          termino: t.termino,
        })),
        existentes
          .filter((e) => e.tipo !== "resumo")
          .map((e) => ({
            id: e.id,
            uid: e.uid_externo,
            torre: e.torre,
            pavimento: e.pavimento,
            atividade: e.atividade_chave,
            inicio: e.inicio,
            termino: e.termino,
          })),
      )
    : null;
  const porId = new Map(existentes.map((e) => [e.id, e]));
  const linhaDe = (t: TarefaImportada) => ({
    empreendimento_id: p.empreendimentoId,
    pai_id: (t.paiChave && idDoResumo.get(t.paiChave)) || null,
  });
  const casadas = p.tarefas
    .map((t, k) => ({ t, id: casamento?.pares.get(t.chave ?? `#${k}`) }))
    .filter((x): x is { t: TarefaImportada; id: string } => !!x.id);
  const novas = p.tarefas.filter((t, k) => !casamento?.pares.has(t.chave ?? `#${k}`));

  for (const lote of emLotes(casadas, 500)) {
    if (erro) break;
    const { error: e } = await supabase.from("lp_tarefas").upsert(
      lote.map(({ t, id }) => {
        const e = porId.get(id)!;
        return {
          id,
          ...linhaDe(t),
          nome: e.nome,
          ...camposDaReimportacao({
            uid: t.chave ?? e.uid_externo ?? "",
            inicio: t.inicio,
            termino: t.termino,
            marco: !!t.marco,
            ordem: t.ordem ?? e.ordem_eap,
          }),
          uid_externo: t.chave ? t.chave.slice(0, 64) : e.uid_externo,
          local_texto: (t.localTexto ?? "").trim().slice(0, 200),
          torre: e.chave_manual ? e.torre : (t.torre ?? e.torre),
          pavimento: e.chave_manual ? e.pavimento : (t.pavimento ?? e.pavimento),
          atividade_chave: e.chave_manual ? e.atividade_chave : (t.atividade ?? e.atividade_chave),
        };
      }),
      { onConflict: "id" },
    );
    if (e) {
      erro = e.message;
      break;
    }
    for (const { t, id } of lote) if (t.chave) idDaChave.set(t.chave, id);
    atualizadas += lote.length;
    p.aoAvancar?.(atualizadas + importadas);
  }

  for (const lote of emLotes(novas, 500)) {
    if (erro) break;
    const { data: criadas, error: e } = await supabase
      .from("lp_tarefas")
      .insert(
        lote.map((t) => ({
          ...linhaDe(t),
          agrupador: t.agrupador.trim(),
          pacote: t.pacote.trim(),
          nome: t.nome.trim(),
          inicio: t.inicio,
          termino: t.termino,
          executado: t.executado,
          concluida_em: t.concluidaEm,
          peso: t.peso,
          local_id: t.localId,
          local_texto: (t.localTexto ?? "").trim().slice(0, 200),
          empreiteiro_id: t.empreiteiroId,
          codigo_sequencia: t.codigoSequencia,
          ordem_eap: t.ordem ?? null,
          tipo: t.marco ? "marco" : "tarefa",
          uid_externo: uidNovo(t.chave),
          torre: t.torre ?? "",
          pavimento: t.pavimento ?? "",
          atividade_chave: t.atividade ?? "",
          origem: "importacao",
          importacao_id: importacaoId,
        })),
      )
      .select("id");
    if (e) {
      erro = e.message;
      break;
    }
    // o PostgREST devolve na ordem do envio
    (criadas ?? []).forEach((c, k) => {
      const chave = lote[k]?.chave;
      if (chave) idDaChave.set(chave, c.id);
    });
    importadas += lote.length;
    p.aoAvancar?.(atualizadas + importadas);
  }

  // o que sumiu do arquivo: tarefas ficam "fora do cronograma"; resumos sem uso saem
  let foraDoCronograma = 0;
  if (atualizar && !erro && casamento) {
    const agora = new Date().toISOString();
    for (const ids of emLotes(casamento.foraDoCronograma, 150)) {
      const { error: ef } = await supabase
        .from("lp_tarefas")
        .update({ fora_do_cronograma_em: agora, pai_id: null })
        .in("id", ids)
        .is("fora_do_cronograma_em", null);
      if (ef) {
        erro = ef.message;
        break;
      }
      foraDoCronograma += ids.length;
    }
    const uidsResumo = new Set((p.resumos ?? []).map((r) => r.chave));
    const resumosVelhos = [...resumoExistente.values()]
      .filter((r) => !uidsResumo.has(r.uid_externo!))
      .map((r) => r.id);
    for (const ids of emLotes(resumosVelhos, 150)) {
      if (erro) break;
      // solta as filhas antes (o pai_id apaga em cascata)
      const { error: e1 } = await supabase
        .from("lp_tarefas")
        .update({ pai_id: null })
        .in("pai_id", ids);
      const { error: e2 } = e1
        ? { error: e1 }
        : await supabase.from("lp_tarefas").delete().in("id", ids).eq("tipo", "resumo");
      if (e2) erro = e2.message;
    }
  }

  // predecessoras (MS Project / coluna "Predecessoras"): só entre tarefas deste arquivo
  const vinculos = p.tarefas.flatMap((t) =>
    (t.predecessoras ?? [])
      .filter((x) => t.chave && idDaChave.has(x.ref) && idDaChave.has(t.chave) && x.ref !== t.chave)
      .map((x) => ({
        empreendimento_id: p.empreendimentoId,
        antecessora_id: idDaChave.get(x.ref)!,
        sucessora_id: idDaChave.get(t.chave!)!,
        tipo: x.tipo,
        defasagem_dias: x.defasagem,
      })),
  );
  let gravados = 0;
  for (const lote of emLotes(vinculos, 500)) {
    const { error: ev } = await supabase
      .from("lp_dependencias")
      .upsert(lote, { onConflict: "antecessora_id,sucessora_id", ignoreDuplicates: true });
    if (ev) {
      erro = erro ?? `Tarefas importadas, mas as predecessoras não: ${ev.message}`;
      break;
    }
    gravados += lote.length;
  }
  const { error: e3 } = await supabase
    .from("lp_importacoes")
    .update({ importadas: importadas + atualizadas })
    .eq("id", importacaoId);
  falhou(e3);
  return {
    importacaoId,
    importadas,
    atualizadas,
    porUid: casamento?.porUid ?? 0,
    porChave: casamento?.porChave ?? 0,
    foraDoCronograma,
    erro,
    vinculos: gravados,
  };
}

// "Desfazer esta importação": apaga as tarefas dela e o registro.
export async function desfazerImportacao(importacaoId: string): Promise<number> {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .delete()
    .eq("importacao_id", importacaoId)
    .select("id");
  falhou(error);
  const { error: e2 } = await supabase.from("lp_importacoes").delete().eq("id", importacaoId);
  falhou(e2);
  return (data ?? []).length;
}

// ───────────── histórico geral (orçamento, insumos, cronograma e SINAPI) ─────────────

export type TipoImportacao = "orcamento" | "insumos" | "cronograma" | "sinapi";
export interface ItemHistorico {
  id: string;
  tipo: TipoImportacao;
  data: string;
  arquivo: string;
  quem: string | null; // id do usuário
  empreendimentoId: string | null;
  totais: string; // resumo em texto
  alvoId: string | null; // orçamento gerado (orçamento) ou empreendimento (cronograma)
}

export async function registrarImportacao(r: {
  tipo: "orcamento" | "insumos";
  arquivo: string;
  formato: "xlsx" | "csv" | "xml";
  totais: Record<string, number | string>;
  empreendimentoId?: string | null;
  orcamentoId?: string | null;
}): Promise<string> {
  const { data, error } = await supabase
    .from("importacoes")
    .insert({
      tipo: r.tipo,
      arquivo: r.arquivo.slice(0, 200),
      formato: r.formato,
      totais: r.totais,
      empreendimento_id: r.empreendimentoId ?? null,
      orcamento_id: r.orcamentoId ?? null,
    })
    .select("id")
    .single();
  falhou(error);
  return data!.id;
}

const resumoTotais = (t: Record<string, unknown>) =>
  Object.entries(t)
    .map(([k, v]) => `${typeof v === "number" ? v.toLocaleString("pt-BR") : String(v)} ${k}`)
    .join(" · ");

// Tudo o que o usuário pode ver, mais recente primeiro (o SINAPI é público para leitura).
export async function listarHistorico(): Promise<ItemHistorico[]> {
  const [a, b, c] = await Promise.all([
    supabase
      .from("importacoes")
      .select(
        "id, tipo, arquivo, totais, importado_por, empreendimento_id, orcamento_id, created_at",
      ),
    supabase
      .from("lp_importacoes")
      .select("id, arquivo, total, importadas, criado_por, empreendimento_id, created_at"),
    supabase
      .from("sinapi_referencias")
      .select(
        "id, mes_referencia, uf, desonerado, arquivo, importado_por, importado_em, total_insumos, total_composicoes",
      ),
  ]);
  falhou(a.error);
  falhou(b.error);
  falhou(c.error);
  return [
    ...(a.data ?? []).map((r) => ({
      id: r.id,
      tipo: r.tipo as TipoImportacao,
      data: r.created_at,
      arquivo: r.arquivo,
      quem: r.importado_por,
      empreendimentoId: r.empreendimento_id,
      totais: resumoTotais((r.totais ?? {}) as Record<string, unknown>),
      alvoId: r.orcamento_id,
    })),
    ...(b.data ?? []).map((r) => ({
      id: r.id,
      tipo: "cronograma" as const,
      data: r.created_at,
      arquivo: r.arquivo,
      quem: r.criado_por,
      empreendimentoId: r.empreendimento_id,
      totais: `${r.importadas.toLocaleString("pt-BR")} tarefas de ${r.total.toLocaleString("pt-BR")} linhas`,
      alvoId: r.empreendimento_id,
    })),
    ...(c.data ?? []).map((r) => ({
      id: r.id,
      tipo: "sinapi" as const,
      data: r.importado_em,
      arquivo:
        r.arquivo ||
        `SINAPI ${r.uf} ${r.mes_referencia.slice(5, 7)}/${r.mes_referencia.slice(0, 4)} ${r.desonerado ? "desonerado" : "não desonerado"}`,
      quem: r.importado_por,
      empreendimentoId: null,
      totais: `${r.total_insumos.toLocaleString("pt-BR")} insumos · ${r.total_composicoes.toLocaleString("pt-BR")} composições`,
      alvoId: null,
    })),
  ].sort((x, y) => y.data.localeCompare(x.data));
}

export async function apagarRegistroImportacao(id: string) {
  const { error } = await supabase.from("importacoes").delete().eq("id", id);
  falhou(error);
}

export async function excluirImportacaoInsumos(
  id: string,
): Promise<{ apagados: number; mantidos: { codigo: string; descricao: string }[] }> {
  const { data, error } = await supabase.rpc("excluir_importacao_insumos", { p_importacao: id });
  falhou(error);
  return data as unknown as { apagados: number; mantidos: { codigo: string; descricao: string }[] };
}

export async function orcamentosDaReferencia(
  id: string,
): Promise<{ empresa: string; empreendimento: string; orcamento: string; versao: number }[]> {
  const { data, error } = await supabase.rpc("orcamentos_da_referencia", { p_ref: id });
  falhou(error);
  return (
    (data as unknown as {
      empresa: string;
      empreendimento: string;
      orcamento: string;
      versao: number;
    }[]) ?? []
  );
}

export async function excluirReferenciaSinapi(id: string) {
  const { error } = await supabase.rpc("excluir_referencia_sinapi", { p_ref: id });
  falhou(error);
}
