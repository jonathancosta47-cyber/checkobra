// Leitura do relatório SINAPI (Caixa) em XLSX: encontra as abas, a linha de cabeçalho e as colunas
// PELOS NOMES (a Caixa muda o layout de vez em quando), as colunas de cada UF, e lê insumos,
// composições e o analítico. Só lógica: a leitura do arquivo roda num Web Worker e a gravação
// fica em sinapi-store.ts.
import { lerNumero, normalizar, type Celula } from "./importar-cronograma";

export const UFS = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
] as const;
export type Uf = (typeof UFS)[number];
const EH_UF = new Set<string>(UFS);

export const LINK_SINAPI = "https://www.caixa.gov.br/sinapi";

// ───────────── abas ─────────────

export type TipoAba = "insumos" | "composicoes" | "analitico";

export interface Aba {
  nome: string;
  dados: Celula[][];
}

export interface AbaClassificada {
  tipo: TipoAba | null; // null = ignorada
  desonerado: boolean | null; // null = não dá para saber pelo nome (vale a escolha da pessoa)
  motivo?: string; // por que foi ignorada
}

const somenteLetras = (s: string) => normalizar(s).replace(/[^a-z]/g, "");

// Novo formato (2025+): ISD/ICD = insumos sem/com desoneração, CSD/CCD = composições, ISE/CSE = sem
// encargos (ignoradas), "Analítico". Formatos antigos: classifica pelo cabeçalho.
export function classificarAba(aba: Aba): AbaClassificada {
  const n = somenteLetras(aba.nome);
  if (n === "isd") return { tipo: "insumos", desonerado: false };
  if (n === "icd") return { tipo: "insumos", desonerado: true };
  if (n === "csd") return { tipo: "composicoes", desonerado: false };
  if (n === "ccd") return { tipo: "composicoes", desonerado: true };
  if (n === "ise" || n === "cse")
    return { tipo: null, desonerado: null, motivo: "Aba sem encargos sociais (não usada)" };
  if (n.startsWith("analitic")) {
    if (n.includes("custo"))
      return {
        tipo: null,
        desonerado: null,
        motivo: "Analítico com custo (os custos vêm das abas de insumos e composições)",
      };
    return { tipo: "analitico", desonerado: null };
  }
  const linha = encontrarCabecalho(aba.dados);
  if (linha < 0)
    return {
      tipo: null,
      desonerado: null,
      motivo: "Sem linha de cabeçalho com código e descrição",
    };
  const cab = (aba.dados[linha] ?? []).map((c) => normalizar(String(c ?? "")));
  const titulo = aba.dados
    .slice(0, linha)
    .flat()
    .map((c) => normalizar(String(c ?? "")))
    .join(" ");
  const desonerado = /\bnao desonerad|\bsem desonera/.test(titulo)
    ? false
    : /\bdesonerad|\bcom desonera/.test(titulo)
      ? true
      : null;
  if (cab.some((c) => c.includes("coeficiente"))) return { tipo: "analitico", desonerado };
  if (cab.some((c) => c.includes("composicao"))) return { tipo: "composicoes", desonerado };
  if (cab.some((c) => c.includes("insumo")) || cab.some((c) => c.includes("preco")))
    return { tipo: "insumos", desonerado };
  return {
    tipo: null,
    desonerado: null,
    motivo: "Não parece ser de insumos, composições ou analítico",
  };
}

// Primeira linha (até a 60ª) que tem uma célula com "código" e outra com "descrição".
export function encontrarCabecalho(dados: Celula[][]): number {
  for (let i = 0; i < Math.min(dados.length, 60); i++) {
    const cels = (dados[i] ?? []).map((c) => normalizar(String(c ?? "")));
    if (cels.some((c) => /\bcodigo\b|\bcod\b/.test(c)) && cels.some((c) => c.startsWith("descri")))
      return i;
  }
  return -1;
}

// ───────────── colunas ─────────────

