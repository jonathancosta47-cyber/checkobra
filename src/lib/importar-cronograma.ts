// Importação de cronograma para o Last Planner: MS Project (XML/MSPDI), CSV e XLSX.
// Só lógica (ler, mapear colunas, casar locais e atividades, validar); sem tela e sem banco.
// A leitura do XLSX (read-excel-file) e a gravação ficam na tela e em last-planner-store.ts.
import type { Local } from "./empreendimentos";
import { caminhoDoLocal } from "./empreendimentos";
import {
  apelidoDe,
  ehNumero,
  expandirAbreviacoes,
  frentesCitadas,
  numerosDe,
  palavrasDeFrente,
} from "./apelidos-atividade";
import { nomeSemLocal } from "./vinculo-cronograma";
import { ATIVIDADES, FRENTES } from "./sequenciamento";

import { defasagemDoMsp, lerPredecessoras, TIPO_MSP, type TipoVinculo } from "./cronograma";

export type Formato = "xml" | "csv" | "xlsx";
export type Celula = string | number | boolean | Date | null;

export interface Tabela {
  cabecalho: string[];
  linhas: Celula[][];
}

// ───────────── formato do arquivo ─────────────

export type TipoArquivo = Formato | "mpp" | "desconhecido";
export function tipoDoArquivo(nome: string): TipoArquivo {
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (ext === "xml") return "xml";
  if (ext === "csv" || ext === "txt") return "csv";
  if (ext === "xlsx") return "xlsx";
  if (ext === "mpp") return "mpp";
  return "desconhecido";
}

// ───────────── texto e CSV ─────────────

// UTF-8 (com ou sem BOM); se não for UTF-8 válido, Windows-1252 (o "ANSI" do Excel no Windows).
export function decodificarTexto(bytes: Uint8Array): string {
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    texto = new TextDecoder("windows-1252").decode(bytes);
  }
  return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto; // tira o BOM
}

// Separador da primeira linha com conteúdo: ";" (Excel em português), "," ou tab.
export function detectarSeparador(texto: string): ";" | "," | "\t" {
  const linha = texto.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const conta = (sep: string) => {
    let n = 0;
    let aspas = false;
    for (const c of linha) {
      if (c === '"') aspas = !aspas;
      else if (c === sep && !aspas) n++;
    }
    return n;
  };
  const opcoes = [";", ",", "\t"] as const;
  return opcoes.reduce((m, s) => (conta(s) > conta(m) ? s : m), ";" as ";" | "," | "\t");
}

// CSV com aspas (campos com separador, aspas duplicadas e quebras de linha dentro de aspas).
export function lerCsv(texto: string, separador = detectarSeparador(texto)): Tabela {
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"' && campo === "") aspas = true;
    else if (c === separador) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  const cheias = linhas.filter((l) => l.some((c) => c.trim() !== ""));
  const [cabecalho = [], ...resto] = cheias;
  return { cabecalho: cabecalho.map((c) => c.trim()), linhas: resto };
}

// Planilha lida pelo read-excel-file: primeira linha com conteúdo = cabeçalho.
export function tabelaDaPlanilha(dados: Celula[][]): Tabela {
  const cheias = dados.filter((l) => l.some((c) => c !== null && String(c).trim() !== ""));
  const [cabecalho = [], ...resto] = cheias;
  return { cabecalho: cabecalho.map((c) => (c === null ? "" : String(c).trim())), linhas: resto };
}

// ───────────── datas e números ─────────────

const DATA_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})/;
const DATA_BR = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/;

