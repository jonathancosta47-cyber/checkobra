// Carrega o pdf.js (pdfjs-dist, Apache-2.0) só no navegador e só quando precisa. Usa a versão
// "legacy" (compatível com celulares mais antigos da obra) e o worker servido pelo Vite (?url).
import type * as PdfJs from "pdfjs-dist";

export type PdfDoc = PdfJs.PDFDocumentProxy;
export type PdfPage = PdfJs.PDFPageProxy;

let carregando: Promise<typeof PdfJs> | null = null;

export function carregarPdfJs(): Promise<typeof PdfJs> {
  if (typeof window === "undefined") return Promise.reject(new Error("Só no navegador."));
  carregando ??= Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs") as Promise<typeof PdfJs>,
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = (worker as { default: string }).default;
    return pdfjs;
  });
  return carregando;
}

// Abre um PDF por URL (com leitura por partes quando o servidor aceita Range) ou por bytes.
// Os bytes passados são transferidos ao worker (o ArrayBuffer fica vazio depois).
export async function abrirPdf(
  fonte: { url: string } | { dados: ArrayBuffer },
  onProgresso?: (recebido: number, total: number) => void,
): Promise<PdfDoc> {
  const pdfjs = await carregarPdfJs();
  const tarefa = pdfjs.getDocument({
    ...("url" in fonte ? { url: fonte.url } : { data: new Uint8Array(fonte.dados) }),
    // pranchas grandes: pede pedaços de 1 MB e não baixa o resto em segundo plano
    rangeChunkSize: 1 << 20,
    disableAutoFetch: true,
  });
  if (onProgresso)
    tarefa.onProgress = (p: { loaded: number; total: number }) => onProgresso(p.loaded, p.total);
  return tarefa.promise;
}

// Miniatura da 1ª página (JPEG) e o número de páginas, feitos no aparelho antes do envio.
export async function miniaturaDoPdf(arquivo: Blob, largura = 320) {
  const doc = await abrirPdf({ dados: await arquivo.arrayBuffer() });
  try {
    const pag = await doc.getPage(1);
    const base = pag.getViewport({ scale: 1 });
    const viewport = pag.getViewport({ scale: largura / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await pag.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
    return { miniatura: blob, paginas: doc.numPages };
  } finally {
    void doc.destroy();
  }
}
