// Agenda e Tarefas: e-mails e calendário (.ics), puros — usados pela Edge Function (Deno) e testados
// no vitest. Textos curtos, com link para o item. Horários em Brasília (America/Sao_Paulo).

export interface EmailMontado {
  assunto: string;
  html: string;
  texto: string;
}

export const esc = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
export const dataBr = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";

const FUSO = "America/Sao_Paulo";
export function emBrasilia(iso: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      weekday: "short",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p["weekday"] ?? "");
  const hora = p["hour"] === "24" ? "00" : (p["hour"] ?? "00");
  return {
    data: `${p["year"]}-${p["month"]}-${p["day"]}`,
    hora: `${hora}:${p["minute"]}`,
    h: Number(hora),
    dow,
  };
}
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export function quando(inicio: string, fim: string, diaInteiro: boolean) {
  const a = emBrasilia(inicio);
  const b = emBrasilia(fim);
  const dia = `${DIAS[a.dow]}, ${dataBr(a.data)}`;
  return diaInteiro ? `${dia} (dia inteiro)` : `${dia}, ${a.hora} às ${b.hora}`;
}

const ESTILO = {
  corpo: "font-family:Arial,Helvetica,sans-serif;color:#1f2933;font-size:14px;line-height:1.5",
  botao:
    "display:inline-block;background:#702B32;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 6px 4px 0",
  botaoClaro:
    "display:inline-block;background:#F4EEE1;color:#173D32;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 6px 4px 0",
  faixa:
    "background:#173D32;color:#ffffff;padding:12px 16px;border-bottom:3px solid #B69A58;font-weight:bold",
  li: "padding:2px 0",
};
const moldura = (titulo: string, conteudo: string) =>
  `<!doctype html><html lang="pt-BR"><body style="${ESTILO.corpo}"><div style="max-width:640px;margin:0 auto"><div style="${ESTILO.faixa}">${esc(titulo)}</div><div style="padding:16px">${conteudo}<p style="color:#9aa5b1;font-size:12px;margin-top:24px">Enviado pelo CheckObra · Agenda e Tarefas. Para mudar quais e-mails você recebe, abra Agenda e Tarefas › Preferências.</p></div></div></body></html>`;
const botao = (url: string, texto: string, claro = false) =>
  `<a href="${esc(url)}" style="${claro ? ESTILO.botaoClaro : ESTILO.botao}">${esc(texto)}</a>`;
const lista = (itens: string[]) =>
  itens.length
    ? `<ul style="padding-left:18px;margin:6px 0">${itens.map((i) => `<li style="${ESTILO.li}">${i}</li>`).join("")}</ul>`
    : "";
export const linkApp = (appUrl: string, caminho: string) =>
  `${appUrl.replace(/\/+$/, "")}${caminho.startsWith("/") ? caminho : `/${caminho}`}`;

// ───────────── notificação (uma por e-mail) ─────────────

export interface NotificacaoEmail {
  tipo: string;
  titulo: string;
  corpo: string;
  link: string;
}
const ROTULO_BOTAO: Record<string, string> = {
  convite: "Ver o convite",
  evento_alterado: "Ver na agenda",
  evento_cancelado: "Ver na agenda",
  lembrete: "Ver na agenda",
  resposta_convite: "Ver na agenda",
  ata_revisao: "Revisar a ata",
  ata_aprovada: "Ver a ata",
};
export function montarEmailNotificacao(n: NotificacaoEmail, appUrl: string): EmailMontado {
  const url = linkApp(appUrl, n.link || "/tarefas");
  const rotulo = ROTULO_BOTAO[n.tipo] ?? "Abrir a tarefa";
  return {
    assunto: n.titulo,
    html: moldura(
      "Agenda e Tarefas",
      `<p style="font-size:16px;font-weight:bold">${esc(n.titulo)}</p>${
        n.corpo ? `<p>${esc(n.corpo)}</p>` : ""
      }<p>${botao(url, rotulo)}</p>`,
    ),
    texto: `${n.titulo}\n${n.corpo ? `${n.corpo}\n` : ""}${rotulo}: ${url}`,
  };
}

// ───────────── convite de reunião (.ics) ─────────────

export interface EventoIcs {
  id: string;
  titulo: string;
  inicio: string;
  fim: string;
  dia_inteiro: boolean;
  local: string;
  link: string;
  pauta: string;
  sequencia: number;
  cancelado: boolean;
  recorrencia?: unknown;
  lembretes?: number[];
  atualizado?: string;
}
export interface PessoaIcs {
  nome: string;
  email: string;
  resposta?: string;
}

