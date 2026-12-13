// Segurança do Trabalho (SST) na obra: documentos do trabalhador e a situação dele (apto, pendente,
// bloqueado) pela função, vencimentos, nota da inspeção, matriz de risco do PGR, taxas de frequência
// e gravidade (NBR 14280), dias sem acidente, equipe da permissão de trabalho, EPI e fase da obra.
// Só lógica. O app organiza e registra a gestão de SST; não substitui o profissional habilitado.
// Prazos e requisitos aqui são SUGESTÕES de modelo, editáveis pela empresa.
import { diasEntre, somarDias } from "./last-planner";

export const AVISO_MODELO = "Modelo base — revise com o SESMT/responsável técnico.";

// ───────────── documentos do trabalhador ─────────────

export type GrupoDoc = "aso" | "treinamento" | "os";
export interface TipoDoc {
  v: string;
  l: string;
  grupo: GrupoDoc;
  nr: string;
  meses: number | null; // validade sugerida (null = sem validade)
}
export const DOCS_TRABALHADOR: TipoDoc[] = [
  { v: "aso_admissional", l: "ASO admissional", grupo: "aso", nr: "NR-07", meses: 12 },
  { v: "aso_periodico", l: "ASO periódico", grupo: "aso", nr: "NR-07", meses: 12 },
  { v: "aso_retorno", l: "ASO de retorno ao trabalho", grupo: "aso", nr: "NR-07", meses: 12 },
  { v: "aso_mudanca", l: "ASO de mudança de risco", grupo: "aso", nr: "NR-07", meses: 12 },
  { v: "aso_demissional", l: "ASO demissional", grupo: "aso", nr: "NR-07", meses: null },
  { v: "nr18_admissional", l: "NR-18 admissional", grupo: "treinamento", nr: "NR-18", meses: 24 },
  { v: "nr18_periodico", l: "NR-18 periódico", grupo: "treinamento", nr: "NR-18", meses: 24 },
  { v: "nr35", l: "NR-35 trabalho em altura", grupo: "treinamento", nr: "NR-35", meses: 24 },
  { v: "nr10", l: "NR-10 eletricidade", grupo: "treinamento", nr: "NR-10", meses: 24 },
  { v: "nr12", l: "NR-12 máquinas e equipamentos", grupo: "treinamento", nr: "NR-12", meses: null },
  { v: "nr33", l: "NR-33 espaço confinado", grupo: "treinamento", nr: "NR-33", meses: 12 },
  { v: "nr11", l: "NR-11 movimentação de cargas", grupo: "treinamento", nr: "NR-11", meses: null },
  { v: "nr06", l: "NR-06 uso de EPI", grupo: "treinamento", nr: "NR-06", meses: null },
  { v: "integracao", l: "Integração da obra", grupo: "treinamento", nr: "NR-18", meses: null },
  { v: "os_sst", l: "Ordem de serviço de SST", grupo: "os", nr: "NR-01", meses: null },
];
export const tipoDoc = (v: string) => DOCS_TRABALHADOR.find((t) => t.v === v);
export const ehAso = (v: string) => v.startsWith("aso_");

// Requisitos: "aso" = ASO válido mais recente (o demissional desliga); "nr18" = admissional ou
// periódico; os demais são o próprio tipo.
export type Requisito = "aso" | "nr18" | string;
export const ROTULO_REQUISITO = (r: Requisito) =>
  r === "aso" ? "ASO" : r === "nr18" ? "NR-18" : (tipoDoc(r)?.l ?? r);

export interface DocTrab {
  tipo: string;
  emissao: string | null;
  validade: string | null;
}

export type Vencimento = "valido" | "vencendo" | "vencido" | "sem_validade";
export function vencimento(validade: string | null, hoje: string, antes = 30): Vencimento {
  if (!validade) return "sem_validade";
  if (validade < hoje) return "vencido";
  if (validade <= somarDias(hoje, antes)) return "vencendo";
  return "valido";
}
export const ROTULO_VENCIMENTO: Record<Vencimento, string> = {
  valido: "Em dia",
  vencendo: "Vence em até 30 dias",
  vencido: "Vencido",
  sem_validade: "Sem validade",
};

