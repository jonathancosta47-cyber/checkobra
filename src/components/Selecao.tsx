// Seleção e exclusão em listas (FVS, Vistorias, RDO, Assistência Técnica): botão "Selecionar",
// barra com "Todos / Excluir / Cancelar", lixeira no cartão e a confirmação. Mesmo jeito da aba
// Documentos de Projetos.
import { useRef, useState, type ReactNode } from "react";
import { CheckSquare, Square, Trash2 } from "lucide-react";
import {
  idsNaTela,
  resultadoExclusao,
  retanguloDoLaco,
  retangulosCruzam,
  type Retangulo,
  type Selecao,
} from "@/lib/selecao";

export function BotaoSelecionar({
  selecao,
  className = "",
}: {
  selecao: Selecao;
  className?: string;
}) {
  if (selecao.ativo) return null;
  return (
    <button
      type="button"
      className={`obra-btn-claro min-h-11 px-3 text-sm ${className}`}
      onClick={selecao.iniciar}
    >
      <CheckSquare className="h-5 w-5" aria-hidden /> Selecionar
    </button>
  );
}

// Barra que aparece no modo seleção. `selecionaveis`: ids visíveis que a pessoa pode excluir.
export function BarraSelecao({
  selecao,
  selecionaveis,
  onExcluir,
  aviso,
}: {
  selecao: Selecao;
  selecionaveis: string[];
  onExcluir: () => void;
  aviso?: string | undefined; // ex.: "RDOs fechados não podem ser excluídos"
}) {
  if (!selecao.ativo) return null;
  const n = selecao.ids.size;
  const todos = selecionaveis.length > 0 && selecionaveis.every((id) => selecao.ids.has(id));
  return (
    <div className="sticky top-2 z-20 space-y-1 rounded-2xl bg-obra-destaque-fundo p-2 shadow-obra">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 px-1 text-sm font-bold text-obra-texto" aria-live="polite">
          {n ? `${n} selecionado${n === 1 ? "" : "s"}` : "Toque nos itens para selecionar"}
        </span>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!selecionaveis.length}
          onClick={() => selecao.definir(todos ? [] : selecionaveis)}
        >
          {todos ? "Limpar" : "Todos"}
        </button>
        <button
          type="button"
          className="obra-btn min-h-11 bg-obra-nc px-3 text-sm text-white"
          disabled={!n}
          aria-label={`Excluir ${n} selecionados`}
          onClick={onExcluir}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Excluir
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={selecao.sair}
        >
          Cancelar
        </button>
      </div>
      {aviso && <p className="px-1 text-xs text-obra-texto-suave">{aviso}</p>}
      <p className="hidden px-1 text-xs text-obra-texto-suave md:block">
        Shift + clique marca um intervalo · Ctrl+A marca todos · arraste o mouse num espaço vazio
        para marcar em bloco · Esc sai da seleção
      </p>
    </div>
  );
}

