// Gestão de Projetos: regras puras dos quadros Kanban (ordem dos cartões, status do prazo, limite
// WIP, indicadores, filtros, menções e revisões). Sem tela e sem banco.
import { diasEntre, hojeLocal, inicioDaSemana, somarDias } from "./last-planner";

// ───────────── tipos e rótulos ─────────────

export type TipoCartao = "tarefa" | "apontamento" | "entrega" | "duvida";
export type Prioridade = "baixa" | "media" | "alta" | "critica";
export type ModeloQuadro = "padrao" | "compatibilizacao";
export type StatusRevisao = "em_elaboracao" | "para_aprovacao" | "aprovado" | "substituido";

export const TIPOS: { v: TipoCartao; l: string }[] = [
  { v: "tarefa", l: "Tarefa" },
  { v: "apontamento", l: "Apontamento" },
  { v: "entrega", l: "Entrega" },
  { v: "duvida", l: "Dúvida" },
];
export const PRIORIDADES: { v: Prioridade; l: string; peso: number }[] = [
  { v: "baixa", l: "Baixa", peso: 0 },
  { v: "media", l: "Média", peso: 1 },
  { v: "alta", l: "Alta", peso: 2 },
  { v: "critica", l: "Crítica", peso: 3 },
];
export const MODELOS_QUADRO: { v: ModeloQuadro; l: string; listas: string[] }[] = [
  {
    v: "padrao",
    l: "Padrão",
    listas: ["A fazer", "Em andamento", "Em revisão", "Aguardando cliente/projetista", "Concluído"],
  },
  {
    v: "compatibilizacao",
    l: "Compatibilização",
    listas: ["Aberto", "Em análise", "Em correção", "Validação", "Resolvido"],
  },
];
export const STATUS_REVISAO: { v: StatusRevisao; l: string }[] = [
  { v: "em_elaboracao", l: "Em elaboração" },
  { v: "para_aprovacao", l: "Para aprovação" },
  { v: "aprovado", l: "Aprovado" },
  { v: "substituido", l: "Substituído" },
];
const rotulo = <T extends string>(l: { v: T; l: string }[], v: string) =>
  l.find((x) => x.v === v)?.l ?? v;
export const rotuloTipo = (v: string) => rotulo(TIPOS, v);
export const rotuloPrioridade = (v: string) => rotulo(PRIORIDADES, v);
export const rotuloStatusRevisao = (v: string) => rotulo(STATUS_REVISAO, v);

// ───────────── ordem (numeric, média entre vizinhos) ─────────────

export const PASSO_ORDEM = 1024;
export const FOLGA_MINIMA = 1e-6; // abaixo disso a média perde precisão: rebalancear a lista

// Ordem para um cartão entre `antes` e `depois` (vizinhos na posição de destino).
export function ordemEntre(antes: number | null | undefined, depois: number | null | undefined) {
  const a = antes ?? null;
  const d = depois ?? null;
  if (a === null && d === null) return PASSO_ORDEM;
  if (a === null) return d! - PASSO_ORDEM;
  if (d === null) return a + PASSO_ORDEM;
  return (a + d) / 2;
}

export const precisaRebalancear = (
  antes: number | null | undefined,
  depois: number | null | undefined,
) => antes != null && depois != null && Math.abs(depois - antes) < FOLGA_MINIMA * 2;

// Posição `indice` numa lista já ordenada (sem o cartão que está sendo movido).
export function ordemNaPosicao(ordens: number[], indice: number) {
  const i = Math.max(0, Math.min(indice, ordens.length));
  const antes = i > 0 ? ordens[i - 1] : null;
  const depois = i < ordens.length ? ordens[i] : null;
  return { ordem: ordemEntre(antes, depois), rebalancear: precisaRebalancear(antes, depois) };
}

// Renumera (1024, 2048, …) mantendo a sequência: espelha o RPC proj_rebalancear.
export const rebalancear = (ids: string[]) =>
  new Map(ids.map((id, i) => [id, (i + 1) * PASSO_ORDEM]));

