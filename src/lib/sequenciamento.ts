// Sequenciamento executivo em uso: a versão da empresa (seq_frentes/seq_atividades) ou, sem ela, o
// padrão TH de sequenciamento-padrao.ts. Mesmas consultas do padrão; as listas FRENTES e ATIVIDADES
// são trocadas no lugar (definirCatalogo) quando a versão da empresa chega, e só trazem o que está
// ativo. Atividade desativada continua com nome (códigos antigos seguem válidos). Só lógica.
import {
  ATIVIDADES as ATIVIDADES_PADRAO,
  FRENTES as FRENTES_PADRAO,
} from "./sequenciamento-padrao";

export interface FrenteCat {
  id: string;
  nome: string;
  descricao: string;
  porPavimento: boolean;
  ordem: number;
  ativo: boolean;
}
export interface AtividadeCat {
  codigo: string;
  frente: string;
  nome: string;
  depende: string[];
  dias: number;
  nota?: string;
  ordem: number;
  ativo: boolean;
}
export interface Catalogo {
  frentes: FrenteCat[];
  atividades: AtividadeCat[];
}

export function catalogoPadrao(): Catalogo {
  return {
    frentes: FRENTES_PADRAO.map((f, k) => ({ ...f, ordem: k + 1, ativo: true })),
    atividades: ATIVIDADES_PADRAO.map((a, k) => ({
      codigo: a.codigo,
      frente: a.frente,
      nome: a.nome,
      depende: [...a.depende],
      dias: a.dias,
      ...(a.nota ? { nota: a.nota } : {}),
      ordem: k + 1,
      ativo: true,
    })),
  };
}

// ───────────── catálogo em uso ─────────────

export const FRENTES: FrenteCat[] = [];
export const ATIVIDADES: AtividadeCat[] = []; // só ativas, na ordem (frente › atividade)
let TODAS = new Map<string, AtividadeCat>(); // inclusive desativadas (para nomes)
let TODAS_FRENTES = new Map<string, FrenteCat>();
let POSICAO = new Map<string, number>();
let personalizado = false;

