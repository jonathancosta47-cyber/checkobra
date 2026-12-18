// Plataforma SaaS: a mesma regra de modulo_contratado/modulo_liberado do banco, no front, para
// esconder menus sem ir ao servidor (o banco continua sendo a palavra final), situação da
// assinatura, faixa do topo, uso × limite, rota → módulo e MRR. Sem tela e sem banco.
import { dataBr, diasEntre, somarDias } from "./last-planner";

export type StatusAssinatura = "teste" | "ativa" | "inadimplente" | "suspensa" | "cancelada";
export const ROTULO_STATUS_ASSINATURA: Record<StatusAssinatura, string> = {
  teste: "Teste",
  ativa: "Ativa",
  inadimplente: "Inadimplente",
  suspensa: "Suspensa",
  cancelada: "Cancelada",
};
export const STATUS_ASSINATURA = Object.keys(ROTULO_STATUS_ASSINATURA) as StatusAssinatura[];
export const TOM_STATUS_ASSINATURA: Record<StatusAssinatura, "ok" | "nc" | "andamento" | "aberta"> =
  {
    ativa: "ok",
    teste: "andamento",
    inadimplente: "nc",
    suspensa: "nc",
    cancelada: "aberta",
  };

export interface ModuloCatalogo {
  chave: string;
  nome: string;
  descricao: string;
  grupo: string;
  ordem: number;
  essencial: boolean;
  ativo_na_plataforma: boolean;
}

export interface Excecao {
  modulo_chave: string;
  liberado: boolean;
  valido_ate: string | null;
  motivo?: string;
}

export interface Assinatura {
  status: StatusAssinatura | string;
  fim_teste: string | null;
  vence_em: string | null;
  inicio?: string;
  ciclo?: string;
  plano_id?: string;
}

export interface RegrasModulos {
  catalogo: ModuloCatalogo[];
  planoModulos: string[];
  excecoes: Excecao[];
  assinatura: Assinatura | null;
  carenciaDias: number;
  hoje: string; // AAAA-MM-DD (Brasília, vindo do servidor)
}

const valida = (x: Excecao, hoje: string) => !x.valido_ate || x.valido_ate >= hoje;

// teste no prazo, ativa ou inadimplente dentro da carência
export function emDia(a: Assinatura | null, carenciaDias: number, hoje: string) {
  if (!a) return false;
  if (a.status === "ativa") return true;
  if (a.status === "teste") return !a.fim_teste || a.fim_teste >= hoje;
  if (a.status === "inadimplente")
    return !a.vence_em || hoje <= somarDias(a.vence_em, carenciaDias);
  return false;
}

// sem assinatura: escreve (empresa antiga sem linha); com assinatura: só em dia
export const podeEscrever = (a: Assinatura | null, carenciaDias: number, hoje: string) =>
  a ? emDia(a, carenciaDias, hoje) : true;

export function moduloContratado(chave: string, r: RegrasModulos) {
  const m = r.catalogo.find((x) => x.chave === chave);
  if (!m || !m.ativo_na_plataforma) return false;
  if (m.essencial) return true;
  const doPlano = r.planoModulos.includes(chave);
  const extra = r.excecoes.some((x) => x.modulo_chave === chave && x.liberado && valida(x, r.hoje));
  const bloqueado = r.excecoes.some(
    (x) => x.modulo_chave === chave && !x.liberado && valida(x, r.hoje),
  );
  return (doPlano || extra) && !bloqueado;
}

export function moduloLiberado(chave: string, r: RegrasModulos) {
  if (!moduloContratado(chave, r)) return false;
  const m = r.catalogo.find((x) => x.chave === chave)!;
  return m.essencial || emDia(r.assinatura, r.carenciaDias, r.hoje);
}

export const modulosLiberados = (r: RegrasModulos) =>
  new Set(r.catalogo.filter((m) => moduloLiberado(m.chave, r)).map((m) => m.chave));

