// Visão por atividade do sequenciamento: valor orçado (orçamento vigente), tarefas e avanço, FVS,
// chamados de AT e contratos/medições ligados. Cada parte é lida à parte: quem não tem acesso
// (ex.: inspetor no orçamento) recebe a parte vazia, sem quebrar as outras.
import { supabase } from "@/integrations/supabase/client";
import { calcularOrcamento, type ItemOrcamento } from "./orcamento";
import { centavos, multiplicar, qtd7 } from "./moeda";
import { listarInspecoes, listarModelos } from "./fvs-store";
import { vigenteDoEmpreendimento } from "./orcamento-store";

export interface VisaoAtividade {
  orcado: { orcamento: string; valor: bigint; itens: number } | null; // null = sem acesso ou sem vigente
  tarefas: {
    id: string;
    nome: string;
    inicio: string;
    termino: string;
    executado: number;
    concluida: boolean;
  }[];
  fvs: { id: string; numero: number; modelo: string; local: string; status: string; nc: number }[];
  chamados: { id: string; numero: number; status: string; descricao: string }[];
  contratos:
    | {
        id: string;
        numero: string;
        status: string;
        empreiteiro: string;
        contratado: bigint;
        medido: bigint;
      }[]
    | null;
}

// Valor orçado (com BDI) da atividade no orçamento vigente; null = sem acesso ou sem vigente.
export async function orcado(empId: string, codigo: string): Promise<VisaoAtividade["orcado"]> {
  const v = await vigenteDoEmpreendimento(empId).catch(() => null);
  if (!v) return null;
  const [o, it] = await Promise.all([
    supabase.from("orcamentos").select("bdi_percentual").eq("id", v.id).maybeSingle(),
    supabase
      .from("orcamento_itens")
      .select(
        "id, pai_id, ordem, numero, nivel, tipo, fonte, codigo, descricao, unidade, quantidade, custo_unitario, bdi_percentual, observacao, codigo_sequencia, agrupador",
      )
      .eq("orcamento_id", v.id),
  ]);
  if (o.error || it.error || !o.data) return null;
  const itens = (it.data ?? []) as ItemOrcamento[];
  const calc = calcularOrcamento(itens, Number(o.data.bdi_percentual));
  const daAtividade = itens.filter((i) => i.tipo === "item" && i.codigo_sequencia === codigo);
  return {
    orcamento: `${v.nome} v${v.versao}`,
    valor: daAtividade.reduce((s, i) => s + (calc.porId.get(i.id)?.precoTotal ?? 0n), 0n),
    itens: daAtividade.length,
  };
}

async function contratos(empId: string, codigo: string): Promise<VisaoAtividade["contratos"]> {
  const { data, error } = await supabase
    .from("contrato_itens")
    .select(
      "id, quantidade, preco_unitario, orcamento_itens!inner(codigo_sequencia), contratos!inner(id, numero, status, empreendimento_id, empreiteiros(nome))",
    )
    .eq("orcamento_itens.codigo_sequencia", codigo)
    .eq("contratos.empreendimento_id", empId);
  if (error) return null;
  type L = {
    id: string;
    quantidade: number;
    preco_unitario: number;
    contratos: {
      id: string;
      numero: string;
      status: string;
      empreiteiros: { nome: string } | null;
    };
  };
  const linhas = (data ?? []) as unknown as L[];
  if (!linhas.length) return [];
  const med = await supabase
    .from("medicao_itens")
    .select("contrato_item_id, quantidade, medicoes!inner(status)")
    .in(
      "contrato_item_id",
      linhas.map((l) => l.id),
    )
    .eq("medicoes.status", "aprovada");
  const medido = new Map<string, number>();
  for (const m of (med.data ?? []) as unknown as { contrato_item_id: string; quantidade: number }[])
    medido.set(m.contrato_item_id, (medido.get(m.contrato_item_id) ?? 0) + Number(m.quantidade));
  const porContrato = new Map<string, NonNullable<VisaoAtividade["contratos"]>[number]>();
  for (const l of linhas) {
    const c = porContrato.get(l.contratos.id) ?? {
      id: l.contratos.id,
      numero: l.contratos.numero,
      status: l.contratos.status,
      empreiteiro: l.contratos.empreiteiros?.nome ?? "—",
      contratado: 0n,
      medido: 0n,
    };
    c.contratado += multiplicar(qtd7(l.quantidade), centavos(l.preco_unitario));
    c.medido += multiplicar(qtd7(medido.get(l.id) ?? 0), centavos(l.preco_unitario));
    porContrato.set(c.id, c);
  }
  return [...porContrato.values()];
}

export async function visaoDaAtividade(empId: string, codigo: string): Promise<VisaoAtividade> {
  const [orc, t, insp, modelos, at, ct] = await Promise.all([
    orcado(empId, codigo).catch(() => null),
    supabase
      .from("lp_tarefas")
      .select("id, nome, inicio, termino, executado, concluida_em")
      .eq("empreendimento_id", empId)
      .eq("codigo_sequencia", codigo)
      .order("inicio"),
    listarInspecoes(empId).catch(() => []),
    listarModelos().catch(() => []),
    supabase
      .from("at_chamados")
      .select("id, numero, status, descricao")
      .eq("empreendimento_id", empId)
      .eq("codigo_sequencia", codigo)
      .order("numero", { ascending: false }),
    contratos(empId, codigo).catch(() => null),
  ]);
  const nomesModelo = new Set(
    modelos.filter((m) => (m.codigos_sequencia ?? []).includes(codigo)).map((m) => m.nome),
  );
  return {
    orcado: orc,
    tarefas: (t.data ?? []).map((x) => ({
      id: x.id,
      nome: x.nome,
      inicio: x.inicio,
      termino: x.termino,
      executado: Number(x.executado),
      concluida: !!x.concluida_em,
    })),
    fvs: insp
      .filter((i) => nomesModelo.has(i.modelo))
      .map((i) => ({
        id: i.id,
        numero: i.numero,
        modelo: i.modelo,
        local: i.local,
        status: i.status,
        nc: i.nc,
      })),
    chamados: (at.data ?? []).map((x) => ({
      id: x.id,
      numero: x.numero,
      status: x.status,
      descricao: x.descricao,
    })),
    contratos: ct,
  };
}
