// Importar planilha orçamentária (XLSX ou CSV): acha o cabeçalho, mapeia as colunas, monta a
// hierarquia pela numeração do item (1 = etapa, 1.1 = subetapa, 1.1.1 = item), separa as linhas de
// total (usadas só para conferir) e casa os códigos SINAPI com a referência escolhida. Só lógica.
import { lerNumero, normalizar, sugerirAtividade, type Celula } from "./importar-cronograma";
import { calcularOrcamento, type Fonte, type ItemOrcamento } from "./orcamento";
import { centavos, dividir, paraInteiro } from "./moeda";

export type CampoOrc =
  | "item"
  | "codigo"
  | "fonte"
  | "descricao"
  | "unidade"
  | "quantidade"
  | "custo"
  | "precoBdi"
  | "total";

export const CAMPOS_ORC: { campo: CampoOrc; rotulo: string; obrigatorio: boolean; re: RegExp }[] = [
  { campo: "item", rotulo: "Item", obrigatorio: false, re: /^(item|n|no|numero|n item|ordem)$/ },
  {
    campo: "codigo",
    rotulo: "Código",
    obrigatorio: false,
    re: /^(codigo|cod|codigo sinapi|composicao|referencia)$/,
  },
  {
    campo: "fonte",
    rotulo: "Fonte / Banco",
    obrigatorio: false,
    re: /^(fonte|banco|base|origem|tabela)$/,
  },
  {
    campo: "descricao",
    rotulo: "Descrição",
    obrigatorio: true,
    re: /^(descricao|discriminacao|servico|descricao do servico|especificacao)( dos servicos)?$/,
  },
  { campo: "unidade", rotulo: "Unidade", obrigatorio: false, re: /^(unidade|und|un|unid)$/ },
  {
    campo: "quantidade",
    rotulo: "Quantidade",
    obrigatorio: true,
    re: /^(quantidade|qtd|qtde|quant)$/,
  },
  {
    campo: "custo",
    rotulo: "Custo unitário",
    obrigatorio: false,
    re: /^(custo unitario|custo unit|valor unitario|preco unitario|custo|unitario|valor unit)( sem bdi| s bdi)?( r)?$/,
  },
  {
    campo: "precoBdi",
    rotulo: "Preço com BDI",
    obrigatorio: false,
    re: /^(preco|valor|custo)( unitario| unit)? (com|c) bdi( r)?$/,
  },
  {
    campo: "total",
    rotulo: "Total",
    obrigatorio: false,
    re: /^(total|preco total|valor total|custo total|total com bdi|total c bdi|subtotal)( r)?$/,
  },
];

export type MapaOrc = Record<CampoOrc, number | null>;

const limpar = (c: Celula | undefined) =>
  normalizar(c instanceof Date ? "" : String(c ?? ""))
    .replace(/\b(r|rs)\b/g, "r")
    .replace(/\s+/g, " ")
    .trim();

// Linha de cabeçalho: a primeira (até a 40ª) com descrição e pelo menos mais duas colunas conhecidas.
export function encontrarCabecalhoOrc(dados: Celula[][]): number {
  for (let i = 0; i < Math.min(dados.length, 40); i++) {
    const m = sugerirMapaOrc((dados[i] ?? []).map((c) => String(c ?? "")));
    const achados = Object.values(m).filter((v) => v !== null).length;
    if (m.descricao !== null && achados >= 3) return i;
  }
  return -1;
}

export function sugerirMapaOrc(cabecalho: string[]): MapaOrc {
  const norm = cabecalho.map((c) => limpar(c));
  const usadas = new Set<number>();
  const mapa = {} as MapaOrc;
  // primeiro o "preço com BDI" (senão "preço" cairia no custo)
  const ordem: CampoOrc[] = [
    "precoBdi",
    "item",
    "codigo",
    "fonte",
    "descricao",
    "unidade",
    "quantidade",
    "custo",
    "total",
  ];
  for (const campo of ordem) {
    const re = CAMPOS_ORC.find((c) => c.campo === campo)!.re;
    const i = norm.findIndex((c, k) => !usadas.has(k) && c && re.test(c));
    mapa[campo] = i >= 0 ? i : null;
    if (i >= 0) usadas.add(i);
  }
  return mapa;
}

export const faltandoOrc = (m: MapaOrc) =>
  CAMPOS_ORC.filter((c) => c.obrigatorio && m[c.campo] === null).map((c) => c.rotulo);

