// Acesso ao Supabase para a programação de pagamentos (só admin e engenheiro; o banco confere RLS,
// limites pelo líquido/retido e o fluxo de status). Comprovantes no bucket "pagamentos".
import { supabase } from "@/integrations/supabase/client";
import { comprimirParaEnvio } from "./imagens";
import { nomeArquivoAnexo } from "./medicoes";
import { liquidoDaMedicao, somaProgramada, type Forma, type Pagamento } from "./pagamentos";

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const BUCKET = "pagamentos";
const COLUNAS =
  "id, empreendimento_id, contrato_id, medicao_id, tipo, parcela, vencimento, valor, forma, status, pago_em, valor_pago, comprovante_caminho, observacao";

export interface PagamentoLista extends Pagamento {
  contratoNumero: string;
  empreiteiro: string;
  medicaoNumero: number | null;
}

export async function listarPagamentos(empreendimentoId: string): Promise<PagamentoLista[]> {
  const { data, error } = await supabase
    .from("pagamentos")
    .select(`${COLUNAS}, contratos(numero, empreiteiros(nome)), medicoes(numero)`)
    .eq("empreendimento_id", empreendimentoId)
    .order("vencimento")
    .order("parcela");
  falhou(error);
  return (data ?? []).map((r) => {
    const { contratos, medicoes, ...p } = r as typeof r & {
      contratos: { numero: string; empreiteiros: { nome: string } | null } | null;
      medicoes: { numero: number } | null;
    };
    return {
      ...p,
      contratoNumero: contratos?.numero ?? "—",
      empreiteiro: contratos?.empreiteiros?.nome ?? "—",
      medicaoNumero: medicoes?.numero ?? null,
    };
  });
}

export interface AProgramar {
  tipo: "medicao" | "retencao";
  contratoId: string;
  contratoNumero: string;
  empreiteiro: string;
  medicaoId: string | null;
  medicaoNumero: number | null;
  base: string; // data base para o vencimento (aprovação da medição ou hoje)
  total: bigint; // líquido da medição ou retido do contrato
  programado: bigint;
  saldo: bigint;
  proximaParcela: number;
}

// Medições aprovadas e retenções de contratos encerrados que ainda têm valor sem parcela.
export async function listarAProgramar(
  empreendimentoId: string,
  pagamentos: Pagamento[],
  hoje: string,
): Promise<AProgramar[]> {
  const { data, error } = await supabase
    .from("medicoes")
    .select(
      "id, numero, contrato_id, descontos, aprovada_em, status, contratos(numero, status, retencao_percentual, empreiteiros(nome)), medicao_itens(quantidade, contrato_itens(preco_unitario))",
    )
    .eq("empreendimento_id", empreendimentoId)
    .eq("status", "aprovada")
    .order("numero");
  falhou(error);
  type Linha = {
    id: string;
    numero: number;
    contrato_id: string;
    descontos: number;
    aprovada_em: string | null;
    contratos: {
      numero: string;
      status: string;
      retencao_percentual: number;
      empreiteiros: { nome: string } | null;
    } | null;
    medicao_itens: { quantidade: number; contrato_itens: { preco_unitario: number } | null }[];
  };
  const linhas = (data ?? []) as unknown as Linha[];
  const r: AProgramar[] = [];
  const retidoPorContrato = new Map<string, { total: bigint; linha: Linha }>();
  for (const m of linhas) {
    const c = m.contratos;
    const calc = liquidoDaMedicao(
      m.medicao_itens.map((i) => ({
        quantidade: i.quantidade,
        preco_unitario: i.contrato_itens?.preco_unitario ?? 0,
      })),
      c?.retencao_percentual ?? 0,
      m.descontos,
    );
    const daMedicao = pagamentos.filter((p) => p.medicao_id === m.id);
    const programado = somaProgramada(daMedicao);
    if (calc.liquido - programado > 0n)
      r.push({
        tipo: "medicao",
        contratoId: m.contrato_id,
        contratoNumero: c?.numero ?? "—",
        empreiteiro: c?.empreiteiros?.nome ?? "—",
        medicaoId: m.id,
        medicaoNumero: m.numero,
        base: (m.aprovada_em ?? hoje).slice(0, 10),
        total: calc.liquido,
        programado,
        saldo: calc.liquido - programado,
        proximaParcela: daMedicao.reduce((x, p) => Math.max(x, p.parcela), 0) + 1,
      });
    if (c?.status === "encerrado") {
      const atual = retidoPorContrato.get(m.contrato_id);
      retidoPorContrato.set(m.contrato_id, {
        total: (atual?.total ?? 0n) + calc.retencao,
        linha: m,
      });
    }
  }
  for (const [contratoId, { total, linha }] of retidoPorContrato) {
    const doContrato = pagamentos.filter(
      (p) => p.contrato_id === contratoId && p.tipo === "retencao",
    );
    const programado = somaProgramada(doContrato);
    if (total - programado > 0n)
      r.push({
        tipo: "retencao",
        contratoId,
        contratoNumero: linha.contratos?.numero ?? "—",
        empreiteiro: linha.contratos?.empreiteiros?.nome ?? "—",
        medicaoId: null,
        medicaoNumero: null,
        base: hoje,
        total,
        programado,
        saldo: total - programado,
        proximaParcela: doContrato.reduce((x, p) => Math.max(x, p.parcela), 0) + 1,
      });
  }
  return r;
}

export async function criarParcelas(
  empreendimentoId: string,
  a: Pick<AProgramar, "tipo" | "contratoId" | "medicaoId">,
  parcelas: { parcela: number; vencimento: string; valor: number; forma: Forma }[],
) {
  const { error } = await supabase.from("pagamentos").insert(
    parcelas.map((p) => ({
      empreendimento_id: empreendimentoId,
      contrato_id: a.contratoId,
      medicao_id: a.medicaoId,
      tipo: a.tipo,
      ...p,
    })),
  );
  falhou(error);
}

export async function atualizarPagamento(
  id: string,
  campos: Partial<
    Pick<
      Pagamento,
      | "vencimento"
      | "valor"
      | "forma"
      | "observacao"
      | "status"
      | "pago_em"
      | "valor_pago"
      | "comprovante_caminho"
    >
  >,
): Promise<Pagamento> {
  const { data, error } = await supabase
    .from("pagamentos")
    .update(campos)
    .eq("id", id)
    .select(COLUNAS)
    .single();
  falhou(error);
  return data!;
}

export async function apagarPagamento(id: string) {
  const { error } = await supabase.from("pagamentos").delete().eq("id", id);
  falhou(error);
}

export async function enviarComprovante(p: {
  empresaId: string;
  pagamento: Pick<Pagamento, "id" | "empreendimento_id">;
  arquivo: File;
}): Promise<string> {
  const ehImagem = p.arquivo.type.startsWith("image/");
  const corpo = ehImagem ? await comprimirParaEnvio(p.arquivo) : p.arquivo;
  const nome = nomeArquivoAnexo(p.arquivo.name);
  const caminho = `${p.empresaId}/${p.pagamento.empreendimento_id}/${p.pagamento.id}/${crypto.randomUUID()}-${ehImagem ? nome.replace(/\.[^.]+$/, "") + ".jpg" : nome}`;
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, corpo, {
    contentType: ehImagem ? "image/jpeg" : p.arquivo.type || "application/pdf",
  });
  falhou(error);
  return caminho;
}

export async function linkDoComprovante(caminho: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 3600);
  return error ? null : (data?.signedUrl ?? null);
}
