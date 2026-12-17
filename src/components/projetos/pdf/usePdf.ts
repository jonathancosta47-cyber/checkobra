// Abre o PDF (pdf.js) e lê o tamanho/rotação de todas as páginas (sem desenhar nenhuma).
import { useEffect, useState } from "react";
import { abrirPdf, type PdfDoc } from "@/lib/pdfjs";
import type { Pagina } from "@/lib/pdf-projetos";

export type EstadoPdf =
  | { fase: "carregando"; progresso: number }
  | { fase: "erro"; mensagem: string }
  | { fase: "pronto"; doc: PdfDoc; paginas: Pagina[] };

export function usePdf(url: string | null): EstadoPdf {
  const [estado, setEstado] = useState<EstadoPdf>({ fase: "carregando", progresso: 0 });
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    let doc: PdfDoc | null = null;
    setEstado({ fase: "carregando", progresso: 0 });
    abrirPdf({ url })
      .then(async (d) => {
        doc = d;
        const paginas: Pagina[] = [];
        for (let i = 1; i <= d.numPages; i += 20) {
          const nums = Array.from({ length: Math.min(20, d.numPages - i + 1) }, (_, k) => i + k);
          const lote = await Promise.all(nums.map((n) => d.getPage(n)));
          for (const p of lote)
            paginas.push({ viewBox: p.view as Pagina["viewBox"], rotacao: p.rotate });
          if (!vivo) return;
          setEstado({ fase: "carregando", progresso: paginas.length / d.numPages });
        }
        if (vivo) setEstado({ fase: "pronto", doc: d, paginas });
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const nome = (e as { name?: string }).name;
        setEstado({
          fase: "erro",
          mensagem:
            nome === "PasswordException"
              ? "O PDF é protegido por senha."
              : nome === "InvalidPDFException"
                ? "O arquivo não é um PDF válido."
                : "Não foi possível abrir o PDF. Verifique a internet e tente de novo.",
        });
      });
    return () => {
      vivo = false;
      void doc?.destroy();
    };
  }, [url]);
  return estado;
}
