// PDFs da AT (mesmo padrão dos outros: logo e dados da empresa, cabeçalho e rodapé em todas as
// páginas): comprovante de abertura, laudo de vistoria (com carta de improcedência) e termo de
// conclusão e aceite.
import type { jsPDF as JsPdf } from "jspdf";
import {
  A4_RETRATO,
  cabecalhoDaEmpresa,
  COR,
  Desenho,
  rodapeDasPaginas,
  textoPdf,
} from "./pdf-tabela";
import { dataBr } from "./last-planner";
import {
  numeroAt,
  ROTULO_CANAL,
  ROTULO_CAUSA,
  ROTULO_FASE,
  ROTULO_PARECER,
  ROTULO_PRIORIDADE,
  ROTULO_RELACAO,
  ROTULO_STATUS_AT,
  type Canal,
  type Causa,
  type FaseFoto,
  type Parecer,
  type Prioridade,
  type Relacao,
  type StatusAt,
} from "./assistencia";
import { checkLabel, type OrderCheck } from "./orders";
import type { Chamado } from "./assistencia-store";

export type TipoPdfAt = "abertura" | "laudo" | "conclusao";
export const TITULO_PDF_AT: Record<TipoPdfAt, string> = {
  abertura: "Comprovante de abertura",
  laudo: "Laudo de vistoria",
  conclusao: "Termo de conclusão e aceite",
};
export const nomeArquivoAt = (tipo: TipoPdfAt, numero: number) =>
  `${{ abertura: "abertura", laudo: "laudo", conclusao: "termo-aceite" }[tipo]}-AT-${String(numero).padStart(4, "0")}.pdf`;

export interface DadosPdfAt {
  empresa: string;
  empreendimento: string;
  local: string;
  chamado: Chamado;
  responsavel: string;
  empreiteiro: string;
  fotos: { fase: FaseFoto; url: string }[];
  emissao: string; // AAAA-MM-DD
}

const dataHora = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

// Pares rótulo/valor em 2 colunas, com quebra de linha.
function campos(d: Desenho, pares: [string, string][]) {
  const m = d.layout.margem;
  const col = (d.larguraUtil - 6) / 2;
  for (let i = 0; i < pares.length; i += 2) {
    const linha = pares.slice(i, i + 2).map(([r, v]) => ({ r, v: d.linhas(v || "—", col) }));
    const h = 4 + Math.max(...linha.map((l) => l.v.length)) * 4.2 + 2;
    d.garantir(h);
    linha.forEach((l, k) => {
      const x = m + k * (col + 6);
      d.fonte(7.5, "bold", COR.suave);
      d.pdf.text(textoPdf(l.r), x, d.y + 3);
      d.fonte(9.5);
      d.pdf.text(l.v, x, d.y + 7.5);
    });
    d.y += h;
  }
  d.y += 2;
}

function paragrafo(d: Desenho, texto: string, tam = 9.5) {
  d.fonte(tam);
  for (const l of d.linhas(texto, d.larguraUtil)) {
    d.garantir(5);
    d.pdf.text(l, d.layout.margem, d.y + 4);
    d.y += tam * 0.3528 * 1.35;
  }
  d.y += 3;
}

async function imagemPdf(src: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    if (/^data:image\/(png|jpe?g);/i.test(src))
      return { data: src, w: img.naturalWidth, h: img.naturalHeight };
    const c = document.createElement("canvas");
    const escala = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * escala);
    c.height = Math.round(img.naturalHeight * escala);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

async function fotos(d: Desenho, lista: { fase: FaseFoto; url: string }[], titulo: string) {
  if (!lista.length) return;
  d.titulo(titulo, `${lista.length} ${lista.length === 1 ? "foto" : "fotos"}`, 70);
  const m = d.layout.margem;
  const w = (d.larguraUtil - 2 * 4) / 3;
  const h = w * 0.75;
  let k = 0;
  for (const f of lista) {
    const img = await imagemPdf(f.url);
    if (!img) continue;
    if (k % 3 === 0) d.garantir(h + 8);
    const x = m + (k % 3) * (w + 4);
    const r = Math.min(w / img.w, h / img.h);
    try {
      d.pdf.addImage(
        img.data,
        img.data.startsWith("data:image/png") ? "PNG" : "JPEG",
        x + (w - img.w * r) / 2,
        d.y,
        img.w * r,
        img.h * r,
      );
    } catch {
      /* imagem ilegível: segue */
    }
    d.fonte(7.5, "bold", COR.suave);
    d.pdf.text(ROTULO_FASE[f.fase], x, d.y + h + 4);
    k++;
    if (k % 3 === 0) d.y += h + 8;
  }
  if (k % 3) d.y += h + 8;
}

