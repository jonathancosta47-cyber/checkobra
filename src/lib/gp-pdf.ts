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

// Espelho de ponto do período (marcações tratadas e totais), com a situação do fechamento.
export async function pdfEspelho(p: {
  empresa: string;
  pessoa: { nome: string; matricula: string; funcao: string };
  inicio: string;
  fim: string;
  espelho: { dias: import("./ponto").Dia[]; totais: import("./ponto").Totais };
  status: string;
}): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const { fmtMin, ROTULO_INCONSISTENCIA } = await import("./ponto");
  const L = A4_RETRATO;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const cab = await cabecalhoDaEmpresa(pdf, L, {
    empresa: p.empresa,
    linhaEsquerda: `${p.pessoa.nome}${p.pessoa.matricula ? ` · matrícula ${p.pessoa.matricula}` : ""}${p.pessoa.funcao ? ` · ${p.pessoa.funcao}` : ""}`,
    titulo: "Espelho de ponto",
    subtitulo: `${br(p.inicio)} a ${br(p.fim)}`,
  });
  const dd = new Desenho(pdf, L, cab);
  type D = import("./ponto").Dia;
  const f = (v: number) => (v ? fmtMin(v) : "");
  dd.tabela<D>(
    [
      { titulo: "Dia", largura: 20, valor: (d) => br(d.data).slice(0, 5) },
      { titulo: "Previsto", largura: 18, alinhar: "right", valor: (d) => f(d.previsto) },
      { titulo: "Normais", largura: 18, alinhar: "right", valor: (d) => f(d.normais) },
      { titulo: "Ext. 50%", largura: 18, alinhar: "right", valor: (d) => f(d.extras50) },
      { titulo: "Ext. 100%", largura: 18, alinhar: "right", valor: (d) => f(d.extras100) },
      { titulo: "Noturnas", largura: 18, alinhar: "right", valor: (d) => f(d.noturnas) },
      {
        titulo: "Falta/atraso",
        largura: 22,
        alinhar: "right",
        valor: (d) => f(d.falta + d.atraso + d.saidaAntecipada),
      },
      {
        titulo: "Ocorrências",
        largura: 48,
        valor: (d) => d.inconsistencias.map((i) => ROTULO_INCONSISTENCIA[i]).join(", "),
      },
    ],
    p.espelho.dias,
    { titulo: "Dias" },
  );
  const t = p.espelho.totais;
  dd.titulo("Totais");
  dd.fonte(9);
  for (const l of [
    `Previsto ${fmtMin(t.previsto)} · normais ${fmtMin(t.normais)} · extras 50% ${fmtMin(t.extras50)} · extras 100% ${fmtMin(t.extras100)}`,
    `Noturnas ${fmtMin(t.noturnas)} · faltas ${fmtMin(t.falta)} (${t.diasComFalta} dia(s)) · atrasos ${fmtMin(t.atraso)} · saídas antecipadas ${fmtMin(t.saidaAntecipada)} · abonos ${fmtMin(t.abono)}`,
    `Situação do fechamento: ${p.status}`,
  ]) {
    for (const x of dd.linhas(l, dd.larguraUtil)) {
      dd.garantir(5);
      pdf.text(x, L.margem, dd.y + 4);
      dd.y += 4.6;
    }
  }
  dd.y += 10;
  dd.garantir(16);
  pdf.line(L.margem, dd.y, L.margem + 80, dd.y);
  pdf.text("Ciência do trabalhador", L.margem, dd.y + 4);
  rodapeDasPaginas(pdf, L, `Espelho ${br(p.inicio)}–${br(p.fim)} — ${p.pessoa.nome}`);
  return pdf.output("blob");
}
