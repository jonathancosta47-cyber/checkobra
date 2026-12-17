// Montagem dos e-mails da Gestão de Suprimentos (HTML simples) e seleção dos avisos diários.
// Sem dependências e sem imports: roda na Edge Function (Deno) e é testado no vitest
// (src/test/suprimentos-email.test.ts).

export interface ItemEmail {
  descricao: string;
  unidade: string;
  quantidade: number;
  especificacao?: string;
}

export interface DemandaEmail {
  id: string;
  numero: number;
  titulo: string;
  obra: string;
  prioridade: string;
  solicitante: string;
  responsavel?: string;
  data_necessaria: string | null;
  lead_time_dias: number | null;
  data_limite_pedido: string | null;
  data_pedido?: string | null;
  data_prevista_entrega?: string | null;
  data_entrega_real?: string | null;
  fornecedor?: string;
  numero_pedido?: string;
  observacoes?: string;
  descricao?: string;
  itens: ItemEmail[];
}

export interface EmailMontado {
  assunto: string;
  html: string;
  texto: string;
}

const ROTULO_PRIORIDADE: Record<string, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

export const numeroSup = (n: number) => `SUP-${String(n).padStart(4, "0")}`;

export const esc = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const dataBr = (d: string | null | undefined) =>
  d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";

const qtd = (n: number) =>
  Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 4, minimumFractionDigits: 0 });

export const linkDemanda = (appUrl: string, id: string) =>
  `${appUrl.replace(/\/+$/, "")}/suprimentos/requisicoes?req=${encodeURIComponent(id)}`;
export const linkPedido = (appUrl: string, id: string) =>
  `${appUrl.replace(/\/+$/, "")}/suprimentos/pedidos?oc=${encodeURIComponent(id)}`;
export const numeroOc = (n: number) => `OC-${String(n).padStart(4, "0")}`;
const reais = (n: number) =>
  Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Data limite em vermelho se for hoje ou já passou.
export const limiteVencido = (limite: string | null | undefined, hoje: string) =>
  !!limite && limite <= hoje;

const ESTILO = {
  corpo: "font-family:Arial,Helvetica,sans-serif;color:#1f2933;font-size:14px;line-height:1.5",
  tabela: "border-collapse:collapse;width:100%;margin:12px 0",
  th: "text-align:left;border-bottom:2px solid #e5e7eb;padding:6px 8px;font-size:12px;color:#52606d",
  td: "border-bottom:1px solid #e5e7eb;padding:6px 8px;vertical-align:top",
  botao:
    "display:inline-block;background:#702B32;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold",
};

function linhaDado(rotulo: string, valor: string, destaque?: "vermelho" | "forte") {
  const estilo =
    destaque === "vermelho"
      ? "color:#b91c1c;font-weight:bold;font-size:16px"
      : destaque === "forte"
        ? "font-weight:bold;font-size:16px"
        : "";
  return `<tr><td style="padding:3px 12px 3px 0;color:#52606d">${esc(rotulo)}</td><td style="padding:3px 0;${estilo}">${valor}</td></tr>`;
}

function tabelaItens(itens: ItemEmail[]) {
  if (!itens.length) return "<p><em>Sem itens cadastrados.</em></p>";
  const linhas = itens
    .map(
      (i) =>
        `<tr><td style="${ESTILO.td}">${esc(i.descricao)}${
          i.especificacao
            ? `<br><span style="color:#52606d;font-size:12px">${esc(i.especificacao)}</span>`
            : ""
        }</td><td style="${ESTILO.td};text-align:right;white-space:nowrap">${esc(qtd(i.quantidade))}</td><td style="${ESTILO.td}">${esc(i.unidade)}</td></tr>`,
    )
    .join("");
  return `<table style="${ESTILO.tabela}"><thead><tr><th style="${ESTILO.th}">Item</th><th style="${ESTILO.th};text-align:right">Quantidade</th><th style="${ESTILO.th}">Unidade</th></tr></thead><tbody>${linhas}</tbody></table>`;
}

