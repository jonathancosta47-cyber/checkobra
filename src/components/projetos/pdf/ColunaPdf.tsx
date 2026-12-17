// Coluna de páginas com rolagem: desenha só as páginas perto da área visível, zoom por pinça (dois
// dedos) e Ctrl+roda mantendo o ponto sob os dedos/mouse no lugar, e "ir para a página/ponto".
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PdfDoc } from "@/lib/pdfjs";
import {
  limitarZoom,
  paginasVisiveis,
  pdfParaTela,
  tamanhoNaTela,
  type Pagina,
  type Ponto,
  type Vista,
} from "@/lib/pdf-projetos";
import { PaginaPdf } from "./PaginaPdf";

export const PT_PARA_CSS = 96 / 72; // zoom 100% = tamanho real na tela
const ESPACO = 12;
const MARGEM = 12;

export interface ControleColuna {
  irPara: (pagina: number, ponto?: Ponto) => void;
  caixa: () => HTMLDivElement | null;
}

export const ColunaPdf = forwardRef<
  ControleColuna,
  {
    doc: PdfDoc;
    paginas: Pagina[];
    zoom: number;
    rotacao: number;
    onZoom: (z: number) => void;
    pinca?: boolean; // desliga a pinça enquanto uma ferramenta de desenho está ativa
    onPaginaAtual?: (n: number) => void;
    onRolar?: (el: HTMLDivElement) => void;
    camada?: (numero: number, info: Pagina, vista: Vista) => ReactNode;
    className?: string;
  }
