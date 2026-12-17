// Regras puras do visualizador de PDF da Gestão de Projetos (sem pdf.js nem banco): conversão de
// coordenadas tela ↔ PDF com zoom e rotação, ordem das revisões, escala e medição, páginas
// visíveis, resolução do canvas, desenho da nuvem e da seta, diferença entre revisões e a lista
// de marcações/apontamentos de um documento.

// ───────────── coordenadas ─────────────

export type Ponto = [number, number];
export type Rotacao = 0 | 90 | 180 | 270;

// Página como o pdf.js entrega: viewBox [x0, y0, x1, y1] em pontos (1/72 pol).
export interface Pagina {
  viewBox: [number, number, number, number];
  rotacao: number; // rotação própria da página (/Rotate)
}
export interface Vista {
  escala: number; // 1 = 72 pontos por polegada CSS de 96 px… o zoom do usuário vezes a escala base
  rotacao: number; // rotação escolhida pelo usuário, somada à da página
}

export const normalizarRotacao = (graus: number): Rotacao =>
  ((((Math.round(graus / 90) * 90) % 360) + 360) % 360) as Rotacao;

const medidas = (p: Pagina) => {
  const [x0, y0, x1, y1] = p.viewBox;
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

// Tamanho da página na tela (já girada).
export function tamanhoNaTela(p: Pagina, v: Vista) {
  const { w, h } = medidas(p);
  const r = normalizarRotacao(p.rotacao + v.rotacao);
  return r === 90 || r === 270
    ? { largura: h * v.escala, altura: w * v.escala }
    : { largura: w * v.escala, altura: h * v.escala };
}

// PDF (origem embaixo à esquerda, y para cima) → tela (origem no canto de cima, y para baixo).
// Mesma convenção do pdf.js: rotação no sentido horário.
export function pdfParaTela(pt: Ponto, p: Pagina, v: Vista): Ponto {
  const { x0, y1, w, h } = medidas(p);
  const u = pt[0] - x0; // da esquerda
  const d = y1 - pt[1]; // de cima
  const s = v.escala;
  switch (normalizarRotacao(p.rotacao + v.rotacao)) {
    case 90:
      return [(h - d) * s, u * s];
    case 180:
      return [(w - u) * s, (h - d) * s];
    case 270:
      return [d * s, (w - u) * s];
    default:
      return [u * s, d * s];
  }
}

export function telaParaPdf(pt: Ponto, p: Pagina, v: Vista): Ponto {
  const { x0, y1, w, h } = medidas(p);
  const s = v.escala;
  const [a, b] = [pt[0] / s, pt[1] / s];
  let u: number;
  let d: number;
  switch (normalizarRotacao(p.rotacao + v.rotacao)) {
    case 90:
      u = b;
      d = h - a;
      break;
    case 180:
      u = w - a;
      d = h - b;
      break;
    case 270:
      u = w - b;
      d = a;
      break;
    default:
      u = a;
      d = b;
  }
  return [x0 + u, y1 - d];
}

// Zoom para caber na largura ou na página inteira (com uma folga em px).
export function zoomParaCaber(
  p: Pagina,
  rotacao: number,
  caixa: { largura: number; altura: number },
  modo: "largura" | "pagina",
  folga = 16,
) {
  const t = tamanhoNaTela(p, { escala: 1, rotacao });
  const zl = Math.max(0.05, (caixa.largura - folga) / t.largura);
  if (modo === "largura") return zl;
  return Math.min(zl, Math.max(0.05, (caixa.altura - folga) / t.altura));
}

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 8;
export const limitarZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
// Passos do +/−: multiplica/divide por 1,25, arredondado para não acumular erro.
export const proximoZoom = (z: number, sentido: 1 | -1) =>
  limitarZoom(Math.round(z * (sentido > 0 ? 1.25 : 0.8) * 1000) / 1000);

// ───────────── desempenho ─────────────

// Páginas que tocam a área visível (mais uma margem) numa coluna de páginas empilhadas.
export function paginasVisiveis(
  alturas: number[],
  espaco: number,
  rolagem: number,
  alturaVisivel: number,
  margem = alturaVisivel,
) {
  const de = rolagem - margem;
  const ate = rolagem + alturaVisivel + margem;
  const vis: number[] = [];
  let topo = 0;
  alturas.forEach((h, i) => {
    if (topo + h >= de && topo <= ate) vis.push(i);
    topo += h + espaco;
  });
  return vis;
}

// Escala de pixels do canvas: segue o zoom e a densidade da tela, mas não passa do limite de
// pixels (pranchas A0 com muito zoom estouram a memória do celular).
export function escalaDoCanvas(
  larguraCss: number,
  alturaCss: number,
  dpr: number,
  maxPixels = 16_000_000,
) {
  const ideal = Math.max(1, dpr);
  const area = larguraCss * alturaCss * ideal * ideal;
  return area <= maxPixels ? ideal : Math.sqrt(maxPixels / (larguraCss * alturaCss));
}

// ───────────── revisões ─────────────

// Chave de ordem de uma revisão: R00 < R01 < … (também "Rev 2", "2", "A", "B").
export function chaveRevisao(rev: string): [number, number, string] {
  const t = rev.trim().toUpperCase();
  const num = /^(?:R|REV\.?\s*)?(\d+)$/.exec(t);
  if (num) return [0, Number(num[1]), ""];
  if (/^[A-Z]$/.test(t)) return [1, t.charCodeAt(0) - 64, ""];
  return [2, 0, t];
}

export function compararRevisoes(a: string, b: string) {
  const [ga, na, ta] = chaveRevisao(a);
  const [gb, nb, tb] = chaveRevisao(b);
  return ga - gb || na - nb || ta.localeCompare(tb, "pt-BR", { numeric: true });
}

// Revisões de um documento em ordem (R00, R01, …) com a vigente marcada.
export function ordenarRevisoes<T extends { id: string; revisao: string; status: string }>(
  revs: T[],
  vigenteId?: string,
) {
  const ordenadas = [...revs].sort((a, b) => compararRevisoes(a.revisao, b.revisao));
  const vigente =
    vigenteId ??
    [...ordenadas].reverse().find((r) => r.status === "aprovado")?.id ??
    [...ordenadas].reverse().find((r) => r.status !== "substituido")?.id ??
    ordenadas.at(-1)?.id;
  return ordenadas.map((r) => ({ ...r, vigente: r.id === vigente }));
}

// Lê código e revisão do nome do arquivo: "ARQ-EX-001_R02.pdf" → { codigo: "ARQ-EX-001",
// revisao: "R02" }. Sem revisão no nome, só o código.
export function lerNomeArquivo(nome: string): { codigo: string; revisao: string | null } {
  const base = nome.replace(/\.pdf$/i, "").trim();
  const m = /^(.*?)[\s_.-]+(?:rev\.?\s*|r)(\d{1,3})$/i.exec(base);
  if (m && m[1]) return { codigo: m[1].trim(), revisao: `R${m[2]!.padStart(2, "0")}` };
  return { codigo: base, revisao: null };
}

export const ehPdf = (nome: string, tipo = "") =>
  /\.pdf$/i.test(nome) || tipo.toLowerCase() === "application/pdf";

// ───────────── escala e medição ─────────────

export const distancia = (a: Ponto, b: Ponto) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Calibra com uma cota conhecida: metros por ponto do PDF.
export function calibrar(a: Ponto, b: Ponto, metrosReais: number) {
  const d = distancia(a, b);
  if (!(d > 0) || !(metrosReais > 0)) return null;
  return metrosReais / d;
}

export const medir = (a: Ponto, b: Ponto, metrosPorPonto: number) =>
  distancia(a, b) * metrosPorPonto;

// Escala gráfica de prancha "1:50" → metros por ponto (1 pt = 0,3528 mm no papel).
export function escalaDaPrancha(texto: string) {
  const m = /^\s*1\s*[:/]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(texto);
  if (!m) return null;
  return (0.0254 / 72) * Number(m[1]!.replace(",", "."));
}

// Escala guardada no aparelho para cada documento (não altera o PDF nem o banco).
export interface EscalaPdf {
  metrosPorPonto: number;
  origem: string; // "1:50" ou "cota de 5,00 m"
}
export function lerEscala(texto: string | null): EscalaPdf | null {
  if (!texto) return null;
  try {
    const e = JSON.parse(texto) as Partial<EscalaPdf>;
    return typeof e.metrosPorPonto === "number" &&
      Number.isFinite(e.metrosPorPonto) &&
      e.metrosPorPonto > 0 &&
      typeof e.origem === "string"
      ? { metrosPorPonto: e.metrosPorPonto, origem: e.origem }
      : null;
  } catch {
    return null;
  }
}

// Número de metros digitado ("5", "5,20", "5.2 m") → metros.
export function lerMetros(texto: string) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m)?\s*$/i.exec(texto);
  const n = m ? Number(m[1]!.replace(",", ".")) : NaN;
  return n > 0 ? n : null;
}

