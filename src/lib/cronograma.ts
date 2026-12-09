// Cronograma (Gantt do Prazo): calendário de dias úteis, agendamento CPM com os 4 tipos de vínculo
// e defasagem, folgas, caminho crítico, ciclos, reprogramação das sucessoras, resumos (EAP) e
// comparação com a linha de base. Só lógica, sem tela e sem banco. Datas AAAA-MM-DD; o término é
// inclusivo (como nas lp_tarefas). As contas internas usam o "índice de dia útil" da obra.
import { diasEntre, somarDias } from "./last-planner";

// ───────────── calendário ─────────────

export interface Calendario {
  diasTrabalho: number[]; // 0 = domingo … 6 = sábado (padrão seg–sex)
  feriados: ReadonlySet<string>; // feriados nacionais + paralisações da obra
}

export const CALENDARIO_PADRAO: Calendario = { diasTrabalho: [1, 2, 3, 4, 5], feriados: new Set() };

const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();

export const ehDiaUtil = (d: string, cal: Calendario) =>
  cal.diasTrabalho.includes(diaDaSemana(d)) && !cal.feriados.has(d);

// O próprio dia, se for útil; senão o próximo (ou o anterior, com direcao = -1).
export function diaUtil(d: string, cal: Calendario, direcao: 1 | -1 = 1) {
  let x = d;
  for (let i = 0; i < 3660 && !ehDiaUtil(x, cal); i++) x = somarDias(x, direcao);
  return x;
}

// Soma n dias úteis (n pode ser negativo). Com n = 0 devolve o dia útil mais próximo adiante.
export function somarDiasUteis(d: string, n: number, cal: Calendario) {
  let x = diaUtil(d, cal, n < 0 ? -1 : 1);
  const passo = n < 0 ? -1 : 1;
  for (let k = Math.abs(n); k > 0;) {
    x = somarDias(x, passo);
    if (ehDiaUtil(x, cal)) k--;
  }
  return x;
}

// Dias úteis entre início e término (inclusive).
export function duracaoUtil(inicio: string, termino: string, cal: Calendario) {
  if (termino < inicio) return 0;
  let n = 0;
  for (let x = inicio; x <= termino; x = somarDias(x, 1)) if (ehDiaUtil(x, cal)) n++;
  return n;
}

// Término de quem começa em `inicio` e dura `duracao` dias úteis (marco: duração 0 = o próprio dia).
export const terminoPorDuracao = (inicio: string, duracao: number, cal: Calendario) =>
  duracao <= 0 ? diaUtil(inicio, cal) : somarDiasUteis(inicio, duracao - 1, cal);

// Índice de dia útil: converte datas em números para o CPM (só dias úteis contam).
class Indice {
  private datas: string[] = [];
  private pos = new Map<string, number>();
  constructor(
    private cal: Calendario,
    inicio: string,
    fim: string,
  ) {
    let x = diaUtil(somarDias(inicio, -400), cal);
    const ate = somarDias(fim, 800);
    while (x <= ate) {
      if (ehDiaUtil(x, cal)) {
        this.pos.set(x, this.datas.length);
        this.datas.push(x);
      }
      x = somarDias(x, 1);
    }
  }
  // dia útil ≥ d
  de(d: string): number {
    const util = diaUtil(d, this.cal);
    const p = this.pos.get(util);
    if (p !== undefined) return p;
    return util < this.datas[0]! ? 0 : this.datas.length - 1;
  }
  data(i: number): string {
    const k = Math.max(0, Math.min(this.datas.length - 1, i));
    if (k === i) return this.datas[k]!;
    // fora da faixa: extrapola em dias úteis
    return somarDiasUteis(this.datas[k]!, i - k, this.cal);
  }
}

// ───────────── tarefas e vínculos ─────────────

export type TipoVinculo = "TI" | "II" | "TT" | "IT";
export const ROTULO_VINCULO: Record<TipoVinculo, string> = {
  TI: "Término-início",
  II: "Início-início",
  TT: "Término-término",
  IT: "Início-término",
};

