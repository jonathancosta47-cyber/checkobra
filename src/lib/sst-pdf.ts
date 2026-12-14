// Relatórios da Segurança do Trabalho (PDF com o cabeçalho e o rodapé dos outros relatórios; Excel):
// inspeção, PT/APR, lista de presença do DDS, ficha de EPI, investigação de ocorrência, relatório
// mensal da obra, situação documental por empreiteiro e vencimentos.
import {
  A4_RETRATO,
  cabecalhoDaEmpresa,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
  type Coluna,
} from "./pdf-tabela";
import { dataBr } from "./last-planner";
import {
  AVISO_MODELO,
  DOCS_EMPREITEIRA,
  DOCS_OBRA,
  lerInvestigacao,
  ROTULO_ACAO,
  ROTULO_GRAVIDADE,
  ROTULO_SITUACAO,
  ROTULO_VENCIMENTO,
  TIPOS_OCORRENCIA,
  tipoDoc,
  tipoPt,
  vencimento,
  type EtapaApr,
  type Gravidade,
  type StatusAcao,
} from "./sst";
import type { IndicadoresSst } from "./sst-store";

type JsPdf = InstanceType<(typeof import("jspdf"))["jsPDF"]>;
const hora = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

async function novo(empresa: string, obra: string, titulo: string, subtitulo: string) {
  const { jsPDF } = await import("jspdf");
  const L = A4_RETRATO;
  const pdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const cab = await cabecalhoDaEmpresa(pdf, L, {
    empresa,
    linhaEsquerda: `Obra: ${obra}`,
    titulo,
    subtitulo,
  });
  return { pdf, L, dd: new Desenho(pdf, L, cab) };
}
function paragrafo(dd: Desenho, pdf: JsPdf, texto: string, tam = 9) {
  dd.fonte(tam);
  for (const t of dd.linhas(texto, dd.larguraUtil)) {
    dd.garantir(5);
    pdf.text(t, dd.layout.margem, dd.y + 4);
    dd.y += 4.6;
  }
  dd.y += 1;
}
function campos(dd: Desenho, pdf: JsPdf, pares: [string, string][]) {
  for (const [r, v] of pares) if (v) paragrafo(dd, pdf, `${r}: ${v}`);
}
// imagens (fotos do Storage ou assinaturas) em linha, com quebra de página
async function imagens(dd: Desenho, pdf: JsPdf, srcs: string[], altura = 32) {
  const dados: { data: string; w: number; h: number }[] = [];
  for (const s of srcs) {
    try {
      const data = s.startsWith("data:")
        ? s
        : await fetch(s)
            .then((r) => r.blob())
            .then(
              (b) =>
                new Promise<string>((ok, falha) => {
                  const fr = new FileReader();
                  fr.onload = () => ok(String(fr.result));
                  fr.onerror = falha;
                  fr.readAsDataURL(b);
                }),
            );
      const img = await new Promise<HTMLImageElement>((ok, falha) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = falha;
        i.src = data;
      });
      dados.push({ data, w: img.width, h: img.height });
    } catch {
      /* imagem ilegível: segue */
    }
  }
  let x = dd.layout.margem;
  for (const d of dados) {
    const w = Math.min(60, (d.w / d.h) * altura);
    if (x + w > dd.layout.largura - dd.layout.margem) {
      x = dd.layout.margem;
      dd.y += altura + 2;
    }
    dd.garantir(altura + 2);
    try {
      pdf.addImage(d.data, d.data.includes("image/png") ? "PNG" : "JPEG", x, dd.y, w, altura);
    } catch {
      /* formato não suportado */
    }
    x += w + 3;
  }
  if (dados.length) dd.y += altura + 3;
}
const fim = (pdf: JsPdf, L: typeof A4_RETRATO, texto: string) => {
  rodapeDasPaginas(pdf, L, texto);
  return pdf.output("blob") as Blob;
};

// ───────────── inspeção ─────────────

