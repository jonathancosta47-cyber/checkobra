// Converte um IFC em Fragments num Web Worker (no navegador de quem envia), com progresso, e lê os
// pavimentos do IFC.
import type { PavimentoLido, RespostaConversor } from "@/workers/bim-conversor.worker";

export type { PavimentoLido };

export function converterIfc(bytes: ArrayBuffer, onProgresso: (fracao: number) => void) {
  const worker = new Worker(new URL("../workers/bim-conversor.worker.ts", import.meta.url), {
    type: "module",
  });
  const promessa = new Promise<{ frag: Uint8Array; pavimentos: PavimentoLido[] }>((ok, erro) => {
    worker.onmessage = (e: MessageEvent<RespostaConversor>) => {
      const r = e.data;
      if (r.tipo === "progresso") onProgresso(r.fracao);
      else if (r.tipo === "pronto") {
        worker.terminate();
        ok({ frag: new Uint8Array(r.frag), pavimentos: r.pavimentos });
      } else {
        worker.terminate();
        erro(new Error(r.mensagem || "Falha na conversão do IFC."));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      erro(new Error(e.message || "Falha na conversão do IFC."));
    };
  });
  worker.postMessage({ bytes }, [bytes]);
  return { promessa, cancelar: () => worker.terminate() };
}