async function assinaturas(
  d: Desenho,
  lista: { img: string | null; nome: string; papel: string }[],
) {
  d.garantir(42);
  const m = d.layout.margem;
  const w = (d.larguraUtil - (lista.length - 1) * 8) / lista.length;
  for (const [k, a] of lista.entries()) {
    const x = m + k * (w + 8);
    if (a.img) {
      const img = await imagemPdf(a.img);
      if (img) {
        const r = Math.min(w / img.w, 22 / img.h);
        try {
          d.pdf.addImage(
            img.data,
            "PNG",
            x + (w - img.w * r) / 2,
            d.y + 24 - img.h * r,
            img.w * r,
            img.h * r,
          );
        } catch {
          /* assinatura ilegível */
        }
      }
    }
    d.pdf.setDrawColor(...COR.grafite);
    d.pdf.setLineWidth(0.3);
    d.pdf.line(x, d.y + 26, x + w, d.y + 26);
    d.fonte(9, "bold");
    d.pdf.text(textoPdf(a.nome || " "), x + w / 2, d.y + 31, { align: "center" });
    d.fonte(8, "normal", COR.suave);
    d.pdf.text(textoPdf(a.papel), x + w / 2, d.y + 35.5, { align: "center" });
  }
  d.y += 42;
}

function identificacao(d: Desenho, p: DadosPdfAt) {
  const c = p.chamado;
  campos(d, [
    ["Unidade / local", p.local],
    ["Aberto em", dataHora(c.aberto_em)],
    [
      "Solicitante",
      `${c.solicitante_nome || "—"} (${ROTULO_RELACAO[c.solicitante_relacao as Relacao]})`,
    ],
    ["Contato", [c.solicitante_telefone, c.solicitante_email].filter(Boolean).join(" · ")],
    ["CPF / CNPJ", c.solicitante_documento],
    [
      "Canal · prioridade",
      `${ROTULO_CANAL[c.canal as Canal]} · ${ROTULO_PRIORIDADE[c.prioridade as Prioridade]}`,
    ],
    ["Sistema", c.sistema_nome],
    [
      "Garantia",
      c.garantia === "dentro"
        ? `Dentro da garantia até ${dataBr(c.garantia_ate)}`
        : c.garantia === "fora"
          ? `Fora da garantia${c.garantia_ate ? ` (venceu em ${dataBr(c.garantia_ate)})` : ""}`
          : "A verificar",
    ],
  ]);
}

