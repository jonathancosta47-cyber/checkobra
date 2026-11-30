// Importar lista de insumos da empresa (XLSX ou CSV): acha o cabeçalho pelos nomes, mapeia as
// colunas, lê números brasileiros, aponta erros por linha e monta o que adicionar ou atualizar
// (modo "adicionar" ou "atualizar preços pelo código"). Só lógica.
import { lerData, lerNumero, normalizar, type Celula } from "./importar-cronograma";
import type { Categoria } from "./composicoes";

export type CampoIns =
  "codigo" | "descricao" | "unidade" | "categoria" | "preco" | "data" | "observacao";

export const CAMPOS_INS: { campo: CampoIns; rotulo: string; obrigatorio: boolean; re: RegExp }[] = [
  {
    campo: "codigo",
    rotulo: "Código",
    obrigatorio: true,
    re: /^(codigo|cod|referencia|ref|sku)( do insumo)?$/,
  },
  {
    campo: "descricao",
    rotulo: "Descrição",
    obrigatorio: true,
    re: /^(descricao|insumo|material|nome|especificacao|descricao do insumo)$/,
  },
  { campo: "unidade", rotulo: "Unidade", obrigatorio: false, re: /^(unidade|und|un|unid|um)$/ },
  { campo: "categoria", rotulo: "Tipo", obrigatorio: false, re: /^(tipo|categoria|classe|grupo)$/ },
  {
    campo: "preco",
    rotulo: "Preço",
    obrigatorio: false,
    re: /^(preco|preco unitario|valor|valor unitario|custo|custo unitario)( r)?$/,
  },
  {
    campo: "data",
    rotulo: "Data do preço",
    obrigatorio: false,
    re: /^(data|data do preco|data base|vigencia)$/,
  },
  {
    campo: "observacao",
    rotulo: "Fornecedor / observação",
    obrigatorio: false,
    re: /^(fornecedor|observacao|obs|observacoes|marca)( e)?( observacao| fornecedor| obs)?$/,
  },
];

export type MapaIns = Record<CampoIns, number | null>;

const limpar = (c: Celula | undefined) =>
  normalizar(c instanceof Date ? "" : String(c ?? ""))
    .replace(/\b(r|rs)\b/g, "r")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function sugerirMapaIns(cabecalho: string[]): MapaIns {
  const norm = cabecalho.map((c) => limpar(c));
  const usadas = new Set<number>();
  const mapa = {} as MapaIns;
  for (const { campo, re } of CAMPOS_INS) {
    const i = norm.findIndex((c, k) => !usadas.has(k) && c && re.test(c));
    mapa[campo] = i >= 0 ? i : null;
    if (i >= 0) usadas.add(i);
  }
  return mapa;
}

// Cabeçalho: a primeira linha (até a 30ª) com código e descrição.
export function encontrarCabecalhoIns(dados: Celula[][]): number {
  for (let i = 0; i < Math.min(dados.length, 30); i++) {
    const m = sugerirMapaIns((dados[i] ?? []).map((c) => String(c ?? "")));
    if (m.codigo !== null && m.descricao !== null) return i;
  }
  return -1;
}

export const faltandoIns = (m: MapaIns) =>
  CAMPOS_INS.filter((c) => c.obrigatorio && m[c.campo] === null).map((c) => c.rotulo);

export function lerCategoria(v: string): Categoria {
  const n = normalizar(v);
  if (/mao de obra|^mo$|pessoal/.test(n)) return "mao_de_obra";
  if (/equipament|maquina|locacao/.test(n)) return "equipamento";
  if (/servic|empreitad|terceir/.test(n)) return "servico";
  return "material";
}

export interface LinhaIns {
  linha: number; // da planilha (1 = primeira)
  codigo: string;
  descricao: string;
  unidade: string;
  categoria: Categoria;
  preco: number | null;
  data: string | null;
  observacao: string;
  erros: string[];
}

