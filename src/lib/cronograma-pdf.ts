// PDF do cronograma em A3 paisagem: grade (nº, tarefa, duração, datas, %) e barras do Gantt
// desenhadas com o jsPDF, com o mesmo cabeçalho e rodapé dos PDFs do plano semanal.
import { dataBr } from "./last-planner";
import type { LinhaGantt } from "./cronograma-gantt";
import { rotuloPavimento } from "./vinculo-cronograma";
import {
  cabecalhoDaEmpresa,
  COR,
  rodapeDasPaginas,
  textoPdf,
  type Cor,
  type Layout,
} from "./pdf-tabela";

const A3: Layout = {
  orientacao: "landscape",
  largura: 420,
  altura: 297,
  margem: 10,
  topo: 33,
  limite: 283,
};
const COR_BARRA: Record<string, Cor> = {
  em_dia: [59, 130, 196],
  alerta: [212, 136, 30],
  atrasado: [138, 90, 90],
  concluido: [47, 138, 87],
};
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dia = (s: string) =>
  Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 864e5;

export async function gerarPdfCronograma(
  linhas: LinhaGantt[],
  o: {
    empresa: string;
    empreendimento: string;
    hoje: string;
    criticas: boolean;
    pavimento?: boolean; // coluna Pavimento (lote)
    base: string | null;
  },
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" });
  const cabecalho = await cabecalhoDaEmpresa(pdf, A3, {
    empresa: o.empresa,
    linhaEsquerda: `Empreendimento: ${o.empreendimento}`,
    titulo: "Cronograma",
    subtitulo: `Emitido em ${dataBr(o.hoje)}${o.base ? ` · linha de base: ${o.base}` : ""} · CheckObra`,
  });
  const m = A3.margem;
  const cols = [
    { t: "Nº", w: 9, v: (l: LinhaGantt) => String(l.numero), a: "right" as const },
    {
      t: "Tarefa",
      w: o.pavimento ? 74 : 92,
      v: (l: LinhaGantt) => `${"  ".repeat(l.nivel)}${l.nome}`,
      a: "left" as const,
    },
    ...(o.pavimento
      ? [
          {
            t: "Pavimento",
            w: 18,
            v: (l: LinhaGantt) => (l.pavimento ? rotuloPavimento(l.pavimento) : ""),
            a: "left" as const,
          },
        ]
      : []),
    {
      t: "Dur.",
      w: 11,
      v: (l: LinhaGantt) => (l.tipo === "marco" ? "0d" : `${l.duracao}d`),
      a: "right" as const,
    },
    { t: "Início", w: 18, v: (l: LinhaGantt) => dataBr(l.inicio), a: "center" as const },
    { t: "Fim", w: 18, v: (l: LinhaGantt) => dataBr(l.termino), a: "center" as const },
    { t: "%", w: 10, v: (l: LinhaGantt) => `${Math.round(l.executado)}%`, a: "right" as const },
  ];
  const largGrade = cols.reduce((s, c) => s + c.w, 0);
  const x0 = m + largGrade + 2;
  const largGrafico = A3.largura - m - x0;
  const datas = linhas
    .filter((l) => l.inicio)
    .flatMap((l) => [l.inicio, l.termino, ...(l.base ? [l.base.inicio, l.base.fim] : [])]);
  const ini = Math.min(...datas.map(dia), dia(o.hoje)) - 1;
  const fim = Math.max(...datas.map(dia), dia(o.hoje)) + 2;
  const escala = largGrafico / Math.max(1, fim - ini);
  const xDe = (s: string) => x0 + (dia(s) - ini) * escala;
  const alt = 5.2;

  const cabecalhoGrade = (y: number) => {
    pdf.setFillColor(...COR.bege);
    pdf.rect(m, y, A3.largura - 2 * m, 8, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    pdf.setTextColor(...COR.grafite);
    let x = m;
    for (const c of cols) {
      const tx = c.a === "right" ? x + c.w - 1 : c.a === "center" ? x + c.w / 2 : x + 1;
      pdf.text(c.t, tx, y + 5.3, { align: c.a });
      x += c.w;
    }
    // meses
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    const d = new Date((ini + 1) * 864e5);
    let mes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    while (mes.getTime() / 864e5 < fim) {
      const xm = x0 + (mes.getTime() / 864e5 - ini) * escala;
      const prox = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 1));
      const xp = x0 + (prox.getTime() / 864e5 - ini) * escala;
      if (xm >= x0) {
        pdf.setDrawColor(...COR.borda);
        pdf.setLineWidth(0.2);
        pdf.line(xm, y, xm, y + 8);
      }
      const meio = (Math.max(xm, x0) + Math.min(xp, A3.largura - m)) / 2;
      if (Math.min(xp, A3.largura - m) - Math.max(xm, x0) > 9)
        pdf.text(
          `${MESES[mes.getUTCMonth()]}/${String(mes.getUTCFullYear()).slice(2)}`,
          meio,
          y + 5.3,
          { align: "center" },
        );
      mes = prox;
    }
    return y + 8;
  };

  let y = 0;
  const pagina = (primeira: boolean) => {
    if (!primeira) pdf.addPage("a3", "landscape");
    cabecalho();
    y = cabecalhoGrade(A3.topo);
  };
  const linhaHoje = (topo: number, base: number) => {
    const xh = xDe(o.hoje) + escala / 2;
    pdf.setDrawColor(...COR.laranja);
    pdf.setLineWidth(0.5);
    pdf.line(xh, topo, xh, base);
  };
  pagina(true);
  let topoPagina = y;
  linhas.forEach((l, i) => {
    if (y + alt > A3.limite) {
      linhaHoje(topoPagina, y);
      pagina(false);
      topoPagina = y;
    }
    if (i % 2) {
      pdf.setFillColor(...COR.zebra);
      pdf.rect(m, y, A3.largura - 2 * m, alt, "F");
    }
    const resumo = l.tipo === "grupo" || l.tipo === "resumo";
    pdf.setFont("helvetica", resumo ? "bold" : "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(...COR.grafite);
    let x = m;
    for (const c of cols) {
      let s = textoPdf(c.v(l));
      if (c.t === "Tarefa")
        while (s.length > 3 && pdf.getTextWidth(s) > c.w - 2) s = `${s.slice(0, -2)}…`;
      const tx = c.a === "right" ? x + c.w - 1 : c.a === "center" ? x + c.w / 2 : x + 1;
      pdf.text(s, tx, y + 3.7, { align: c.a });
      x += c.w;
    }
    if (l.inicio) {
      const xi = xDe(l.inicio);
      const xf = xDe(l.termino) + escala;
      if (l.base) {
        pdf.setFillColor(160, 160, 160);
        pdf.rect(
          xDe(l.base.inicio),
          y + alt - 1.3,
          xDe(l.base.fim) + escala - xDe(l.base.inicio),
          0.9,
          "F",
        );
      }
      if (l.tipo === "marco") {
        const cx = xi + escala / 2;
        const cy = y + alt / 2 - 0.3;
        pdf.setFillColor(...COR.grafite);
        pdf.triangle(cx - 1.6, cy, cx, cy - 1.6, cx + 1.6, cy, "F");
        pdf.triangle(cx - 1.6, cy, cx, cy + 1.6, cx + 1.6, cy, "F");
      } else if (resumo) {
        pdf.setFillColor(...COR.grafite);
        pdf.rect(xi, y + 1.3, xf - xi, 1.4, "F");
        pdf.triangle(xi, y + 1.3, xi + 1.2, y + 1.3, xi, y + 3.6, "F");
        pdf.triangle(xf, y + 1.3, xf - 1.2, y + 1.3, xf, y + 3.6, "F");
      } else {
        const h = l.base ? 2.8 : 3.4;
        pdf.setFillColor(...(COR_BARRA[l.status] ?? COR_BARRA["em_dia"]!));
        pdf.rect(xi, y + 0.8, Math.max(0.6, xf - xi), h, "F");
        if (l.executado > 0 && l.executado < 100) {
          pdf.setFillColor(0, 0, 0);
          pdf.setGState(pdf.GState({ opacity: 0.25 }));
          pdf.rect(xi, y + 0.8, (xf - xi) * (l.executado / 100), h, "F");
          pdf.setGState(pdf.GState({ opacity: 1 }));
        }
        if (o.criticas && l.critica) {
          pdf.setDrawColor(198, 40, 40);
          pdf.setLineWidth(0.5);
          pdf.rect(xi, y + 0.8, Math.max(0.6, xf - xi), h, "S");
        }
      }
    }
    y += alt;
  });
  linhaHoje(topoPagina, y);
  // legenda
  if (y + 8 > A3.limite) pagina(false);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  let lx = m;
  const itens: [string, Cor][] = [
    ["Em dia", COR_BARRA["em_dia"]!],
    ["Alerta", COR_BARRA["alerta"]!],
    ["Atrasada", COR_BARRA["atrasado"]!],
    ["Concluída", COR_BARRA["concluido"]!],
    ["Linha de base", [160, 160, 160]],
    ["Hoje", COR.laranja],
  ];
  for (const [t, c] of itens) {
    pdf.setFillColor(...c);
    pdf.rect(lx, y + 3, 6, 2.5, "F");
    pdf.setTextColor(...COR.grafite);
    pdf.text(t, lx + 7.5, y + 5.2);
    lx += 9 + pdf.getTextWidth(t) + 4;
  }
  if (o.criticas) {
    pdf.setDrawColor(198, 40, 40);
    pdf.setLineWidth(0.5);
    pdf.rect(lx, y + 3, 6, 2.5, "S");
    pdf.text("Caminho crítico", lx + 7.5, y + 5.2);
  }
  rodapeDasPaginas(pdf, A3, `Cronograma — ${o.empreendimento}`);
  return pdf.output("blob");
}
