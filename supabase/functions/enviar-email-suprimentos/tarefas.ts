// Agenda e Tarefas dentro da Edge Function de e-mail (mesmos secrets: RESEND_API_KEY,
// EMAIL_REMETENTE, APP_URL, SUP_CRON_SECRET).
//   GET  ?ics=<token>                                   → agenda da pessoa (.ics, só leitura)
//   POST { tipo: "tarefas_ciclo" } + x-cron-secret      → a cada 10 min (pg_cron): avisos de prazo
//        (7h), lembretes de compromisso, e-mails das notificações, resumo diário e envio semanal
//   POST { tipo: "tarefas_convite", evento_id, situacao: "novo"|"remarcado"|"cancelado",
//          participantes?: [ids] }                      → convite com .ics (interno e externo)
//   POST { tipo: "tarefas_ata", evento_id, pdf (base64) } → ata aprovada, com o PDF, aos convidados
//   POST { tipo: "tarefas_pdf", pdf, emails, rotulo, inicio, fim, mensagem } → PDF da semana
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  avisosDePrazo,
  emBrasilia,
  envioSemanalDevido,
  lembretesDevidos,
  linkApp,
  montarEmailAta,
  montarEmailConvite,
  montarEmailLembrete,
  montarEmailNotificacao,
  montarEmailPdfSemana,
  montarEmailResumoDiario,
  montarEmailResumoSemana,
  montarIcs,
  montarIcsFeed,
  normalizarEmails,
  resumoDevido,
  resumoVazio,
  type EmailMontado,
  type EventoIcs,
  type PessoaIcs,
  type SituacaoConvite,
} from "../_shared/tarefas-email.ts";

export interface Ctx {
  admin: SupabaseClient;
  appUrl: string;
  configurado: () => boolean;
  enviar: (
    para: string[],
    copia: string[],
    e: EmailMontado,
    anexos?: { filename: string; content: string }[],
  ) => Promise<{ ok: boolean; erro: string }>;
  json: (corpo: unknown, status?: number) => Response;
}

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

async function registrar(
  c: Ctx,
  r: {
    empresa_id: string;
    tipo: string;
    para: string[];
    assunto: string;
    ok: boolean;
    erro: string;
    ref: string | null;
  },
) {
  await c.admin.from("tar_envios_email").insert({
    empresa_id: r.empresa_id,
    tipo: r.tipo,
    destinatarios: r.para,
    assunto: r.assunto.slice(0, 300),
    status: r.ok ? "enviado" : "falhou",
    erro: r.erro.slice(0, 1000),
    referencia: r.ref,
  });
}

// e-mail de cada perfil (Auth), com cache por chamada
function emails(c: Ctx) {
  const cache = new Map<string, string | null>();
  return async (id: string | null | undefined) => {
    if (!id) return null;
    if (!cache.has(id)) {
      const { data } = await c.admin.auth.admin.getUserById(id);
      cache.set(id, data.user?.email?.toLowerCase() ?? null);
    }
    return cache.get(id) ?? null;
  };
}
async function nomes(c: Ctx, ids: (string | null | undefined)[]) {
  const v = [...new Set(ids.filter((x): x is string => !!x))];
  if (!v.length) return new Map<string, string>();
  const { data } = await c.admin.from("perfis").select("id, nome").in("id", v);
  return new Map((data ?? []).map((p: { id: string; nome: string }) => [p.id, p.nome]));
}

type Evento = EventoIcs & {
  empresa_id: string;
  empreendimento_id: string | null;
  organizador_id: string | null;
  updated_at: string;
  tar_evento_participantes: {
    id: string;
    perfil_id: string | null;
    equipe_id: string | null;
    nome: string;
    email: string;
    resposta: string;
  }[];
};
const comoIcs = (e: Evento): EventoIcs => ({
  id: e.id,
  titulo: e.titulo,
  inicio: e.inicio,
  fim: e.fim,
  dia_inteiro: e.dia_inteiro,
  local: e.local,
  link: e.link,
  pauta: e.pauta,
  sequencia: e.sequencia,
  cancelado: e.cancelado,
  recorrencia: e.recorrencia,
  lembretes: e.lembretes,
  atualizado: e.updated_at,
});

