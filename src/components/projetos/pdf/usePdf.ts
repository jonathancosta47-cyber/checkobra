// Abre o PDF (pdf.js) e lê o tamanho/rotação de todas as páginas (sem desenhar nenhuma).
// Se o arquivo já está no aparelho, abre dali; senão baixa inteiro mostrando a % e guarda no
// aparelho. Arquivos grandes demais para baixar de uma vez são lidos por partes pelo pdf.js.
import { useEffect, useState } from "react";
import { abrirPdf, type PdfDoc } from "@/lib/pdfjs";
import { baixarComProgresso, guardarNoAparelho, lerDoAparelho } from "@/lib/pdf-cache";
import type { EtapaCarregamento, Pagina } from "@/lib/pdf-projetos";

export type EstadoPdf =
  | {
      fase: "carregando";
      etapa: EtapaCarregamento;
      progresso: number;
      recebido?: number;
      total?: number;
    }
  | { fase: "erro"; mensagem: string }
  | { fase: "pronto"; doc: PdfDoc; paginas: Pagina[] };

const INICIO: EstadoPdf = { fase: "carregando", etapa: "baixando", progresso: 0 };

// url: endereço assinado do arquivo; chave: caminho no Storage (guarda o PDF no aparelho).
export function usePdf(url: string | null, chave?: string | null): EstadoPdf {
  const [estado, setEstado] = useState<EstadoPdf>(INICIO);
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    let doc: PdfDoc | null = null;
    const parar = new AbortController();
    let ultimoPct = -1;
    const baixando = (recebido: number, total: number) => {
      const progresso = total ? Math.min(1, recebido / total) : 0;
      const pct = Math.round(progresso * 100);
      // um aviso por ponto percentual (ou a cada ~1 MB quando o tamanho não vem)
      const marco = total ? pct : Math.floor(recebido / (1 << 20));
      if (!vivo || marco === ultimoPct) return;
      ultimoPct = marco;
      setEstado({ fase: "carregando", etapa: "baixando", progresso, recebido, total });
    };

    const abrir = async (): Promise<PdfDoc> => {
      if (chave) {
        setEstado({ fase: "carregando", etapa: "aparelho", progresso: 0 });
        const guardado = await lerDoAparelho(chave);
        if (guardado) return abrirPdf({ dados: guardado });
      }
      if (!vivo) throw new DOMException("cancelado", "AbortError");
      setEstado(INICIO);
      let dados: ArrayBuffer | null;
      try {
        dados = await baixarComProgresso(url, baixando, parar.signal);
      } catch (e) {
        if ((e as { name?: string }).name === "AbortError") throw e;
        dados = null; // falhou o download direto: o pdf.js tenta sozinho (por partes)
      }
      if (!dados) return abrirPdf({ url }, baixando);
      // cópia para o aparelho antes: o pdf.js esvazia o ArrayBuffer ao mandá-lo ao worker
      if (chave) void guardarNoAparelho(chave, new Blob([dados], { type: "application/pdf" }));
      return abrirPdf({ dados });
    };

    abrir()
      .then(async (d) => {
        doc = d;
        if (!vivo) {
          void d.destroy(); // fechou a tela enquanto abria
          return;
        }
        setEstado({ fase: "carregando", etapa: "paginas", progresso: 0 });
        const paginas: Pagina[] = [];
        for (let i = 1; i <= d.numPages; i += 20) {
          const nums = Array.from({ length: Math.min(20, d.numPages - i + 1) }, (_, k) => i + k);
          const lote = await Promise.all(nums.map((n) => d.getPage(n)));
          for (const p of lote)
            paginas.push({ viewBox: p.view as Pagina["viewBox"], rotacao: p.rotate });
          if (!vivo) return;
          setEstado({
            fase: "carregando",
            etapa: "paginas",
            progresso: paginas.length / d.numPages,
          });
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
      parar.abort();
      void doc?.destroy();
    };
  }, [url, chave]);
  return estado;
}
