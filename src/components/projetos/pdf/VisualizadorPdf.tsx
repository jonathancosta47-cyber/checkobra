// Visualizador de PDF: barra verde (página, zoom, ajustar, girar, medir, busca, miniaturas, tela
// cheia, baixar), ferramentas de marcação (nuvem, retângulo, seta, texto e caneta; ativa em
// dourado) e a coluna de páginas. As marcações chegam e saem por props (a tela grava no banco).
// Medir: escala da prancha (1:50) ou calibrada numa cota conhecida, guardada no aparelho por
// documento; as medidas não são gravadas.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Maximize,
  Minimize,
  MousePointer2,
  PanelLeft,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Ruler,
  RotateCw,
  Search,
  Square,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { semAcento } from "@/lib/projetos";
import {
  calibrar,
  escalaDaPrancha,
  formatarMetros,
  lerEscala,
  lerMetros,
  proximoZoom,
  zoomParaCaber,
  type EscalaPdf,
  type Ferramenta,
  type MarcacaoBase,
  type Medida,
  type Ponto,
  type TipoMarcacao,
} from "@/lib/pdf-projetos";
import { CamadaMarcacoes, type Destaque } from "./CamadaMarcacoes";
import { ColunaPdf, PT_PARA_CSS, type ControleColuna } from "./ColunaPdf";
import { Miniaturas } from "./Miniaturas";
import { usePdf } from "./usePdf";
import { ProgressoPdf } from "./ProgressoPdf";

export interface ControleVisualizador {
  irPara: (pagina: number, ponto?: Ponto) => void;
}

const FERRAMENTAS: { v: TipoMarcacao; l: string; Icone: typeof Cloud }[] = [
  { v: "nuvem", l: "Nuvem de revisão", Icone: Cloud },
  { v: "retangulo", l: "Retângulo", Icone: Square },
  { v: "seta", l: "Seta", Icone: ArrowUpRight },
  { v: "texto", l: "Texto", Icone: Type },
  { v: "caneta", l: "Caneta livre", Icone: PenLine },
];

// Preferência guardada no aparelho (vale para todos os documentos): painel aberto, marcações.
function usePreferencia(chave: string, padrao: boolean) {
  const [valor, setValor] = useState(padrao);
  useEffect(() => {
    try {
      const v = localStorage.getItem(chave);
      if (v === "1" || v === "0") setValor(v === "1");
    } catch {
      /* sem armazenamento: fica o padrão */
    }
  }, [chave]);
  const mudar = (v: boolean) => {
    setValor(v);
    try {
      localStorage.setItem(chave, v ? "1" : "0");
    } catch {
      /* vale só nesta visita */
    }
  };
  return [valor, mudar] as const;
}

