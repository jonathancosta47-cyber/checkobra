// PDFs de Agenda e Tarefas (A4 retrato, jsPDF desenhando direto, como o plano semanal): a ata da
// reunião e o PDF da semana. Cabeçalho verde com logo, títulos bordô, detalhes dourados; legível em
// preto e branco (situação também escrita, não só na cor).
import { dataBr, dataCurta } from "./last-planner";
import { horaEmBrasilia, rotuloHorario } from "./agenda";
import { dataEmBrasilia, rotuloPrioridade } from "./tarefas";
import type { Assunto, ItemAcao, Presenca } from "./atas";
import { ROTULO_STATUS_ATA, type StatusAta } from "./atas";
import type { DadosSemana, TarefaSemana } from "./semana-tarefas";
import {
  A4_RETRATO,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
  type Coluna,
} from "./pdf-tabela";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (d: string) => DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]!;

function paragrafo(d: Desenho, texto: string, tam = 9) {
  const m = d.layout.margem;
  d.fonte(tam);
  for (const l of d.linhas(texto, d.larguraUtil)) {
    d.garantir(tam * 0.45);
    d.pdf.text(l, m, d.y + tam * 0.35);
    d.y += tam * 0.45;
  }
  d.y += 2;
}

// ───────────── ata ─────────────

export interface DadosAtaPdf {
  empresa: string;
  empreendimento: string;
  titulo: string;
  inicio: string;
  fim: string;
  dia_inteiro: boolean;
  local: string;
  organizador: string;
  status: StatusAta;
  aprovadaPor: string;
  aprovadaEm: string | null;
  presencas: Presenca[];
  assuntos: Assunto[];
  itens: (ItemAcao & { responsavel: string })[];
}

export async function gerarPdfAta(a: DadosAtaPdf): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const dia = dataEmBrasilia(a.inicio);
  const cab = await cabecalhoDaEmpresa(pdf, A4_RETRATO, {
    empresa: a.empresa,
    linhaEsquerda: `Empreendimento: ${a.empreendimento || "—"}`,
    titulo: "Ata de reunião",
    subtitulo: `${dataBr(dia)} · ${ROTULO_STATUS_ATA[a.status]}`,
  });
  const d = new Desenho(pdf, A4_RETRATO, cab);

  d.titulo(a.titulo);
  paragrafo(
    d,
    `Data: ${diaSemana(dia)} ${dataBr(dia)} · ${rotuloHorario(a)}${a.local ? ` · Local: ${a.local}` : ""} · Organizador: ${a.organizador || "—"}`,
  );
  if (a.status === "aprovada")
    paragrafo(
      d,
      `Aprovada por ${a.aprovadaPor || "—"}${a.aprovadaEm ? ` em ${dataBr(dataEmBrasilia(a.aprovadaEm))}` : ""}.`,
    );

  d.titulo("Participantes");
  const presentes = a.presencas.filter((p) => p.presente).map((p) => p.nome);
  const ausentes = a.presencas.filter((p) => !p.presente).map((p) => p.nome);
  paragrafo(d, `Presentes: ${presentes.join(", ") || "—"}`);
  if (ausentes.length) paragrafo(d, `Ausentes: ${ausentes.join(", ")}`);

  const comConteudo = a.assuntos.filter((s) => s.anotacoes.trim() || s.decisoes.length);
  d.titulo("Assuntos discutidos");
  if (!comConteudo.length) d.vazio("Nenhuma anotação.");
  for (const s of comConteudo) {
    d.garantir(14);
    d.fonte(10, "bold", COR.grafite);
    pdf.text(textoPdf(s.titulo || "Assunto"), d.layout.margem, d.y + 4);
    d.y += 6;
    if (s.anotacoes.trim()) paragrafo(d, s.anotacoes.trim());
    for (const dec of s.decisoes) paragrafo(d, `DECISÃO: ${dec}`);
  }

  d.titulo("Itens de ação");
  if (!a.itens.length) d.vazio("Nenhum item de ação.");
  else {
    type Linha = (typeof a.itens)[number] & { n: number };
    d.tabela<Linha>(
      [
        { titulo: "#", largura: 8, valor: (l) => String(l.n), alinhar: "center" },
        { titulo: "O quê", largura: 110, valor: (l) => l.descricao },
        { titulo: "Responsável", largura: 45, valor: (l) => l.responsavel || "—" },
        {
          titulo: "Prazo",
          largura: 27,
          valor: (l) => (l.prazo ? dataBr(l.prazo) : "—"),
          alinhar: "center",
        },
      ],
      a.itens.map((x, k) => ({ ...x, n: k + 1 })),
      { titulo: "Itens de ação" },
    );
  }

  rodapeDasPaginas(pdf, A4_RETRATO, `Ata · ${a.titulo} · ${dataBr(dia)}`);
  return pdf.output("blob");
}