const moldura = (conteudo: string) =>
  `<!doctype html><html lang="pt-BR"><body style="${ESTILO.corpo}"><div style="max-width:640px;margin:0 auto;padding:16px">${conteudo}<p style="color:#9aa5b1;font-size:12px;margin-top:24px">Enviado pelo CheckObra · Gestão de Suprimentos</p></div></body></html>`;

// E-mail de uma demanda ("Enviar para suprimentos").
export function montarEmailDemanda(
  d: DemandaEmail,
  opcoes: { appUrl: string; hoje: string; mensagem?: string },
): EmailMontado {
  const vencido = limiteVencido(d.data_limite_pedido, opcoes.hoje);
  const prioridade = ROTULO_PRIORIDADE[d.prioridade] ?? d.prioridade;
  const assunto = `[${prioridade}] ${numeroSup(d.numero)} · ${d.titulo} — ${d.obra}${
    vencido ? " (pedir hoje)" : ""
  }`;
  const link = linkDemanda(opcoes.appUrl, d.id);
  const dados = [
    linhaDado("Obra", esc(d.obra)),
    linhaDado("Prioridade", esc(prioridade), d.prioridade === "urgente" ? "vermelho" : undefined),
    linhaDado("Necessário na obra", esc(dataBr(d.data_necessaria))),
    linhaDado(
      "Lead time",
      d.lead_time_dias == null
        ? "—"
        : `${d.lead_time_dias} ${d.lead_time_dias === 1 ? "dia" : "dias"}`,
    ),
    linhaDado(
      "Data limite para o pedido",
      `${esc(dataBr(d.data_limite_pedido))}${vencido ? " — vence hoje ou já passou" : ""}`,
      vencido ? "vermelho" : "forte",
    ),
    linhaDado("Solicitante", esc(d.solicitante || "—")),
    ...(d.responsavel ? [linhaDado("Responsável (suprimentos)", esc(d.responsavel))] : []),
  ].join("");
  const obs = [d.descricao, d.observacoes].filter((x) => x && x.trim()).map((x) => esc(x!));
  const html = moldura(
    `<h2 style="margin:0 0 4px">${esc(d.titulo)}</h2><p style="margin:0 0 12px;color:#52606d">${numeroSup(d.numero)} · demanda de compra</p>${
      opcoes.mensagem?.trim()
        ? `<p style="background:#F4EEE1;padding:10px;border-radius:8px">${esc(opcoes.mensagem)}</p>`
        : ""
    }<table>${dados}</table>${tabelaItens(d.itens)}${
      obs.length
        ? `<p><strong>Observações:</strong><br>${obs.join("<br>").replace(/\n/g, "<br>")}</p>`
        : ""
    }<p style="margin-top:20px"><a href="${esc(link)}" style="${ESTILO.botao}">Abrir no CheckObra</a></p>`,
  );
  const texto = [
    `${d.titulo} (${numeroSup(d.numero)})`,
    `Obra: ${d.obra}`,
    `Prioridade: ${prioridade}`,
    `Necessário na obra: ${dataBr(d.data_necessaria)}`,
    `Lead time: ${d.lead_time_dias ?? "—"} dias`,
    `Data limite para o pedido: ${dataBr(d.data_limite_pedido)}${vencido ? " (vence hoje ou já passou)" : ""}`,
    `Solicitante: ${d.solicitante || "—"}`,
    "",
    ...d.itens.map((i) => `- ${i.descricao}: ${qtd(i.quantidade)} ${i.unidade}`),
    "",
    `Abrir no CheckObra: ${link}`,
  ].join("\n");
  return { assunto, html, texto };
}

