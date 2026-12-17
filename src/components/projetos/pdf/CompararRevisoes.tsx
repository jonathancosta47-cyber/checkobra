// Comparar duas revisões do mesmo documento: lado a lado (zoom e rolagem sincronizados) ou
// sobrepostas com a diferença em cores (verde = só na revisão mais nova, bordô = só na mais antiga).
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ZoomIn, ZoomOut } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import type { PdfDoc } from "@/lib/pdfjs";
import {
  compararRevisoes,
  diferencaDePixels,
  escalaDoCanvas,
  proximoZoom,
  rolagemProporcional,
  zoomParaCaber,
} from "@/lib/pdf-projetos";
import { urlAssinada } from "@/lib/pdf-projetos-store";
import type { RevisaoRow } from "@/lib/projetos-store";
import { ColunaPdf, PT_PARA_CSS, type ControleColuna } from "./ColunaPdf";
import { usePdf, type EstadoPdf } from "./usePdf";
import { ProgressoPdf } from "./ProgressoPdf";

const ALTURA = "calc(100dvh - var(--obra-nav-altura) - env(safe-area-inset-bottom) - 7.5rem)";
const botao =
  "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-obra-sobre-verde hover:bg-obra-verde-claro";

export function CompararRevisoes({
  a,
  b,
  revisoes,
  onTrocar,
}: {
  a: RevisaoRow;
  b: RevisaoRow | null;
  revisoes: RevisaoRow[];
  onTrocar: (id: string | null) => void;
}) {
  // a mais antiga à esquerda
  const [antiga, nova] = b && compararRevisoes(b.revisao, a.revisao) > 0 ? [a, b] : [b, a];
  const [urls, setUrls] = useState<{ antiga: string; nova: string } | null>(null);
  const [erro, setErro] = useState("");
  const [modo, setModo] = useState<"lado" | "sobrepor">("lado");
  const [zoom, setZoom] = useState(0.5);
  useEffect(() => {
    if (!antiga?.arquivo_path || !nova.arquivo_path) return;
    Promise.all([urlAssinada(antiga.arquivo_path), urlAssinada(nova.arquivo_path)])
      .then(([x, y]) => setUrls({ antiga: x, nova: y }))
      .catch(() => setErro("Não foi possível abrir os arquivos."));
  }, [antiga?.arquivo_path, nova.arquivo_path]);
  const docA = usePdf(urls?.antiga ?? null, antiga?.arquivo_path);
  const docB = usePdf(urls?.nova ?? null, nova.arquivo_path);

  return (
    <div className="relative z-10 -mt-7 space-y-3">
      <div
        className="flex flex-col overflow-hidden rounded-obra bg-obra-superficie shadow-obra"
        style={{ height: ALTURA, minHeight: 420 }}
      >
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b-4 border-obra-destaque bg-obra-marca px-2 py-1.5 text-obra-sobre-verde"
          role="toolbar"
          aria-label="Comparar revisões"
        >
          <Link
            to="/projetos/documentos/$id"
            params={{ id: a.id }}
            className={botao}
            aria-label="Voltar ao documento"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Link>
          <p className="min-w-0 break-words text-sm font-extrabold [overflow-wrap:anywhere]">
            Comparar {a.codigo}
          </p>
          <label className="flex items-center gap-1 text-sm">
            <span className="text-obra-dourado-claro">com</span>
            <select
              className="h-9 rounded-lg bg-white/10 px-2 font-bold text-white [&>option]:text-obra-texto"
              value={b?.id ?? ""}
              onChange={(e) => onTrocar(e.target.value || null)}
            >
              {revisoes
                .filter((x) => x.id !== a.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.revisao}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className={botao}
            aria-label="Diminuir zoom"
            onClick={() => setZoom((z) => proximoZoom(z, -1))}
          >
            <ZoomOut className="h-5 w-5" aria-hidden />
          </button>
          <span className="w-12 text-center text-sm font-bold tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className={botao}
            aria-label="Aumentar zoom"
            onClick={() => setZoom((z) => proximoZoom(z, 1))}
          >
            <ZoomIn className="h-5 w-5" aria-hidden />
          </button>
          <div className="ml-auto rounded-full bg-white/10 p-0.5">
            <Pilulas
              label="Modo de comparação"
              opcoes={[
                { v: "lado" as const, l: "Lado a lado" },
                { v: "sobrepor" as const, l: "Sobreposição" },
              ]}
              valor={modo}
              onChange={setModo}
            />
          </div>
        </div>
        {!b || !antiga ? (
          <p className="m-4 text-obra-texto-suave">Este documento tem só uma revisão com PDF.</p>
        ) : erro ? (
          <p role="alert" className="obra-alerta-erro m-4">
            {erro}
          </p>
        ) : modo === "lado" ? (
          <LadoALado
            docA={docA}
            docB={docB}
            rotulos={[antiga.revisao, nova.revisao]}
            zoom={zoom}
            onZoom={setZoom}
          />
        ) : (
          <Sobreposicao
            docA={docA}
            docB={docB}
            rotulos={[antiga.revisao, nova.revisao]}
            zoom={zoom}
          />
        )}
      </div>
    </div>
  );
}

function LadoALado({
  docA,
  docB,
  rotulos,
  zoom,
  onZoom,
}: {
  docA: EstadoPdf;
  docB: EstadoPdf;
  rotulos: [string, string];
  zoom: number;
  onZoom: (z: number) => void;
}) {
  const colA = useRef<ControleColuna>(null);
  const colB = useRef<ControleColuna>(null);
  const seguindo = useRef<"a" | "b" | null>(null);
  // ajusta o zoom à largura de cada coluna antes do 1º desenho
  const grade = useRef<HTMLDivElement>(null);
  const [iniciado, setIniciado] = useState(false);
  useEffect(() => {
    if (iniciado || docA.fase !== "pronto" || !grade.current) return;
    const largura = grade.current.clientWidth / 2;
    onZoom(
      zoomParaCaber(
        docA.paginas[0]!,
        0,
        { largura, altura: grade.current.clientHeight },
        "largura",
        32,
      ) / PT_PARA_CSS,
    );
    setIniciado(true);
  }, [docA, iniciado, onZoom]);
  // rolagem sincronizada (a coluna que o usuário mexe manda; a outra segue)
  const sincronizar = (de: "a" | "b") => (el: HTMLDivElement) => {
    if (seguindo.current === de) {
      seguindo.current = null;
      return;
    }
    const outra = (de === "a" ? colB : colA).current?.caixa();
    if (!outra) return;
    seguindo.current = de === "a" ? "b" : "a";
    outra.scrollTop = rolagemProporcional(
      el.scrollTop,
      el.scrollHeight,
      el.clientHeight,
      outra.scrollHeight,
      outra.clientHeight,
    );
    outra.scrollLeft = el.scrollLeft;
  };
  const coluna = (d: EstadoPdf, lado: "a" | "b") =>
    d.fase === "pronto" && iniciado ? (
      <ColunaPdf
        ref={lado === "a" ? colA : colB}
        doc={d.doc}
        paginas={d.paginas}
        zoom={zoom}
        rotacao={0}
        onZoom={onZoom}
        onRolar={sincronizar(lado)}
        className="absolute inset-0"
      />
    ) : d.fase === "erro" ? (
      <p role="alert" className="p-4 text-sm text-obra-texto-suave">
        {d.mensagem}
      </p>
    ) : (
      <ProgressoPdf estado={d} className="p-4" />
    );
  return (
    <div ref={grade} className="grid min-h-0 flex-1 grid-cols-2 divide-x-4 divide-obra-destaque">
      {([docA, docB] as const).map((d, i) => (
        <div key={i} className="relative min-h-0">
          <span
            className={`absolute left-2 top-2 z-10 rounded-full px-3 py-1 text-xs font-extrabold text-white shadow ${i ? "bg-obra-ok" : "bg-obra-acao"}`}
          >
            {rotulos[i]} {i ? "(mais nova)" : "(anterior)"}
          </span>
          {coluna(d, i ? "b" : "a")}
        </div>
      ))}
    </div>
  );
}

function Sobreposicao({
  docA,
  docB,
  rotulos,
  zoom,
}: {
  docA: EstadoPdf;
  docB: EstadoPdf;
  rotulos: [string, string];
  zoom: number;
}) {
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState<"" | "gerando" | "pronto" | "erro">("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const total = Math.min(
    docA.fase === "pronto" ? docA.paginas.length : 0,
    docB.fase === "pronto" ? docB.paginas.length : 0,
  );
  useEffect(() => {
    if (docA.fase !== "pronto" || docB.fase !== "pronto") return;
    let vivo = true;
    setEstado("gerando");
    const desenhar = async (doc: PdfDoc, n: number, escala: number, w: number, h: number) => {
      const p = await doc.getPage(n);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      await p.render({ canvas: c, viewport: p.getViewport({ scale: escala }), background: "#fff" })
        .promise;
      return ctx.getImageData(0, 0, w, h).data;
    };
    (async () => {
      const [pa, pb] = await Promise.all([docA.doc.getPage(pagina), docB.doc.getPage(pagina)]);
      const va = pa.getViewport({ scale: 1 });
      const vb = pb.getViewport({ scale: 1 });
      const wPt = Math.max(va.width, vb.width);
      const hPt = Math.max(va.height, vb.height);
      // resolução: segue o zoom, até 8 M pixels (a diferença percorre todos os pixels)
      const css = zoom * PT_PARA_CSS;
      const e = css * escalaDoCanvas(wPt * css, hPt * css, window.devicePixelRatio || 1, 8_000_000);
      const w = Math.ceil(wPt * e);
      const h = Math.ceil(hPt * e);
      const [da, db] = await Promise.all([
        desenhar(docA.doc, pagina, e, w, h),
        desenhar(docB.doc, pagina, e, w, h),
      ]);
      if (!vivo || !canvas.current) return;
      const c = canvas.current;
      c.width = w;
      c.height = h;
      c.style.width = `${wPt * css}px`;
      c.style.height = `${hPt * css}px`;
      c.getContext("2d")!.putImageData(new ImageData(diferencaDePixels(da, db), w, h), 0, 0);
      setEstado("pronto");
    })().catch(() => vivo && setEstado("erro"));
    return () => {
      vivo = false;
    };
  }, [docA, docB, pagina, zoom]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-obra-borda bg-obra-fundo px-3 py-2 text-sm">
        <label className="flex items-center gap-1 font-bold text-obra-texto">
          Página
          <select
            className="field min-h-10 w-20 py-1"
            value={pagina}
            onChange={(e) => setPagina(Number(e.target.value))}
          >
            {Array.from({ length: total }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <span className="flex items-center gap-1">
          <i className="inline-block h-3 w-5 rounded-sm bg-obra-ok" aria-hidden /> Só na{" "}
          {rotulos[1]} (novo)
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-3 w-5 rounded-sm bg-obra-acao" aria-hidden /> Só na{" "}
          {rotulos[0]} (removido)
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-3 w-5 rounded-sm bg-obra-neutro" aria-hidden /> Igual nas
          duas
        </span>
        <span className="text-obra-texto-suave" aria-live="polite">
          {estado === "gerando"
            ? "Calculando a diferença…"
            : estado === "erro"
              ? "Não foi possível comparar esta página."
              : ""}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-obra-coluna p-3">
        <canvas
          ref={canvas}
          className="mx-auto block bg-white shadow-obra"
          role="img"
          aria-label={`Diferença entre ${rotulos[0]} e ${rotulos[1]}, página ${pagina}`}
        />
      </div>
    </div>
  );
}