function montarData(a: number, m: number, d: number): string | null {
  if (a < 1900 || a > 2200 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null; // 31/02 etc.
  return dt.toISOString().slice(0, 10);
}

// Data em "AAAA-MM-DD": aceita dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd (com ou sem hora),
// data do Excel (objeto Date ou número de série).
export function lerData(v: Celula): string | null {
  if (v === null || v === "" || typeof v === "boolean") return null;
  if (v instanceof Date)
    return Number.isNaN(v.getTime())
      ? null
      : montarData(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "number") {
    if (v < 20000 || v > 110000) return null; // série do Excel entre 1954 e 2201
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000);
    return dt.toISOString().slice(0, 10);
  }
  const s = v.trim();
  let m = s.match(DATA_ISO);
  if (m) return montarData(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(DATA_BR);
  if (m) {
    const ano = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return montarData(ano, Number(m[2]), Number(m[1]));
  }
  if (/^\d+([.,]\d+)?$/.test(s)) return lerData(Number(s.replace(",", ".")));
  return null;
}

// Número em português ou inglês: "1.234,5", "45,5", "45.5", "45%". Vazio = null; inválido = NaN.
export function lerNumero(v: Celula): number | null {
  if (v === null || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean" || v instanceof Date) return Number.NaN;
  let s = v.trim().replace(/%$/, "").trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
}

// % executado: 0 a 100. Número entre 0 e 1 com casas decimais vindo do Excel (célula em %) vira 0–100.
export function lerPercentual(v: Celula): number | null {
  const n = lerNumero(v);
  if (n === null || Number.isNaN(n)) return n;
  const texto = typeof v === "string" && v.includes("%");
  return !texto && typeof v === "number" && n > 0 && n < 1 ? n * 100 : n;
}

// ───────────── nomes ─────────────

const PALAVRAS_VAZIAS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "a",
  "o",
  "as",
  "os",
  "para",
  "com",
  "no",
  "na",
  "nos",
  "nas",
  "se",
]);

export const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ºª°]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Palavras de conteúdo, sem repetição: abreviações expandidas (pint → pintura, dw → drywall…),
// sem plural simples ("alvenarias" = "alvenaria"), sem palavras vazias e sem números/ordinais/
// frações (esses ficam em numerosDe: só desempatam e impedem casar com número diferente).
export const palavras = (s: string) => [
  ...new Set(
    expandirAbreviacoes(normalizar(s))
      .split(" ")
      .filter((p) => p && !PALAVRAS_VAZIAS.has(p) && !ehNumero(p)),
  ),
];

// ───────────── colunas da planilha ─────────────

export type Campo =
  | "id"
  | "predecessoras"
  | "agrupador"
  | "pacote"
  | "tarefa"
  | "local"
  | "inicio"
  | "termino"
  | "executado"
  | "peso"
  | "empreiteiro";

export const CAMPOS: { campo: Campo; rotulo: string; obrigatorio: boolean; nomes: string[] }[] = [
  {
    campo: "id",
    rotulo: "Id (nº da linha)",
    obrigatorio: false,
    nomes: ["id", "n", "no", "numero", "item"],
  },
  {
    campo: "predecessoras",
    rotulo: "Predecessoras",
    obrigatorio: false,
    nomes: ["predecessoras", "predecessores", "antecessoras", "predecessors", "dependencias"],
  },
  {
    campo: "agrupador",
    rotulo: "Agrupador",
    obrigatorio: false,
    nomes: ["agrupador", "grupo", "etapa", "frente", "fase"],
  },
  {
    campo: "pacote",
    rotulo: "Pacote",
    obrigatorio: false,
    nomes: ["pacote", "subetapa", "servico", "disciplina"],
  },
  {
    campo: "tarefa",
    rotulo: "Tarefa",
    obrigatorio: true,
    nomes: ["tarefa", "atividade", "nome", "descricao", "nome da tarefa", "task name", "name"],
  },
  {
    campo: "local",
    rotulo: "Local",
    obrigatorio: false,
    nomes: ["local", "pavimento", "localizacao", "andar", "pav"],
  },
  {
    campo: "inicio",
    rotulo: "Início",
    obrigatorio: true,
    nomes: ["inicio", "data inicio", "data de inicio", "inicio previsto", "start", "comeco"],
  },
  {
    campo: "termino",
    rotulo: "Término",
    obrigatorio: true,
    nomes: [
      "termino",
      "fim",
      "data termino",
      "data de termino",
      "termino previsto",
      "finish",
      "conclusao",
    ],
  },
  {
    campo: "executado",
    rotulo: "% Executado",
    obrigatorio: false,
    nomes: [
      "executado",
      "executado %",
      "% executado",
      "% concluido",
      "concluido",
      "percentual",
      "avanco",
      "% complete",
      "percent complete",
    ],
  },
  { campo: "peso", rotulo: "Peso", obrigatorio: false, nomes: ["peso", "weight"] },
  {
    campo: "empreiteiro",
    rotulo: "Empreiteiro",
    obrigatorio: false,
    nomes: ["empreiteiro", "empreiteira", "fornecedor", "responsavel", "equipe", "subempreiteiro"],
  },
];

