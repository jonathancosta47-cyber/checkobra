// Conversão (IFC → Fragments, num Web Worker) e envio do .frag de um modelo; usado no envio novo
// e no "Tentar de novo". Em erro, grava a mensagem no modelo (status "erro").
import { formatarTamanho, limiteEnvioBytes, type FaseEnvio } from "./bim";
import {
  atualizarModelo,
  baixarArquivo,
  enviarArquivo,
  listarModelos,
  listarPavimentosBim,
  salvarPavimentosBim,
  type ModeloBim,
} from "./bim-store";
import { listarLocais } from "./empreendimentos-store";
import { normalizarNome, sugerirCasamento } from "./bim-estrutura";
import type { PavimentoLido } from "./bim-conversao";
import { descompactar, estaCompactado } from "./bim-compactacao";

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
      const baixado = await baixarArquivo(m.arquivo_ifc_path);
      bytes = (estaCompactado(m.arquivo_ifc_path) ? await descompactar(baixado) : baixado)
        .buffer as ArrayBuffer;
    }
    await atualizarModelo(m.id, { status: "convertendo", mensagem_erro: "" });
    const { converterIfc } = await import("@/lib/bim-conversao");
    const { promessa } = converterIfc(bytes.slice(0), (f) =>
      onProgresso({ fase: "convertendo", fracao: f }),
    );
    const { frag, pavimentos } = await promessa;
    onProgresso({ fase: "enviando_frag", fracao: 0 });
    const limite = limiteEnvioBytes(import.meta.env["VITE_BIM_LIMITE_MB"] as string | undefined);
    if (frag.byteLength > limite)
      throw new Error(
        `O modelo convertido ficou com ${formatarTamanho(frag.byteLength)} e passa do limite de ${formatarTamanho(limite)} por arquivo do plano.`,
      );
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
    // pavimentos do IFC com a sugestão de casamento (a pessoa confere depois)
    await registrarPavimentos(pronto, pavimentos).catch(() => undefined);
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

// Grava os pavimentos do IFC com a sugestão de casamento. Numa nova revisão, reaproveita o que a
// revisão anterior já tinha ligado (mesmo GlobalId ou mesmo nome); senão, sugere pelos pavimentos
// da estrutura quando o empreendimento tem uma torre só.
export async function registrarPavimentos(m: ModeloBim, lidos: PavimentoLido[]) {
  if (!lidos.length) return;
  const anteriores = (await listarModelos(m.empreendimento_id)).filter(
    (x) => x.grupo_id === m.grupo_id && x.id !== m.id,
  );
  const ligadosAntes = anteriores.length
    ? (await Promise.all(anteriores.map((x) => listarPavimentosBim(x.id))))
        .flat()
        .filter((p) => p.local_id)
    : [];
  const locais = await listarLocais([m.empreendimento_id]);
  const torres = locais.filter((l) => l.tipo === "torre");
  const candidatos = locais
    .filter((l) => l.tipo === "pavimento" && (torres.length <= 1 || l.pai_id === null))
    .map((l) => ({ id: l.id, nome: l.nome, ordem: l.ordem }));
  const sugestao = new Map(
    sugerirCasamento(
      lidos.map((p) => ({ localId: p.localId, nome: p.nome, elevacao: p.elevacao })),
      candidatos,
    ).map((c) => [c.storeyLocalId, c.localId]),
  );
  await salvarPavimentosBim(
    m.id,
    lidos.map((p) => {
      const antes = ligadosAntes.find(
        (a) =>
          (p.globalId && a.global_id === p.globalId) ||
          normalizarNome(a.nome_ifc) === normalizarNome(p.nome),
      );
      return {
        storey_local_id: p.localId,
        global_id: p.globalId,
        nome_ifc: p.nome,
        elevacao: p.elevacao,
        local_id: antes?.local_id ?? sugestao.get(p.localId) ?? null,
      };
    }),
  );
}
