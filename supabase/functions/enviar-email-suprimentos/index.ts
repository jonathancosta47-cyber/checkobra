// Edge Function "enviar-email-suprimentos" (Deno): envia os e-mails da Gestão de Suprimentos pelo
// Resend e grava cada envio em sup_envios_email.
//   POST { tipo: "config" }                                 → { configurado } (a tela mostra o aviso)
//   POST { tipo: "demanda", demanda_id, responsavel_id?, destinatarios_ids?, emails?, mensagem? }
//   POST { tipo: "status", demanda_id, evento: "em_cotacao" | "pedido_emitido" | "entregue" |
//          "entregue_parcial" }                                            (aviso ao solicitante)
//   POST { tipo: "aviso_oc", oc_id, evento: "pedido_emitido" | "entregue" }  (solicitantes das
//          requisições que o pedido de compra atende; "entregue" vira parcial pela situação)
//   POST { tipo: "pedido_fornecedor", oc_id, pdf (base64), mensagem? }  (OC com o PDF ao fornecedor;
//          suprimentos/admin; marca o pedido como enviado)
//   POST { tipo: "divergencia", oc_id, recebimento_id }  (aviso ao comprador e ao e-mail do setor)
//   POST { tipo: "sst_nc", inspecao_id }  (Segurança do Trabalho: não conformidades da inspeção a
//          cada empreiteiro responsável, com prazo das ações; marca as ações como notificadas)
//   POST { tipo: "diario" } com o cabeçalho x-cron-secret                      (pg_cron, 7h)
//   POST { tipo: "convite", proposta_id, mensagem? }  (link da proposta ao fornecedor; suprimentos/admin)
//   GET ?ics=<token> e POST { tipo: "tarefas_*" }: Agenda e Tarefas (ver tarefas.ts)
// Secrets: RESEND_API_KEY, EMAIL_REMETENTE, APP_URL (opcional) e SUP_CRON_SECRET. As chamadas da
// tela usam a sessão de quem clicou (a função confere se a pessoa vê a demanda); verify_jwt fica
// desligado no config.toml porque o cron entra com o segredo próprio.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  montarEmailConvite,
  montarEmailDemanda,
  montarEmailDiario,
  montarEmailDivergencia,
  montarEmailPedidoFornecedor,
  montarEmailStatus,
  numeroOc,
  type EventoStatus,
  normalizarEmails,
  selecionarAvisosDiarios,
  type DemandaAviso,
  type DemandaEmail,
  type EmailMontado,
} from "../_shared/suprimentos-email.ts";
import { montarEmailNcEmpreiteiro } from "../_shared/sst-email.ts";
import { feedIcs, tratarTarefas, type Ctx } from "./tarefas.ts";

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve: (h: (r: Request) => Response | Promise<Response>) => void;
};

const env = (n: string) => Deno.env.get(n)?.trim() ?? "";
const SUPABASE_URL = env("SUPABASE_URL");
const ANON = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY");
const SERVICE = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY");
const APP_URL = env("APP_URL") || "https://checkobra-cyan.vercel.app";
const NAO_CONFIGURADO =
  "Envio de e-mail não configurado: falta cadastrar RESEND_API_KEY e EMAIL_REMETENTE nos secrets do Supabase.";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

const hojeBrasilia = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const configurado = () => !!env("RESEND_API_KEY") && !!env("EMAIL_REMETENTE");

async function enviarResend(
  para: string[],
  copia: string[],
  e: EmailMontado,
  anexos: { filename: string; content: string }[] = [],
) {
  if (!configurado()) return { ok: false, erro: NAO_CONFIGURADO };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env("EMAIL_REMETENTE"),
      to: para,
      ...(copia.length ? { cc: copia } : {}),
      subject: e.assunto,
      html: e.html,
      text: e.texto,
      ...(anexos.length ? { attachments: anexos } : {}),
    }),
  });
  if (r.ok) return { ok: true, erro: "" };
  const corpo = await r.text().catch(() => "");
  return { ok: false, erro: `Resend ${r.status}: ${corpo.slice(0, 400)}` };
}

