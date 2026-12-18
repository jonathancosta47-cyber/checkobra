// Agenda: regras puras. Horário de Brasília (America/Sao_Paulo, sem horário de verão desde 2019:
// UTC−3), ocorrências de eventos recorrentes num período, eventos de cada dia, colunas para
// eventos sobrepostos (visão dia/semana), conflitos de horário e remarcar mantendo a duração.
import { diasEntre, somarDias } from "./last-planner";
import { dataEmBrasilia, lerRecorrencia, proximaOcorrencia } from "./tarefas";

export const FUSO = "America/Sao_Paulo";
const OFFSET = "-03:00";

// "HH:MM" de um instante, no horário de Brasília.
export function horaEmBrasilia(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}
// Instante (ISO UTC) de um dia + hora em Brasília.
export const instante = (data: string, hora: string) =>
  new Date(`${data}T${hora.slice(0, 5)}:00${OFFSET}`).toISOString();
// Minutos desde a meia-noite (Brasília).
export function minutosDoDia(iso: string) {
  const [h, m] = horaEmBrasilia(iso).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export interface EventoBase {
  id: string;
  titulo: string;
  inicio: string; // ISO
  fim: string; // ISO
  dia_inteiro: boolean;
  recorrencia?: unknown;
  cancelado?: boolean;
}

// Uma ocorrência (o próprio evento ou uma repetição), com a chave da ocorrência.
export interface Ocorrencia<E extends EventoBase> {
  evento: E;
  chave: string; // id@AAAA-MM-DD
  inicio: string;
  fim: string;
  repeticao: boolean;
}

// Ocorrências que tocam o período [de, ate] (datas AAAA-MM-DD de Brasília, inclusive).
export function ocorrencias<E extends EventoBase>(
  eventos: E[],
  de: string,
  ate: string,
  limite = 500,
) {
  const out: Ocorrencia<E>[] = [];
  for (const e of eventos) {
    if (e.cancelado) continue;
    const dia0 = dataEmBrasilia(e.inicio);
    const durMs = new Date(e.fim).getTime() - new Date(e.inicio).getTime();
    const hora = horaEmBrasilia(e.inicio);
    const r = lerRecorrencia(e.recorrencia);
    let dia: string | null = dia0;
    let n = 0;
    while (dia && n < limite) {
      const ini = dia === dia0 ? e.inicio : instante(dia, hora);
      const fim = new Date(new Date(ini).getTime() + durMs).toISOString();
      if (dataEmBrasilia(fim) >= de && dia <= ate)
        out.push({ evento: e, chave: `${e.id}@${dia}`, inicio: ini, fim, repeticao: dia !== dia0 });
      if (!r || dia > ate) break;
      dia = proximaOcorrencia(r, dia);
      n++;
    }
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

// Ocorrências de um dia (as de vários dias aparecem em todos os dias que cobrem).
export function doDia<E extends EventoBase>(lista: Ocorrencia<E>[], dia: string) {
  return lista.filter((o) => dataEmBrasilia(o.inicio) <= dia && dataEmBrasilia(o.fim) >= dia);
}

// Visão dia/semana: posição (topo e altura em minutos) e coluna para não sobrepor.
export interface Posicionado<E extends EventoBase> extends Ocorrencia<E> {
  de: number; // minutos no dia
  ate: number;
  coluna: number;
  colunas: number; // quantas colunas no grupo sobreposto
}
export function dispor<E extends EventoBase>(
  lista: Ocorrencia<E>[],
  dia: string,
): Posicionado<E>[] {
  const comHora = doDia(lista, dia)
    .filter((o) => !o.evento.dia_inteiro)
    .map((o) => {
      const de = dataEmBrasilia(o.inicio) < dia ? 0 : minutosDoDia(o.inicio);
      const ate = dataEmBrasilia(o.fim) > dia ? 24 * 60 : Math.max(de + 15, minutosDoDia(o.fim));
      return { ...o, de, ate, coluna: 0, colunas: 1 };
    })
    .sort((a, b) => a.de - b.de || b.ate - a.ate);
  // grupos de eventos que se encostam; dentro do grupo, a primeira coluna livre
  let grupo: Posicionado<E>[] = [];
  let fimGrupo = -1;
  const fechar = () => {
    const n = Math.max(1, ...grupo.map((g) => g.coluna + 1));
    for (const g of grupo) g.colunas = n;
    grupo = [];
  };
  for (const o of comHora) {
    if (o.de >= fimGrupo) {
      fechar();
      fimGrupo = -1;
    }
    const ocupadas = new Set(grupo.filter((g) => g.ate > o.de).map((g) => g.coluna));
    let c = 0;
    while (ocupadas.has(c)) c++;
    o.coluna = c;
    grupo.push(o);
    fimGrupo = Math.max(fimGrupo, o.ate);
  }
  fechar();
  return comHora;
}

// Dois horários se sobrepõem (encostar não conta).
export const sobrepoe = (a: { inicio: string; fim: string }, b: { inicio: string; fim: string }) =>
  a.inicio < b.fim && b.inicio < a.fim;

// Conflitos de cada pessoa: os eventos dela que se sobrepõem a um horário.
export function conflitos<E extends EventoBase & { pessoas: string[] }>(
  eventos: E[],
  horario: { inicio: string; fim: string; ignorar?: string },
) {
  const por = new Map<string, E[]>();
  for (const e of eventos) {
    if (e.cancelado || e.id === horario.ignorar || !sobrepoe(e, horario)) continue;
    for (const p of e.pessoas) por.set(p, [...(por.get(p) ?? []), e]);
  }
  return por;
}

// Remarcar: novo dia (e hora, na visão dia/semana) mantendo a duração.
export function remarcar(
  e: Pick<EventoBase, "inicio" | "fim" | "dia_inteiro">,
  novoDia: string,
  novaHora?: string,
): { inicio: string; fim: string } {
  const dur = new Date(e.fim).getTime() - new Date(e.inicio).getTime();
  const hora = novaHora ?? horaEmBrasilia(e.inicio);
  const inicio = e.dia_inteiro ? instante(novoDia, "00:00") : instante(novoDia, hora);
  return { inicio, fim: new Date(new Date(inicio).getTime() + dur).toISOString() };
}

// Hora "arredondada" de um ponto clicado/solto na grade (passos de 15 min).
export function horaDaGrade(minutos: number, passo = 15) {
  const m = Math.max(0, Math.min(24 * 60 - passo, Math.round(minutos / passo) * passo));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// Dias de uma visão: dia, semana (seg–dom) ou mês (semanas completas).
export function diasDaVisao(visao: "dia" | "semana" | "mes", ref: string) {
  const dow = (new Date(`${ref}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  if (visao === "dia") return [ref];
  if (visao === "semana") return Array.from({ length: 7 }, (_, i) => somarDias(ref, i - dow));
  const primeiro = `${ref.slice(0, 7)}-01`;
  const ini = somarDias(primeiro, -((new Date(`${primeiro}T12:00:00Z`).getUTCDay() + 6) % 7));
  const ultimo = new Date(Date.UTC(Number(ref.slice(0, 4)), Number(ref.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);
  const fim = somarDias(ultimo, 6 - ((new Date(`${ultimo}T12:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: diasEntre(ini, fim) + 1 }, (_, i) => somarDias(ini, i));
}

// "seg 13/01 · 09:00–10:00" / "Dia inteiro".
export function rotuloHorario(o: { inicio: string; fim: string; dia_inteiro?: boolean }) {
  if (o.dia_inteiro) return "Dia inteiro";
  const d1 = dataEmBrasilia(o.inicio);
  const d2 = dataEmBrasilia(o.fim);
  const h = `${horaEmBrasilia(o.inicio)}–${horaEmBrasilia(o.fim)}`;
  return d1 === d2 ? h : `${h} (até ${d2.slice(8, 10)}/${d2.slice(5, 7)})`;
}