export type Mapa = Record<Campo, number | null>;

// Sugestão automática: primeiro o nome exato, depois o cabeçalho que contém o nome.
export function sugerirMapa(cabecalho: string[]): Mapa {
  const norm = cabecalho.map((c) => normalizar(c));
  const usadas = new Set<number>();
  const mapa = {} as Mapa;
  for (const { campo, nomes } of CAMPOS) {
    const alvo = nomes.map(normalizar);
    let idx = norm.findIndex((c, i) => !usadas.has(i) && alvo.includes(c));
    if (idx < 0)
      idx = norm.findIndex(
        (c, i) => !usadas.has(i) && c && alvo.some((a) => a.length > 3 && c.includes(a)),
      );
    mapa[campo] = idx >= 0 ? idx : null;
    if (idx >= 0) usadas.add(idx);
  }
  return mapa;
}

export const faltaObrigatoria = (m: Mapa) =>
  CAMPOS.filter((c) => c.obrigatorio && m[c.campo] === null).map((c) => c.rotulo);

// ───────────── linha lida (de planilha ou do MS Project) ─────────────

export interface LinhaLida {
  numero: number; // linha no arquivo (para mostrar o erro)
  chave: string; // UID do MS Project ou o "Id" da planilha (para ligar as predecessoras)
  predecessoras: { ref: string; tipo: TipoVinculo; defasagem: number }[];
  agrupador: string;
  pacote: string;
  tarefa: string;
  local: string;
  inicio: string | null;
  termino: string | null;
  inicioTexto: string; // como veio, para explicar o erro
  terminoTexto: string;
  executado: number | null;
  peso: number | null;
  empreiteiro: string;
  // só no XML do MS Project: posição na EAP
  paiChave?: string | null | undefined;
  ordem?: number | undefined;
  marco?: boolean | undefined;
}

const texto = (c: Celula | undefined) =>
  c === null || c === undefined ? "" : c instanceof Date ? (lerData(c) ?? "") : String(c).trim();

export function linhasDaTabela(t: Tabela, mapa: Mapa): LinhaLida[] {
  const col = (l: Celula[], campo: Campo) =>
    mapa[campo] === null ? null : (l[mapa[campo]!] ?? null);
  return t.linhas.map((l, i) => ({
    numero: i + 2, // +1 do cabeçalho, +1 porque a planilha começa em 1
    chave: texto(col(l, "id")) || String(i + 1),
    predecessoras: lerPredecessoras(texto(col(l, "predecessoras"))),
    agrupador: texto(col(l, "agrupador")),
    pacote: texto(col(l, "pacote")),
    tarefa: texto(col(l, "tarefa")),
    local: texto(col(l, "local")),
    inicio: lerData(col(l, "inicio")),
    termino: lerData(col(l, "termino")),
    inicioTexto: texto(col(l, "inicio")),
    terminoTexto: texto(col(l, "termino")),
    executado: lerPercentual(col(l, "executado")),
    peso: lerNumero(col(l, "peso")),
    empreiteiro: texto(col(l, "empreiteiro")),
  }));
}

// ───────────── MS Project (XML / MSPDI) ─────────────

// "marco": duração zero (losango no Gantt); "um_dia": tarefa de 1 dia; "ignorar": não importa
export type Marcos = "ignorar" | "um_dia" | "marco";

// Tarefa-resumo do MS Project (EAP): vira um resumo no Cronograma, com as tarefas abaixo dela.
export interface ResumoMsp {
  chave: string; // UID
  nome: string;
  paiChave: string | null;
  nivel: number;
  ordem: number;
  inicio: string | null;
  termino: string | null;
}

export interface ResultadoXml {
  linhas: LinhaLida[];
  estrutura: ResumoMsp[]; // tarefas-resumo, de cima para baixo
  marcos: number; // tarefas de duração zero encontradas
  resumos: number;
}

const filho = (el: Element, nome: string) =>
  Array.from(el.children)
    .find((c) => c.localName === nome)
    ?.textContent?.trim() ?? "";

