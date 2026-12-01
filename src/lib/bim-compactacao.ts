// Compactação do IFC original antes de enviar (gzip do próprio navegador, sem dependência): o IFC
// é texto e costuma cair para 10–20% do tamanho, então o limite de arquivo do Supabase passa a
// valer para o compactado. O .frag (o que o visualizador abre) não é compactado.
export const SUFIXO_GZIP = ".gz";
export const estaCompactado = (caminho: string | null | undefined) =>
  !!caminho?.endsWith(SUFIXO_GZIP);

async function passarPor(dados: Blob, transformacao: CompressionStream | DecompressionStream) {
  return new Response(dados.stream().pipeThrough(transformacao)).blob();
}

export const compactar = (dados: Blob) => passarPor(dados, new CompressionStream("gzip"));

export async function descompactar(dados: Blob | Uint8Array): Promise<Uint8Array> {
  const blob = dados instanceof Blob ? dados : new Blob([dados as Uint8Array<ArrayBuffer>]);
  return new Uint8Array(
    await (await passarPor(blob, new DecompressionStream("gzip"))).arrayBuffer(),
  );
}