export async function pdfInspecao(p: {
  empresa: string;
  obra: string;
  ins: {
    numero: number;
    modelo_nome: string;
    data: string;
    local_texto: string;
    status: string;
    nota: number | null;
    observacoes: string;
    assinatura: string | null;
  };
  empreiteiro: string;
  inspetor: string;
  respostas: {
    texto: string;
    referencia_nr: string;
    resultado: string | null;
    gravidade: string | null;
    observacao: string;
    empreiteiro: string;
    fotos: string[];
  }[];
}) {
  const num = `INS-${String(p.ins.numero).padStart(4, "0")}`;
  const { pdf, L, dd } = await novo(
    p.empresa,
    p.obra,
    `Inspeção de segurança ${num}`,
    `${p.ins.modelo_nome} · ${dataBr(p.ins.data)}`,
  );
  campos(dd, pdf, [
    ["Local", p.ins.local_texto || "Obra/canteiro"],
    ["Empreiteiro da frente", p.empreiteiro],
    ["Inspecionado por", p.inspetor],
    [
      "Situação",
      p.ins.status === "aprovada"
        ? "Aprovada"
        : p.ins.status === "concluida"
          ? "Concluída"
          : "Em andamento",
    ],
    ["Nota (conformidade)", p.ins.nota === null ? "—" : `${p.ins.nota.toLocaleString("pt-BR")}%`],
  ]);
  type R = (typeof p.respostas)[number];
  const cols: Coluna<R>[] = [
    {
      titulo: "Item",
      largura: 92,
      valor: (r) => `${r.texto}${r.referencia_nr ? `\n${r.referencia_nr}` : ""}`,
    },
    {
      titulo: "Resultado",
      largura: 26,
      valor: (r) =>
        r.resultado === "C"
          ? "Conforme"
          : r.resultado === "NC"
            ? "Não conforme"
            : r.resultado === "NA"
              ? "N/A"
              : "—",
    },
    {
      titulo: "Gravidade",
      largura: 26,
      valor: (r) => (r.gravidade ? ROTULO_GRAVIDADE[r.gravidade as Gravidade] : ""),
    },
    {
      titulo: "Observação",
      largura: 36,
      valor: (r) => [r.observacao, r.empreiteiro].filter(Boolean).join(" · "),
    },
  ];
  dd.tabela(cols, p.respostas, { titulo: "Itens" });
  const ncs = p.respostas.filter((r) => r.resultado === "NC" && r.fotos.length);
  if (ncs.length) {
    dd.titulo("Fotos das não conformidades");
    for (const r of ncs) {
      paragrafo(dd, pdf, r.texto, 8);
      await imagens(dd, pdf, r.fotos);
    }
  }
  if (p.ins.observacoes) {
    dd.titulo("Observações");
    paragrafo(dd, pdf, p.ins.observacoes);
  }
  if (p.ins.assinatura) {
    dd.titulo("Assinatura");
    await imagens(dd, pdf, [p.ins.assinatura], 18);
    paragrafo(dd, pdf, p.inspetor, 8);
  }
  paragrafo(dd, pdf, AVISO_MODELO, 7);
  return fim(pdf, L, `${num} — ${p.empresa}`);
}

// ───────────── PT / APR ─────────────

