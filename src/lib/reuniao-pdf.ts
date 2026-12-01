// PDF da ata da reunião semanal (A4 retrato, jsPDF direto com as peças de pdf-tabela): resumo
// (PPC), participantes, tarefas não cumpridas com causa / responsável / ação, atrasadas de antes,
// causas e responsáveis mais frequentes e observações.
import type { Ata } from "./reuniao-store";
import type { LinhaReuniao, Reuniao } from "./reuniao-semanal";
import { dataBr, dataCurta, pct0, type Tarefa } from "./last-planner";
import {
  A4_RETRATO,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";

export interface ContextoAta {
  empresa: string;
  empreendimento: string;
  local: (t: Tarefa) => string;
}

export async function gerarPdfAta(r: Reuniao, ata: Ata | null, ctx: ContextoAta): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const cab = await cabecalhoDaEmpresa(pdf, A4_RETRATO, {
    empresa: ctx.empresa,
    linhaEsquerda: `Empreendimento: ${ctx.empreendimento}`,
    titulo: "Ata da reunião semanal",
    subtitulo: `Semana ${dataCurta(r.semana)} a ${dataCurta(r.fim)}`,
  });
  const d = new Desenho(pdf, A4_RETRATO, cab);
  const m = A4_RETRATO.margem;
  const L = d.larguraUtil;

  d.fonte(9);
  const resumo = [
    `Reunião: ${ata ? dataBr(ata.realizada_em) : "não registrada"}`,
    `PPC da semana: ${r.ppc === null ? "—" : pct0(r.ppc)} (${r.cumpridas} de ${r.planejadas} cumpridas)`,
    `Sem causa ou responsável: ${r.pendentes}`,
  ];
  for (const l of resumo) {
    pdf.text(textoPdf(l), m, d.y + 3.5);
    d.y += 5;
  }
  if (ata?.participantes.trim()) {
    d.fonte(9, "bold");
    pdf.text("Participantes:", m, d.y + 3.5);
    d.fonte(9);
    const linhas = d.linhas(ata.participantes, L - 26);
    pdf.text(linhas, m + 26, d.y + 3.5);
    d.y += linhas.length * 4.2 + 1;
  }
  d.y += 4;

  const colunas = [
    {
      titulo: "Tarefa",
      largura: 52,
      valor: (l: LinhaReuniao) =>
        l.tarefa.nome + (ctx.local(l.tarefa) ? `\n${ctx.local(l.tarefa)}` : ""),
    },
    { titulo: "Término", largura: 18, valor: (l: LinhaReuniao) => dataCurta(l.tarefa.termino) },
    {
      titulo: "Exec.",
      largura: 13,
      alinhar: "right" as const,
      valor: (l: LinhaReuniao) => `${l.tarefa.executado}%`,
    },
    {
      titulo: "Causa",
      largura: 32,
      valor: (l: LinhaReuniao) => l.causa || "—",
      cor: (l: LinhaReuniao) => (l.causa ? null : COR.nc),
    },
    {
      titulo: "Responsável",
      largura: 32,
      valor: (l: LinhaReuniao) => l.responsavel || "—",
      cor: (l: LinhaReuniao) => (l.responsavel ? null : COR.nc),
    },
    { titulo: "Ação corretiva", largura: L - 147, valor: (l: LinhaReuniao) => l.acao || "—" },
  ];
  const nao = r.daSemana.filter((l) => !l.cumpriu);
  d.titulo("Não cumpridas na semana", `(${nao.length})`);
  if (nao.length) d.tabela(colunas, nao, { titulo: "Não cumpridas na semana" });
  else
    d.vazio(
      r.planejadas
        ? "Todas as tarefas da semana foram cumpridas."
        : "Nenhuma tarefa programada para terminar na semana.",
    );

  if (r.anteriores.length) {
    d.titulo("Ainda atrasadas de semanas anteriores", `(${r.anteriores.length})`);
    d.tabela(colunas, r.anteriores, { titulo: "Ainda atrasadas de semanas anteriores" });
  }

  if (nao.length || r.anteriores.length) {
    d.titulo("Causas e responsáveis");
    const n = Math.max(r.porCausa.length, r.porResponsavel.length);
    const linhas = Array.from({ length: n }, (_, k) => ({
      c: r.porCausa[k],
      p: r.porResponsavel[k],
    }));
    d.tabela(
      [
        { titulo: "Causa", largura: L / 2 - 15, valor: (x) => x.c?.[0] ?? "" },
        {
          titulo: "Qtde",
          largura: 15,
          alinhar: "right",
          valor: (x) => (x.c ? String(x.c[1]) : ""),
        },
        { titulo: "Responsável", largura: L / 2 - 15, valor: (x) => x.p?.[0] ?? "" },
        {
          titulo: "Qtde",
          largura: 15,
          alinhar: "right",
          valor: (x) => (x.p ? String(x.p[1]) : ""),
        },
      ],
      linhas,
      { titulo: "Causas e responsáveis" },
    );
  }

  if (ata?.observacoes.trim()) {
    d.titulo("Observações e combinados", "", 20);
    d.fonte(9);
    for (const l of d.linhas(ata.observacoes, L)) {
      d.garantir(5);
      pdf.text(l, m, d.y + 3.5);
      d.y += 4.2;
    }
  }

  rodapeDasPaginas(
    pdf,
    A4_RETRATO,
    `${ctx.empreendimento} · Reunião semanal ${dataCurta(r.semana)}`,
  );
  return pdf.output("blob");
}
