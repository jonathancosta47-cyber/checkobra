// Vínculo automático cronograma × tarefas do Prazo. O cronograma e as tarefas são as mesmas
// lp_tarefas; aqui ficam só regras puras:
//  • extrair torre, pavimento e atividade de cada item (pelo local, pelo nome e pela EAP), com as
//    regras de de/para da obra;
//  • casar os itens de um arquivo reimportado com as linhas que já existem (primeiro pelo UID do
//    MS Project, depois pela chave torre + pavimento + atividade; empate → datas mais próximas);
//  • achar tarefas do Prazo que repetem um item do cronograma (para fundir);
//  • datas reais (primeiro avanço e conclusão).

import { caminhoDoLocal, type Local } from "./empreendimentos";

// ───────────── texto ─────────────

export const normalizarTexto = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[º°ª]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// ───────────── pavimento ─────────────

// Padrões de pavimento no texto já normalizado. A ordem importa (caixa d'água antes de "agua").
const PADROES_PAV: { re: RegExp; chave: (m: RegExpMatchArray) => string }[] = [
  { re: /\b(?:caixas? d ?agua|cx d ?agua|reservatorio superior)\b/, chave: () => "caixa_dagua" },
  { re: /\bbarrilete\b/, chave: () => "barrilete" },
  { re: /\b(?:cobertura|telhado)\b/, chave: () => "cobertura" },
  { re: /\batico\b/, chave: () => "atico" },
  { re: /\bmezanino\b/, chave: () => "mezanino" },
  { re: /\b(?:terreo|pilotis)\b/, chave: () => "terreo" },
  {
    re: /\b(?:subsolo|ss)\s*(\d{1,2})?\b|\b(\d{1,2})\s*o?\s*subsolo\b/,
    chave: (m) => `subsolo:${Number(m[1] ?? m[2] ?? 1)}`,
  },
  {
    re: /\b(?:pavimento|pav|andar|piso)\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:o|a)?\s*(?:pavimentos?|pav|andar|piso)\b/,
    chave: (m) => `pav:${Number(m[1] ?? m[2])}`,
  },
];

// Chave canônica: "terreo", "cobertura", "caixa_dagua", "barrilete", "atico", "mezanino",
// "subsolo:1", "pav:12". Um número sozinho ("12") também vale como pavimento.
export function chavePavimento(texto: string): string | null {
  const n = normalizarTexto(texto);
  if (!n) return null;
  if (/^\d{1,3}$/.test(n)) return Number(n) === 0 ? "terreo" : `pav:${Number(n)}`;
  for (const p of PADROES_PAV) {
    const m = n.match(p.re);
    if (m) return p.chave(m);
  }
  return null;
}

export function rotuloPavimento(chave: string): string {
  const fixos: Record<string, string> = {
    terreo: "Térreo",
    cobertura: "Cobertura",
    caixa_dagua: "Caixa d'água",
    barrilete: "Barrilete",
    atico: "Ático",
    mezanino: "Mezanino",
  };
  if (fixos[chave]) return fixos[chave];
  const [tipo, n] = chave.split(":");
  if (tipo === "pav") return `${String(n).padStart(2, "0")}º Pav.`;
  if (tipo === "subsolo") return `Subsolo ${n}`;
  return chave;
}

// De cima para baixo: Cobertura, Caixa d'água, Barrilete, Ático, último … 01, Mezanino, Térreo,
// Subsolo 1, Subsolo 2…  (maior número = mais alto)
export function alturaPavimento(chave: string): number {
  const fixos: Record<string, number> = {
    cobertura: 5000,
    caixa_dagua: 4900,
    barrilete: 4800,
    atico: 4700,
    mezanino: 1000.5,
    terreo: 1000,
  };
  if (chave in fixos) return fixos[chave]!;
  const [tipo, n] = chave.split(":");
  if (tipo === "pav") return 1000 + Number(n);
  if (tipo === "subsolo") return 1000 - Number(n);
  return -10_000; // desconhecido vai para o fim
}

// ───────────── torre ─────────────

const RE_TORRE = /\b(torre|bloco|edificio|ed)\s+([a-z]|\d{1,2})\b/;
export function chaveTorre(texto: string): string | null {
  const m = normalizarTexto(texto).match(RE_TORRE);
  if (!m) return null;
  return `${m[1] === "bloco" ? "bloco" : "torre"} ${m[2]}`;
}
export const rotuloTorre = (chave: string) =>
  chave
    ? chave.replace(
        /^(\w)(\w*) (\w+)$/,
        (_, a: string, b: string, c: string) => `${a.toUpperCase()}${b} ${c.toUpperCase()}`,
      )
    : "";

