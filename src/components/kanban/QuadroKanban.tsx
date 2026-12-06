// Kanban estilo Trello com @dnd-kit: colunas roláveis na horizontal, cartões arrastáveis entre listas
// (mouse, toque com toque longo e teclado: Espaço pega/solta, setas movem, Esc cancela) e listas
// reordenáveis pela alça do cabeçalho. Genérico: usado pela Gestão de Projetos e pela de Suprimentos
// (cada módulo passa a face do cartão em renderCartao).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { avisoWip, porOrdem } from "@/lib/projetos";

export interface ListaKanban {
  id: string;
  nome: string;
  ordem: number;
  limite_wip: number | null;
  conclusao: boolean;
}
export interface CartaoKanban {
  id: string;
  lista_id: string;
  ordem: number;
  titulo: string;
}
type CamposLista = Partial<Pick<ListaKanban, "nome" | "limite_wip" | "conclusao">>;

const PREFIXO = "lista:";
const ehLista = (id: UniqueIdentifier) => String(id).startsWith(PREFIXO);
const idLista = (id: UniqueIdentifier) => String(id).slice(PREFIXO.length);

export interface AcoesKanban<C extends CartaoKanban, L extends ListaKanban> {
  onMover: (cartaoId: string, listaId: string, idsDaLista: string[]) => void;
  onReordenarListas: (idsListas: string[], movida: string) => void;
  onAbrir: (cartao: C) => void;
  onAdicionar?: (listaId: string, titulo: string) => Promise<void>; // sem: não mostra "Adicionar cartão"
  onSalvarLista: (lista: L, campos: CamposLista) => Promise<void>;
  onApagarLista: (lista: L) => Promise<void>;
  onNovaLista: (nome: string) => Promise<void>;
}

function agrupar(listas: ListaKanban[], cartoes: CartaoKanban[]) {
  const r: Record<string, string[]> = {};
  for (const l of listas) r[l.id] = [];
  for (const c of [...cartoes].sort(porOrdem)) r[c.lista_id]?.push(c.id);
  return r;
}