export async function pdfPt(p: {
  empresa: string;
  obra: string;
  pt: {
    numero: number;
    tipo: string;
    servico: string;
    local_texto: string;
    inicio: string;
    fim: string;
    status: string;
    apr: unknown;
    checklist: unknown;
    assinaturas: unknown;
    encerramento: string;
  };
  empreiteiro: string;
  equipe: { nome: string; funcao: string }[];
}) {
  const num = `PT-${String(p.pt.numero).padStart(4, "0")}`;
  const t = tipoPt(p.pt.tipo);
  const { pdf, L, dd } = await novo(
    p.empresa,
    p.obra,
    `Permissão de trabalho ${num}`,
    `${t?.l ?? p.pt.tipo} (${t?.nr ?? ""})`,
  );
  campos(dd, pdf, [
    ["Serviço", p.pt.servico],
    ["Local", p.pt.local_texto],
    ["Empresa", p.empreiteiro || "Equipe própria"],
    ["Validade", `${hora(p.pt.inicio)} até ${hora(p.pt.fim)}`],
    ["Situação", p.pt.status],
  ]);
  dd.tabela<EtapaApr>(
    [
      { titulo: "Etapa", largura: 45, valor: (a) => a.etapa },
      { titulo: "Riscos", largura: 60, valor: (a) => a.riscos },
      { titulo: "Medidas de controle", largura: 75, valor: (a) => a.medidas },
    ],
    (p.pt.apr as EtapaApr[]) ?? [],
    { titulo: "Análise de risco (APR)" },
  );
  dd.titulo("Pré-requisitos");
  for (const c of (p.pt.checklist as { texto: string; ok: boolean }[]) ?? [])
    paragrafo(dd, pdf, `[${c.ok ? "x" : " "}] ${c.texto}`);
  dd.tabela(
    [
      { titulo: "Nome", largura: 90, valor: (e: { nome: string; funcao: string }) => e.nome },
      { titulo: "Função", largura: 90, valor: (e: { nome: string; funcao: string }) => e.funcao },
    ],
    p.equipe,
    { titulo: "Equipe (aptos e treinados na emissão)" },
  );
  const ass =
    (p.pt.assinaturas as Record<string, { nome: string; imagem: string; em: string }>) ?? {};
  dd.titulo("Assinaturas");
  for (const [k, l] of [
    ["emitente", "Emitente"],
    ["executante", "Executante"],
    ["responsavel", "Responsável"],
  ] as const) {
    const a = ass[k];
    paragrafo(dd, pdf, `${l}: ${a?.nome ?? "—"}${a?.em ? ` · ${hora(a.em)}` : ""}`, 8);
    if (a?.imagem) await imagens(dd, pdf, [a.imagem], 16);
  }
  if (p.pt.encerramento) {
    dd.titulo("Encerramento");
    paragrafo(dd, pdf, p.pt.encerramento);
  }
  return fim(pdf, L, `${num} — ${p.empresa}`);
}

// ───────────── DDS: lista de presença ─────────────

export async function pdfDds(p: {
  empresa: string;
  obra: string;
  dds: { data: string; tema: string; conteudo: string; duracao_min: number; observacao: string };
  responsavel: string;
  presentes: { nome: string; funcao: string; empresa: string }[];
  foto: string | null;
}) {
  const { pdf, L, dd } = await novo(
    p.empresa,
    p.obra,
    "DDS — lista de presença",
    `${dataBr(p.dds.data)} · ${p.dds.duracao_min} min`,
  );
  campos(dd, pdf, [
    ["Tema", p.dds.tema],
    ["Conduzido por", p.responsavel],
  ]);
  if (p.dds.conteudo) paragrafo(dd, pdf, p.dds.conteudo);
  type X = (typeof p.presentes)[number] & { n: number };
  dd.tabela<X>(
    [
      { titulo: "Nº", largura: 10, valor: (x) => String(x.n) },
      { titulo: "Nome", largura: 62, valor: (x) => x.nome },
      { titulo: "Função", largura: 38, valor: (x) => x.funcao },
      { titulo: "Empresa", largura: 35, valor: (x) => x.empresa },
      { titulo: "Assinatura", largura: 35, valor: () => "" },
    ],
    p.presentes.map((x, k) => ({ ...x, n: k + 1 })),
    { titulo: `Presentes (${p.presentes.length})` },
  );
  if (p.foto) {
    dd.titulo("Foto do grupo");
    await imagens(dd, pdf, [p.foto], 60);
  }
  if (p.dds.observacao) paragrafo(dd, pdf, `Observação: ${p.dds.observacao}`);
  return fim(pdf, L, `DDS ${dataBr(p.dds.data)} — ${p.empresa}`);
}