// Tarefas-resumo viram agrupador (nível 1) e pacote (resumo logo acima); só as folhas entram.
export function lerMsProject(xml: string, marcos: Marcos = "ignorar"): ResultadoXml {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw new Error("O arquivo XML está corrompido ou incompleto.");
  const raiz = doc.documentElement;
  if (raiz?.localName !== "Project")
    throw new Error("Este XML não é um cronograma do MS Project (formato MSPDI).");
  // campo personalizado com o pavimento (lote): o que tiver o nome Pavimento, Lote, Andar ou Local
  const camposPav = new Set(
    Array.from(raiz.children)
      .filter((c) => c.localName === "ExtendedAttributes")
      .flatMap((c) => Array.from(c.children))
      .filter((a) =>
        /^(pavimentos?|lotes?|andar(es)?|pav|local)$/.test(
          normalizar(filho(a, "Alias") || filho(a, "FieldName")),
        ),
      )
      .map((a) => filho(a, "FieldID"))
      .filter(Boolean),
  );
  const pavimentoDa = (t: Element) =>
    camposPav.size
      ? (Array.from(t.children)
          .filter((c) => c.localName === "ExtendedAttribute" && camposPav.has(filho(c, "FieldID")))
          .map((c) => filho(c, "Value"))
          .find(Boolean) ?? "")
      : "";
  const tasks = Array.from(doc.getElementsByTagNameNS("*", "Task"));
  const pilha: string[] = []; // nomes das tarefas-resumo por nível (índice = nível - 1)
  const pilhaUid: string[] = []; // UIDs das tarefas-resumo por nível
  const linhas: LinhaLida[] = [];
  const estrutura: ResumoMsp[] = [];
  const paiAcima = () => pilhaUid.filter(Boolean).at(-1) ?? null;
  let nMarcos = 0;
  let resumos = 0;
  tasks.forEach((t, i) => {
    const nivel = Number(filho(t, "OutlineLevel") || "1");
    const nome = filho(t, "Name");
    if (filho(t, "IsNull") === "1" || nivel === 0) return; // tarefa-resumo do projeto
    pilha.length = Math.max(0, nivel - 1);
    pilhaUid.length = Math.max(0, nivel - 1);
    const uid = filho(t, "UID") || `r${i + 1}`;
    if (filho(t, "Summary") === "1") {
      estrutura.push({
        chave: uid,
        nome,
        paiChave: paiAcima(),
        nivel,
        ordem: i + 1,
        inicio: lerData(filho(t, "Start")),
        termino: lerData(filho(t, "Finish")),
      });
      pilha[nivel - 1] = nome;
      pilhaUid[nivel - 1] = uid;
      resumos++;
      return;
    }
    const inicio = lerData(filho(t, "Start"));
    let termino = lerData(filho(t, "Finish"));
    const duracao = filho(t, "Duration");
    const marco = filho(t, "Milestone") === "1" || /^PT0H0M0(\.0+)?S$/.test(duracao);
    if (marco) {
      nMarcos++;
      if (marcos === "ignorar") return;
      termino = inicio;
    }
    const resumosAcima = pilha.filter(Boolean);
    linhas.push({
      numero: i + 1,
      chave: filho(t, "UID") || String(i + 1),
      paiChave: paiAcima(),
      ordem: i + 1,
      marco: marco && marcos === "marco",
      predecessoras: Array.from(t.children)
        .filter((c) => c.localName === "PredecessorLink")
        .map((c) => ({
          ref: filho(c, "PredecessorUID"),
          tipo: TIPO_MSP[filho(c, "Type") || "1"] ?? "TI",
          defasagem: defasagemDoMsp(filho(c, "LinkLag")),
        }))
        .filter((p) => p.ref),
      agrupador: resumosAcima[0] ?? "",
      pacote: resumosAcima.length > 1 ? resumosAcima[resumosAcima.length - 1]! : "",
      tarefa: nome,
      local: pavimentoDa(t),
      inicio,
      termino,
      inicioTexto: filho(t, "Start"),
      terminoTexto: filho(t, "Finish"),
      executado: lerNumero(filho(t, "PercentComplete")),
      peso: null,
      empreiteiro: "",
    });
  });
  return { linhas, estrutura, marcos: nMarcos, resumos };
}