// ───────────── valores ─────────────

export function lerFonte(v: string, codigo: string): Fonte {
  const n = normalizar(v);
  if (n.includes("sinapi")) return "SINAPI";
  if (/cotac|mercado|orcament/.test(n)) return "COTACAO";
  if (n) return "PROPRIO";
  return codigo && /^\d{3,7}$/.test(codigo) ? "SINAPI" : "PROPRIO";
}

// "1", "1.2", "01.02.003", 1.2 (número do Excel) → "1.2.3"; vazio/inválido = null.
export function lerNumeroItem(v: Celula | undefined): string | null {
  if (v === null || v === undefined || v instanceof Date || typeof v === "boolean") return null;
  const s = String(v).trim().replace(/\.$/, "");
  if (!/^\d+(\.\d+)*$/.test(s)) return null;
  return s
    .split(".")
    .map((p) => String(Number(p)))
    .join(".");
}

const textoDe = (v: Celula | undefined) =>
  v === null || v === undefined ? "" : v instanceof Date ? "" : String(v).trim();

const valorDe = (v: Celula | undefined): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? Number.NaN : n;
};

// ───────────── linhas ─────────────

export interface LinhaOrc {
  linha: number; // no arquivo (1 = primeira)
  numero: string | null; // como veio (normalizado)
  tipo: "etapa" | "item";
  fonte: Fonte;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: number | null;
  custo: number | null; // custo unitário da planilha (sem BDI)
  precoBdi: number | null;
  total: number | null;
  erros: string[];
  avisos: string[];
}

export interface TotalPlanilha {
  linha: number;
  rotulo: string;
  valor: number | null;
  geral: boolean;
}

export interface Lida {
  linhas: LinhaOrc[];
  totais: TotalPlanilha[];
  vazias: number;
}

const EH_TOTAL = /^(sub ?total|total)\b/;

// Excel guarda "1.10" como o número 1.1: se o item numérico "voltou" dentro da mesma etapa,
// tenta com o zero do fim (1.1 depois de 1.9 = 1.10).
function corrigirZeroFinal(
  numero: string,
  bruto: Celula | undefined,
  ultimoFilho: Map<string, number>,
) {
  if (typeof bruto !== "number" || !numero.includes(".")) return numero;
  const partes = numero.split(".");
  const pai = partes.slice(0, -1).join(".");
  const k = Number(partes.at(-1));
  const ultimo = ultimoFilho.get(pai) ?? 0;
  if (k <= ultimo && k * 10 === ultimo + 1) return `${pai}.${k * 10}`;
  return numero;
}

export function lerLinhasOrc(dados: Celula[][], cabecalho: number, mapa: MapaOrc): Lida {
  const linhas: LinhaOrc[] = [];
  const totais: TotalPlanilha[] = [];
  let vazias = 0;
  const ultimoFilho = new Map<string, number>();
  const col = (l: Celula[], c: CampoOrc) => (mapa[c] === null ? undefined : l[mapa[c]!]);
  for (let i = cabecalho + 1; i < dados.length; i++) {
    const l = dados[i] ?? [];
    const descricao = textoDe(col(l, "descricao"));
    const textoLinha = normalizar(l.map((c) => textoDe(c)).join(" "));
    if (!textoLinha.trim()) {
      vazias++;
      continue;
    }
    const itemTxt = normalizar(textoDe(col(l, "item")));
    const total = valorDe(col(l, "total"));
    if (
      EH_TOTAL.test(normalizar(descricao)) ||
      EH_TOTAL.test(itemTxt) ||
      (!descricao && /\btotal\b/.test(textoLinha))
    ) {
      totais.push({
        linha: i + 1,
        rotulo: descricao || textoDe(col(l, "item")) || "Total",
        valor: total !== null && !Number.isNaN(total) ? total : null,
        geral: /geral|global|orcamento/.test(textoLinha) || !/sub ?total/.test(textoLinha),
      });
      continue;
    }
    let numero = lerNumeroItem(col(l, "item"));
    if (numero) {
      numero = corrigirZeroFinal(numero, col(l, "item"), ultimoFilho);
      const partes = numero.split(".");
      const pai = partes.slice(0, -1).join(".");
      ultimoFilho.set(pai, Math.max(ultimoFilho.get(pai) ?? 0, Number(partes.at(-1))));
    }
    const codigo = textoDe(col(l, "codigo")).replace(/\.0+$/, "");
    const unidade = textoDe(col(l, "unidade"));
    const quantidade = valorDe(col(l, "quantidade"));
    const custo = valorDe(col(l, "custo"));
    const precoBdi = valorDe(col(l, "precoBdi"));
    const etapa = (quantidade === null || quantidade === 0) && !unidade;
    const erros: string[] = [];
    const avisos: string[] = [];
    if (!descricao) erros.push("Descrição vazia");
    if (!etapa) {
      if (quantidade === null) erros.push("Sem quantidade");
      else if (Number.isNaN(quantidade) || quantidade < 0) erros.push("Quantidade inválida");
      if (custo !== null && (Number.isNaN(custo) || custo < 0))
        erros.push("Custo unitário inválido");
      if (precoBdi !== null && Number.isNaN(precoBdi)) erros.push("Preço com BDI inválido");
    }
    if (col(l, "item") !== undefined && textoDe(col(l, "item")) && !numero)
      avisos.push(`Numeração "${textoDe(col(l, "item"))}" não reconhecida`);
    linhas.push({
      linha: i + 1,
      numero,
      tipo: etapa ? "etapa" : "item",
      fonte: lerFonte(textoDe(col(l, "fonte")), codigo),
      codigo,
      descricao,
      unidade,
      quantidade:
        quantidade === null || Number.isNaN(quantidade) ? null : Math.round(quantidade * 1e7) / 1e7,
      custo: custo === null || Number.isNaN(custo) ? null : custo,
      precoBdi: precoBdi === null || Number.isNaN(precoBdi) ? null : precoBdi,
      total: total === null || Number.isNaN(total) ? null : total,
      erros,
      avisos,
    });
  }
  return { linhas, totais, vazias };
}

