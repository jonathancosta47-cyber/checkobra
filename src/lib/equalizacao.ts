// Equalização de propostas (Cotação e Equalização de Suprimentos): total equalizado por fornecedor
// (itens + frete FOB + impostos não inclusos − desconto ± ajuste de escopo), itens não cotados
// completados (referência ou maior preço dos outros), menor preço global e por item (dividindo
// entre fornecedores), economia, 1º × 2º, preço fora da curva, prazo × data necessária, regra dos 3
// fornecedores, alçada de aprovação e consolidação das requisições. Só lógica, sem tela e sem banco.
// O banco confere de novo a regra dos 3, os vencedores e a alçada.
import { somarDias } from "./last-planner";

export const MINIMO_PROPOSTAS = 3;
export const LIMITE_FORA_DA_CURVA = 0.3; // 30% acima ou abaixo da média do item

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 1e4) / 1e4;

export type TipoLinha = "material" | "mao_de_obra";

export interface ItemEq {
  id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  tipo_linha: TipoLinha;
  preco_referencia: number | null;
  data_necessaria?: string | null;
}

export interface PrecoEq {
  item_id: string;
  valor_unitario: number | null;
  quantidade?: number | null; // cotou outra quantidade
  nao_cotou: boolean;
}

export interface PropostaEq {
  id: string;
  fornecedor: string;
  status: "convidado" | "recebida" | "desclassificada" | string;
  frete_tipo: "CIF" | "FOB" | string;
  frete_valor: number;
  impostos_inclusos: boolean;
  iss_pct: number; // sobre a mão de obra
  icms_pct: number; // sobre o material
  ipi_pct: number; // sobre o material
  desconto: number; // global, em R$
  prazo_dias: number | null;
  condicao_pagamento?: string;
  precos: PrecoEq[];
  ajustes?: { valor: number; justificativa: string }[]; // escopo de mão de obra
}

// ───────────── regra dos 3 ─────────────

export const propostasValidas = (ps: PropostaEq[]) => ps.filter((p) => p.status === "recebida");
export const faltamPropostas = (ps: PropostaEq[]) =>
  Math.max(0, MINIMO_PROPOSTAS - propostasValidas(ps).length);

export type MotivoExcecao = "exclusivo" | "urgencia" | "mercado";
export const ROTULO_EXCECAO: Record<MotivoExcecao, string> = {
  exclusivo: "Fornecedor exclusivo",
  urgencia: "Urgência",
  mercado: "Mercado sem 3 fornecedores",
};

// Pode concluir? Com menos de 3 propostas, só com exceção justificada (o admin aprova).
export function podeConcluir(
  ps: PropostaEq[],
  excecao?: { motivo: MotivoExcecao | null; justificativa: string },
): { ok: true; excecao: boolean } | { ok: false; erro: string } {
  const falta = faltamPropostas(ps);
  if (!falta) return { ok: true, excecao: false };
  if (!propostasValidas(ps).length) return { ok: false, erro: "Nenhuma proposta válida." };
  if (!excecao?.motivo)
    return { ok: false, erro: `Faltam ${falta} ${falta === 1 ? "proposta" : "propostas"}` };
  if (excecao.justificativa.trim().length < 10)
    return { ok: false, erro: "Justifique por escrito a exceção aos 3 fornecedores." };
  return { ok: true, excecao: true };
}

// ───────────── preço por item ─────────────

const precoDe = (p: PropostaEq, itemId: string) => p.precos.find((x) => x.item_id === itemId);
export const cotou = (p: PropostaEq, itemId: string) => {
  const x = precoDe(p, itemId);
  return !!x && !x.nao_cotou && x.valor_unitario !== null;
};
const qtdDe = (p: PropostaEq, item: ItemEq) => precoDe(p, item.id)?.quantidade ?? item.quantidade;