export interface TarefaCrono {
  id: string;
  inicio: string;
  termino: string;
  tipo?: "tarefa" | "resumo" | "marco" | string;
  executado?: number;
  peso?: number | null;
  pai_id?: string | null;
}

export interface Vinculo {
  antecessora_id: string;
  sucessora_id: string;
  tipo: TipoVinculo | string;
  defasagem_dias: number;
}

const ehMarco = (t: Pick<TarefaCrono, "tipo" | "inicio" | "termino">) => t.tipo === "marco";
const duracaoDe = (t: TarefaCrono, cal: Calendario) =>
  ehMarco(t) ? 0 : Math.max(1, duracaoUtil(t.inicio, t.termino, cal));

// Início mínimo da sucessora (em índice) para respeitar o vínculo com a antecessora.
// s/f = início e fim (exclusivo) da antecessora; d = duração da sucessora.
function inicioMinimo(tipo: string, s: number, f: number, defasagem: number, d: number) {
  switch (tipo) {
    case "II":
      return s + defasagem;
    case "TT":
      return f + defasagem - d;
    case "IT":
      return s + defasagem - d;
    default: // TI
      return f + defasagem;
  }
}

// ───────────── ciclos ─────────────

// Ordem topológica (Kahn). Se houver ciclo, devolve as tarefas de um ciclo (nunca trava).
export function ordenar(
  ids: string[],
  vinculos: Vinculo[],
): { ordem: string[]; ciclo: string[] | null } {
  const existe = new Set(ids);
  const vs = vinculos.filter((v) => existe.has(v.antecessora_id) && existe.has(v.sucessora_id));
  const grau = new Map(ids.map((id) => [id, 0]));
  const saem = new Map<string, string[]>();
  for (const v of vs) {
    grau.set(v.sucessora_id, (grau.get(v.sucessora_id) ?? 0) + 1);
    saem.set(v.antecessora_id, [...(saem.get(v.antecessora_id) ?? []), v.sucessora_id]);
  }
  const fila = ids.filter((id) => grau.get(id) === 0);
  const ordem: string[] = [];
  while (fila.length) {
    const id = fila.shift()!;
    ordem.push(id);
    for (const s of saem.get(id) ?? []) {
      grau.set(s, grau.get(s)! - 1);
      if (grau.get(s) === 0) fila.push(s);
    }
  }
  if (ordem.length === ids.length) return { ordem, ciclo: null };
  // acha um ciclo entre as que sobraram (DFS)
  const resto = new Set(ids.filter((id) => !ordem.includes(id)));
  const visitando = new Set<string>();
  const caminho: string[] = [];
  const dfs = (id: string): string[] | null => {
    visitando.add(id);
    caminho.push(id);
    for (const s of saem.get(id) ?? []) {
      if (!resto.has(s)) continue;
      if (visitando.has(s)) return caminho.slice(caminho.indexOf(s));
      const c = dfs(s);
      if (c) return c;
    }
    visitando.delete(id);
    caminho.pop();
    return null;
  };
  for (const id of resto) {
    const c = dfs(id);
    if (c) return { ordem, ciclo: c };
  }
  return { ordem, ciclo: [...resto] };
}

// ───────────── CPM ─────────────

export interface AnaliseTarefa {
  id: string;
  inicioCedo: string;
  terminoCedo: string;
  inicioTarde: string;
  terminoTarde: string;
  folgaTotal: number; // dias úteis
  folgaLivre: number;
  critica: boolean;
}

export interface Analise {
  tarefas: Map<string, AnaliseTarefa>;
  termino: string | null; // término do projeto
  ciclo: string[] | null;
}

