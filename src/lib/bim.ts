// Visualizador IFC (BIM) — só lógica: validação do arquivo, schema do IFC, tamanhos e limite de
// envio, revisões, estados do envio (com progresso total), categorias IFC em português, árvore do
// modelo (por pavimento e por categoria) e formatação das propriedades de um elemento.

// ───────────── disciplinas e status ─────────────

export const DISCIPLINAS = [
  { v: "arquitetura", l: "Arquitetura" },
  { v: "estrutura", l: "Estrutura" },
  { v: "hidraulica", l: "Hidráulica" },
  { v: "eletrica", l: "Elétrica" },
  { v: "climatizacao", l: "Climatização" },
  { v: "incendio", l: "Incêndio" },
  { v: "outra", l: "Outra" },
] as const;
export type Disciplina = (typeof DISCIPLINAS)[number]["v"];
export const rotuloDisciplina = (d: string) => DISCIPLINAS.find((x) => x.v === d)?.l ?? d;

export type StatusModelo = "enviando" | "convertendo" | "pronto" | "erro";
export const ROTULO_STATUS_MODELO: Record<StatusModelo, string> = {
  enviando: "Enviando",
  convertendo: "Convertendo",
  pronto: "Pronto",
  erro: "Erro",
};

// ───────────── arquivo ─────────────

export const LIMITE_PADRAO_MB = 50; // limite global de arquivo do plano gratuito do Supabase

// Limite de envio (MB): VITE_BIM_LIMITE_MB (precisa ser ≤ Global file size limit do Supabase).
export function limiteEnvioBytes(valorEnv?: string | undefined) {
  const n = Number(valorEnv);
  return (Number.isFinite(n) && n > 0 ? n : LIMITE_PADRAO_MB) * 1024 * 1024;
}
export const LIMITE_ENVIO = limiteEnvioBytes(
  import.meta.env["VITE_BIM_LIMITE_MB"] as string | undefined,
);