// Resumos que vão para o banco: só os que têm alguma tarefa válida abaixo (direta ou não), com as
// datas do Project ou, se faltarem, do menor início e maior término das tarefas abaixo. Saem em
// ordem de nível (a mãe antes das filhas), prontos para gravar em camadas.
export function resumosParaGravar(
  estrutura: ResumoMsp[],
  tarefas: { paiChave?: string | null | undefined; inicio: string; termino: string }[],
): (ResumoMsp & { inicio: string; termino: string })[] {
  const porChave = new Map(estrutura.map((r) => [r.chave, r]));
  const datas = new Map<string, { inicio: string; termino: string }>();
  for (const t of tarefas) {
    for (let c = t.paiChave ?? null; c && porChave.has(c); c = porChave.get(c)!.paiChave) {
      const d = datas.get(c);
      datas.set(c, {
        inicio: !d || t.inicio < d.inicio ? t.inicio : d.inicio,
        termino: !d || t.termino > d.termino ? t.termino : d.termino,
      });
    }
  }
  return estrutura
    .filter((r) => datas.has(r.chave))
    .map((r) => {
      const d = datas.get(r.chave)!;
      const inicio = r.inicio ?? d.inicio;
      const termino =
        r.termino && r.termino >= inicio ? r.termino : d.termino < inicio ? inicio : d.termino;
      return { ...r, inicio, termino };
    })
    .sort((a, b) => a.nivel - b.nivel || a.ordem - b.ordem);
}

// ───────────── locais ─────────────

// Chave canônica do local: "pav:5", "terreo", "subsolo:1", "cobertura", "unid:101"...
export function chaveDoLocal(nome: string): string | null {
  const n = normalizar(nome);
  if (!n) return null;
  if (/\bterreo\b/.test(n)) return "terreo";
  if (/\bcobertura\b/.test(n)) return "cobertura";
  if (/\b(atico|barrilete)\b/.test(n)) return "atico";
  if (/\bmezanino\b/.test(n)) return "mezanino";
  let m = n.match(/\b(subsolo|ss)\s*(\d+)?\b/);
  if (m) return `subsolo:${Number(m[2] ?? 1)}`;
  m = n.match(
    /(?:\b(?:pavimento|pav|andar|piso)\s*(\d+)\b)|(?:\b(\d+)\s*(?:o|a)?\s*(?:pavimento|pav|andar)\b)/,
  );
  if (m) return `pav:${Number(m[1] ?? m[2])}`;
  m = n.match(/\b(?:apto|apartamento|ap|unidade|unid|casa|sala)\s*(\d+[a-z]?)\b/);
  if (m) return `unid:${m[1]}`;
  if (/^\d+$/.test(n)) return Number(n) >= 100 ? `unid:${n}` : `pav:${Number(n)}`;
  return null;
}

export interface CasadorDeLocais {
  casar(texto: string): string | null; // id do local; null = "Empreendimento todo"
}

// Casa pelo nome exato (ou caminho "Torre A › 5º pavimento") e depois pela chave canônica;
// com várias torres, usa o nome da torre que aparecer no texto para desempatar.
export function casadorDeLocais(locais: Local[]): CasadorDeLocais {
  const porNome = new Map<string, string[]>();
  const porChave = new Map<string, Local[]>();
  const add = <T>(m: Map<string, T[]>, k: string, v: T) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const l of locais) {
    const caminho = caminhoDoLocal(locais, l.id);
    add(porNome, normalizar(l.nome), l.id);
    add(porNome, normalizar(caminho.map((c) => c.nome).join(" ")), l.id);
    const k = chaveDoLocal(l.nome);
    if (k) add(porChave, k, l);
  }
  const ancestrais = (l: Local) =>
    caminhoDoLocal(locais, l.id)
      .slice(0, -1)
      .map((c) => normalizar(c.nome));
  return {
    casar(texto) {
      const n = normalizar(texto);
      if (!n) return null;
      const exatos = [...new Set(porNome.get(n) ?? [])];
      if (exatos.length === 1) return exatos[0]!;
      const k = chaveDoLocal(texto);
      const candidatos = k ? (porChave.get(k) ?? []) : [];
      if (candidatos.length === 1) return candidatos[0]!.id;
      if (candidatos.length > 1) {
        const comTorre = candidatos.filter((c) =>
          ancestrais(c).some((a) => a && new RegExp(`\\b${a}\\b`).test(n)),
        );
        if (comTorre.length === 1) return comTorre[0]!.id;
      }
      return null;
    },
  };
}