// Origem do módulo para a grade do painel master e para Configurações › Assinatura.
export type OrigemModulo = "essencial" | "plano" | "extra" | "bloqueado" | "fora" | "desligado";
export function origemModulo(
  chave: string,
  r: Omit<RegrasModulos, "assinatura" | "carenciaDias">,
): OrigemModulo {
  const m = r.catalogo.find((x) => x.chave === chave);
  if (!m || !m.ativo_na_plataforma) return "desligado";
  if (m.essencial) return "essencial";
  if (r.excecoes.some((x) => x.modulo_chave === chave && !x.liberado && valida(x, r.hoje)))
    return "bloqueado";
  if (r.planoModulos.includes(chave)) return "plano";
  if (r.excecoes.some((x) => x.modulo_chave === chave && x.liberado && valida(x, r.hoje)))
    return "extra";
  return "fora";
}

// ───────────── situação e faixa do topo ─────────────

export type Situacao =
  | { tipo: "ativa" }
  | { tipo: "teste"; dias: number }
  | { tipo: "teste_vencido" }
  | { tipo: "inadimplente"; ate: string | null }
  | { tipo: "inadimplente_vencido" }
  | { tipo: "suspensa" }
  | { tipo: "cancelada" }
  | { tipo: "sem_assinatura" };

export function situacao(a: Assinatura | null, carenciaDias: number, hoje: string): Situacao {
  if (!a) return { tipo: "sem_assinatura" };
  switch (a.status) {
    case "ativa":
      return { tipo: "ativa" };
    case "teste":
      if (!a.fim_teste) return { tipo: "teste", dias: Infinity };
      return a.fim_teste >= hoje
        ? { tipo: "teste", dias: diasEntre(hoje, a.fim_teste) }
        : { tipo: "teste_vencido" };
    case "inadimplente": {
      const ate = a.vence_em ? somarDias(a.vence_em, carenciaDias) : null;
      return !ate || hoje <= ate ? { tipo: "inadimplente", ate } : { tipo: "inadimplente_vencido" };
    }
    case "suspensa":
      return { tipo: "suspensa" };
    default:
      return { tipo: "cancelada" };
  }
}

export interface Faixa {
  tom: "aviso" | "alerta";
  texto: string;
  somenteLeitura: boolean;
}

// Faixa do topo: teste terminando (até 7 dias), inadimplência e modo somente leitura.
export function faixa(s: Situacao): Faixa | null {
  switch (s.tipo) {
    case "teste":
      if (s.dias > 7) return null;
      return {
        tom: "aviso",
        texto:
          s.dias === 0
            ? "Seu teste termina hoje."
            : `Seu teste termina em ${s.dias} ${s.dias === 1 ? "dia" : "dias"}.`,
        somenteLeitura: false,
      };
    case "teste_vencido":
      return {
        tom: "alerta",
        texto:
          "Seu período de teste terminou. O app está em modo somente leitura: você pode consultar e exportar os dados.",
        somenteLeitura: true,
      };
    case "inadimplente":
      return {
        tom: "alerta",
        texto: s.ate
          ? `Pagamento pendente. Regularize até ${dataBr(s.ate)} para não perder a edição.`
          : "Pagamento pendente. Regularize para não perder a edição.",
        somenteLeitura: false,
      };
    case "inadimplente_vencido":
    case "suspensa":
      return {
        tom: "alerta",
        texto:
          "Assinatura suspensa. O app está em modo somente leitura: você pode consultar e exportar os dados.",
        somenteLeitura: true,
      };
    case "cancelada":
      return {
        tom: "alerta",
        texto:
          "Assinatura cancelada. O app está em modo somente leitura: você pode consultar e exportar os dados.",
        somenteLeitura: true,
      };
    default:
      return null;
  }
}

// ───────────── uso × limite ─────────────

export interface UsoLimite {
  uso: number;
  limite: number | null; // null = ilimitado
  pct: number | null;
  perto: boolean; // 80% ou mais
  excedido: boolean;
}
export function usoLimite(uso: number, limite: number | null | undefined): UsoLimite {
  const l = limite == null ? null : Number(limite);
  if (l == null) return { uso, limite: null, pct: null, perto: false, excedido: false };
  const pct = l === 0 ? (uso > 0 ? 100 : 0) : Math.round((uso / l) * 100);
  return { uso, limite: l, pct, perto: pct >= 80, excedido: uso > l || (l === 0 && uso > 0) };
}
export const GB = 1024 ** 3;