// O documento mais recente (pela emissão, depois pela validade) que atende o requisito.
export function docDoRequisito(docs: DocTrab[], r: Requisito): DocTrab | null {
  const atende = (t: string) =>
    r === "aso"
      ? ehAso(t)
      : r === "nr18"
        ? t === "nr18_admissional" || t === "nr18_periodico"
        : t === r;
  const ds = docs
    .filter((d) => atende(d.tipo))
    .sort(
      (a, b) =>
        (b.emissao ?? "").localeCompare(a.emissao ?? "") ||
        (b.validade ?? "9999").localeCompare(a.validade ?? "9999"),
    );
  return ds[0] ?? null;
}

export type Situacao = "apto" | "pendente" | "bloqueado";
export const ROTULO_SITUACAO: Record<Situacao, string> = {
  apto: "Apto",
  pendente: "Pendente",
  bloqueado: "Bloqueado",
};
export const TOM_SITUACAO: Record<Situacao, "ok" | "nc" | "andamento"> = {
  apto: "ok",
  pendente: "andamento",
  bloqueado: "nc",
};
export interface ResultadoSituacao {
  situacao: Situacao;
  motivos: string[]; // o que bloqueia ou falta
  avisos: string[]; // vence em até 30 dias
}

// Bloqueado: ASO ou treinamento obrigatório da função vencido, ou ASO demissional (desligado).
// Pendente: falta documento obrigatório. Apto: todos em dia (avisa o que vence em 30 dias).
export function situacaoTrabalhador(
  docs: DocTrab[],
  requisitos: Requisito[],
  hoje: string,
  ativo = true,
): ResultadoSituacao {
  const motivos: string[] = [];
  const faltas: string[] = [];
  const avisos: string[] = [];
  if (!ativo) return { situacao: "bloqueado", motivos: ["Inativo"], avisos };
  const reqs = [...new Set(["aso", ...requisitos])];
  for (const r of reqs) {
    const d = docDoRequisito(docs, r);
    const nome = ROTULO_REQUISITO(r);
    if (!d) faltas.push(`Falta ${nome}`);
    else if (r === "aso" && d.tipo === "aso_demissional") motivos.push("ASO demissional");
    else {
      const v = vencimento(d.validade, hoje);
      if (v === "vencido") motivos.push(`${nome} vencido`);
      else if (v === "vencendo") avisos.push(`${nome} vence em ${d.validade}`);
    }
  }
  if (motivos.length) return { situacao: "bloqueado", motivos: [...motivos, ...faltas], avisos };
  if (faltas.length) return { situacao: "pendente", motivos: faltas, avisos };
  return { situacao: "apto", motivos: [], avisos };
}

// ───────────── documentos da obra e da empreiteira ─────────────

export const DOCS_OBRA: { v: string; l: string; nr: string; obrigatorio: boolean }[] = [
  { v: "pgr", l: "PGR do canteiro", nr: "NR-01/NR-18", obrigatorio: true },
  { v: "area_vivencia", l: "Projeto da área de vivência", nr: "NR-18/NR-24", obrigatorio: true },
  {
    v: "eletrico_provisorio",
    l: "Projeto elétrico das instalações temporárias",
    nr: "NR-10/NR-18",
    obrigatorio: true,
  },
  {
    v: "protecao_coletiva",
    l: "Projeto dos sistemas de proteção coletiva",
    nr: "NR-18",
    obrigatorio: true,
  },
  { v: "pcmso", l: "PCMSO", nr: "NR-07", obrigatorio: true },
  { v: "plano_emergencia", l: "Plano de emergência", nr: "NR-18/NR-23", obrigatorio: true },
  { v: "comunicacao_previa", l: "Comunicação prévia de obra", nr: "NR-18", obrigatorio: true },
  { v: "cipa", l: "CIPA ou designado", nr: "NR-05", obrigatorio: true },
  { v: "ordem_servico", l: "Ordens de serviço de SST", nr: "NR-01", obrigatorio: false },
  { v: "outro", l: "Outro documento", nr: "", obrigatorio: false },
];
export const DOCS_EMPREITEIRA: { v: string; l: string }[] = [
  { v: "pgr", l: "PGR / inventário de riscos da contratada" },
  { v: "pcmso", l: "PCMSO" },
  { v: "cnpj", l: "Cartão CNPJ" },
  { v: "relacao_empregados", l: "Relação de empregados" },
  { v: "cat", l: "CAT emitida" },
  { v: "outro", l: "Outro documento" },
];

