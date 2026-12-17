// Miniaturas das páginas na lateral: cada uma só é desenhada quando aparece na lista.
import { memo, useEffect, useRef, useState } from "react";
import type { PdfDoc } from "@/lib/pdfjs";
import { tamanhoNaTela, type Pagina } from "@/lib/pdf-projetos";
import { PaginaPdf } from "./PaginaPdf";

const LARGURA = 112;

export function Miniaturas({
  doc,
  paginas,
  rotacao,
  atual,
  comMarcacao,
  onIr,
}: {
  doc: PdfDoc;
  paginas: Pagina[];
  rotacao: number;
  atual: number;
  comMarcacao: Set<number>;
  onIr: (n: number) => void;
}) {
  const lista = useRef<HTMLOListElement>(null);
  useEffect(() => {
    lista.current
      ?.querySelector(`[data-mini="${atual}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [atual]);
  return (
    <ol ref={lista} className="space-y-3 overflow-y-auto bg-obra-coluna p-3" aria-label="Páginas">
      {paginas.map((info, i) => (
        <Mini
          key={i}
          doc={doc}
          numero={i + 1}
          info={info}
          rotacao={rotacao}
          ativa={atual === i + 1}
          marcada={comMarcacao.has(i + 1)}
          onIr={onIr}
        />
      ))}
    </ol>
  );
}

const Mini = memo(function Mini({
  doc,
  numero,
  info,
  rotacao,
  ativa,
  marcada,
  onIr,
}: {
  doc: PdfDoc;
  numero: number;
  info: Pagina;
  rotacao: number;
  ativa: boolean;
  marcada: boolean;
  onIr: (n: number) => void;
}) {
  const el = useRef<HTMLLIElement>(null);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const alvo = el.current;
    if (!alvo) return;
    const io = new IntersectionObserver(([e]) => setVisivel(!!e?.isIntersecting), {
      rootMargin: "200px",
    });
    io.observe(alvo);
    return () => io.disconnect();
  }, []);
  const escala = LARGURA / tamanhoNaTela(info, { escala: 1, rotacao }).largura;
  return (
    <li ref={el} data-mini={numero}>
      <button
        type="button"
        onClick={() => onIr(numero)}
        aria-current={ativa ? "page" : undefined}
        aria-label={`Ir para a página ${numero}${marcada ? " (tem marcações)" : ""}`}
        className={`block w-full rounded-lg p-1 text-center transition ${
          ativa ? "bg-obra-marca ring-2 ring-obra-destaque" : "hover:bg-obra-borda"
        }`}
      >
        <PaginaPdf
          doc={doc}
          numero={numero}
          info={info}
          escala={escala}
          rotacao={rotacao}
          visivel={visivel}
          maxPixels={400_000}
        />
        <span
          className={`mt-1 flex items-center justify-center gap-1 text-xs font-bold ${
            ativa ? "text-obra-dourado-claro" : "text-obra-texto-suave"
          }`}
        >
          {numero}
          {marcada && (
            <span className="h-2 w-2 rounded-full bg-obra-acao" aria-hidden title="Tem marcações" />
          )}
        </span>
      </button>
    </li>
  );
});