// Valor unitário usado no mapa: o cotado; se não cotou, o de referência ou o maior entre os outros
// fornecedores (marcado "equalizado", para não favorecer quem deixou de cotar).
export function unitarioEqualizado(
  item: ItemEq,
  p: PropostaEq,
  todas: PropostaEq[],
): { valor: number | null; equalizado: boolean } {
  if (cotou(p, item.id)) return { valor: precoDe(p, item.id)!.valor_unitario!, equalizado: false };
  if (item.preco_referencia !== null && item.preco_referencia > 0)
    return { valor: item.preco_referencia, equalizado: true };
  const outros = todas
    .filter((o) => o.id !== p.id && o.status === "recebida" && cotou(o, item.id))
    .map((o) => precoDe(o, item.id)!.valor_unitario!);
  return outros.length
    ? { valor: Math.max(...outros), equalizado: true }
    : { valor: null, equalizado: true };
}

// ───────────── totais por fornecedor ─────────────

export interface TotaisProposta {
  propostaId: string;
  materialCotado: number;
  maoDeObraCotada: number;
  complemento: number; // itens não cotados, completados
  naoCotados: number;
  frete: number; // só FOB entra
  impostos: number; // só os não inclusos
  desconto: number;
  ajustes: number;
  totalCotado: number; // o que o fornecedor de fato ofereceu (com frete/impostos/desconto/ajustes)
  totalEqualizado: number; // comparável: com os não cotados completados
}

const impostosSobre = (p: PropostaEq, material: number, mo: number) =>
  p.impostos_inclusos ? 0 : (material * (p.icms_pct + p.ipi_pct)) / 100 + (mo * p.iss_pct) / 100;

export function totaisDaProposta(
  p: PropostaEq,
  itens: ItemEq[],
  todas: PropostaEq[],
): TotaisProposta {
  let material = 0;
  let mo = 0;
  let compMat = 0;
  let compMo = 0;
  let naoCotados = 0;
  for (const i of itens) {
    const u = unitarioEqualizado(i, p, todas);
    const v = (u.valor ?? 0) * (u.equalizado ? i.quantidade : qtdDe(p, i));
    if (u.equalizado) {
      naoCotados++;
      if (i.tipo_linha === "material") compMat += v;
      else compMo += v;
    } else if (i.tipo_linha === "material") material += v;
    else mo += v;
  }
  const frete = p.frete_tipo === "FOB" ? p.frete_valor : 0;
  const ajustes = (p.ajustes ?? []).reduce((s, a) => s + a.valor, 0);
  const impostosCotado = impostosSobre(p, material, mo);
  const impostosTudo = impostosSobre(p, material + compMat, mo + compMo);
  return {
    propostaId: p.id,
    materialCotado: r2(material),
    maoDeObraCotada: r2(mo),
    complemento: r2(compMat + compMo),
    naoCotados,
    frete: r2(frete),
    impostos: r2(impostosTudo),
    desconto: r2(p.desconto),
    ajustes: r2(ajustes),
    totalCotado: r2(material + mo + frete + impostosCotado - p.desconto + ajustes),
    totalEqualizado: r2(
      material + mo + compMat + compMo + frete + impostosTudo - p.desconto + ajustes,
    ),
  };
}

export function ranking(itens: ItemEq[], propostas: PropostaEq[]): TotaisProposta[] {
  const validas = propostasValidas(propostas);
  return validas
    .map((p) => totaisDaProposta(p, itens, propostas))
    .sort((a, b) => a.totalEqualizado - b.totalEqualizado);
}

// Diferença entre o 1º e o 2º colocado (R$ e %).
export function diferencaPrimeiroSegundo(r: TotaisProposta[]) {
  if (r.length < 2) return null;
  const d = r[1]!.totalEqualizado - r[0]!.totalEqualizado;
  return {
    valor: r2(d),
    percentual: r[0]!.totalEqualizado ? r2((d / r[0]!.totalEqualizado) * 100) : 0,
  };
}

// ───────────── vencedores ─────────────

export type Vencedores = Record<string, string>; // item_id → proposta_id

// Menor preço por item (só entre quem cotou; empate: o de menor total equalizado).
export function menorPorItem(itens: ItemEq[], propostas: PropostaEq[]): Vencedores {
  const validas = propostasValidas(propostas);
  const ordem = new Map(ranking(itens, propostas).map((t, k) => [t.propostaId, k]));
  const v: Vencedores = {};
  for (const i of itens) {
    const c = validas
      .filter((p) => cotou(p, i.id))
      .sort(
        (a, b) =>
          precoDe(a, i.id)!.valor_unitario! - precoDe(b, i.id)!.valor_unitario! ||
          (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0),
      );
    if (c[0]) v[i.id] = c[0].id;
  }
  return v;
}