export const porOrdem = <T extends { ordem: number }>(a: T, b: T) => a.ordem - b.ordem;

// ───────────── status do prazo e conclusão ─────────────

export type StatusPrazo = "concluido" | "atrasado" | "vence_hoje" | "no_prazo" | "sem_prazo";
export const ROTULO_PRAZO: Record<StatusPrazo, string> = {
  concluido: "Concluído",
  atrasado: "Atrasado",
  vence_hoje: "Vence hoje",
  no_prazo: "No prazo",
  sem_prazo: "Sem prazo",
};
export const TOM_PRAZO: Record<StatusPrazo, "ok" | "nc" | "andamento" | "aberta"> = {
  concluido: "ok",
  atrasado: "nc",
  vence_hoje: "andamento",
  no_prazo: "aberta",
  sem_prazo: "aberta",
};

export interface CartaoBase {
  id: string;
  lista_id: string;
  titulo: string;
  descricao?: string;
  ordem: number;
  tipo: string;
  prioridade: string;
  disciplina_id: string | null;
  responsavel_id: string | null;
  prazo: string | null;
  etiquetas: string[];
  concluido_em: string | null;
  arquivado: boolean;
  created_at: string;
}

export function statusPrazo(
  c: Pick<CartaoBase, "prazo" | "concluido_em">,
  hoje = hojeLocal(),
): StatusPrazo {
  if (c.concluido_em) return "concluido";
  if (!c.prazo) return "sem_prazo";
  if (c.prazo < hoje) return "atrasado";
  return c.prazo === hoje ? "vence_hoje" : "no_prazo";
}

// Conclusão ao mover (espelha o trigger, para a tela atualizar antes da resposta do banco).
export const conclusaoAoMover = (
  concluidoAtual: string | null,
  destinoConclusao: boolean,
  agora = new Date().toISOString(),
) => (destinoConclusao ? (concluidoAtual ?? agora) : null);

export const aberto = (c: Pick<CartaoBase, "concluido_em" | "arquivado">) =>
  !c.concluido_em && !c.arquivado;

// ───────────── limite WIP ─────────────

export function avisoWip(limite: number | null | undefined, quantidade: number) {
  if (!limite || quantidade <= limite) return null;
  return `Limite WIP: ${quantidade} de ${limite} cartões (passou ${quantidade - limite}).`;
}

// ───────────── indicadores ─────────────

export interface Disciplina {
  id: string;
  nome: string;
  cor: string;
  ordem?: number;
}

export function abertosPorDisciplina(cartoes: CartaoBase[], disciplinas: Disciplina[]) {
  const ativos = cartoes.filter(aberto);
  const linhas = disciplinas.map((d) => ({
    id: d.id as string | null,
    nome: d.nome,
    cor: d.cor,
    abertos: ativos.filter((c) => c.disciplina_id === d.id).length,
  }));
  const sem = ativos.filter(
    (c) => !c.disciplina_id || !disciplinas.some((d) => d.id === c.disciplina_id),
  ).length;
  if (sem) linhas.push({ id: null, nome: "Sem disciplina", cor: "#94a3b8", abertos: sem });
  return linhas.filter((l) => l.abertos > 0).sort((a, b) => b.abertos - a.abertos);
}

export const contarAtrasados = (
  cartoes: Pick<CartaoBase, "prazo" | "concluido_em" | "arquivado">[],
  hoje = hojeLocal(),
) => cartoes.filter((c) => !c.arquivado && statusPrazo(c, hoje) === "atrasado").length;

export function resumo(cartoes: CartaoBase[], hoje = hojeLocal()) {
  const vivos = cartoes.filter((c) => !c.arquivado);
  return {
    abertos: vivos.filter(aberto).length,
    atrasados: contarAtrasados(vivos, hoje),
    concluidos: vivos.filter((c) => !!c.concluido_em).length,
  };
}

export interface Movimento {
  cartao_id: string;
  de_lista_id: string | null;
  para_lista_id: string | null;
  em: string;
}

