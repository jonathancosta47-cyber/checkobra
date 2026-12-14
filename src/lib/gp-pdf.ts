// PDFs da Gestão de Pessoas com o cabeçalho e o rodapé dos outros relatórios: comprovante da
// marcação. TODO (Portaria 671, Anexo IX): o comprovante oficial do REP-P é assinado com
// certificado ICP-Brasil (PAdES); sem o certificado configurado, sai com o aviso de que não há
// assinatura digital. Conferir os campos obrigatórios com o texto vigente antes do uso oficial.
import { A4_RETRATO, cabecalhoDaEmpresa, Desenho, rodapeDasPaginas } from "./pdf-tabela";
import { mascararCpf } from "./sst";
import { mascararCno, ROTULO_MARCACAO, type TipoMarcacao } from "./ponto";
import type { Comprovante } from "./gp-store";

const fmtCnpj = (c: string | null) =>
  c && /^\d{14}$/.test(c)
    ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`
    : (c ?? "");
export const dataHoraBr = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export function linhasComprovante(c: Comprovante): [string, string][] {
  return [
    ["Empresa", `${c.empresa}${c.cnpj ? ` · CNPJ ${fmtCnpj(c.cnpj)}` : ""}`],
    [
      "Trabalhador",
      `${c.trabalhador}${c.cpf ? ` · CPF ${mascararCpf(c.cpf)}` : ""}${c.matricula ? ` · matrícula ${c.matricula}` : ""}`,
    ],
    ["NSR", String(c.nsr).padStart(9, "0")],
    [
      "Data e hora da marcação",
      `${dataHoraBr(c.data_hora)}${c.offline ? " (hora do aparelho, coletada offline)" : ""}`,
    ],
    ...(c.offline
      ? ([["Recebida no servidor", dataHoraBr(c.recebida_em)]] as [string, string][])
      : []),
    ...(c.tipo
      ? ([["Marcação", ROTULO_MARCACAO[c.tipo as TipoMarcacao] ?? c.tipo]] as [string, string][])
      : []),
    [
      "Local",
      [
        c.obra,
        c.cno ? `CNO ${mascararCno(c.cno)}` : "",
        c.dentro_cerca === false ? "fora da área da obra" : c.dentro_cerca ? "dentro da área" : "",
      ]
        .filter(Boolean)
        .join(" · ") || "—",
    ],
    ...(c.lat !== null && c.lng !== null
      ? ([
          [
            "Coordenadas",
            `${Number(c.lat).toFixed(6)}, ${Number(c.lng).toFixed(6)}${c.precisao_m ? ` (±${Math.round(Number(c.precisao_m))} m)` : ""}`,
          ],
        ] as [string, string][])
      : []),
    ...(c.justificativa ? ([["Justificativa", c.justificativa]] as [string, string][]) : []),
    ["Origem", c.origem === "totem" ? "Totem do canteiro" : "Celular"],
    ["Código de verificação (hash)", c.hash],
  ];
}

export async function pdfComprovante(c: Comprovante, empresaPerfil: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_RETRATO;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const cab = await cabecalhoDaEmpresa(pdf, L, {
    empresa: empresaPerfil || c.empresa,
    linhaEsquerda: `Obra: ${c.obra ?? "—"}`,
    titulo: "Comprovante de registro de ponto",
    subtitulo: `NSR ${String(c.nsr).padStart(9, "0")}`,
  });
  const dd = new Desenho(pdf, L, cab);
  for (const [r, v] of linhasComprovante(c)) {
    dd.fonte(9, "bold");
    dd.garantir(10);
    pdf.text(r, L.margem, dd.y + 4);
    dd.fonte(9);
    for (const t of dd.linhas(v, dd.larguraUtil - 55)) {
      pdf.text(t, L.margem + 55, dd.y + 4);
      dd.y += 4.6;
    }
    dd.y += 1.5;
  }
  dd.y += 4;
  dd.fonte(8);
  const aviso = c.oficial
    ? "Documento sem assinatura digital: o certificado ICP-Brasil ainda não foi configurado."
    : "Ponto em implantação — validar requisitos da Portaria 671 antes de usar como registro oficial. Documento sem assinatura digital.";
  for (const t of dd.linhas(aviso, dd.larguraUtil)) {
    pdf.text(t, L.margem, dd.y + 4);
    dd.y += 4.2;
  }
  rodapeDasPaginas(pdf, L, `Comprovante NSR ${c.nsr} — ${c.trabalhador}`);
  return pdf.output("blob");
}