async function registrar(
  admin: SupabaseClient,
  r: {
    empresa_id: string;
    demanda_id: string | null;
    tipo: string;
    destinatarios: string[];
    assunto: string;
    ok: boolean;
    erro: string;
    enviado_por: string | null;
  },
) {
  await admin.from("sup_envios_email").insert({
    empresa_id: r.empresa_id,
    demanda_id: r.demanda_id,
    tipo: r.tipo,
    destinatarios: r.destinatarios,
    assunto: r.assunto.slice(0, 300),
    status: r.ok ? "enviado" : "falhou",
    erro: r.erro.slice(0, 1000),
    enviado_por: r.enviado_por,
  });
}

async function emailDe(admin: SupabaseClient, perfilId: string | null | undefined) {
  if (!perfilId) return null;
  const { data } = await admin.auth.admin.getUserById(perfilId);
  return data.user?.email?.toLowerCase() ?? null;
}

// Demanda com itens, obra e nomes, lida com a sessão de quem pediu (RLS) ou como serviço.
async function lerDemanda(cliente: SupabaseClient, id: string) {
  const { data, error } = await cliente
    .from("sup_demandas")
    .select(
      "*, sup_demanda_itens(descricao, unidade, quantidade, especificacao, ordem), empreendimentos(nome)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return data as Record<string, unknown> & {
    id: string;
    empresa_id: string;
    numero: number;
    titulo: string;
    solicitante_id: string | null;
    responsavel_id: string | null;
    sup_demanda_itens: {
      descricao: string;
      unidade: string;
      quantidade: number;
      especificacao: string;
      ordem: number;
    }[];
    empreendimentos: { nome: string } | null;
  };
}

async function nomes(admin: SupabaseClient, ids: (string | null | undefined)[]) {
  const validos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!validos.length) return new Map<string, string>();
  const { data } = await admin.from("perfis").select("id, nome").in("id", validos);
  return new Map((data ?? []).map((p: { id: string; nome: string }) => [p.id, p.nome]));
}

function paraEmail(
  d: NonNullable<Awaited<ReturnType<typeof lerDemanda>>>,
  n: Map<string, string>,
): DemandaEmail {
  const s = (k: string) => (d[k] as string | null | undefined) ?? null;
  return {
    id: d.id,
    numero: d.numero,
    titulo: d.titulo,
    obra: d.empreendimentos?.nome ?? "",
    prioridade: s("prioridade") ?? "media",
    solicitante: (d.solicitante_id && n.get(d.solicitante_id)) || "",
    responsavel: (d.responsavel_id && n.get(d.responsavel_id)) || "",
    data_necessaria: s("data_necessaria"),
    lead_time_dias: (d["lead_time_dias"] as number | null) ?? null,
    data_limite_pedido: s("data_limite_pedido"),
    data_pedido: s("data_pedido"),
    data_prevista_entrega: s("data_prevista_entrega"),
    data_entrega_real: s("data_entrega_real"),
    fornecedor: s("fornecedor") ?? "",
    numero_pedido: s("numero_pedido") ?? "",
    observacoes: s("observacoes") ?? "",
    descricao: s("descricao") ?? "",
    itens: [...(d.sup_demanda_itens ?? [])]
      .sort((a, b) => a.ordem - b.ordem)
      .map((i) => ({
        descricao: i.descricao,
        unidade: i.unidade,
        quantidade: Number(i.quantidade),
        especificacao: i.especificacao,
      })),
  };
}

async function usuarioDaRequisicao(req: Request) {
  const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const cliente = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data } = await cliente.auth.getUser(token);
  return data.user ? { id: data.user.id, cliente } : null;
}

