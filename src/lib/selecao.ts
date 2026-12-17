// Seleção em listas (hook) e as mensagens da exclusão em lote (pura, testada).
import { useCallback, useEffect, useRef, useState } from "react";

// ids dos itens selecionáveis na ordem da tela (ItemSelecionavel marca com data-sel-id).
export function idsNaTela(
  raiz: ParentNode | null = typeof document === "undefined" ? null : document,
) {
  if (!raiz) return [];
  return [...raiz.querySelectorAll<HTMLElement>("[data-sel-id]")].map((el) => el.dataset["selId"]!);
}

export function useSelecao() {
  const [ativo, setAtivo] = useState(false);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const ancora = useRef<string | null>(null); // último marcado (Shift + clique)
  const pularClique = useRef(false); // o clique do toque longo não abre nem desmarca
  const sair = useCallback(() => {
    setAtivo(false);
    setIds(new Set());
    ancora.current = null;
  }, []);
  // Ctrl+A (⌘+A) marca todos os da tela; Esc sai (fora de campos e de janelas abertas)
  useEffect(() => {
    if (!ativo) return;
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target;
      if (
        alvo instanceof Element &&
        alvo.closest("input, textarea, select, [contenteditable], [role=dialog]")
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setIds(new Set(idsNaTela(document.querySelector("[data-sel-area]") ?? document)));
      } else if (e.key === "Escape") sair();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [ativo, sair]);
  return {
    ativo,
    ids,
    ancora,
    pularClique,
    iniciar: () => setAtivo(true),
    sair,
    // entra na seleção já com este item marcado (toque longo)
    iniciarCom: (id: string) => {
      setAtivo(true);
      setIds(new Set([id]));
      ancora.current = id;
    },
    alternar: (id: string) => {
      ancora.current = id;
      setIds((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
    },
    // Shift + clique: soma o intervalo entre o último marcado e este
    marcarIntervalo: (ordem: string[], id: string) => {
      const faixa = intervaloSelecao(ordem, ancora.current, id);
      ancora.current = id;
      setIds((s) => new Set([...s, ...faixa]));
    },
    definir: (lista: string[]) => setIds(new Set(lista)),
  };
}
export type Selecao = ReturnType<typeof useSelecao>;

export function resultadoExclusao(pedidos: number, apagados: number) {
  if (apagados >= pedidos)
    return {
      erro: "",
      mensagem: pedidos === 1 ? "Excluído." : `${pedidos} itens excluídos.`,
    };
  const faltam = pedidos - apagados;
  const quais = faltam === 1 ? "1 item não foi excluído" : `${faltam} itens não foram excluídos`;
  return {
    erro: `${apagados ? `${apagados} excluído${apagados === 1 ? "" : "s"}; ` : ""}${quais} (sem permissão ou já apagado${faltam === 1 ? "" : "s"}).`,
    mensagem: "",
  };
}

// Shift + clique: todos entre o último marcado (âncora) e o clicado, na ordem da tela.
export function intervaloSelecao(ordem: string[], ancora: string | null, alvo: string) {
  const fim = ordem.indexOf(alvo);
  if (fim < 0) return [];
  const ini = ancora ? ordem.indexOf(ancora) : -1;
  if (ini < 0) return [alvo];
  return ordem.slice(Math.min(ini, fim), Math.max(ini, fim) + 1);
}

// Laço (retângulo arrastado com o mouse): o retângulo normalizado e se ele toca um cartão.
export interface Retangulo {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export const retanguloDoLaco = (x0: number, y0: number, x1: number, y1: number): Retangulo => ({
  left: Math.min(x0, x1),
  top: Math.min(y0, y1),
  right: Math.max(x0, x1),
  bottom: Math.max(y0, y1),
});
export const retangulosCruzam = (a: Retangulo, b: Retangulo) =>
  a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