const DIA_MS = 86_400_000;
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const arred1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

// Lead time: da criação à conclusão. Cycle time: da 1ª saída da lista inicial à conclusão.
export function temposDeResolucao(cartoes: CartaoBase[], historico: Movimento[]) {
  const lead: number[] = [];
  const ciclo: number[] = [];
  for (const c of cartoes) {
    if (!c.concluido_em) continue;
    const fim = Date.parse(c.concluido_em);
    lead.push((fim - Date.parse(c.created_at)) / DIA_MS);
    const inicio = historico
      .filter((h) => h.cartao_id === c.id && h.de_lista_id)
      .map((h) => Date.parse(h.em))
      .sort((a, b) => a - b)[0];
    if (inicio !== undefined && inicio <= fim) ciclo.push((fim - inicio) / DIA_MS);
  }
  return {
    leadTimeDias: arred1(media(lead)),
    cycleTimeDias: arred1(media(ciclo)),
    resolvidos: lead.length,
  };
}

const diaLocal = (iso: string) => hojeLocal(new Date(iso));

// Apontamentos abertos (criados) × resolvidos por semana, das `semanas` últimas até a de hoje.
export function apontamentosPorSemana(cartoes: CartaoBase[], hoje = hojeLocal(), semanas = 8) {
  const atual = inicioDaSemana(hoje);
  const inicios = Array.from({ length: semanas }, (_, i) =>
    somarDias(atual, -7 * (semanas - 1 - i)),
  );
  const ap = cartoes.filter((c) => c.tipo === "apontamento");
  return inicios.map((semana) => {
    const fim = somarDias(semana, 6);
    const dentro = (d: string) => d >= semana && d <= fim;
    return {
      semana,
      abertos: ap.filter((c) => dentro(diaLocal(c.created_at))).length,
      resolvidos: ap.filter((c) => c.concluido_em && dentro(diaLocal(c.concluido_em))).length,
    };
  });
}

// Tarefa do planejamento com apontamento crítico aberto mostra alerta.
export const temApontamentoCritico = (cartoes: CartaoBase[]) =>
  cartoes.some((c) => aberto(c) && c.tipo === "apontamento" && c.prioridade === "critica");

// ───────────── filtros ─────────────

export type FiltroPrazo = "" | "atrasado" | "hoje" | "semana" | "sem_prazo";
export interface FiltroCartoes {
  disciplina?: string; // id ou "sem"
  responsavel?: string; // id ou "sem"
  etiqueta?: string;
  prioridade?: string;
  tipo?: string;
  prazo?: FiltroPrazo;
  q?: string;
  concluidos?: boolean; // false = esconde os concluídos
}

export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrarCartoes<T extends CartaoBase>(
  cartoes: T[],
  f: FiltroCartoes,
  hoje = hojeLocal(),
): T[] {
  const termo = semAcento(f.q?.trim() ?? "");
  const fimSemana = somarDias(hoje, 7);
  return cartoes.filter((c) => {
    if (c.arquivado) return false;
    if (f.concluidos === false && c.concluido_em) return false;
    if (
      f.disciplina &&
      (f.disciplina === "sem" ? !!c.disciplina_id : c.disciplina_id !== f.disciplina)
    )
      return false;
    if (
      f.responsavel &&
      (f.responsavel === "sem" ? !!c.responsavel_id : c.responsavel_id !== f.responsavel)
    )
      return false;
    if (f.etiqueta && !c.etiquetas.some((e) => semAcento(e) === semAcento(f.etiqueta!)))
      return false;
    if (f.prioridade && c.prioridade !== f.prioridade) return false;
    if (f.tipo && c.tipo !== f.tipo) return false;
    if (f.prazo) {
      const st = statusPrazo(c, hoje);
      if (f.prazo === "atrasado" && st !== "atrasado") return false;
      if (f.prazo === "hoje" && st !== "vence_hoje") return false;
      if (f.prazo === "sem_prazo" && c.prazo) return false;
      if (
        f.prazo === "semana" &&
        (c.concluido_em || !c.prazo || c.prazo < hoje || c.prazo > fimSemana)
      )
        return false;
    }
    if (termo) {
      const texto = semAcento(`${c.titulo} ${c.descricao ?? ""} ${c.etiquetas.join(" ")}`);
      if (!termo.split(/\s+/).every((p) => texto.includes(p))) return false;
    }
    return true;
  });
}