// ───────────── ficha de EPI ─────────────

export async function pdfFichaEpi(p: {
  empresa: string;
  obra: string;
  trabalhador: { nome: string; funcao: string; empresa: string };
  movs: {
    data: string;
    tipo: string;
    epi: string;
    ca: string;
    quantidade: number;
    assinatura: string | null;
  }[];
}) {
  const { pdf, L, dd } = await novo(p.empresa, p.obra, "Ficha de EPI (NR-06)", p.trabalhador.nome);
  campos(dd, pdf, [
    ["Trabalhador", p.trabalhador.nome],
    ["Função", p.trabalhador.funcao],
    ["Empresa", p.trabalhador.empresa],
  ]);
  paragrafo(
    dd,
    pdf,
    "Declaro ter recebido os EPIs abaixo, gratuitamente, e o treinamento sobre o uso, a guarda e a conservação, e que devolverei quando solicitado ou no desligamento.",
    8,
  );
  dd.tabela(
    [
      { titulo: "Data", largura: 22, valor: (m: (typeof p.movs)[number]) => dataBr(m.data) },
      {
        titulo: "Movimento",
        largura: 24,
        valor: (m) =>
          m.tipo === "devolucao" ? "Devolução" : m.tipo === "troca" ? "Troca" : "Entrega",
      },
      { titulo: "EPI", largura: 70, valor: (m) => m.epi },
      { titulo: "CA", largura: 22, valor: (m) => m.ca },
      {
        titulo: "Qtd.",
        largura: 16,
        alinhar: "right",
        valor: (m) => m.quantidade.toLocaleString("pt-BR"),
      },
      { titulo: "Assinado", largura: 26, valor: (m) => (m.assinatura ? "Sim (digital)" : "Foto") },
    ],
    [...p.movs].sort((a, b) => a.data.localeCompare(b.data)),
    { titulo: "Entregas" },
  );
  const comAss = p.movs.filter((m) => m.assinatura).slice(-6);
  if (comAss.length) {
    dd.titulo("Assinaturas recentes");
    await imagens(
      dd,
      pdf,
      comAss.map((m) => m.assinatura!),
      14,
    );
  }
  return fim(pdf, L, `Ficha de EPI — ${p.trabalhador.nome}`);
}

// ───────────── investigação de ocorrência ─────────────