const icsTexto = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsUtc = (iso: string) =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const icsData = (d: string) => d.replace(/-/g, "");
const somarDia = (d: string, n: number) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
// Linhas de no máximo 75 bytes (RFC 5545), dobradas com CRLF + espaço.
export function dobrar(linha: string) {
  const enc = new TextEncoder();
  const partes: string[] = [];
  let atual = "";
  let bytes = 0;
  for (const c of linha) {
    const n = enc.encode(c).length;
    if (bytes + n > (partes.length ? 74 : 75)) {
      partes.push(atual);
      atual = "";
      bytes = 0;
    }
    atual += c;
    bytes += n;
  }
  partes.push(atual);
  return partes.join("\r\n ");
}
const SIGLAS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export function rruleDe(rec: unknown): string | null {
  if (!rec || typeof rec !== "object") return null;
  const r = rec as {
    freq?: string;
    intervalo?: number;
    dias_semana?: number[];
    dia_mes?: number;
    ate?: string | null;
  };
  const freq =
    r.freq === "diaria"
      ? "DAILY"
      : r.freq === "semanal"
        ? "WEEKLY"
        : r.freq === "mensal"
          ? "MONTHLY"
          : null;
  if (!freq) return null;
  const partes = [`FREQ=${freq}`];
  if (r.intervalo && r.intervalo > 1) partes.push(`INTERVAL=${Math.floor(r.intervalo)}`);
  if (freq === "WEEKLY" && r.dias_semana?.length)
    partes.push(
      `BYDAY=${r.dias_semana
        .map((d) => SIGLAS[d])
        .filter(Boolean)
        .join(",")}`,
    );
  if (freq === "MONTHLY" && r.dia_mes) partes.push(`BYMONTHDAY=${r.dia_mes}`);
  if (r.ate && /^\d{4}-\d{2}-\d{2}$/.test(r.ate)) partes.push(`UNTIL=${icsData(r.ate)}T235959Z`);
  return `RRULE:${partes.join(";")}`;
}