// Convidados com e-mail: pessoas, membros das equipes e externos (com o token).
async function convidados(c: Ctx, e: Evento) {
  const emailDe = emails(c);
  const equipes = e.tar_evento_participantes.filter((p) => p.equipe_id).map((p) => p.equipe_id!);
  const membros = equipes.length
    ? (
        (await c.admin.from("tar_equipe_membros").select("perfil_id").in("equipe_id", equipes))
          .data ?? []
      ).map((m: { perfil_id: string }) => m.perfil_id)
    : [];
  const internos = [
    ...new Set([
      ...e.tar_evento_participantes.filter((p) => p.perfil_id).map((p) => p.perfil_id!),
      ...membros,
    ]),
  ].filter((id) => id !== e.organizador_id);
  const n = await nomes(c, [...internos, e.organizador_id]);
  const externos = e.tar_evento_participantes.filter(
    (p) => !p.perfil_id && !p.equipe_id && p.email,
  );
  const tokens = externos.length
    ? new Map(
        (
          (
            await c.admin
              .from("tar_convites_externos")
              .select("participante_id, token")
              .in(
                "participante_id",
                externos.map((x) => x.id),
              )
          ).data ?? []
        ).map((t: { participante_id: string; token: string }) => [t.participante_id, t.token]),
      )
    : new Map<string, string>();
  const lista: {
    participanteId: string | null;
    perfilId: string | null;
    nome: string;
    email: string;
    resposta: string;
    token: string | null;
  }[] = [];
  for (const id of internos) {
    const em = await emailDe(id);
    if (em)
      lista.push({
        participanteId: e.tar_evento_participantes.find((p) => p.perfil_id === id)?.id ?? null,
        perfilId: id,
        nome: n.get(id) ?? "",
        email: em,
        resposta:
          e.tar_evento_participantes.find((p) => p.perfil_id === id)?.resposta ?? "pendente",
        token: null,
      });
  }
  for (const x of externos)
    lista.push({
      participanteId: x.id,
      perfilId: null,
      nome: x.nome,
      email: x.email,
      resposta: x.resposta,
      token: tokens.get(x.id) ?? null,
    });
  const organizador: PessoaIcs = {
    nome: n.get(e.organizador_id ?? "") ?? "",
    email: (await emailDe(e.organizador_id)) ?? "",
  };
  return { lista, organizador };
}

const SELECT_EVENTO =
  "*, tar_evento_participantes(id, perfil_id, equipe_id, nome, email, resposta)";

// ───────────── convite ─────────────