export interface DocVersao {
  tipo: string;
  versao: number;
  validade: string | null;
}
// Situação dos documentos da obra: o vigente de cada tipo (maior versão), faltando e vencendo.
export function situacaoDocsObra(docs: DocVersao[], hoje: string) {
  const vigente = new Map<string, DocVersao>();
  for (const d of docs) {
    const a = vigente.get(d.tipo);
    if (!a || d.versao > a.versao) vigente.set(d.tipo, d);
  }
  const faltando = DOCS_OBRA.filter((t) => t.obrigatorio && !vigente.has(t.v)).map((t) => t.v);
  const vencidos: string[] = [];
  const vencendo: string[] = [];
  for (const [tipo, d] of vigente) {
    const v = vencimento(d.validade, hoje);
    if (v === "vencido") vencidos.push(tipo);
    if (v === "vencendo") vencendo.push(tipo);
  }
  return { vigente, faltando, vencidos, vencendo };
}

// ───────────── PGR: matriz de risco (5 × 5) ─────────────

export type NivelRisco = "baixo" | "moderado" | "alto" | "critico";
export const ROTULO_NIVEL: Record<NivelRisco, string> = {
  baixo: "Baixo",
  moderado: "Moderado",
  alto: "Alto",
  critico: "Crítico",
};
export const TOM_NIVEL: Record<NivelRisco, "ok" | "andamento" | "nc" | "aberta"> = {
  baixo: "ok",
  moderado: "aberta",
  alto: "andamento",
  critico: "nc",
};
export function nivelRisco(severidade: number, probabilidade: number) {
  const s = Math.min(5, Math.max(1, Math.round(severidade)));
  const p = Math.min(5, Math.max(1, Math.round(probabilidade)));
  const pontos = s * p;
  const nivel: NivelRisco =
    pontos >= 20 ? "critico" : pontos >= 10 ? "alto" : pontos >= 5 ? "moderado" : "baixo";
  return { pontos, nivel };
}
export const TIPOS_RISCO = [
  { v: "fisico", l: "Físico" },
  { v: "quimico", l: "Químico" },
  { v: "biologico", l: "Biológico" },
  { v: "ergonomico", l: "Ergonômico" },
  { v: "acidente", l: "Acidente (mecânico)" },
  { v: "psicossocial", l: "Psicossocial" },
] as const;

