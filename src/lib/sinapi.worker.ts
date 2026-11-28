// Web Worker: lê o XLSX do SINAPI fora da tela (arquivos grandes não travam a página)
// e devolve o resultado já interpretado por lerArquivoSinapi.
import readXlsxFile from "read-excel-file/web-worker";
import type { Celula } from "./importar-cronograma";
import { lerArquivoSinapi, type Uf } from "./sinapi";

export interface PedidoSinapi {
  arquivo: File;
  ufs: Uf[];
  desonerado: boolean;
}
export type RespostaSinapi =
  | { tipo: "progresso"; etapa: string }
  | { tipo: "pronto"; resultado: ReturnType<typeof lerArquivoSinapi>; totalIgnoradas: number }
  | { tipo: "erro"; mensagem: string };

const ctx = self as unknown as {
  postMessage: (m: RespostaSinapi) => void;
  onmessage: ((e: MessageEvent<PedidoSinapi>) => void) | null;
};

ctx.onmessage = async (e) => {
  try {
    ctx.postMessage({
      tipo: "progresso",
      etapa: "Abrindo o arquivo (pode levar alguns segundos)…",
    });
    const planilhas = await readXlsxFile(e.data.arquivo);
    ctx.postMessage({
      tipo: "progresso",
      etapa: `Interpretando ${planilhas.length} abas…`,
    });
    const abas = planilhas.map((p) => ({ nome: p.sheet, dados: p.data as Celula[][] }));
    const resultado = lerArquivoSinapi(abas, { ufs: e.data.ufs, desonerado: e.data.desonerado });
    const totalIgnoradas = resultado.ignoradas.length;
    // a lista de ignoradas pode ser enorme: manda só as primeiras para mostrar
    resultado.ignoradas = resultado.ignoradas.slice(0, 500);
    ctx.postMessage({ tipo: "pronto", resultado, totalIgnoradas });
  } catch (err) {
    ctx.postMessage({
      tipo: "erro",
      mensagem:
        err instanceof Error && err.message
          ? `Não foi possível ler o arquivo: ${err.message}`
          : "Não foi possível ler o arquivo.",
    });
  }
};