async function convite(
  c: Ctx,
  usuario: { id: string; cliente: SupabaseClient },
  corpo: Record<string, unknown>,
) {
  const id = String(corpo["evento_id"] ?? "");
  const situacao = (
    ["novo", "remarcado", "cancelado"].includes(String(corpo["situacao"]))
      ? corpo["situacao"]
      : "novo"
  ) as SituacaoConvite;
  const somente = Array.isArray(corpo["participantes"])
    ? new Set(corpo["participantes"].map(String))
    : null;
  // a sessão de quem pediu precisa enxergar o evento (RLS); quem envia é o organizador ou a gerência
  const { data: visto } = await usuario.cliente
    .from("tar_eventos")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  if (!visto) return c.json({ erro: "Compromisso não encontrado." }, 404);
  const { data: e } = await c.admin
    .from("tar_eventos")
    .select(SELECT_EVENTO)
    .eq("id", id)
    .maybeSingle();
  if (!e) return c.json({ erro: "Compromisso não encontrado." }, 404);
  const ev = e as unknown as Evento;
  const { data: perfil } = await c.admin
    .from("perfis")
    .select("papel, empresa_id")
    .eq("id", usuario.id)
    .maybeSingle();
  const gestor = ["admin_empresa", "engenheiro"].includes(perfil?.papel ?? "");
  if (ev.organizador_id !== usuario.id && !gestor)
    return c.json({ erro: "Só quem organiza envia o convite." }, 403);
  if (!c.configurado()) return c.json({ ok: false, configurado: false, enviados: 0 });
  const { lista, organizador } = await convidados(c, ev);
  const { data: emp } = await c.admin
    .from("empresas")
    .select("nome")
    .eq("id", ev.empresa_id)
    .maybeSingle();
  const metodo = situacao === "cancelado" ? "CANCEL" : "REQUEST";
  const ics = montarIcs(comoIcs(ev), {
    metodo,
    organizador,
    convidados: lista.map((x) => ({ nome: x.nome, email: x.email, resposta: x.resposta })),
    url: linkApp(c.appUrl, `/tarefas?aba=agenda&evento=${ev.id}`),
  });
  let enviados = 0;
  for (const x of lista) {
    if (somente && !(x.participanteId && somente.has(x.participanteId))) continue;
    const base = linkApp(c.appUrl, `/convite/${x.token}`);
    const m = montarEmailConvite({
      situacao,
      titulo: ev.titulo,
      inicio: ev.inicio,
      fim: ev.fim,
      dia_inteiro: ev.dia_inteiro,
      local: ev.local,
      link: ev.link,
      pauta: ev.pauta,
      organizador: organizador.nome,
      empresa: emp?.nome ?? "",
      destinatario: x.nome,
      ...(x.token
        ? {
            respostas: {
              aceitar: `${base}?r=aceito`,
              talvez: `${base}?r=talvez`,
              recusar: `${base}?r=recusado`,
            },
          }
        : { app: linkApp(c.appUrl, `/tarefas?aba=agenda&evento=${ev.id}`) }),
    });
    const r = await c.enviar([x.email], [], m, [
      {
        filename: situacao === "cancelado" ? "cancelamento.ics" : "convite.ics",
        content: b64(ics),
      },
    ]);
    if (r.ok) enviados++;
    await registrar(c, {
      empresa_id: ev.empresa_id,
      tipo: `convite_${situacao}`,
      para: [x.email],
      assunto: m.assunto,
      ok: r.ok,
      erro: r.erro,
      ref: ev.id,
    });
  }
  return c.json({ ok: true, configurado: true, enviados });
}

// ───────────── ata aprovada (com o PDF) ─────────────

async function ata(
  c: Ctx,
  usuario: { id: string; cliente: SupabaseClient },
  corpo: Record<string, unknown>,
) {
  const id = String(corpo["evento_id"] ?? "");
  const pdf = String(corpo["pdf"] ?? "");
  const { data: a } = await usuario.cliente
    .from("tar_atas")
    .select("id, status, assuntos, tar_ata_itens(descricao, responsavel_id, prazo, ordem)")
    .eq("evento_id", id)
    .maybeSingle();
  if (!a || a.status !== "aprovada") return c.json({ erro: "A ata precisa estar aprovada." }, 400);
  const { data: e } = await c.admin
    .from("tar_eventos")
    .select(SELECT_EVENTO)
    .eq("id", id)
    .maybeSingle();
  if (!e) return c.json({ erro: "Reunião não encontrada." }, 404);
  const ev = e as unknown as Evento;
  if (!c.configurado()) return c.json({ ok: false, configurado: false, enviados: 0 });
  const { lista, organizador } = await convidados(c, ev);
  const itens = (
    (a.tar_ata_itens ?? []) as {
      descricao: string;
      responsavel_id: string | null;
      prazo: string | null;
      ordem: number;
    }[]
  ).sort((x, y) => x.ordem - y.ordem);
  const n = await nomes(
    c,
    itens.map((i) => i.responsavel_id),
  );
  const decisoes = (Array.isArray(a.assuntos) ? a.assuntos : []).flatMap(
    (s: { decisoes?: string[] }) => s.decisoes ?? [],
  );
  const m = montarEmailAta({
    situacao: "aprovada",
    titulo: ev.titulo,
    inicio: ev.inicio,
    decisoes,
    itens: itens.map((i) => ({
      descricao: i.descricao,
      responsavel: n.get(i.responsavel_id ?? "") ?? "",
      prazo: i.prazo,
    })),
    url: linkApp(c.appUrl, `/tarefas?aba=reunioes&evento=${ev.id}`),
  });
  const para = [...new Set([...lista.map((x) => x.email), organizador.email].filter(Boolean))];
  const anexos = pdf ? [{ filename: `ata-${emBrasilia(ev.inicio).data}.pdf`, content: pdf }] : [];
  let enviados = 0;
  for (const p of para) {
    const r = await c.enviar([p], [], m, anexos);
    if (r.ok) enviados++;
    await registrar(c, {
      empresa_id: ev.empresa_id,
      tipo: "ata_aprovada",
      para: [p],
      assunto: m.assunto,
      ok: r.ok,
      erro: r.erro,
      ref: ev.id,
    });
  }
  // a notificação no app já saiu por e-mail (com o PDF): não manda de novo
  await c.admin
    .from("tar_notificacoes")
    .update({ email_enviado_em: new Date().toISOString() })
    .eq("evento_id", ev.id)
    .eq("tipo", "ata_aprovada")
    .is("email_enviado_em", null);
  return c.json({ ok: true, configurado: true, enviados });
}