// celular: só leitura (zoom por pinça e lista de marcações); tablet e computador marcam
function useCelular() {
  const [celular, setCelular] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const f = () => setCelular(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return celular;
}

const botao =
  "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-sm font-bold text-obra-sobre-verde transition hover:bg-obra-verde-claro disabled:opacity-40";

export function VisualizadorPdf({
  url,
  arquivo,
  titulo,
  subtitulo,
  voltar,
  marcacoes = [],
  numeros = {},
  podeMarcar = false,
  cores = [],
  selecionada = null,
  onSelecionar,
  onCriar,
  onBaixar,
  extras,
  lateral,
  controle,
  paginaInicial,
  chaveEscala,
}: {
  url: string;
  arquivo?: string | null; // caminho no Storage: guarda o PDF no aparelho
  titulo: string;
  subtitulo?: string;
  voltar?: ReactNode;
  marcacoes?: MarcacaoBase[];
  numeros?: Record<string, number>;
  podeMarcar?: boolean;
  cores?: string[];
  selecionada?: string | null;
  onSelecionar?: (id: string | null) => void;
  onCriar?: (m: {
    pagina: number;
    tipo: TipoMarcacao;
    pontos: Ponto[];
    texto: string;
    cor: string;
  }) => Promise<void>;
  onBaixar?: () => void;
  extras?: ReactNode;
  lateral?: ReactNode;
  controle?: React.MutableRefObject<ControleVisualizador | null>;
  paginaInicial?: { pagina: number; ponto?: Ponto } | null;
  chaveEscala?: string; // onde guardar a escala no aparelho (id da revisão/anexo)
}) {
  const estado = usePdf(url, arquivo);
  const celular = useCelular();
  const marca = podeMarcar && !celular && !!onCriar;
  const caixa = useRef<HTMLDivElement>(null);
  const coluna = useRef<ControleColuna>(null);
  const [zoom, setZoom] = useState(1);
  const [rotacao, setRotacao] = useState(0);
  const [atual, setAtual] = useState(1);
  const [paginaDigitada, setPaginaDigitada] = useState("");
  const [miniaturas, setMiniaturas] = useState(false);
  // ver a prancha inteira: recolher o painel da direita e ocultar as marcações desenhadas
  const [painelAberto, setPainelAberto] = usePreferencia("checkobra:pdf-painel", true);
  const [marcasVisiveis, setMarcasVisiveis] = usePreferencia("checkobra:pdf-marcacoes", true);
  const [cheia, setCheia] = useState(false);
  const [ferramenta, setFerramenta] = useState<Ferramenta | null>(null);
  const [cor, setCor] = useState(cores[0] ?? "#702B32");
  const [textoPendente, setTextoPendente] = useState<{ pagina: number; ponto: Ponto } | null>(null);
  const [textoNovo, setTextoNovo] = useState("");
  const [erro, setErro] = useState("");

  const pronto = estado.fase === "pronto" ? estado : null;

  // ajuste inicial à largura (antes do 1º desenho, para não desenhar a prancha duas vezes) e ida
  // à página/marcação pedida
  const area = useRef<HTMLDivElement>(null);
  const [iniciado, setIniciado] = useState(false);
  useEffect(() => {
    if (!pronto || iniciado || !area.current) return;
    const z = zoomParaCaber(
      pronto.paginas[0]!,
      0,
      { largura: area.current.clientWidth, altura: area.current.clientHeight || 600 },
      "largura",
      32,
    );
    setZoom(Math.min(4, z / PT_PARA_CSS));
    setIniciado(true);
    if (paginaInicial)
      setTimeout(() => coluna.current?.irPara(paginaInicial.pagina, paginaInicial.ponto), 150);
  }, [pronto, iniciado, paginaInicial]);

  useEffect(() => {
    if (!controle) return;
    controle.current = { irPara: (p, ponto) => coluna.current?.irPara(p, ponto) };
  }, [controle]);

  useEffect(() => {
    const f = () => setCheia(document.fullscreenElement === caixa.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  const caber = (modo: "largura" | "pagina") => {
    const el = coluna.current?.caixa();
    if (!pronto || !el) return;
    const info = pronto.paginas[atual - 1] ?? pronto.paginas[0]!;
    const z = zoomParaCaber(
      info,
      rotacao,
      { largura: el.clientWidth, altura: el.clientHeight },
      modo,
      32,
    );
    setZoom(z / PT_PARA_CSS);
    if (modo === "pagina") setTimeout(() => coluna.current?.irPara(atual), 50);
  };

  // ───── busca de texto ─────
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [busca, setBusca] = useState<{
    termo: string;
    hits: Destaque[];
    i: number;
    semTexto: boolean;
  } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const textos = useRef(new Map<number, { str: string; de: Ponto; ate: Ponto }[]>());
  useEffect(() => textos.current.clear(), [url]);
  const buscar = async () => {
    const t = semAcento(termo.trim());
    if (!pronto || !t) return;
    if (busca && busca.termo === t && busca.hits.length) {
      irDestaque(busca, (busca.i + 1) % busca.hits.length);
      return;
    }
    setBuscando(true);
    const hits: Destaque[] = [];
    let algumTexto = false;
    try {
      for (let n = 1; n <= pronto.doc.numPages; n++) {
        let itens = textos.current.get(n);
        if (!itens) {
          const p = await pronto.doc.getPage(n);
          const tc = await p.getTextContent();
          itens = tc.items.flatMap((it) =>
            "str" in it && it.str.trim()
              ? [
                  {
                    str: semAcento(it.str),
                    de: [it.transform[4], it.transform[5]] as Ponto,
                    ate: [
                      it.transform[4] + it.width,
                      it.transform[5] + (it.height || Math.hypot(it.transform[2], it.transform[3])),
                    ] as Ponto,
                  },
                ]
              : [],
          );
          textos.current.set(n, itens);
        }
        if (itens.length) algumTexto = true;
        for (const it of itens)
          if (it.str.includes(t)) hits.push({ pagina: n, de: it.de, ate: it.ate });
      }
    } catch {
      setBuscando(false);
      return; // o documento foi fechado no meio da busca
    }
    setBuscando(false);
    const b = { termo: t, hits, i: 0, semTexto: !algumTexto };
    setBusca(b);
    if (hits.length) irDestaque(b, 0);
  };
  const irDestaque = (b: NonNullable<typeof busca>, i: number) => {
    const h = b.hits[i];
    if (!h) return;
    setBusca({ ...b, i });
    coluna.current?.irPara(h.pagina, h.de);
  };

  const comMarcacao = useMemo(() => new Set(marcacoes.map((m) => m.pagina)), [marcacoes]);
  const porPagina = useMemo(() => {
    const m = new Map<number, MarcacaoBase[]>();
    for (const x of marcacoes) m.set(x.pagina, [...(m.get(x.pagina) ?? []), x]);
    return m;
  }, [marcacoes]);
  const destaquesPorPagina = useMemo(() => {
    const m = new Map<number, Destaque[]>();
    for (const h of busca?.hits ?? []) m.set(h.pagina, [...(m.get(h.pagina) ?? []), h]);
    return m;
  }, [busca]);
  const destaqueAtual = busca?.hits[busca.i] ?? null;

  // ───── medir ─────
  const chaveLocal = `checkobra:escala-pdf:${chaveEscala ?? url}`;
  const [medirAberto, setMedirAberto] = useState(false);
  const [escala, setEscala] = useState<EscalaPdf | null>(null);
  useEffect(() => {
    try {
      setEscala(lerEscala(localStorage.getItem(chaveLocal)));
    } catch {
      setEscala(null);
    }
  }, [chaveLocal]);
  const guardarEscala = (e: EscalaPdf | null) => {
    setEscala(e);
    try {
      if (e) localStorage.setItem(chaveLocal, JSON.stringify(e));
      else localStorage.removeItem(chaveLocal);
    } catch {
      /* aparelho sem armazenamento: vale só nesta visita */
    }
  };
  const [medidas, setMedidas] = useState<Medida[]>([]);
  const [textoEscala, setTextoEscala] = useState("");
  const [cota, setCota] = useState<{ a: Ponto; b: Ponto } | null>(null);
  const [cotaTexto, setCotaTexto] = useState("");
  const [avisoMedir, setAvisoMedir] = useState("");
  const medidasPorPagina = useMemo(() => {
    const m = new Map<number, Medida[]>();
    for (const x of medidas) m.set(x.pagina, [...(m.get(x.pagina) ?? []), x]);
    return m;
  }, [medidas]);
  const ferramentaCamada: Ferramenta | null =
    ferramenta === "medir" || ferramenta === "calibrar"
      ? ferramenta
      : marca && marcasVisiveis
        ? ferramenta
        : null;
  const alternarMarcas = () => {
    const ver = !marcasVisiveis;
    setMarcasVisiveis(ver);
    if (!ver) {
      // escondidas, não dá para desenhar nem ficar com uma selecionada
      if (ferramenta !== "medir" && ferramenta !== "calibrar") setFerramenta(null);
      onSelecionar?.(null);
    }
  };

  const desenhado = useCallback(
    (pagina: number, tipo: Ferramenta, pontos: Ponto[]) => {
      if (tipo === "medir" || tipo === "calibrar") {
        const [a, b] = [pontos[0], pontos.at(-1)];
        if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return;
        if (tipo === "medir")
          setMedidas((xs) => [...xs, { id: `${Date.now()}-${xs.length}`, pagina, a, b }]);
        else {
          setCota({ a, b });
          setCotaTexto("");
          setFerramenta(null);
        }
        return;
      }
      if (tipo === "texto") {
        setTextoPendente({ pagina, ponto: pontos[0]! });
        setTextoNovo("");
        return;
      }
      setErro("");
      onCriar?.({ pagina, tipo, pontos, texto: "", cor }).catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível salvar a marcação."),
      );
    },
    [onCriar, cor],
  );

  const camada = useCallback(
    (
      n: number,
      info: Parameters<typeof CamadaMarcacoes>[0]["info"],
      vista: Parameters<typeof CamadaMarcacoes>[0]["vista"],
    ) => (
      <CamadaMarcacoes
        info={info}
        vista={vista}
        marcacoes={marcasVisiveis ? (porPagina.get(n) ?? []) : []}
        numeros={numeros}
        selecionada={selecionada}
        onSelecionar={(id) => onSelecionar?.(id)}
        ferramenta={ferramentaCamada}
        cor={cor}
        onDesenhado={(tipo, pontos) => desenhado(n, tipo, pontos)}
        destaques={destaquesPorPagina.get(n) ?? []}
        destaqueAtual={destaqueAtual}
        medidas={medidasPorPagina.get(n) ?? []}
        metrosPorPonto={escala?.metrosPorPonto ?? null}
      />
    ),
    [
      ferramentaCamada,
      marcasVisiveis,
      medidasPorPagina,
      escala,
      porPagina,
      numeros,
      selecionada,
      onSelecionar,
      cor,
      desenhado,
      destaquesPorPagina,
      destaqueAtual,
    ],
  );

  const telaCheia = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void caixa.current?.requestFullscreen?.().catch(() => {});
  };

  const total = pronto?.paginas.length ?? 0;
  return (
    <div
      ref={caixa}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-obra bg-obra-superficie shadow-obra"
    >
      {/* título inteiro (quebra linha), acima das ferramentas */}
      <div className="flex shrink-0 items-start gap-1 bg-obra-marca px-2 pt-1.5 text-obra-sobre-verde">
        {voltar}
        <div className="min-w-0 flex-1 py-1">
          <h2 className="break-words text-sm font-extrabold leading-tight [overflow-wrap:anywhere]">
            {titulo}
          </h2>
          {subtitulo && (
            <p className="break-words text-xs leading-snug text-obra-dourado-claro [overflow-wrap:anywhere]">
              {subtitulo}
            </p>
          )}
        </div>
      </div>
      {/* barra verde */}
      <div
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b-4 border-obra-destaque bg-obra-marca px-2 py-1.5 text-obra-sobre-verde"
        role="toolbar"
        aria-label="Visualizador de PDF"
      >
        <span className="hidden shrink-0 lg:inline-flex">
          <button
            type="button"
            className={botao}
            aria-pressed={miniaturas}
            aria-label="Miniaturas das páginas"
            title="Miniaturas"
            onClick={() => setMiniaturas((v) => !v)}
          >
            <PanelLeft className="h-5 w-5" aria-hidden />
          </button>
        </span>
        <form
          className="flex shrink-0 items-center gap-1 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(paginaDigitada);
            if (n >= 1 && n <= total) coluna.current?.irPara(n);
            setPaginaDigitada("");
          }}
        >
          <label className="sr-only" htmlFor="ir-pagina">
            Ir para a página
          </label>
          <input
            id="ir-pagina"
            inputMode="numeric"
            className="h-9 w-12 rounded-lg bg-white/10 text-center font-bold text-white placeholder:text-obra-sobre-verde-inativo"
            placeholder={String(atual)}
            value={paginaDigitada}
            onChange={(e) => setPaginaDigitada(e.target.value.replace(/\D/g, ""))}
          />
          <span className="text-obra-sobre-verde-inativo">/ {total || "–"}</span>
        </form>
        <button
          type="button"
          className={botao}
          aria-label="Diminuir zoom"
          onClick={() => setZoom((z) => proximoZoom(z, -1))}
        >
          <ZoomOut className="h-5 w-5" aria-hidden />
        </button>
        <span
          className="w-12 shrink-0 text-center text-sm font-bold tabular-nums"
          aria-live="polite"
        >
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
        <button
          type="button"
          className={botao}
          onClick={() => caber("largura")}
          title="Ajustar à largura"
        >
          ↔<span className="sr-only">Ajustar à largura</span>
        </button>
        <button
          type="button"
          className={botao}
          onClick={() => caber("pagina")}
          title="Ajustar à página"
        >
          ⤢<span className="sr-only">Ajustar à página</span>
        </button>
        <button
          type="button"
          className={botao}
          aria-label="Girar 90°"
          title="Girar"
          onClick={() => setRotacao((r) => (r + 90) % 360)}
        >
          <RotateCw className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          className={`${botao} ${medirAberto ? "bg-obra-destaque text-obra-verde hover:bg-obra-destaque" : ""}`}
          aria-pressed={medirAberto}
          aria-label="Medir"
          title="Medir"
          onClick={() => {
            const abrir = !medirAberto;
            setMedirAberto(abrir);
            setFerramenta(abrir && escala ? "medir" : null);
            setCota(null);
            setAvisoMedir("");
          }}
        >
          <Ruler className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          className={botao}
          aria-pressed={buscaAberta}
          aria-label="Buscar texto"
          title="Buscar texto"
          onClick={() => setBuscaAberta((v) => !v)}
        >
          <Search className="h-5 w-5" aria-hidden />
        </button>
        {(marcacoes.length > 0 || marca) && (
          <button
            type="button"
            className={botao}
            aria-pressed={!marcasVisiveis}
            aria-label={marcasVisiveis ? "Ocultar marcações" : "Mostrar marcações"}
            title={marcasVisiveis ? "Ocultar marcações" : "Mostrar marcações"}
            onClick={alternarMarcas}
          >
            {marcasVisiveis ? (
              <EyeOff className="h-5 w-5" aria-hidden />
            ) : (
              <Eye className="h-5 w-5" aria-hidden />
            )}
          </button>
        )}
        {lateral && (
          <button
            type="button"
            className={`${botao} hidden md:inline-flex`}
            aria-pressed={!painelAberto}
            aria-label={painelAberto ? "Recolher o painel" : "Mostrar o painel"}
            title={painelAberto ? "Recolher o painel (ver o PDF inteiro)" : "Mostrar o painel"}
            onClick={() => {
              setPainelAberto(!painelAberto);
              // a prancha ocupa (ou devolve) o espaço do painel
              setTimeout(() => caber("largura"), 60);
            }}
          >
            {painelAberto ? (
              <PanelRightClose className="h-5 w-5" aria-hidden />
            ) : (
              <PanelRightOpen className="h-5 w-5" aria-hidden />
            )}
          </button>
        )}
        <button
          type="button"
          className={botao}
          aria-label={cheia ? "Sair da tela cheia" : "Tela cheia"}
          title="Tela cheia"
          onClick={telaCheia}
        >
          {cheia ? (
            <Minimize className="h-5 w-5" aria-hidden />
          ) : (
            <Maximize className="h-5 w-5" aria-hidden />
          )}
        </button>
        {onBaixar && (
          <button
            type="button"
            className={botao}
            aria-label="Baixar o original"
            title="Baixar o original"
            onClick={onBaixar}
          >
            <Download className="h-5 w-5" aria-hidden />
          </button>
        )}
        {extras}
      </div>

      {/* ferramentas de marcação (tablet e computador) */}
      {marca && marcasVisiveis && (
        <div
          className="flex shrink-0 items-center gap-1 overflow-x-auto bg-obra-verde-claro px-2 py-1"
          role="toolbar"
          aria-label="Ferramentas de marcação"
        >
          <button
            type="button"
            className={`${botao} ${ferramenta === null ? "bg-obra-destaque text-obra-verde hover:bg-obra-destaque" : ""}`}
            aria-pressed={ferramenta === null}
            aria-label="Selecionar e rolar"
            title="Selecionar e rolar"
            onClick={() => setFerramenta(null)}
          >
            <MousePointer2 className="h-5 w-5" aria-hidden />
          </button>
          {FERRAMENTAS.map((f) => (
            <button
              key={f.v}
              type="button"
              className={`${botao} ${ferramenta === f.v ? "bg-obra-destaque text-obra-verde hover:bg-obra-destaque" : ""}`}
              aria-pressed={ferramenta === f.v}
              aria-label={f.l}
              title={f.l}
              onClick={() => setFerramenta((x) => (x === f.v ? null : f.v))}
            >
              <f.Icone className="h-5 w-5" aria-hidden />
            </button>
          ))}
          <span className="mx-1 h-6 w-px shrink-0 bg-white/25" aria-hidden />
          <div role="radiogroup" aria-label="Cor da marcação" className="flex shrink-0 gap-1">
            {[...new Set(cores)].map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={cor === c}
                aria-label={`Cor ${c}`}
                className={`h-8 w-8 rounded-full border-2 ${cor === c ? "border-obra-destaque ring-2 ring-obra-dourado-claro" : "border-white/60"}`}
                style={{ backgroundColor: c }}
                onClick={() => setCor(c)}
              />
            ))}
          </div>
          {ferramenta && (
            <span className="ml-2 shrink-0 text-xs text-obra-dourado-claro">
              {ferramenta === "texto" ? "Toque onde o texto vai ficar" : "Arraste sobre a página"}
            </span>
          )}
        </div>
      )}

      {medirAberto && (
        <div className="shrink-0 space-y-2 border-b border-obra-borda bg-obra-fundo px-2 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-obra-texto">
              Escala:{" "}
              {escala ? (
                <span className="text-obra-acao">{escala.origem}</span>
              ) : (
                <span className="text-obra-alerta">não definida</span>
              )}
            </span>
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                const n = escalaDaPrancha(`1:${textoEscala}`);
                if (!n) {
                  setAvisoMedir("Digite só o número da escala, por exemplo 50 para 1:50.");
                  return;
                }
                guardarEscala({ metrosPorPonto: n, origem: `1:${textoEscala.trim()}` });
                setTextoEscala("");
                setAvisoMedir("");
                setFerramenta("medir");
              }}
            >
              <label htmlFor="escala-prancha" className="text-obra-texto-suave">
                Prancha 1:
              </label>
              <input
                id="escala-prancha"
                inputMode="decimal"
                className="obra-input min-h-10 w-20 px-2 text-sm"
                placeholder="50"
                value={textoEscala}
                onChange={(e) => setTextoEscala(e.target.value)}
              />
              <button type="submit" className="obra-btn-claro min-h-10 px-3 text-sm">
                Usar
              </button>
            </form>
            <button
              type="button"
              className={`obra-btn-claro min-h-10 px-3 text-sm ${ferramenta === "calibrar" ? "ring-2 ring-obra-destaque" : ""}`}
              aria-pressed={ferramenta === "calibrar"}
              onClick={() => {
                setCota(null);
                setFerramenta("calibrar");
              }}
            >
              Calibrar com uma cota
            </button>
            <button
              type="button"
              className={`obra-btn-claro min-h-10 px-3 text-sm ${ferramenta === "medir" ? "ring-2 ring-obra-destaque" : ""}`}
              aria-pressed={ferramenta === "medir"}
              disabled={!escala}
              onClick={() => setFerramenta((f) => (f === "medir" ? null : "medir"))}
            >
              Medir
            </button>
            {medidas.length > 0 && (
              <button
                type="button"
                className="obra-btn-claro min-h-10 px-3 text-sm"
                onClick={() => setMedidas([])}
              >
                Limpar medidas ({medidas.length})
              </button>
            )}
            {escala && (
              <button
                type="button"
                className="min-h-10 px-2 text-xs font-bold text-obra-acao underline"
                onClick={() => {
                  guardarEscala(null);
                  setFerramenta(null);
                }}
              >
                Apagar escala
              </button>
            )}
          </div>
          {cota && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const metros = lerMetros(cotaTexto);
                const f = metros ? calibrar(cota.a, cota.b, metros) : null;
                if (!f || !metros) {
                  setAvisoMedir("Digite o comprimento real da cota em metros, por exemplo 5,20.");
                  return;
                }
                guardarEscala({ metrosPorPonto: f, origem: `cota de ${formatarMetros(metros)}` });
                setCota(null);
                setAvisoMedir("");
                setFerramenta("medir");
              }}
            >
              <label htmlFor="cota-real" className="font-bold text-obra-texto">
                Comprimento real da cota (m)
              </label>
              <input
                id="cota-real"
                inputMode="decimal"
                className="obra-input min-h-10 w-28 px-2 text-sm"
                placeholder="5,20"
                value={cotaTexto}
                onChange={(e) => setCotaTexto(e.target.value)}
                autoFocus
              />
              <button type="submit" className="obra-btn min-h-10 px-4 text-sm">
                Calibrar
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-10 px-3 text-sm"
                onClick={() => setCota(null)}
              >
                Cancelar
              </button>
            </form>
          )}
          <p className="text-xs text-obra-texto-suave" aria-live="polite">
            {avisoMedir ||
              (ferramenta === "calibrar"
                ? "Arraste sobre uma cota cujo valor você conhece (de uma ponta à outra)."
                : ferramenta === "medir"
                  ? "Arraste entre dois pontos para medir. Feche o Medir para voltar a rolar com o dedo."
                  : "")}{" "}
            Medida aproximada, tirada do desenho: confira sempre com as cotas do projeto. A escala
            fica guardada neste aparelho para este documento.
          </p>
        </div>
      )}

      {buscaAberta && (
        <form
          className="flex shrink-0 items-center gap-2 border-b border-obra-borda bg-obra-fundo px-2 py-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar();
          }}
        >
          <label className="sr-only" htmlFor="busca-pdf">
            Buscar no PDF
          </label>
          <input
            id="busca-pdf"
            className="obra-input min-h-10 flex-1 text-sm"
            placeholder="Buscar texto no PDF"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            autoFocus
          />
          <span className="shrink-0 text-xs text-obra-texto-suave" aria-live="polite">
            {buscando
              ? "Buscando…"
              : busca
                ? busca.semTexto
                  ? "Este PDF não tem texto pesquisável (é imagem)."
                  : busca.hits.length
                    ? `${busca.i + 1} de ${busca.hits.length}`
                    : "Nada encontrado"
                : ""}
          </span>
          <button
            type="button"
            className="obra-icone-btn h-10 w-10"
            aria-label="Resultado anterior"
            disabled={!busca?.hits.length}
            onClick={() =>
              busca && irDestaque(busca, (busca.i - 1 + busca.hits.length) % busca.hits.length)
            }
          >
            <ChevronUp className="h-5 w-5" aria-hidden />
          </button>
          <button
            type="submit"
            className="obra-icone-btn h-10 w-10"
            aria-label="Buscar / próximo resultado"
          >
            <ChevronDown className="h-5 w-5" aria-hidden />
          </button>
          <button
            type="button"
            className="obra-icone-btn h-10 w-10"
            aria-label="Fechar a busca"
            onClick={() => {
              setBuscaAberta(false);
              setBusca(null);
            }}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </form>
      )}

      {textoPendente && (
        <form
          className="flex shrink-0 items-center gap-2 border-b border-obra-borda bg-obra-destaque-fundo px-2 py-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!textoNovo.trim()) return;
            const t = textoPendente;
            setTextoPendente(null);
            onCriar?.({
              pagina: t.pagina,
              tipo: "texto",
              pontos: [t.ponto],
              texto: textoNovo.trim(),
              cor,
            }).catch((er: unknown) =>
              setErro(er instanceof Error ? er.message : "Não foi possível salvar."),
            );
          }}
        >
          <label className="sr-only" htmlFor="texto-marcacao">
            Texto da marcação
          </label>
          <input
            id="texto-marcacao"
            className="obra-input min-h-10 flex-1 text-sm"
            placeholder={`Texto na página ${textoPendente.pagina}`}
            maxLength={2000}
            value={textoNovo}
            onChange={(e) => setTextoNovo(e.target.value)}
            autoFocus
          />
          <button
            type="submit"
            className="obra-btn min-h-10 px-4 text-sm"
            disabled={!textoNovo.trim()}
          >
            Salvar
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-10 px-3 text-sm"
            onClick={() => setTextoPendente(null)}
          >
            Cancelar
          </button>
        </form>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro m-2 shrink-0">
          {erro}
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        {pronto && miniaturas && (
          <div className="hidden w-40 shrink-0 border-r border-obra-borda lg:flex">
            <Miniaturas
              doc={pronto.doc}
              paginas={pronto.paginas}
              rotacao={rotacao}
              atual={atual}
              comMarcacao={comMarcacao}
              onIr={(n) => coluna.current?.irPara(n)}
            />
          </div>
        )}
        <div ref={area} className="relative min-w-0 flex-1">
          {estado.fase === "carregando" && (
            <ProgressoPdf
              estado={estado}
              className="absolute inset-x-0 top-6 mx-auto max-w-xs px-4"
            />
          )}
          {estado.fase === "erro" && (
            <p role="alert" className="obra-alerta-erro m-4">
              {estado.mensagem}
            </p>
          )}
          {!marcasVisiveis && marcacoes.length > 0 && (
            <button
              type="button"
              className="absolute left-2 top-2 z-20 inline-flex min-h-9 items-center gap-1 rounded-full bg-obra-marca px-3 text-xs font-bold text-obra-dourado-claro shadow-obra"
              onClick={alternarMarcas}
            >
              <EyeOff className="h-4 w-4" aria-hidden /> {marcacoes.length}{" "}
              {marcacoes.length === 1 ? "marcação oculta" : "marcações ocultas"} · mostrar
            </button>
          )}
          {pronto && iniciado && (
            <ColunaPdf
              ref={coluna}
              doc={pronto.doc}
              paginas={pronto.paginas}
              zoom={zoom}
              rotacao={rotacao}
              onZoom={setZoom}
              pinca={!ferramentaCamada}
              onPaginaAtual={setAtual}
              camada={camada}
              className="absolute inset-0"
            />
          )}
        </div>
        {lateral && painelAberto && (
          <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-obra-borda bg-obra-superficie md:block">
            {lateral}
          </aside>
        )}
      </div>
    </div>
  );
}