// Fase da obra pelas tarefas do Prazo em andamento hoje (palavras do agrupador/pacote/nome).
export const FASES = ["fundacao", "estrutura", "alvenaria", "acabamento"] as const;
export type Fase = (typeof FASES)[number];
export const ROTULO_FASE: Record<Fase, string> = {
  fundacao: "Fundação",
  estrutura: "Estrutura",
  alvenaria: "Alvenaria",
  acabamento: "Acabamento",
};
const PALAVRAS_FASE: Record<Fase, RegExp> = {
  fundacao: /funda[cç][aã]o|estaca|sapata|bloco de coroamento|baldrame|escava[cç]/i,
  estrutura: /estrutura|laje|pilar|viga|concretagem|forma|arma[cç][aã]o/i,
  alvenaria: /alvenaria|veda[cç][aã]o|bloco cer[aâ]mico|parede/i,
  acabamento: /acabamento|revestimento|pintura|piso|forro|esquadria|lou[cç]a|reboco|gesso/i,
};
export function faseAtual(
  tarefas: { nome: string; agrupador?: string; pacote?: string; inicio: string; termino: string }[],
  hoje: string,
): Fase | null {
  const conta = new Map<Fase, number>();
  for (const t of tarefas) {
    if (t.inicio > hoje || t.termino < hoje) continue;
    const texto = `${t.agrupador ?? ""} ${t.pacote ?? ""} ${t.nome}`;
    for (const f of FASES) if (PALAVRAS_FASE[f].test(texto)) conta.set(f, (conta.get(f) ?? 0) + 1);
  }
  let melhor: Fase | null = null;
  for (const f of FASES)
    if ((conta.get(f) ?? 0) > (melhor ? (conta.get(melhor) ?? 0) : 0)) melhor = f;
  return melhor;
}
// Sugere revisar o PGR quando a obra mudou de fase desde a última revisão.
export const revisarPgr = (faseDoPgr: string | null, fase: Fase | null) =>
  !!fase && faseDoPgr !== fase;

// ───────────── inspeções ─────────────

export type Resultado = "C" | "NC" | "NA";
export type Gravidade = "baixa" | "media" | "alta" | "grave_iminente";
export const ROTULO_GRAVIDADE: Record<Gravidade, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  grave_iminente: "Grave e iminente",
};
export const TOM_GRAVIDADE: Record<Gravidade, "ok" | "aberta" | "andamento" | "nc"> = {
  baixa: "aberta",
  media: "andamento",
  alta: "nc",
  grave_iminente: "nc",
};

// Nota = conformes ÷ (conformes + não conformes); "não se aplica" e sem resposta ficam de fora.
export function notaInspecao(respostas: { resultado: Resultado | null }[]): number | null {
  const c = respostas.filter((r) => r.resultado === "C").length;
  const nc = respostas.filter((r) => r.resultado === "NC").length;
  return c + nc ? Math.round((c / (c + nc)) * 1000) / 10 : null;
}
export const faltamResponder = (respostas: { resultado: Resultado | null }[]) =>
  respostas.filter((r) => !r.resultado).length;

// Não conformidade precisa de gravidade; foto é recomendada.
export function validarConclusao(
  respostas: { resultado: Resultado | null; gravidade: Gravidade | null; texto: string }[],
): string[] {
  const erros: string[] = [];
  const f = faltamResponder(respostas);
  if (f) erros.push(`Faltam ${f} ${f === 1 ? "item" : "itens"} sem resposta.`);
  for (const r of respostas)
    if (r.resultado === "NC" && !r.gravidade) erros.push(`Informe a gravidade de “${r.texto}”.`);
  return erros;
}

// Conformidade agrupada (por tema ou por empreiteiro): média ponderada pelos itens respondidos.
export function conformidadePor<K extends string>(
  linhas: { chave: K; resultado: Resultado | null }[],
): { chave: K; conformes: number; respondidos: number; pct: number }[] {
  const m = new Map<K, { c: number; n: number }>();
  for (const l of linhas) {
    if (l.resultado !== "C" && l.resultado !== "NC") continue;
    const a = m.get(l.chave) ?? { c: 0, n: 0 };
    a.n++;
    if (l.resultado === "C") a.c++;
    m.set(l.chave, a);
  }
  return [...m]
    .map(([chave, a]) => ({
      chave,
      conformes: a.c,
      respondidos: a.n,
      pct: Math.round((a.c / a.n) * 1000) / 10,
    }))
    .sort((a, b) => a.pct - b.pct);
}

