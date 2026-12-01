// Tela do visualizador IFC (carregada sob demanda, só no navegador). Abre um ou vários modelos
// (.frag) sobrepostos, com navegação 3D (toque e mouse), vistas, árvore por pavimento e por
// categoria (mostrar/ocultar/isolar), seleção com propriedades (painel lateral no computador e
// folha inferior no celular), cortes, medição e liga/desliga por disciplina. Libera tudo ao sair.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Box,
  Camera,
  Eye,
  EyeOff,
  Focus,
  ListTree,
  Maximize,
  Ruler,
  Scissors,
  X,
} from "lucide-react";
import { lerModelo, listarModelos, baixarArquivo, type ModeloBim } from "@/lib/bim-store";
import {
  agruparRevisoes,
  arvorePorCategoria,
  arvorePorPavimento,
  avisoModeloGrande,
  formatarPropriedades,
  formatarTamanho,
  rotuloDisciplina,
  type GrupoArvore,
  type SecaoPropriedades,
} from "@/lib/bim";
import type { InfoModelo, Selecao, Visualizador, Vista } from "@/lib/bim-visualizador";
import { compartilharArquivo } from "@/lib/pdf";
import { lerIsolar } from "@/lib/bim-acoes";
import { AcoesElemento, type ElementoSelecionado } from "@/components/bim/AcoesElemento";
import { hojeLocal } from "@/lib/last-planner";
import { ColorirPor } from "@/components/bim/ColorirPor";

interface Carga {
  fase: "baixando" | "abrindo" | "pronto" | "erro";
  fracao: number;
  mensagem?: string;
}

const VISTAS: { v: Vista; l: string }[] = [
  { v: "perspectiva", l: "3D" },
  { v: "topo", l: "Topo" },
  { v: "frente", l: "Frente" },
  { v: "lateral", l: "Lateral" },
];