export async function pdfOcorrencia(p: {
  empresa: string;
  obra: string;
  o: {
    numero: number;
    tipo: string;
    data: string;
    hora: string | null;
    local_texto: string;
    descricao: string;
    parte_corpo: string;
    gravidade: string;
    cat_emitida: boolean;
    cat_numero: string;
    dias_perdidos: number;
    dias_debitados: number;
    testemunhas: string;
    investigacao: unknown;
    licoes: string;
    status: string;
  };
  trabalhador: string;
  empresaTrab: string;
  acoes: { numero: number; descricao: string; prazo: string | null; status: string }[];
  fotos: string[];
}) {
  const num = `OC-${String(p.o.numero).padStart(4, "0")}`;
  const { pdf, L, dd } = await novo(
    p.empresa,
    p.obra,
    `Ocorrência ${num}`,
    `${TIPOS_OCORRENCIA.find((t) => t.v === p.o.tipo)?.l ?? p.o.tipo} · ${dataBr(p.o.data)}`,
  );
  campos(dd, pdf, [
    ["Data e hora", `${dataBr(p.o.data)}${p.o.hora ? ` ${p.o.hora.slice(0, 5)}` : ""}`],
    ["Local", p.o.local_texto],
    ["Trabalhador", p.trabalhador],
    ["Empresa", p.empresaTrab],
    ["Parte do corpo", p.o.parte_corpo],
    ["Gravidade", p.o.gravidade],
    ["CAT", p.o.cat_emitida ? `Emitida nº ${p.o.cat_numero}` : "Não emitida"],
    ["Dias perdidos / debitados", `${p.o.dias_perdidos} / ${p.o.dias_debitados}`],
    ["Testemunhas", p.o.testemunhas],
  ]);
  dd.titulo("Descrição");
  paragrafo(dd, pdf, p.o.descricao);
  if (p.fotos.length) await imagens(dd, pdf, p.fotos, 40);
  const inv = lerInvestigacao(p.o.investigacao);
  dd.titulo(`Investigação (${inv.metodo === "arvore" ? "árvore de causas" : "5 porquês"})`);
  if (inv.metodo === "5porques")
    inv.porques.forEach((q, k) => q && paragrafo(dd, pdf, `${k + 1}º por quê: ${q}`));
  else inv.causas.forEach((c, k) => paragrafo(dd, pdf, `${k + 1}. ${c}`));
  paragrafo(dd, pdf, `Causa raiz: ${inv.causa_raiz || "—"}`);
  if (p.o.licoes) {
    dd.titulo("Lições aprendidas");
    paragrafo(dd, pdf, p.o.licoes);
  }
  if (p.acoes.length)
    dd.tabela(
      [
        {
          titulo: "Ação",
          largura: 22,
          valor: (a: (typeof p.acoes)[number]) => `AC-${String(a.numero).padStart(4, "0")}`,
        },
        { titulo: "Descrição", largura: 98, valor: (a) => a.descricao },
        { titulo: "Prazo", largura: 25, valor: (a) => dataBr(a.prazo) },
        {
          titulo: "Situação",
          largura: 35,
          valor: (a) => ROTULO_ACAO[a.status as StatusAcao] ?? a.status,
        },
      ],
      p.acoes,
      { titulo: "Ações" },
    );
  return fim(pdf, L, `${num} — ${p.empresa}`);
}

// ───────────── relatório mensal da obra ─────────────