// ───────────── atividade do sequenciamento ─────────────

// calculados na hora: o catálogo em uso pode ser o da empresa
type ItemCatalogo = {
  codigo: string;
  frente: string;
  pos: number;
  palavras: Set<string>;
  numeros: Set<string>;
  primeira: string; // primeira palavra de conteúdo ("Emboço interno…" → emboco)
};
let cacheCatalogo: {
  chave: string;
  itens: ItemCatalogo[];
  frentes: { id: string; palavras: string[] }[];
} | null = null;
// recalculado só quando o catálogo em uso muda (o da empresa pode chegar depois)
function catalogoCache() {
  const chave = `${ATIVIDADES.length}:${ATIVIDADES.map((a) => a.codigo + a.nome).join("|")}:${FRENTES.map((f) => f.id + f.nome).join("|")}`;
  if (cacheCatalogo?.chave !== chave)
    cacheCatalogo = {
      chave,
      itens: ATIVIDADES.map((a, pos) => ({
        codigo: a.codigo,
        frente: a.frente,
        pos,
        // sem as palavras que só citam a frente ("Forro do hall" → forro)
        palavras: new Set(
          palavras(a.nome).filter((p, _k, ps) =>
            ps.some((x) => !palavrasDeFrente.has(x)) ? !palavrasDeFrente.has(p) : true,
          ),
        ),
        numeros: numerosDe(normalizar(a.nome)),
        primeira: palavras(a.nome).find((p) => !palavrasDeFrente.has(p)) ?? "",
      })),
      frentes: FRENTES.map((f) => ({ id: f.id, palavras: palavras(f.nome) })),
    };
  return cacheCatalogo;
}
const catalogo = () => catalogoCache().itens;
const frentePalavras = () => catalogoCache().frentes;

// Sugere a atividade pelo nome (sem acento, maiúsculas e palavras como "de", "da"). "" = avulsa.
//  • apelidos diretos (DW (1/2) → drywall perfil, Pint. 2ª demão → pintura 2ª demão…);
//  • palavras de conteúdo em comum (ao menos uma), contadas sem repetição; números não contam e
//    número diferente impede (1ª ≠ 2ª demão);
//  • nome que cita uma frente (hall, sacada, fachada…) só casa com atividades dessa frente;
//  • o agrupador ajuda a escolher a frente (ex.: "Fachada" › emboço externo da fachada).
export function sugerirAtividade(nome: string, agrupador = ""): string {
  const semLocal = nomeSemLocal(nome) || nome;
  const expandido = expandirAbreviacoes(normalizar(nome));
  const ativas = new Set(ATIVIDADES.map((a) => a.codigo));
  const apelido = apelidoDe(expandirAbreviacoes(normalizar(semLocal)));
  if (apelido === "") return "";
  if (apelido && ativas.has(apelido)) return apelido;
  // as palavras que só citam a frente não precisam ser "explicadas" pela atividade
  const todas = palavras(semLocal);
  const semFrente = todas.filter((p) => !palavrasDeFrente.has(p));
  const alvo = semFrente.length ? semFrente : todas;
  if (!alvo.length) return "";
  const nums = numerosDe(normalizar(semLocal));
  const citadas = frentesCitadas(expandido);
  const pg = new Set(palavras(agrupador));
  const frentes = new Set(
    frentePalavras()
      .filter((f) => f.palavras.some((p) => pg.has(p)))
      .map((f) => f.id),
  );
  // nome que não cita frente: primeiro o apartamento (a frente por pavimento), depois as outras
  const rodadas: ((a: ItemCatalogo) => boolean)[] = citadas.size
    ? [(a) => citadas.has(a.frente)]
    : [(a) => a.frente === "apartamento", (a) => a.frente !== "apartamento"];
  for (const permitida of rodadas) {
    let melhor = { codigo: "", nota: 0, pos: Infinity };
    for (const a of catalogo()) {
      if (!permitida(a)) continue;
      // o serviço principal (primeira palavra) tem de ser o mesmo: "ELE PAR/TETO" não é emboço
      if (a.primeira && a.primeira !== alvo[0]) continue;
      const mesmoNumero = [...nums].some((x) => a.numeros.has(x));
      if (nums.size && a.numeros.size && !mesmoNumero) continue;
      const comuns = alvo.filter((p) => a.palavras.has(p)).length;
      if (!comuns) continue;
      const cobreNome = comuns / alvo.length; // quanto do nome importado a atividade explica
      const cobreAtividade = comuns / Math.max(1, a.palavras.size);
      if (cobreNome < 0.6) continue;
      const nota =
        cobreNome * 0.7 +
        cobreAtividade * 0.3 +
        (frentes.has(a.frente) ? 0.15 : 0) +
        (mesmoNumero ? 0.05 : 0);
      if (nota > melhor.nota + 1e-9 || (Math.abs(nota - melhor.nota) < 1e-9 && a.pos < melhor.pos))
        melhor = { codigo: a.codigo, nota, pos: a.pos };
    }
    if (melhor.nota >= 0.55) return melhor.codigo;
  }
  return "";
}

