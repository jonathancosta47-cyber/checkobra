// Conversão (IFC → Fragments, num Web Worker) e envio do .frag de um modelo; usado no envio novo
// e no "Tentar de novo". Em erro, grava a mensagem no modelo (status "erro").
import type { FaseEnvio } from "./bim";
import { atualizarModelo, baixarArquivo, enviarArquivo, type ModeloBim } from "./bim-store";

export interface Progresso {
  fase: FaseEnvio;
  fracao: number;
  mensagem?: string;
}

// Converte e envia o .frag de um modelo cujo IFC já está no bucket (ou à mão).
export async function converterEEnviar(
  m: ModeloBim,
  ifc: ArrayBuffer | null,
  onProgresso: (p: Progresso) => void,
): Promise<ModeloBim> {
  try {
    let bytes = ifc;
    if (!bytes) {
      if (!m.arquivo_ifc_path) throw new Error("O IFC original não foi enviado.");
      onProgresso({ fase: "convertendo", fracao: 0, mensagem: "Baixando o IFC enviado…" });
      bytes = (await baixarArquivo(m.arquivo_ifc_path)).buffer as ArrayBuffer;
    }
    await atualizarModelo(m.id, { status: "convertendo", mensagem_erro: "" });
    const { converterIfc } = await import("@/lib/bim-conversao");
    const { promessa } = converterIfc(bytes.slice(0), (f) =>
      onProgresso({ fase: "convertendo", fracao: f }),
    );
    const frag = await promessa;
    onProgresso({ fase: "enviando_frag", fracao: 0 });
    const caminho = await enviarArquivo(
      m,
      "frag",
      new Blob([frag as Uint8Array<ArrayBuffer>]),
      (f) => onProgresso({ fase: "enviando_frag", fracao: f }),
    );
    const pronto = await atualizarModelo(m.id, {
      status: "pronto",
      arquivo_frag_path: caminho,
      tamanho_frag: frag.byteLength,
      mensagem_erro: "",
    });
    onProgresso({ fase: "pronto", fracao: 1 });
    return pronto;
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    await atualizarModelo(m.id, { status: "erro", mensagem_erro: mensagem.slice(0, 500) }).catch(
      () => undefined,
    );
    onProgresso({ fase: "erro", fracao: 0, mensagem });
    throw e;
  }
}