// Reincidência: mesma combinação (empreiteiro × tema) com não conformidade em mais de uma inspeção.
export function reincidencias(
  ncs: { inspecao_id: string; empreiteiro: string | null; tema: string }[],
): { empreiteiro: string | null; tema: string; inspecoes: number }[] {
  const m = new Map<string, { empreiteiro: string | null; tema: string; ids: Set<string> }>();
  for (const n of ncs) {
    const k = `${n.empreiteiro ?? ""}|${n.tema}`;
    const a = m.get(k) ?? { empreiteiro: n.empreiteiro, tema: n.tema, ids: new Set<string>() };
    a.ids.add(n.inspecao_id);
    m.set(k, a);
  }
  return [...m.values()]
    .filter((a) => a.ids.size > 1)
    .map((a) => ({ empreiteiro: a.empreiteiro, tema: a.tema, inspecoes: a.ids.size }))
    .sort((a, b) => b.inspecoes - a.inspecoes);
}

// ───────────── ações ─────────────

export type StatusAcao = "aberta" | "aguardando_verificacao" | "concluida" | "cancelada";
export const ROTULO_ACAO: Record<StatusAcao, string> = {
  aberta: "Aberta",
  aguardando_verificacao: "Aguardando verificação",
  concluida: "Concluída",
  cancelada: "Cancelada",
};
export const acaoAtrasada = (a: { status: string; prazo: string | null }, hoje: string) =>
  (a.status === "aberta" || a.status === "aguardando_verificacao") && !!a.prazo && a.prazo < hoje;
// Prazo sugerido pela gravidade (dias): grave e iminente é imediato.
export const PRAZO_GRAVIDADE: Record<Gravidade, number> = {
  grave_iminente: 0,
  alta: 2,
  media: 7,
  baixa: 15,
};

// ───────────── permissão de trabalho ─────────────

export type TipoPt = "altura" | "confinado" | "quente" | "eletricidade" | "icamento";
export const TIPOS_PT: { v: TipoPt; l: string; nr: string; requisitos: Requisito[] }[] = [
  { v: "altura", l: "Trabalho em altura", nr: "NR-35", requisitos: ["nr35"] },
  { v: "confinado", l: "Espaço confinado", nr: "NR-33", requisitos: ["nr33"] },
  { v: "quente", l: "Trabalho a quente", nr: "NR-18/NR-34", requisitos: [] },
  { v: "eletricidade", l: "Serviços em eletricidade", nr: "NR-10", requisitos: ["nr10"] },
  { v: "icamento", l: "Içamento de cargas", nr: "NR-11/NR-18", requisitos: ["nr11"] },
];
export const tipoPt = (v: string) => TIPOS_PT.find((t) => t.v === v);

// Cada membro da equipe precisa estar apto e com os treinamentos do tipo válidos até o fim da PT.
export function validarEquipePt(
  tipo: TipoPt,
  fimDaPt: string, // AAAA-MM-DD
  equipe: { id: string; nome: string; situacao: Situacao; docs: DocTrab[] }[],
): { id: string; nome: string; problemas: string[] }[] {
  const reqs = tipoPt(tipo)?.requisitos ?? [];
  return equipe
    .map((m) => {
      const problemas: string[] = [];
      if (m.situacao !== "apto")
        problemas.push(`está ${ROTULO_SITUACAO[m.situacao].toLowerCase()}`);
      for (const r of reqs) {
        const d = docDoRequisito(m.docs, r);
        if (!d) problemas.push(`sem ${ROTULO_REQUISITO(r)}`);
        else if (d.validade && d.validade < fimDaPt)
          problemas.push(`${ROTULO_REQUISITO(r)} vence antes do fim da PT`);
      }
      return { id: m.id, nome: m.nome, problemas };
    })
    .filter((m) => m.problemas.length);
}

// ───────────── EPI ─────────────