// ───────────── empreiteiros ─────────────

export function casarEmpreiteiro(texto: string, empreiteiros: { id: string; nome: string }[]) {
  const n = normalizar(texto);
  if (!n) return null;
  const exato = empreiteiros.find((e) => normalizar(e.nome) === n);
  if (exato) return exato.id;
  const contem = empreiteiros.filter((e) => {
    const en = normalizar(e.nome);
    return en.includes(n) || n.includes(en);
  });
  return contem.length === 1 ? contem[0]!.id : null;
}

// ───────────── validação e prévia ─────────────

export function validarLinha(l: LinhaLida): string[] {
  const erros: string[] = [];
  if (!l.tarefa) erros.push("Nome da tarefa vazio");
  if (!l.inicio)
    erros.push(l.inicioTexto ? `Início inválido (${l.inicioTexto})` : "Sem data de início");
  if (!l.termino)
    erros.push(l.terminoTexto ? `Término inválido (${l.terminoTexto})` : "Sem data de término");
  if (l.inicio && l.termino && l.termino < l.inicio) erros.push("Término antes do início");
  if (l.executado !== null && (Number.isNaN(l.executado) || l.executado < 0 || l.executado > 100))
    erros.push("% executado fora de 0 a 100");
  if (l.peso !== null && (Number.isNaN(l.peso) || l.peso <= 0))
    erros.push("Peso precisa ser maior que zero");
  return erros;
}

export interface LinhaPrevia extends LinhaLida {
  erros: string[];
  localId: string | null; // null = Empreendimento todo
  localCasado: boolean; // o texto do local foi reconhecido (ou veio vazio)
  codigoSequencia: string; // "" = avulsa
  empreiteiroId: string | null;
}

export function montarPrevia(
  linhas: LinhaLida[],
  locais: Local[],
  empreiteiros: { id: string; nome: string }[],
): LinhaPrevia[] {
  const casador = casadorDeLocais(locais);
  return linhas.map((l) => {
    const localId = casador.casar(l.local);
    return {
      ...l,
      erros: validarLinha(l),
      localId,
      localCasado: !l.local || localId !== null,
      codigoSequencia: sugerirAtividade(l.tarefa || l.pacote, l.agrupador),
      empreiteiroId: casarEmpreiteiro(l.empreiteiro, empreiteiros),
    };
  });
}

export function resumoPrevia(ls: LinhaPrevia[]) {
  const validas = ls.filter((l) => !l.erros.length);
  return {
    total: ls.length,
    validas: validas.length,
    comErro: ls.length - validas.length,
    semLocal: validas.filter((l) => !l.localCasado).length,
    comAtividade: validas.filter((l) => l.codigoSequencia).length,
  };
}

// Divide em lotes (no máximo 500 linhas por envio ao banco).
export function emLotes<T>(lista: T[], tamanho = 500): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

// ───────────── modelo de planilha ─────────────

export const MODELO_CSV = [
  "Id;Agrupador;Pacote;Tarefa;Local;Início;Término;% Executado;Peso;Empreiteiro;Predecessoras",
  "1;Estrutura;Supraestrutura;Concretagem da laje;5º pavimento;02/03/2026;06/03/2026;0;;Construtora Exemplo;",
  "2;Apartamento;Alvenaria;Alvenarias externas / internas;5º pavimento;09/03/2026;20/03/2026;0;;;1",
  "3;Apartamento;Revestimento;Emboço interno teto / parede;4º pavimento;23/03/2026;03/04/2026;0;;;2TI+2",
].join("\r\n");