// Analisa o cronograma como está (as datas atuais são o "início mais cedo"): calcula o mais tarde
// pelo passe para trás a partir do término do projeto, as folgas e o caminho crítico.
// Tarefas-resumo ficam fora (são derivadas dos filhos).
export function analisar(tarefas: TarefaCrono[], vinculos: Vinculo[], cal: Calendario): Analise {
  const ts = tarefas.filter((t) => t.tipo !== "resumo");
  if (!ts.length) return { tarefas: new Map(), termino: null, ciclo: null };
  const ids = ts.map((t) => t.id);
  const { ordem, ciclo } = ordenar(ids, vinculos);
  if (ciclo) return { tarefas: new Map(), termino: null, ciclo };
  const porId = new Map(ts.map((t) => [t.id, t]));
  const min = ts.reduce((m, t) => (t.inicio < m ? t.inicio : m), ts[0]!.inicio);
  const max = ts.reduce((m, t) => (t.termino > m ? t.termino : m), ts[0]!.termino);
  const ix = new Indice(cal, min, max);
  const d = new Map(ts.map((t) => [t.id, duracaoDe(t, cal)]));
  const es = new Map(ts.map((t) => [t.id, ix.de(t.inicio)]));
  const ef = new Map(ts.map((t) => [t.id, es.get(t.id)! + d.get(t.id)!]));
  const fimProjeto = Math.max(...ef.values());
  const vs = vinculos.filter((v) => porId.has(v.antecessora_id) && porId.has(v.sucessora_id));
  const sucessoras = new Map<string, Vinculo[]>();
  for (const v of vs)
    sucessoras.set(v.antecessora_id, [...(sucessoras.get(v.antecessora_id) ?? []), v]);

  // passe para trás: término mais tarde (exclusivo) de cada tarefa
  const lf = new Map<string, number>();
  for (const id of [...ordem].reverse()) {
    const di = d.get(id)!;
    let limite = fimProjeto;
    for (const v of sucessoras.get(id) ?? []) {
      const j = v.sucessora_id;
      const lsj = lf.get(j)! - d.get(j)!;
      const lfj = lf.get(j)!;
      const lag = v.defasagem_dias;
      const lfI =
        v.tipo === "II"
          ? lsj - lag + di
          : v.tipo === "TT"
            ? lfj - lag
            : v.tipo === "IT"
              ? lfj - lag + di
              : lsj - lag;
      limite = Math.min(limite, lfI);
    }
    lf.set(id, limite);
  }

  const res = new Map<string, AnaliseTarefa>();
  for (const id of ids) {
    const di = d.get(id)!;
    const s = es.get(id)!;
    const f = ef.get(id)!;
    const ls = lf.get(id)! - di;
    // folga livre: quanto atrasa sem empurrar nenhuma sucessora
    let livre = fimProjeto - f;
    for (const v of sucessoras.get(id) ?? []) {
      const j = v.sucessora_id;
      const minJ = inicioMinimo(v.tipo, s, f, v.defasagem_dias, d.get(j)!);
      livre = Math.min(livre, es.get(j)! - minJ);
    }
    const total = ls - s;
    res.set(id, {
      id,
      inicioCedo: ix.data(s),
      terminoCedo: di === 0 ? ix.data(s) : ix.data(f - 1),
      inicioTarde: ix.data(ls),
      terminoTarde: di === 0 ? ix.data(ls) : ix.data(lf.get(id)! - 1),
      folgaTotal: total,
      folgaLivre: Math.max(0, livre),
      critica: total <= 0,
    });
  }
  return { tarefas: res, termino: ix.data(fimProjeto - 1), ciclo: null };
}

// ───────────── reprogramação ─────────────

export interface Mudanca {
  id: string;
  inicio: string;
  termino: string;
  antes: { inicio: string; termino: string };
}