export async function pdfMensal(p: {
  empresa: string;
  obra: string;
  mes: string; // AAAA-MM
  ind: IndicadoresSst;
  inspecoes: {
    numero: number;
    data: string;
    modelo_nome: string;
    nota: number | null;
    nc: number;
  }[];
  acoes: {
    numero: number;
    descricao: string;
    prazo: string | null;
    status: string;
    gravidade: string | null;
  }[];
  dds: { data: string; tema: string; presentes: number }[];
  pts: { numero: number; tipo: string; servico: string; inicio: string; status: string }[];
  ocorrencias: { numero: number; tipo: string; data: string; descricao: string }[];
}) {
  const [a, m] = p.mes.split("-");
  const { pdf, L, dd } = await novo(p.empresa, p.obra, "Relatório mensal de SST", `${m}/${a}`);
  const n = (v: number | null, c = 0) =>
    v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: c });
  dd.titulo("Indicadores");
  campos(dd, pdf, [
    ["Dias sem acidente com afastamento", String(p.ind.dias_sem_acidente)],
    ["Taxa de frequência (12 meses, NBR 14280)", n(p.ind.tf, 2)],
    ["Taxa de gravidade (12 meses, NBR 14280)", n(p.ind.tg)],
    ["Horas-homem (12 meses, pelo RDO)", n(p.ind.horas_homem_12m)],
    [
      "Conformidade das inspeções (30 dias)",
      p.ind.conformidade_30d === null ? "—" : `${n(p.ind.conformidade_30d, 1)}%`,
    ],
    ["Ações abertas / atrasadas", `${p.ind.acoes_abertas} / ${p.ind.acoes_atrasadas}`],
    ["Trabalhadores bloqueados", `${p.ind.bloqueados} de ${p.ind.trabalhadores}`],
    ["ASO e treinamentos vencendo (30 dias)", String(p.ind.docs_vencendo_30d)],
  ]);
  dd.tabela(
    [
      {
        titulo: "Inspeção",
        largura: 25,
        valor: (i: (typeof p.inspecoes)[number]) => `INS-${String(i.numero).padStart(4, "0")}`,
      },
      { titulo: "Data", largura: 22, valor: (i) => dataBr(i.data) },
      { titulo: "Tema", largura: 85, valor: (i) => i.modelo_nome },
      {
        titulo: "Nota",
        largura: 24,
        alinhar: "right",
        valor: (i) => (i.nota === null ? "—" : `${n(i.nota, 1)}%`),
      },
      { titulo: "NC", largura: 24, alinhar: "right", valor: (i) => String(i.nc) },
    ],
    p.inspecoes,
    { titulo: `Inspeções do mês (${p.inspecoes.length})` },
  );
  dd.tabela(
    [
      {
        titulo: "Ação",
        largura: 22,
        valor: (x: (typeof p.acoes)[number]) => `AC-${String(x.numero).padStart(4, "0")}`,
      },
      { titulo: "Descrição", largura: 90, valor: (x) => x.descricao },
      {
        titulo: "Gravidade",
        largura: 25,
        valor: (x) => (x.gravidade ? ROTULO_GRAVIDADE[x.gravidade as Gravidade] : ""),
      },
      { titulo: "Prazo", largura: 20, valor: (x) => dataBr(x.prazo) },
      {
        titulo: "Situação",
        largura: 23,
        valor: (x) => ROTULO_ACAO[x.status as StatusAcao] ?? x.status,
      },
    ],
    p.acoes,
    { titulo: `Ações em aberto (${p.acoes.length})` },
  );
  dd.tabela(
    [
      { titulo: "Data", largura: 25, valor: (d: (typeof p.dds)[number]) => dataBr(d.data) },
      { titulo: "Tema", largura: 125, valor: (d) => d.tema },
      { titulo: "Presentes", largura: 30, alinhar: "right", valor: (d) => String(d.presentes) },
    ],
    p.dds,
    { titulo: `DDS (${p.dds.length})` },
  );
  dd.tabela(
    [
      {
        titulo: "PT",
        largura: 22,
        valor: (x: (typeof p.pts)[number]) => `PT-${String(x.numero).padStart(4, "0")}`,
      },
      { titulo: "Tipo", largura: 40, valor: (x) => tipoPt(x.tipo)?.l ?? x.tipo },
      { titulo: "Serviço", largura: 78, valor: (x) => x.servico },
      { titulo: "Início", largura: 22, valor: (x) => dataBr(x.inicio.slice(0, 10)) },
      { titulo: "Situação", largura: 18, valor: (x) => x.status },
    ],
    p.pts,
    { titulo: `Permissões de trabalho (${p.pts.length})` },
  );
  dd.tabela(
    [
      {
        titulo: "Nº",
        largura: 22,
        valor: (x: (typeof p.ocorrencias)[number]) => `OC-${String(x.numero).padStart(4, "0")}`,
      },
      { titulo: "Data", largura: 22, valor: (x) => dataBr(x.data) },
      {
        titulo: "Tipo",
        largura: 45,
        valor: (x) => TIPOS_OCORRENCIA.find((t) => t.v === x.tipo)?.l ?? x.tipo,
      },
      { titulo: "Descrição", largura: 91, valor: (x) => x.descricao },
    ],
    p.ocorrencias,
    { titulo: `Ocorrências (${p.ocorrencias.length})` },
  );
  paragrafo(
    dd,
    pdf,
    "O app organiza e registra a gestão de SST; não substitui o profissional habilitado.",
    7,
  );
  return fim(pdf, L, `SST ${m}/${a} — ${p.obra}`);
}

// ───────────── Excel: vencimentos e situação documental por empreiteiro ─────────────

type Celula = string | number | null;
async function xlsx(abas: { nome: string; linhas: Celula[][] }[]) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const fmt = (ls: Celula[][]) =>
    ls.map((l, i) =>
      l.map((v) =>
        v === null || v === ""
          ? null
          : { value: v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) },
      ),
    );
  return writeXlsxFile(
    abas.map((a) => ({ data: fmt(a.linhas), sheet: a.nome, stickyRowsCount: 1 })),
  ).toBlob();
}