// Frentes pela ordem; atividades pela ordem da frente e depois a delas.
export function ordenarCatalogo(c: Catalogo): Catalogo {
  const frentes = [...c.frentes].sort(
    (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const ordemFrente = new Map(frentes.map((f, k) => [f.id, k]));
  const atividades = [...c.atividades].sort(
    (a, b) =>
      (ordemFrente.get(a.frente) ?? 999) - (ordemFrente.get(b.frente) ?? 999) ||
      a.ordem - b.ordem ||
      a.codigo.localeCompare(b.codigo),
  );
  return { frentes, atividades };
}

// Ordem única de execução (regra do CheckObra): frentes na ordem do catálogo e, dentro da frente,
// ordem topológica pelas antecessoras da própria frente (a antecessora sempre antes); empate →
// ordem em que aparece no catálogo. Antecessora de outra frente não mexe na ordem da frente.
// Ciclo → erro (com as atividades envolvidas).
export function ordemDaSequencia(c: Catalogo): Map<string, number> {
  const { frentes, atividades } = ordenarCatalogo(c);
  const pos = new Map<string, number>();
  const frentesIds = [...frentes.map((f) => f.id)];
  for (const a of atividades) if (!frentesIds.includes(a.frente)) frentesIds.push(a.frente);
  for (const f of frentesIds) {
    const daFrente = atividades.filter((a) => a.frente === f);
    const ids = new Set(daFrente.map((a) => a.codigo));
    const faltam = new Map(
      daFrente.map((a) => [
        a.codigo,
        new Set(a.depende.filter((d) => ids.has(d) && d !== a.codigo)),
      ]),
    );
    const restantes = [...daFrente];
    while (restantes.length) {
      const i = restantes.findIndex((a) => faltam.get(a.codigo)!.size === 0);
      if (i < 0)
        throw new Error(
          `Ciclo no sequenciamento (${f}): ${restantes.map((a) => a.codigo).join(", ")}`,
        );
      const [a] = restantes.splice(i, 1);
      pos.set(a!.codigo, pos.size);
      for (const r of restantes) faltam.get(r.codigo)!.delete(a!.codigo);
    }
  }
  return pos;
}

// null = volta para o padrão TH.
export function definirCatalogo(c: Catalogo | null) {
  personalizado = !!c;
  const { frentes, atividades } = ordenarCatalogo(c ?? catalogoPadrao());
  FRENTES.splice(0, FRENTES.length, ...frentes.filter((f) => f.ativo));
  const frentesAtivas = new Set(FRENTES.map((f) => f.id));
  ATIVIDADES.splice(
    0,
    ATIVIDADES.length,
    ...atividades.filter((a) => a.ativo && frentesAtivas.has(a.frente)),
  );
  TODAS = new Map(atividades.map((a) => [a.codigo, a]));
  // códigos do padrão que a empresa não tem continuam com nome (registros antigos)
  for (const a of catalogoPadrao().atividades)
    if (!TODAS.has(a.codigo)) TODAS.set(a.codigo, { ...a, ativo: false });
  TODAS_FRENTES = new Map([...catalogoPadrao().frentes, ...frentes].map((f) => [f.id, f]));
  try {
    POSICAO = ordemDaSequencia({ frentes, atividades });
  } catch {
    // catálogo da empresa com ciclo: fica a ordem em que foi cadastrado
    POSICAO = new Map(atividades.map((a, k) => [a.codigo, k]));
  }
  // a lista em uso também segue a ordem de execução
  const p = POSICAO;
  ATIVIDADES.sort((a, b) => (p.get(a.codigo) ?? 1e9) - (p.get(b.codigo) ?? 1e9));
}
definirCatalogo(null);

export const catalogoPersonalizado = () => personalizado;
export const catalogoAtual = (): Catalogo =>
  ordenarCatalogo({
    frentes: [...TODAS_FRENTES.values()].filter(
      (f) => personalizado || FRENTES.some((x) => x.id === f.id),
    ),
    atividades: [...TODAS.values()].filter(
      (a) => personalizado || ATIVIDADES.some((x) => x.codigo === a.codigo),
    ),
  });

export const atividade = (codigo: string) => TODAS.get(codigo);
export const atividadesDaFrente = (f: string) => ATIVIDADES.filter((a) => a.frente === f);
export const nomeFrente = (f: string) => TODAS_FRENTES.get(f)?.nome ?? f;
export const frenteDe = (codigo: string) => TODAS.get(codigo)?.frente;
export const rotuloAtividade = (codigo: string) => {
  const a = TODAS.get(codigo);
  return a ? `${a.nome} (${nomeFrente(a.frente)})` : codigo;
};

// Posição na ordem do sequenciamento (frente › atividade); sem atividade = depois de tudo.
export const posicaoNaSequencia = (codigo: string | null | undefined) =>
  codigo && POSICAO.has(codigo) ? POSICAO.get(codigo)! : Number.MAX_SAFE_INTEGER;

// Comparador comum (Orçamento, Planejar e FVS): sequência, depois o desempate dado.
export const compararPorSequencia =
  <T>(codigoDe: (x: T) => string | null | undefined, desempate: (a: T, b: T) => number = () => 0) =>
  (a: T, b: T) =>
    posicaoNaSequencia(codigoDe(a)) - posicaoNaSequencia(codigoDe(b)) || desempate(a, b);

// Passo de cada atividade dentro da frente (1, 2, 3...): atividades no mesmo passo podem ser paralelas.
export function passosDaFrente(f: string): Map<string, number> {
  const itens = atividadesDaFrente(f);
  const passo = new Map<string, number>();
  for (const a of itens) {
    const internas = a.depende.filter((d) => frenteDe(d) === f).map((d) => passo.get(d) ?? 0);
    passo.set(a.codigo, (internas.length ? Math.max(...internas) : 0) + 1);
  }
  return passo;
}

// Antecessoras que estão na seleção: segue a cadeia através das atividades não escolhidas.
export function antecessorasNaSelecao(codigo: string, selecionadas: Set<string>): string[] {
  const achadas = new Set<string>();
  const vistos = new Set<string>();
  const pilha = [...(TODAS.get(codigo)?.depende ?? [])];
  while (pilha.length) {
    const c = pilha.pop()!;
    if (vistos.has(c)) continue;
    vistos.add(c);
    if (selecionadas.has(c)) achadas.add(c);
    else pilha.push(...(TODAS.get(c)?.depende ?? []));
  }
  return [...achadas];
}

// ───────────── edição (Configurações › Sequenciamento executivo) ─────────────

// Código novo, nunca reutilizado: prefixo da frente + sufixo aleatório (base 36).
export function novoCodigo(frente: string, existentes: Iterable<string>, aleatorio = Math.random) {
  const usados = new Set(existentes);
  const prefixo = frente.replace(/[^a-z0-9_]/g, "").slice(0, 12) || "atv";
  for (;;) {
    const c = `${prefixo}.n-${Math.floor(aleatorio() * 36 ** 5)
      .toString(36)
      .padStart(5, "0")}`;
    if (!usados.has(c)) return c;
  }
}

// Problemas para salvar (os mesmos que o banco confere): antecessora inexistente e ciclo.
export function problemasDoCatalogo(
  atividades: Pick<AtividadeCat, "codigo" | "depende" | "nome">[],
): string[] {
  const codigos = new Set(atividades.map((a) => a.codigo));
  const r: string[] = [];
  for (const a of atividades)
    for (const d of a.depende)
      if (!codigos.has(d)) r.push(`${a.nome}: antecessora ${d} não existe.`);
  // ciclo: tira em rodadas as que não dependem de pendentes
  let pendentes = atividades.filter((a) => a.depende.every((d) => codigos.has(d)));
  for (;;) {
    const ids = new Set(pendentes.map((a) => a.codigo));
    const restam = pendentes.filter((a) => a.depende.some((d) => ids.has(d)));
    if (restam.length === pendentes.length) break;
    pendentes = restam;
  }
  if (pendentes.length)
    r.push(
      `Ciclo nas antecessoras: ${pendentes
        .slice(0, 5)
        .map((a) => a.nome)
        .join(", ")}.`,
    );
  return r;
}

// Antecessoras possíveis para uma atividade (sem criar ciclo): as que não dependem dela.
export function podeSerAntecessora(
  atividades: Pick<AtividadeCat, "codigo" | "depende">[],
  de: string,
  candidata: string,
): boolean {
  if (de === candidata) return false;
  const porCodigo = new Map(atividades.map((a) => [a.codigo, a]));
  const pilha = [candidata];
  const vistos = new Set<string>();
  while (pilha.length) {
    const c = pilha.pop()!;
    if (c === de) return false;
    if (vistos.has(c)) continue;
    vistos.add(c);
    pilha.push(...(porCodigo.get(c)?.depende ?? []));
  }
  return true;
}

// Restaurar o padrão sem apagar nada: atividades da empresa que não são do padrão ficam desativadas.
export function restaurarPadrao(atual: Catalogo): Catalogo {
  const p = catalogoPadrao();
  const doPadrao = new Set(p.atividades.map((a) => a.codigo));
  const frentesPadrao = new Set(p.frentes.map((f) => f.id));
  return {
    frentes: [
      ...p.frentes,
      ...atual.frentes
        .filter((f) => !frentesPadrao.has(f.id))
        .map((f) => ({ ...f, ativo: false, ordem: 900 + f.ordem })),
    ],
    atividades: [
      ...p.atividades,
      ...atual.atividades
        .filter((a) => !doPadrao.has(a.codigo))
        .map((a) => ({ ...a, ativo: false, depende: a.depende.filter((d) => doPadrao.has(d)) })),
    ],
  };
}

// ───────────── sugestões pela descrição ─────────────

const PARADAS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "com",
  "para",
  "a",
  "o",
  "na",
  "no",
  "x",
  "cm",
  "mm",
  "m",
  "m2",
  "m3",
]);
export const palavrasChave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((p) => p.length > 1 && !PARADAS.has(p) && !/^\d+$/.test(p));