// ───────────── PDF da semana (manual) ─────────────

async function pdfSemana(c: Ctx, usuario: { id: string }, corpo: Record<string, unknown>) {
  const pdf = String(corpo["pdf"] ?? "");
  const { validos } = normalizarEmails(
    Array.isArray(corpo["emails"]) ? corpo["emails"].join(",") : String(corpo["emails"] ?? ""),
  );
  if (!pdf || !validos.length) return c.json({ erro: "Informe ao menos um e-mail válido." }, 400);
  if (validos.length > 30) return c.json({ erro: "No máximo 30 destinatários." }, 400);
  const { data: perfil } = await c.admin
    .from("perfis")
    .select("nome, empresa_id")
    .eq("id", usuario.id)
    .maybeSingle();
  if (!perfil) return c.json({ erro: "Perfil não encontrado." }, 403);
  if (!c.configurado()) return c.json({ ok: false, configurado: false });
  const rotulo = String(corpo["rotulo"] ?? "").slice(0, 200);
  const inicio = String(corpo["inicio"] ?? "");
  const m = montarEmailPdfSemana({
    rotulo,
    inicio,
    fim: String(corpo["fim"] ?? ""),
    mensagem: String(corpo["mensagem"] ?? "").slice(0, 2000),
    remetente: perfil.nome,
  });
  const r = await c.enviar(validos, [], m, [{ filename: `semana-${inicio}.pdf`, content: pdf }]);
  await registrar(c, {
    empresa_id: perfil.empresa_id,
    tipo: "pdf_semana",
    para: validos,
    assunto: m.assunto,
    ok: r.ok,
    erro: r.erro,
    ref: null,
  });
  return r.ok ? c.json({ ok: true, para: validos }) : c.json({ erro: r.erro }, 502);
}

// ───────────── agenda para assinar (.ics) ─────────────

export async function feedIcs(c: Ctx, token: string) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("Link inválido.", { status: 404 });
  const { data: pref } = await c.admin
    .from("tar_preferencias")
    .select("perfil_id, empresa_id")
    .eq("ics_token", token)
    .maybeSingle();
  if (!pref) return new Response("Link inválido ou revogado.", { status: 404 });
  const eu = pref.perfil_id as string;
  const { data: minhas } = await c.admin
    .from("tar_equipe_membros")
    .select("equipe_id")
    .eq("perfil_id", eu);
  const equipes = (minhas ?? []).map((m: { equipe_id: string }) => m.equipe_id);
  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data } = await c.admin
    .from("tar_eventos")
    .select(SELECT_EVENTO)
    .eq("empresa_id", pref.empresa_id)
    .or(`fim.gte.${desde},recorrencia.not.is.null`)
    .limit(2000);
  const meus = ((data ?? []) as unknown as Evento[]).filter(
    (e) =>
      e.organizador_id === eu ||
      e.tar_evento_participantes.some(
        (p) => p.perfil_id === eu || (p.equipe_id && equipes.includes(p.equipe_id)),
      ),
  );
  const { data: p } = await c.admin.from("perfis").select("nome").eq("id", eu).maybeSingle();
  const ics = montarIcsFeed(meus.map(comoIcs), `CheckObra — ${p?.nome ?? "agenda"}`, c.appUrl);
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="checkobra.ics"',
      "Cache-Control": "private, max-age=900",
    },
  });
}