export function situacaoEpi(
  e: { ca_validade: string | null; troca_dias: number | null; ultima_entrega: string | null },
  hoje: string,
): { caVencido: boolean; trocaVencida: boolean; proximaTroca: string | null } {
  const proximaTroca =
    e.troca_dias && e.ultima_entrega ? somarDias(e.ultima_entrega, e.troca_dias) : null;
  return {
    caVencido: !!e.ca_validade && e.ca_validade < hoje,
    trocaVencida: !!proximaTroca && proximaTroca <= hoje,
    proximaTroca,
  };
}
// Saldo de EPI com o trabalhador: entregas e trocas somam, devoluções subtraem.
export function saldoEpi(movs: { tipo: "entrega" | "troca" | "devolucao"; quantidade: number }[]) {
  return movs.reduce(
    (s, m) =>
      s + (m.tipo === "devolucao" ? -m.quantidade : m.tipo === "entrega" ? m.quantidade : 0),
    0,
  );
}

// ───────────── ocorrências e indicadores ─────────────

export type TipoOcorrencia =
  | "acidente_com_afastamento"
  | "acidente_sem_afastamento"
  | "incidente"
  | "quase_acidente"
  | "desvio";
export const TIPOS_OCORRENCIA: { v: TipoOcorrencia; l: string }[] = [
  { v: "acidente_com_afastamento", l: "Acidente com afastamento" },
  { v: "acidente_sem_afastamento", l: "Acidente sem afastamento" },
  { v: "incidente", l: "Incidente" },
  { v: "quase_acidente", l: "Quase acidente" },
  { v: "desvio", l: "Desvio / condição insegura" },
];
export const ehAcidente = (t: string) =>
  t === "acidente_com_afastamento" || t === "acidente_sem_afastamento";

// Dias desde o último acidente com afastamento (ou desde o início da contagem).
export function diasSemAcidente(
  ocorrencias: { tipo: string; data: string }[],
  hoje: string,
  inicio: string,
): number {
  const ultimo = ocorrencias
    .filter((o) => o.tipo === "acidente_com_afastamento" && o.data <= hoje)
    .map((o) => o.data)
    .sort()
    .pop();
  return Math.max(0, diasEntre(ultimo ?? inicio, hoje));
}

// NBR 14280: TF = acidentes × 1.000.000 ÷ HHT; TG = (dias perdidos + debitados) × 1.000.000 ÷ HHT.
// Na taxa de frequência entram os acidentes com afastamento (a norma separa com e sem afastamento).
export function taxaFrequencia(acidentes: number, horasHomem: number): number | null {
  return horasHomem > 0 ? Math.round(((acidentes * 1_000_000) / horasHomem) * 100) / 100 : null;
}
export function taxaGravidade(dias: number, horasHomem: number): number | null {
  return horasHomem > 0 ? Math.round((dias * 1_000_000) / horasHomem) : null;
}
// Horas-homem pelo efetivo do RDO: pessoas no dia × horas por dia.
export const horasHomemDoEfetivo = (efetivo: { quantidade: number }[], horasPorDia = 8) =>
  efetivo.reduce((s, e) => s + e.quantidade, 0) * horasPorDia;

// ───────────── CPF (LGPD) ─────────────