// 3,456 → "3,46 m"; abaixo de 1 m em centímetros ("45,5 cm").
export function formatarMetros(m: number) {
  if (m < 1) return `${(m * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} cm`;
  return `${m.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
}

export interface Medida {
  id: string;
  pagina: number;
  a: Ponto; // PDF
  b: Ponto;
}

// ───────────── desenho ─────────────

// Nuvem de revisão: arcos ao longo do retângulo (pontos de tela), voltados para fora.
export function caminhoNuvem(a: Ponto, b: Ponto, raio = 8) {
  const x0 = Math.min(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const lado = (de: Ponto, para: Ponto) => {
    const comp = distancia(de, para);
    const n = Math.max(1, Math.round(comp / (raio * 2)));
    const partes: string[] = [];
    for (let i = 1; i <= n; i++) {
      const x = de[0] + ((para[0] - de[0]) * i) / n;
      const y = de[1] + ((para[1] - de[1]) * i) / n;
      const r = comp / n / 2;
      partes.push(`A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    return partes.join(" ");
  };
  return [
    `M ${x0.toFixed(2)} ${y0.toFixed(2)}`,
    lado([x0, y0], [x1, y0]),
    lado([x1, y0], [x1, y1]),
    lado([x1, y1], [x0, y1]),
    lado([x0, y1], [x0, y0]),
    "Z",
  ].join(" ");
}