export type CampoSinapi =
  | "codigo"
  | "descricao"
  | "unidade"
  | "classe"
  | "origem"
  | "preco"
  | "grupo"
  | "custo"
  | "custoMaoObra"
  | "custoMaterial"
  | "custoEquipamento"
  | "composicao"
  | "tipoItem"
  | "itemCodigo"
  | "coeficiente"
  | "uf";

export const ROTULO_CAMPO: Record<CampoSinapi, string> = {
  codigo: "Código",
  descricao: "Descrição",
  unidade: "Unidade",
  classe: "Classificação",
  origem: "Origem do preço",
  preco: "Preço",
  grupo: "Grupo",
  custo: "Custo",
  custoMaoObra: "Custo mão de obra",
  custoMaterial: "Custo material",
  custoEquipamento: "Custo equipamento",
  composicao: "Código da composição",
  tipoItem: "Tipo do item",
  itemCodigo: "Código do item",
  coeficiente: "Coeficiente",
  uf: "UF",
};

// Regras por campo: o cabeçalho (sem acento e em minúsculas) precisa casar com um dos padrões.
const REGRAS: Record<TipoAba, [CampoSinapi, RegExp][]> = {
  insumos: [
    ["codigo", /^(codigo|cod)( do)?( insumo)?$/],
    ["descricao", /^descricao( do insumo)?$/],
    ["unidade", /^(unidade( de medida)?|und|un)$/],
    ["classe", /^(classificacao|classe|tipo( do insumo)?|categoria)$/],
    ["origem", /^origem( d[oe])?( preco)?$/],
    ["preco", /^(preco|preco mediano|preco unitario|custo)( r)?$/],
    ["uf", /^(uf|estado)$/],
  ],
  composicoes: [
    ["codigo", /^(codigo|cod)( da)?( composicao)?$/],
    ["descricao", /^descricao( da composicao)?$/],
    ["unidade", /^(unidade( de medida)?|und|un)$/],
    ["grupo", /^(grupo|classe|descricao da classe|tipo|descricao do tipo 1)$/],
    ["custo", /^(custo|custo total|custo unitario)( r)?$/],
    ["custoMaoObra", /^custo (de )?mao de obra( r)?$/],
    ["custoMaterial", /^custo (de )?materia(l|is)( r)?$/],
    ["custoEquipamento", /^custo (de )?equipamentos?( r)?$/],
    ["uf", /^(uf|estado)$/],
  ],
  analitico: [
    ["composicao", /^(codigo|cod)( da)? composicao$/],
    ["tipoItem", /^tipo( do)? item$/],
    ["itemCodigo", /^(codigo|cod)( do)? item$/],
    ["descricao", /^descricao( do item)?$/],
    ["unidade", /^(unidade|und|un)$/],
    ["coeficiente", /^(coeficiente|coef|quantidade)$/],
  ],
};

const OBRIGATORIOS: Record<TipoAba, CampoSinapi[]> = {
  insumos: ["codigo", "descricao"],
  composicoes: ["codigo", "descricao"],
  analitico: ["composicao", "itemCodigo", "coeficiente"],
};

export interface MapaSinapi {
  tipo: TipoAba;
  linhaCabecalho: number; // índice (0 = primeira linha)
  colunas: Partial<Record<CampoSinapi, number>>;
  cabecalhos: Partial<Record<CampoSinapi, string>>; // texto original, para conferir
  ufs: Partial<Record<Uf, number>>; // coluna de valor de cada UF (formato com UF em colunas)
  faltando: string[]; // campos obrigatórios não encontrados
}

const limpar = (c: Celula | undefined) =>
  normalizar(String(c ?? ""))
    .replace(/\b(r|rs)\b/g, "r")
    .replace(/\s+/g, " ")
    .trim();

