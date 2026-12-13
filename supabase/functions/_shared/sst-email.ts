// E-mails da Segurança do Trabalho (montagem pura, testada no vitest): não conformidades de uma
// inspeção ao empreiteiro responsável, com gravidade, referência da NR e prazo da ação.
import { dataBr, esc, type EmailMontado } from "./suprimentos-email.ts";

export interface NcEmail {
  texto: string;
  referencia: string;
  gravidade: string;
  observacao: string;
  prazo: string | null;
}
const ROTULO_GRAV: Record<string, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  grave_iminente: "GRAVE E IMINENTE",
};

export function montarEmailNcEmpreiteiro(p: {
  empresa: string;
  empreiteiro: string;
  obra: string;
  numero: number;
  tema: string;
  data: string;
  local: string;
  itens: NcEmail[];
}): EmailMontado {
  const ins = `INS-${String(p.numero).padStart(4, "0")}`;
  const grave = p.itens.some((i) => i.gravidade === "grave_iminente");
  const assunto = `${grave ? "[URGENTE] " : ""}Não conformidades de segurança ${ins} — ${p.obra}`;
  const linhas = p.itens
    .map(
      (i) =>
        `<tr><td style="border-bottom:1px solid #e5e7eb;padding:6px 8px;vertical-align:top">${esc(i.texto)}${
          i.observacao
            ? `<br><span style="color:#52606d;font-size:12px">${esc(i.observacao)}</span>`
            : ""
        }${i.referencia ? `<br><span style="color:#52606d;font-size:11px">${esc(i.referencia)}</span>` : ""}</td><td style="border-bottom:1px solid #e5e7eb;padding:6px 8px;${
          i.gravidade === "grave_iminente" || i.gravidade === "alta"
            ? "color:#b91c1c;font-weight:bold"
            : ""
        }">${esc(ROTULO_GRAV[i.gravidade] ?? i.gravidade)}</td><td style="border-bottom:1px solid #e5e7eb;padding:6px 8px;white-space:nowrap">${esc(dataBr(i.prazo))}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;font-size:14px;line-height:1.5"><div style="max-width:640px;margin:0 auto;padding:16px"><h2 style="margin:0 0 4px">Não conformidades de segurança</h2><p style="margin:0 0 12px;color:#52606d">${esc(p.empresa)} · ${esc(p.obra)} · ${ins} (${esc(p.tema)}) em ${esc(dataBr(p.data))}${p.local ? ` · ${esc(p.local)}` : ""}</p><p>Olá, ${esc(p.empreiteiro)}! A inspeção de segurança encontrou os itens abaixo sob a sua responsabilidade. Corrija até o prazo e envie a foto da correção à equipe da obra.${grave ? ' <strong style="color:#b91c1c">Há risco grave e iminente: a frente fica paralisada até a liberação.</strong>' : ""}</p><table style="border-collapse:collapse;width:100%;margin:12px 0"><thead><tr><th style="text-align:left;border-bottom:2px solid #e5e7eb;padding:6px 8px;font-size:12px;color:#52606d">Item</th><th style="text-align:left;border-bottom:2px solid #e5e7eb;padding:6px 8px;font-size:12px;color:#52606d">Gravidade</th><th style="text-align:left;border-bottom:2px solid #e5e7eb;padding:6px 8px;font-size:12px;color:#52606d">Prazo</th></tr></thead><tbody>${linhas}</tbody></table><p style="color:#9aa5b1;font-size:12px;margin-top:24px">Enviado pelo CheckObra · Segurança do Trabalho</p></div></body></html>`;
  const texto = `Não conformidades de segurança ${ins} — ${p.obra}\n${p.itens
    .map(
      (i) => `- ${i.texto} (${ROTULO_GRAV[i.gravidade] ?? i.gravidade}, prazo ${dataBr(i.prazo)})`,
    )
    .join("\n")}`;
  return { assunto, html, texto };
}
