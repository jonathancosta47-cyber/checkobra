// Desenho do PDF do plano semanal (A4 paisagem, jsPDF desenhando direto: tabelas com quebra de
// linha dentro da célula e cabeçalho repetido quando continuam na página seguinte).
// Os dados vêm prontos de plano-semanal.ts.
import {
  dataBr,
  dataCurta,
  pct0,
  ROTULO_STATUS,
  type StatusTarefa,
  type Tarefa,
} from "./last-planner";
import type { LinhaLookahead, LinhaRestricao, LinhaTarefa, PlanoSemanal } from "./plano-semanal";
import type { InfoReuniao, LinhaReuniao } from "./reuniao-semanal";
import {
  A4_PAISAGEM,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
  type Coluna,
  type Cor,
} from "./pdf-tabela";

export { textoPdf };

const COR_STATUS: Record<StatusTarefa, Cor> = {
  em_dia: COR.grafite,
  concluido: COR.ok,
  alerta: COR.laranjaTexto,
  atrasado: COR.nc,
};

const MARGEM = A4_PAISAGEM.margem;
const LARGURA = A4_PAISAGEM.largura - MARGEM * 2;

export interface CabecalhoPlano {
  empresa: string; // nome da empresa (perfil); o logo e os dados vêm de Configurações › Empresa
  empreendimento: string;
  emissao: string; // AAAA-MM-DD
}

const pct = (v: number | null) => (v === null ? "—" : pct0(v));

// Reunião semanal: o mesmo PDF, com "Cumpriu?" e "Causa" preenchidos, responsável e ação de cada
// tarefa, as atrasadas de semanas anteriores e a ata (participantes e observações) nas caixas.
export interface DadosReuniaoPdf {
  info: Map<string, InfoReuniao>;
  anteriores: LinhaReuniao[];
  nomeLocal: (t: Tarefa) => string;
  nomeEmpreiteiro: (t: Tarefa) => string;
  ata: { realizada_em: string; participantes: string; observacoes: string } | null;
}

