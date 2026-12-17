// Barra e texto do carregamento do PDF: "Baixando o PDF… 45% (9 MB de 20 MB)".
import { textoCarregamento } from "@/lib/pdf-projetos";
import type { EstadoPdf } from "./usePdf";

export function ProgressoPdf({
  estado,
  className = "",
}: {
  estado: EstadoPdf;
  className?: string;
}) {
  if (estado.fase === "erro") return null;
  const c =
    estado.fase === "carregando"
      ? estado
      : { etapa: "paginas" as const, progresso: 1, recebido: undefined, total: undefined };
  // sem o tamanho do arquivo não há como saber a %: a barra fica parada no começo
  const pct = Math.round(Math.min(1, Math.max(0, c.progresso)) * 100);
  const texto = textoCarregamento(c.etapa, c.progresso, c.recebido, c.total);
  return (
    <div
      role="status"
      className={`space-y-2 text-center text-sm text-obra-texto-suave ${className}`}
    >
      <p>{texto}</p>
      <div
        className="h-2 overflow-hidden rounded-full bg-obra-destaque-fundo"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Carregamento do PDF"
      >
        <div
          className="h-full rounded-full bg-obra-destaque-forte transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
