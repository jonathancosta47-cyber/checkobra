// Web Worker: converte IFC em Fragments (IfcImporter do @thatopen/fragments) sem travar a tela.
// O .wasm do web-ifc vem do próprio site (/web-ifc/, copiado de node_modules no build).
import { IfcImporter } from "@thatopen/fragments";

type Pedido = { bytes: ArrayBuffer };
export type RespostaConversor =
  | { tipo: "progresso"; fracao: number }
  | { tipo: "pronto"; frag: ArrayBuffer }
  | { tipo: "erro"; mensagem: string };

const enviar = (r: RespostaConversor, transferir: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(r, transferir);

self.onmessage = async (e: MessageEvent<Pedido>) => {
  try {
    const importer = new IfcImporter();
    importer.wasm = { absolute: true, path: `${self.location.origin}/web-ifc/` };
    let ultima = -1;
    const frag = await importer.process({
      bytes: new Uint8Array(e.data.bytes),
      progressCallback: (p) => {
        const f = Math.round(p * 100) / 100;
        if (f !== ultima) {
          ultima = f;
          enviar({ tipo: "progresso", fracao: f });
        }
      },
    });
    const copia = frag.slice().buffer;
    enviar({ tipo: "pronto", frag: copia }, [copia]);
  } catch (err) {
    enviar({ tipo: "erro", mensagem: err instanceof Error ? err.message : String(err) });
  }
};
