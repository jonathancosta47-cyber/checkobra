// Estado do formulário da proposta (comprador e página pública do fornecedor) e conversão para o
// que o banco grava. Só funções, sem tela.
import { lerNumero } from "@/lib/importar-cronograma";

export interface PrecoForm {
  valor: string;
  quantidade: string;
  marca: string;
  nao_cotou: boolean;
  observacao: string;
  unidade_servico: string;
  escopo_incluso: string;
  escopo_excluso: string;
  encargos_inclusos: boolean | null;
  equipamentos_inclusos: boolean | null;
  material_incluso: boolean | null;
}

export interface PropostaForm {
  data_proposta: string;
  validade: string;
  prazo_dias: string;
  condicao_pagamento: string;
  frete_tipo: "CIF" | "FOB";
  frete_valor: string;
  impostos_inclusos: boolean;
  iss_pct: string;
  icms_pct: string;
  ipi_pct: string;
  desconto: string;
  observacoes: string;
  precos: Record<string, PrecoForm>;
}

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

export function formDaProposta(
  p: Record<string, unknown> | null,
  precos: (Record<string, unknown> & { item_id: string })[],
  itens: { id: string }[],
  hoje: string,
): PropostaForm {
  const porItem = new Map(precos.map((x) => [x.item_id, x]));
  return {
    data_proposta: (p?.["data_proposta"] as string) || hoje,
    validade: (p?.["validade"] as string) || "",
    prazo_dias: txt(p?.["prazo_dias"]),
    condicao_pagamento: (p?.["condicao_pagamento"] as string) ?? "",
    frete_tipo: p?.["frete_tipo"] === "FOB" ? "FOB" : "CIF",
    frete_valor: txt(p?.["frete_valor"] || ""),
    impostos_inclusos: p?.["impostos_inclusos"] !== false,
    iss_pct: txt(p?.["iss_pct"] || ""),
    icms_pct: txt(p?.["icms_pct"] || ""),
    ipi_pct: txt(p?.["ipi_pct"] || ""),
    desconto: txt(p?.["desconto"] || ""),
    observacoes: (p?.["observacoes"] as string) ?? "",
    precos: Object.fromEntries(
      itens.map((i) => {
        const x = porItem.get(i.id);
        return [
          i.id,
          {
            valor: txt(x?.["valor_unitario"]),
            quantidade: txt(x?.["quantidade"]),
            marca: (x?.["marca"] as string) ?? "",
            nao_cotou: !!x?.["nao_cotou"],
            observacao: (x?.["observacao"] as string) ?? "",
            unidade_servico: (x?.["unidade_servico"] as string) ?? "",
            escopo_incluso: (x?.["escopo_incluso"] as string) ?? "",
            escopo_excluso: (x?.["escopo_excluso"] as string) ?? "",
            encargos_inclusos: (x?.["encargos_inclusos"] as boolean | null) ?? null,
            equipamentos_inclusos: (x?.["equipamentos_inclusos"] as boolean | null) ?? null,
            material_incluso: (x?.["material_incluso"] as boolean | null) ?? null,
          },
        ];
      }),
    ),
  };
}

const num = (s: string) => {
  const v = s.trim() ? lerNumero(s.replace(/%$/, "")) : null;
  return v === null || Number.isNaN(v) ? null : v;
};

// Valida e converte. Erro em texto para mostrar; ok com os dados prontos para gravar.
export function lerFormProposta(
  f: PropostaForm,
  itens: { id: string; descricao: string }[],
):
  | { ok: false; erro: string }
  | {
      ok: true;
      proposta: Record<string, string | number | boolean | null>;
      precos: (Record<string, string | number | boolean | null> & {
        item_id: string;
        nao_cotou: boolean;
      })[];
    } {
  const precos = [];
  let algum = false;
  for (const i of itens) {
    const p = f.precos[i.id];
    if (!p) continue;
    const v = num(p.valor);
    const q = num(p.quantidade);
    if (!p.nao_cotou && p.valor.trim() && (v === null || v < 0))
      return { ok: false, erro: `Valor de "${i.descricao}"?` };
    if (p.quantidade.trim() && (q === null || q <= 0))
      return { ok: false, erro: `Quantidade de "${i.descricao}"?` };
    const naoCotou = p.nao_cotou || !p.valor.trim(); // sem valor = não cotou
    if (!naoCotou) algum = true;
    precos.push({
      item_id: i.id,
      valor_unitario: naoCotou ? null : v,
      quantidade: q,
      marca: p.marca.trim(),
      nao_cotou: naoCotou,
      observacao: p.observacao.trim(),
      unidade_servico: p.unidade_servico.trim(),
      escopo_incluso: p.escopo_incluso.trim(),
      escopo_excluso: p.escopo_excluso.trim(),
      encargos_inclusos: p.encargos_inclusos,
      equipamentos_inclusos: p.equipamentos_inclusos,
      material_incluso: p.material_incluso,
    });
  }
  if (!algum) return { ok: false, erro: "Informe o valor unitário de pelo menos um item." };
  const pct = (s: string, nome: string) => {
    const v = num(s) ?? 0;
    return v < 0 || v > 100 ? `${nome} precisa estar entre 0 e 100%` : null;
  };
  for (const [s, nome] of [
    [f.iss_pct, "ISS"],
    [f.icms_pct, "ICMS"],
    [f.ipi_pct, "IPI"],
  ] as const) {
    const e = pct(s, nome);
    if (e) return { ok: false, erro: e };
  }
  const prazo = num(f.prazo_dias);
  if (f.prazo_dias.trim() && (prazo === null || prazo < 0))
    return { ok: false, erro: "Prazo inválido." };
  return {
    ok: true,
    proposta: {
      data_proposta: f.data_proposta || null,
      validade: f.validade || null,
      prazo_dias: prazo === null ? null : Math.round(prazo),
      condicao_pagamento: f.condicao_pagamento.trim(),
      frete_tipo: f.frete_tipo,
      frete_valor: f.frete_tipo === "FOB" ? (num(f.frete_valor) ?? 0) : 0,
      impostos_inclusos: f.impostos_inclusos,
      iss_pct: f.impostos_inclusos ? 0 : (num(f.iss_pct) ?? 0),
      icms_pct: f.impostos_inclusos ? 0 : (num(f.icms_pct) ?? 0),
      ipi_pct: f.impostos_inclusos ? 0 : (num(f.ipi_pct) ?? 0),
      desconto: num(f.desconto) ?? 0,
      observacoes: f.observacoes.trim(),
    },
    precos,
  };
}