// Raio dos arcos da nuvem (em pontos do PDF): proporcional ao tamanho, para os "gomos" aparecerem
// em nuvens pequenas e grandes.
export function raioNuvem(a: Ponto, b: Ponto) {
  const menor = Math.min(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  return Math.min(40, Math.max(4, menor / 6));
}

// Ponta da seta: os dois pontos das abas (em qualquer sistema de coordenadas).
export function pontaDaSeta(de: Ponto, para: Ponto, tamanho = 12, abertura = Math.PI / 7) {
  const ang = Math.atan2(para[1] - de[1], para[0] - de[0]);
  const aba = (s: number): Ponto => [
    para[0] - tamanho * Math.cos(ang + s * abertura),
    para[1] - tamanho * Math.sin(ang + s * abertura),
  ];
  return [aba(1), aba(-1)] as const;
}

// Retângulo que envolve os pontos (para selecionar e para o "ir até a marcação").
export function caixaDosPontos(pontos: Ponto[]) {
  const xs = pontos.map((p) => p[0]);
  const ys = pontos.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// Caneta livre: descarta pontos muito próximos (menos dados, traço igual).
export function simplificarTraco(pontos: Ponto[], minimo = 1.5) {
  const saida: Ponto[] = [];
  for (const p of pontos) {
    const ult = saida.at(-1);
    if (!ult || distancia(ult, p) >= minimo) saida.push(p);
  }
  const fim = pontos.at(-1);
  if (fim && saida.at(-1) !== fim && saida.length > 1) saida.push(fim);
  return saida;
}

// ───────────── comparação de revisões ─────────────

// Diferença entre duas renderizações (RGBA, mesmo tamanho): tinta que só existe na nova = verde,
// só na antiga = bordô, igual nas duas = cinza (neutro). Fundo branco.
export const COR_NOVO: [number, number, number] = [21, 128, 61];
export const COR_REMOVIDO: [number, number, number] = [112, 43, 50];
export const COR_IGUAL: [number, number, number] = [185, 176, 165]; // --obra-neutro
export function diferencaDePixels(
  antiga: Uint8ClampedArray,
  nova: Uint8ClampedArray,
  limiar = 160,
): Uint8ClampedArray<ArrayBuffer> {
  const saida = new Uint8ClampedArray(nova.length);
  const tinta = (d: Uint8ClampedArray, i: number) =>
    d[i + 3]! > 16 && (d[i]! + d[i + 1]! + d[i + 2]!) / 3 < limiar;
  for (let i = 0; i < nova.length; i += 4) {
    const a = tinta(antiga, i);
    const n = tinta(nova, i);
    const cor: [number, number, number] =
      a && n ? COR_IGUAL : n ? COR_NOVO : a ? COR_REMOVIDO : [255, 255, 255];
    saida[i] = cor[0];
    saida[i + 1] = cor[1];
    saida[i + 2] = cor[2];
    saida[i + 3] = 255;
  }
  return saida;
}

// Rolagem sincronizada: posição proporcional na outra coluna.
export const rolagemProporcional = (
  rolagem: number,
  totalOrigem: number,
  visivelOrigem: number,
  totalDestino: number,
  visivelDestino: number,
) => {
  const max = totalOrigem - visivelOrigem;
  const f = max > 0 ? rolagem / max : 0;
  return Math.max(0, f * Math.max(0, totalDestino - visivelDestino));
};

// ───────────── marcações e apontamentos ─────────────

export type TipoMarcacao = "nuvem" | "retangulo" | "seta" | "texto" | "caneta";
// ferramentas da camada: as marcações e as de medida (que não são gravadas no banco)
export type Ferramenta = TipoMarcacao | "medir" | "calibrar";
export const TIPOS_MARCACAO: { v: TipoMarcacao; l: string }[] = [
  { v: "nuvem", l: "Nuvem de revisão" },
  { v: "retangulo", l: "Retângulo" },
  { v: "seta", l: "Seta" },
  { v: "texto", l: "Texto" },
  { v: "caneta", l: "Caneta livre" },
];
export const rotuloMarcacao = (t: string) => TIPOS_MARCACAO.find((x) => x.v === t)?.l ?? t;

export interface MarcacaoBase {
  id: string;
  pagina: number;
  tipo: string;
  pontos: Ponto[];
  texto: string;
  cor: string;
  autor_id: string | null;
  created_at: string;
}

// Uma marcação é válida para gravar? (nuvem/retângulo/seta com 2 pontos distintos, texto com
// conteúdo, caneta com pelo menos 2 pontos)
export function marcacaoValida(m: Pick<MarcacaoBase, "tipo" | "pontos" | "texto">) {
  const [a, b] = m.pontos;
  switch (m.tipo) {
    case "nuvem":
    case "retangulo":
    case "seta":
      return !!a && !!b && distancia(a, b) >= 2;
    case "texto":
      return !!a && m.texto.trim().length > 0;
    case "caneta":
      return m.pontos.length >= 2;
    default:
      return false;
  }
}

export interface CartaoDoPdf {
  id: string;
  titulo: string;
  pdf_marcacao_id: string | null;
  pdf_pagina: number | null;
  concluido_em: string | null;
  prioridade: string;
}

// Lista do documento: cada marcação (por página e ordem de criação), numerada, com o apontamento
// ligado a ela; depois os apontamentos ligados ao documento sem marcação.
export function listaDoDocumento<M extends MarcacaoBase, C extends CartaoDoPdf>(
  marcacoes: M[],
  cartoes: C[],
  nomes: Record<string, string> = {},
) {
  const porMarcacao = new Map(
    cartoes.filter((c) => c.pdf_marcacao_id).map((c) => [c.pdf_marcacao_id!, c]),
  );
  const ordenadas = [...marcacoes].sort(
    (a, b) => a.pagina - b.pagina || a.created_at.localeCompare(b.created_at),
  );
  const linhas = ordenadas.map((m, i) => ({
    numero: i + 1,
    pagina: m.pagina,
    marcacao: m,
    tipo: rotuloMarcacao(m.tipo),
    texto: m.texto,
    autor: (m.autor_id && nomes[m.autor_id]) || "",
    data: m.created_at.slice(0, 10),
    cartao: porMarcacao.get(m.id) ?? null,
  }));
  const usados = new Set(marcacoes.map((m) => m.id));
  const soltos = cartoes
    .filter((c) => !c.pdf_marcacao_id || !usados.has(c.pdf_marcacao_id))
    .sort((a, b) => (a.pdf_pagina ?? 0) - (b.pdf_pagina ?? 0));
  return { linhas, soltos };
}

// Situação do apontamento para a lista: aberto/resolvido (sempre em texto).
export const situacaoApontamento = (c: Pick<CartaoDoPdf, "concluido_em"> | null) =>
  c ? (c.concluido_em ? "Resolvido" : "Aberto") : "Sem apontamento";

// Título sugerido do apontamento criado a partir de uma marcação.
export function tituloApontamento(codigo: string, revisao: string, pagina: number, texto: string) {
  const base = `${codigo} ${revisao} · p. ${pagina}`;
  const t = texto.trim();
  return (t ? `${base} · ${t}` : base).slice(0, 200);
}

// Cor da marcação: a da disciplina do documento (se válida) ou o bordô da marca.
export const corDaMarcacao = (corDisciplina: string | null | undefined) =>
  corDisciplina && /^#[0-9a-f]{6}$/i.test(corDisciplina) ? corDisciplina : "#702B32";

// Limite de envio (MB), configurável por VITE_PDF_LIMITE_MB; padrão 200 MB.
export function limitePdfMb(valor: unknown) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 200;
}

// ───────────── carregamento e cache no aparelho ─────────────

// Até este tamanho o PDF é baixado inteiro (com % e guardado no aparelho); acima, o pdf.js lê
// por partes (Range) para não estourar a memória do celular.
export const LIMITE_BAIXAR_INTEIRO_MB = 150;
// Espaço máximo dos PDFs guardados no aparelho; os usados há mais tempo saem primeiro.
export const LIMITE_CACHE_MB = 500;

export type IndiceCache = Record<string, { tam: number; uso: number }>;

// Quais arquivos tirar do cache para caber no limite (os de uso mais antigo primeiro).
export function sobrasDoCache(indice: IndiceCache, limiteBytes: number): string[] {
  let total = Object.values(indice).reduce((s, x) => s + x.tam, 0);
  const sair: string[] = [];
  for (const [chave, x] of Object.entries(indice).sort((a, b) => a[1].uso - b[1].uso)) {
    if (total <= limiteBytes) break;
    sair.push(chave);
    total -= x.tam;
  }
  return sair;
}

export function lerIndiceCache(texto: string | null): IndiceCache {
  if (!texto) return {};
  try {
    const v = JSON.parse(texto) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const ok: IndiceCache = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const e = x as { tam?: unknown; uso?: unknown } | null;
      if (e && typeof e.tam === "number" && typeof e.uso === "number")
        ok[k] = { tam: e.tam, uso: e.uso };
    }
    return ok;
  } catch {
    return {};
  }
}