// ───────────── SINAPI ─────────────

export interface InfoSinapi {
  custo: number | null;
  descricao: string;
  unidade: string;
}

export interface LinhaPreviaOrc extends LinhaOrc {
  sinapi: InfoSinapi | null; // encontrado na referência
  divergente: boolean; // custo da planilha diferente do SINAPI
}

// Linhas SINAPI: preenche o que está vazio com o SINAPI e marca divergência de custo.
// Código não encontrado: aviso, e a linha entra como fonte PRÓPRIO.
export function casarComSinapi(
  linhas: LinhaOrc[],
  base: Map<string, InfoSinapi>,
): LinhaPreviaOrc[] {
  return linhas.map((l) => {
    if (l.tipo !== "item" || l.fonte !== "SINAPI" || !l.codigo)
      return { ...l, sinapi: null, divergente: false };
    const cod = l.codigo.replace(/^0+(?=\d)/, "");
    const s = base.get(cod) ?? null;
    if (!s)
      return {
        ...l,
        fonte: "PROPRIO",
        sinapi: null,
        divergente: false,
        avisos: [...l.avisos, `Código ${l.codigo} não encontrado no SINAPI: entra como próprio`],
      };
    const descricao = l.descricao || s.descricao;
    return {
      ...l,
      codigo: cod,
      descricao,
      unidade: l.unidade || s.unidade,
      // a descrição veio do SINAPI: o erro de descrição vazia some
      erros: descricao ? l.erros.filter((e) => e !== "Descrição vazia") : l.erros,
      sinapi: s,
      divergente: l.custo !== null && s.custo !== null && centavos(l.custo) !== centavos(s.custo),
    };
  });
}

// ───────────── montar o orçamento ─────────────

export interface ItemNovo extends Omit<ItemOrcamento, "id" | "pai_id"> {
  id: string;
  pai_id: string | null;
}

// Custo unitário final: escolha da pessoa (planilha ou SINAPI); sem custo, deriva do preço com BDI.
export function custoFinal(l: LinhaPreviaOrc, usarSinapi: boolean, bdi: number): number {
  if (usarSinapi && l.sinapi?.custo !== null && l.sinapi?.custo !== undefined)
    return l.sinapi.custo;
  if (l.custo !== null) return l.custo;
  if (l.sinapi?.custo !== null && l.sinapi?.custo !== undefined) return l.sinapi.custo;
  if (l.precoBdi !== null) {
    const fator = 1_000_000n + paraInteiro(bdi, 4);
    return Number(dividir(centavos(l.precoBdi) * 1_000_000n, fator)) / 100;
  }
  return 0;
}

