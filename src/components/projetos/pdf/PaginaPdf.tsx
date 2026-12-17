// Uma página do PDF num canvas: só desenha quando está visível, com resolução conforme o zoom e a
// densidade da tela (até o limite de pixels), e libera a memória quando sai da tela.
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import type { PdfDoc } from "@/lib/pdfjs";
import { escalaDoCanvas, normalizarRotacao, tamanhoNaTela, type Pagina } from "@/lib/pdf-projetos";

// Fila de desenho: no máximo 2 páginas por vez, na ordem em que ficaram visíveis (a de cima
// primeiro). Sem a fila, 4 ou 5 pranchas pesadas disputam o worker e nenhuma aparece logo.
const MAX_SIMULTANEOS = 2;
let emAndamento = 0;
const esperando: (() => void)[] = [];
function vez(): Promise<() => void> {
  return new Promise((ok) => {
    const entrar = () => {
      emAndamento++;
      let liberado = false;
      ok(() => {
        if (liberado) return;
        liberado = true;
        emAndamento--;
        esperando.shift()?.();
      });
    };
    if (emAndamento < MAX_SIMULTANEOS) entrar();
    else esperando.push(entrar);
  });
}

// getPage pode falhar na hora (não só na promessa) se o documento já foi fechado ao trocar de PDF.
const pegarPagina = (doc: PdfDoc, n: number) => Promise.resolve().then(() => doc.getPage(n));

export const PaginaPdf = memo(function PaginaPdf({
  doc,
  numero,
  info,
  escala,
  rotacao,
  visivel,
  maxPixels,
  children,
}: {
  doc: PdfDoc;
  numero: number;
  info: Pagina;
  escala: number;
  rotacao: number;
  visivel: boolean;
  maxPixels?: number;
  children?: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [desenhando, setDesenhando] = useState(false);
  const [temImagem, setTemImagem] = useState(false);
  const { largura, altura } = tamanhoNaTela(info, { escala, rotacao });

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (!visivel) {
      // fora da tela: devolve a memória do canvas
      c.width = 0;
      c.height = 0;
      setTemImagem(false);
      return;
    }
    let cancelado = false;
    setDesenhando(true);
    let tarefa: { cancel(): void; promise: Promise<void> } | null = null;
    let liberar: (() => void) | null = null;
    void vez()
      .then((l) => {
        liberar = l;
        if (cancelado) {
          l();
          return null;
        }
        return pegarPagina(doc, numero);
      })
      .then((p) => {
        if (!p || cancelado) {
          liberar?.();
          return;
        }
        const viewport = p.getViewport({
          scale: escala,
          rotation: normalizarRotacao(info.rotacao + rotacao),
        });
        const ratio = escalaDoCanvas(
          viewport.width,
          viewport.height,
          window.devicePixelRatio || 1,
          maxPixels,
        );
        // desenha fora da tela e só então troca (sem piscar branco ao mudar o zoom)
        const fora = document.createElement("canvas");
        fora.width = Math.max(1, Math.floor(viewport.width * ratio));
        fora.height = Math.max(1, Math.floor(viewport.height * ratio));
        tarefa = p.render({
          canvas: fora,
          viewport,
          ...(ratio !== 1 ? { transform: [ratio, 0, 0, ratio, 0, 0] } : {}),
        });
        tarefa.promise
          .then(() => {
            if (cancelado || !canvas.current) return;
            const alvo = canvas.current;
            alvo.width = fora.width;
            alvo.height = fora.height;
            alvo.getContext("2d")?.drawImage(fora, 0, 0);
            fora.width = 0;
            fora.height = 0;
            setTemImagem(true);
            setDesenhando(false);
          })
          .catch(() => {
            // cancelado ao rolar/mudar o zoom: devolve a memória do canvas de trabalho
            fora.width = 0;
            fora.height = 0;
          })
          .finally(() => liberar?.());
      })
      .catch(() => liberar?.());
    return () => {
      cancelado = true;
      tarefa?.cancel();
    };
  }, [doc, numero, info.rotacao, escala, rotacao, visivel, maxPixels]);

  useEffect(
    () => () => {
      // ao desmontar: libera os recursos da página no pdf.js
      void pegarPagina(doc, numero)
        .then((p) => p.cleanup())
        .catch(() => {});
    },
    [doc, numero],
  );

  return (
    <div
      className="relative mx-auto bg-white shadow-obra"
      style={{ width: largura, height: altura }}
      data-pagina={numero}
    >
      <canvas
        ref={canvas}
        width={0}
        height={0}
        className="absolute inset-0 h-full w-full"
        aria-label={`Página ${numero}`}
        aria-busy={visivel && desenhando}
        role="img"
      />
      {(!visivel || !temImagem) && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-obra-texto-suave">
          {visivel ? `Desenhando a página ${numero}…` : `Página ${numero}`}
        </span>
      )}
      {visivel && desenhando && temImagem && (
        <span className="absolute left-2 top-2 z-10 rounded-full bg-obra-marca px-2 py-0.5 text-xs font-bold text-obra-dourado-claro">
          Desenhando…
        </span>
      )}
      {children}
    </div>
  );
});
