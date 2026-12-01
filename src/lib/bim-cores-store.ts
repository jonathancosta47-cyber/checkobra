// Dados para o "Colorir por" do visualizador: elementos do modelo (pavimento da estrutura e
// atividade), Last Planner (tarefas e avanços), vínculos manuais, FVS, chamados de AT e o
// orçamento vigente (valor por atividade). Lê tudo do Supabase uma vez por abertura.
import { supabase } from "@/integrations/supabase/client";
import { carregarPlanejamento } from "./last-planner-store";
import { listarLocais } from "./empreendimentos-store";
import { listarInspecoes } from "./fvs-store";
import { listarChamados } from "./assistencia-store";
import { encerrado, type StatusAt } from "./assistencia";
import { listarOrcamentos, lerOrcamento } from "./orcamento-store";
import { calcularOrcamento, orcamentoVigente } from "./orcamento";
import { listarMapaBim, pavimentosDosModelos, vinculosDosModelos } from "./bim-store";
import { atividadeDoElemento, mapaEmUso } from "./bim-estrutura";
import {
  pavimentoDoLocal,
  type ChamadoMin,
  type Contexto4d,
  type ElementoBim,
  type FvsMin,
} from "./bim-4d";

export interface DadosElementos {
  // por modelo: localId → { categoria, nome+tipo, guid, storey }
  modeloId: string;
  itens: {
    localId: number;
    categoria: string;
    nomeTipo: string;
    globalId: string;
    storeyLocalId: number | null;
  }[];
}

export async function contextoDasCores(empreendimentoId: string, modeloIds: string[]) {
  const [plano, locais, vinculos, pavs, mapa] = await Promise.all([
    carregarPlanejamento(empreendimentoId),
    listarLocais([empreendimentoId]),
    vinculosDosModelos(modeloIds),
    pavimentosDosModelos(modeloIds),
    listarMapaBim().catch(() => []),
  ]);
  const pavimentoDe = pavimentoDoLocal(locais);
  const ctx: Contexto4d = { tarefas: plano.tarefas, avancos: plano.avancos, pavimentoDe, vinculos };
  const regras = mapaEmUso(
    mapa.map((r) => ({
      categoria: r.categoria_ifc,
      palavras: r.palavras,
      atividade: r.atividade_codigo,
    })),
  );
  const storeyParaLocal = new Map(
    pavs.map((p) => [`${p.modelo_id}|${p.storey_local_id}`, p.local_id]),
  );
  const elementos = (d: DadosElementos): ElementoBim[] =>
    d.itens.map((i) => ({
      localId: i.localId,
      globalId: i.globalId,
      atividade: atividadeDoElemento(i.categoria, i.nomeTipo, regras),
      pavimento:
        i.storeyLocalId === null
          ? null
          : (storeyParaLocal.get(`${d.modeloId}|${i.storeyLocalId}`) ?? null),
    }));
  return {
    ctx,
    elementos,
    ligados: pavs.filter((p) => p.local_id).length,
    totalPavimentos: pavs.length,
  };
}

export async function fvsDoEmpreendimento(empreendimentoId: string): Promise<FvsMin[]> {
  const [resumos, { data, error }] = await Promise.all([
    listarInspecoes(empreendimentoId),
    supabase
      .from("inspecoes")
      .select("id, local_id, status, tarefa_id, modelos_fvs(codigos_sequencia)")
      .eq("empreendimento_id", empreendimentoId),
  ]);
  if (error) throw new Error(error.message);
  const nc = new Map(resumos.map((r) => [r.id, r.nc]));
  return (data ?? []).map((f) => ({
    id: f.id,
    localId: f.local_id,
    status: f.status,
    nc: nc.get(f.id) ?? 0,
    tarefaId: f.tarefa_id,
    codigos: (f.modelos_fvs as { codigos_sequencia: string[] } | null)?.codigos_sequencia ?? [],
  }));
}

export async function chamadosDoEmpreendimento(empreendimentoId: string): Promise<ChamadoMin[]> {
  return (await listarChamados(empreendimentoId)).map((c) => ({
    id: c.id,
    local_id: c.local_id,
    sistema_id: c.sistema_id,
    aberto: !encerrado(c.status as StatusAt),
  }));
}

// Valor orçado (preço com BDI, centavos) por atividade do sequenciamento, do orçamento vigente.
export async function valorPorAtividade(
  empreendimentoId: string,
): Promise<{ valores: Map<string, bigint>; orcamento: string | null }> {
  const vigente = orcamentoVigente(await listarOrcamentos(empreendimentoId));
  const valores = new Map<string, bigint>();
  if (!vigente) return { valores, orcamento: null };
  const dados = await lerOrcamento(vigente.id);
  if (!dados) return { valores, orcamento: null };
  const { porId } = calcularOrcamento(dados.itens, Number(dados.orcamento.bdi_percentual));
  for (const no of porId.values()) {
    const cod = no.item.codigo_sequencia;
    if (!cod || no.filhos.length) continue; // só itens (as etapas somam os filhos)
    valores.set(cod, (valores.get(cod) ?? 0n) + no.precoTotal);
  }
  return { valores, orcamento: `${vigente.nome} · v${vigente.versao}` };
}