// Menor preço global: tudo com o 1º do ranking; o que ele não cotou vai para o menor preço do item.
export function menorGlobal(itens: ItemEq[], propostas: PropostaEq[]): Vencedores {
  const r = ranking(itens, propostas);
  const primeiro = propostas.find((p) => p.id === r[0]?.propostaId);
  if (!primeiro) return {};
  const porItem = menorPorItem(itens, propostas);
  return Object.fromEntries(
    itens.flatMap((i) => {
      const id = cotou(primeiro, i.id) ? primeiro.id : porItem[i.id];
      return id ? [[i.id, id]] : [];
    }),
  );
}

export interface ResultadoCompra {
  total: number;
  porFornecedor: {
    propostaId: string;
    itens: string[];
    subtotal: number;
    frete: number;
    impostos: number;
    desconto: number;
    ajustes: number;
    total: number;
  }[];
  unitarios: Record<string, number>; // item → valor unitário com o rateio (para OC e contrato)
  semVencedor: string[]; // itens sem ninguém que cotou
}

// Total da compra com os vencedores escolhidos. Cada fornecedor que ganhou algo: itens ganhos +
// frete FOB + impostos não inclusos sobre os itens ganhos − desconto e ± ajustes proporcionais ao
// que ganhou do que cotou. O rateio vira o valor unitário equalizado de cada item.
export function resultadoDaCompra(
  itens: ItemEq[],
  propostas: PropostaEq[],
  vencedores: Vencedores,
): ResultadoCompra {
  const porForn: ResultadoCompra["porFornecedor"] = [];
  const unitarios: Record<string, number> = {};
  const semVencedor = itens.filter((i) => !vencedores[i.id]).map((i) => i.id);
  for (const p of propostas) {
    const ganhos = itens.filter((i) => vencedores[i.id] === p.id && cotou(p, i.id));
    if (!ganhos.length) continue;
    const val = (i: ItemEq) => qtdDe(p, i) * precoDe(p, i.id)!.valor_unitario!;
    const mat = ganhos.filter((i) => i.tipo_linha === "material").reduce((s, i) => s + val(i), 0);
    const mo = ganhos.filter((i) => i.tipo_linha === "mao_de_obra").reduce((s, i) => s + val(i), 0);
    const cotadoTudo = itens.filter((i) => cotou(p, i.id)).reduce((s, i) => s + val(i), 0);
    const parte = cotadoTudo ? (mat + mo) / cotadoTudo : 1;
    const frete = p.frete_tipo === "FOB" ? p.frete_valor : 0;
    const impostos = impostosSobre(p, mat, mo);
    const desconto = p.desconto * parte;
    const ajustes = (p.ajustes ?? []).reduce((s, a) => s + a.valor, 0) * parte;
    const subtotal = mat + mo;
    const total = subtotal + frete + impostos - desconto + ajustes;
    const fator = subtotal ? total / subtotal : 1;
    for (const i of ganhos) unitarios[i.id] = r4(precoDe(p, i.id)!.valor_unitario! * fator);
    porForn.push({
      propostaId: p.id,
      itens: ganhos.map((i) => i.id),
      subtotal: r2(subtotal),
      frete: r2(frete),
      impostos: r2(impostos),
      desconto: r2(desconto),
      ajustes: r2(ajustes),
      total: r2(total),
    });
  }
  return {
    total: r2(porForn.reduce((s, f) => s + f.total, 0)),
    porFornecedor: porForn,
    unitarios,
    semVencedor,
  };
}

// Os vencedores não são os de menor preço? (exige justificativa)
export function precisaJustificar(
  itens: ItemEq[],
  propostas: PropostaEq[],
  vencedores: Vencedores,
  criterio: "global" | "por_item",
) {
  const ideal =
    criterio === "global" ? menorGlobal(itens, propostas) : menorPorItem(itens, propostas);
  const total = resultadoDaCompra(itens, propostas, vencedores).total;
  const totalIdeal = resultadoDaCompra(itens, propostas, ideal).total;
  return total > totalIdeal + 0.009;
}