export function detectarMapa(dados: Celula[][], tipo: TipoAba): MapaSinapi {
  const linhaCabecalho = encontrarCabecalho(dados);
  const cab = linhaCabecalho >= 0 ? (dados[linhaCabecalho] ?? []) : [];
  // UF em colunas: célula com a sigla exata na linha do cabeçalho ou até 4 linhas acima
  // (no formato novo a UF fica numa célula mesclada sobre "Custo" e "%AS": vale a coluna da esquerda)
  const ufs: Partial<Record<Uf, number>> = {};
  for (let d = 0; d <= 4 && linhaCabecalho - d >= 0; d++)
    (dados[linhaCabecalho - d] ?? []).forEach((c, i) => {
      const s = String(c ?? "")
        .trim()
        .toUpperCase();
      if (EH_UF.has(s) && ufs[s as Uf] === undefined) ufs[s as Uf] = i;
    });
  const primeiraUf = Math.min(...Object.values(ufs), Number.POSITIVE_INFINITY);

  const colunas: Partial<Record<CampoSinapi, number>> = {};
  const cabecalhos: Partial<Record<CampoSinapi, string>> = {};
  for (const [campo, re] of REGRAS[tipo]) {
    const i = cab.findIndex(
      (c, k) => k < primeiraUf && !Object.values(colunas).includes(k) && re.test(limpar(c)),
    );
    if (i >= 0) {
      colunas[campo] = i;
      cabecalhos[campo] = String(cab[i] ?? "").trim();
    }
  }
  // com UF em colunas, o preço/custo de cada UF substitui a coluna única
  const temUfs = Object.keys(ufs).length > 0;
  const faltando = OBRIGATORIOS[tipo]
    .concat(tipo === "analitico" || temUfs ? [] : [tipo === "insumos" ? "preco" : "custo"])
    .filter((c) => colunas[c] === undefined)
    .map((c) => ROTULO_CAMPO[c]);
  if (linhaCabecalho < 0) faltando.unshift("Linha de cabeçalho");
  return { tipo, linhaCabecalho, colunas, cabecalhos, ufs, faltando };
}

// ───────────── valores ─────────────

// Código do SINAPI: só dígitos (sem zeros à esquerda, para casar insumos, composições e analítico).
export function lerCodigo(v: Celula | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = typeof v === "number" ? String(Math.trunc(v)) : String(v).trim().replace(/\.0+$/, "");
  if (!/^\d{1,12}$/.test(s)) return null;
  return s.replace(/^0+(?=\d)/, "");
}

const arredondar = (n: number, casas: number) => {
  const f = 10 ** casas;
  return Math.round((n + Number.EPSILON * Math.sign(n)) * f) / f;
};
export function lerValor(v: Celula | undefined, casas = 2): number | null {
  if (v === undefined) return null;
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? null : arredondar(n, casas);
}

const textoDe = (v: Celula | undefined) => (v === null || v === undefined ? "" : String(v).trim());

export interface LinhaIgnorada {
  aba: string;
  linha: number; // como no Excel (1 = primeira)
  motivo: string;
}

// Linha sem código: título de seção, total, observação ou vazia.
function motivoSemCodigo(l: Celula[]): string | null {
  const texto = l.map(textoDe).filter(Boolean).join(" ");
  if (!texto) return null; // vazia: nem conta
  if (/\btotal\b|\bsubtotal\b/i.test(normalizar(texto))) return "Linha de total";
  return "Linha de título ou seção (sem código)";
}

// ───────────── insumos e composições ─────────────

export interface InsumoSinapi {
  codigo: string;
  descricao: string;
  unidade: string;
  classe: string;
  origem_preco: string;
  preco: number | null;
}

export interface ComposicaoSinapi {
  codigo: string;
  descricao: string;
  unidade: string;
  grupo: string;
  custo_total: number | null;
  custo_mao_obra: number | null;
  custo_material: number | null;
  custo_equipamento: number | null;
}

interface Lidos<T> {
  porUf: Partial<Record<Uf, T[]>>;
  ignoradas: LinhaIgnorada[];
}