// Aviso ao solicitante: a requisição entrou em cotação, o pedido de compra foi emitido, ou o
// material chegou na obra (todo ou em parte).
export type EventoStatus = "em_cotacao" | "pedido_emitido" | "entregue" | "entregue_parcial";
export interface PedidoDoAviso {
  numero: number;
  fornecedor: string;
  entrega: string | null;
}
const TITULO_STATUS: Record<EventoStatus, string> = {
  em_cotacao: "Requisição em cotação",
  pedido_emitido: "Pedido de compra emitido",
  entregue: "Material entregue",
  entregue_parcial: "Material entregue em parte",
};
const ASSUNTO_STATUS: Record<EventoStatus, string> = {
  em_cotacao: "em cotação",
  pedido_emitido: "pedido emitido",
  entregue: "entregue",
  entregue_parcial: "entregue em parte",
};
export function montarEmailStatus(
  d: DemandaEmail,
  tipo: EventoStatus,
  opcoes: { appUrl: string; pedidos?: PedidoDoAviso[] },
): EmailMontado {
  const link = linkDemanda(opcoes.appUrl, d.id);
  const assunto = `${numeroSup(d.numero)} · ${d.titulo}: ${ASSUNTO_STATUS[tipo]} — ${d.obra}`;
  const peds = opcoes.pedidos ?? [];
  const linhasPedidos = peds.length
    ? peds.map((p) =>
        linhaDado(
          numeroOc(p.numero),
          `${esc(p.fornecedor || "—")}${p.entrega ? ` · entrega prevista ${esc(dataBr(p.entrega))}` : ""}`,
        ),
      )
    : [
        linhaDado("Pedido / OC", esc(d.numero_pedido || "—")),
        linhaDado("Fornecedor", esc(d.fornecedor || "—")),
        linhaDado("Entrega prevista", esc(dataBr(d.data_prevista_entrega)), "forte"),
      ];
  const dados =
    tipo === "em_cotacao"
      ? [
          linhaDado("Necessário na obra", esc(dataBr(d.data_necessaria)), "forte"),
          linhaDado("Comprador", esc(d.responsavel || "—")),
        ]
      : tipo === "pedido_emitido"
        ? [...linhasPedidos, linhaDado("Necessário na obra", esc(dataBr(d.data_necessaria)))]
        : [
            linhaDado("Recebido em", esc(dataBr(d.data_entrega_real)), "forte"),
            ...linhasPedidos,
            linhaDado("Necessário na obra", esc(dataBr(d.data_necessaria))),
          ];
  const html = moldura(
    `<h2 style="margin:0 0 4px">${TITULO_STATUS[tipo]}</h2><p style="margin:0 0 12px;color:#52606d">${numeroSup(d.numero)} · ${esc(d.titulo)} · ${esc(d.obra)}</p><table>${dados.join("")}</table>${tabelaItens(d.itens)}<p style="margin-top:20px"><a href="${esc(link)}" style="${ESTILO.botao}">Abrir no CheckObra</a></p>`,
  );
  const texto = `${TITULO_STATUS[tipo]}: ${d.titulo} (${numeroSup(d.numero)}) — ${d.obra}\n${link}`;
  return { assunto, html, texto };
}

// ───────────── pedido de compra ao fornecedor ─────────────