// ───────────── referência, economia, fora da curva, prazo ─────────────

export const totalReferencia = (itens: ItemEq[]) => {
  const com = itens.filter((i) => i.preco_referencia !== null && i.preco_referencia > 0);
  return com.length ? r2(com.reduce((s, i) => s + i.quantidade * i.preco_referencia!, 0)) : null;
};

export function economia(total: number, referencia: number | null) {
  if (referencia === null || referencia <= 0) return null;
  return {
    valor: r2(referencia - total),
    percentual: r2(((referencia - total) / referencia) * 100),
  };
}

export interface ForaDaCurva {
  itemId: string;
  propostaId: string;
  valor: number;
  media: number;
  desvio: number; // % (positivo = acima da média)
}

// Preço > 30% acima ou abaixo da média do item (média de quem cotou; precisa de 2 ou mais).
export function foraDaCurva(itens: ItemEq[], propostas: PropostaEq[]): ForaDaCurva[] {
  const r: ForaDaCurva[] = [];
  const validas = propostasValidas(propostas);
  for (const i of itens) {
    const cs = validas.filter((p) => cotou(p, i.id));
    if (cs.length < 2) continue;
    const vals = cs.map((p) => precoDe(p, i.id)!.valor_unitario!);
    const media = vals.reduce((s, v) => s + v, 0) / vals.length;
    if (!media) continue;
    cs.forEach((p, k) => {
      const desvio = (vals[k]! - media) / media;
      if (Math.abs(desvio) > LIMITE_FORA_DA_CURVA)
        r.push({
          itemId: i.id,
          propostaId: p.id,
          valor: vals[k]!,
          media: r4(media),
          desvio: r2(desvio * 100),
        });
    });
  }
  return r;
}

// Entrega (hoje + prazo) depois da data necessária de algum item → alerta.
export function alertaPrazo(
  p: Pick<PropostaEq, "prazo_dias">,
  itens: Pick<ItemEq, "descricao" | "data_necessaria">[],
  hoje: string,
): { entrega: string; atrasados: string[] } | null {
  if (p.prazo_dias === null || p.prazo_dias === undefined) return null;
  const entrega = somarDias(hoje, p.prazo_dias);
  const atrasados = itens
    .filter((i) => i.data_necessaria && entrega > i.data_necessaria)
    .map((i) => i.descricao);
  return atrasados.length ? { entrega, atrasados } : null;
}

// ───────────── alçada ─────────────

export type NivelAprovacao = "comprador" | "engenheiro" | "admin";
export const ROTULO_NIVEL: Record<NivelAprovacao, string> = {
  comprador: "Comprador (suprimentos)",
  engenheiro: "Engenheiro da obra",
  admin: "Admin da empresa",
};
export function nivelAprovacao(
  valor: number,
  alcadas: { comprador: number; engenheiro: number },
  excecao: boolean,
): NivelAprovacao {
  if (excecao) return "admin";
  if (valor <= alcadas.comprador) return "comprador";
  if (valor <= alcadas.engenheiro) return "engenheiro";
  return "admin";
}

// ───────────── requisições → itens do pedido ─────────────

export interface ItemRequisicao {
  id: string; // sup_demanda_itens.id
  empreendimento_id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  especificacao?: string;
  insumo_codigo?: string;
  codigo_sequencia?: string;
  data_necessaria?: string | null;
  tipo_linha?: TipoLinha;
}
export interface ItemConsolidado {
  empreendimento_id: string;
  tipo_linha: TipoLinha;
  descricao: string;
  unidade: string;
  quantidade: number;
  especificacao: string;
  insumo_codigo: string;
  codigo_sequencia: string;
  data_necessaria: string | null;
  origens: string[];
}