// Candidatos (composições SINAPI ou próprias) ordenados pela semelhança com o nome da atividade.
export function ordenarSugestoes<T extends { descricao: string }>(
  nomeAtividade: string,
  candidatos: T[],
  limite = 5,
): T[] {
  const alvo = new Set(palavrasChave(nomeAtividade));
  if (!alvo.size) return [];
  return candidatos
    .map((c) => {
      const ps = palavrasChave(c.descricao);
      const comuns = ps.filter((p) => alvo.has(p)).length;
      // a primeira palavra costuma ser o serviço ("ALVENARIA de ..."); "CHAPISCO em alvenaria" é outro
      const principal = ps.length > 0 && alvo.has(ps[0]!) ? 0.3 : 0;
      return {
        c,
        nota: comuns ? comuns / alvo.size + principal + comuns / Math.max(ps.length, 1) / 4 : 0,
      };
    })
    .filter((x) => x.nota > 0)
    .sort((a, b) => b.nota - a.nota)
    .slice(0, limite)
    .map((x) => x.c);
}

// nomes antigos (do padrão), usados pelas telas
export type Frente = string;
export type AtividadePadrao = AtividadeCat;

// ───────────── orçamento pelo sequenciamento ─────────────

export interface GrupoAtividade<T> {
  codigo: string;
  nome: string;
  itens: T[];
}
export interface GrupoFrente<T> {
  frente: string;
  nome: string;
  atividades: GrupoAtividade<T>[];
}