export default function VisualizadorBim({
  modeloIds = [],
  empreendimentoId,
  isolar,
}: {
  modeloIds?: string[];
  empreendimentoId?: string;
  isolar?: string;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const viz = useRef<Visualizador | null>(null);
  const [modelos, setModelos] = useState<ModeloBim[] | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [liberado, setLiberado] = useState(false);
  const [cargas, setCargas] = useState<Record<string, Carga>>({});
  const [infos, setInfos] = useState<Record<string, InfoModelo>>({});
  const [visivel, setVisivel] = useState<Record<string, boolean>>({});
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [painel, setPainel] = useState<"arvore" | "props" | null>(null);
  const [aba, setAba] = useState<"pav" | "cat">("pav");
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const [props, setProps] = useState<SecaoPropriedades[] | null>(null);
  const [elemento, setElemento] = useState<ElementoSelecionado | null>(null);
  const [ferramenta, setFerramenta] = useState<"selecionar" | "medir">("selecionar");
  const [medida, setMedida] = useState<{ metros: number | null; pontos: number }>({
    metros: null,
    pontos: 0,
  });
  const [corte, setCorte] = useState<{ eixo: "y" | "x"; pos: number } | null>(null);
  const [menuCorte, setMenuCorte] = useState(false);

  // 1. quais modelos abrir
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        let lista: ModeloBim[];
        if (empreendimentoId) {
          const todos = await listarModelos(empreendimentoId);
          lista = agruparRevisoes(todos.filter((m) => m.status === "pronto")).map((g) => g.atual);
        } else
          lista = (await Promise.all(modeloIds.map(lerModelo))).filter((m): m is ModeloBim => !!m);
        lista = lista.filter((m) => m.status === "pronto" && m.arquivo_frag_path);
        if (!vivo) return;
        if (!lista.length) setErro("Nenhum modelo pronto para abrir.");
        setModelos(lista);
        const celular = window.matchMedia("(pointer: coarse)").matches;
        const total = lista.reduce((s, m) => s + (m.tamanho_frag ?? 0), 0);
        const a = avisoModeloGrande(total, celular);
        setAviso(a);
        setLiberado(!a);
      } catch {
        if (vivo) setErro("Não foi possível carregar o modelo. Verifique a internet.");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [empreendimentoId, modeloIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2. motor 3D (criado uma vez; liberado ao sair)
  useEffect(() => {
    let vivo = true;
    let instancia: Visualizador | null = null;
    const aoRedimensionar = () => instancia?.redimensionar();
    void import("@/lib/bim-visualizador").then(({ Visualizador: V }) => {
      if (!vivo || !caixa.current) return;
      instancia = new V(caixa.current);
      instancia.onSelecionar = (s) => setSelecao(s);
      instancia.onMedida = (metros, pontos) => setMedida({ metros, pontos });
      viz.current = instancia;
      window.addEventListener("resize", aoRedimensionar);
      setCargas((c) => ({ ...c })); // dispara o carregamento se os modelos já chegaram
    });
    return () => {
      vivo = false;
      window.removeEventListener("resize", aoRedimensionar);
      instancia?.dispose();
      viz.current = null;
    };
  }, []);

  // 3. baixar e abrir cada modelo (sempre o .frag)
  const iniciado = useRef(false);
  useEffect(() => {
    const v = viz.current;
    if (!v || !modelos?.length || !liberado || iniciado.current) return;
    iniciado.current = true;
    void (async () => {
      for (const m of modelos) {
        try {
          setCargas((c) => ({ ...c, [m.id]: { fase: "baixando", fracao: 0 } }));
          const bytes = await baixarArquivo(m.arquivo_frag_path!, (f) =>
            setCargas((c) => ({ ...c, [m.id]: { fase: "baixando", fracao: f } })),
          );
          setCargas((c) => ({ ...c, [m.id]: { fase: "abrindo", fracao: 1 } }));
          const info = await v.carregar(m.id, bytes);
          setInfos((i) => ({ ...i, [m.id]: info }));
          setVisivel((x) => ({ ...x, [m.id]: true }));
          setCargas((c) => ({ ...c, [m.id]: { fase: "pronto", fracao: 1 } }));
          await v.vista("perspectiva");
        } catch (e) {
          setCargas((c) => ({
            ...c,
            [m.id]: {
              fase: "erro",
              fracao: 0,
              mensagem: e instanceof Error ? e.message : String(e),
            },
          }));
        }
      }
    })();
  }, [modelos, liberado, cargas]);

  // propriedades do selecionado
  const pavDoItem = useMemo(() => {
    const r: Record<string, Map<number, { nome: string; storey: number }>> = {};
    for (const [id, info] of Object.entries(infos)) {
      const mapa = new Map<number, { nome: string; storey: number }>();
      for (const g of arvorePorPavimento(info.arvore, info.pavimentos, (x) =>
        info.categoriaDe.get(x),
      ))
        for (const x of g.ids)
          mapa.set(x, { nome: g.rotulo, storey: Number(g.chave.split(":")[1]) });
      r[id] = mapa;
    }
    return r;
  }, [infos]);
  useEffect(() => {
    setProps(null);
    setElemento(null);
    if (!selecao || !viz.current) return;
    setPainel("props");
    void viz.current.dadosDoItem(selecao).then((d) => {
      if (!d) return;
      const pav = pavDoItem[selecao.modeloId]?.get(selecao.localId);
      setProps(formatarPropriedades(d, pav?.nome));
      const txt = (k: string) => {
        const a = d[k];
        return a && !Array.isArray(a) ? String(a.value ?? "") : "";
      };
      const m = modelos?.find((x) => x.id === selecao.modeloId);
      if (m)
        setElemento({
          modeloId: m.id,
          empreendimentoId: m.empreendimento_id,
          localId: selecao.localId,
          globalId: txt("_guid") || txt("GlobalId"),
          categoria: infos[m.id]?.categoriaDe.get(selecao.localId) ?? txt("_category"),
          nome: txt("Name"),
          tipo: txt("ObjectType"),
          storeyLocalId: pav?.storey ?? null,
          pavimentoNome: pav?.nome ?? null,
        });
    });
  }, [selecao, pavDoItem]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Ver no modelo 3D" (?isolar=): isola os elementos vinculados ou o pavimento ligado
  const isolado = useRef(false);
  useEffect(() => {
    const v = viz.current;
    const alvo = lerIsolar(isolar);
    if (!v || !alvo || isolado.current || !modelos?.length) return;
    if (!modelos.every((m) => ["pronto", "erro"].includes(cargas[m.id]?.fase ?? ""))) return;
    isolado.current = true;
    void (async () => {
      for (const m of modelos) {
        const info = infos[m.id];
        if (!info) continue;
        let ids: number[] = [];
        if (alvo.tipo === "guid") ids = await v.idsPorGuids(m.id, alvo.guids);
        else {
          const { pavimentosDosModelos } = await import("@/lib/bim-store");
          const storeys = (await pavimentosDosModelos([m.id]))
            .filter((p) => p.local_id === alvo.localId)
            .map((p) => `pav:${p.storey_local_id}`);
          ids = arvorePorPavimento(info.arvore, info.pavimentos, (x) => info.categoriaDe.get(x))
            .filter((g) => storeys.includes(g.chave))
            .flatMap((g) => g.ids);
        }
        if (!ids.length) continue;
        await v.isolar(m.id, ids);
        await v.enquadrarItens(m.id, ids);
        if (alvo.tipo === "guid" && ids.length === 1)
          await v.selecionar({ modeloId: m.id, localId: ids[0]! });
        return;
      }
    })();
  }, [isolar, modelos, cargas, infos]);

  const prontos = modelos?.filter((m) => cargas[m.id]?.fase === "pronto") ?? [];
  const carregando =
    modelos?.filter((m) => ["baixando", "abrindo"].includes(cargas[m.id]?.fase ?? "")) ?? [];
  const v = viz.current;

  const alternarGrupo = async (modeloId: string, g: { chave: string; ids: number[] }) => {
    const k = `${modeloId}|${g.chave}`;
    const vai = ocultos.has(k);
    await v?.definirVisivel(modeloId, g.ids, vai);
    setOcultos((s) => {
      const n = new Set(s);
      if (vai) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-2 sm:px-4">
      <div
        className="relative z-10 -mt-7 overflow-hidden rounded-obra bg-obra-card shadow-obra"
        style={{
          height: "calc(100dvh - var(--obra-nav-altura) - env(safe-area-inset-bottom) - 7.5rem)",
          minHeight: 360,
        }}
      >
        <div ref={caixa} className="absolute inset-0" aria-label="Modelo 3D" />

        {/* barra de ferramentas */}
        <div
          className="absolute inset-x-0 top-0 z-10 flex gap-1.5 overflow-x-auto p-2"
          role="toolbar"
          aria-label="Ferramentas do modelo"
        >
          <Botao
            rotulo="Árvore"
            ativo={painel === "arvore"}
            onClick={() => setPainel(painel === "arvore" ? null : "arvore")}
          >
            <ListTree className="h-4 w-4" aria-hidden />
          </Botao>
          <Botao rotulo="Enquadrar" onClick={() => void v?.enquadrar()}>
            <Maximize className="h-4 w-4" aria-hidden />
          </Botao>
          {VISTAS.map((x) => (
            <Botao key={x.v} rotulo={x.l} onClick={() => void v?.vista(x.v)} />
          ))}
          <Botao
            rotulo="Corte"
            ativo={!!corte || menuCorte}
            onClick={() => setMenuCorte(!menuCorte)}
          >
            <Scissors className="h-4 w-4" aria-hidden />
          </Botao>
          <Botao
            rotulo="Medir"
            ativo={ferramenta === "medir"}
            onClick={() => {
              const f = ferramenta === "medir" ? "selecionar" : "medir";
              setFerramenta(f);
              v?.usarFerramenta(f);
            }}
          >
            <Ruler className="h-4 w-4" aria-hidden />
          </Botao>
          <Botao
            rotulo="Ocultar selecionado"
            desabilitado={!selecao}
            onClick={() => void v?.ocultarSelecionado()}
          >
            <EyeOff className="h-4 w-4" aria-hidden />
          </Botao>
          <Botao
            rotulo="Mostrar tudo"
            onClick={async () => {
              await v?.mostrarTudo();
              setOcultos(new Set());
            }}
          >
            <Eye className="h-4 w-4" aria-hidden />
          </Botao>
          <Botao
            rotulo="Imagem"
            onClick={async () => {
              const b = await v?.capturarPng();
              if (b)
                await compartilharArquivo(
                  b,
                  `modelo-3d-${new Date().toISOString().slice(0, 10)}.png`,
                  "Vista do modelo 3D",
                );
            }}
          >
            <Camera className="h-4 w-4" aria-hidden />
          </Botao>
        </div>

        {/* corte */}
        {menuCorte && (
          <div className="absolute left-2 right-2 top-14 z-10 space-y-2 rounded-2xl bg-obra-card/95 p-3 shadow-obra sm:right-auto sm:w-80">
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  [null, "Sem corte"],
                  ["y", "Horizontal"],
                  ["x", "Vertical"],
                ] as const
              ).map(([e, l]) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={(corte?.eixo ?? null) === e}
                  className={`min-h-11 rounded-xl border text-sm font-bold ${(corte?.eixo ?? null) === e ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda bg-obra-card text-obra-suave"}`}
                  onClick={() => {
                    const novo = e ? { eixo: e, pos: corte?.pos ?? 0.5 } : null;
                    setCorte(novo);
                    void v?.cortar(e, novo?.pos);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
            {corte && (
              <label className="block text-xs font-bold text-obra-grafite">
                Posição do corte
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={corte.pos}
                  className="mt-1 w-full accent-obra-laranja"
                  onChange={(e) => {
                    const pos = Number(e.target.value);
                    setCorte({ ...corte, pos });
                    void v?.cortar(corte.eixo, pos);
                  }}
                />
              </label>
            )}
          </div>
        )}

        {/* colorir por (Last Planner 4D, FVS, AT, orçamento) */}
        {prontos.length > 0 && ferramenta !== "medir" && (
          <ColorirPor viz={v} modelos={prontos} infos={infos} hoje={hojeLocal()} />
        )}

        {/* medida */}
        {ferramenta === "medir" && (
          <div
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-obra-grafite px-4 py-2 text-sm font-bold text-white shadow-obra"
            role="status"
          >
            {medida.metros !== null
              ? `Distância: ${medida.metros.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} m`
              : medida.pontos === 1
                ? "Toque no segundo ponto"
                : "Toque no primeiro ponto do modelo"}
          </div>
        )}

        {/* estado do carregamento / avisos */}
        {(erro || (aviso && !liberado) || carregando.length > 0 || !modelos) && (
          <div className="absolute inset-x-3 top-16 z-10 mx-auto max-w-md space-y-2 rounded-2xl bg-obra-card/95 p-4 shadow-obra">
            {!modelos && !erro && <p className="text-sm text-obra-suave">Carregando…</p>}
            {erro && (
              <p role="alert" className="obra-alerta-erro">
                {erro}
              </p>
            )}
            {aviso && !liberado && (
              <>
                <p className="text-sm text-obra-grafite">{aviso}</p>
                <button type="button" className="obra-btn w-full" onClick={() => setLiberado(true)}>
                  Abrir mesmo assim
                </button>
              </>
            )}
            {carregando.map((m) => {
              const c = cargas[m.id]!;
              return (
                <div key={m.id} role="status" className="space-y-1">
                  <p className="text-sm font-bold text-obra-grafite">
                    {c.fase === "baixando" ? "Baixando" : "Abrindo"} {m.nome} {m.revisao} ·{" "}
                    {formatarTamanho(m.tamanho_frag ?? 0)}
                  </p>
                  <div className="h-2 overflow-hidden rounded-full bg-obra-fundo">
                    <div
                      className="h-full bg-obra-laranja transition-all"
                      style={{ width: `${Math.round(c.fracao * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* painel: árvore ou propriedades (lateral no computador, folha inferior no celular) */}
        {painel && (
          <aside
            className="absolute inset-x-0 bottom-0 z-20 flex max-h-[60%] flex-col rounded-t-3xl bg-obra-card shadow-obra md:inset-x-auto md:bottom-2 md:right-2 md:top-14 md:max-h-none md:w-80 md:rounded-2xl"
            aria-label={painel === "arvore" ? "Árvore do modelo" : "Propriedades"}
          >
            <div className="flex items-center gap-2 border-b border-obra-borda px-4 py-2">
              <h2 className="flex-1 font-extrabold text-obra-grafite">
                {painel === "arvore" ? "Modelo" : "Propriedades"}
              </h2>
              {painel === "props" && (
                <button
                  type="button"
                  className="obra-link text-xs"
                  onClick={() => setPainel("arvore")}
                >
                  Ver árvore
                </button>
              )}
              <button
                type="button"
                className="obra-icone-btn"
                aria-label="Fechar painel"
                onClick={() => {
                  setPainel(null);
                  if (painel === "props") void v?.selecionar(null);
                }}
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {painel === "props" ? (
                !props ? (
                  <p className="text-sm text-obra-suave">Carregando propriedades…</p>
                ) : (
                  <div className="space-y-4">
                    {elemento && <AcoesElemento el={elemento} />}
                    {props.map((s) => (
                      <section key={s.titulo}>
                        <h3 className="mb-1 text-xs font-extrabold uppercase tracking-wide text-obra-suave">
                          {s.titulo}
                        </h3>
                        <dl className="divide-y divide-obra-borda text-sm">
                          {s.linhas.map((l, k) => (
                            <div key={k} className="flex gap-3 py-1.5">
                              <dt className="w-2/5 shrink-0 text-obra-suave">{l.rotulo}</dt>
                              <dd className="min-w-0 flex-1 break-words font-bold text-obra-grafite">
                                {l.valor}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1" role="group" aria-label="Agrupar por">
                    {(
                      [
                        ["pav", "Pavimentos"],
                        ["cat", "Categorias"],
                      ] as const
                    ).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={aba === k}
                        onClick={() => setAba(k)}
                        className={`min-h-11 rounded-xl border text-sm font-bold ${aba === k ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda text-obra-suave"}`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  {prontos.map((m) => {
                    const info = infos[m.id];
                    if (!info) return null;
                    const grupos: GrupoArvore[] =
                      aba === "pav"
                        ? arvorePorPavimento(info.arvore, info.pavimentos, (x) =>
                            info.categoriaDe.get(x),
                          )
                        : arvorePorCategoria(info.porCategoria);
                    return (
                      <section key={m.id} className="space-y-1">
                        {prontos.length > 1 && (
                          <label className="flex min-h-11 items-center gap-2 font-bold text-obra-grafite">
                            <input
                              type="checkbox"
                              className="h-5 w-5 accent-obra-laranja"
                              checked={visivel[m.id] ?? true}
                              onChange={(e) => {
                                setVisivel((x) => ({ ...x, [m.id]: e.target.checked }));
                                v?.modeloVisivel(m.id, e.target.checked);
                              }}
                            />
                            {rotuloDisciplina(m.disciplina)} · {m.nome} {m.revisao}
                          </label>
                        )}
                        {grupos.length === 0 && (
                          <p className="text-xs text-obra-suave">Sem itens para mostrar.</p>
                        )}
                        <ul className="space-y-0.5">
                          {grupos.map((g) => (
                            <ItemArvore
                              key={g.chave}
                              g={g}
                              oculto={(k) => ocultos.has(`${m.id}|${k}`)}
                              onAlternar={(x) => void alternarGrupo(m.id, x)}
                              onIsolar={(x) => {
                                setOcultos(new Set());
                                void v?.isolar(m.id, x.ids);
                              }}
                            />
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
      {modelos && modelos.length > 0 && (
        <p className="mt-2 px-1 text-xs text-obra-suave">
          <Box className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          {modelos
            .map((m) => `${m.nome} ${m.revisao} (${formatarTamanho(m.tamanho_frag ?? 0)})`)
            .join(" · ")}{" "}
          ·{" "}
          <Link
            to="/empreendimentos/$id/modelos"
            params={{ id: modelos[0]!.empreendimento_id }}
            className="obra-link"
          >
            Modelos do empreendimento
          </Link>
        </p>
      )}
    </div>
  );
}

function Botao({
  rotulo,
  ativo = false,
  desabilitado = false,
  onClick,
  children,
}: {
  rotulo: string;
  ativo?: boolean;
  desabilitado?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desabilitado}
      aria-pressed={ativo}
      className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold shadow-sm transition disabled:opacity-40 ${ativo ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda bg-obra-card/95 text-obra-grafite"}`}
    >
      {children}
      {rotulo}
    </button>
  );
}

function ItemArvore({
  g,
  oculto,
  onAlternar,
  onIsolar,
}: {
  g: GrupoArvore;
  oculto: (chave: string) => boolean;
  onAlternar: (g: { chave: string; ids: number[] }) => void;
  onIsolar: (g: { ids: number[] }) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const Linha = ({
    x,
    nivel,
  }: {
    x: { chave: string; rotulo: string; ids: number[] };
    nivel: number;
  }) => (
    <div className={`flex items-center gap-1 ${nivel ? "pl-5" : ""}`}>
      <button
        type="button"
        className="obra-icone-btn shrink-0"
        aria-label={`${oculto(x.chave) ? "Mostrar" : "Ocultar"} ${x.rotulo}`}
        onClick={() => onAlternar(x)}
      >
        {oculto(x.chave) ? (
          <EyeOff className="h-4 w-4 text-obra-suave" aria-hidden />
        ) : (
          <Eye className="h-4 w-4" aria-hidden />
        )}
      </button>
      <button
        type="button"
        className={`min-h-11 min-w-0 flex-1 truncate text-left text-sm ${nivel ? "" : "font-bold"} ${oculto(x.chave) ? "text-obra-suave" : "text-obra-grafite"}`}
        onClick={() => (nivel === 0 && g.filhos.length ? setAberto(!aberto) : onIsolar(x))}
      >
        {x.rotulo} <span className="text-xs font-normal text-obra-suave">({x.ids.length})</span>
      </button>
      <button
        type="button"
        className="obra-icone-btn shrink-0"
        aria-label={`Isolar ${x.rotulo}`}
        onClick={() => onIsolar(x)}
      >
        <Focus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
  return (
    <li>
      <Linha x={g} nivel={0} />
      {aberto && g.filhos.map((f) => <Linha key={f.chave} x={f} nivel={1} />)}
    </li>
  );
}