// Envolve o cartão: no modo seleção vira um botão que marca/desmarca (Shift + clique marca o
// intervalo); fora dele mostra o cartão normal (com o link), a lixeira no canto e, no celular,
// segurar o dedo abre a seleção com ele marcado.
export function ItemSelecionavel({
  selecao,
  id,
  rotulo,
  podeExcluir,
  onExcluir,
  children,
  className = "",
}: {
  selecao: Selecao;
  id: string;
  rotulo: string; // nome do item para leitores de tela
  podeExcluir: boolean;
  onExcluir: () => void;
  children: ReactNode; // o cartão (com o link)
  className?: string;
}) {
  const marcado = selecao.ids.has(id);
  const toque = useRef<{ timer: number; x: number; y: number } | null>(null);
  const pararToque = () => {
    if (toque.current) clearTimeout(toque.current.timer);
    toque.current = null;
  };
  // os mesmos nos dois modos: o React reaproveita o <li>, e o clique que vem do toque longo
  // chega depois da troca de modo
  const comum = {
    className: `relative min-w-0 ${className}`,
    "data-sel-id": podeExcluir ? id : undefined,
    onClickCapture: (e: React.MouseEvent) => {
      if (selecao.pularClique.current) {
        selecao.pularClique.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (selecao.pularClique.current || toque.current) e.preventDefault();
    },
  };
  if (selecao.ativo) {
    // o cartão fica por baixo, inerte (não navega); um botão transparente por cima marca/desmarca
    // (botão ao lado do cartão, não em volta: link ou botão dentro de botão não é HTML válido)
    return (
      <li {...comum}>
        <div
          inert
          className={`pointer-events-none rounded-obra ${marcado ? "ring-4 ring-obra-nc" : ""} ${
            podeExcluir ? "" : "opacity-50"
          }`}
        >
          {children}
        </div>
        <button
          type="button"
          className="absolute inset-0 z-10 rounded-obra text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-obra-acao disabled:cursor-not-allowed"
          aria-pressed={marcado}
          aria-label={`Selecionar ${rotulo}`}
          disabled={!podeExcluir}
          title={podeExcluir ? undefined : "Você não pode excluir este item"}
          onClick={(e) => {
            if (e.shiftKey && selecao.ancora.current)
              selecao.marcarIntervalo(
                idsNaTela(e.currentTarget.closest("[data-sel-area]") ?? document),
                id,
              );
            else selecao.alternar(id);
          }}
        >
          <span className="absolute left-2 top-2 rounded-lg bg-obra-card p-1 shadow-obra">
            {marcado ? (
              <CheckSquare className="h-6 w-6 text-obra-nc" aria-hidden />
            ) : (
              <Square className="h-6 w-6 text-obra-texto-suave" aria-hidden />
            )}
          </span>
        </button>
      </li>
    );
  }
  return (
    <li
      {...comum}
      onPointerDown={(e) => {
        selecao.pularClique.current = false;
        if (!podeExcluir || e.pointerType === "mouse") return;
        // toque longo: entra na seleção com este item marcado
        const timer = window.setTimeout(() => {
          toque.current = null;
          selecao.pularClique.current = true;
          selecao.iniciarCom(id);
          navigator.vibrate?.(30);
        }, 550);
        toque.current = { timer, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const t = toque.current;
        if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) pararToque();
      }}
      onPointerUp={pararToque}
      onPointerCancel={pararToque}
    >
      {children}
      {podeExcluir && (
        <button
          type="button"
          className="obra-icone-btn absolute right-2 top-2 z-10 bg-obra-card shadow-obra"
          aria-label={`Excluir ${rotulo}`}
          title="Excluir"
          onClick={onExcluir}
        >
          <Trash2 className="h-5 w-5 text-obra-nc" aria-hidden />
        </button>
      )}
    </li>
  );
}

// Área da lista onde vale o laço: arrastar o mouse num espaço vazio marca os itens que o
// retângulo toca (com Shift/Ctrl soma aos já marcados) e abre a seleção sozinha.
export function AreaSelecao({
  selecao,
  habilitado,
  children,
  className = "",
}: {
  selecao: Selecao;
  habilitado: boolean; // há itens que a pessoa pode excluir
  children: ReactNode;
  className?: string;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [laco, setLaco] = useState<Retangulo | null>(null);
  const iniciarLaco = (e: React.PointerEvent) => {
    if (!habilitado || e.pointerType !== "mouse" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("li, button, a, input, select, textarea, label")) return;
    e.preventDefault();
    const base = e.shiftKey || e.ctrlKey || e.metaKey ? [...selecao.ids] : [];
    const x0 = e.clientX;
    const y0 = e.clientY;
    const mover = (ev: PointerEvent) => {
      const r = retanguloDoLaco(x0, y0, ev.clientX, ev.clientY);
      if (r.right - r.left < 6 && r.bottom - r.top < 6) return; // só um clique
      setLaco(r);
      const ids = [...(area.current?.querySelectorAll<HTMLElement>("[data-sel-id]") ?? [])]
        .filter((el) => retangulosCruzam(r, el.getBoundingClientRect()))
        .map((el) => el.dataset["selId"]!);
      if (!selecao.ativo) selecao.iniciar();
      selecao.definir([...base, ...ids]);
      if (ids.length) selecao.ancora.current = ids[ids.length - 1]!;
    };
    const soltar = () => {
      setLaco(null);
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };
  return (
    <div ref={area} data-sel-area className={className} onPointerDown={iniciarLaco}>
      {children}
      {laco && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-40 rounded-md border-2 border-dashed border-obra-acao text-obra-acao"
          style={{
            left: laco.left,
            top: laco.top,
            width: laco.right - laco.left,
            height: laco.bottom - laco.top,
            backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)",
          }}
        />
      )}
    </div>
  );
}

// Confirmação da exclusão. `excluir` devolve quantos o banco apagou.
export function ConfirmarExclusao({
  titulo,
  texto,
  quantidade,
  excluir,
  onCancelar,
  onFeito,
}: {
  titulo: string;
  texto: string; // o que é apagado junto
  quantidade: number;
  excluir: () => Promise<number>;
  onCancelar: () => void;
  onFeito: (mensagem: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const confirmar = async () => {
    setOcupado(true);
    setErro("");
    try {
      const r = resultadoExclusao(quantidade, await excluir());
      if (r.erro) {
        setErro(r.erro);
        setOcupado(false);
        return;
      }
      onFeito(r.mensagem);
    } catch {
      setErro("Não foi possível excluir. Verifique a internet e tente de novo.");
      setOcupado(false);
    }
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onCancelar()}
    >
      <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <h2 className="break-words font-extrabold text-obra-grafite">{titulo}</h2>
        <p className="text-sm text-obra-texto-suave">{texto} Não dá para desfazer.</p>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className="obra-btn min-h-12 flex-1 bg-obra-nc text-white"
            disabled={ocupado}
            onClick={() => void confirmar()}
            autoFocus
          >
            <Trash2 className="h-5 w-5" aria-hidden />
            {ocupado ? "Excluindo…" : quantidade === 1 ? "Excluir" : `Excluir ${quantidade}`}
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-12 px-4"
            disabled={ocupado}
            onClick={erro ? () => onFeito("") : onCancelar}
          >
            {erro ? "Fechar" : "Cancelar"}
          </button>
        </div>
      </div>
    </div>
  );
}
