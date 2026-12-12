// Dicionário único de abreviações e apelidos dos nomes de cronograma (MS Project/planilha) para o
// sequenciamento executivo. Usado por sugerirAtividade() (importação) e por vinculo-cronograma.ts
// (chave da atividade). Recebe e devolve texto já normalizado (minúsculo, sem acento, só letras,
// números e espaços). Só lógica.

// Expressões com mais de uma palavra (antes das palavras soltas).
const EXPRESSOES: [RegExp, string][] = [
  [/\bm corr\b/g, "massa corrida"],
  [/\bm corrida\b/g, "massa corrida"],
  [/\bcont ?piso\b/g, "contrapiso"],
  [/\bcont ?marc\b/g, "contramarco"],
  [/\bcx d ?agua\b/g, "caixa d agua"],
  [/\ba m\b/g, "area umida"],
  [/\ba s\b/g, "area seca"],
];

// Palavras soltas (já no singular).
const PALAVRAS: Record<string, string> = {
  pint: "pintura",
  dw: "drywall",
  alv: "alvenaria",
  imp: "impermeabilizacao",
  imperm: "impermeabilizacao",
  impermeab: "impermeabilizacao",
  contrap: "contrapiso",
  revest: "revestimento",
  inst: "instalacao",
  hid: "hidraulica",
  hidr: "hidraulica",
  ele: "eletrica",
  elet: "eletrica",
  estr: "estrutura",
  corr: "corrida",
  prum: "prumada",
  emb: "emboco",
  ceram: "ceramica",
  porce: "porcelanato",
  esq: "esquadria",
  limp: "limpeza",
  chap: "chapisco",
  encun: "encunhamento",
  aquec: "aquecido",
  sac: "sacada",
  alum: "aluminio",
  mad: "madeira",
  apto: "apartamento",
  int: "interno",
  interna: "interno",
  ext: "externo",
  externa: "externo",
  par: "parede",
  lumin: "luminaria",
  tamp: "tampo",
  cub: "cuba",
  tub: "tubulacao",
  text: "textura",
  qd: "quadro",
  disj: "disjuntor",
  acab: "acabamento",
  molhada: "umida",
};

// Plural simples ("alvenarias" = "alvenaria"), sem mexer em números.
const singular = (p: string) =>
  p.length > 3 && p.endsWith("s") && !/\d/.test(p) ? p.slice(0, -1) : p;

export function expandirAbreviacoes(normalizado: string): string {
  let s = ` ${normalizado} `;
  for (const [re, por] of EXPRESSOES) s = s.replace(re, por);
  return s
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => {
      const q = singular(p);
      return PALAVRAS[q] ?? q;
    })
    .join(" ");
}

// Números, ordinais e frações ("2", "2a", "2o", "1 2" de "1/2"): servem para desempatar e impedir
// casamento com número diferente, nunca como palavra em comum.
export const ehNumero = (p: string) => /^\d+[ao]?$/.test(p);
export function numerosDe(normalizado: string): Set<string> {
  return new Set(
    normalizado
      .split(/\s+/)
      .filter(ehNumero)
      .map((p) => String(Number(p.replace(/[ao]$/, "")))),
  );
}

// Palavras que citam uma frente (a atividade é dessa frente, não do apartamento).
export const PALAVRAS_DA_FRENTE: Record<string, string[]> = {
  apartamento: ["apartamento"],
  sacadas: ["sacada"],
  fachada: ["fachada"],
  escadas: ["escada"],
  poco_elevador: ["poco"],
  shafts: ["shaft"],
  hall: ["hall"],
  cobertura: ["cobertura", "telhado"],
  caixa_agua: ["caixa", "reservatorio"],
  garagens: ["garagem", "subsolo"],
  areas_descobertas: ["descoberta"],
  floreiras: ["floreira"],
  vistorias: ["vistoria"],
};
export function frentesCitadas(expandido: string): Set<string> {
  const ps = new Set(expandido.split(/\s+/));
  return new Set(
    Object.entries(PALAVRAS_DA_FRENTE)
      .filter(([, ws]) => ws.some((w) => ps.has(w)))
      .map(([f]) => f),
  );
}

// Apelidos que levam direto a uma atividade do apartamento (só quando o nome não cita outra frente).
export const APELIDOS: { re: RegExp; codigo: string }[] = [
  {
    re: /\bdrywall (1 2|perfil|1 etapa)\b|\bguia( e)? montante( de)? drywall\b|\bmontante( de)? drywall\b/,
    codigo: "ap.drywall-perfil",
  },
  {
    re: /\bdrywall (2 2|chapa|2 etapa)\b|\bfechamento( de| do)? drywall\b/,
    codigo: "ap.drywall-chapa",
  },
  { re: /\bretoque\b|\b3 demao\b/, codigo: "ap.retoque-pintura" },
  { re: /\bpintura 2 demao\b/, codigo: "ap.pintura-2" },
  { re: /\bpintura 1 demao\b|\bmassa corrida\b/, codigo: "ap.massa-pintura-1" },
  // piso porcelanato do apartamento não existe no sequenciamento: fica como atividade pelo nome
  // (não vai para o porcelanato da sacada nem do hall)
  { re: /^(porcelanato piso|piso porcelanato|porcelanato)$/, codigo: "" },
];

// null = sem apelido; "" = apelido que manda ficar sem código (atividade pelo nome).
export function apelidoDe(expandido: string): string | null {
  const outras = [...frentesCitadas(expandido)].filter((f) => f !== "apartamento");
  if (outras.length) return null;
  return APELIDOS.find((a) => a.re.test(expandido))?.codigo ?? null;
}

// Palavras que só dizem a frente ("sacada", "hall"…): não contam como palavra a explicar.
export const palavrasDeFrente = new Set(Object.values(PALAVRAS_DA_FRENTE).flat());