// ───────────── semana ─────────────

export interface CabecalhoSemana {
  empresa: string;
  recorte: string; // "Obra X", "Equipe Suprimentos", "Ana Souza"
  emissao: string;
}

export async function gerarPdfSemana(s: DadosSemana, cab: CabecalhoSemana): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const cabecalho = await cabecalhoDaEmpresa(pdf, A4_RETRATO, {
    empresa: cab.empresa,
    linhaEsquerda: cab.recorte,
    titulo: `Semana de ${dataCurta(s.inicio)} a ${dataBr(s.fim)}`,
    subtitulo: `Agenda e Tarefas · emitido em ${dataBr(cab.emissao)}`,
  });
  const d = new Desenho(pdf, A4_RETRATO, cabecalho);
  const m = d.layout.margem;

  // ─── indicadores ───
  d.titulo("Indicadores");
  const i = s.indicadores;
  const cards = [
    {
      rotulo: "Concluídas na semana",
      valor: String(i.concluidas),
      detalhe: `${i.noPrazo} no prazo`,
    },
    {
      rotulo: "No prazo",
      valor: i.percNoPrazo === null ? "—" : `${i.percNoPrazo}%`,
      detalhe: "das concluídas com prazo",
      destaque: i.percNoPrazo !== null && i.percNoPrazo < 80,
    },
    {
      rotulo: "Atrasadas",
      valor: String(i.atrasadas),
      detalhe: `de ${i.abertas} abertas`,
      destaque: i.atrasadas > 0,
    },
    { rotulo: "Próxima semana", valor: String(s.proxima.length), detalhe: "com prazo programado" },
  ];
  const gap = 3;
  const w = (d.larguraUtil - gap * (cards.length - 1)) / cards.length;
  cards.forEach((c, k) => {
    const x = m + k * (w + gap);
    pdf.setFillColor(...(c.destaque ? COR.ncFundo : COR.destaqueFundo));
    pdf.setDrawColor(...(c.destaque ? COR.nc : COR.borda));
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, d.y, w, 19, 2, 2, "FD");
    d.fonte(7, "bold", COR.suave);
    pdf.text(textoPdf(c.rotulo), x + 2.5, d.y + 4.5);
    d.fonte(14, "bold", c.destaque ? COR.nc : COR.grafite);
    pdf.text(textoPdf(c.valor), x + 2.5, d.y + 11.5);
    d.fonte(7, "normal", COR.suave);
    pdf.text(textoPdf(c.detalhe), x + 2.5, d.y + 16);
  });
  d.y += 24;
  if (s.porEquipe.length > 1)
    d.tabela(
      [
        { titulo: "Equipe", largura: 70, valor: (l: DadosSemana["porEquipe"][number]) => l.equipe },
        {
          titulo: "Concluídas",
          largura: 30,
          valor: (l) => String(l.concluidas),
          alinhar: "center",
        },
        {
          titulo: "No prazo",
          largura: 30,
          valor: (l) => (l.percNoPrazo === null ? "—" : `${l.percNoPrazo}%`),
          alinhar: "center",
        },
        { titulo: "Abertas", largura: 30, valor: (l) => String(l.abertas), alinhar: "center" },
        {
          titulo: "Atrasadas",
          largura: 30,
          valor: (l) => String(l.atrasadas),
          alinhar: "center",
          cor: (l) => (l.atrasadas ? COR.nc : null),
          negrito: (l) => l.atrasadas > 0,
        },
      ],
      s.porEquipe,
      { titulo: "Por equipe" },
    );

  // ─── agenda ───
  d.titulo("Agenda da semana");
  for (const a of s.agenda) {
    d.garantir(10);
    d.fonte(9, "bold", COR.acao);
    pdf.text(textoPdf(`${diaSemana(a.dia)} ${dataBr(a.dia)}`), m, d.y + 4);
    d.y += 5.5;
    if (!a.eventos.length) {
      d.fonte(8.5, "normal", COR.suave);
      pdf.text("—", m + 4, d.y + 3);
      d.y += 5;
      continue;
    }
    for (const e of a.eventos) {
      d.garantir(5);
      d.fonte(8.5, "bold", COR.grafite);
      pdf.text(textoPdf(e.hora), m + 4, d.y + 3);
      d.fonte(8.5, "normal", COR.grafite);
      const linhas = d.linhas(`${e.titulo}${e.local ? ` — ${e.local}` : ""}`, d.larguraUtil - 22);
      pdf.text(linhas, m + 18, d.y + 3);
      d.y += Math.max(1, linhas.length) * 3.8 + 1;
    }
    d.y += 1.5;
  }
  d.y += 3;

  type L = TarefaSemana & { dias?: number; noPrazo?: boolean | null };
  const prazo = (l: L) => (l.prazo ? dataBr(l.prazo) : "—");
  const colsBase = (extra: Coluna<L>[]): Coluna<L>[] => [
    { titulo: "Tarefa", largura: 78, valor: (l) => l.titulo },
    { titulo: "Responsável", largura: 38, valor: (l) => l.responsavel || "—" },
    { titulo: "Equipe", largura: 30, valor: (l) => l.equipe || "—" },
    ...extra,
  ];
  const secao = (titulo: string, lista: L[], vazio: string, extra: Coluna<L>[]) => {
    d.titulo(titulo, `(${lista.length})`);
    if (!lista.length) return d.vazio(vazio);
    d.tabela<L>(colsBase(extra), lista, { titulo });
  };

  secao("Atrasadas", s.atrasadas, "Nenhuma tarefa atrasada.", [
    { titulo: "Prazo", largura: 22, valor: prazo, alinhar: "center" },
    {
      titulo: "Dias de atraso",
      largura: 22,
      valor: (l) => String(l.dias ?? 0),
      alinhar: "center",
      cor: () => COR.nc,
      negrito: () => true,
    },
  ]);
  secao("Concluídas na semana", s.concluidas, "Nenhuma tarefa concluída na semana.", [
    {
      titulo: "Concluída em",
      largura: 22,
      valor: (l) => (l.concluida_em ? dataBr(dataEmBrasilia(l.concluida_em)) : "—"),
      alinhar: "center",
    },
    {
      titulo: "No prazo?",
      largura: 22,
      valor: (l) =>
        l.noPrazo === null || l.noPrazo === undefined ? "Sem prazo" : l.noPrazo ? "Sim" : "Não",
      alinhar: "center",
      cor: (l) => (l.noPrazo === false ? COR.nc : null),
    },
  ]);
  const prioridade: Coluna<L>[] = [
    { titulo: "Prazo", largura: 22, valor: prazo, alinhar: "center" },
    {
      titulo: "Prioridade",
      largura: 22,
      valor: (l) => rotuloPrioridade(l.prioridade),
      alinhar: "center",
    },
  ];
  secao("Em andamento", s.andamento, "Nenhuma tarefa em andamento.", prioridade);
  secao(
    "Programadas para a próxima semana",
    s.proxima,
    "Nada programado para a próxima semana.",
    prioridade,
  );

  // ─── reuniões ───
  d.titulo("Reuniões realizadas", `(${s.reunioes.length})`);
  if (!s.reunioes.length) d.vazio("Nenhuma reunião na semana.");
  for (const r of s.reunioes) {
    d.garantir(14);
    d.fonte(10, "bold", COR.grafite);
    const dia = dataEmBrasilia(r.inicio);
    pdf.text(
      textoPdf(
        `${r.titulo} — ${diaSemana(dia)} ${dataBr(dia)} ${horaEmBrasilia(r.inicio)} · ata: ${ROTULO_STATUS_ATA[r.status as StatusAta] ?? "sem ata"}`,
      ),
      m,
      d.y + 4,
    );
    d.y += 6;
    if (!r.decisoes.length && !r.itens.length)
      paragrafo(d, "Sem decisões ou itens de ação registrados.", 8.5);
    for (const x of r.decisoes) paragrafo(d, `Decisão (${x.assunto}): ${x.decisao}`, 8.5);
    for (const x of r.itens)
      paragrafo(
        d,
        `Ação: ${x.descricao} — ${x.responsavel || "sem responsável"}${x.prazo ? ` — até ${dataBr(x.prazo)}` : ""}`,
        8.5,
      );
  }

  rodapeDasPaginas(
    pdf,
    A4_RETRATO,
    `Semana de ${dataCurta(s.inicio)} a ${dataBr(s.fim)} · ${cab.recorte}`,
  );
  return pdf.output("blob");
}