// Hierarquia pela numeração; sem numeração (ou pai inexistente), entra na última etapa aberta.
export function montarItens(
  linhas: LinhaPreviaOrc[],
  opcoes: { usarSinapi: (l: LinhaPreviaOrc) => boolean; bdi: number; novoId: () => string },
): ItemNovo[] {
  const porNumero = new Map<string, ItemNovo>();
  const itens: ItemNovo[] = [];
  const ordemNoPai = new Map<string | null, number>();
  let ultimaEtapa: ItemNovo | null = null;
  for (const l of linhas) {
    if (l.erros.length) continue;
    let pai: ItemNovo | null = null;
    if (l.numero && l.numero.includes("."))
      pai = porNumero.get(l.numero.split(".").slice(0, -1).join(".")) ?? ultimaEtapa;
    else if (!l.numero) pai = l.tipo === "etapa" ? null : ultimaEtapa;
    const paiId = pai?.id ?? null;
    const ordem = (ordemNoPai.get(paiId) ?? 0) + 1;
    ordemNoPai.set(paiId, ordem);
    const novo: ItemNovo = {
      id: opcoes.novoId(),
      pai_id: paiId,
      ordem,
      numero: l.numero ?? "",
      nivel: (pai?.nivel ?? 0) + 1,
      tipo: l.tipo,
      fonte: l.tipo === "etapa" ? "PROPRIO" : l.fonte,
      codigo: l.tipo === "etapa" ? "" : l.codigo,
      descricao: l.descricao,
      unidade: l.tipo === "etapa" ? "" : l.unidade,
      quantidade: l.tipo === "etapa" ? 0 : (l.quantidade ?? 0),
      custo_unitario: l.tipo === "etapa" ? 0 : custoFinal(l, opcoes.usarSinapi(l), opcoes.bdi),
      bdi_percentual: null,
      observacao: "",
      // atividade do sequenciamento sugerida pelo nome (dá para trocar no orçamento)
      // (só nos itens: o nome de uma etapa costuma ser genérico demais)
      codigo_sequencia: l.tipo === "item" ? sugerirAtividade(l.descricao) : "",
      agrupador: "",
    };
    itens.push(novo);
    if (l.numero) porNumero.set(l.numero, novo);
    if (l.tipo === "etapa") ultimaEtapa = novo;
  }
  return itens;
}

// Conferência: total da planilha (linha de "total geral", ou a soma dos totais das etapas de
// primeiro nível) × total calculado com BDI.
export function conferirTotal(lida: Lida, itens: ItemNovo[], bdi: number) {
  const { totais } = calcularOrcamento(itens, bdi);
  const geral = [...lida.totais].reverse().find((t) => t.geral && t.valor !== null);
  const planilha = geral?.valor ?? null;
  const calculado = Number(totais.preco) / 100;
  return {
    planilha,
    calculado,
    custo: Number(totais.custo) / 100,
    diferenca: planilha === null ? null : Number(centavos(calculado) - centavos(planilha)) / 100,
  };
}

export function resumoImportacao(linhas: LinhaPreviaOrc[]) {
  return {
    total: linhas.length,
    etapas: linhas.filter((l) => l.tipo === "etapa" && !l.erros.length).length,
    itens: linhas.filter((l) => l.tipo === "item" && !l.erros.length).length,
    comErro: linhas.filter((l) => l.erros.length).length,
    sinapi: linhas.filter((l) => l.sinapi).length,
    divergentes: linhas.filter((l) => l.divergente && !l.erros.length).length,
    naoEncontrados: linhas.filter((l) => l.avisos.some((a) => a.includes("não encontrado"))).length,
  };
}

export const MODELO_ORCAMENTO_CSV = [
  "Item;Código;Fonte;Descrição;Unidade;Quantidade;Custo unitário;Preço com BDI;Total",
  "1;;;ALVENARIA;;;;;",
  "1.1;103324;SINAPI;ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 9X19X19 CM;M2;850,25;75,89;94,86;80.654,72",
  "1.2;COT-12;COTAÇÃO;Verga pré-moldada;UN;64;42,00;52,50;3.360,00",
  "2;;;REVESTIMENTOS;;;;;",
  "2.1;87292;SINAPI;ARGAMASSA TRAÇO 1:2:8, PREPARO MECÂNICO;M3;12,5;480,12;600,15;7.501,88",
  ";;;TOTAL GERAL;;;;;91.516,60",
].join("\r\n");