export interface PedidoFornecedorEmail {
  empresa: string;
  fornecedor: string;
  numero: number;
  obra: string;
  local: string;
  entrega: string | null;
  pagamento: string;
  total: number;
  mensagem?: string;
  itens: { descricao: string; unidade: string; quantidade: number; valor_unitario: number }[];
}
export function montarEmailPedidoFornecedor(p: PedidoFornecedorEmail): EmailMontado {
  const oc = numeroOc(p.numero);
  const assunto = `Pedido de compra ${oc} — ${p.empresa}`;
  const msg = p.mensagem?.trim()
    ? `<p style="margin:0 0 12px">${esc(p.mensagem.trim()).replace(/\n/g, "<br>")}</p>`
    : "";
  const linhas = p.itens
    .map(
      (i) =>
        `<tr><td style="${ESTILO.td}">${esc(i.descricao)}</td><td style="${ESTILO.td};text-align:right;white-space:nowrap">${esc(qtd(i.quantidade))} ${esc(i.unidade)}</td><td style="${ESTILO.td};text-align:right;white-space:nowrap">${esc(reais(i.valor_unitario))}</td></tr>`,
    )
    .join("");
  const html = moldura(
    `<h2 style="margin:0 0 4px">Pedido de compra ${oc}</h2><p style="margin:0 0 12px;color:#52606d">${esc(p.empresa)} · obra ${esc(p.obra)}</p><p style="margin:0 0 12px">Olá, ${esc(p.fornecedor)}! Segue o pedido de compra em anexo (PDF). Por favor, confirme o recebimento e a data de entrega.</p>${msg}<table style="${ESTILO.tabela}"><thead><tr><th style="${ESTILO.th}">Item</th><th style="${ESTILO.th};text-align:right">Quantidade</th><th style="${ESTILO.th};text-align:right">Unitário</th></tr></thead><tbody>${linhas}</tbody></table><table>${[
      linhaDado("Total", esc(reais(p.total)), "forte"),
      linhaDado("Entrega prevista", esc(dataBr(p.entrega))),
      linhaDado("Local de entrega", esc(p.local || p.obra)),
      linhaDado("Pagamento", esc(p.pagamento || "a combinar")),
    ].join(
      "",
    )}</table><p style="color:#52606d;font-size:12px">Mencione o número ${oc} na nota fiscal.</p>`,
  );
  const texto = `Pedido de compra ${oc} — ${p.empresa}\nObra: ${p.obra}\nTotal: ${reais(p.total)}\nO PDF do pedido segue em anexo. Mencione ${oc} na nota fiscal.`;
  return { assunto, html, texto };
}

// ───────────── divergência no recebimento (ao comprador) ─────────────

const ROTULO_DIV: Record<string, string> = {
  falta: "Falta",
  avaria: "Avaria",
  item_errado: "Item errado",
};
export interface DivergenciaEmail {
  ocId: string;
  numero: number;
  obra: string;
  fornecedor: string;
  recebidoPor: string;
  notaFiscal: string;
  divergencias: { tipo: string; item: string; quantidade: number; observacao: string }[];
}
export function montarEmailDivergencia(
  d: DivergenciaEmail,
  opcoes: { appUrl: string },
): EmailMontado {
  const oc = numeroOc(d.numero);
  const link = linkPedido(opcoes.appUrl, d.ocId);
  const assunto = `Divergência no recebimento ${oc} · ${d.fornecedor} — ${d.obra}`;
  const linhas = d.divergencias
    .map(
      (x) =>
        `<tr><td style="${ESTILO.td};color:#b91c1c;font-weight:bold">${esc(ROTULO_DIV[x.tipo] ?? x.tipo)}</td><td style="${ESTILO.td}">${esc(x.item)}</td><td style="${ESTILO.td};text-align:right">${x.quantidade ? esc(qtd(x.quantidade)) : "—"}</td><td style="${ESTILO.td}">${esc(x.observacao)}</td></tr>`,
    )
    .join("");
  const html = moldura(
    `<h2 style="margin:0 0 4px">Divergência no recebimento</h2><p style="margin:0 0 12px;color:#52606d">${oc} · ${esc(d.fornecedor)} · ${esc(d.obra)}</p><table>${[
      linhaDado("Recebido por", esc(d.recebidoPor || "—")),
      linhaDado("Nota fiscal", esc(d.notaFiscal || "—")),
    ].join(
      "",
    )}</table><table style="${ESTILO.tabela}"><thead><tr><th style="${ESTILO.th}">Tipo</th><th style="${ESTILO.th}">Item</th><th style="${ESTILO.th};text-align:right">Qtd.</th><th style="${ESTILO.th}">O que aconteceu</th></tr></thead><tbody>${linhas}</tbody></table><p style="margin-top:20px"><a href="${esc(link)}" style="${ESTILO.botao}">Abrir o pedido</a></p>`,
  );
  const texto = `Divergência no recebimento ${oc} (${d.fornecedor}) — ${d.obra}\n${d.divergencias
    .map(
      (x) =>
        `${ROTULO_DIV[x.tipo] ?? x.tipo}: ${x.item}${x.observacao ? ` — ${x.observacao}` : ""}`,
    )
    .join("\n")}\n${link}`;
  return { assunto, html, texto };
}