// ───────────── atividade ─────────────

// Tira do nome os pedaços que falam de pavimento e torre ("Alvenaria - 12º Pav." → "Alvenaria").
export function nomeSemLocal(nome: string): string {
  const partes = nome
    .split(/\s+[-–—|/]\s+|[()[\]]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const fica = partes.filter((p) => !chavePavimento(p) && !chaveTorre(p));
  let s = (fica.length ? fica : partes).join(" - ");
  // pavimento colado no meio do texto ("Alvenaria 12º pavimento")
  s = s
    .replace(
      /\b(?:no|na|do|da|em)?\s*\d{1,3}\s*[º°ªo]?\s*(?:pavimentos?|pav\.?|andar|piso)(?=\s|$)/gi,
      " ",
    )
    .replace(/\b(?:pavimento|pav\.?|andar|piso)\s*\d{1,3}\b/gi, " ")
    .replace(
      /\b(?:no|na|do|da|em)?\s*(?:t[ée]rreo|cobertura|barrilete|subsolo\s*\d{0,2})(?=\s|$)/gi,
      " ",
    )
    .replace(/\b(?:torre|bloco)\s+(?:[a-z]|\d{1,2})\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—,.:]+|[\s\-–—,.:]+$/g, "")
    .trim();
  return s;
}

export interface AtividadeSeq {
  codigo: string;
  nome: string;
  frente: string;
}

export interface Regras {
  atividade: Map<string, string>; // texto normalizado → código da sequência ou atividade
  pavimento: Map<string, string>; // texto normalizado → chave do pavimento
}
export const semRegras = (): Regras => ({ atividade: new Map(), pavimento: new Map() });
export function regrasDe(lista: { tipo: string; de: string; para: string }[]): Regras {
  const r = semRegras();
  for (const x of lista) (x.tipo === "pavimento" ? r.pavimento : r.atividade).set(x.de, x.para);
  return r;
}

// Chave da atividade a partir do nome: regra da obra → atividade da sequência com o mesmo nome →
// nome normalizado sem o pavimento.
export function chaveAtividade(nome: string, seq: AtividadeSeq[], regras: Regras): string {
  const base = normalizarTexto(nomeSemLocal(nome));
  if (!base) return "";
  const r = regras.atividade.get(base);
  if (r) return r;
  const s = seq.find((a) => normalizarTexto(a.nome) === base);
  return s ? s.codigo : base;
}

export interface ItemParaChave {
  nome: string;
  codigoSequencia: string;
  local: string[]; // nomes do caminho do local, da raiz para a folha (Torre A › 12º pavimento)
  localTexto?: string; // texto do lote/local como veio no arquivo ("10º PAV OESTE")
  ancestrais: string[]; // nomes dos resumos da EAP, do mais próximo para o mais distante
}
export interface Chaves {
  torre: string;
  pavimento: string;
  atividade: string;
}