// Ao mover/alongar tarefas (alteradas), propõe empurrar as sucessoras que passariam a violar um
// vínculo, mantendo a duração (em dias úteis). Nunca puxa ninguém para trás. O usuário confirma.
export function reprogramar(
  tarefas: TarefaCrono[],
  vinculos: Vinculo[],
  cal: Calendario,
  alteradas: Record<string, { inicio: string; termino: string }>,
  // "fixas": a tarefa movida fica onde o usuário pôs; "minimas": a data é só o mínimo (ainda
  // respeita as antecessoras), usado no "a partir de hoje"
  modo: "fixas" | "minimas" = "fixas",
): { mudancas: Mudanca[]; ciclo: string[] | null } {
  const ts = tarefas
    .filter((t) => t.tipo !== "resumo")
    .map((t) => ({ ...t, ...(alteradas[t.id] ?? {}) }));
  const { ordem, ciclo } = ordenar(
    ts.map((t) => t.id),
    vinculos,
  );
  if (ciclo) return { mudancas: [], ciclo };
  const porId = new Map(ts.map((t) => [t.id, t]));
  const min = ts.reduce((m, t) => (t.inicio < m ? t.inicio : m), ts[0]?.inicio ?? "2000-01-01");
  const max = ts.reduce((m, t) => (t.termino > m ? t.termino : m), ts[0]?.termino ?? "2000-01-01");
  const ix = new Indice(cal, min, max);
  const antecessoras = new Map<string, Vinculo[]>();
  for (const v of vinculos)
    if (porId.has(v.antecessora_id) && porId.has(v.sucessora_id))
      antecessoras.set(v.sucessora_id, [...(antecessoras.get(v.sucessora_id) ?? []), v]);
  const original = new Map(tarefas.map((t) => [t.id, { inicio: t.inicio, termino: t.termino }]));
  for (const id of ordem) {
    const t = porId.get(id)!;
    if (alteradas[id] && modo === "fixas") continue; // a que o usuário moveu fica onde ele pôs
    const d = duracaoDe(t, cal);
    let s = ix.de(t.inicio);
    let precisa = s;
    for (const v of antecessoras.get(id) ?? []) {
      const a = porId.get(v.antecessora_id)!;
      const sa = ix.de(a.inicio);
      const fa = sa + duracaoDe(a, cal);
      precisa = Math.max(precisa, inicioMinimo(v.tipo, sa, fa, v.defasagem_dias, d));
    }
    if (precisa > s) {
      s = precisa;
      t.inicio = ix.data(s);
      t.termino = d === 0 ? t.inicio : ix.data(s + d - 1);
    }
  }
  const mudancas: Mudanca[] = [];
  for (const t of ts) {
    const o = original.get(t.id)!;
    if (o && (o.inicio !== t.inicio || o.termino !== t.termino))
      mudancas.push({ id: t.id, inicio: t.inicio, termino: t.termino, antes: o });
  }
  return { mudancas, ciclo: null };
}

// "Reprogramar a partir de hoje": quem ainda não começou e ficou para trás vai para hoje (próximo
// dia útil), mantendo a duração; depois as sucessoras são empurradas.
export function reprogramarAPartirDeHoje(
  tarefas: TarefaCrono[],
  vinculos: Vinculo[],
  cal: Calendario,
  hoje: string,
) {
  const inicio = diaUtil(hoje, cal);
  const minimas: Record<string, { inicio: string; termino: string }> = {};
  for (const t of tarefas) {
    if (t.tipo === "resumo" || (t.executado ?? 0) > 0 || t.inicio >= inicio) continue;
    minimas[t.id] = { inicio, termino: terminoPorDuracao(inicio, duracaoDe(t, cal), cal) };
  }
  return reprogramar(tarefas, vinculos, cal, minimas, "minimas");
}

// ───────────── resumos (EAP) ─────────────

export interface Resumo {
  inicio: string;
  termino: string;
  executado: number; // média ponderada (peso, senão duração), como no last-planner
}

// Datas e % dos resumos a partir dos filhos (recursivo). Resumo sem filhos fica como está.
export function resumos(tarefas: TarefaCrono[]): Map<string, Resumo> {
  const filhos = new Map<string, TarefaCrono[]>();
  for (const t of tarefas) if (t.pai_id) filhos.set(t.pai_id, [...(filhos.get(t.pai_id) ?? []), t]);
  const res = new Map<string, Resumo>();
  const visitando = new Set<string>();
  const calc = (t: TarefaCrono): Resumo & { peso: number } => {
    const fs = filhos.get(t.id);
    if (!fs?.length || visitando.has(t.id)) {
      const peso = t.peso && t.peso > 0 ? t.peso : Math.max(1, diasEntre(t.inicio, t.termino) + 1);
      return { inicio: t.inicio, termino: t.termino, executado: t.executado ?? 0, peso };
    }
    visitando.add(t.id);
    const xs = fs.map(calc);
    visitando.delete(t.id);
    const pesoTotal = xs.reduce((s, x) => s + x.peso, 0);
    const r = {
      inicio: xs.reduce((m, x) => (x.inicio < m ? x.inicio : m), xs[0]!.inicio),
      termino: xs.reduce((m, x) => (x.termino > m ? x.termino : m), xs[0]!.termino),
      executado: pesoTotal
        ? Math.round((xs.reduce((s, x) => s + x.executado * x.peso, 0) / pesoTotal) * 10) / 10
        : 0,
    };
    res.set(t.id, r);
    return { ...r, peso: pesoTotal };
  };
  for (const t of tarefas) if (filhos.has(t.id) && !res.has(t.id)) calc(t);
  return res;
}