// Lê linhas de insumos ou composições para as UF escolhidas. Sem UF em colunas, o arquivo é de uma
// UF só: vale a coluna "UF" (se houver, filtra) ou a primeira UF escolhida.
function lerLinhas<T>(
  aba: string,
  dados: Celula[][],
  mapa: MapaSinapi,
  ufsEscolhidas: Uf[],
  montar: (l: Celula[], valor: (col: number | undefined) => number | null, codigo: string) => T,
  campoValor: "preco" | "custo",
): Lidos<T> {
  const porUf: Partial<Record<Uf, T[]>> = {};
  const ignoradas: LinhaIgnorada[] = [];
  const colunasUf = Object.keys(mapa.ufs).length > 0;
  const ufsDoArquivo = colunasUf
    ? ufsEscolhidas.filter((u) => mapa.ufs[u] !== undefined)
    : ufsEscolhidas;
  for (const u of ufsDoArquivo) porUf[u] = [];
  for (let i = mapa.linhaCabecalho + 1; i < dados.length; i++) {
    const l = dados[i] ?? [];
    const codigo = lerCodigo(l[mapa.colunas.codigo!]);
    if (!codigo) {
      const motivo = motivoSemCodigo(l);
      if (motivo) ignoradas.push({ aba, linha: i + 1, motivo });
      continue;
    }
    if (!textoDe(l[mapa.colunas.descricao!])) {
      ignoradas.push({ aba, linha: i + 1, motivo: "Sem descrição" });
      continue;
    }
    if (colunasUf) {
      for (const u of ufsDoArquivo)
        porUf[u]!.push(montar(l, (col) => lerValor(l[col ?? mapa.ufs[u]!]), codigo));
    } else {
      const ufLinha =
        mapa.colunas.uf !== undefined ? textoDe(l[mapa.colunas.uf]).toUpperCase() : "";
      const destino = (ufLinha && EH_UF.has(ufLinha) ? ufLinha : ufsDoArquivo[0]) as Uf | undefined;
      if (!destino || !porUf[destino]) continue; // outra UF: não escolhida
      porUf[destino]!.push(
        montar(l, (col) => lerValor(l[col ?? mapa.colunas[campoValor]!]), codigo),
      );
    }
  }
  return { porUf, ignoradas };
}

export function lerInsumos(aba: string, dados: Celula[][], mapa: MapaSinapi, ufs: Uf[]) {
  const c = mapa.colunas;
  return lerLinhas<InsumoSinapi>(
    aba,
    dados,
    mapa,
    ufs,
    (l, valor, codigo) => ({
      codigo,
      descricao: textoDe(l[c.descricao!]),
      unidade: textoDe(l[c.unidade!]),
      classe: textoDe(l[c.classe!]),
      origem_preco: textoDe(l[c.origem!]),
      preco: valor(undefined),
    }),
    "preco",
  );
}

export function lerComposicoes(aba: string, dados: Celula[][], mapa: MapaSinapi, ufs: Uf[]) {
  const c = mapa.colunas;
  const opcional = (l: Celula[], col: number | undefined) =>
    col === undefined ? null : lerValor(l[col]);
  return lerLinhas<ComposicaoSinapi>(
    aba,
    dados,
    mapa,
    ufs,
    (l, valor, codigo) => ({
      codigo,
      descricao: textoDe(l[c.descricao!]),
      unidade: textoDe(l[c.unidade!]),
      grupo: textoDe(l[c.grupo!]),
      custo_total: valor(undefined),
      custo_mao_obra: opcional(l, c.custoMaoObra),
      custo_material: opcional(l, c.custoMaterial),
      custo_equipamento: opcional(l, c.custoEquipamento),
    }),
    "custo",
  );
}

// ───────────── analítico ─────────────

export interface ItemAnalitico {
  composicao_codigo: string;
  tipo: "insumo" | "composicao";
  item_codigo: string;
  coeficiente: number;
}

