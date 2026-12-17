// Camada SVG sobre a página: desenha as marcações (guardadas em coordenadas do PDF, então não saem
// do lugar com zoom ou rotação), os resultados da busca e o traço em andamento da ferramenta.
import { useRef, useState, type PointerEvent as PE } from "react";
import {
  caixaDosPontos,
  caminhoNuvem,
  pdfParaTela,
  pontaDaSeta,
  raioNuvem,
  simplificarTraco,
  telaParaPdf,
  type MarcacaoBase,
  type Pagina,
  type Ponto,
  formatarMetros,
  medir,
  type Ferramenta,
  type Medida,
  type TipoMarcacao,
  type Vista,
} from "@/lib/pdf-projetos";

export interface Destaque {
  pagina: number;
  de: Ponto; // PDF
  ate: Ponto;
}

export function CamadaMarcacoes({
  info,
  vista,
  marcacoes,
  numeros,
  selecionada,
  onSelecionar,
  ferramenta,
  cor,
  onDesenhado,
  destaques,
  destaqueAtual,
  medidas = [],
  metrosPorPonto = null,
}: {
  info: Pagina;
  vista: Vista;
  marcacoes: MarcacaoBase[];
  numeros: Record<string, number>;
  selecionada: string | null;
  onSelecionar: (id: string | null) => void;
  ferramenta: Ferramenta | null;
  cor: string;
  onDesenhado: (tipo: Ferramenta, pontos: Ponto[]) => void;
  destaques: Destaque[];
  destaqueAtual: Destaque | null;
  medidas?: Medida[];
  metrosPorPonto?: number | null;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [traco, setTraco] = useState<Ponto[] | null>(null); // em pontos de TELA durante o gesto
  const tela = (p: Ponto) => pdfParaTela(p, info, vista);
  const local = (e: PE): Ponto => {
    const r = svg.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const esp = Math.max(1.5, 1.6 * vista.escala);

  const inicio = (e: PE<SVGSVGElement>) => {
    if (!ferramenta) {
      if (e.target === svg.current) onSelecionar(null);
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    const p = local(e);
    if (ferramenta === "texto") {
      onDesenhado("texto", [telaParaPdf(p, info, vista)]);
      return;
    }
    svg.current!.setPointerCapture(e.pointerId);
    setTraco([p, p]);
  };
  const mover = (e: PE<SVGSVGElement>) => {
    if (!traco || !ferramenta) return;
    const p = local(e);
    setTraco((t) => (t ? (ferramenta === "caneta" ? [...t, p] : [t[0]!, p]) : t));
  };
  const fim = () => {
    if (!traco || !ferramenta) return;
    const pts = ferramenta === "caneta" ? simplificarTraco(traco, 2) : traco;
    setTraco(null);
    onDesenhado(
      ferramenta,
      pts.map((p) => telaParaPdf(p, info, vista)),
    );
  };

  return (
    <svg
      ref={svg}
      className="absolute inset-0 h-full w-full"
      style={{
        touchAction: ferramenta ? "none" : "auto",
        cursor: ferramenta ? "crosshair" : "default",
      }}
      onPointerDown={inicio}
      onPointerMove={mover}
      onPointerUp={fim}
      onPointerCancel={() => setTraco(null)}
    >
      {destaques.map((d, i) => {
        const [a, b] = [tela(d.de), tela(d.ate)];
        const atual = destaqueAtual === d;
        return (
          <rect
            key={i}
            x={Math.min(a[0], b[0]) - 1}
            y={Math.min(a[1], b[1]) - 1}
            width={Math.abs(b[0] - a[0]) + 2}
            height={Math.abs(b[1] - a[1]) + 2}
            fill="var(--obra-dourado)"
            fillOpacity={atual ? 0.55 : 0.3}
            stroke={atual ? "var(--obra-bordo)" : "none"}
            strokeWidth={2}
            pointerEvents="none"
          />
        );
      })}
      {marcacoes.map((m) => (
        <Forma
          key={m.id}
          m={m}
          tela={tela}
          escala={vista.escala}
          esp={esp}
          numero={numeros[m.id]}
          selecionada={selecionada === m.id}
          onClick={
            ferramenta
              ? undefined
              : (e) => {
                  e.stopPropagation();
                  onSelecionar(m.id);
                }
          }
        />
      ))}
      {medidas.map((m) => (
        <Regua
          key={m.id}
          a={tela(m.a)}
          b={tela(m.b)}
          rotulo={metrosPorPonto ? formatarMetros(medir(m.a, m.b, metrosPorPonto)) : "sem escala"}
        />
      ))}
      {traco && (ferramenta === "medir" || ferramenta === "calibrar") && (
        <Regua
          a={traco[0]!}
          b={traco.at(-1)!}
          rotulo={
            ferramenta === "calibrar"
              ? "cota conhecida"
              : metrosPorPonto
                ? formatarMetros(
                    medir(
                      telaParaPdf(traco[0]!, info, vista),
                      telaParaPdf(traco.at(-1)!, info, vista),
                      metrosPorPonto,
                    ),
                  )
                : "sem escala"
          }
        />
      )}
      {traco && ferramenta && ferramenta !== "medir" && ferramenta !== "calibrar" && (
        <Previa tipo={ferramenta} pts={traco} cor={cor} esp={esp} escala={vista.escala} />
      )}
    </svg>
  );
}

// Linha de medida: traço com marcas nas pontas e o valor no meio (fundo branco para ler sobre a
// prancha). Não é gravada: some ao fechar o documento.
function Regua({ a, b, rotulo }: { a: Ponto; b: Ponto; rotulo: string }) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const [nx, ny] = [-Math.sin(ang) * 7, Math.cos(ang) * 7];
  const meio: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const largura = rotulo.length * 7 + 12;
  return (
    <g pointerEvents="none">
      <line
        x1={a[0]}
        y1={a[1]}
        x2={b[0]}
        y2={b[1]}
        stroke="var(--obra-info)"
        strokeWidth={2}
        strokeDasharray="6 3"
      />
      {[a, b].map((p, i) => (
        <line
          key={i}
          x1={p[0] - nx}
          y1={p[1] - ny}
          x2={p[0] + nx}
          y2={p[1] + ny}
          stroke="var(--obra-info)"
          strokeWidth={2}
        />
      ))}
      <rect
        x={meio[0] - largura / 2}
        y={meio[1] - 11}
        width={largura}
        height={20}
        rx={6}
        fill="white"
        stroke="var(--obra-info)"
      />
      <text
        x={meio[0]}
        y={meio[1] + 4}
        textAnchor="middle"
        fontSize={12}
        fontWeight={800}
        fill="var(--obra-info)"
      >
        {rotulo}
      </text>
    </g>
  );
}

function Previa({
  tipo,
  pts,
  cor,
  esp,
  escala,
}: {
  tipo: TipoMarcacao;
  pts: Ponto[];
  cor: string;
  esp: number;
  escala: number;
}) {
  const [a, b] = [pts[0]!, pts.at(-1)!];
  if (tipo === "caneta")
    return (
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke={cor}
        strokeWidth={esp}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  if (tipo === "seta") return <Seta a={a} b={b} cor={cor} esp={esp} escala={escala} />;
  if (tipo === "nuvem")
    return (
      <path d={caminhoNuvem(a, b, raioNuvem(a, b))} fill="none" stroke={cor} strokeWidth={esp} />
    );
  return (
    <rect
      x={Math.min(a[0], b[0])}
      y={Math.min(a[1], b[1])}
      width={Math.abs(b[0] - a[0])}
      height={Math.abs(b[1] - a[1])}
      fill="none"
      stroke={cor}
      strokeWidth={esp}
    />
  );
}

function Seta({
  a,
  b,
  cor,
  esp,
  escala,
}: {
  a: Ponto;
  b: Ponto;
  cor: string;
  esp: number;
  escala: number;
}) {
  const [p1, p2] = pontaDaSeta(a, b, Math.max(8, 10 * escala));
  return (
    <g stroke={cor} strokeWidth={esp} strokeLinecap="round" fill="none">
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <polyline points={`${p1.join(",")} ${b.join(",")} ${p2.join(",")}`} />
    </g>
  );
}

function Forma({
  m,
  tela,
  escala,
  esp,
  numero,
  selecionada,
  onClick,
}: {
  m: MarcacaoBase;
  tela: (p: Ponto) => Ponto;
  escala: number;
  esp: number;
  numero: number | undefined;
  selecionada: boolean;
  onClick: ((e: React.PointerEvent) => void) | undefined;
}) {
  const pts = m.pontos.map(tela);
  const [a, b] = [pts[0], pts[1]];
  if (!a) return null;
  const largura = selecionada ? esp * 2 : esp;
  const fonte = Math.max(10, 9 * escala);
  let forma: React.ReactNode = null;
  if ((m.tipo === "retangulo" || m.tipo === "nuvem") && b) {
    forma =
      m.tipo === "nuvem" ? (
        <path
          d={caminhoNuvem(a, b, raioNuvem(a, b))}
          fill="none"
          stroke={m.cor}
          strokeWidth={largura}
        />
      ) : (
        <rect
          x={Math.min(a[0], b[0])}
          y={Math.min(a[1], b[1])}
          width={Math.abs(b[0] - a[0])}
          height={Math.abs(b[1] - a[1])}
          fill="none"
          stroke={m.cor}
          strokeWidth={largura}
        />
      );
  } else if (m.tipo === "seta" && b) {
    forma = <Seta a={a} b={b} cor={m.cor} esp={largura} escala={escala} />;
  } else if (m.tipo === "caneta") {
    forma = (
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke={m.cor}
        strokeWidth={largura}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  const cx = caixaDosPontos(pts);
  const [nx, ny] = m.tipo === "seta" && b ? b : a;
  return (
    <g
      onPointerDown={onClick}
      style={{ cursor: onClick ? "pointer" : undefined }}
      aria-label={`Marcação ${numero ?? ""}`}
    >
      {/* área de toque generosa para selecionar no tablet */}
      <rect
        x={cx.x0 - 8}
        y={cx.y0 - 8}
        width={cx.x1 - cx.x0 + 16}
        height={cx.y1 - cx.y0 + 16}
        fill="transparent"
        stroke={selecionada ? "var(--obra-dourado)" : "none"}
        strokeDasharray="6 4"
        strokeWidth={2}
        pointerEvents={onClick ? "all" : "none"}
      />
      {forma}
      {m.texto.trim() && (
        <text
          x={a[0] + (m.tipo === "texto" ? 12 : 4)}
          y={m.tipo === "texto" ? a[1] + 4 : a[1] - 6}
          fill={m.cor}
          fontSize={fonte}
          fontWeight={700}
          stroke="white"
          strokeWidth={3}
          paintOrder="stroke"
        >
          {m.texto.trim().slice(0, 120)}
        </text>
      )}
      {numero !== undefined && (
        <g>
          <circle cx={nx} cy={ny} r={9} fill={m.cor} />
          <text x={nx} y={ny + 3.5} fill="white" fontSize={10} fontWeight={800} textAnchor="middle">
            {numero}
          </text>
        </g>
      )}
    </g>
  );
}