function vevent(
  e: EventoIcs,
  o: {
    organizador?: PessoaIcs;
    convidados?: PessoaIcs[];
    url?: string;
    agora: string;
    metodo: string;
  },
) {
  const linhas = [
    "BEGIN:VEVENT",
    `UID:${e.id}@checkobra`,
    `SEQUENCE:${e.sequencia}`,
    `DTSTAMP:${icsUtc(o.agora)}`,
    ...(e.atualizado ? [`LAST-MODIFIED:${icsUtc(e.atualizado)}`] : []),
    ...(e.dia_inteiro
      ? [
          `DTSTART;VALUE=DATE:${icsData(emBrasilia(e.inicio).data)}`,
          `DTEND;VALUE=DATE:${icsData(somarDia(emBrasilia(e.fim).data, 1))}`,
        ]
      : [`DTSTART:${icsUtc(e.inicio)}`, `DTEND:${icsUtc(e.fim)}`]),
    `SUMMARY:${icsTexto(e.titulo)}`,
    ...(e.local || e.link ? [`LOCATION:${icsTexto(e.local || e.link)}`] : []),
    ...(e.pauta || e.link
      ? [
          `DESCRIPTION:${icsTexto([e.pauta && `Pauta:\n${e.pauta}`, e.link && `Videochamada: ${e.link}`].filter(Boolean).join("\n\n"))}`,
        ]
      : []),
    ...(o.url ? [`URL:${o.url}`] : []),
    `STATUS:${e.cancelado || o.metodo === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    ...(rruleDe(e.recorrencia) ? [rruleDe(e.recorrencia)!] : []),
    ...(o.organizador?.email
      ? [
          `ORGANIZER;CN=${icsTexto(o.organizador.nome || o.organizador.email)}:mailto:${o.organizador.email}`,
        ]
      : []),
    ...(o.convidados ?? []).map((c) => {
      const part =
        c.resposta === "aceito"
          ? "ACCEPTED"
          : c.resposta === "recusado"
            ? "DECLINED"
            : c.resposta === "talvez"
              ? "TENTATIVE"
              : "NEEDS-ACTION";
      return `ATTENDEE;CN=${icsTexto(c.nome || c.email)};ROLE=REQ-PARTICIPANT;PARTSTAT=${part};RSVP=TRUE:mailto:${c.email}`;
    }),
    ...(o.metodo !== "CANCEL" && !e.cancelado
      ? (e.lembretes ?? []).flatMap((m) => [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          `DESCRIPTION:${icsTexto(e.titulo)}`,
          `TRIGGER:-PT${m}M`,
          "END:VALARM",
        ])
      : []),
    "END:VEVENT",
  ];
  return linhas;
}

// Convite (REQUEST) ou cancelamento (CANCEL) de um compromisso.
export function montarIcs(
  e: EventoIcs,
  o: {
    metodo: "REQUEST" | "CANCEL";
    organizador: PessoaIcs;
    convidados: PessoaIcs[];
    url?: string;
    agora?: string;
  },
) {
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CheckObra//Agenda e Tarefas//PT-BR",
    "CALSCALE:GREGORIAN",
    `METHOD:${o.metodo}`,
    ...vevent(e, { ...o, agora: o.agora ?? new Date().toISOString() }),
    "END:VCALENDAR",
  ];
  return linhas.map(dobrar).join("\r\n") + "\r\n";
}

// Agenda para assinar no Google/Outlook (só leitura).
export function montarIcsFeed(
  eventos: EventoIcs[],
  nome: string,
  appUrl: string,
  agora = new Date().toISOString(),
) {
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CheckObra//Agenda e Tarefas//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsTexto(nome)}`,
    `X-WR-TIMEZONE:${FUSO}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    ...eventos.flatMap((e) =>
      vevent(e, {
        agora,
        metodo: "PUBLISH",
        url: linkApp(appUrl, `/tarefas?aba=agenda&evento=${e.id}`),
      }),
    ),
    "END:VCALENDAR",
  ];
  return linhas.map(dobrar).join("\r\n") + "\r\n";
}

export type SituacaoConvite = "novo" | "remarcado" | "cancelado";
export function montarEmailConvite(c: {
  situacao: SituacaoConvite;
  titulo: string;
  inicio: string;
  fim: string;
  dia_inteiro: boolean;
  local: string;
  link: string;
  pauta: string;
  organizador: string;
  empresa: string;
  destinatario: string;
  respostas?: { aceitar: string; talvez: string; recusar: string }; // externo: links com o token
  app?: string; // interno: link da agenda
}): EmailMontado {
  const prefixo =
    c.situacao === "cancelado"
      ? "Cancelado: "
      : c.situacao === "remarcado"
        ? "Remarcado: "
        : "Convite: ";
  const q = quando(c.inicio, c.fim, c.dia_inteiro);
  const detalhes = [
    `<b>${esc(q)}</b>`,
    c.local ? `Local: ${esc(c.local)}` : "",
    c.link ? `Videochamada: <a href="${esc(c.link)}">${esc(c.link)}</a>` : "",
    `Organizador: ${esc(c.organizador)}${c.empresa ? ` (${esc(c.empresa)})` : ""}`,
  ].filter(Boolean);
  const acoes =
    c.situacao === "cancelado"
      ? ""
      : c.respostas
        ? `<p>${botao(c.respostas.aceitar, "Vou")}${botao(c.respostas.talvez, "Talvez", true)}${botao(c.respostas.recusar, "Não vou", true)}</p>`
        : c.app
          ? `<p>${botao(c.app, "Responder na agenda")}</p>`
          : "";
  return {
    assunto: `${prefixo}${c.titulo} — ${q}`,
    html: moldura(
      c.situacao === "cancelado" ? "Compromisso cancelado" : "Convite",
      `<p>Olá${c.destinatario ? `, ${esc(c.destinatario)}` : ""}.</p><p style="font-size:16px;font-weight:bold">${esc(c.titulo)}</p><p>${detalhes.join("<br>")}</p>${
        c.pauta.trim() && c.situacao !== "cancelado"
          ? `<p><b>Pauta</b><br>${esc(c.pauta).replace(/\n/g, "<br>")}</p>`
          : ""
      }${acoes}<p style="color:#52606d;font-size:12px">O arquivo anexo (.ics) coloca o compromisso na sua agenda do Google ou do Outlook.</p>`,
    ),
    texto: [
      `${prefixo}${c.titulo}`,
      q,
      c.local && `Local: ${c.local}`,
      c.link && `Videochamada: ${c.link}`,
      `Organizador: ${c.organizador}`,
      c.respostas &&
        `Vou: ${c.respostas.aceitar}\nTalvez: ${c.respostas.talvez}\nNão vou: ${c.respostas.recusar}`,
      c.app && `Responder: ${c.app}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function montarEmailLembrete(
  e: {
    titulo: string;
    inicio: string;
    fim: string;
    dia_inteiro: boolean;
    local: string;
    link: string;
  },
  minutos: number,
  url: string,
): EmailMontado {
  const antes =
    minutos >= 1440
      ? "amanhã"
      : minutos >= 60
        ? `em ${Math.round(minutos / 60)} h`
        : `em ${minutos} min`;
  const q = quando(e.inicio, e.fim, e.dia_inteiro);
  return {
    assunto: `Lembrete: ${e.titulo} ${antes}`,
    html: moldura(
      "Lembrete",
      `<p style="font-size:16px;font-weight:bold">${esc(e.titulo)}</p><p>${esc(q)}${e.local ? `<br>Local: ${esc(e.local)}` : ""}${
        e.link ? `<br><a href="${esc(e.link)}">Entrar na videochamada</a>` : ""
      }</p><p>${botao(url, "Ver na agenda")}</p>`,
    ),
    texto: `Lembrete: ${e.titulo} (${q})${e.local ? `\nLocal: ${e.local}` : ""}\n${url}`,
  };
}

// ───────────── resumo diário ─────────────

export interface ResumoDiario {
  nome: string;
  data: string;
  compromissos: { hora: string; titulo: string; local: string }[];
  vencemHoje: { titulo: string }[];
  atrasadas: { titulo: string; dias: number }[];
  caixa: number;
}
export const resumoVazio = (r: ResumoDiario) =>
  !r.compromissos.length && !r.vencemHoje.length && !r.atrasadas.length && !r.caixa;
export function montarEmailResumoDiario(r: ResumoDiario, appUrl: string): EmailMontado {
  const url = linkApp(appUrl, "/tarefas?aba=hoje");
  const secao = (t: string, itens: string[]) =>
    itens.length ? `<p style="margin:12px 0 0"><b>${esc(t)}</b></p>${lista(itens)}` : "";
  const html = [
    `<p>Bom dia${r.nome ? `, ${esc(r.nome.split(" ")[0])}` : ""}! Seu dia em ${esc(dataBr(r.data))}:</p>`,
    secao(
      "Compromissos",
      r.compromissos.map(
        (c) => `${esc(c.hora)} — ${esc(c.titulo)}${c.local ? ` (${esc(c.local)})` : ""}`,
      ),
    ),
    secao(
      "Tarefas que vencem hoje",
      r.vencemHoje.map((t) => esc(t.titulo)),
    ),
    secao(
      "Tarefas atrasadas",
      r.atrasadas.map(
        (t) =>
          `${esc(t.titulo)} <span style="color:#b91c1c">(${t.dias} ${t.dias === 1 ? "dia" : "dias"})</span>`,
      ),
    ),
    r.caixa
      ? `<p>${r.caixa} ${r.caixa === 1 ? "pendência" : "pendências"} na caixa de entrada.</p>`
      : "",
    `<p>${botao(url, "Abrir o meu dia")}</p>`,
  ].join("");
  const txt = [
    `Seu dia em ${dataBr(r.data)}`,
    ...r.compromissos.map((c) => `• ${c.hora} ${c.titulo}`),
    ...r.vencemHoje.map((t) => `• Vence hoje: ${t.titulo}`),
    ...r.atrasadas.map((t) => `• Atrasada (${t.dias}d): ${t.titulo}`),
    r.caixa ? `${r.caixa} pendência(s) na caixa de entrada` : "",
    url,
  ];
  const n = r.atrasadas.length;
  return {
    assunto: `Seu dia: ${r.compromissos.length} ${r.compromissos.length === 1 ? "compromisso" : "compromissos"}${n ? `, ${n} ${n === 1 ? "tarefa atrasada" : "tarefas atrasadas"}` : ""}`,
    html: moldura(`Resumo do dia · ${dataBr(r.data)}`, html),
    texto: txt.filter(Boolean).join("\n"),
  };
}

// ───────────── ata e PDF da semana ─────────────

export function montarEmailAta(a: {
  situacao: "revisao" | "aprovada";
  titulo: string;
  inicio: string;
  decisoes: string[];
  itens: { descricao: string; responsavel: string; prazo: string | null }[];
  url: string;
}): EmailMontado {
  const dia = dataBr(emBrasilia(a.inicio).data);
  const titulo =
    a.situacao === "revisao"
      ? `Ata para revisar: ${a.titulo} (${dia})`
      : `Ata aprovada: ${a.titulo} (${dia})`;
  return {
    assunto: titulo,
    html: moldura(
      a.situacao === "revisao" ? "Ata para revisão" : "Ata aprovada",
      `<p style="font-size:16px;font-weight:bold">${esc(a.titulo)} — ${esc(dia)}</p>${
        a.decisoes.length ? `<p><b>Decisões</b></p>${lista(a.decisoes.map(esc))}` : ""
      }${
        a.itens.length
          ? `<p><b>Itens de ação</b></p>${lista(a.itens.map((i) => `${esc(i.descricao)} — ${esc(i.responsavel || "sem responsável")}${i.prazo ? ` — até ${esc(dataBr(i.prazo))}` : ""}`))}`
          : ""
      }${a.situacao === "aprovada" ? "<p>O PDF da ata vai anexo.</p>" : ""}<p>${botao(a.url, a.situacao === "revisao" ? "Revisar a ata" : "Ver a ata")}</p>`,
    ),
    texto: [
      titulo,
      ...a.decisoes.map((d) => `• ${d}`),
      ...a.itens.map((i) => `• ${i.descricao} — ${i.responsavel}`),
      a.url,
    ].join("\n"),
  };
}

export function montarEmailPdfSemana(p: {
  rotulo: string;
  inicio: string;
  fim: string;
  mensagem: string;
  remetente: string;
}): EmailMontado {
  const titulo = `Semana de ${dataBr(p.inicio).slice(0, 5)} a ${dataBr(p.fim)} — ${p.rotulo}`;
  return {
    assunto: titulo,
    html: moldura(
      "PDF da semana",
      `${p.mensagem.trim() ? `<p>${esc(p.mensagem).replace(/\n/g, "<br>")}</p>` : ""}<p>Segue o PDF da semana (${esc(p.rotulo)}), com agenda, tarefas concluídas, em andamento e atrasadas, reuniões e indicadores.</p><p style="color:#52606d">Enviado por ${esc(p.remetente)}.</p>`,
    ),
    texto: `${titulo}\n${p.mensagem}\nPDF anexo. Enviado por ${p.remetente}.`,
  };
}

// Resumo automático da semana (agendado): números e listas curtas, com o link para o PDF no app.
export function montarEmailResumoSemana(r: {
  rotulo: string;
  inicio: string;
  fim: string;
  concluidas: number;
  noPrazo: number | null;
  atrasadas: { titulo: string; responsavel: string; dias: number }[];
  proximas: { titulo: string; prazo: string }[];
  url: string;
}): EmailMontado {
  const titulo = `Semana de ${dataBr(r.inicio).slice(0, 5)} a ${dataBr(r.fim)} — ${r.rotulo}`;
  const html = [
    `<p><b>${r.concluidas}</b> ${r.concluidas === 1 ? "tarefa concluída" : "tarefas concluídas"}${r.noPrazo === null ? "" : ` (${r.noPrazo}% no prazo)`} · <b style="color:${r.atrasadas.length ? "#b91c1c" : "inherit"}">${r.atrasadas.length}</b> ${r.atrasadas.length === 1 ? "atrasada" : "atrasadas"}</p>`,
    r.atrasadas.length
      ? `<p><b>Atrasadas</b></p>${lista(r.atrasadas.slice(0, 15).map((t) => `${esc(t.titulo)} — ${esc(t.responsavel || "sem responsável")} (${t.dias} ${t.dias === 1 ? "dia" : "dias"})`))}`
      : "",
    r.proximas.length
      ? `<p><b>Próxima semana</b></p>${lista(r.proximas.slice(0, 15).map((t) => `${esc(t.titulo)} — ${esc(dataBr(t.prazo))}`))}`
      : "",
    `<p>${botao(r.url, "Abrir o PDF completo da semana")}</p>`,
  ].join("");
  return {
    assunto: titulo,
    html: moldura("Resumo da semana", html),
    texto: [
      titulo,
      `${r.concluidas} concluídas, ${r.atrasadas.length} atrasadas`,
      ...r.atrasadas.map((t) => `• ${t.titulo} (${t.dias}d)`),
      r.url,
    ].join("\n"),
  };
}

// ───────────── o que já está na hora (cron) ─────────────

export interface Agora {
  data: string;
  hora: string;
  h: number;
  dow: number;
}

// Resumo diário: na hora escolhida (ou depois, se o cron atrasou), uma vez por dia.
export const resumoDevido = (
  p: { resumo_diario: boolean; resumo_hora: number; resumo_enviado_em: string | null },
  agora: Agora,
) => p.resumo_diario && agora.h >= p.resumo_hora && p.resumo_enviado_em !== agora.data;

// Envio agendado da semana: no dia e hora escolhidos, uma vez por dia.
export const envioSemanalDevido = (
  e: { ativo: boolean; dia_semana: number; hora: number; ultimo_envio: string | null },
  agora: Agora,
) => e.ativo && agora.dow === e.dia_semana && agora.h >= e.hora && e.ultimo_envio !== agora.data;

// A data acontece numa regra de repetição que começa em `inicio`?
export function ocorreNoDia(rec: unknown, inicio: string, dia: string) {
  if (dia < inicio) return false;
  if (!rec || typeof rec !== "object") return dia === inicio;
  const r = rec as {
    freq?: string;
    intervalo?: number;
    dias_semana?: number[];
    dia_mes?: number;
    ate?: string | null;
  };
  if (r.ate && dia > r.ate) return false;
  const n = Math.max(1, r.intervalo ?? 1);
  const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
  const dias = Math.round((ms(dia) - ms(inicio)) / 86_400_000);
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
  if (r.freq === "diaria") return dias % n === 0;
  if (r.freq === "semanal") {
    const escolhidos = r.dias_semana?.length
      ? r.dias_semana
      : [new Date(`${inicio}T12:00:00Z`).getUTCDay()];
    const semanaIni = ms(inicio) - new Date(`${inicio}T12:00:00Z`).getUTCDay() * 86_400_000;
    const semana = Math.floor((ms(dia) - semanaIni) / (7 * 86_400_000));
    return escolhidos.includes(dow) && semana % n === 0;
  }
  if (r.freq === "mensal") {
    const meses =
      (Number(dia.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 +
      Number(dia.slice(5, 7)) -
      Number(inicio.slice(5, 7));
    const alvo = r.dia_mes ?? Number(inicio.slice(8, 10));
    const ultimo = new Date(
      Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), 0),
    ).getUTCDate();
    return meses % n === 0 && Number(dia.slice(8, 10)) === Math.min(alvo, ultimo);
  }
  return dia === inicio;
}

// Lembretes que vencem agora: o instante (ocorrência − minutos) caiu na janela (agora − janela, agora].
export function lembretesDevidos(
  eventos: {
    id: string;
    inicio: string;
    lembretes: number[];
    recorrencia?: unknown;
    cancelado: boolean;
  }[],
  agoraIso: string,
  janelaMin: number,
  enviados: ReadonlySet<string>, // `${evento}|${dia}|${minutos}`
) {
  const agora = Date.parse(agoraIso);
  const out: { evento_id: string; dia: string; minutos: number; inicio: string }[] = [];
  for (const e of eventos) {
    if (e.cancelado || !e.lembretes.length) continue;
    const inicio = emBrasilia(e.inicio);
    const maxMin = Math.max(...e.lembretes);
    const hojeBr = emBrasilia(agoraIso).data;
    // dias candidatos: de hoje até o lembrete mais longo à frente
    for (let k = 0; k <= Math.ceil(maxMin / 1440) + 1; k++) {
      const dia = somarDia(hojeBr, k);
      if (!ocorreNoDia(e.recorrencia, inicio.data, dia)) continue;
      const ocorrencia = Date.parse(`${dia}T${inicio.hora}:00-03:00`);
      for (const m of e.lembretes) {
        const quando = ocorrencia - m * 60_000;
        if (
          quando <= agora &&
          quando > agora - janelaMin * 60_000 &&
          !enviados.has(`${e.id}|${dia}|${m}`)
        )
          out.push({
            evento_id: e.id,
            dia,
            minutos: m,
            inicio: new Date(ocorrencia).toISOString(),
          });
      }
    }
  }
  return out;
}

// Avisos de prazo do dia (prazo amanhã e atrasadas), para as tarefas abertas com responsável.
export function avisosDePrazo<
  T extends {
    id: string;
    prazo: string | null;
    concluida_em: string | null;
    responsavel_id: string | null;
  },
>(tarefas: T[], hoje: string) {
  const amanha = somarDia(hoje, 1);
  const abertas = tarefas.filter((t) => !t.concluida_em && t.responsavel_id && t.prazo);
  return {
    amanha: abertas.filter((t) => t.prazo === amanha),
    atrasadas: abertas.filter((t) => t.prazo! < hoje),
  };
}

export function normalizarEmails(texto: string) {
  const partes = texto
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const validos = [...new Set(partes.filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];
  return { validos, invalidos: partes.filter((x) => !validos.includes(x)) };
}
