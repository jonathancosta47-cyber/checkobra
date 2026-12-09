// Modo TV: atualiza a cada 5 minutos e rola a matriz sozinha (desce devagar, espera e volta ao topo).
import { useEffect, type RefObject } from "react";

export const ATUALIZAR_MS = 5 * 60 * 1000;

export function useAtualizacao(ativo: boolean, atualizar: () => void) {
  useEffect(() => {
    if (!ativo) return;
    const t = window.setInterval(atualizar, ATUALIZAR_MS);
    return () => window.clearInterval(t);
  }, [ativo, atualizar]);
}

export function useAutoRolagem(ref: RefObject<HTMLElement | null>, ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let pausa = 0;
    const t = window.setInterval(() => {
      const el = ref.current;
      if (!el) return;
      if (pausa > 0) {
        pausa--;
        return;
      }
      const fim = el.scrollHeight - el.clientHeight;
      if (fim <= 0) return;
      if (el.scrollTop >= fim - 1) {
        el.scrollTop = 0;
        pausa = 60; // ~6 s parado no topo
      } else {
        el.scrollTop = Math.min(fim, el.scrollTop + 1);
        if (el.scrollTop >= fim - 1) pausa = 60;
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [ref, ativo]);
}