export async function xlsxVencimentos(p: {
  hoje: string;
  trabalhadores: {
    nome: string;
    empresa: string;
    situacao: string;
    docs: { tipo: string; validade: string | null }[];
  }[];
  docsObra: { tipo: string; titulo: string; versao: number; validade: string | null }[];
  docsEmpreiteira: { empreiteiro: string; tipo: string; numero: string; validade: string | null }[];
}) {
  const ordem = (a: Celula[], b: Celula[]) =>
    String(a[a.length - 2] ?? "9").localeCompare(String(b[b.length - 2] ?? "9"));
  const t: Celula[][] = p.trabalhadores.flatMap((x) =>
    x.docs
      .filter((d) => d.validade)
      .map((d) => [
        x.nome,
        x.empresa,
        ROTULO_SITUACAO[x.situacao as "apto"] ?? x.situacao,
        tipoDoc(d.tipo)?.l ?? d.tipo,
        d.validade,
        ROTULO_VENCIMENTO[vencimento(d.validade, p.hoje)],
      ]),
  );
  const o: Celula[][] = p.docsObra
    .filter((d) => d.validade)
    .map((d) => [
      DOCS_OBRA.find((x) => x.v === d.tipo)?.l ?? d.tipo,
      d.titulo,
      d.versao,
      d.validade,
      ROTULO_VENCIMENTO[vencimento(d.validade, p.hoje)],
    ]);
  const e: Celula[][] = p.docsEmpreiteira
    .filter((d) => d.validade)
    .map((d) => [
      d.empreiteiro,
      DOCS_EMPREITEIRA.find((x) => x.v === d.tipo)?.l ?? d.tipo,
      d.numero,
      d.validade,
      ROTULO_VENCIMENTO[vencimento(d.validade, p.hoje)],
    ]);
  return xlsx([
    {
      nome: "Trabalhadores",
      linhas: [
        ["Trabalhador", "Empresa", "Situação", "Documento", "Validade", "Vencimento"],
        ...t.sort(ordem),
      ],
    },
    {
      nome: "Obra",
      linhas: [["Documento", "Título", "Versão", "Validade", "Vencimento"], ...o.sort(ordem)],
    },
    {
      nome: "Empreiteiras",
      linhas: [["Empreiteiro", "Documento", "Número", "Validade", "Vencimento"], ...e.sort(ordem)],
    },
  ]);
}

export async function xlsxSituacaoEmpreiteiros(p: {
  hoje: string;
  empreiteiros: {
    nome: string;
    docs: { tipo: string; validade: string | null }[];
    trabalhadores: { situacao: string }[];
  }[];
}) {
  const tipos = DOCS_EMPREITEIRA.filter((t) => t.v !== "outro" && t.v !== "cat");
  const linhas: Celula[][] = [
    ["Empreiteiro", ...tipos.map((t) => t.l), "Trabalhadores", "Aptos", "Pendentes", "Bloqueados"],
    ...p.empreiteiros.map((e) => [
      e.nome,
      ...tipos.map((t) => {
        const d = e.docs
          .filter((x) => x.tipo === t.v)
          .sort((a, b) => (b.validade ?? "9").localeCompare(a.validade ?? "9"))[0];
        return d ? ROTULO_VENCIMENTO[vencimento(d.validade, p.hoje)] : "Faltando";
      }),
      e.trabalhadores.length,
      e.trabalhadores.filter((t) => t.situacao === "apto").length,
      e.trabalhadores.filter((t) => t.situacao === "pendente").length,
      e.trabalhadores.filter((t) => t.situacao === "bloqueado").length,
    ]),
  ];
  return xlsx([{ nome: "Empreiteiros", linhas }]);
}

export { textoPdf };