// Cada linha: composição, tipo do item (INSUMO / COMPOSICAO), código do item e coeficiente.
// Linha sem tipo do item = a própria composição (cabeçalho do bloco): só define a composição atual.
export function lerAnalitico(aba: string, dados: Celula[][], mapa: MapaSinapi) {
  const c = mapa.colunas;
  const itens: ItemAnalitico[] = [];
  const ignoradas: LinhaIgnorada[] = [];
  let atual: string | null = null;
  for (let i = mapa.linhaCabecalho + 1; i < dados.length; i++) {
    const l = dados[i] ?? [];
    const comp = lerCodigo(l[c.composicao!]) ?? atual;
    const tipoTxt = c.tipoItem !== undefined ? normalizar(textoDe(l[c.tipoItem])) : "";
    const item = lerCodigo(l[c.itemCodigo!]);
    if (!tipoTxt && !item) {
      if (lerCodigo(l[c.composicao!])) atual = lerCodigo(l[c.composicao!]);
      else {
        const motivo = motivoSemCodigo(l);
        if (motivo) ignoradas.push({ aba, linha: i + 1, motivo });
      }
      continue;
    }
    if (lerCodigo(l[c.composicao!])) atual = lerCodigo(l[c.composicao!]);
    if (!comp || !item) {
      ignoradas.push({ aba, linha: i + 1, motivo: "Sem código da composição ou do item" });
      continue;
    }
    const tipo = tipoTxt.startsWith("comp")
      ? "composicao"
      : tipoTxt.startsWith("insumo") || !tipoTxt
        ? "insumo"
        : null;
    if (!tipo) {
      ignoradas.push({
        aba,
        linha: i + 1,
        motivo: `Tipo do item desconhecido (${textoDe(l[c.tipoItem!])})`,
      });
      continue;
    }
    const coef = lerValor(l[c.coeficiente!], 7);
    if (coef === null) {
      ignoradas.push({ aba, linha: i + 1, motivo: "Coeficiente inválido" });
      continue;
    }
    itens.push({ composicao_codigo: comp, tipo, item_codigo: item, coeficiente: coef });
  }
  return { itens, ignoradas };
}

// ───────────── o arquivo inteiro ─────────────

export interface ResumoAba {
  nome: string;
  tipo: TipoAba | null;
  desonerado: boolean | null;
  motivo?: string;
  mapa?: MapaSinapi;
  exemplo?: string[]; // primeira linha de dados, para conferir
}

export interface ReferenciaLida {
  uf: Uf;
  insumos: InsumoSinapi[];
  composicoes: ComposicaoSinapi[];
  itens: (ItemAnalitico & { custo_unitario: number | null })[];
}

export interface ResultadoSinapi {
  abas: ResumoAba[];
  referencias: ReferenciaLida[];
  ignoradas: LinhaIgnorada[];
  avisos: string[];
}

