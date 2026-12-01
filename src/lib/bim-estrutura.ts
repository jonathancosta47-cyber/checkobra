// Visualizador IFC — ligação do modelo à estrutura do empreendimento (só lógica):
//  • casar os IfcBuildingStorey com os pavimentos do CheckObra (pelo nome e pela ordem de elevação);
//  • criar pavimentos a partir do IFC;
//  • mapa categoria IFC (+ palavras do nome/tipo) → atividade do sequenciamento.

// ───────────── pavimentos ─────────────

export interface PavimentoIfc {
  localId: number;
  nome: string;
  elevacao: number | null;
}
export interface PavimentoObra {
  id: string;
  nome: string;
  ordem: number;
}
export type MotivoCasamento = "nome" | "numero" | "ordem" | "manual";
export interface Casamento {
  storeyLocalId: number;
  localId: string | null;
  motivo: MotivoCasamento | null;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
export const normalizarNome = (s: string) =>
  semAcento(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type ChavePavimento =
  | { tipo: "terreo" }
  | { tipo: "subsolo"; n: number }
  | { tipo: "cobertura" }
  | { tipo: "num"; n: number }
  | { tipo: "outro" };

// "Pavimento 5", "5º PAV", "05 - Floor", "Térreo", "Ground", "Subsolo 2", "Cobertura"…
export function chaveDoPavimento(nome: string): ChavePavimento {
  const n = normalizarNome(nome);
  const num = /(\d+)/.exec(n);
  if (/\b(subsolo|sub level|sublevel|sub|basement|garagem g)\b/.test(n))
    return { tipo: "subsolo", n: num ? Number(num[1]) : 1 };
  if (/\b(terreo|ground|entry|pilotis|rez)\b/.test(n)) return { tipo: "terreo" };
  if (/\b(cobertura|roof|atico|telhado|barrilete)\b/.test(n)) return { tipo: "cobertura" };
  if (num) return { tipo: "num", n: Number(num[1]) };
  return { tipo: "outro" };
}
const mesmaChave = (a: ChavePavimento, b: ChavePavimento) => {
  if (a.tipo !== b.tipo || a.tipo === "outro") return false;
  if (a.tipo === "num" || a.tipo === "subsolo") return a.n === (b as { n: number }).n;
  return true;
};

// Sugestão de casamento: 1) nome igual; 2) mesmo pavimento ("5º PAV" = "Pavimento 5"); 3) os que
// sobrarem, pela ordem (elevação no IFC x ordem na estrutura), se sobrar a mesma quantidade.
export function sugerirCasamento(
  storeys: PavimentoIfc[],
  pavimentos: PavimentoObra[],
): Casamento[] {
  const ordenados = [...storeys].sort((a, b) => (a.elevacao ?? 0) - (b.elevacao ?? 0));
  const livres = new Set(pavimentos.map((p) => p.id));
  const r = new Map<number, Casamento>();
  const usar = (s: PavimentoIfc, p: PavimentoObra, motivo: MotivoCasamento) => {
    r.set(s.localId, { storeyLocalId: s.localId, localId: p.id, motivo });
    livres.delete(p.id);
  };
  for (const s of ordenados) {
    const p = pavimentos.find(
      (x) => livres.has(x.id) && normalizarNome(x.nome) === normalizarNome(s.nome),
    );
    if (p) usar(s, p, "nome");
  }
  for (const s of ordenados) {
    if (r.has(s.localId)) continue;
    const k = chaveDoPavimento(s.nome);
    const p = pavimentos.find((x) => livres.has(x.id) && mesmaChave(k, chaveDoPavimento(x.nome)));
    if (p) usar(s, p, "numero");
  }
  const restantesIfc = ordenados.filter((s) => !r.has(s.localId));
  const restantesObra = pavimentos
    .filter((p) => livres.has(p.id))
    .sort((a, b) => a.ordem - b.ordem);
  if (restantesIfc.length && restantesIfc.length === restantesObra.length)
    restantesIfc.forEach((s, k) => usar(s, restantesObra[k]!, "ordem"));
  return ordenados.map(
    (s) => r.get(s.localId) ?? { storeyLocalId: s.localId, localId: null, motivo: null },
  );
}

export const ROTULO_MOTIVO: Record<MotivoCasamento, string> = {
  nome: "mesmo nome",
  numero: "mesmo pavimento",
  ordem: "pela ordem",
  manual: "escolhido",
};

// Pavimentos a criar na estrutura, na ordem da elevação (nome do IFC; sem nome: "Pavimento N").
export function pavimentosParaCriar(storeys: PavimentoIfc[]) {
  return [...storeys]
    .sort((a, b) => (a.elevacao ?? 0) - (b.elevacao ?? 0))
    .map((s, k) => ({
      storeyLocalId: s.localId,
      nome: s.nome.trim() || `Pavimento ${k + 1}`,
      ordem: k + 1,
    }));
}

// ───────────── categorias → atividades ─────────────

export interface RegraMapa {
  categoria: string; // IFCWALL
  palavras: string; // "concreto|estrutural" (vazio = qualquer)
  atividade: string; // código do sequenciamento
}

export const MAPA_PADRAO: RegraMapa[] = [
  {
    categoria: "IFCWALL",
    palavras: "concreto|concrete|estrutur|shear|cortina",
    atividade: "ap.estrutura",
  },
  { categoria: "IFCWALL", palavras: "", atividade: "ap.alvenaria" },
  {
    categoria: "IFCWALLSTANDARDCASE",
    palavras: "concreto|concrete|estrutur|shear|cortina",
    atividade: "ap.estrutura",
  },
  { categoria: "IFCWALLSTANDARDCASE", palavras: "", atividade: "ap.alvenaria" },
  {
    categoria: "IFCSLAB",
    palavras: "contrapiso|screed|regulariza|piso|floor finish",
    atividade: "ap.contrapiso-seco",
  },
  { categoria: "IFCSLAB", palavras: "", atividade: "ap.estrutura" },
  { categoria: "IFCCOLUMN", palavras: "", atividade: "ap.estrutura" },
  { categoria: "IFCBEAM", palavras: "", atividade: "ap.estrutura" },
  { categoria: "IFCMEMBER", palavras: "", atividade: "ap.estrutura" },
  { categoria: "IFCREINFORCINGBAR", palavras: "", atividade: "ap.estrutura" },
  { categoria: "IFCFOOTING", palavras: "", atividade: "inf.fund-superficiais" },
  { categoria: "IFCPILE", palavras: "", atividade: "inf.fund-profundas" },
  { categoria: "IFCWINDOW", palavras: "", atividade: "ap.esquadrias-aluminio" },
  { categoria: "IFCCURTAINWALL", palavras: "", atividade: "ap.esquadrias-aluminio" },
  { categoria: "IFCDOOR", palavras: "corta fogo|corta-fogo|pcf|fire", atividade: "esc.pcf" },
  { categoria: "IFCDOOR", palavras: "", atividade: "ap.esquadrias-madeira" },
  {
    categoria: "IFCCOVERING",
    palavras: "ceramic|ceramica|porcelanato|revestimento|tile|azulejo",
    atividade: "ap.ceramica",
  },
  { categoria: "IFCCOVERING", palavras: "", atividade: "ap.forro-gesso" },
  { categoria: "IFCRAILING", palavras: "", atividade: "sac.guarda-corpo" },
  { categoria: "IFCSTAIR", palavras: "", atividade: "esc.contrapiso" },
  { categoria: "IFCSTAIRFLIGHT", palavras: "", atividade: "esc.contrapiso" },
  { categoria: "IFCROOF", palavras: "", atividade: "cob.cobertura" },
  { categoria: "IFCPIPESEGMENT", palavras: "", atividade: "ap.prumada-hid" },
  { categoria: "IFCPIPEFITTING", palavras: "", atividade: "ap.prumada-hid" },
  { categoria: "IFCVALVE", palavras: "", atividade: "ap.prumada-hid" },
  { categoria: "IFCFLOWSEGMENT", palavras: "", atividade: "ap.prumada-hid" },
  { categoria: "IFCFLOWFITTING", palavras: "", atividade: "ap.prumada-hid" },
  { categoria: "IFCSANITARYTERMINAL", palavras: "", atividade: "ap.loucas" },
  { categoria: "IFCDUCTSEGMENT", palavras: "", atividade: "ap.infra-ac" },
  { categoria: "IFCDUCTFITTING", palavras: "", atividade: "ap.infra-ac" },
  { categoria: "IFCCABLECARRIERSEGMENT", palavras: "", atividade: "ap.infra-eletrica-alv" },
  { categoria: "IFCCABLECARRIERFITTING", palavras: "", atividade: "ap.infra-eletrica-alv" },
  { categoria: "IFCCABLESEGMENT", palavras: "", atividade: "ap.fiacao" },
  { categoria: "IFCLIGHTFIXTURE", palavras: "", atividade: "ap.luminarias" },
  { categoria: "IFCOUTLET", palavras: "", atividade: "ap.acab-eletricos" },
  { categoria: "IFCSWITCHINGDEVICE", palavras: "", atividade: "ap.acab-eletricos" },
];

export const mapaEmUso = (daEmpresa: RegraMapa[]) => (daEmpresa.length ? daEmpresa : MAPA_PADRAO);

const contemPalavra = (texto: string, palavras: string) => {
  const t = normalizarNome(texto);
  return palavras
    .split("|")
    .map((p) => normalizarNome(p))
    .filter(Boolean)
    .some((p) => t.includes(p));
};

// Atividade do elemento: primeiro as regras com palavras que aparecem no nome/tipo, depois a regra
// geral da categoria.
export function atividadeDoElemento(
  categoria: string | null | undefined,
  nomeTipo: string,
  mapa: RegraMapa[],
) {
  if (!categoria) return null;
  const cat = categoria.toUpperCase();
  const daCategoria = mapa.filter((r) => r.categoria === cat);
  const comPalavra = daCategoria.find(
    (r) => r.palavras.trim() && contemPalavra(nomeTipo, r.palavras),
  );
  return (comPalavra ?? daCategoria.find((r) => !r.palavras.trim()))?.atividade ?? null;
}

export function problemaDaRegra(r: RegraMapa, existentes: RegraMapa[]): string | null {
  if (!/^IFC[A-Z0-9]+$/.test(r.categoria.trim().toUpperCase()))
    return "Categoria IFC inválida (ex.: IFCWALL).";
  if (!r.atividade.trim()) return "Escolha a atividade.";
  const igual = existentes.some(
    (e) =>
      e.categoria === r.categoria.toUpperCase() &&
      normalizarNome(e.palavras) === normalizarNome(r.palavras),
  );
  return igual ? "Já existe uma regra para essa categoria e essas palavras." : null;
}