// ───────────── rota → módulo ─────────────

const ROTAS: [prefixo: string, modulo: string][] = [
  ["/orcamento/contratos", "medicoes"],
  ["/orcamento/medicoes", "medicoes"],
  ["/orcamento", "orcamento"],
  ["/at", "assistencia_tecnica"],
  ["/vistorias", "vistorias"],
  ["/entregas", "vistorias"],
  ["/fvs", "fvs"],
  ["/planejamento", "planejamento"],
  ["/gestao-vista", "gestao_vista"],
  ["/diario", "diario_obra"],
  ["/bim", "bim"],
  ["/projetos", "projetos"],
  ["/tarefas", "tarefas"],
  ["/pessoas", "gestao_pessoas"],
  ["/seguranca", "sst"],
  ["/configuracoes/seguranca", "sst"],
  ["/suprimentos/requisicoes", "suprimentos_requisicoes"],
  ["/suprimentos/cotacoes", "suprimentos_cotacoes"],
  ["/suprimentos/pedidos", "suprimentos_pedidos"],
  ["/suprimentos/estoque", "estoque"],
  ["/suprimentos", "suprimentos"],
  ["/configuracoes/assistencia", "assistencia_tecnica"],
  ["/configuracoes/modelos", "fvs"],
  ["/configuracoes/causas", "planejamento"],
  ["/configuracoes/importacoes/orcamento", "orcamento"],
  ["/configuracoes/importacoes/sinapi", "orcamento"],
  ["/configuracoes/importacoes", "importacoes"],
  ["/configuracoes/insumos", "orcamento"],
  ["/configuracoes/sinapi", "orcamento"],
  ["/configuracoes/diario", "diario_obra"],
  ["/configuracoes/bim", "bim"],
  ["/configuracoes/suprimentos", "suprimentos"],
];

export function moduloDaRota(pathname: string): string | null {
  return modulosDaRota(pathname)?.[0] ?? null;
}

// Telas que valem para mais de um módulo abrem se qualquer um estiver liberado.
export function modulosDaRota(pathname: string): string[] | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/qualidade") return ["vistorias", "fvs"];
  if (p === "/projetos") return ["projetos", "bim"];
  if (/^\/empreendimentos\/[^/]+\/modelos$/.test(p)) return ["bim"];
  const hit = ROTAS.find(([pre]) => p === pre || p.startsWith(pre + "/"));
  return hit ? [hit[1]] : null;
}

// ───────────── painel master ─────────────

export interface PlanoPreco {
  preco_mensal: number | null;
  preco_anual: number | null;
}
// MRR estimado: assinaturas ativas e inadimplentes; anual ÷ 12.
export function mrr(itens: { status: string; ciclo: string; plano: PlanoPreco | undefined }[]) {
  return itens
    .filter((i) => i.status === "ativa" || i.status === "inadimplente")
    .reduce(
      (s, i) =>
        s +
        (i.ciclo === "anual"
          ? Number(i.plano?.preco_anual ?? 0) / 12
          : Number(i.plano?.preco_mensal ?? 0)),
      0,
    );
}

export const diasDeTeste = (fimTeste: string | null, hoje: string) =>
  fimTeste ? diasEntre(hoje, fimTeste) : null;

// mailto do "Falar com o administrador"
export function linkContato(email: string, modulo?: string, empresa?: string) {
  if (!email.trim()) return null;
  const assunto = modulo ? `Quero liberar o módulo ${modulo}` : "Assinatura do CheckObra";
  const corpo = empresa ? `Empresa: ${empresa}` : "";
  return `mailto:${email.trim()}?subject=${encodeURIComponent(assunto)}${corpo ? `&body=${encodeURIComponent(corpo)}` : ""}`;
}