const texto = (c: Celula | undefined) =>
  c === null || c === undefined ? "" : c instanceof Date ? "" : String(c).trim();

export function lerLinhasIns(dados: Celula[][], cabecalho: number, mapa: MapaIns): LinhaIns[] {
  const r: LinhaIns[] = [];
  const vistos = new Map<string, number>();
  const col = (linha: Celula[], c: CampoIns) => (mapa[c] === null ? undefined : linha[mapa[c]!]);
  for (let i = cabecalho + 1; i < dados.length; i++) {
    const l = dados[i] ?? [];
    const codigo = texto(col(l, "codigo"));
    const descricao = texto(col(l, "descricao"));
    if (!codigo && !descricao) continue; // linha vazia
    const erros: string[] = [];
    if (!codigo) erros.push("sem código");
    if (!descricao) erros.push("sem descrição");
    const precoBruto = col(l, "preco");
    const preco =
      precoBruto === undefined || texto(precoBruto) === "" ? null : lerNumero(precoBruto ?? null);
    if (
      precoBruto !== undefined &&
      texto(precoBruto) !== "" &&
      (preco === null || Number.isNaN(preco) || preco < 0)
    )
      erros.push("preço inválido");
    const dataBruta = col(l, "data");
    const data =
      dataBruta === undefined || (texto(dataBruta) === "" && !(dataBruta instanceof Date))
        ? null
        : lerData(dataBruta ?? null);
    if (dataBruta !== undefined && (texto(dataBruta) !== "" || dataBruta instanceof Date) && !data)
      erros.push("data inválida");
    const chave = codigo.toUpperCase();
    if (codigo && vistos.has(chave)) erros.push(`código repetido (linha ${vistos.get(chave)})`);
    if (codigo) vistos.set(chave, i + 1);
    r.push({
      linha: i + 1,
      codigo,
      descricao,
      unidade: texto(col(l, "unidade")),
      categoria: lerCategoria(texto(col(l, "categoria"))),
      preco: preco === null || Number.isNaN(preco) ? null : Math.round(preco * 100) / 100,
      data,
      observacao: texto(col(l, "observacao")),
      erros,
    });
  }
  return r;
}

export type ModoIns = "adicionar" | "atualizar";

// O que fazer com cada linha válida, comparando com os códigos que a empresa já tem.
//  adicionar: códigos novos entram; os que já existem são ignorados (aviso).
//  atualizar: códigos existentes têm preço (e data) atualizados; os novos também entram.
export function planoIns(
  linhas: LinhaIns[],
  existentes: { id: string; codigo: string }[],
  modo: ModoIns,
) {
  const porCodigo = new Map(existentes.map((e) => [e.codigo.trim().toUpperCase(), e.id]));
  const validas = linhas.filter((l) => !l.erros.length);
  const novas = validas.filter((l) => !porCodigo.has(l.codigo.toUpperCase()));
  const repetidas = validas.filter((l) => porCodigo.has(l.codigo.toUpperCase()));
  return {
    inserir: novas,
    atualizar:
      modo === "atualizar"
        ? repetidas
            .filter((l) => l.preco !== null)
            .map((l) => ({ id: porCodigo.get(l.codigo.toUpperCase())!, linha: l }))
        : [],
    ignoradas: modo === "adicionar" ? repetidas : repetidas.filter((l) => l.preco === null),
    comErro: linhas.filter((l) => l.erros.length),
  };
}

export const MODELO_INSUMOS_CSV = [
  "Código;Descrição;Unidade;Tipo;Preço;Data do preço;Fornecedor / observação",
  "AR-001;Areia média lavada;m3;Material;120,00;01/11/2026;Depósito Central",
  "CIM-002;Cimento CP-II 50 kg;sc;Material;38,90;01/11/2026;Loja ABC",
  "MO-001;Pedreiro (diária);dia;Mão de obra;250,00;01/11/2026;",
  "EQ-001;Betoneira 400 L (locação);dia;Equipamento;45,00;;",
].join("\r\n");
