// Converte um IFC em Fragments num Web Worker (no navegador de quem envia), com progresso.
import type { RespostaConversor } from "@/workers/bim-conversor.worker";

export function converterIfc(bytes: ArrayBuffer, onProgresso: (fracao: number) => void) {
  const worker = new Worker(new URL("../workers/bim-conversor.worker.ts", import.meta.url), {
    type: "module",
  });
  const promessa = new Promise<Uint8Array>((ok, erro) => {
    worker.onmessage = (e: MessageEvent<RespostaConversor>) => {
      const r = e.data;
      if (r.tipo === "progresso") onProgresso(r.fracao);
      else if (r.tipo === "pronto") {
        worker.terminate();
        ok(new Uint8Array(r.frag));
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