// Junta tudo para as UF e o regime escolhidos. Abas do outro regime (ex.: ICD quando a pessoa
// escolheu não desonerado) são puladas; o analítico vale para todas as UF, com o custo unitário
// tirado dos insumos/composições da mesma UF.
export function lerArquivoSinapi(
  abas: Aba[],
  escolha: { ufs: Uf[]; desonerado: boolean },
): ResultadoSinapi {
  const resumo: ResumoAba[] = [];
  const ignoradas: LinhaIgnorada[] = [];
  const avisos: string[] = [];
  const insumos: Partial<Record<Uf, InsumoSinapi[]>> = {};
  const composicoes: Partial<Record<Uf, ComposicaoSinapi[]>> = {};
  let analitico: ItemAnalitico[] = [];

  for (const aba of abas) {
    const cl = classificarAba(aba);
    if (!cl.tipo) {
      resumo.push({
        nome: aba.nome,
        tipo: null,
        desonerado: null,
        motivo: cl.motivo ?? "Ignorada",
      });
      continue;
    }
    if (cl.desonerado !== null && cl.desonerado !== escolha.desonerado) {
      resumo.push({
        nome: aba.nome,
        tipo: cl.tipo,
        desonerado: cl.desonerado,
        motivo: cl.desonerado
          ? "Desonerado (você escolheu não desonerado)"
          : "Não desonerado (você escolheu desonerado)",
      });
      continue;
    }
    const mapa = detectarMapa(aba.dados, cl.tipo);
    const exemploLinha = aba.dados
      .slice(mapa.linhaCabecalho + 1)
      .find((l) =>
        lerCodigo(l[mapa.colunas[cl.tipo === "analitico" ? "composicao" : "codigo"] ?? -1]),
      );
    const exemplo = exemploLinha
      ? Object.values(mapa.colunas).map((i) => textoDe(exemploLinha[i]))
      : [];
    resumo.push({ nome: aba.nome, tipo: cl.tipo, desonerado: cl.desonerado, mapa, exemplo });
    if (mapa.faltando.length) {
      avisos.push(`Aba "${aba.nome}": não achei ${mapa.faltando.join(", ")}. A aba foi ignorada.`);
      continue;
    }
    if (cl.tipo === "analitico") {
      const r = lerAnalitico(aba.nome, aba.dados, mapa);
      analitico = analitico.concat(r.itens);
      ignoradas.push(...r.ignoradas);
      continue;
    }
    const semUf = escolha.ufs.filter(
      (u) => Object.keys(mapa.ufs).length && mapa.ufs[u] === undefined,
    );
    if (semUf.length)
      avisos.push(`Aba "${aba.nome}": o arquivo não tem as UF ${semUf.join(", ")}.`);
    const r =
      cl.tipo === "insumos"
        ? lerInsumos(aba.nome, aba.dados, mapa, escolha.ufs)
        : lerComposicoes(aba.nome, aba.dados, mapa, escolha.ufs);
    ignoradas.push(...r.ignoradas);
    const destino = (cl.tipo === "insumos" ? insumos : composicoes) as Partial<
      Record<Uf, unknown[]>
    >;
    for (const [u, lista] of Object.entries(r.porUf) as [Uf, unknown[]][])
      destino[u] = [...(destino[u] ?? []), ...lista];
  }

  const referencias: ReferenciaLida[] = escolha.ufs
    .filter((u) => insumos[u]?.length || composicoes[u]?.length)
    .map((uf) => {
      const precoInsumo = new Map((insumos[uf] ?? []).map((i) => [i.codigo, i.preco]));
      const custoComp = new Map((composicoes[uf] ?? []).map((c) => [c.codigo, c.custo_total]));
      return {
        uf,
        insumos: dedup(insumos[uf] ?? []),
        composicoes: dedup(composicoes[uf] ?? []),
        itens: analitico.map((it) => ({
          ...it,
          custo_unitario:
            (it.tipo === "insumo"
              ? precoInsumo.get(it.item_codigo)
              : custoComp.get(it.item_codigo)) ?? null,
        })),
      };
    });
  if (!referencias.length)
    avisos.push("Nenhum insumo ou composição encontrado para as UF escolhidas.");
  return { abas: resumo, referencias, ignoradas, avisos };
}

// o mesmo código duas vezes na mesma referência: fica a última linha
function dedup<T extends { codigo: string }>(lista: T[]): T[] {
  return [...new Map(lista.map((x) => [x.codigo, x])).values()];
}

// Divide em lotes (no máximo 1000 linhas por envio).
export function lotes<T>(lista: T[], tamanho = 1000): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) r.push(lista.slice(i, i + tamanho));
  return r;
}

// "AAAA-MM" → "AAAA-MM-01"
export const mesParaData = (mes: string) => (/^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : null);
export const rotuloReferencia = (r: { mes_referencia: string; uf: string; desonerado: boolean }) =>
  `${r.mes_referencia.slice(5, 7)}/${r.mes_referencia.slice(0, 4)} · ${r.uf} · ${r.desonerado ? "desonerado" : "não desonerado"}`;
