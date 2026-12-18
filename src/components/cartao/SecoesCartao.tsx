// Seções do detalhe de um cartão, iguais em todo módulo com Kanban (Projetos, Agenda e Tarefas):
// checklist com barra de progresso, anexos (arquivo ou foto do celular) e comentários com
// @menção. Cada módulo passa um "adaptador" com as funções que gravam no banco dele.
import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, Camera, CheckSquare, MessageSquare, Paperclip, Trash2 } from "lucide-react";
import {
  completarMencao,
  extrairMencoes,
  sugerirPessoas,
  termoDeMencao,
  type Pessoa,
} from "@/lib/projetos";
import { formatarTamanho } from "@/lib/bim";
import { Avatar } from "@/components/projetos/comum";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

// ───────────── checklist ─────────────

export interface ItemChecklistBase {
  id: string;
  texto: string;
  feito: boolean;
  ordem: number;
}
export interface AdaptadorChecklist<I extends ItemChecklistBase> {
  criar: (texto: string, ordem: number) => Promise<I>;
  marcar: (id: string, feito: boolean) => Promise<void>;
  apagar: (id: string) => Promise<void>;
}

export function Checklist<I extends ItemChecklistBase>({
  itens,
  adaptador,
  onMudou,
}: {
  itens: I[] | null;
  adaptador: AdaptadorChecklist<I>;
  onMudou: (itens: I[]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const lista = itens ?? [];
  const feitos = lista.filter((i) => i.feito).length;
  const adicionar = async () => {
    if (!texto.trim()) return;
    try {
      const novo = await adaptador.criar(texto, (lista.at(-1)?.ordem ?? 0) + 1);
      onMudou([...lista, novo]);
      setTexto("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível adicionar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <CheckSquare className="h-5 w-5" aria-hidden /> Checklist
        {lista.length > 0 && (
          <span className="text-sm font-bold text-obra-suave">
            {feitos}/{lista.length}
          </span>
        )}
      </h3>
      {lista.length > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
          <div
            className="h-full bg-obra-ok"
            style={{ width: `${Math.round((feitos / lista.length) * 100)}%` }}
          />
        </div>
      )}
      <ul className="space-y-1">
        {lista.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <label className="flex min-h-11 flex-1 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={i.feito}
                onChange={(e) => {
                  const feito = e.target.checked;
                  onMudou(lista.map((x) => (x.id === i.id ? { ...x, feito } : x)));
                  adaptador.marcar(i.id, feito).catch(() => {
                    setErro("Não foi possível marcar.");
                    onMudou(lista);
                  });
                }}
              />
              <span className={i.feito ? "text-obra-suave line-through" : "text-obra-grafite"}>
                {i.texto}
              </span>
            </label>
            <button
              type="button"
              className="obra-icone-btn"
              aria-label={`Apagar item ${i.texto}`}
              onClick={() =>
                void adaptador
                  .apagar(i.id)
                  .then(() => onMudou(lista.filter((x) => x.id !== i.id)))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                  )
              }
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          className="obra-input"
          placeholder="Novo item"
          aria-label="Novo item do checklist"
          value={texto}
          maxLength={300}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void adicionar()}
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={() => void adicionar()}
        >
          Adicionar
        </button>
      </div>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

// ───────────── anexos ─────────────

export interface AnexoBase {
  id: string;
  nome: string;
  caminho: string;
  tamanho: number;
  tipo_mime: string;
}
export interface AdaptadorAnexos<A extends AnexoBase> {
  enviar: (arquivo: File) => Promise<A>;
  apagar: (anexo: A) => Promise<void>;
  urls: (caminhos: string[]) => Promise<Record<string, string>>;
  // abrir o anexo (ex.: PDF no visualizador; o resto baixa)
  abrir: (anexo: A) => void;
}
const LIMITE_ANEXO = 50 * 1024 * 1024;

export function Anexos<A extends AnexoBase>({
  anexos,
  adaptador,
  onMudou,
}: {
  anexos: A[] | null;
  adaptador: AdaptadorAnexos<A>;
  onMudou: (a: A[]) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const lista = useMemo(() => anexos ?? [], [anexos]);
  useEffect(() => {
    const fotos = lista.filter((a) => a.tipo_mime.startsWith("image/")).map((a) => a.caminho);
    if (fotos.length) void adaptador.urls(fotos).then(setUrls);
    // o adaptador muda a cada render; basta recarregar quando a lista muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);
  const enviar = async (arquivos: FileList | null) => {
    if (!arquivos?.length) return;
    setEnviando(true);
    setErro("");
    let atual = lista;
    try {
      for (const f of Array.from(arquivos)) {
        if (f.size > LIMITE_ANEXO) throw new Error(`${f.name}: o limite é 50 MB por anexo.`);
        const a = await adaptador.enviar(f);
        atual = [...atual, a];
        onMudou(atual);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível anexar.");
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
      if (camera.current) camera.current.value = "";
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Paperclip className="h-5 w-5" aria-hidden /> Anexos
      </h3>
      <ul className="grid grid-cols-3 gap-2">
        {lista.map((a) => (
          <li key={a.id} className="relative overflow-hidden rounded-xl border border-obra-borda">
            <button
              type="button"
              className="block w-full text-left"
              onClick={() => adaptador.abrir(a)}
            >
              {a.tipo_mime.startsWith("image/") && urls[a.caminho] ? (
                <img src={urls[a.caminho]} alt={a.nome} className="h-20 w-full object-cover" />
              ) : (
                <span className="flex h-20 items-center justify-center bg-obra-fundo text-xs font-bold text-obra-suave">
                  {a.nome.split(".").pop()?.toUpperCase()}
                </span>
              )}
              <span className="block truncate px-1 py-0.5 text-[11px] text-obra-suave">
                {a.nome} · {formatarTamanho(a.tamanho)}
              </span>
            </button>
            <button
              type="button"
              className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-obra-card/90"
              aria-label={`Apagar anexo ${a.nome}`}
              onClick={() =>
                void adaptador
                  .apagar(a)
                  .then(() => onMudou(lista.filter((x) => x.id !== a.id)))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                  )
              }
            >
              <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <input
        ref={entrada}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void enviar(e.target.files)}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void enviar(e.target.files)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => entrada.current?.click()}
        >
          <Paperclip className="h-4 w-4" aria-hidden /> {enviando ? "Enviando…" : "Anexar arquivo"}
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => camera.current?.click()}
        >
          <Camera className="h-4 w-4" aria-hidden /> Tirar foto
        </button>
      </div>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

// ───────────── comentários ─────────────

export interface ComentarioBase {
  id: string;
  autor_id: string | null;
  texto: string;
  mencoes: string[];
  created_at: string;
}
export interface AdaptadorComentarios<C extends ComentarioBase> {
  comentar: (texto: string, mencoes: string[]) => Promise<C>;
  apagar: (id: string) => Promise<void>;
}

export function Comentarios<C extends ComentarioBase>({
  comentarios,
  pessoas,
  nomes,
  usuario,
  podeGerenciar,
  adaptador,
  onMudou,
}: {
  comentarios: C[] | null;
  pessoas: Pessoa[];
  nomes: Map<string, string>;
  usuario: string;
  podeGerenciar: boolean;
  adaptador: AdaptadorComentarios<C>;
  onMudou: (c: C[]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [cursor, setCursor] = useState(0);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const lista = comentarios ?? [];
  const termo = termoDeMencao(texto.slice(0, cursor));
  const sugestoes = termo !== null ? sugerirPessoas(termo, pessoas) : [];
  const escolher = (nome: string) => {
    const antes = completarMencao(texto.slice(0, cursor), nome);
    const novo = antes + texto.slice(cursor);
    setTexto(novo);
    setCursor(antes.length);
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(antes.length, antes.length);
    });
  };
  const enviar = async () => {
    if (!texto.trim()) return;
    try {
      const c = await adaptador.comentar(texto, extrairMencoes(texto, pessoas));
      onMudou([...lista, c]);
      setTexto("");
      setCursor(0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível comentar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <MessageSquare className="h-5 w-5" aria-hidden /> Comentários
      </h3>
      <ol className="space-y-3">
        {lista.map((c) => {
          const autor = (c.autor_id && nomes.get(c.autor_id)) || "Alguém";
          return (
            <li key={c.id} className="flex gap-2">
              <Avatar nome={autor} />
              <div className="min-w-0 flex-1 rounded-xl bg-obra-fundo p-2">
                <p className="text-xs text-obra-suave">
                  <span className="font-bold text-obra-grafite">{autor}</span> ·{" "}
                  {dataHora(c.created_at)}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-obra-grafite">
                  <TextoComMencoes
                    texto={c.texto}
                    pessoas={pessoas.filter((p) => c.mencoes.includes(p.id))}
                  />
                </p>
                {(c.autor_id === usuario || podeGerenciar) && (
                  <button
                    type="button"
                    className="mt-1 text-xs font-bold text-obra-nc"
                    onClick={() =>
                      void adaptador
                        .apagar(c.id)
                        .then(() => onMudou(lista.filter((x) => x.id !== c.id)))
                        .catch(() => setErro("Não foi possível apagar."))
                    }
                  >
                    Apagar
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="relative">
        <textarea
          ref={campo}
          className="obra-input min-h-20"
          placeholder="Escreva um comentário. Use @ para mencionar alguém."
          aria-label="Novo comentário"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setCursor(e.target.selectionStart);
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
        />
        {sugestoes.length > 0 && (
          <ul
            className="absolute inset-x-0 bottom-full z-10 mb-1 rounded-xl border border-obra-borda bg-obra-card p-1 shadow-obra"
            aria-label="Sugestões de menção"
          >
            {sugestoes.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-obra-fundo"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(p.nome)}
                >
                  <AtSign className="h-4 w-4 text-obra-suave" aria-hidden /> {p.nome}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="obra-btn-claro min-h-11 w-full text-sm"
        disabled={!texto.trim()}
        onClick={() => void enviar()}
      >
        Comentar
      </button>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

// Destaca "@Nome" das pessoas mencionadas.
function TextoComMencoes({ texto, pessoas }: { texto: string; pessoas: Pessoa[] }) {
  if (!pessoas.length) return <>{texto}</>;
  const nomes = pessoas.map((p) => p.nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const partes = texto.split(new RegExp(`(@(?:${nomes.join("|")}))`, "gi"));
  return (
    <>
      {partes.map((p, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="text-obra-info">
            {p}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  );
}
