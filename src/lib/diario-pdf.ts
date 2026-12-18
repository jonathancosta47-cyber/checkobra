// PDF do Diário de Obra (A4 retrato, jsPDF desenhando direto, mesmo padrão do plano semanal):
// um RDO por página (ou mais, se precisar), com clima por turno, efetivo, atividades, equipamentos,
// ocorrências, materiais, observações, fotos e assinaturas. O mês inteiro é a sequência dos RDOs
// precedida de um resumo. Os dados chegam prontos (nomes resolvidos e imagens em data URL).
import { tempoDoCodigo, TURNOS, ATRIBUICAO_CLIMA } from "./clima";
import {
  diaDaSemana,
  diaImpraticavel,
  diasCorridos,
  lerClima,
  ROTULO_OCORRENCIA,
  ROTULO_PAPEL_ASSINATURA,
  ROTULO_SITUACAO_EQUIP,
  totaisEfetivo,
} from "./diario";
import type { DiarioCompleto } from "./diario-store";
import { dataBr, rotuloMes } from "./last-planner";
import {
  A4_RETRATO,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";

export interface ContextoPdfRdo {
  empresa: string;
  empreendimento: string;
  endereco: string;
  inicioObra: string | null;
  emissao: string; // AAAA-MM-DD
  nomeEmpreiteiro: (id: string) => string;
  nomeLocal: (id: string) => string;
}
export interface RdoParaPdf extends DiarioCompleto {
  fotosData: { data: string; legenda: string }[]; // JPEG quadrado em data URL (quadradoJpeg)
  estoqueDia?: import("./estoque").LinhaEstoqueDia[]; // do módulo Estoque (automático)
  agendaDia?: { compromissos: string[]; concluidas: string[] }; // da Agenda e Tarefas (automático)
}

const ROTULO_TURNO = Object.fromEntries(TURNOS.map((t) => [t.turno, t.rotulo])) as Record<
  string,
  string
>;
const num = (v: number | null | undefined, casas = 1) =>
  v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const hora = (h: string | null) => (h ? h.slice(0, 5) : "—");

function desenharRdo(d: Desenho, r: RdoParaPdf, ctx: ContextoPdfRdo) {
  const pdf = d.pdf;
  const m = d.layout.margem;
  const L = d.larguraUtil;
  const dia = r.diario;
  const clima = lerClima(dia.clima);

  // cabeçalho do dia
  d.fonte(12, "bold");
  pdf.text(
    textoPdf(`RDO nº ${dia.numero} — ${dataBr(dia.data)} (${diaDaSemana(dia.data)})`),
    m,
    d.y + 4,
  );
  d.fonte(8, "normal", COR.suave);
  const corridos = diasCorridos(ctx.inicioObra, dia.data);
  const linha2 = [
    dia.status === "fechado"
      ? `Fechado em ${dataBr(dia.fechado_em?.slice(0, 10))}`
      : "RASCUNHO (não fechado)",
    corridos ? `${corridos}º dia corrido de obra` : "",
    `Expediente: ${hora(dia.horario_inicio)} às ${hora(dia.horario_fim)}`,
    `Temperatura: mín ${num(dia.temp_min)}° / máx ${num(dia.temp_max)}°`,
  ].filter(Boolean);
  pdf.text(textoPdf(linha2.join("  ·  ")), m, d.y + 9);
  d.y += 13;

  // clima
  d.titulo("Clima");
  d.tabela(
    [
      { titulo: "Turno", largura: 30, valor: (t) => ROTULO_TURNO[t.turno] ?? t.turno },
      {
        titulo: "Condição",
        largura: 70,
        valor: (t) => (t.condicao === null ? "—" : tempoDoCodigo(t.condicao).texto),
      },
      { titulo: "Chuva (mm)", largura: 30, alinhar: "right", valor: (t) => num(t.chuva) },
      {
        titulo: "Praticável",
        largura: 30,
        alinhar: "center",
        valor: (t) => (t.praticavel ? "Sim" : "Não"),
        cor: (t) => (t.praticavel ? COR.ok : COR.nc),
        negrito: (t) => !t.praticavel,
      },
      {
        titulo: "Origem",
        largura: L - 160,
        valor: (t) => (t.alterado || !clima.automatico ? "Informado" : "Automático"),
      },
    ],
    clima.turnos,
    { titulo: "Clima" },
  );
  if (diaImpraticavel(clima)) {
    d.fonte(8, "bold", COR.nc);
    pdf.text("Dia com turno impraticável por condição climática.", m, d.y - 2);
    d.y += 3;
  }

  // efetivo
  d.titulo("Efetivo");
  if (r.efetivo.length === 0)
    d.vazio(
      dia.justificativa_sem_efetivo
        ? `Sem efetivo: ${dia.justificativa_sem_efetivo}`
        : "Sem efetivo.",
    );
  else {
    d.tabela(
      [
        {
          titulo: "Origem",
          largura: 70,
          valor: (e) =>
            e.origem === "propria" ? "Própria" : ctx.nomeEmpreiteiro(e.empreiteiro_id ?? ""),
        },
        { titulo: "Função", largura: 60, valor: (e) => e.funcao },
        { titulo: "Qtde", largura: 25, alinhar: "right", valor: (e) => String(e.quantidade) },
        { titulo: "Horas", largura: L - 155, alinhar: "right", valor: (e) => num(e.horas) },
      ],
      r.efetivo,
      { titulo: "Efetivo" },
    );
    const t = totaisEfetivo(r.efetivo, ctx.nomeEmpreiteiro);
    d.fonte(8, "bold");
    pdf.text(
      textoPdf(
        `Total: ${t.total} (própria ${t.propria}, terceiros ${t.terceiros})${t.homensHora ? ` · ${num(t.homensHora)} homens-hora` : ""}`,
      ),
      m,
      d.y - 2,
    );
    d.y += 3;
  }

  // atividades
  d.titulo("Atividades");
  if (r.atividades.length === 0) d.vazio("Nenhuma atividade registrada.");
  else
    d.tabela(
      [
        {
          titulo: "Atividade",
          largura: 75,
          valor: (a) => a.descricao + (a.observacao ? ` — ${a.observacao}` : ""),
        },
        {
          titulo: "Local",
          largura: 45,
          valor: (a) => (a.local_id ? ctx.nomeLocal(a.local_id) : "—"),
        },
        {
          titulo: "Executou",
          largura: 22,
          alinhar: "center",
          valor: (a) => (a.executou ? "Sim" : "Não"),
          cor: (a) => (a.executou ? COR.grafite : COR.nc),
        },
        {
          titulo: "Avanço no dia",
          largura: L - 142,
          alinhar: "right",
          valor: (a) => (a.avanco_no_dia ? `${num(a.avanco_no_dia, 0)}%` : "—"),
        },
      ],
      r.atividades,
      { titulo: "Atividades" },
    );

  if (r.equipamentos.length) {
    d.titulo("Equipamentos");
    d.tabela(
      [
        { titulo: "Equipamento", largura: 110, valor: (e) => e.descricao },
        { titulo: "Qtde", largura: 25, alinhar: "right", valor: (e) => String(e.quantidade) },
        {
          titulo: "Situação",
          largura: L - 135,
          valor: (e) => ROTULO_SITUACAO_EQUIP[e.situacao] ?? e.situacao,
        },
      ],
      r.equipamentos,
      { titulo: "Equipamentos" },
    );
  }
  if (r.ocorrencias.length) {
    d.titulo("Ocorrências");
    d.tabela(
      [
        { titulo: "Hora", largura: 18, valor: (o) => hora(o.horario) },
        {
          titulo: "Tipo",
          largura: 30,
          valor: (o) => ROTULO_OCORRENCIA[o.tipo] ?? o.tipo,
          negrito: (o) => o.tipo === "acidente",
        },
        { titulo: "Descrição", largura: 90, valor: (o) => o.descricao },
        { titulo: "Impacto", largura: L - 138, valor: (o) => o.impacto || "—" },
      ],
      r.ocorrencias,
      { titulo: "Ocorrências" },
    );
  }
  if (r.materiais.length) {
    d.titulo("Materiais recebidos");
    d.tabela(
      [
        { titulo: "Material", largura: 75, valor: (x) => x.descricao },
        {
          titulo: "Qtde",
          largura: 30,
          alinhar: "right",
          valor: (x) => `${num(x.quantidade, 3)} ${x.unidade}`.trim(),
        },
        { titulo: "Fornecedor", largura: 50, valor: (x) => x.fornecedor || "—" },
        { titulo: "NF", largura: L - 155, valor: (x) => x.nota_fiscal || "—" },
      ],
      r.materiais,
      { titulo: "Materiais recebidos" },
    );
  }

  if (r.estoqueDia?.length) {
    d.tabela(
      [
        { titulo: "Movimento", largura: 25, valor: (x) => x.grupo },
        { titulo: "Material", largura: 75, valor: (x) => x.descricao },
        {
          titulo: "Qtde",
          largura: 30,
          alinhar: "right",
          valor: (x) => `${num(x.quantidade, 3)} ${x.unidade}`.trim(),
        },
        { titulo: "Detalhe", largura: L - 130, valor: (x) => x.detalhe || "—" },
      ],
      r.estoqueDia,
      { titulo: "Estoque do dia (automático)" },
    );
  }

  if (r.agendaDia && (r.agendaDia.compromissos.length || r.agendaDia.concluidas.length)) {
    d.titulo("Agenda e Tarefas do dia (automático)", "", 20);
    d.fonte(9);
    for (const texto of [
      ...r.agendaDia.compromissos,
      ...r.agendaDia.concluidas.map((t) => `Tarefa concluída: ${t}`),
    ])
      for (const l of d.linhas(`• ${texto}`, L)) {
        d.garantir(5);
        pdf.text(l, m, d.y + 3.5);
        d.y += 4.2;
      }
    d.y += 4;
  }

  for (const [titulo, texto] of [
    ["Observações gerais", dia.observacoes_gerais],
    ["Comentário da fiscalização", dia.comentario_fiscal],
  ] as const) {
    if (!texto.trim()) continue;
    d.titulo(titulo, "", 20);
    d.fonte(9);
    for (const l of d.linhas(texto, L)) {
      d.garantir(5);
      pdf.text(l, m, d.y + 3.5);
      d.y += 4.2;
    }
    d.y += 4;
  }

  // fotos: quadradas (já recortadas no centro), 3 por linha, todas do mesmo tamanho
  if (r.fotosData.length) {
    d.titulo("Fotos", `(${r.fotosData.length})`, 70);
    const porLinha = 3;
    const vao = 5;
    const w = (L - vao * (porLinha - 1)) / porLinha;
    const h = w; // quadrado
    for (let i = 0; i < r.fotosData.length; i += porLinha) {
      d.garantir(h + 9);
      for (const [k, f] of r.fotosData.slice(i, i + porLinha).entries()) {
        const x = m + k * (w + vao);
        try {
          pdf.addImage(f.data, "JPEG", x, d.y, w, h, undefined, "FAST");
        } catch {
          pdf.setDrawColor(...COR.borda);
          pdf.rect(x, d.y, w, h, "S");
        }
        d.fonte(7.5, "normal", COR.suave);
        pdf.text(d.linhas(f.legenda || " ", w).slice(0, 1), x, d.y + h + 3.5);
      }
      d.y += h + 7;
    }
  }

  // assinaturas
  if (r.assinaturas.length) {
    d.titulo("Assinaturas", "", 40);
    const w = (L - 12) / 3;
    d.garantir(32);
    r.assinaturas.forEach((a, k) => {
      const x = m + (k % 3) * (w + 6);
      try {
        pdf.addImage(a.assinatura, "PNG", x, d.y, w, 18);
      } catch {
        /* assinatura ilegível */
      }
      pdf.setDrawColor(...COR.grafite);
      pdf.setLineWidth(0.3);
      pdf.line(x, d.y + 19, x + w, d.y + 19);
      d.fonte(8, "bold");
      pdf.text(textoPdf(a.nome), x, d.y + 23);
      d.fonte(7, "normal", COR.suave);
      pdf.text(
        textoPdf(`${ROTULO_PAPEL_ASSINATURA[a.papel] ?? a.papel}${a.cargo ? ` · ${a.cargo}` : ""}`),
        x,
        d.y + 26.5,
      );
    });
    d.y += 31;
  }
}

function resumoDoMes(d: Desenho, rdos: RdoParaPdf[], ctx: ContextoPdfRdo) {
  const pdf = d.pdf;
  const fechados = rdos.filter((r) => r.diario.status === "fechado").length;
  const impraticaveis = rdos.filter((r) => diaImpraticavel(lerClima(r.diario.clima))).length;
  const efetivos = rdos.map((r) => totaisEfetivo(r.efetivo, ctx.nomeEmpreiteiro).total);
  const media = efetivos.length ? efetivos.reduce((s, x) => s + x, 0) / efetivos.length : 0;
  d.titulo("Resumo do período");
  d.fonte(9);
  const linhas = [
    `RDOs: ${rdos.length} (${fechados} fechados, ${rdos.length - fechados} em rascunho)`,
    `Dias com turno impraticável: ${impraticaveis}`,
    `Efetivo médio por dia: ${num(media)} · pico: ${Math.max(0, ...efetivos)}`,
  ];
  for (const l of linhas) {
    pdf.text(textoPdf(l), d.layout.margem, d.y + 3.5);
    d.y += 5;
  }
  d.y += 3;
  d.tabela(
    [
      { titulo: "Data", largura: 30, valor: (r) => dataBr(r.diario.data) },
      { titulo: "Nº", largura: 15, alinhar: "right", valor: (r) => String(r.diario.numero) },
      {
        titulo: "Clima (tarde)",
        largura: 60,
        valor: (r) => tempoDoCodigo(lerClima(r.diario.clima).turnos[1]?.condicao ?? null).texto,
      },
      {
        titulo: "Praticável",
        largura: 25,
        alinhar: "center",
        valor: (r) => (diaImpraticavel(lerClima(r.diario.clima)) ? "Não" : "Sim"),
        cor: (r) => (diaImpraticavel(lerClima(r.diario.clima)) ? COR.nc : COR.ok),
      },
      {
        titulo: "Efetivo",
        largura: 25,
        alinhar: "right",
        valor: (r) => String(totaisEfetivo(r.efetivo, ctx.nomeEmpreiteiro).total),
      },
      {
        titulo: "Situação",
        largura: d.larguraUtil - 155,
        valor: (r) => (r.diario.status === "fechado" ? "Fechado" : "Rascunho"),
      },
    ],
    rdos,
    { titulo: "Resumo do período" },
  );
}

// Um RDO (lista de 1) ou o mês (lista de vários, com resumo na 1ª página).
export async function gerarPdfRdo(
  rdos: RdoParaPdf[],
  ctx: ContextoPdfRdo,
  mes?: string,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const titulo = mes ? "Diário de Obra — mês" : "Diário de Obra (RDO)";
  const sub = mes
    ? rotuloMes(mes)
    : rdos[0]
      ? `Nº ${rdos[0].diario.numero} · ${dataBr(rdos[0].diario.data)}`
      : "";
  const cab = await cabecalhoDaEmpresa(pdf, A4_RETRATO, {
    empresa: ctx.empresa,
    linhaEsquerda: `Empreendimento: ${ctx.empreendimento}${ctx.endereco ? ` · ${ctx.endereco}` : ""}`,
    titulo,
    subtitulo: sub,
  });
  const d = new Desenho(pdf, A4_RETRATO, cab);
  if (mes) resumoDoMes(d, rdos, ctx);
  rdos.forEach((r, i) => {
    if (mes || i > 0) d.novaPagina();
    desenharRdo(d, r, ctx);
  });
  if (!rdos.length) d.vazio("Nenhum RDO no período.");
  rodapeDasPaginas(pdf, A4_RETRATO, `${ATRIBUICAO_CLIMA} · Emitido em ${dataBr(ctx.emissao)}`);
  return pdf.output("blob");
}