export function formatarTamanho(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb.toLocaleString("pt-BR", { maximumFractionDigits: gb < 10 ? 1 : 0 })} GB`;
  }
  return `${mb.toLocaleString("pt-BR", { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

export const rotuloLimite = (limite: number) => `Limite por arquivo: ${formatarTamanho(limite)}`;

// Arquivo grande demais. origem "app": passou do VITE_BIM_LIMITE_MB; "supabase": o Storage
// recusou (Global file size limit menor). Nos dois casos dá para tentar o plano B (só o .frag).
export class LimiteExcedido extends Error {
  constructor(
    mensagem: string,
    readonly origem: "app" | "supabase",
  ) {
    super(mensagem);
    this.name = "LimiteExcedido";
  }
}

export const mensagemLimiteApp = (tamanho: number, limite: number, oQue = "O IFC compactado") =>
  `${oQue} ficou com ${formatarTamanho(tamanho)} e o limite configurado no CheckObra é ${formatarTamanho(limite)}. Peça ao administrador para aumentar VITE_BIM_LIMITE_MB (e o limite do Supabase).`;

export const mensagemRecusaSupabase = (tamanho: number) =>
  `O Supabase recusou o arquivo: o limite global de arquivo do projeto é menor que ${formatarTamanho(tamanho)}. Ajuste em Supabase › Storage › Settings › Global file size limit.`;

// Erro do upload (TUS) é a recusa de tamanho do Supabase? (HTTP 413 ou a mensagem do Storage)
export function ehRecusaDeTamanho(status: number | null | undefined, mensagem: string) {
  return (
    status === 413 || /payload too large|exceeded the maximum allowed size|\b413\b/i.test(mensagem)
  );
}

// Plano B: o IFC não coube, mas dá para tentar guardar só o modelo convertido.
export const oferecePlanoB = (e: unknown) => e instanceof LimiteExcedido;

// O IFC é compactado antes de enviar (cai para 10–25%): o limite do plano vale para o compactado.
// Acima deste múltiplo do limite, nem compactado costuma caber.
export const FATOR_COMPACTACAO_MAXIMO = 6;
export const maiorIfcAceito = (limite: number) => limite * FATOR_COMPACTACAO_MAXIMO;

export function validarArquivoIfc(nome: string, tamanho: number, limite: number): string | null {
  if (!/\.ifc$/i.test(nome.trim()))
    return "Escolha um arquivo .ifc (IFC exportado do Revit, ArchiCAD, Tekla…). Arquivos .ifczip não são aceitos: descompacte antes.";
  if (tamanho <= 0) return "O arquivo está vazio.";
  if (tamanho > maiorIfcAceito(limite))
    return `O arquivo tem ${formatarTamanho(tamanho)}. Mesmo compactado ele não deve caber no limite configurado no CheckObra (${formatarTamanho(limite)} por arquivo): o maior IFC aceito é de cerca de ${formatarTamanho(maiorIfcAceito(limite))}. Peça ao administrador para aumentar VITE_BIM_LIMITE_MB (e o limite do Supabase).`;
  return null;
}

// Depois de compactar: confere o tamanho real que vai para o Supabase.
export function validarCompactado(tamanhoCompactado: number, limite: number): string | null {
  return tamanhoCompactado <= limite ? null : mensagemLimiteApp(tamanhoCompactado, limite);
}

// Converter IFCs muito grandes pesa na memória do navegador.
export const LIMITE_MEMORIA_CONVERSAO = 400 * 1024 * 1024;
export const avisoConversaoPesada = (tamanho: number) =>
  tamanho >= LIMITE_MEMORIA_CONVERSAO
    ? "Arquivo grande: a conversão usa bastante memória. Faça o envio num computador (8 GB de RAM ou mais), não no celular."
    : null;

// Cabeçalho STEP: começa com ISO-10303-21 e traz FILE_SCHEMA(('IFC4')).
export const pareceIfc = (inicio: string) => inicio.trimStart().startsWith("ISO-10303-21");

export type SchemaIfc = "IFC2X3" | "IFC4" | "IFC4X3";
export function lerSchemaIfc(cabecalho: string): SchemaIfc | null {
  const m = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(cabecalho);
  if (!m) return null;
  const s = m[1]!.toUpperCase().replace(/\s/g, "");
  if (s.startsWith("IFC4X3")) return "IFC4X3";
  if (s.startsWith("IFC4")) return "IFC4";
  if (s.startsWith("IFC2X3")) return "IFC2X3";
  return null;
}

export function nomeSugerido(arquivo: string) {
  return arquivo
    .replace(/\.ifc$/i, "")
    .replace(/[_]+/g, " ")
    .trim()
    .slice(0, 120);
}

// ───────────── revisões ─────────────

// R00 → R01, R9 → R10, "Rev 3" → "Rev 4"; sem número: acrescenta " 2".
export function proximaRevisao(existentes: string[]): string {
  if (!existentes.length) return "R00";
  let melhor = { prefixo: "R", n: -1, largura: 2 };
  for (const r of existentes) {
    const m = /^(.*?)(\d+)$/.exec(r.trim());
    if (m && Number(m[2]) > melhor.n)
      melhor = { prefixo: m[1]!, n: Number(m[2]), largura: m[2]!.length };
  }
  if (melhor.n < 0) return `${existentes[0]!.trim()} 2`;
  return `${melhor.prefixo}${String(melhor.n + 1).padStart(melhor.largura, "0")}`;
}

export interface ModeloResumo {
  id: string;
  grupo_id: string;
  nome: string;
  disciplina: string;
  revisao: string;
  status: string;
  created_at: string;
}

// Agrupa as revisões (a mais nova primeiro) e ordena por disciplina e nome.
export function agruparRevisoes<T extends ModeloResumo>(modelos: T[]) {
  const grupos = new Map<string, T[]>();
  for (const m of modelos) grupos.set(m.grupo_id, [...(grupos.get(m.grupo_id) ?? []), m]);
  const ordemDisc = (d: string) => {
    const i = DISCIPLINAS.findIndex((x) => x.v === d);
    return i < 0 ? 99 : i;
  };
  return [...grupos.values()]
    .map((revs) => {
      const ordenadas = [...revs].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { atual: ordenadas[0]!, anteriores: ordenadas.slice(1) };
    })
    .sort(
      (a, b) =>
        ordemDisc(a.atual.disciplina) - ordemDisc(b.atual.disciplina) ||
        a.atual.nome.localeCompare(b.atual.nome, "pt-BR"),
    );
}

// ───────────── envio ─────────────

export type FaseEnvio =
  | "validando"
  | "compactando"
  | "enviando_ifc"
  | "convertendo"
  | "enviando_frag"
  | "pronto"
  | "erro";
export const ROTULO_FASE: Record<FaseEnvio, string> = {
  validando: "Conferindo o arquivo",
  compactando: "Compactando o IFC",
  enviando_ifc: "Enviando o IFC",
  convertendo: "Convertendo para visualização",
  enviando_frag: "Enviando o modelo convertido",
  pronto: "Pronto",
  erro: "Erro",
};
// peso de cada fase no progresso total (soma 100)
const PESO: Record<FaseEnvio, [number, number]> = {
  validando: [0, 2],
  compactando: [2, 8],
  enviando_ifc: [8, 45],
  convertendo: [45, 90],
  enviando_frag: [90, 100],
  pronto: [100, 100],
  erro: [0, 0],
};
export function progressoTotal(fase: FaseEnvio, fracao: number) {
  const [de, ate] = PESO[fase];
  const f = Math.max(0, Math.min(1, fracao));
  return Math.round(de + (ate - de) * f);
}

// Aviso antes de abrir no celular: modelos convertidos acima de ~40 MB pesam na memória.
export const LIMITE_CELULAR_FRAG = 40 * 1024 * 1024;
export function avisoModeloGrande(tamanhoFrag: number | null, celular: boolean): string | null {
  if (!celular || !tamanhoFrag || tamanhoFrag < LIMITE_CELULAR_FRAG) return null;
  return `Este modelo tem ${formatarTamanho(tamanhoFrag)} depois de convertido. No celular ele pode demorar a abrir ou travar o navegador.`;
}

export const caminhoArquivo = (
  empresaId: string,
  empreendimentoId: string,
  modeloId: string,
  ext: "ifc" | "ifc.gz" | "frag",
) => `${empresaId}/${empreendimentoId}/${modeloId}/modelo.${ext}`;

// ───────────── categorias IFC ─────────────

const CATEGORIAS: Record<string, string> = {
  IFCWALL: "Paredes",
  IFCWALLSTANDARDCASE: "Paredes",
  IFCCURTAINWALL: "Fachadas-cortina",
  IFCSLAB: "Lajes",
  IFCCOLUMN: "Pilares",
  IFCBEAM: "Vigas",
  IFCFOOTING: "Fundações",
  IFCPILE: "Estacas",
  IFCDOOR: "Portas",
  IFCWINDOW: "Janelas",
  IFCSTAIR: "Escadas",
  IFCSTAIRFLIGHT: "Lances de escada",
  IFCRAMP: "Rampas",
  IFCRAMPFLIGHT: "Lances de rampa",
  IFCROOF: "Coberturas",
  IFCRAILING: "Guarda-corpos",
  IFCCOVERING: "Revestimentos e forros",
  IFCPLATE: "Placas",
  IFCMEMBER: "Perfis",
  IFCBUILDINGELEMENTPROXY: "Elementos genéricos",
  IFCFURNISHINGELEMENT: "Mobiliário",
  IFCFURNITURE: "Mobiliário",
  IFCSPACE: "Ambientes",
  IFCOPENINGELEMENT: "Aberturas",
  IFCREINFORCINGBAR: "Armaduras",
  IFCPIPESEGMENT: "Tubulações",
  IFCPIPEFITTING: "Conexões de tubulação",
  IFCDUCTSEGMENT: "Dutos",
  IFCDUCTFITTING: "Conexões de duto",
  IFCCABLECARRIERSEGMENT: "Eletrocalhas e eletrodutos",
  IFCCABLESEGMENT: "Cabos",
  IFCFLOWTERMINAL: "Terminais (louças, luminárias…)",
  IFCSANITARYTERMINAL: "Louças sanitárias",
  IFCLIGHTFIXTURE: "Luminárias",
  IFCOUTLET: "Tomadas",
  IFCSWITCHINGDEVICE: "Interruptores",
  IFCVALVE: "Registros e válvulas",
  IFCFLOWSEGMENT: "Segmentos de instalação",
  IFCFLOWFITTING: "Conexões de instalação",
  IFCDISTRIBUTIONELEMENT: "Instalações",
  IFCBUILDINGSTOREY: "Pavimentos",
  IFCSITE: "Terreno",
  IFCBUILDING: "Edifício",
};
export function rotuloCategoria(cat: string | null | undefined) {
  if (!cat) return "Sem categoria";
  const c = cat.toUpperCase();
  return CATEGORIAS[c] ?? c.replace(/^IFC/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
}

// ───────────── árvore ─────────────

export interface NoEspacial {
  category: string | null;
  localId: number | null;
  children?: NoEspacial[];
}
export interface Pavimento {
  localId: number;
  nome: string;
  elevacao: number | null;
}
export interface GrupoArvore {
  chave: string;
  rotulo: string;
  ids: number[];
  filhos: { chave: string; rotulo: string; ids: number[] }[];
}

// Todos os itens abaixo de um nó da árvore espacial (os nós "categoria" agrupam os elementos).
function idsAbaixo(n: NoEspacial, saida: number[] = []) {
  for (const f of n.children ?? []) {
    if (f.localId !== null) saida.push(f.localId);
    idsAbaixo(f, saida);
  }
  return saida;
}

// Nós de pavimento na árvore espacial. No Fragments, o nó "IFCBUILDINGSTOREY" agrupa os pavimentos
// (localId nulo) e cada filho com localId é um pavimento; aceita também o nó do próprio pavimento.
function nosDePavimento(raiz: NoEspacial) {
  const r: NoEspacial[] = [];
  const visitar = (n: NoEspacial) => {
    if (n.category?.toUpperCase() === "IFCBUILDINGSTOREY") {
      if (n.localId !== null) r.push(n);
      else for (const f of n.children ?? []) if (f.localId !== null) r.push(f);
    }
    n.children?.forEach(visitar);
  };
  visitar(raiz);
  return r;
}

// Pavimentos da árvore espacial, na ordem da elevação (do mais baixo ao mais alto).
export function pavimentosDaArvore(
  raiz: NoEspacial,
  nomes: Map<number, { nome: string; elevacao: number | null }>,
) {
  return nosDePavimento(raiz)
    .map((n, k) => {
      const d = nomes.get(n.localId!);
      return {
        localId: n.localId!,
        nome: d?.nome || `Pavimento ${k + 1}`,
        elevacao: d?.elevacao ?? null,
      };
    })
    .sort((a, b) => (a.elevacao ?? 0) - (b.elevacao ?? 0));
}

// Por pavimento: cada pavimento com os seus elementos agrupados por categoria.
export function arvorePorPavimento(
  raiz: NoEspacial,
  pavimentos: Pavimento[],
  categoriaDe: (id: number) => string | null | undefined,
): GrupoArvore[] {
  const noDoPav = new Map(nosDePavimento(raiz).map((n) => [n.localId!, n]));
  return pavimentos.map((p) => {
    const ids = idsAbaixo(noDoPav.get(p.localId) ?? { category: null, localId: null }).filter(
      (id) => categoriaDe(id),
    );
    return {
      chave: `pav:${p.localId}`,
      rotulo: p.nome,
      ids,
      filhos: agruparPorCategoria(ids, categoriaDe, `pav:${p.localId}`),
    };
  });
}

function agruparPorCategoria(
  ids: number[],
  categoriaDe: (id: number) => string | null | undefined,
  prefixo: string,
) {
  const m = new Map<string, number[]>();
  for (const id of ids) {
    const r = rotuloCategoria(categoriaDe(id));
    if (r === "Aberturas" || r === "Ambientes") continue; // não têm o que mostrar
    m.set(r, [...(m.get(r) ?? []), id]);
  }
  return [...m.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([rotulo, lista]) => ({ chave: `${prefixo}:${rotulo}`, rotulo, ids: lista }));
}

// Por categoria (todas as categorias do modelo, com os ids).
export function arvorePorCategoria(porCategoria: Record<string, number[]>): GrupoArvore[] {
  const m = new Map<string, number[]>();
  for (const [cat, ids] of Object.entries(porCategoria)) {
    const r = rotuloCategoria(cat);
    if (["Aberturas", "Ambientes", "Pavimentos", "Terreno", "Edifício"].includes(r) || !ids.length)
      continue;
    m.set(r, [...(m.get(r) ?? []), ...ids]);
  }
  return [...m.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([rotulo, ids]) => ({ chave: `cat:${rotulo}`, rotulo, ids, filhos: [] }));
}

// ───────────── propriedades ─────────────

export interface AtributoItem {
  value: unknown;
  type?: string;
}
export interface DadosItem {
  [nome: string]: AtributoItem | DadosItem[];
}
export interface SecaoPropriedades {
  titulo: string;
  linhas: { rotulo: string; valor: string }[];
}

const ehAtributo = (x: unknown): x is AtributoItem =>
  !!x && typeof x === "object" && "value" in (x as object);
const valorDe = (d: DadosItem | undefined, k: string) => {
  const a = d?.[k];
  return ehAtributo(a) ? a.value : undefined;
};
const texto = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "number")
    return Number.isInteger(v)
      ? String(v)
      : v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  return String(v);
};
const lista = (d: DadosItem | undefined, k: string) => {
  const a = d?.[k];
  return Array.isArray(a) ? a : [];
};

const QUANTIDADES: [string, string][] = [
  ["LengthValue", "m"],
  ["AreaValue", "m²"],
  ["VolumeValue", "m³"],
  ["CountValue", ""],
  ["WeightValue", "kg"],
];

// Seções do painel: identificação (nome, categoria, GlobalId, pavimento, material), psets e quantidades.
export function formatarPropriedades(d: DadosItem, pavimento?: string): SecaoPropriedades[] {
  const ident: SecaoPropriedades = { titulo: "Identificação", linhas: [] };
  const add = (s: SecaoPropriedades, rotulo: string, v: unknown) => {
    const t = texto(v);
    if (t) s.linhas.push({ rotulo, valor: t });
  };
  add(ident, "Nome", valorDe(d, "Name"));
  add(ident, "Categoria", rotuloCategoria(String(valorDe(d, "_category") ?? "")));
  add(ident, "Tipo", valorDe(d, "ObjectType"));
  add(ident, "GlobalId", valorDe(d, "_guid") ?? valorDe(d, "GlobalId"));
  add(ident, "Pavimento", pavimento ?? valorDe(lista(d, "ContainedInStructure")[0], "Name"));
  add(ident, "Descrição", valorDe(d, "Description"));
  add(ident, "Tag", valorDe(d, "Tag"));
  const materiais = new Set<string>();
  const vistos = new Set<DadosItem>();
  const coletarMateriais = (n: DadosItem, nivel = 0) => {
    if (nivel > 6 || vistos.has(n)) return; // as relações do IFC podem ser circulares
    vistos.add(n);
    const cat = String(valorDe(n, "_category") ?? "").toUpperCase();
    if (
      cat.startsWith("IFCMATERIAL") &&
      !cat.includes("USAGE") &&
      !cat.includes("SET") &&
      valorDe(n, "Name")
    )
      materiais.add(String(valorDe(n, "Name")));
    for (const v of Object.values(n))
      if (Array.isArray(v)) v.forEach((x) => coletarMateriais(x, nivel + 1));
  };
  lista(d, "HasAssociations").forEach((x) => coletarMateriais(x));
  if (materiais.size) ident.linhas.push({ rotulo: "Material", valor: [...materiais].join(", ") });

  const secoes: SecaoPropriedades[] = [ident];
  for (const def of lista(d, "IsDefinedBy")) {
    const cat = String(valorDe(def, "_category") ?? "").toUpperCase();
    const titulo =
      texto(valorDe(def, "Name")) ||
      (cat === "IFCELEMENTQUANTITY" ? "Quantidades" : "Propriedades");
    const s: SecaoPropriedades = { titulo, linhas: [] };
    for (const p of lista(def, "HasProperties"))
      add(s, texto(valorDe(p, "Name")) || "—", valorDe(p, "NominalValue"));
    for (const q of lista(def, "Quantities")) {
      const nome = texto(valorDe(q, "Name")) || "—";
      for (const [k, un] of QUANTIDADES) {
        const v = valorDe(q, k);
        if (typeof v === "number")
          s.linhas.push({ rotulo: nome, valor: `${texto(v)}${un ? ` ${un}` : ""}` });
      }
    }
    if (s.linhas.length) secoes.push(s);
  }
  return secoes;
}