export const soDigitos = (s: string) => s.replace(/\D/g, "");
export function cpfValido(cpf: string): boolean {
  const d = soDigitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
export const mascararCpf = (cpf: string) => {
  const d = soDigitos(cpf);
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
};
// Para quem não é SST: só os 3 primeiros e os 2 últimos.
export const cpfOculto = (cpf: string) => {
  const d = soDigitos(cpf);
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : "";
};

// ───────────── papéis ─────────────

// gestão SST: cadastram, emitem PT, aprovam inspeções, verificam ações e veem saúde (ASO/CPF)
export const gestorSst = (papel: string) =>
  papel === "admin_empresa" || papel === "tecnico_seguranca" || papel === "engenheiro_seguranca";
// tratam ações, inspecionam e registram paralisação: gestão SST e engenheiro da obra
export const trataSst = (papel: string) => gestorSst(papel) || papel === "engenheiro";

// Validade sugerida pela emissão e pelos meses do tipo (modelo; a pessoa confere no documento).
export function validadeSugerida(tipo: string, emissao: string | null): string | null {
  const m = tipoDoc(tipo)?.meses;
  if (!m || !emissao || !/^\d{4}-\d{2}-\d{2}$/.test(emissao)) return null;
  const [a, me, d] = emissao.split("-").map(Number) as [number, number, number];
  if (new Date(Date.UTC(a, me - 1, d)).toISOString().slice(0, 10) !== emissao) return null;
  const alvo = new Date(Date.UTC(a, me - 1 + m, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

// ───────────── PT: modelos de pré-requisitos e de APR (editáveis na própria PT) ─────────────

export const CHECKLIST_PT: Record<TipoPt, string[]> = {
  altura: [
    "Análise de risco feita e discutida com a equipe",
    "Pontos de ancoragem / linha de vida inspecionados",
    "Cintos tipo paraquedista e talabartes inspecionados",
    "Área abaixo isolada e sinalizada",
    "Condições do tempo adequadas (sem chuva forte ou vento)",
    "Plano de resgate definido e equipe ciente",
  ],
  confinado: [
    "Espaço identificado e PET (permissão de entrada) preenchida",
    "Atmosfera medida (O₂, inflamáveis, tóxicos) dentro dos limites",
    "Ventilação instalada e funcionando",
    "Vigia designado do lado de fora",
    "Equipamentos de resgate no local",
    "Bloqueio de energias e fluidos feito",
  ],
  quente: [
    "Área livre de materiais inflamáveis (raio de segurança)",
    "Extintor adequado ao lado do serviço",
    "Proteção contra fagulhas (mantas/anteparos)",
    "Cilindros presos e com válvulas e mangueiras em bom estado",
    "Vigia de incêndio durante e após o serviço",
  ],
  eletricidade: [
    "Circuito desenergizado e bloqueado (cadeado e etiqueta)",
    "Ausência de tensão testada",
    "Aterramento temporário instalado quando necessário",
    "Ferramentas isoladas e EPIs para eletricidade",
    "Trabalhadores autorizados (NR-10)",
  ],
  icamento: [
    "Plano de içamento / rigging para a carga",
    "Capacidade do equipamento e dos acessórios conferida",
    "Cintas, cabos e ganchos inspecionados",
    "Área de giro isolada; ninguém sob a carga",
    "Sinaleiro definido e comunicação combinada",
    "Vento dentro do limite do equipamento",
  ],
};

export interface EtapaApr {
  etapa: string;
  riscos: string;
  medidas: string;
}
export const APR_PT: Record<TipoPt, EtapaApr[]> = {
  altura: [
    {
      etapa: "Acesso ao local",
      riscos: "Queda de pessoa",
      medidas: "Escada/andaime adequado; ancorar antes de sair da área protegida",
    },
    {
      etapa: "Execução do serviço",
      riscos: "Queda de pessoa e de materiais",
      medidas: "Cinto ancorado o tempo todo; ferramentas amarradas; área abaixo isolada",
    },
  ],
  confinado: [
    {
      etapa: "Entrada",
      riscos: "Atmosfera perigosa, asfixia",
      medidas: "Medição contínua; ventilação; vigia; resgate pronto",
    },
    {
      etapa: "Execução",
      riscos: "Intoxicação, soterramento",
      medidas: "Rodízio; comunicação constante com o vigia",
    },
  ],
  quente: [
    { etapa: "Preparação", riscos: "Incêndio", medidas: "Retirar inflamáveis; extintor; mantas" },
    {
      etapa: "Solda/corte",
      riscos: "Queimadura, radiação, fumos",
      medidas: "Máscara de solda, luvas, avental; ventilação",
    },
  ],
  eletricidade: [
    {
      etapa: "Desenergização",
      riscos: "Choque elétrico",
      medidas: "Seccionar, bloquear, testar ausência de tensão",
    },
    {
      etapa: "Execução",
      riscos: "Choque, arco elétrico",
      medidas: "Ferramentas isoladas; EPI adequado; sinalização",
    },
  ],
  icamento: [
    {
      etapa: "Amarração",
      riscos: "Queda da carga",
      medidas: "Acessórios inspecionados; amarração conferida",
    },
    {
      etapa: "Içamento",
      riscos: "Atingimento por carga, tombamento",
      medidas: "Área isolada; sinaleiro; limite de vento",
    },
  ],
};

// Situação da PT agora: vigente (emitida e dentro do turno) ou vencida (emitida e passou do fim).
export function situacaoPt(p: { status: string; inicio: string; fim: string }, agora: string) {
  if (p.status !== "emitida") return p.status;
  if (agora > p.fim) return "vencida";
  if (agora < p.inicio) return "agendada";
  return "vigente";
}

// ───────────── crachá (QR) ─────────────

export const qrDoTrabalhador = (id: string) => `checkobra:trab:${id}`;
export function trabalhadorDoQr(codigo: string): string | null {
  const m = /^checkobra:trab:([0-9a-f-]{36})$/i.exec(codigo.trim());
  return m ? m[1]!.toLowerCase() : null;
}

// ───────────── ocorrências: investigação e exportação ─────────────

export interface Investigacao {
  metodo: "5porques" | "arvore";
  porques: string[]; // 5 porquês
  causas: string[]; // árvore de causas: fatos/antecedentes
  causa_raiz: string;
}
export function lerInvestigacao(j: unknown): Investigacao {
  const o = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
  const lista = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "")) : []);
  const porques = lista(o["porques"]);
  return {
    metodo: o["metodo"] === "arvore" ? "arvore" : "5porques",
    porques: [...porques, "", "", "", "", ""].slice(0, 5),
    causas: lista(o["causas"]),
    causa_raiz: String(o["causa_raiz"] ?? ""),
  };
}
export const GRAVIDADES_OCORRENCIA = [
  { v: "leve", l: "Leve" },
  { v: "moderada", l: "Moderada" },
  { v: "grave", l: "Grave" },
  { v: "fatal", l: "Fatal" },
] as const;

// CSV (separado por ponto e vírgula) com os dados que a empresa leva para a CAT/eSocial.
export function csvOcorrencias(
  linhas: {
    numero: number;
    tipo: string;
    data: string;
    hora: string | null;
    obra: string;
    trabalhador: string;
    empresa: string;
    local: string;
    descricao: string;
    parte_corpo: string;
    gravidade: string;
    cat_emitida: boolean;
    cat_numero: string;
    dias_perdidos: number;
    dias_debitados: number;
    testemunhas: string;
  }[],
): string {
  const cab = [
    "Número",
    "Tipo",
    "Data",
    "Hora",
    "Obra",
    "Trabalhador",
    "Empresa",
    "Local",
    "Descrição",
    "Parte do corpo",
    "Gravidade",
    "CAT emitida",
    "Nº da CAT",
    "Dias perdidos",
    "Dias debitados",
    "Testemunhas",
  ];
  const cel = (v: unknown) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rotulo = (t: string) => TIPOS_OCORRENCIA.find((x) => x.v === t)?.l ?? t;
  return [
    cab.join(";"),
    ...linhas.map((l) =>
      [
        `OC-${String(l.numero).padStart(4, "0")}`,
        rotulo(l.tipo),
        l.data,
        l.hora?.slice(0, 5) ?? "",
        l.obra,
        l.trabalhador,
        l.empresa,
        l.local,
        l.descricao,
        l.parte_corpo,
        l.gravidade,
        l.cat_emitida ? "Sim" : "Não",
        l.cat_numero,
        l.dias_perdidos,
        l.dias_debitados,
        l.testemunhas,
      ]
        .map(cel)
        .join(";"),
    ),
  ].join("\r\n");
}