// ───────────── avisos diários ─────────────

export interface DemandaAviso {
  id: string;
  numero: number;
  titulo: string;
  obra: string;
  responsavel_id: string | null;
  data_limite_pedido: string | null;
  data_pedido: string | null;
  data_prevista_entrega: string | null;
  data_entrega_real: string | null;
  encerrada: boolean; // entregue, cancelada ou arquivada
}

export const somarDiasIso = (d: string, n: number) => {
  const t = Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return new Date(t + n * 86_400_000).toISOString().slice(0, 10);
};

// Por responsável: pedidos com data limite em até `dias` (ou vencida) e entregas previstas atrasadas.
export function selecionarAvisosDiarios<T extends DemandaAviso>(
  demandas: T[],
  hoje: string,
  dias = 3,
) {
  const ate = somarDiasIso(hoje, dias);
  const porResp = new Map<string, { pedir: T[]; entregasAtrasadas: T[] }>();
  for (const d of demandas) {
    if (d.encerrada || !d.responsavel_id) continue;
    const pedir = !d.data_pedido && !!d.data_limite_pedido && d.data_limite_pedido <= ate;
    const atrasada =
      !!d.data_pedido &&
      !d.data_entrega_real &&
      !!d.data_prevista_entrega &&
      d.data_prevista_entrega < hoje;
    if (!pedir && !atrasada) continue;
    const g = porResp.get(d.responsavel_id) ?? { pedir: [], entregasAtrasadas: [] };
    if (pedir) g.pedir.push(d);
    if (atrasada) g.entregasAtrasadas.push(d);
    porResp.set(d.responsavel_id, g);
  }
  for (const g of porResp.values()) {
    g.pedir.sort((a, b) => (a.data_limite_pedido ?? "").localeCompare(b.data_limite_pedido ?? ""));
    g.entregasAtrasadas.sort((a, b) =>
      (a.data_prevista_entrega ?? "").localeCompare(b.data_prevista_entrega ?? ""),
    );
  }
  return porResp;
}