export function QuadroKanban<C extends CartaoKanban, L extends ListaKanban>({
  listas,
  cartoes,
  totalPorLista,
  renderCartao,
  podeGerenciar,
  podeArrastar = true,
  acoes,
}: {
  listas: L[];
  cartoes: C[]; // já filtrados
  totalPorLista: Record<string, number>; // sem filtro (para o WIP)
  renderCartao: (c: C) => ReactNode;
  podeGerenciar: boolean; // listas: criar, configurar, reordenar
  podeArrastar?: boolean; // cartões
  acoes: AcoesKanban<C, L>;
}) {
  const ordenadas = useMemo(() => [...listas].sort(porOrdem), [listas]);
  const base = useMemo(() => agrupar(ordenadas, cartoes), [ordenadas, cartoes]);
  const porId = useMemo(() => new Map(cartoes.map((c) => [c.id, c])), [cartoes]);
  const [itens, setItens] = useState(base);
  const [ordemListas, setOrdemListas] = useState(ordenadas.map((l) => l.id));
  const [ativo, setAtivo] = useState<UniqueIdentifier | null>(null);
  const soltouEm = useRef(0);
  const origem = useRef<string | null>(null);

  useEffect(() => {
    if (ativo === null) {
      setItens(base);
      setOrdemListas(ordenadas.map((l) => l.id));
    }
  }, [base, ordenadas, ativo]);

  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // toque longo para arrastar: o deslizar rápido continua rolando as colunas
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );

  const listaDe = (id: UniqueIdentifier) =>
    ehLista(id) ? idLista(id) : Object.keys(itens).find((l) => itens[l]!.includes(String(id)));

  // cartões: o que está sob o ponteiro (cartão antes da coluna); sem ponteiro (teclado), o mais perto
  const colisao: CollisionDetection = (args) => {
    if (ehLista(args.active.id)) {
      const so = args.droppableContainers.filter((d) => ehLista(d.id));
      return closestCorners({ ...args, droppableContainers: so });
    }
    const sob = pointerWithin(args);
    if (sob.length) {
      const cartoesSob = sob.filter((c) => !ehLista(c.id));
      return cartoesSob.length ? cartoesSob : sob;
    }
    return closestCorners(args);
  };

  const inicio = ({ active }: DragStartEvent) => {
    setAtivo(active.id);
    origem.current = listaDe(active.id) ?? null;
  };

  const sobre = ({ active, over }: DragOverEvent) => {
    if (!over || ehLista(active.id)) return;
    const de = listaDe(active.id);
    const para = listaDe(over.id);
    if (!de || !para || de === para) return;
    setItens((atual) => {
      const origemIds = atual[de]!.filter((x) => x !== active.id);
      const destino = [...atual[para]!];
      // sobre um cartão: entra antes dele, ou depois se o arrastado já passou da metade dele
      const alvo = destino.indexOf(String(over.id));
      const meio = over.rect.top + over.rect.height / 2;
      const passou = (active.rect.current.translated?.top ?? 0) > meio - 1;
      const i = ehLista(over.id) || alvo < 0 ? destino.length : alvo + (passou ? 1 : 0);
      destino.splice(i, 0, String(active.id));
      return { ...atual, [de]: origemIds, [para]: destino };
    });
  };

  const fim = ({ active, over }: DragEndEvent) => {
    soltouEm.current = Date.now();
    setAtivo(null);
    if (!over) {
      setItens(base);
      return;
    }
    if (ehLista(active.id)) {
      const de = ordemListas.indexOf(idLista(active.id));
      const para = ordemListas.indexOf(idLista(over.id));
      if (de < 0 || para < 0 || de === para) return;
      const nova = arrayMove(ordemListas, de, para);
      setOrdemListas(nova);
      acoes.onReordenarListas(nova, idLista(active.id));
      return;
    }
    const lista = listaDe(active.id);
    if (!lista) return;
    let ids = itens[lista]!;
    if (!ehLista(over.id) && listaDe(over.id) === lista) {
      const a = ids.indexOf(String(active.id));
      const b = ids.indexOf(String(over.id));
      if (a !== b) ids = arrayMove(ids, a, b);
    }
    setItens((atual) => ({ ...atual, [lista]: ids }));
    const mudou = lista !== origem.current || ids.join() !== (base[lista] ?? []).join();
    if (mudou) acoes.onMover(String(active.id), lista, ids);
  };

  const nomeLista = (id: string) => listas.find((l) => l.id === id)?.nome ?? "";
  const tituloDe = (id: UniqueIdentifier) =>
    ehLista(id)
      ? `lista ${nomeLista(idLista(id))}`
      : `cartão "${porId.get(String(id))?.titulo ?? ""}"`;
  const onde = (id: UniqueIdentifier | undefined) => {
    if (id === undefined) return "";
    const l = listaDe(id);
    return l ? ` na lista ${nomeLista(l)}` : "";
  };
  const anuncios: Announcements = {
    onDragStart: ({ active }) => `Pegou o ${tituloDe(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${tituloDe(active.id)} sobre ${tituloDe(over.id)}${onde(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Soltou o ${tituloDe(active.id)}${onde(over.id)}.`
        : `Soltou o ${tituloDe(active.id)}.`,
    onDragCancel: ({ active }) => `Cancelou. O ${tituloDe(active.id)} voltou ao lugar.`,
  };

  const listaAtiva = ativo && ehLista(ativo) ? listas.find((l) => l.id === idLista(ativo)) : null;
  const cartaoAtivo = ativo && !ehLista(ativo) ? porId.get(String(ativo)) : null;

  return (
    <DndContext
      sensors={sensores}
      collisionDetection={colisao}
      onDragStart={inicio}
      onDragOver={sobre}
      onDragEnd={fim}
      onDragCancel={() => {
        setAtivo(null);
        setItens(base);
      }}
      accessibility={{
        announcements: anuncios,
        screenReaderInstructions: {
          draggable:
            "Para mover, aperte Espaço, use as setas e aperte Espaço de novo para soltar. Esc cancela. Enter abre o cartão.",
        },
      }}
    >
      <div
        className="-mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-4 sm:snap-none"
        aria-label="Quadro Kanban"
      >
        <SortableContext
          items={ordemListas.map((id) => PREFIXO + id)}
          strategy={horizontalListSortingStrategy}
        >
          {ordemListas.map((id) => {
            const l = listas.find((x) => x.id === id);
            if (!l) return null;
            return (
              <Coluna
                key={id}
                lista={l}
                ids={itens[id] ?? []}
                porId={porId}
                total={totalPorLista[id] ?? 0}
                render={renderCartao}
                podeGerenciar={podeGerenciar}
                podeArrastar={podeArrastar}
                acoes={acoes}
                abrir={(c) => {
                  if (Date.now() - soltouEm.current > 250) acoes.onAbrir(c);
                }}
              />
            );
          })}
        </SortableContext>
        {podeGerenciar && <NovaLista onCriar={acoes.onNovaLista} />}
      </div>
      <DragOverlay>
        {cartaoAtivo ? (
          <div className="rounded-xl border border-obra-borda bg-obra-card p-3 shadow-obra ring-2 ring-obra-laranja">
            {renderCartao(cartaoAtivo)}
          </div>
        ) : listaAtiva ? (
          <div className="w-72 rounded-2xl bg-obra-fundo p-3 font-extrabold text-obra-grafite shadow-obra">
            {listaAtiva.nome}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function Coluna<C extends CartaoKanban, L extends ListaKanban>({
  lista,
  ids,
  porId,
  total,
  render,
  podeGerenciar,
  podeArrastar,
  acoes,
  abrir,
}: {
  lista: L;
  ids: string[];
  porId: Map<string, C>;
  total: number;
  render: (c: C) => ReactNode;
  podeGerenciar: boolean;
  podeArrastar: boolean;
  acoes: AcoesKanban<C, L>;
  abrir: (c: C) => void;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: PREFIXO + lista.id, disabled: !podeGerenciar });
  const [config, setConfig] = useState(false);
  const wip = avisoWip(lista.limite_wip, total);
  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex max-h-[calc(100dvh-15rem)] w-[min(18rem,84vw)] shrink-0 snap-start flex-col rounded-2xl bg-obra-fundo ${
        isDragging ? "opacity-40" : ""
      }`}
      aria-label={`Lista ${lista.nome}`}
    >
      <header className="flex items-center gap-1 px-2 pt-2">
        {podeGerenciar && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            className="flex h-11 w-8 cursor-grab touch-none items-center justify-center rounded-lg text-obra-suave"
            aria-label={`Mover a lista ${lista.nome}`}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        )}
        <h3 className="min-w-0 flex-1 truncate px-1 font-extrabold text-obra-grafite">
          {lista.nome}
          {lista.conclusao && <span className="sr-only"> (lista de conclusão)</span>}
        </h3>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
            wip ? "bg-obra-nc text-white" : "bg-obra-card text-obra-suave"
          }`}
          title={wip ?? undefined}
        >
          {total}
          {lista.limite_wip ? `/${lista.limite_wip}` : ""}
        </span>
        {podeGerenciar && (
          <button
            type="button"
            className="flex h-11 w-9 items-center justify-center rounded-lg text-obra-suave"
            aria-label={`Configurar a lista ${lista.nome}`}
            aria-expanded={config}
            onClick={() => setConfig(!config)}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden />
          </button>
        )}
      </header>
      {wip && <p className="mx-3 mt-1 text-xs font-bold text-obra-nc">{wip}</p>}
      {config && (
        <ConfigLista
          lista={lista}
          temCartoes={total > 0}
          onFechar={() => setConfig(false)}
          onSalvar={(c) => acoes.onSalvarLista(lista, c)}
          onApagar={() => acoes.onApagarLista(lista)}
        />
      )}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="min-h-12 flex-1 space-y-2 overflow-y-auto px-2 py-2">
          {ids.map((id) => {
            const c = porId.get(id);
            return c ? (
              <CartaoArrastavel
                key={id}
                c={c}
                render={render}
                abrir={abrir}
                podeArrastar={podeArrastar}
              />
            ) : null;
          })}
        </ol>
      </SortableContext>
      {acoes.onAdicionar && (
        <AdicionarCartao onAdicionar={(t) => acoes.onAdicionar!(lista.id, t)} />
      )}
    </section>
  );
}