export async function gerarPdfAt(tipo: TipoPdfAt, p: DadosPdfAt): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const L = A4_RETRATO;
  const pdf: JsPdf = new jsPDF({ orientation: L.orientacao, unit: "mm", format: "a4" });
  const c = p.chamado;
  const improcedente = c.parecer === "improcedente" || c.status === "improcedente";
  const titulo =
    tipo === "laudo" && improcedente ? "Laudo de vistoria — improcedência" : TITULO_PDF_AT[tipo];
  const cabecalho = await cabecalhoDaEmpresa(pdf, L, {
    empresa: p.empresa,
    linhaEsquerda: `Empreendimento: ${p.empreendimento}`,
    titulo: `${titulo} · ${numeroAt(c.numero)}`,
    subtitulo: `${ROTULO_STATUS_AT[c.status as StatusAt]} · Emitido em ${dataBr(p.emissao)}`,
  });
  const d = new Desenho(pdf, L, cabecalho);

  d.titulo("Identificação do chamado");
  identificacao(d, p);
  d.titulo("Descrição do problema relatado");
  paragrafo(d, c.descricao || "—");

  if (tipo === "abertura") {
    paragrafo(
      d,
      `Recebemos sua solicitação de assistência técnica, registrada sob o número ${numeroAt(c.numero)}. A equipe fará a triagem e entrará em contato para agendar a visita, quando necessária. Guarde este comprovante para acompanhar o atendimento.`,
      9,
    );
    await fotos(
      d,
      p.fotos.filter((f) => f.fase === "antes"),
      "Fotos da abertura",
    );
    await assinaturas(d, [
      {
        img: c.abertura_assinatura,
        nome: c.abertura_nome || c.solicitante_nome,
        papel: "Solicitante",
      },
      { img: null, nome: p.responsavel, papel: "Atendimento" },
    ]);
  }

  if (tipo === "laudo") {
    d.titulo("Vistoria");
    campos(d, [
      ["Vistoriado em", dataHora(c.vistoriado_em)],
      ["Técnico responsável", p.responsavel],
      ["Parecer", c.parecer ? ROTULO_PARECER[c.parecer as Parecer] : "—"],
      ["Causa provável", c.causa ? ROTULO_CAUSA[c.causa as Causa] : "—"],
    ]);
    d.titulo("Análise técnica");
    paragrafo(d, c.parecer_texto || "—");
    if (improcedente) {
      d.titulo("Comunicado de improcedência");
      paragrafo(
        d,
        `Prezado(a) ${c.solicitante_nome || "cliente"}, após a vistoria técnica realizada na unidade ${p.local}, concluímos que a solicitação ${numeroAt(c.numero)} não é procedente para atendimento em garantia, pelos motivos abaixo.`,
      );
      paragrafo(d, c.justificativa || c.parecer_texto || "—");
      paragrafo(
        d,
        "Permanecemos à disposição para esclarecimentos e para orientar sobre o uso e a manutenção previstos no manual do proprietário.",
        9,
      );
    }
    await fotos(
      d,
      p.fotos.filter((f) => f.fase !== "depois"),
      "Registro fotográfico",
    );
    await assinaturas(d, [
      {
        img: c.tecnico_assinatura,
        nome: c.tecnico_nome || p.responsavel,
        papel: "Técnico responsável",
      },
      { img: null, nome: c.solicitante_nome, papel: "Ciente: solicitante" },
    ]);
  }

  if (tipo === "conclusao") {
    d.titulo("Serviço executado");
    campos(d, [
      [
        "Execução",
        c.execucao_por === "empreiteiro"
          ? `Empreiteiro: ${p.empreiteiro || "—"}`
          : "Equipe própria",
      ],
      ["Início · conclusão", `${dataHora(c.execucao_inicio)} · ${dataHora(c.concluido_em)}`],
    ]);
    paragrafo(d, c.solucao || "—");
    const lista = ((c.checklist as unknown as OrderCheck[]) ?? []).filter((i) => i.text?.trim());
    if (lista.length)
      d.tabela(
        [
          {
            titulo: "Item verificado",
            largura: d.larguraUtil - 40,
            valor: (i: OrderCheck) => i.text,
          },
          {
            titulo: "Situação",
            largura: 40,
            valor: (i: OrderCheck) => (i.result ? checkLabel[i.result] : "—"),
          },
        ],
        lista,
        { titulo: "Checklist" },
      );
    await fotos(
      d,
      p.fotos.filter((f) => f.fase === "depois"),
      "Fotos do serviço concluído",
    );
    paragrafo(
      d,
      `Declaro que o serviço referente ao chamado ${numeroAt(c.numero)} foi executado na unidade ${p.local} e que o recebo nesta data${c.aceite_em ? ` (${dataHora(c.aceite_em)})` : ""}.`,
      9,
    );
    await assinaturas(d, [
      {
        img: c.aceite_assinatura,
        nome: c.aceite_nome || c.solicitante_nome,
        papel: "Cliente (aceite)",
      },
      {
        img: c.tecnico_assinatura,
        nome: c.tecnico_nome || p.responsavel,
        papel: "Técnico responsável",
      },
    ]);
  }

  rodapeDasPaginas(pdf, L, `${p.empresa} · ${numeroAt(c.numero)} · ${p.local}`);
  return pdf.output("blob");
}