// ───────────── ciclo (cron a cada 10 min) ─────────────

const TIPOS_PADRAO = [
  "atribuida",
  "atribuida_equipe",
  "prazo_amanha",
  "atrasada",
  "mencao",
  "prazo_alterado",
  "responsavel_alterado",
  "concluida",
  "convite",
  "evento_alterado",
  "evento_cancelado",
  "lembrete",
  "ata_revisao",
  "ata_aprovada",
];

async function ciclo(c: Ctx) {
  const agoraIso = new Date().toISOString();
  const agora = emBrasilia(agoraIso);
  const inicioHoje = new Date(`${agora.data}T00:00:00-03:00`).toISOString();
  const r = { avisos: 0, lembretes: 0, notificacoes: 0, resumos: 0, semanais: 0 };

  // 1) avisos de prazo (a partir das 7h, uma vez por dia): vence amanhã e o 1º dia de atraso
  if (agora.h >= 7) {
    const amanha = new Date(Date.parse(`${agora.data}T12:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
    const ontem = new Date(Date.parse(`${agora.data}T12:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const { data: ts } = await c.admin
      .from("tar_tarefas")
      .select("id, empresa_id, titulo, prazo, concluida_em, responsavel_id")
      .is("concluida_em", null)
      .eq("arquivada", false)
      .not("responsavel_id", "is", null)
      .in("prazo", [amanha, ontem]);
    const { amanha: am, atrasadas } = avisosDePrazo(ts ?? [], agora.data);
    const candidatos = [
      ...am.map((t) => ({ t, tipo: "prazo_amanha", titulo: `Vence amanhã: ${t.titulo}` })),
      ...atrasadas
        .filter((t) => t.prazo === ontem)
        .map((t) => ({ t, tipo: "atrasada", titulo: `Atrasada: ${t.titulo}` })),
    ];
    if (candidatos.length) {
      const { data: ja } = await c.admin
        .from("tar_notificacoes")
        .select("tarefa_id, tipo")
        .in("tipo", ["prazo_amanha", "atrasada"])
        .gte("created_at", inicioHoje)
        .in(
          "tarefa_id",
          candidatos.map((x) => x.t.id),
        );
      const feitos = new Set(
        (ja ?? []).map((x: { tarefa_id: string; tipo: string }) => `${x.tarefa_id}|${x.tipo}`),
      );
      const novos = candidatos
        .filter((x) => !feitos.has(`${x.t.id}|${x.tipo}`))
        .map((x) => ({
          empresa_id: (x.t as unknown as { empresa_id: string }).empresa_id,
          perfil_id: x.t.responsavel_id!,
          tipo: x.tipo,
          titulo: x.titulo.slice(0, 300),
          corpo: `Prazo: ${x.t.prazo!.slice(8, 10)}/${x.t.prazo!.slice(5, 7)}`,
          link: `/tarefas?tarefa=${x.t.id}`,
          tarefa_id: x.t.id,
        }));
      if (novos.length) await c.admin.from("tar_notificacoes").insert(novos);
      r.avisos = novos.length;
    }
  }

  // 2) lembretes de compromisso (internos: notificação; externos: e-mail direto)
  {
    const ate = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const { data: evs } = await c.admin
      .from("tar_eventos")
      .select(SELECT_EVENTO)
      .eq("cancelado", false)
      .neq("lembretes", "{}")
      .or(
        `and(inicio.gte.${new Date(Date.now() - 86_400_000).toISOString()},inicio.lte.${ate}),recorrencia.not.is.null`,
      )
      .limit(1000);
    const eventos = (evs ?? []) as unknown as Evento[];
    if (eventos.length) {
      const { data: env } = await c.admin
        .from("tar_lembretes_enviados")
        .select("evento_id, dia, minutos")
        .in(
          "evento_id",
          eventos.map((e) => e.id),
        )
        .gte("dia", new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10));
      const enviados = new Set(
        (env ?? []).map(
          (x: { evento_id: string; dia: string; minutos: number }) =>
            `${x.evento_id}|${x.dia}|${x.minutos}`,
        ),
      );
      for (const d of lembretesDevidos(
        eventos.map((e) => ({
          id: e.id,
          inicio: e.inicio,
          lembretes: e.lembretes ?? [],
          recorrencia: e.recorrencia,
          cancelado: e.cancelado,
        })),
        agoraIso,
        15,
        enviados,
      )) {
        const ev = eventos.find((e) => e.id === d.evento_id)!;
        const { error } = await c.admin
          .from("tar_lembretes_enviados")
          .insert({ empresa_id: ev.empresa_id, evento_id: ev.id, dia: d.dia, minutos: d.minutos });
        if (error) continue; // outro ciclo já mandou
        const fimOc = new Date(
          Date.parse(d.inicio) + (Date.parse(ev.fim) - Date.parse(ev.inicio)),
        ).toISOString();
        const ocorrencia = { ...ev, inicio: d.inicio, fim: fimOc };
        const url = linkApp(c.appUrl, `/tarefas?aba=agenda&evento=${ev.id}`);
        const m = montarEmailLembrete(ocorrencia, d.minutos, url);
        const internos = [
          ...new Set(
            [
              ev.organizador_id,
              ...ev.tar_evento_participantes
                .filter((p) => p.perfil_id && p.resposta !== "recusado")
                .map((p) => p.perfil_id),
            ].filter((x): x is string => !!x),
          ),
        ];
        if (internos.length)
          await c.admin.from("tar_notificacoes").insert(
            internos.map((p) => ({
              empresa_id: ev.empresa_id,
              perfil_id: p,
              tipo: "lembrete",
              titulo: m.assunto.slice(0, 300),
              corpo: "",
              link: `/tarefas?aba=agenda&evento=${ev.id}`,
              evento_id: ev.id,
            })),
          );
        for (const x of ev.tar_evento_participantes.filter(
          (p) => !p.perfil_id && !p.equipe_id && p.email && p.resposta !== "recusado",
        )) {
          const rr = await c.enviar([x.email], [], m);
          await registrar(c, {
            empresa_id: ev.empresa_id,
            tipo: "lembrete",
            para: [x.email],
            assunto: m.assunto,
            ok: rr.ok,
            erro: rr.erro,
            ref: ev.id,
          });
        }
        r.lembretes++;
      }
    }
  }

  // 3) e-mails das notificações (pelas preferências de cada um; uma vez)
  if (c.configurado()) {
    const { data: ns } = await c.admin
      .from("tar_notificacoes")
      .select("id, empresa_id, perfil_id, tipo, titulo, corpo, link")
      .is("email_enviado_em", null)
      .gte("created_at", new Date(Date.now() - 2 * 86_400_000).toISOString())
      .order("created_at")
      .limit(300);
    const lista = ns ?? [];
    if (lista.length) {
      const pessoas = [...new Set(lista.map((n: { perfil_id: string }) => n.perfil_id))];
      const { data: prefs } = await c.admin
        .from("tar_preferencias")
        .select("perfil_id, emails")
        .in("perfil_id", pessoas);
      const quer = new Map(
        (prefs ?? []).map((p: { perfil_id: string; emails: string[] }) => [
          p.perfil_id,
          new Set(p.emails),
        ]),
      );
      const emailDe = emails(c);
      for (const n of lista as {
        id: string;
        empresa_id: string;
        perfil_id: string;
        tipo: string;
        titulo: string;
        corpo: string;
        link: string;
      }[]) {
        const aceita = quer.get(n.perfil_id) ?? new Set(TIPOS_PADRAO);
        const para = aceita.has(n.tipo) ? await emailDe(n.perfil_id) : null;
        if (para) {
          const m = montarEmailNotificacao(n, c.appUrl);
          const rr = await c.enviar([para], [], m);
          await registrar(c, {
            empresa_id: n.empresa_id,
            tipo: n.tipo,
            para: [para],
            assunto: m.assunto,
            ok: rr.ok,
            erro: rr.erro,
            ref: null,
          });
          if (!rr.ok) continue; // tenta de novo no próximo ciclo
          r.notificacoes++;
        }
        await c.admin
          .from("tar_notificacoes")
          .update({ email_enviado_em: new Date().toISOString() })
          .eq("id", n.id);
      }
    }
  }

  // 4) resumo diário (na hora escolhida por cada um)
  if (c.configurado()) {
    const { data: prefs } = await c.admin
      .from("tar_preferencias")
      .select("perfil_id, empresa_id, resumo_diario, resumo_hora, resumo_enviado_em")
      .eq("resumo_diario", true);
    const emailDe = emails(c);
    for (const p of (prefs ?? []) as {
      perfil_id: string;
      empresa_id: string;
      resumo_diario: boolean;
      resumo_hora: number;
      resumo_enviado_em: string | null;
    }[]) {
      if (!resumoDevido(p, agora)) continue;
      await c.admin
        .from("tar_preferencias")
        .update({ resumo_enviado_em: agora.data })
        .eq("perfil_id", p.perfil_id);
      const para = await emailDe(p.perfil_id);
      if (!para) continue;
      const fimHoje = new Date(`${agora.data}T23:59:59-03:00`).toISOString();
      const [{ data: evs }, { data: ts }, { count }, { data: pf }] = await Promise.all([
        c.admin
          .from("tar_eventos")
          .select(SELECT_EVENTO)
          .eq("empresa_id", p.empresa_id)
          .eq("cancelado", false)
          .lt("inicio", fimHoje)
          .gt("fim", inicioHoje),
        c.admin
          .from("tar_tarefas")
          .select("titulo, prazo")
          .eq("responsavel_id", p.perfil_id)
          .is("concluida_em", null)
          .eq("arquivada", false)
          .lte("prazo", agora.data),
        c.admin
          .from("tar_pendencias")
          .select("id", { count: "exact", head: true })
          .eq("dono_id", p.perfil_id)
          .eq("status", "caixa"),
        c.admin.from("perfis").select("nome").eq("id", p.perfil_id).maybeSingle(),
      ]);
      const meus = ((evs ?? []) as unknown as Evento[]).filter(
        (e) =>
          e.organizador_id === p.perfil_id ||
          e.tar_evento_participantes.some((x) => x.perfil_id === p.perfil_id),
      );
      const tarefas = (ts ?? []) as { titulo: string; prazo: string }[];
      const resumo = {
        nome: pf?.nome ?? "",
        data: agora.data,
        compromissos: meus.map((e) => ({
          hora: e.dia_inteiro ? "Dia" : emBrasilia(e.inicio).hora,
          titulo: e.titulo,
          local: e.local,
        })),
        vencemHoje: tarefas
          .filter((t) => t.prazo === agora.data)
          .map((t) => ({ titulo: t.titulo })),
        atrasadas: tarefas
          .filter((t) => t.prazo < agora.data)
          .map((t) => ({
            titulo: t.titulo,
            dias: Math.round((Date.parse(agora.data) - Date.parse(t.prazo)) / 86_400_000),
          })),
        caixa: count ?? 0,
      };
      if (resumoVazio(resumo)) continue;
      const m = montarEmailResumoDiario(resumo, c.appUrl);
      const rr = await c.enviar([para], [], m);
      await registrar(c, {
        empresa_id: p.empresa_id,
        tipo: "resumo_diario",
        para: [para],
        assunto: m.assunto,
        ok: rr.ok,
        erro: rr.erro,
        ref: null,
      });
      if (rr.ok) r.resumos++;
    }
  }

  // 5) envio automático da semana (resumo por e-mail + link para o PDF completo)
  if (c.configurado()) {
    const { data: envs } = await c.admin.from("tar_envios_pdf").select("*").eq("ativo", true);
    for (const e of (envs ?? []) as {
      id: string;
      empresa_id: string;
      recorte_tipo: string;
      recorte_id: string;
      rotulo: string;
      dia_semana: number;
      hora: number;
      destinatarios: string[];
      ativo: boolean;
      ultimo_envio: string | null;
    }[]) {
      if (!envioSemanalDevido(e, agora)) continue;
      await c.admin.from("tar_envios_pdf").update({ ultimo_envio: agora.data }).eq("id", e.id);
      const seg = new Date(
        Date.parse(`${agora.data}T12:00:00Z`) - ((agora.dow + 6) % 7) * 86_400_000,
      )
        .toISOString()
        .slice(0, 10);
      const dom = new Date(Date.parse(`${seg}T12:00:00Z`) + 6 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const proxFim = new Date(Date.parse(`${dom}T12:00:00Z`) + 7 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      let q = c.admin
        .from("tar_tarefas")
        .select("titulo, prazo, concluida_em, responsavel_id, equipe_id")
        .eq("empresa_id", e.empresa_id)
        .eq("arquivada", false)
        .or(
          `concluida_em.is.null,concluida_em.gte.${new Date(`${seg}T00:00:00-03:00`).toISOString()}`,
        );
      if (e.recorte_tipo === "obra") q = q.eq("empreendimento_id", e.recorte_id);
      if (e.recorte_tipo === "pessoa") q = q.eq("responsavel_id", e.recorte_id);
      if (e.recorte_tipo === "equipe") q = q.eq("equipe_id", e.recorte_id);
      const { data: ts } = await q.limit(3000);
      const tarefas = (ts ?? []) as {
        titulo: string;
        prazo: string | null;
        concluida_em: string | null;
        responsavel_id: string | null;
      }[];
      const concl = tarefas.filter((t) => t.concluida_em && emBrasilia(t.concluida_em).data <= dom);
      const comPrazo = concl.filter((t) => t.prazo);
      const noPrazo = comPrazo.length
        ? Math.round(
            (comPrazo.filter((t) => emBrasilia(t.concluida_em!).data <= t.prazo!).length /
              comPrazo.length) *
              100,
          )
        : null;
      const n = await nomes(
        c,
        tarefas.map((t) => t.responsavel_id),
      );
      const m = montarEmailResumoSemana({
        rotulo: e.rotulo,
        inicio: seg,
        fim: dom,
        concluidas: concl.length,
        noPrazo,
        atrasadas: tarefas
          .filter((t) => !t.concluida_em && t.prazo && t.prazo < agora.data)
          .map((t) => ({
            titulo: t.titulo,
            responsavel: n.get(t.responsavel_id ?? "") ?? "",
            dias: Math.round((Date.parse(agora.data) - Date.parse(t.prazo!)) / 86_400_000),
          }))
          .sort((a, b) => b.dias - a.dias),
        proximas: tarefas
          .filter((t) => !t.concluida_em && t.prazo && t.prazo > dom && t.prazo <= proxFim)
          .map((t) => ({ titulo: t.titulo, prazo: t.prazo! })),
        url: linkApp(c.appUrl, "/tarefas?aba=hoje&pdf=1"),
      });
      const rr = await c.enviar(e.destinatarios, [], m);
      await registrar(c, {
        empresa_id: e.empresa_id,
        tipo: "semana_agendada",
        para: e.destinatarios,
        assunto: m.assunto,
        ok: rr.ok,
        erro: rr.erro,
        ref: e.id,
      });
      if (rr.ok) r.semanais++;
    }
  }
  return c.json({ ok: true, configurado: c.configurado(), ...r });
}

// Ponto de entrada das chamadas "tarefas_*" (o index.ts confere o segredo do cron e a sessão).
export function tratarTarefas(
  c: Ctx,
  tipo: string,
  corpo: Record<string, unknown>,
  usuario: { id: string; cliente: SupabaseClient } | null,
): Promise<Response> | Response {
  if (tipo === "tarefas_ciclo") return ciclo(c);
  if (!usuario) return c.json({ erro: "Faça login de novo." }, 401);
  if (tipo === "tarefas_convite") return convite(c, usuario, corpo);
  if (tipo === "tarefas_ata") return ata(c, usuario, corpo);
  if (tipo === "tarefas_pdf") return pdfSemana(c, usuario, corpo);
  return c.json({ erro: "Tipo de envio desconhecido." }, 400);
}