function CartaoArrastavel<C extends CartaoKanban>({
  c,
  render,
  abrir,
  podeArrastar,
}: {
  c: C;
  render: (c: C) => ReactNode;
  abrir: (c: C) => void;
  podeArrastar: boolean;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: c.id,
    disabled: !podeArrastar,
  });
  const teclado = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      abrir(c);
      return;
    }
    listeners?.["onKeyDown"]?.(e);
  };
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "opacity-40" : ""}
    >
      <div
        {...attributes}
        {...listeners}
        onKeyDown={teclado}
        onClick={() => abrir(c)}
        aria-roledescription="cartão arrastável"
        aria-label={`${c.titulo}. Enter abre${podeArrastar ? "; Espaço pega para mover" : ""}.`}
        className="cursor-pointer select-none rounded-xl border border-obra-borda bg-obra-card p-3 shadow-sm transition hover:border-obra-laranja focus-visible:outline-2 focus-visible:outline-obra-laranja"
      >
        {render(c)}
      </div>
    </li>
  );
}

function AdicionarCartao({ onAdicionar }: { onAdicionar: (titulo: string) => Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const adicionar = async () => {
    if (!titulo.trim()) return;
    setSalvando(true);
    setErro("");
    try {
      await onAdicionar(titulo);
      setTitulo("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o cartão.");
    } finally {
      setSalvando(false);
    }
  };
  if (!aberto)
    return (
      <button
        type="button"
        className="m-2 mt-0 flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-bold text-obra-suave hover:bg-obra-card"
        onClick={() => setAberto(true)}
      >
        <Plus className="h-4 w-4" aria-hidden /> Adicionar cartão
      </button>
    );
  return (
    <div className="space-y-2 p-2 pt-0">
      <textarea
        autoFocus
        className="obra-input min-h-16 text-sm"
        placeholder="Título do cartão"
        aria-label="Título do novo cartão"
        value={titulo}
        maxLength={200}
        onChange={(e) => setTitulo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void adicionar();
          }
          if (e.key === "Escape") setAberto(false);
        }}
      />
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn min-h-11 flex-1 text-sm"
          disabled={salvando || !titulo.trim()}
          onClick={() => void adicionar()}
        >
          Adicionar
        </button>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Cancelar"
          onClick={() => setAberto(false)}
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ConfigLista({
  lista,
  temCartoes,
  onFechar,
  onSalvar,
  onApagar,
}: {
  lista: ListaKanban;
  temCartoes: boolean;
  onFechar: () => void;
  onSalvar: (c: CamposLista) => Promise<void>;
  onApagar: () => Promise<void>;
}) {
  const [nome, setNome] = useState(lista.nome);
  const [wip, setWip] = useState(lista.limite_wip ? String(lista.limite_wip) : "");
  const [conclusao, setConclusao] = useState(lista.conclusao);
  const [erro, setErro] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const salvar = async () => {
    const n = wip.trim() ? Math.round(Number(wip)) : null;
    if (n !== null && !(n > 0))
      return setErro("O limite WIP precisa ser um número maior que zero.");
    if (!nome.trim()) return setErro("Dê um nome à lista.");
    try {
      await onSalvar({ nome: nome.trim(), limite_wip: n, conclusao });
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <div className="m-2 space-y-2 rounded-xl bg-obra-card p-3 text-sm">
      <label className="obra-label">
        Nome
        <input
          className="obra-input mt-1"
          value={nome}
          maxLength={80}
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <label className="obra-label">
        Limite WIP (opcional)
        <input
          className="obra-input mt-1"
          inputMode="numeric"
          value={wip}
          placeholder="Sem limite"
          onChange={(e) => setWip(e.target.value.replace(/\D/g, ""))}
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 font-semibold text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={conclusao}
          onChange={(e) => setConclusao(e.target.checked)}
        />
        Lista de conclusão (cartão aqui = concluído)
      </label>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn min-h-11 flex-1 text-sm"
          onClick={() => void salvar()}
        >
          Salvar
        </button>
        <button type="button" className="obra-btn-claro min-h-11 px-3 text-sm" onClick={onFechar}>
          Fechar
        </button>
      </div>
      {!confirmar ? (
        <button
          type="button"
          className="flex min-h-11 items-center gap-1 text-xs font-bold text-obra-nc"
          onClick={() => setConfirmar(true)}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Apagar lista
        </button>
      ) : (
        <div className="space-y-2 rounded-lg bg-obra-nc-fundo p-2">
          <p className="text-xs font-bold text-obra-nc">
            {temCartoes
              ? "A lista tem cartões: eles serão apagados junto. Confirma?"
              : "Apagar esta lista?"}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1 bg-obra-nc text-sm text-white"
              onClick={() =>
                void onApagar().catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                )
              }
            >
              Apagar
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => setConfirmar(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function NovaLista({ onCriar }: { onCriar: (nome: string) => Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const criar = async () => {
    if (!nome.trim()) return;
    await onCriar(nome.trim());
    setNome("");
    setAberto(false);
  };
  return (
    <div className="w-[min(18rem,84vw)] shrink-0 snap-start">
      {aberto ? (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-2">
          <input
            autoFocus
            className="obra-input"
            placeholder="Nome da lista"
            aria-label="Nome da nova lista"
            value={nome}
            maxLength={80}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void criar();
              if (e.key === "Escape") setAberto(false);
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1 text-sm"
              onClick={() => void criar()}
            >
              Criar lista
            </button>
            <button
              type="button"
              className="obra-icone-btn"
              aria-label="Cancelar"
              onClick={() => setAberto(false)}
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="flex min-h-12 w-full items-center gap-1 rounded-2xl border-2 border-dashed border-obra-borda px-3 text-sm font-bold text-obra-suave"
          onClick={() => setAberto(true)}
        >
          <Plus className="h-4 w-4" aria-hidden /> Adicionar lista
        </button>
      )}
    </div>
  );
}