const iguais = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const ctx = (admin: SupabaseClient): Ctx => ({
    admin,
    appUrl: APP_URL,
    configurado,
    enviar: enviarResend,
    json,
  });
  // Agenda e Tarefas: agenda da pessoa para assinar no Google/Outlook (link com token)
  if (req.method === "GET") {
    const token = new URL(req.url).searchParams.get("ics");
    if (!token) return json({ erro: "Use POST." }, 405);
    return feedIcs(
      ctx(createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } })),
      token,
    );
  }
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: "Corpo inválido." }, 400);
  }
  const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const tipo = String(corpo["tipo"] ?? "");

  // ── Agenda e Tarefas ──
  if (tipo.startsWith("tarefas_")) {
    if (tipo === "tarefas_ciclo") {
      const segredo = env("SUP_CRON_SECRET");
      if (!segredo || !iguais(req.headers.get("x-cron-secret") ?? "", segredo))
        return json({ erro: "Não autorizado." }, 401);
      return tratarTarefas(ctx(admin), tipo, corpo, null);
    }
    return tratarTarefas(ctx(admin), tipo, corpo, await usuarioDaRequisicao(req));
  }

  // ── aviso diário (pg_cron) ──
  if (tipo === "diario") {
    const segredo = env("SUP_CRON_SECRET");
    if (!segredo || !iguais(req.headers.get("x-cron-secret") ?? "", segredo))
      return json({ erro: "Não autorizado." }, 401);
    const hoje = hojeBrasilia();
    const { data: cfgs } = await admin
      .from("sup_config")
      .select("empresa_id, aviso_diario, email_setor");
    let enviados = 0;
    for (const cfg of cfgs ?? []) {
      await admin.rpc("sup_sincronizar_restricoes_empresa", { p_empresa: cfg.empresa_id });
      if (!cfg.aviso_diario) continue;
      const { data: ds } = await admin
        .from("sup_demandas")
        .select(
          "id, numero, titulo, responsavel_id, data_limite_pedido, data_pedido, data_prevista_entrega, data_entrega_real, arquivado, sup_listas(etapa), empreendimentos(nome)",
        )
        .eq("empresa_id", cfg.empresa_id)
        .eq("arquivado", false)
        .is("data_entrega_real", null);
      const avisos: DemandaAviso[] = (ds ?? []).map((d: Record<string, unknown>) => ({
        id: d["id"] as string,
        numero: d["numero"] as number,
        titulo: d["titulo"] as string,
        obra: (d["empreendimentos"] as { nome: string } | null)?.nome ?? "",
        responsavel_id: (d["responsavel_id"] as string | null) ?? null,
        data_limite_pedido: (d["data_limite_pedido"] as string | null) ?? null,
        data_pedido: (d["data_pedido"] as string | null) ?? null,
        data_prevista_entrega: (d["data_prevista_entrega"] as string | null) ?? null,
        data_entrega_real: null,
        encerrada: ["entregue", "cancelada"].includes(
          (d["sup_listas"] as { etapa: string | null } | null)?.etapa ?? "",
        ),
      }));
      const grupos = selecionarAvisosDiarios(avisos, hoje);
      const n = await nomes(admin, [...grupos.keys()]);
      for (const [resp, grupo] of grupos) {
        const para = await emailDe(admin, resp);
        if (!para) continue;
        const copia = cfg.email_setor && cfg.email_setor !== para ? [cfg.email_setor] : [];
        const e = montarEmailDiario(grupo, { appUrl: APP_URL, hoje, nome: n.get(resp) ?? "" });
        const r = await enviarResend([para], copia, e);
        if (r.ok) enviados++;
        for (const d of [...grupo.pedir, ...grupo.entregasAtrasadas])
          await registrar(admin, {
            empresa_id: cfg.empresa_id,
            demanda_id: d.id,
            tipo: "diario",
            destinatarios: [para, ...copia],
            assunto: e.assunto,
            ok: r.ok,
            erro: r.erro,
            enviado_por: null,
          });
      }
    }
    return json({ ok: true, enviados, configurado: configurado() });
  }

  // ── chamadas da tela: precisam da sessão ──
  const usuario = await usuarioDaRequisicao(req);
  if (!usuario) return json({ erro: "Faça login de novo." }, 401);
  if (tipo === "config")
    return json({ configurado: configurado(), mensagem: configurado() ? "" : NAO_CONFIGURADO });

  // ── convite de cotação: e-mail ao fornecedor com o link da proposta ──
  if (tipo === "convite") {
    // RLS: só suprimentos/admin da empresa leem os links; o link é o ativo do banco (não o da tela)
    const propostaId = String(corpo["proposta_id"] ?? "");
    const { data: link } = await usuario.cliente
      .from("sup_cotacao_links")
      .select("token, expira_em, empresa_id")
      .eq("proposta_id", propostaId)
      .eq("revogado", false)
      .gt("expira_em", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!link) return json({ erro: "Gere o link da proposta antes de enviar o convite." }, 404);
    const { data: p } = await admin
      .from("sup_propostas")
      .select(
        "id, pedido_id, fornecedores(razao_social, nome_fantasia, email), sup_pedidos(numero, titulo, prazo_propostas, empresa_id)",
      )
      .eq("id", propostaId)
      .maybeSingle();
    const forn = (p?.fornecedores ?? null) as {
      razao_social: string;
      nome_fantasia: string;
      email: string;
    } | null;
    const ped = (p?.sup_pedidos ?? null) as {
      numero: number;
      titulo: string;
      prazo_propostas: string | null;
      empresa_id: string;
    } | null;
    if (!p || !forn || !ped || ped.empresa_id !== link.empresa_id)
      return json({ erro: "Proposta não encontrada." }, 404);
    const para = normalizarEmails(forn.email ?? "");
    if (!para.validos.length)
      return json({ erro: "O fornecedor não tem e-mail válido no cadastro." }, 400);
    const [{ data: emp }, { data: itens }, { data: cfg2 }] = await Promise.all([
      admin.from("empresas").select("nome").eq("id", ped.empresa_id).maybeSingle(),
      admin
        .from("sup_pedido_itens")
        .select("descricao, unidade, quantidade, especificacao, ordem, empreendimentos(nome)")
        .eq("pedido_id", p.pedido_id)
        .order("ordem"),
      admin.from("sup_config").select("email_setor").eq("empresa_id", ped.empresa_id).maybeSingle(),
    ]);
    const obras = [
      ...new Set(
        (itens ?? []).map(
          (i: Record<string, unknown>) =>
            (i["empreendimentos"] as { nome: string } | null)?.nome ?? "",
        ),
      ),
    ]
      .filter(Boolean)
      .join(", ");
    const e = montarEmailConvite({
      empresa: (emp as { nome: string } | null)?.nome ?? "",
      fornecedor: forn.nome_fantasia || forn.razao_social,
      pedidoNumero: ped.numero,
      titulo: ped.titulo,
      obras,
      prazoPropostas: ped.prazo_propostas,
      expiraEm: String(link.expira_em).slice(0, 10),
      link: `${APP_URL}/proposta/${link.token}`,
      mensagem: String(corpo["mensagem"] ?? "").slice(0, 2000),
      itens: (itens ?? []).map((i: Record<string, unknown>) => ({
        descricao: String(i["descricao"] ?? ""),
        unidade: String(i["unidade"] ?? ""),
        quantidade: Number(i["quantidade"] ?? 0),
        especificacao: String(i["especificacao"] ?? ""),
      })),
    });
    const copia = cfg2?.email_setor ? [cfg2.email_setor] : [];
    const r = await enviarResend(para.validos, copia, e);
    await registrar(admin, {
      empresa_id: ped.empresa_id,
      demanda_id: null,
      tipo: "manual",
      destinatarios: [...para.validos, ...copia],
      assunto: e.assunto,
      ok: r.ok,
      erro: r.erro,
      enviado_por: usuario.id,
    });
    if (r.ok)
      await admin.from("sup_pedido_historico").insert({
        empresa_id: ped.empresa_id,
        pedido_id: p.pedido_id,
        evento: "Convite enviado por e-mail",
        detalhe: `${forn.nome_fantasia || forn.razao_social} (${para.validos.join(", ")})`,
        usuario_id: usuario.id,
      });
    return r.ok
      ? json({ ok: true, para: para.validos })
      : json({ erro: r.erro, configurado: configurado() }, configurado() ? 502 : 503);
  }

  // ── Segurança do Trabalho: não conformidades ao empreiteiro ──
  if (tipo === "sst_nc") {
    const inspId = String(corpo["inspecao_id"] ?? "");
    // RLS: só quem vê a obra lê a inspeção
    const { data: ins } = await usuario.cliente
      .from("sst_inspecoes")
      .select(
        "id, empresa_id, numero, modelo_nome, data, local_texto, empreiteiro_id, empreendimentos(nome)",
      )
      .eq("id", inspId)
      .maybeSingle();
    if (!ins) return json({ erro: "Inspeção não encontrada ou sem acesso." }, 404);
    const { data: resps } = await usuario.cliente
      .from("sst_respostas")
      .select("id, texto, referencia_nr, gravidade, observacao, empreiteiro_id")
      .eq("inspecao_id", ins.id)
      .eq("resultado", "NC");
    const ncs = (resps ?? []) as {
      id: string;
      texto: string;
      referencia_nr: string;
      gravidade: string | null;
      observacao: string;
      empreiteiro_id: string | null;
    }[];
    if (!ncs.length) return json({ ok: true, enviados: 0 });
    const { data: acoes } = await admin
      .from("sst_acoes")
      .select("id, resposta_id, prazo")
      .in(
        "resposta_id",
        ncs.map((r) => r.id),
      );
    const acaoDe = new Map(
      ((acoes ?? []) as { id: string; resposta_id: string; prazo: string | null }[]).map((a) => [
        a.resposta_id,
        a,
      ]),
    );
    const porEmp = new Map<string, typeof ncs>();
    for (const r of ncs) {
      const e = r.empreiteiro_id ?? (ins.empreiteiro_id as string | null);
      if (!e) continue;
      porEmp.set(e, [...(porEmp.get(e) ?? []), r]);
    }
    if (!porEmp.size)
      return json({ ok: true, enviados: 0, ignorado: "sem empreiteiro nas não conformidades" });
    const [{ data: emps }, { data: emp }] = await Promise.all([
      admin
        .from("empreiteiros")
        .select("id, nome, email")
        .in("id", [...porEmp.keys()]),
      admin.from("empresas").select("nome").eq("id", ins.empresa_id).maybeSingle(),
    ]);
    const obra = (ins.empreendimentos as unknown as { nome: string } | null)?.nome ?? "";
    let enviados = 0;
    const falhas: string[] = [];
    for (const e of (emps ?? []) as { id: string; nome: string; email: string }[]) {
      const para = normalizarEmails(e.email ?? "");
      if (!para.validos.length) {
        falhas.push(`${e.nome} sem e-mail`);
        continue;
      }
      const itens = porEmp.get(e.id) ?? [];
      const m = montarEmailNcEmpreiteiro({
        empresa: (emp as { nome: string } | null)?.nome ?? "",
        empreiteiro: e.nome,
        obra,
        numero: ins.numero as number,
        tema: String(ins.modelo_nome ?? ""),
        data: String(ins.data ?? ""),
        local: String(ins.local_texto ?? ""),
        itens: itens.map((r) => ({
          texto: r.texto,
          referencia: r.referencia_nr,
          gravidade: r.gravidade ?? "media",
          observacao: r.observacao,
          prazo: acaoDe.get(r.id)?.prazo ?? null,
        })),
      });
      const r = await enviarResend(para.validos, [], m);
      if (!r.ok) {
        falhas.push(`${e.nome}: ${r.erro}`);
        continue;
      }
      enviados++;
      const ids = itens.map((x) => acaoDe.get(x.id)?.id).filter((x): x is string => !!x);
      if (ids.length)
        await admin
          .from("sst_acoes")
          .update({ notificada_em: new Date().toISOString() })
          .in("id", ids);
    }
    if (!enviados && falhas.length)
      return json(
        { erro: falhas.join("; "), configurado: configurado() },
        configurado() ? 502 : 503,
      );
    return json({ ok: true, enviados, falhas });
  }

  // ── pedido de compra: avisos, envio ao fornecedor e divergência ──
  if (tipo === "aviso_oc" || tipo === "pedido_fornecedor" || tipo === "divergencia") {
    const ocId = String(corpo["oc_id"] ?? "");
    // RLS: só quem vê o pedido (suprimentos, a obra dele ou o solicitante)
    const { data: oc } = await usuario.cliente
      .from("sup_ordens_compra")
      .select(
        "id, empresa_id, numero, status, comprador_id, valor_total, local_entrega, condicao_pagamento, data_entrega_prevista, fornecedores(razao_social, nome_fantasia, email), empreendimentos(nome)",
      )
      .eq("id", ocId)
      .maybeSingle();
    if (!oc) return json({ erro: "Pedido não encontrado ou sem acesso." }, 404);
    const forn = (oc.fornecedores ?? null) as unknown as {
      razao_social: string;
      nome_fantasia: string;
      email: string;
    } | null;
    const nomeForn = forn?.nome_fantasia || forn?.razao_social || "";
    const obra = (oc.empreendimentos as unknown as { nome: string } | null)?.nome ?? "";
    const { data: cfgOc } = await admin
      .from("sup_config")
      .select("email_setor, aviso_pedido_emitido, aviso_entregue")
      .eq("empresa_id", oc.empresa_id)
      .maybeSingle();

    if (tipo === "aviso_oc") {
      const entrega = corpo["evento"] === "entregue";
      const ligado = entrega
        ? cfgOc?.aviso_entregue !== false
        : cfgOc?.aviso_pedido_emitido !== false;
      if (!ligado) return json({ ok: true, ignorado: "aviso desligado nas configurações" });
      const { data: reqs } = await admin.rpc("sup_oc_requisicoes", { p_oc: oc.id });
      let enviados = 0;
      for (const reqId of (reqs ?? []) as string[]) {
        const d = await lerDemanda(admin, reqId);
        if (!d) continue;
        const para = await emailDe(admin, d.solicitante_id);
        if (!para) continue;
        const st = String(d["status"] ?? "");
        const evento: EventoStatus = !entrega
          ? "pedido_emitido"
          : st === "entregue"
            ? "entregue"
            : "entregue_parcial";
        const n = await nomes(admin, [d.solicitante_id, d.responsavel_id]);
        const e = montarEmailStatus(paraEmail(d, n), evento, {
          appUrl: APP_URL,
          pedidos: [
            {
              numero: oc.numero,
              fornecedor: nomeForn,
              entrega: (oc.data_entrega_prevista as string | null) ?? null,
            },
          ],
        });
        const r = await enviarResend([para], [], e);
        if (r.ok) enviados++;
        await registrar(admin, {
          empresa_id: d.empresa_id,
          demanda_id: d.id,
          tipo: evento === "pedido_emitido" ? "pedido_emitido" : "entregue",
          destinatarios: [para],
          assunto: e.assunto,
          ok: r.ok,
          erro: r.erro,
          enviado_por: usuario.id,
        });
      }
      return json({ ok: true, enviados, configurado: configurado() });
    }

    if (tipo === "pedido_fornecedor") {
      const { data: gestor } = await usuario.cliente.rpc("sup_gestor");
      if (!gestor) return json({ erro: "Só suprimentos envia o pedido ao fornecedor." }, 403);
      const para = normalizarEmails(forn?.email ?? "");
      if (!para.validos.length)
        return json({ erro: "O fornecedor não tem e-mail válido no cadastro." }, 400);
      const pdf = String(corpo["pdf"] ?? "");
      if (!pdf || pdf.length > 8_000_000) return json({ erro: "PDF do pedido inválido." }, 400);
      const [{ data: emp }, { data: itens }] = await Promise.all([
        admin.from("empresas").select("nome").eq("id", oc.empresa_id).maybeSingle(),
        admin
          .from("sup_oc_itens")
          .select("descricao, unidade, quantidade, valor_unitario, ordem")
          .eq("oc_id", oc.id)
          .order("ordem"),
      ]);
      const e = montarEmailPedidoFornecedor({
        empresa: (emp as { nome: string } | null)?.nome ?? "",
        fornecedor: nomeForn,
        numero: oc.numero,
        obra,
        local: String(oc.local_entrega ?? ""),
        entrega: (oc.data_entrega_prevista as string | null) ?? null,
        pagamento: String(oc.condicao_pagamento ?? ""),
        total: Number(oc.valor_total ?? 0),
        mensagem: String(corpo["mensagem"] ?? "").slice(0, 2000),
        itens: (itens ?? []).map((i: Record<string, unknown>) => ({
          descricao: String(i["descricao"] ?? ""),
          unidade: String(i["unidade"] ?? ""),
          quantidade: Number(i["quantidade"] ?? 0),
          valor_unitario: Number(i["valor_unitario"] ?? 0),
        })),
      });
      const copia = cfgOc?.email_setor ? [cfgOc.email_setor] : [];
      const r = await enviarResend(para.validos, copia, e, [
        { filename: `${numeroOc(oc.numero)}.pdf`, content: pdf },
      ]);
      await registrar(admin, {
        empresa_id: oc.empresa_id,
        demanda_id: null,
        tipo: "pedido_fornecedor",
        destinatarios: [...para.validos, ...copia],
        assunto: e.assunto,
        ok: r.ok,
        erro: r.erro,
        enviado_por: usuario.id,
      });
      if (!r.ok)
        return json({ erro: r.erro, configurado: configurado() }, configurado() ? 502 : 503);
      if (oc.status === "emitido")
        await usuario.cliente.rpc("sup_pedido_status", { p_oc: oc.id, p_status: "enviado" });
      return json({ ok: true, para: para.validos });
    }

    // divergência: ao comprador do pedido (ou ao setor)
    const recId = String(corpo["recebimento_id"] ?? "");
    const [{ data: rec }, { data: divs }] = await Promise.all([
      usuario.cliente
        .from("sup_recebimentos")
        .select("id, nota_fiscal, recebido_por")
        .eq("id", recId)
        .eq("oc_id", oc.id)
        .maybeSingle(),
      usuario.cliente
        .from("sup_divergencias")
        .select("tipo, quantidade, observacao, sup_oc_itens(descricao)")
        .eq("recebimento_id", recId),
    ]);
    if (!rec || !divs?.length) return json({ ok: true, ignorado: "sem divergência" });
    const comprador = await emailDe(admin, oc.comprador_id as string | null);
    const para = [comprador, cfgOc?.email_setor].filter((x): x is string => !!x);
    if (!para.length) return json({ ok: true, ignorado: "sem comprador nem e-mail do setor" });
    const n = await nomes(admin, [rec.recebido_por as string | null]);
    const e = montarEmailDivergencia(
      {
        ocId: oc.id,
        numero: oc.numero,
        obra,
        fornecedor: nomeForn,
        recebidoPor: n.get(String(rec.recebido_por ?? "")) ?? "",
        notaFiscal: String(rec.nota_fiscal ?? ""),
        divergencias: divs.map((x: Record<string, unknown>) => ({
          tipo: String(x["tipo"] ?? ""),
          item: (x["sup_oc_itens"] as { descricao: string } | null)?.descricao ?? "",
          quantidade: Number(x["quantidade"] ?? 0),
          observacao: String(x["observacao"] ?? ""),
        })),
      },
      { appUrl: APP_URL },
    );
    const destinos = [...new Set(para)];
    const r = await enviarResend(destinos, [], e);
    await registrar(admin, {
      empresa_id: oc.empresa_id,
      demanda_id: null,
      tipo: "divergencia",
      destinatarios: destinos,
      assunto: e.assunto,
      ok: r.ok,
      erro: r.erro,
      enviado_por: usuario.id,
    });
    return r.ok
      ? json({ ok: true, para: destinos })
      : json({ erro: r.erro, configurado: configurado() }, configurado() ? 502 : 503);
  }

  const demandaId = String(corpo["demanda_id"] ?? "");
  const d = await lerDemanda(usuario.cliente, demandaId); // RLS: só quem vê a demanda
  if (!d) return json({ erro: "Demanda não encontrada ou sem acesso." }, 404);
  const { data: cfg } = await admin
    .from("sup_config")
    .select("email_setor, aviso_pedido_emitido, aviso_entregue")
    .eq("empresa_id", d.empresa_id)
    .maybeSingle();

  if (tipo === "status") {
    const ev = String(corpo["evento"] ?? "");
    const evento: EventoStatus =
      ev === "entregue" || ev === "entregue_parcial" || ev === "em_cotacao" ? ev : "pedido_emitido";
    const ligado =
      evento === "entregue" || evento === "entregue_parcial"
        ? cfg?.aviso_entregue !== false
        : evento === "pedido_emitido"
          ? cfg?.aviso_pedido_emitido !== false
          : true;
    if (!ligado) return json({ ok: true, ignorado: "aviso desligado nas configurações" });
    const para = await emailDe(admin, d.solicitante_id);
    if (!para) return json({ ok: true, ignorado: "solicitante sem e-mail" });
    const n = await nomes(admin, [d.solicitante_id, d.responsavel_id]);
    const e = montarEmailStatus(paraEmail(d, n), evento, { appUrl: APP_URL });
    const r = await enviarResend([para], [], e);
    await registrar(admin, {
      empresa_id: d.empresa_id,
      demanda_id: d.id,
      tipo: evento,
      destinatarios: [para],
      assunto: e.assunto,
      ok: r.ok,
      erro: r.erro,
      enviado_por: usuario.id,
    });
    return r.ok
      ? json({ ok: true })
      : json({ erro: r.erro, configurado: configurado() }, configurado() ? 502 : 503);
  }

  if (tipo === "demanda") {
    // responsável e destinatários: só pessoas da mesma empresa
    const ids = [
      ...new Set(
        [corpo["responsavel_id"], ...((corpo["destinatarios_ids"] as unknown[]) ?? [])].filter(
          (x): x is string => typeof x === "string" && !!x,
        ),
      ),
    ];
    const { data: pessoas } = ids.length
      ? await admin.from("perfis").select("id, empresa_id, ativo").in("id", ids)
      : { data: [] as { id: string; empresa_id: string; ativo: boolean }[] };
    const daEmpresa = (pessoas ?? [])
      .filter((p) => p.empresa_id === d.empresa_id && p.ativo)
      .map((p) => p.id);
    const livres = normalizarEmails(
      String((corpo["emails"] as string[] | undefined)?.join(",") ?? ""),
    );
    if (livres.invalidos.length)
      return json({ erro: `E-mail inválido: ${livres.invalidos.join(", ")}` }, 400);
    const para = [
      ...new Set([
        ...(await Promise.all(daEmpresa.map((id) => emailDe(admin, id)))).filter(
          (x): x is string => !!x,
        ),
        ...livres.validos,
      ]),
    ];
    if (!para.length) return json({ erro: "Escolha o responsável ou informe um e-mail." }, 400);
    const responsavel =
      typeof corpo["responsavel_id"] === "string" &&
      daEmpresa.includes(corpo["responsavel_id"] as string)
        ? (corpo["responsavel_id"] as string)
        : null;
    if (responsavel && responsavel !== d.responsavel_id) {
      await admin.from("sup_demandas").update({ responsavel_id: responsavel }).eq("id", d.id);
      d.responsavel_id = responsavel;
    }
    const copia = cfg?.email_setor && !para.includes(cfg.email_setor) ? [cfg.email_setor] : [];
    const n = await nomes(admin, [d.solicitante_id, d.responsavel_id]);
    const e = montarEmailDemanda(paraEmail(d, n), {
      appUrl: APP_URL,
      hoje: hojeBrasilia(),
      mensagem: String(corpo["mensagem"] ?? "").slice(0, 2000),
    });
    if (corpo["previa"] === true)
      return json({ previa: e, para, copia, configurado: configurado() });
    const r = await enviarResend(para, copia, e);
    await registrar(admin, {
      empresa_id: d.empresa_id,
      demanda_id: d.id,
      tipo: "manual",
      destinatarios: [...para, ...copia],
      assunto: e.assunto,
      ok: r.ok,
      erro: r.erro,
      enviado_por: usuario.id,
    });
    return r.ok
      ? json({ ok: true, para, copia })
      : json({ erro: r.erro, configurado: configurado() }, configurado() ? 502 : 503);
  }

  return json({ erro: "Tipo de envio desconhecido." }, 400);
});