// 12_345_678 → "11,8 MB"; abaixo de 1 MB em kB.
export function formatarBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} kB`;
  return `${(n / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

export type EtapaCarregamento = "baixando" | "aparelho" | "paginas";
// Texto do carregamento: "Baixando o PDF… 45% (9 de 20 MB)".
export function textoCarregamento(
  etapa: EtapaCarregamento,
  progresso: number,
  recebido?: number,
  total?: number,
) {
  const pct = `${Math.min(100, Math.max(0, Math.round(progresso * 100)))}%`;
  if (etapa === "aparelho") return `Abrindo do aparelho… ${pct}`;
  if (etapa === "paginas") return `Preparando as páginas… ${pct}`;
  const tamanho =
    recebido !== undefined && total
      ? ` (${formatarBytes(recebido)} de ${formatarBytes(total)})`
      : recebido
        ? ` (${formatarBytes(recebido)})`
        : "";
  return `Baixando o PDF… ${pct}${tamanho}`;
}

// ───────────── arquivos repetidos ─────────────

export interface ArquivoConhecido {
  codigo: string;
  revisao: string;
  arquivo_nome: string;
  tamanho: number;
  arquivo_sha256: string | null;
}
export interface ArquivoNovo {
  nome: string;
  tamanho: number;
  hash: string | null; // SHA-256 do conteúdo (null se o navegador não calcula)
}

const mesmoNome = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// O arquivo já está entre os conhecidos? Pelo conteúdo (SHA-256) quando os dois têm; senão
// (envios antigos, sem a impressão) pelo mesmo nome e tamanho.
export function arquivoRepetido<T extends ArquivoConhecido>(f: ArquivoNovo, conhecidos: T[]) {
  return (
    conhecidos.find((c) =>
      f.hash && c.arquivo_sha256
        ? f.hash === c.arquivo_sha256
        : c.tamanho === f.tamanho && mesmoNome(c.arquivo_nome, f.nome),
    ) ?? null
  );
}

// Mesmo código e revisão (como o índice único do banco: sem diferença de maiúsculas e espaços).
export const mesmaRevisao = (
  a: { codigo: string; revisao: string },
  b: { codigo: string; revisao: string },
) => mesmoNome(a.codigo, b.codigo) && mesmoNome(a.revisao, b.revisao);
