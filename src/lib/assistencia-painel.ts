// Indicadores do painel da AT: abertos, SLA vencido, concluídos no mês, tempos médios, %
// procedente, Pareto por sistema e por causa, chamados por unidade (com reincidência), custos por
// causa e por empreiteiro e "lições aprendidas" (atividades com mais chamados procedentes por falha
// de execução). Só lógica, sem tela e sem banco.
import { centavos } from "./moeda";
import {
  encerrado,
  ROTULO_CAUSA,
  seloSla,
  type Causa,
  type ChamadoSla,
  type RegraSla,
} from "./assistencia";

export interface ChamadoPainel extends ChamadoSla {
  id: string;
  local_id: string;
  local_nome: string;
  sistema_nome: string;
  codigo_sequencia: string;
  parecer: string | null;
  causa: string | null;
  empreiteiro_id: string | null;
  concluido_em: string | null;
}

const horas = (de: string, ate: string) =>
  (new Date(ate).getTime() - new Date(de).getTime()) / 3600_000;
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function indicadores(
  chamados: ChamadoPainel[],
  regras: RegraSla[],
  agora = new Date(),
  feriados: ReadonlySet<string> = new Set(),
) {
  const mes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
  const mesLocal = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const comParecer = chamados.filter((c) => c.parecer);
  const procedentes = comParecer.filter(
    (c) => c.parecer === "procedente" || c.parecer === "parcial",
  );
  return {
    abertos: chamados.filter((c) => !encerrado(c.status)).length,
    slaVencido: chamados.filter((c) => seloSla(c, regras, agora, feriados) === "vencido").length,
    concluidosNoMes: chamados.filter(
      (c) => c.status === "concluido" && c.concluido_em && mesLocal(c.concluido_em) === mes,
    ).length,
    // 1º atendimento = da abertura à triagem (horas); solução = da abertura à conclusão (dias)
    mediaAtendimentoHoras: media(
      chamados.filter((c) => c.triagem_em).map((c) => horas(c.aberto_em, c.triagem_em!)),
    ),
    mediaSolucaoDias: media(
      chamados
        .filter((c) => c.status === "concluido" && c.concluido_em)
        .map((c) => horas(c.aberto_em, c.concluido_em!) / 24),
    ),
    // parcial conta como procedente (houve reparo em garantia)
    pctProcedente: comParecer.length ? (procedentes.length / comParecer.length) * 100 : null,
    comParecer: comParecer.length,
  };
}

export interface BarraPareto {
  rotulo: string;
  qtd: number;
  pctAcumulado: number;
}

// Maiores primeiro (empate: ordem alfabética), com o % acumulado.
export function pareto(rotulos: string[]): BarraPareto[] {
  const n = new Map<string, number>();
  for (const r of rotulos) n.set(r, (n.get(r) ?? 0) + 1);
  const total = rotulos.length;
  let acc = 0;
  return [...n.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
    .map(([rotulo, qtd]) => {
      acc += qtd;
      return { rotulo, qtd, pctAcumulado: total ? Math.round((acc / total) * 100) : 0 };
    });
}

export const paretoPorSistema = (cs: ChamadoPainel[]) =>
  pareto(cs.map((c) => c.sistema_nome || "Sem sistema"));
export const paretoPorCausa = (cs: ChamadoPainel[]) =>
  pareto(cs.filter((c) => c.causa).map((c) => ROTULO_CAUSA[c.causa as Causa] ?? c.causa!));

// Unidades com mais chamados; reincidência = chamados além do 1º no mesmo sistema.
export function porUnidade(cs: ChamadoPainel[]) {
  const m = new Map<
    string,
    { local_id: string; local_nome: string; qtd: number; sistemas: Map<string, number> }
  >();
  for (const c of cs) {
    const u = m.get(c.local_id) ?? {
      local_id: c.local_id,
      local_nome: c.local_nome,
      qtd: 0,
      sistemas: new Map(),
    };
    u.qtd++;
    if (c.sistema_nome) u.sistemas.set(c.sistema_nome, (u.sistemas.get(c.sistema_nome) ?? 0) + 1);
    m.set(c.local_id, u);
  }
  return [...m.values()]
    .map((u) => ({
      local_id: u.local_id,
      local_nome: u.local_nome,
      qtd: u.qtd,
      reincidencias: [...u.sistemas.values()].reduce((s, n) => s + Math.max(0, n - 1), 0),
      sistemaReincidente: [...u.sistemas.entries()].filter(([, n]) => n > 1).map(([s]) => s),
    }))
    .sort(
      (a, b) =>
        b.qtd - a.qtd ||
        b.reincidencias - a.reincidencias ||
        a.local_nome.localeCompare(b.local_nome, "pt-BR", { numeric: true }),
    );
}

export interface CustoChamado {
  chamado_id: string;
  material: number | string;
  mao_de_obra: number | string;
  empreiteiro: number | string;
}
export const totalDoCusto = (c: CustoChamado) =>
  centavos(c.material) + centavos(c.mao_de_obra) + centavos(c.empreiteiro);

// Custo total (centavos) agrupado por causa ou por empreiteiro, maiores primeiro.
export function custosPor(
  cs: ChamadoPainel[],
  custos: CustoChamado[],
  por: "causa" | "empreiteiro",
  nomeEmpreiteiro: (id: string) => string,
) {
  const porId = new Map(cs.map((c) => [c.id, c]));
  const m = new Map<string, bigint>();
  for (const k of custos) {
    const c = porId.get(k.chamado_id);
    if (!c) continue;
    const rotulo =
      por === "causa"
        ? c.causa
          ? (ROTULO_CAUSA[c.causa as Causa] ?? c.causa)
          : "Sem causa"
        : c.empreiteiro_id
          ? nomeEmpreiteiro(c.empreiteiro_id)
          : "Equipe própria";
    m.set(rotulo, (m.get(rotulo) ?? 0n) + totalDoCusto(k));
  }
  return [...m.entries()]
    .filter(([, v]) => v > 0n)
    .map(([rotulo, total]) => ({ rotulo, total }))
    .sort((a, b) =>
      b.total > a.total ? 1 : b.total < a.total ? -1 : a.rotulo.localeCompare(b.rotulo, "pt-BR"),
    );
}

// Atividades do sequenciamento com mais chamados procedentes (ou parciais) por falha de execução.
export function licoesAprendidas(cs: ChamadoPainel[]) {
  const m = new Map<string, number>();
  for (const c of cs)
    if (
      c.codigo_sequencia &&
      c.causa === "execucao" &&
      (c.parecer === "procedente" || c.parecer === "parcial")
    )
      m.set(c.codigo_sequencia, (m.get(c.codigo_sequencia) ?? 0) + 1);
  return [...m.entries()]
    .map(([codigo, qtd]) => ({ codigo, qtd }))
    .sort((a, b) => b.qtd - a.qtd || a.codigo.localeCompare(b.codigo));
}