export function montarEmailDiario(
  grupo: { pedir: DemandaAviso[]; entregasAtrasadas: DemandaAviso[] },
  opcoes: { appUrl: string; hoje: string; nome: string },
): EmailMontado {
  const linha = (d: DemandaAviso, data: string | null, vermelho: boolean) =>
    `<tr><td style="${ESTILO.td}"><a href="${esc(linkDemanda(opcoes.appUrl, d.id))}">${numeroSup(d.numero)} · ${esc(d.titulo)}</a><br><span style="color:#52606d;font-size:12px">${esc(d.obra)}</span></td><td style="${ESTILO.td};white-space:nowrap;${vermelho ? "color:#b91c1c;font-weight:bold" : ""}">${esc(dataBr(data))}</td></tr>`;
  const secao = (titulo: string, cab: string, corpo: string) =>
    `<h3 style="margin:20px 0 4px">${titulo}</h3><table style="${ESTILO.tabela}"><thead><tr><th style="${ESTILO.th}">Demanda</th><th style="${ESTILO.th}">${cab}</th></tr></thead><tbody>${corpo}</tbody></table>`;
  const partes: string[] = [];
  if (grupo.pedir.length)
    partes.push(
      secao(
        `Pedidos a emitir (${grupo.pedir.length})`,
        "Data limite",
        grupo.pedir
          .map((d) =>
            linha(d, d.data_limite_pedido, limiteVencido(d.data_limite_pedido, opcoes.hoje)),
          )
          .join(""),
      ),
    );
  if (grupo.entregasAtrasadas.length)
    partes.push(
      secao(
        `Entregas atrasadas (${grupo.entregasAtrasadas.length})`,
        "Prevista",
        grupo.entregasAtrasadas.map((d) => linha(d, d.data_prevista_entrega, true)).join(""),
      ),
    );
  const vencidos = grupo.pedir.filter((d) =>
    limiteVencido(d.data_limite_pedido, opcoes.hoje),
  ).length;
  const assunto = `Suprimentos ${dataBr(opcoes.hoje)}: ${grupo.pedir.length} a pedir${
    vencidos ? ` (${vencidos} vencendo)` : ""
  }, ${grupo.entregasAtrasadas.length} entregas atrasadas`;
  const html = moldura(
    `<p>Bom dia, ${esc(opcoes.nome || "equipe de suprimentos")}.</p>${partes.join("")}`,
  );
  const texto = [
    assunto,
    ...grupo.pedir.map(
      (d) =>
        `A pedir até ${dataBr(d.data_limite_pedido)}: ${numeroSup(d.numero)} ${d.titulo} (${d.obra})`,
    ),
    ...grupo.entregasAtrasadas.map(
      (d) =>
        `Entrega atrasada (prevista ${dataBr(d.data_prevista_entrega)}): ${numeroSup(d.numero)} ${d.titulo} (${d.obra})`,
    ),
  ].join("\n");
  return { assunto, html, texto };
}

// E-mails livres digitados na tela: separa por vírgula/;/espaço e valida o formato.
export function normalizarEmails(texto: string) {
  const todos = texto
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const validos = [...new Set(todos.filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))];
  const invalidos = todos.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return { validos, invalidos };
}

// ───────────── convite de cotação (fornecedor) ─────────────

export interface ConviteEmail {
  empresa: string;
  fornecedor: string;
  pedidoNumero: number;
  titulo: string;
  obras: string;
  prazoPropostas: string | null;
  expiraEm: string; // AAAA-MM-DD
  link: string;
  mensagem?: string;
  itens: ItemEmail[];
}

export function montarEmailConvite(c: ConviteEmail): EmailMontado {
  const pc = `PC-${String(c.pedidoNumero).padStart(4, "0")}`;
  const assunto = `Pedido de cotação ${pc} · ${c.titulo} — ${c.empresa}`;
  const msg = c.mensagem?.trim()
    ? `<p style="margin:0 0 12px">${esc(c.mensagem.trim()).replace(/\n/g, "<br>")}</p>`
    : "";
  const html = moldura(
    `<h2 style="margin:0 0 4px">Pedido de cotação</h2><p style="margin:0 0 12px;color:#52606d">${esc(c.empresa)} · ${pc} · ${esc(c.titulo)}</p><p style="margin:0 0 12px">Olá, ${esc(c.fornecedor)}! Pedimos sua proposta para os itens abaixo${c.obras ? ` (obra: ${esc(c.obras)})` : ""}.${c.prazoPropostas ? ` Envie até <strong>${esc(dataBr(c.prazoPropostas))}</strong>.` : ""}</p>${msg}${tabelaItens(c.itens)}<p style="margin-top:20px"><a href="${esc(c.link)}" style="${ESTILO.botao}">Preencher a proposta</a></p><p style="color:#52606d;font-size:12px">Não precisa de cadastro. O link vale até ${esc(dataBr(c.expiraEm))} e é só seu: não encaminhe.</p>`,
  );
  const texto = `Pedido de cotação ${pc} — ${c.titulo} (${c.empresa})\nPreencha sua proposta: ${c.link}\nVálido até ${dataBr(c.expiraEm)}.`;
  return { assunto, html, texto };
}