export const filtroAtivo = (f: FiltroCartoes) =>
  !!(
    f.disciplina ||
    f.responsavel ||
    f.etiqueta ||
    f.prioridade ||
    f.tipo ||
    f.prazo ||
    f.q?.trim()
  );

export const etiquetasEmUso = (cartoes: Pick<CartaoBase, "etiquetas">[]) =>
  [...new Set(cartoes.flatMap((c) => c.etiquetas.map((e) => e.trim())).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, "pt-BR"),
  );

export const normalizarEtiquetas = (texto: string) => [
  ...new Set(
    texto
      .split(/[,;\n]/)
      .map((e) => e.trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .map((e) => e.slice(0, 40)),
  ),
];

// ───────────── aparência ─────────────

// Cor fixa por etiqueta (mesma etiqueta, mesma cor em qualquer quadro).
export const CORES_ETIQUETA = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#ca8a04",
  "#7c3aed",
  "#0891b2",
  "#ea580c",
  "#db2777",
] as const;
export function corEtiqueta(nome: string) {
  let h = 0;
  for (const ch of semAcento(nome.trim())) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES_ETIQUETA[h % CORES_ETIQUETA.length]!;
}

export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  const primeira = partes[0]![0]!;
  const ultima = partes.length > 1 ? partes[partes.length - 1]![0]! : "";
  return (primeira + ultima).toUpperCase();
}

// ───────────── menções ─────────────

export interface Pessoa {
  id: string;
  nome: string;
}

// Ids das pessoas mencionadas como "@Nome Sobrenome" (sem diferenciar acento/maiúscula).
export function extrairMencoes(texto: string, pessoas: Pessoa[]) {
  const t = semAcento(texto);
  return pessoas
    .filter((p) => p.nome.trim())
    .filter((p) => {
      const alvo = "@" + semAcento(p.nome.trim());
      let i = t.indexOf(alvo);
      while (i >= 0) {
        const depois = t[i + alvo.length];
        if (depois === undefined || !/[a-z0-9]/.test(depois)) return true;
        i = t.indexOf(alvo, i + 1);
      }
      return false;
    })
    .map((p) => p.id);
}

// Termo que a pessoa está digitando depois do último "@" (para sugerir nomes); null se não há.
export function termoDeMencao(textoAteCursor: string) {
  const m = /(?:^|\s)@([^\s@]{0,30}(?: [^\s@]{0,30})?)$/.exec(textoAteCursor);
  return m ? m[1]! : null;
}

export function sugerirPessoas(termo: string, pessoas: Pessoa[], max = 5) {
  const t = semAcento(termo);
  return pessoas.filter((p) => semAcento(p.nome).includes(t)).slice(0, max);
}

// Troca o "@termo" final pelo nome completo.
export function completarMencao(textoAteCursor: string, nome: string) {
  return textoAteCursor.replace(/@([^\s@]{0,30}(?: [^\s@]{0,30})?)$/, `@${nome} `);
}

// ───────────── visualização por disciplina ─────────────

export function agruparPorDisciplina<T extends CartaoBase>(
  cartoes: T[],
  disciplinas: Disciplina[],
) {
  const grupos = disciplinas.map((d) => ({
    disciplina: d as Disciplina | null,
    cartoes: cartoes.filter((c) => c.disciplina_id === d.id),
  }));
  const sem = cartoes.filter(
    (c) => !c.disciplina_id || !disciplinas.some((d) => d.id === c.disciplina_id),
  );
  if (sem.length) grupos.push({ disciplina: null, cartoes: sem });
  return grupos.filter((g) => g.cartoes.length);
}