const chaveTexto = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// Itens iguais (mesma obra, tipo, insumo ou descrição, e unidade) somam as quantidades; a data
// necessária fica a mais cedo. Obras diferentes não se juntam (a OC e o contrato são por obra).
export function consolidarItens(itens: ItemRequisicao[]): ItemConsolidado[] {
  const m = new Map<string, ItemConsolidado>();
  for (const i of itens) {
    const tipo = i.tipo_linha ?? "material";
    const k = [
      i.empreendimento_id,
      tipo,
      i.insumo_codigo?.trim() || chaveTexto(i.descricao),
      chaveTexto(i.unidade),
    ].join("|");
    const c = m.get(k);
    if (c) {
      c.quantidade = r4(c.quantidade + i.quantidade);
      c.origens.push(i.id);
      if (i.data_necessaria && (!c.data_necessaria || i.data_necessaria < c.data_necessaria))
        c.data_necessaria = i.data_necessaria;
      if (i.especificacao && !c.especificacao.includes(i.especificacao))
        c.especificacao = [c.especificacao, i.especificacao].filter(Boolean).join(" / ");
    } else
      m.set(k, {
        empreendimento_id: i.empreendimento_id,
        tipo_linha: tipo,
        descricao: i.descricao.trim(),
        unidade: i.unidade.trim(),
        quantidade: r4(i.quantidade),
        especificacao: i.especificacao?.trim() ?? "",
        insumo_codigo: i.insumo_codigo?.trim() ?? "",
        codigo_sequencia: i.codigo_sequencia ?? "",
        data_necessaria: i.data_necessaria ?? null,
        origens: [i.id],
      });
  }
  return [...m.values()];
}

// Mão de obra pela descrição (para sugerir o tipo da linha).
export const pareceMaoDeObra = (descricao: string) =>
  /\b(m[aã]o de obra|servi[cç]o|execu[cç][aã]o|assentamento|instala[cç][aã]o|aplica[cç][aã]o|empreitada|montagem)\b/i.test(
    descricao,
  );

// ───────────── documento (CPF/CNPJ), igual ao banco ─────────────

export function documentoValido(doc: string): boolean {
  const d = doc.replace(/\D/g, "");
  if (!/^(\d{11}|\d{14})$/.test(d) || /^(\d)\1*$/.test(d)) return false;
  const n = [...d].map(Number);
  if (d.length === 11) {
    const dv = (k: number) => {
      let s = 0;
      for (let i = 0; i < k; i++) s += n[i]! * (k + 1 - i);
      const r = (s * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return dv(9) === n[9] && dv(10) === n[10];
  }
  const dv = (pesos: number[]) => {
    const s = pesos.reduce((a, p, i) => a + p * n[i]!, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return (
    dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[12] &&
    dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[13]
  );
}

export const formatarDocumento = (doc: string | null | undefined) => {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return doc ?? "";
};

// ───────────── preço de referência (orçamento vigente) ─────────────

export interface ItemOrcamentoReferencia {
  id: string;
  empreendimento_id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  custo_unitario: number;
  codigo_sequencia: string;
}

// Item do orçamento vigente da mesma obra que corresponde à linha do pedido: pelo código do insumo,
// pela descrição igual ou (mão de obra) pelo serviço do sequenciamento com a mesma unidade.
export function itemDeReferencia(
  linha: Pick<
    ItemConsolidado,
    | "empreendimento_id"
    | "insumo_codigo"
    | "descricao"
    | "unidade"
    | "codigo_sequencia"
    | "tipo_linha"
  >,
  orcamento: ItemOrcamentoReferencia[],
): ItemOrcamentoReferencia | null {
  const da = orcamento.filter((o) => o.empreendimento_id === linha.empreendimento_id);
  const un = chaveTexto(linha.unidade);
  return (
    (linha.insumo_codigo && da.find((o) => o.codigo && o.codigo === linha.insumo_codigo)) ||
    da.find((o) => chaveTexto(o.descricao) === chaveTexto(linha.descricao)) ||
    (linha.tipo_linha === "mao_de_obra" && linha.codigo_sequencia
      ? da.find(
          (o) => o.codigo_sequencia === linha.codigo_sequencia && chaveTexto(o.unidade) === un,
        )
      : undefined) ||
    null
  );
}