// Agrupa linhas por frente › atividade, na ordem do sequenciamento; sem atividade (ou com código
// que não existe) vai para "semAtividade".
export function agruparPorSequencia<T>(linhas: T[], codigoDe: (x: T) => string | null | undefined) {
  const grupos: GrupoFrente<T>[] = [];
  const semAtividade: T[] = [];
  const ordenadas = [...linhas].sort(compararPorSequencia(codigoDe));
  for (const l of ordenadas) {
    const c = codigoDe(l) ?? "";
    const a = c ? atividade(c) : undefined;
    if (!a) {
      semAtividade.push(l);
      continue;
    }
    let g = grupos.find((x) => x.frente === a.frente);
    if (!g) {
      g = { frente: a.frente, nome: nomeFrente(a.frente), atividades: [] };
      grupos.push(g);
    }
    let ga = g.atividades.find((x) => x.codigo === c);
    if (!ga) {
      ga = { codigo: c, nome: a.nome, itens: [] };
      g.atividades.push(ga);
    }
    ga.itens.push(l);
  }
  return { grupos, semAtividade };
}

export interface ComposicaoEscolhida {
  fonte: "SINAPI" | "PROPRIO";
  codigo: string;
  descricao: string;
  unidade: string;
  custo: number | null;
}
export interface LinhaNova {
  chave: string;
  pai: string | null; // chave da etapa
  tipo: "etapa" | "item";
  descricao: string;
  codigo_sequencia: string;
  fonte: "SINAPI" | "PROPRIO";
  codigo: string;
  unidade: string;
  custo_unitario: number;
}

// Etapas = frentes; itens = atividades escolhidas, na ordem do sequenciamento. Com composição
// escolhida, o item já vem com código, unidade e custo dela (quantidade fica para preencher).
export function linhasPeloSequenciamento(
  escolhidas: Iterable<string>,
  composicoes: Map<string, ComposicaoEscolhida>,
): LinhaNova[] {
  const conj = new Set(escolhidas);
  const r: LinhaNova[] = [];
  for (const f of FRENTES) {
    const ats = ATIVIDADES.filter((a) => a.frente === f.id && conj.has(a.codigo));
    if (!ats.length) continue;
    const chaveEtapa = `f:${f.id}`;
    r.push({
      chave: chaveEtapa,
      pai: null,
      tipo: "etapa",
      descricao: f.nome,
      codigo_sequencia: "",
      fonte: "PROPRIO",
      codigo: "",
      unidade: "",
      custo_unitario: 0,
    });
    for (const a of ats) {
      const c = composicoes.get(a.codigo);
      r.push({
        chave: `a:${a.codigo}`,
        pai: chaveEtapa,
        tipo: "item",
        descricao: c ? c.descricao : a.nome,
        codigo_sequencia: a.codigo,
        fonte: c?.fonte ?? "PROPRIO",
        codigo: c?.codigo ?? "",
        unidade: c?.unidade ?? "",
        custo_unitario: c?.custo ?? 0,
      });
    }
  }
  return r;
}