// ───────────── revisões de arquivos ─────────────

export interface Revisao {
  id: string;
  disciplina_id: string | null;
  codigo: string;
  titulo: string;
  revisao: string;
  data: string;
  status: string;
  created_at: string;
}

// Agrupa por disciplina e documento; vigente = a aprovada (ou, sem aprovada, a mais recente que
// não foi substituída). As demais vêm depois, da mais nova para a mais antiga.
export function revisoesPorDocumento<T extends Revisao>(revs: T[]) {
  const docs = new Map<string, T[]>();
  for (const r of revs) {
    const chave = `${r.disciplina_id ?? ""}|${semAcento(r.codigo.trim())}`;
    docs.set(chave, [...(docs.get(chave) ?? []), r]);
  }
  const maisNova = (a: T, b: T) =>
    b.data.localeCompare(a.data) || b.created_at.localeCompare(a.created_at);
  return [...docs.values()]
    .map((lista) => {
      const ordenada = [...lista].sort(maisNova);
      const vigente =
        ordenada.find((r) => r.status === "aprovado") ??
        ordenada.find((r) => r.status !== "substituido") ??
        ordenada[0]!;
      return {
        disciplina_id: vigente.disciplina_id,
        codigo: vigente.codigo,
        titulo: vigente.titulo || ordenada.find((r) => r.titulo)?.titulo || "",
        vigente,
        anteriores: ordenada.filter((r) => r.id !== vigente.id),
      };
    })
    .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
}

// Próxima revisão no padrão R00, R01…
export function proximaRevisaoDoc(revisoes: string[]) {
  const nums = revisoes
    .map((r) => /^R(\d+)$/i.exec(r.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => Number(m[1]));
  if (!nums.length) return revisoes.length ? `R${String(revisoes.length).padStart(2, "0")}` : "R00";
  return `R${String(Math.max(...nums) + 1).padStart(2, "0")}`;
}

// Dias até o prazo (negativo = atrasado), para o texto do cartão.
export const diasParaPrazo = (prazo: string, hoje = hojeLocal()) => diasEntre(hoje, prazo);

// Caminho no bucket "projetos": <empresa>/<empreendimento>/<pasta>/<arquivo>.
export function caminhoProjeto(
  empresa: string,
  empreendimento: string,
  pasta: string,
  nome: string,
) {
  const limpo =
    nome
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\w.-]+/g, "_")
      .replace(/_+/g, "_")
      .slice(-80) || "arquivo";
  return `${empresa}/${empreendimento}/${pasta}/${Date.now()}-${limpo}`;
}

// ───────────── pastas (disciplinas) na aba Documentos ─────────────

// Nome de pasta nova: obrigatório, até 80 letras e sem repetir outra (como o índice do banco,
// sem diferença de maiúsculas e espaços). Devolve a mensagem de erro ou "".
export function validarNomePasta(nome: string, existentes: { nome: string }[]) {
  const n = nome.trim();
  if (!n) return "Dê um nome à pasta.";
  if (n.length > 80) return "Nome muito longo (até 80 letras).";
  if (existentes.some((e) => e.nome.trim().toLowerCase() === n.toLowerCase()))
    return `Já existe a pasta “${n}”.`;
  return "";
}

// Cor da pasta nova: a primeira da paleta ainda não usada; com todas usadas, recomeça.
export function corNovaPasta(usadas: string[]) {
  const ja = new Set(usadas.map((c) => c.toLowerCase()));
  return (
    CORES_ETIQUETA.find((c) => !ja.has(c)) ?? CORES_ETIQUETA[usadas.length % CORES_ETIQUETA.length]!
  );
}

// Arrastar documento entre pastas: o que vai no dataTransfer (ids das revisões do documento).
export const TIPO_ARRASTO_DOCS = "application/x-checkobra-documentos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function lerArrastoDocs(texto: string): string[] {
  try {
    const v = JSON.parse(texto) as unknown;
    return Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && UUID.test(x))
      : [];
  } catch {
    return [];
  }
}