>(function ColunaPdf(
  { doc, paginas, zoom, rotacao, onZoom, pinca = true, onPaginaAtual, onRolar, camada, className },
  ref,
) {
  const caixa = useRef<HTMLDivElement>(null);
  const miolo = useRef<HTMLDivElement>(null);
  const escala = zoom * PT_PARA_CSS;
  const vista = useMemo(() => ({ escala, rotacao }), [escala, rotacao]);
  const tamanhos = useMemo(() => paginas.map((p) => tamanhoNaTela(p, vista)), [paginas, vista]);
  const alturas = useMemo(() => tamanhos.map((t) => t.altura), [tamanhos]);
  const topos = useMemo(() => {
    const t: number[] = [];
    let y = MARGEM;
    for (const h of alturas) {
      t.push(y);
      y += h + ESPACO;
    }
    return t;
  }, [alturas]);
  const [janela, setJanela] = useState({ rolagem: 0, altura: 800 });
  const visiveis = useMemo(
    () =>
      new Set(
        paginasVisiveis(
          alturas,
          ESPACO,
          janela.rolagem - MARGEM,
          janela.altura,
          janela.altura * 0.75,
        ),
      ),
    [alturas, janela],
  );

  // página atual = a que ocupa o meio da tela
  useEffect(() => {
    const meio = janela.rolagem + janela.altura / 2;
    let atual = 0;
    topos.forEach((t, i) => {
      if (t <= meio) atual = i;
    });
    onPaginaAtual?.(atual + 1);
  }, [janela, topos, onPaginaAtual]);

  const quadro = useRef(0);
  const aoRolar = useCallback(() => {
    const el = caixa.current;
    if (!el) return;
    onRolar?.(el);
    cancelAnimationFrame(quadro.current);
    quadro.current = requestAnimationFrame(() =>
      setJanela({ rolagem: el.scrollTop, altura: el.clientHeight }),
    );
  }, [onRolar]);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    setJanela({ rolagem: el.scrollTop, altura: el.clientHeight });
    const ro = new ResizeObserver(() =>
      setJanela({ rolagem: el.scrollTop, altura: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // âncora do zoom: o ponto do conteúdo que estava sob (x, y) da tela continua lá
  const ancora = useRef<{ cx: number; cy: number; sx: number; sy: number; k: number } | null>(null);
  const zoomEm = useCallback(
    (novo: number, sx?: number, sy?: number) => {
      const el = caixa.current;
      const z = limitarZoom(novo);
      if (!el || z === zoom) return;
      const x = sx ?? el.clientWidth / 2;
      const y = sy ?? el.clientHeight / 2;
      ancora.current = { cx: el.scrollLeft + x, cy: el.scrollTop + y, sx: x, sy: y, k: z / zoom };
      onZoom(z);
    },
    [zoom, onZoom],
  );
  // zoom vindo de fora (botões, ajustar): mantém o centro da tela
  const zoomAnterior = useRef(zoom);
  useLayoutEffect(() => {
    const el = caixa.current;
    const antes = zoomAnterior.current;
    zoomAnterior.current = zoom;
    if (!el || antes === zoom) return;
    const meioX = el.clientWidth / 2;
    const meioY = el.clientHeight / 2;
    const a = ancora.current ?? {
      cx: el.scrollLeft + meioX,
      cy: el.scrollTop + meioY,
      sx: meioX,
      sy: meioY,
      k: zoom / antes,
    };
    ancora.current = null;
    el.scrollLeft = a.cx * a.k - a.sx;
    el.scrollTop = a.cy * a.k - a.sy;
  }, [zoom]);

  // Ctrl/⌘ + roda = zoom (o navegador não dá zoom na página inteira)
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const roda = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomEm(zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [zoom, zoomEm]);

  // pinça: escala visual (CSS) durante o gesto; ao soltar, aplica o zoom e redesenha
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<{ d0: number; mx: number; my: number; k: number } | null>(null);
  const [escalaVisual, setEscalaVisual] = useState<{ k: number; ox: number; oy: number } | null>(
    null,
  );
  const dist = () => {
    const [a, b] = [...dedos.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const meio = () => {
    const [a, b] = [...dedos.current.values()];
    const r = caixa.current!.getBoundingClientRect();
    return a && b ? { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } : { x: 0, y: 0 };
  };
  const tocou = (e: React.PointerEvent) => {
    if (!pinca || e.pointerType !== "touch") return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.current.size === 2) {
      const m = meio();
      gesto.current = { d0: dist(), mx: m.x, my: m.y, k: 1 };
    }
  };
  const moveu = (e: React.PointerEvent) => {
    if (!dedos.current.has(e.pointerId)) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesto.current;
    const el = caixa.current;
    if (!g || !el || dedos.current.size !== 2 || !g.d0) return;
    const k = limitarZoom(zoom * (dist() / g.d0)) / zoom;
    g.k = k;
    setEscalaVisual({ k, ox: el.scrollLeft + g.mx, oy: el.scrollTop + g.my });
  };
  const soltou = (e: React.PointerEvent) => {
    dedos.current.delete(e.pointerId);
    const g = gesto.current;
    if (g && dedos.current.size < 2) {
      gesto.current = null;
      setEscalaVisual(null);
      if (Math.abs(g.k - 1) > 0.01) zoomEm(zoom * g.k, g.mx, g.my);
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      caixa: () => caixa.current,
      irPara: (pagina, ponto) => {
        const el = caixa.current;
        const i = Math.min(Math.max(1, pagina), paginas.length) - 1;
        if (!el || !paginas[i]) return;
        let y = topos[i]! - MARGEM;
        let x = el.scrollLeft;
        if (ponto) {
          const [px, py] = pdfParaTela(ponto, paginas[i], vista);
          const larguraTotal = Math.max(...tamanhos.map((t) => t.largura)) + 2 * MARGEM;
          const esquerda = (Math.max(larguraTotal, el.clientWidth) - tamanhos[i]!.largura) / 2;
          y = topos[i]! + py - el.clientHeight / 3;
          x = esquerda + px - el.clientWidth / 2;
        }
        el.scrollTo({ top: Math.max(0, y), left: Math.max(0, x), behavior: "smooth" });
      },
    }),
    [paginas, topos, tamanhos, vista],
  );

  const larguraMax = Math.max(0, ...tamanhos.map((t) => t.largura));
  return (
    <div
      ref={caixa}
      className={`overflow-auto bg-obra-coluna ${className ?? ""}`}
      style={{ touchAction: pinca ? "pan-x pan-y" : "auto", overscrollBehavior: "contain" }}
      onScroll={aoRolar}
      onPointerDown={tocou}
      onPointerMove={moveu}
      onPointerUp={soltou}
      onPointerCancel={soltou}
    >
      <div
        ref={miolo}
        style={{
          width: larguraMax + 2 * MARGEM,
          minWidth: "100%",
          padding: MARGEM,
          transformOrigin: escalaVisual ? `${escalaVisual.ox}px ${escalaVisual.oy}px` : undefined,
          transform: escalaVisual ? `scale(${escalaVisual.k})` : undefined,
        }}
      >
        {paginas.map((info, i) => (
          <div key={i} style={{ marginBottom: i < paginas.length - 1 ? ESPACO : 0 }}>
            <PaginaPdf
              doc={doc}
              numero={i + 1}
              info={info}
              escala={escala}
              rotacao={rotacao}
              visivel={visiveis.has(i)}
            >
              {visiveis.has(i) && camada?.(i + 1, info, vista)}
            </PaginaPdf>
          </div>
        ))}
      </div>
    </div>
  );
});