function pavimentoDoTexto(texto: string, regras: Regras): string | null {
  const n = normalizarTexto(texto);
  if (!n) return null;
  const direto = regras.pavimento.get(n);
  if (direto) return direto;
  for (const [de, para] of regras.pavimento)
    if (new RegExp(`(^| )${de.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(n)) return para;
  return chavePavimento(texto);
}

export function extrairChaves(item: ItemParaChave, seq: AtividadeSeq[], regras: Regras): Chaves {
  const fontes = [
    ...[...item.local].reverse(),
    ...(item.localTexto ? [item.localTexto] : []),
    item.nome,
    ...item.ancestrais,
  ];
  let pavimento = "";
  for (const f of fontes) {
    const p = pavimentoDoTexto(f, regras);
    if (p) {
      pavimento = p;
      break;
    }
  }
  let torre = "";
  for (const f of [...item.local, item.localTexto ?? "", item.nome, ...item.ancestrais]) {
    const t = chaveTorre(f);
    if (t) {
      torre = t;
      break;
    }
  }
  let atividade = item.codigoSequencia.trim();
  if (!atividade) {
    atividade = chaveAtividade(item.nome, seq, regras);
    // nome que é só o pavimento ("12º Pavimento" dentro de "Alvenaria"): a atividade vem da EAP
    if (!atividade || (normalizarTexto(item.nome) && !normalizarTexto(nomeSemLocal(item.nome)))) {
      atividade = "";
      for (const a of item.ancestrais) {
        if (chavePavimento(a) && !normalizarTexto(nomeSemLocal(a))) continue;
        if (chaveTorre(a) && !normalizarTexto(nomeSemLocal(a))) continue;
        atividade = chaveAtividade(a, seq, regras);
        if (atividade) break;
      }
    }
  }
  return { torre, pavimento, atividade };
}

// Nome para mostrar da atividade: o da sequência ou o nome do item sem o pavimento.
export function rotuloDaAtividade(chave: string, seq: AtividadeSeq[], exemplo?: string): string {
  const s = seq.find((a) => a.codigo === chave);
  if (s) return s.nome;
  const e = exemplo ? nomeSemLocal(exemplo) : "";
  if (e) return e;
  return chave.charAt(0).toUpperCase() + chave.slice(1);
}

// ───────────── casamento ─────────────

export interface Candidata {
  id: string;
  uid: string | null;
  torre: string;
  pavimento: string;
  atividade: string;
  inicio: string;
  termino: string;
}

const dias = (a: string, b: string) =>
  Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5;
const distancia = (
  a: { inicio: string; termino: string },
  b: { inicio: string; termino: string },
) => dias(a.inicio, b.inicio) + dias(a.termino, b.termino);
const chaveDe = (x: { torre: string; pavimento: string; atividade: string }) =>
  `${x.torre}|${x.pavimento}|${x.atividade}`;
const temChave = (x: { pavimento: string; atividade: string }) => !!x.pavimento && !!x.atividade;

export interface ItemNovo {
  chave: string; // UID do MS Project (ou nº da linha)
  torre: string;
  pavimento: string;
  atividade: string;
  inicio: string;
  termino: string;
}

export interface Casamento {
  pares: Map<string, string>; // chave do item novo → id da linha existente
  porUid: number;
  porChave: number;
  foraDoCronograma: string[]; // linhas com UID que não vieram no arquivo
}

// Reimportação: casa primeiro pelo UID, depois pela chave (só com linhas sem UID ou com UID que não
// está no arquivo); empate → datas mais próximas. Nada é casado duas vezes.
export function casarImportacao(novos: ItemNovo[], existentes: Candidata[]): Casamento {
  const pares = new Map<string, string>();
  const usadas = new Set<string>();
  const porUidExistente = new Map(existentes.filter((e) => e.uid).map((e) => [e.uid!, e]));
  let porUid = 0;
  for (const n of novos) {
    const e = porUidExistente.get(n.chave);
    if (e && !usadas.has(e.id)) {
      pares.set(n.chave, e.id);
      usadas.add(e.id);
      porUid++;
    }
  }
  const uidsDoArquivo = new Set(novos.map((n) => n.chave));
  const livres = new Map<string, Candidata[]>();
  for (const e of existentes) {
    if (usadas.has(e.id) || !temChave(e)) continue;
    if (e.uid && uidsDoArquivo.has(e.uid)) continue;
    const k = chaveDe(e);
    livres.set(k, [...(livres.get(k) ?? []), e]);
  }
  let porChave = 0;
  for (const n of novos) {
    if (pares.has(n.chave) || !temChave(n)) continue;
    const lista = (livres.get(chaveDe(n)) ?? []).filter((e) => !usadas.has(e.id));
    if (!lista.length) continue;
    const melhor = lista.reduce((a, b) => (distancia(b, n) < distancia(a, n) ? b : a));
    pares.set(n.chave, melhor.id);
    usadas.add(melhor.id);
    porChave++;
  }
  const foraDoCronograma = existentes
    .filter((e) => e.uid && !usadas.has(e.id) && !uidsDoArquivo.has(e.uid))
    .map((e) => e.id);
  return { pares, porUid, porChave, foraDoCronograma };
}

// Tarefas do Prazo (sem UID) que repetem um item do cronograma (com UID e sem avanços): pares
// para fundir, pela chave e datas mais próximas.
export function paresParaFundir(
  itens: Candidata[],
  tarefas: Candidata[],
): { item: string; tarefa: string }[] {
  const porChave = new Map<string, Candidata[]>();
  for (const t of tarefas) {
    if (!temChave(t)) continue;
    porChave.set(chaveDe(t), [...(porChave.get(chaveDe(t)) ?? []), t]);
  }
  const usadas = new Set<string>();
  const saida: { item: string; tarefa: string }[] = [];
  for (const i of itens) {
    if (!temChave(i)) continue;
    const lista = (porChave.get(chaveDe(i)) ?? []).filter((t) => !usadas.has(t.id));
    if (!lista.length) continue;
    const melhor = lista.reduce((a, b) => (distancia(b, i) < distancia(a, i) ? b : a));
    usadas.add(melhor.id);
    saida.push({ item: i.id, tarefa: melhor.id });
  }
  return saida;
}

// O que a reimportação muda numa linha que já existe: só o que vem do cronograma (datas, duração,
// EAP e UID). O % e a conclusão continuam vindo dos avanços do Prazo.
export function camposDaReimportacao(item: {
  uid: string;
  inicio: string;
  termino: string;
  marco: boolean;
  ordem: number | null;
}) {
  return {
    uid_externo: item.uid,
    inicio: item.inicio,
    termino: item.termino,
    duracao_dias: item.marco ? 0 : null,
    tipo: item.marco ? "marco" : "tarefa",
    ordem_eap: item.ordem,
    fora_do_cronograma_em: null,
  } as const;
}

// ───────────── realizado ─────────────

// Início real = primeiro dia com avanço; término real = data de conclusão.
export function datasReais(
  avancos: { tarefa_id: string; data: string; executado: number }[],
): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of avancos) {
    if (!(a.executado > 0)) continue;
    const d = m.get(a.tarefa_id);
    if (!d || a.data < d) m.set(a.tarefa_id, a.data);
  }
  return m;
}

// ───────────── obra inteira ─────────────

export interface LinhaParaVinculo {
  id: string;
  nome: string;
  tipo: string;
  origem: string;
  uid_externo: string | null;
  codigo_sequencia: string;
  local_id: string | null;
  pai_id: string | null;
  torre: string;
  pavimento: string;
  atividade_chave: string;
  chave_manual: boolean;
  fora_do_cronograma_em: string | null;
  local_texto?: string; // texto do lote/local como veio no arquivo
}

// Chaves calculadas de cada linha (menos resumos e as corrigidas à mão): local → nome → EAP.
export function chavesDaObra(
  linhas: LinhaParaVinculo[],
  caminhoDoLocal: (localId: string) => string[],
  seq: AtividadeSeq[],
  regras: Regras,
): Map<string, Chaves> {
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const saida = new Map<string, Chaves>();
  for (const l of linhas) {
    if (l.tipo === "resumo") continue;
    if (l.chave_manual) {
      saida.set(l.id, { torre: l.torre, pavimento: l.pavimento, atividade: l.atividade_chave });
      continue;
    }
    const ancestrais: string[] = [];
    for (let p = l.pai_id ? porId.get(l.pai_id) : undefined; p && ancestrais.length < 8;) {
      ancestrais.push(p.nome);
      p = p.pai_id ? porId.get(p.pai_id) : undefined;
    }
    saida.set(
      l.id,
      extrairChaves(
        {
          nome: l.nome,
          codigoSequencia: l.codigo_sequencia,
          local: l.local_id ? caminhoDoLocal(l.local_id) : [],
          ...(l.local_texto ? { localTexto: l.local_texto } : {}),
          ancestrais,
        },
        seq,
        regras,
      ),
    );
  }
  return saida;
}

export const itemDoCronograma = (l: Pick<LinhaParaVinculo, "uid_externo" | "origem">) =>
  l.uid_externo !== null || l.origem === "importacao";

export interface Classificacao<T> {
  vinculados: T[];
  semChave: T[]; // itens do cronograma sem pavimento ou atividade (não entram na Gestão à Vista)
  foraDoCronograma: T[]; // tarefas do Prazo sem item do cronograma
}

// As três listas da tela "Vínculos". Tarefa sem item do cronograma só existe quando a obra tem um
// cronograma importado (ou quando o item sumiu numa reimportação).
export function classificarVinculos<T extends LinhaParaVinculo>(linhas: T[]): Classificacao<T> {
  const comCronograma = linhas.some((l) => l.tipo !== "resumo" && itemDoCronograma(l));
  const r: Classificacao<T> = { vinculados: [], semChave: [], foraDoCronograma: [] };
  for (const l of linhas) {
    if (l.tipo === "resumo") continue;
    if (l.fora_do_cronograma_em || (comCronograma && !itemDoCronograma(l)))
      r.foraDoCronograma.push(l);
    else if (!l.pavimento || !l.atividade_chave) r.semChave.push(l);
    else r.vinculados.push(l);
  }
  return r;
}

// ───────────── substituir o cronograma ─────────────

export interface CronogramaAntigo {
  apagar: string[]; // itens e resumos do cronograma (importados ou com UID do MS Project)
  tarefas: number;
  resumos: number;
  comAvanco: number; // tarefas com avanço que vão junto (avanços e restrições também)
  soltar: string[]; // tarefas que ficam, mas estão abaixo de um resumo que sai (pai_id → null)
}

// "Substituir": sai tudo o que veio do cronograma (inclusive o que ficou "fora do cronograma");
// ficam as tarefas criadas à mão ou pelo sequenciamento que nunca foram do cronograma.
export function cronogramaAntigo(
  linhas: Pick<LinhaParaVinculo, "id" | "tipo" | "origem" | "uid_externo" | "pai_id">[],
  comAvanco: ReadonlySet<string>,
): CronogramaAntigo {
  const sai = linhas.filter((l) => itemDoCronograma(l));
  const ids = new Set(sai.map((l) => l.id));
  return {
    apagar: [...ids],
    tarefas: sai.filter((l) => l.tipo !== "resumo").length,
    resumos: sai.filter((l) => l.tipo === "resumo").length,
    comAvanco: sai.filter((l) => l.tipo !== "resumo" && comAvanco.has(l.id)).length,
    soltar: linhas.filter((l) => !ids.has(l.id) && l.pai_id && ids.has(l.pai_id)).map((l) => l.id),
  };
}

// Pavimento de uma tarefa para mostrar: o do vínculo; se ainda não foi calculado, o do local
// (o pavimento mais baixo do caminho, ex.: Torre A › 12º pavimento › Apto 1201) e, por último, o
// que estiver no nome ("Alvenaria - 12º Pav."). "" = não dá para saber.
export function pavimentoDaTarefa(
  t: { pavimento?: string | null | undefined; local_id: string | null; nome: string },
  locais: Local[],
): string {
  if (t.pavimento) return t.pavimento;
  const doLocal = t.local_id
    ? caminhoDoLocal(locais, t.local_id)
        .map((l) => chavePavimento(l.nome))
        .filter((k): k is string => !!k)
        .at(-1)
    : undefined;
  return doLocal ?? chavePavimento(t.nome) ?? "";
}

// Textos de lote/local que vieram no arquivo e não viraram pavimento ("FL LAT DIR – 9º AO 5º
// PVTO", "10º PAV OESTE"…), com quantas tarefas cada um tem — para a tela Vínculos.
export function lotesNaoReconhecidos(
  linhas: Pick<LinhaParaVinculo, "tipo" | "pavimento" | "local_texto">[],
): { texto: string; qtd: number }[] {
  const m = new Map<string, { texto: string; qtd: number }>();
  for (const l of linhas) {
    const t = (l.local_texto ?? "").trim();
    if (l.tipo === "resumo" || !t || l.pavimento) continue;
    const k = normalizarTexto(t);
    const g = m.get(k) ?? { texto: t, qtd: 0 };
    g.qtd++;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.qtd - a.qtd || a.texto.localeCompare(b.texto, "pt-BR"));
}

// Atividades do cronograma que ainda não estão ligadas a uma atividade do sequenciamento executivo
// (a chave é o nome do cronograma, ex.: "chap int"), com um nome de exemplo e quantas tarefas.
export function atividadesSemSequencia(
  linhas: Pick<LinhaParaVinculo, "nome" | "tipo" | "atividade_chave" | "fora_do_cronograma_em">[],
  codigosDaSequencia: ReadonlySet<string>,
): { chave: string; exemplo: string; qtd: number }[] {
  const m = new Map<string, { chave: string; exemplo: string; qtd: number }>();
  for (const l of linhas) {
    const k = l.atividade_chave;
    if (l.tipo === "resumo" || l.fora_do_cronograma_em || !k || codigosDaSequencia.has(k)) continue;
    const g = m.get(k) ?? { chave: k, exemplo: nomeSemLocal(l.nome) || l.nome, qtd: 0 };
    g.qtd++;
    m.set(k, g);
  }
  return [...m.values()].sort(
    (a, b) => b.qtd - a.qtd || a.exemplo.localeCompare(b.exemplo, "pt-BR"),
  );
}