export async function gerarPdfPlanoSemanal(
  plano: PlanoSemanal,
  cab: CabecalhoPlano,
  reuniao?: DadosReuniaoPdf,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const tituloSemana = `${reuniao ? "Reunião semanal" : "Plano semanal"} — semana de ${dataCurta(plano.inicio)} a ${dataBr(plano.fim)}`;
  const cabecalho = await cabecalhoDaEmpresa(pdf, A4_PAISAGEM, {
    empresa: cab.empresa,
    linhaEsquerda: `Empreendimento: ${cab.empreendimento}`,
    titulo: tituloSemana,
    subtitulo: reuniao?.ata
      ? `Reunião em ${dataBr(reuniao.ata.realizada_em)} · emitido em ${dataBr(cab.emissao)} · Last Planner`
      : `Emitido em ${dataBr(cab.emissao)} · CheckObra · Last Planner`,
  });

  const d = new Desenho(pdf, A4_PAISAGEM, cabecalho);
  const ind = plano.indicadores;

  // ─── 2. indicadores ───
  d.titulo("Indicadores");
  const cards: { rotulo: string; valor: string; detalhe: string; destaque?: boolean }[] = [
    {
      rotulo: reuniao ? "PPC da semana" : "PPC da semana anterior",
      valor: pct(ind.ppcAnterior),
      detalhe: ind.ppcAnterior === null ? "nada programado" : "meta: 80%",
      destaque: ind.ppcAnterior !== null && ind.ppcAnterior < 80,
    },
    { rotulo: "PPC médio (4 semanas)", valor: pct(ind.ppcMedio4), detalhe: "meta: 80%" },
    {
      rotulo: "Executado x previsto",
      valor: `${pct0(ind.executado)} / ${pct0(ind.previsto)}`,
      detalhe: "acumulado até hoje",
    },
    {
      rotulo: "IDP (prazo)",
      valor: ind.idp === null ? "—" : ind.idp.toFixed(2).replace(".", ","),
      detalhe:
        ind.idp === null ? "" : ind.idp >= 1 ? "no prazo ou adiantado" : "abaixo do previsto",
      destaque: ind.idp !== null && ind.idp < 0.9,
    },
    {
      rotulo: "Tarefas da semana",
      valor: String(ind.tarefasSemana),
      detalhe: "começam ou terminam",
    },
    {
      rotulo: "Restrições pendentes",
      valor: String(ind.restricoesPendentes),
      detalhe: `${ind.restricoesAtrasadas} atrasada${ind.restricoesAtrasadas === 1 ? "" : "s"}`,
      destaque: ind.restricoesAtrasadas > 0,
    },
  ];
  const gap = 4;
  const wCard = (LARGURA - gap * (cards.length - 1)) / cards.length;
  cards.forEach((c, i) => {
    const x = MARGEM + i * (wCard + gap);
    pdf.setFillColor(...(c.destaque ? COR.ncFundo : COR.bege));
    pdf.setDrawColor(...(c.destaque ? COR.nc : COR.borda));
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, d.y, wCard, 20, 2, 2, "FD");
    d.fonte(7.5, "bold", COR.suave);
    pdf.text(textoPdf(c.rotulo), x + 3, d.y + 5);
    d.fonte(15, "bold", c.destaque ? COR.nc : COR.grafite);
    pdf.text(textoPdf(c.valor), x + 3, d.y + 12.5);
    d.fonte(7.5, c.destaque ? "bold" : "normal", c.destaque ? COR.nc : COR.suave);
    pdf.text(textoPdf(c.detalhe), x + 3, d.y + 17);
  });
  d.y += 26;

  // ─── 3. tarefas da semana ───
  const tituloTarefas = "Tarefas da semana";
  d.titulo(
    tituloTarefas,
    reuniao
      ? `${dataCurta(plano.inicio)} a ${dataCurta(plano.fim)} · cumprimento, causa, responsável e ação registrados na reunião`
      : `${dataCurta(plano.inicio)} a ${dataCurta(plano.fim)} · preencha "Cumpriu?" e "Causa" na reunião`,
  );
  const inf = (l: LinhaTarefa) => reuniao?.info.get(l.id);
  const cumpriuTxt = (l: LinhaTarefa) => {
    const c = inf(l)?.cumpriu;
    return c === true ? "Sim" : c === false ? "Não" : "—";
  };
  const colunasTarefas: Coluna<LinhaTarefa>[] = reuniao
    ? [
        { titulo: "Agrupador", largura: 21, valor: (l) => l.agrupador },
        { titulo: "Tarefa", largura: 44, valor: (l) => l.tarefa, negrito: () => true },
        { titulo: "Local", largura: 25, valor: (l) => l.local },
        { titulo: "Empreiteiro", largura: 24, valor: (l) => l.empreiteiro },
        { titulo: "Início", largura: 13, valor: (l) => dataCurta(l.inicio), alinhar: "center" },
        { titulo: "Término", largura: 15, valor: (l) => dataCurta(l.termino), alinhar: "center" },
        { titulo: "Prev. %", largura: 12, valor: (l) => pct0(l.previsto), alinhar: "right" },
        { titulo: "Exec. %", largura: 12, valor: (l) => pct0(l.executado), alinhar: "right" },
        {
          titulo: "Status",
          largura: 16,
          valor: (l) => ROTULO_STATUS[l.status],
          cor: (l) => COR_STATUS[l.status],
          negrito: (l) => l.status === "atrasado",
        },
        {
          titulo: "Cumpriu?",
          largura: 16,
          valor: cumpriuTxt,
          alinhar: "center",
          cor: (l) => (inf(l)?.cumpriu === false ? COR.nc : inf(l)?.cumpriu ? COR.ok : null),
          negrito: (l) => inf(l)?.cumpriu === false,
        },
        {
          titulo: "Causa",
          largura: 28,
          valor: (l) => inf(l)?.causa || (inf(l)?.precisaCausa ? "—" : ""),
          cor: (l) => (inf(l)?.precisaCausa && !inf(l)?.causa ? COR.nc : null),
        },
        { titulo: "Responsável", largura: 25, valor: (l) => inf(l)?.responsavel || "" },
        { titulo: "Ação corretiva", largura: 26, valor: (l) => inf(l)?.acao || "" },
      ]
    : [
        { titulo: "Agrupador", largura: 28, valor: (l) => l.agrupador },
        { titulo: "Tarefa", largura: 54, valor: (l) => l.tarefa, negrito: () => true },
        { titulo: "Local", largura: 34, valor: (l) => l.local },
        { titulo: "Empreiteiro", largura: 30, valor: (l) => l.empreiteiro },
        { titulo: "Início", largura: 15, valor: (l) => dataCurta(l.inicio), alinhar: "center" },
        { titulo: "Término", largura: 15, valor: (l) => dataCurta(l.termino), alinhar: "center" },
        { titulo: "Prev. %", largura: 14, valor: (l) => pct0(l.previsto), alinhar: "right" },
        { titulo: "Exec. %", largura: 14, valor: (l) => pct0(l.executado), alinhar: "right" },
        {
          titulo: "Status",
          largura: 18,
          valor: (l) => ROTULO_STATUS[l.status],
          cor: (l) => COR_STATUS[l.status],
          negrito: (l) => l.status === "atrasado",
        },
        { titulo: "Cumpriu? (S/N)", largura: 19, valor: () => " ", alinhar: "center" },
        { titulo: "Causa", largura: 36, valor: () => " " },
      ];
  if (!plano.tarefas.length) d.vazio("Nenhuma tarefa começa ou termina nesta semana.");
  else
    d.tabela<LinhaTarefa>(colunasTarefas, plano.tarefas, {
      titulo: tituloTarefas,
      ...(reuniao
        ? { fundo: (l: LinhaTarefa) => (inf(l)?.cumpriu === false ? COR.ncFundo : null) }
        : {}),
    });

  // reunião: atrasadas de semanas anteriores que seguem abertas
  if (reuniao && reuniao.anteriores.length) {
    const tituloAnt = "Ainda atrasadas de semanas anteriores";
    d.titulo(tituloAnt, "término antes da semana e ainda não concluídas");
    d.tabela<LinhaReuniao>(
      [
        {
          titulo: "Agrupador",
          largura: 22,
          valor: (l) => l.tarefa.agrupador.trim() || "Sem agrupador",
        },
        { titulo: "Tarefa", largura: 50, valor: (l) => l.tarefa.nome, negrito: () => true },
        { titulo: "Local", largura: 30, valor: (l) => reuniao.nomeLocal(l.tarefa) },
        { titulo: "Empreiteiro", largura: 26, valor: (l) => reuniao.nomeEmpreiteiro(l.tarefa) },
        {
          titulo: "Término",
          largura: 15,
          valor: (l) => dataCurta(l.tarefa.termino),
          alinhar: "center",
        },
        {
          titulo: "Exec. %",
          largura: 13,
          valor: (l) => pct0(l.tarefa.executado),
          alinhar: "right",
        },
        {
          titulo: "Causa",
          largura: 36,
          valor: (l) => l.causa || "—",
          cor: (l) => (l.causa ? null : COR.nc),
        },
        {
          titulo: "Responsável",
          largura: 40,
          valor: (l) => l.responsavel || "—",
          cor: (l) => (l.responsavel ? null : COR.nc),
        },
        { titulo: "Ação corretiva", largura: 45, valor: (l) => l.acao || "—" },
      ],
      reuniao.anteriores,
      { titulo: tituloAnt },
    );
  }

  // ─── 4. lookahead ───
  const tituloLook = "Lookahead — próximas 3 semanas";
  d.titulo(tituloLook, "tarefas que começam nelas; em vermelho, as que ainda estão impedidas");
  if (!plano.lookahead.length) d.vazio("Nenhuma tarefa começa nas próximas 3 semanas.");
  else
    d.tabela<LinhaLookahead>(
      [
        { titulo: "Semana", largura: 14, valor: (l) => `+${l.semana}`, alinhar: "center" },
        { titulo: "Agrupador", largura: 28, valor: (l) => l.agrupador },
        { titulo: "Tarefa", largura: 52, valor: (l) => l.tarefa, negrito: () => true },
        { titulo: "Local", largura: 34, valor: (l) => l.local },
        { titulo: "Empreiteiro", largura: 28, valor: (l) => l.empreiteiro },
        { titulo: "Início", largura: 16, valor: (l) => dataCurta(l.inicio), alinhar: "center" },
        { titulo: "Término", largura: 16, valor: (l) => dataCurta(l.termino), alinhar: "center" },
        {
          titulo: "Restrições pendentes",
          largura: 20,
          valor: (l) => (l.restricoesPendentes ? String(l.restricoesPendentes) : "—"),
          alinhar: "center",
          cor: (l) => (l.restricoesPendentes ? COR.nc : null),
          negrito: (l) => l.restricoesPendentes > 0,
        },
        {
          titulo: "Antecessoras não concluídas",
          largura: 49,
          valor: (l) => l.antecessorasPendentes.join(", ") || "—",
          cor: (l) => (l.antecessorasPendentes.length ? COR.nc : null),
        },
        {
          titulo: "Situação",
          largura: 20,
          valor: (l) => (l.impedida ? "Impedida" : "Liberada"),
          cor: (l) => (l.impedida ? COR.nc : COR.ok),
          negrito: () => true,
        },
      ],
      plano.lookahead,
      { titulo: tituloLook, fundo: (l) => (l.impedida ? COR.ncFundo : null) },
    );

  // ─── 5. restrições pendentes ───
  const tituloRestr = "Restrições pendentes";
  d.titulo(tituloRestr, "atrasadas primeiro");
  if (!plano.restricoes.length) d.vazio("Nenhuma restrição pendente.");
  else
    d.tabela<LinhaRestricao>(
      [
        { titulo: "Tipo", largura: 28, valor: (l) => l.tipo },
        { titulo: "Descrição", largura: 105, valor: (l) => l.descricao },
        { titulo: "Tarefa", largura: 60, valor: (l) => l.tarefa },
        { titulo: "Responsável", largura: 40, valor: (l) => l.responsavel },
        { titulo: "Prazo", largura: 22, valor: (l) => dataBr(l.prazo), alinhar: "center" },
        {
          titulo: "Status",
          largura: 22,
          valor: (l) => (l.status === "atrasada" ? "Atrasada" : "Aberta"),
          cor: (l) => (l.status === "atrasada" ? COR.nc : COR.laranjaTexto),
          negrito: (l) => l.status === "atrasada",
        },
      ],
      plano.restricoes,
      { titulo: tituloRestr, fundo: (l) => (l.status === "atrasada" ? COR.ncFundo : null) },
    );

  // ─── 6. PPC das últimas 8 semanas e causas ───
  const anterior = plano.ppc[plano.ppc.length - 1];
  d.titulo("PPC das últimas 8 semanas e causas de não cumprimento", "", 80);
  const topo = d.y;
  const gx = MARGEM + 10;
  const gw = 165;
  const gh = 52;
  const base = topo + gh;
  d.fonte(7, "normal", COR.suave);
  pdf.setDrawColor(...COR.borda);
  pdf.setLineWidth(0.2);
  for (const v of [0, 25, 50, 75, 100]) {
    const y = base - (v / 100) * gh;
    pdf.line(gx, y, gx + gw, y);
    pdf.text(`${v}%`, gx - 1.5, y + 1, { align: "right" });
  }
  const slot = gw / plano.ppc.length;
  plano.ppc.forEach((s, i) => {
    const x = gx + i * slot + slot * 0.2;
    const w = slot * 0.6;
    if (s.ppc !== null) {
      const h = (s.ppc / 100) * gh;
      pdf.setFillColor(...(s.ppc >= 80 ? COR.laranja : COR.nc));
      pdf.rect(x, base - h, w, Math.max(h, 0.4), "F");
      d.fonte(7.5, "bold");
      pdf.text(pct0(s.ppc), x + w / 2, base - h - 1.5, { align: "center" });
    } else {
      d.fonte(7.5, "normal", COR.suave);
      pdf.text("—", x + w / 2, base - 1.5, { align: "center" });
    }
    d.fonte(7, "normal", COR.suave);
    pdf.text(dataCurta(s.inicio), x + w / 2, base + 4, { align: "center" });
  });
  // linha da meta
  const yMeta = base - 0.8 * gh;
  pdf.setDrawColor(...COR.ok);
  pdf.setLineWidth(0.5);
  pdf.setLineDashPattern([1.5, 1], 0);
  pdf.line(gx, yMeta, gx + gw, yMeta);
  pdf.setLineDashPattern([], 0);
  d.fonte(7, "bold", COR.ok);
  pdf.text("Meta 80%", gx + gw + 1.5, yMeta + 1);
  d.fonte(7, "normal", COR.suave);
  pdf.text("Semana (início)", gx + gw / 2, base + 8.5, { align: "center" });

  // causas da semana anterior
  const cx = gx + gw + 22;
  const cw = MARGEM + LARGURA - cx;
  d.fonte(9, "bold");
  pdf.text(
    textoPdf(
      `Causas — semana de ${reuniao ? dataCurta(plano.inicio) : anterior ? dataCurta(anterior.inicio) : "—"}`,
    ),
    cx,
    topo + 2,
  );
  if (!plano.causas.length) {
    d.fonte(8, "normal", COR.suave);
    pdf.text(
      pdf.splitTextToSize("Nenhuma tarefa deixou de ser cumprida na semana anterior.", cw),
      cx,
      topo + 8,
    );
  } else {
    const max = Math.max(...plano.causas.map((c) => c.qtd));
    plano.causas.slice(0, 8).forEach((c, i) => {
      const y = topo + 6 + i * 6;
      d.fonte(7.5);
      pdf.text(pdf.splitTextToSize(textoPdf(c.causa), 40)[0] as string, cx, y + 3);
      const bw = ((cw - 52) * c.qtd) / max;
      pdf.setFillColor(...COR.laranja);
      pdf.rect(cx + 42, y, Math.max(bw, 0.8), 4, "F");
      d.fonte(7.5, "bold");
      pdf.text(String(c.qtd), cx + 42 + bw + 1.5, y + 3);
    });
  }
  d.y = base + 14;

  // ─── 7. participantes e observações (rodapé da última página) ───
  d.garantir(48);
  const caixa = (titulo: string, x: number, w: number, nLinhas: number, texto = "") => {
    d.fonte(9, "bold");
    pdf.text(titulo, x, d.y + 4);
    pdf.setDrawColor(...COR.borda);
    pdf.setLineWidth(0.3);
    pdf.rect(x, d.y + 6, w, nLinhas * 8);
    if (texto.trim()) {
      d.fonte(8.5);
      pdf.text(d.linhas(texto, w - 4).slice(0, nLinhas * 2), x + 2, d.y + 10.5);
      return;
    }
    for (let k = 1; k < nLinhas; k++) pdf.line(x + 2, d.y + 6 + k * 8, x + w - 2, d.y + 6 + k * 8);
  };
  const meia = (LARGURA - 6) / 2;
  caixa("Participantes", MARGEM, meia, 5, reuniao?.ata?.participantes ?? "");
  caixa("Observações", MARGEM + meia + 6, meia, 5, reuniao?.ata?.observacoes ?? "");
  d.y += 48;

  // ─── rodapé: página X de Y ───
  rodapeDasPaginas(pdf, A4_PAISAGEM, `${cab.empreendimento} · ${tituloSemana}`);
  return pdf.output("blob");
}