// ───────────── linha de base ─────────────

export interface ItemLinhaBase {
  tarefa_id: string;
  inicio: string;
  fim: string;
}

export interface Desvio {
  inicio: number; // dias corridos (+ = atrasou)
  termino: number;
}

export function desvios(tarefas: TarefaCrono[], base: ItemLinhaBase[]) {
  const b = new Map(base.map((x) => [x.tarefa_id, x]));
  const porTarefa = new Map<string, Desvio>();
  for (const t of tarefas) {
    const x = b.get(t.id);
    if (x)
      porTarefa.set(t.id, {
        inicio: diasEntre(x.inicio, t.inicio),
        termino: diasEntre(x.fim, t.termino),
      });
  }
  const atuais = tarefas.filter((t) => t.tipo !== "resumo");
  const fimAtual = atuais.reduce<string | null>(
    (m, t) => (!m || t.termino > m ? t.termino : m),
    null,
  );
  const fimBase = base.reduce<string | null>((m, x) => (!m || x.fim > m ? x.fim : m), null);
  return {
    porTarefa,
    projeto: fimAtual && fimBase ? diasEntre(fimBase, fimAtual) : null,
    semBase: atuais.filter((t) => !b.has(t.id)).length,
  };
}

// ───────────── predecessoras em texto (MS Project / planilha) ─────────────

// "3", "3TI", "5FS+2", "7SS-1d", "4II+3 dias" → { ref, tipo, defasagem }
export function lerPredecessoras(
  texto: string,
): { ref: string; tipo: TipoVinculo; defasagem: number }[] {
  const mapa: Record<string, TipoVinculo> = {
    TI: "TI",
    FS: "TI",
    II: "II",
    SS: "II",
    TT: "TT",
    FF: "TT",
    IT: "IT",
    SF: "IT",
  };
  return texto
    .split(/[;,]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m =
        /^(\w+?)\s*(TI|FS|II|SS|TT|FF|IT|SF)?\s*(?:([+-])\s*(\d+)\s*(?:d|dias?|days?)?)?$/i.exec(p);
      if (!m) return null;
      return {
        ref: m[1]!,
        tipo: mapa[(m[2] ?? "TI").toUpperCase()]!,
        defasagem: m[3] ? (m[3] === "-" ? -1 : 1) * Number(m[4]) : 0,
      };
    })
    .filter((x): x is { ref: string; tipo: TipoVinculo; defasagem: number } => !!x);
}

export const textoPredecessoras = (vs: { codigo: string; tipo: string; defasagem: number }[]) =>
  vs
    .map(
      (v) =>
        `${v.codigo}${v.tipo === "TI" && !v.defasagem ? "" : v.tipo}${v.defasagem ? `${v.defasagem > 0 ? "+" : ""}${v.defasagem}d` : ""}`,
    )
    .join("; ");

// MS Project: Type 0=FF 1=FS 2=SF 3=SS; LinkLag em décimos de minuto (8 h/dia = 4800).
export const TIPO_MSP: Record<string, TipoVinculo> = { "0": "TT", "1": "TI", "2": "IT", "3": "II" };
export const MSP_DO_TIPO: Record<TipoVinculo, string> = { TT: "0", TI: "1", IT: "2", II: "3" };
export const defasagemDoMsp = (linkLag: string | number) => Math.round(Number(linkLag || 0) / 4800);
