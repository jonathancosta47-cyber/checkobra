// PDFs de Projetos guardados no aparelho (Cache Storage do navegador). A chave é o caminho no
// Storage, que nunca muda de conteúdo (leva a data do envio), então o arquivo guardado vale para
// sempre. Abrir de novo não baixa nada. Sai do aparelho ao passar do limite (os usados há mais
// tempo primeiro) e ao sair da conta.
import {
  LIMITE_BAIXAR_INTEIRO_MB,
  LIMITE_CACHE_MB,
  lerIndiceCache,
  sobrasDoCache,
  type IndiceCache,
} from "./pdf-projetos";

const NOME = "checkobra-pdf-v1";
const INDICE = "checkobra:pdf-cache";
const MB = 1024 * 1024;

const disponivel = () => typeof window !== "undefined" && "caches" in window;
const pedido = (chave: string) =>
  new Request(`${window.location.origin}/__pdf-cache__/${encodeURIComponent(chave)}`);

function lerIndice(): IndiceCache {
  try {
    return lerIndiceCache(localStorage.getItem(INDICE));
  } catch {
    return {};
  }
}
function gravarIndice(i: IndiceCache) {
  try {
    localStorage.setItem(INDICE, JSON.stringify(i));
  } catch {
    /* sem espaço: só deixa de guardar o índice */
  }
}

export async function lerDoAparelho(chave: string): Promise<ArrayBuffer | null> {
  if (!disponivel()) return null;
  try {
    const r = await (await caches.open(NOME)).match(pedido(chave));
    if (!r) return null;
    const dados = await r.arrayBuffer();
    const i = lerIndice();
    i[chave] = { tam: dados.byteLength, uso: Date.now() };
    gravarIndice(i);
    return dados;
  } catch {
    return null;
  }
}

export async function guardarNoAparelho(chave: string, dados: Blob | ArrayBuffer) {
  if (!disponivel()) return;
  const blob = dados instanceof Blob ? dados : new Blob([dados], { type: "application/pdf" });
  if (blob.size > LIMITE_BAIXAR_INTEIRO_MB * MB) return;
  try {
    const cache = await caches.open(NOME);
    await cache.put(
      pedido(chave),
      new Response(blob, {
        headers: { "Content-Type": "application/pdf", "Content-Length": String(blob.size) },
      }),
    );
    const i = lerIndice();
    i[chave] = { tam: blob.size, uso: Date.now() };
    for (const k of sobrasDoCache(i, LIMITE_CACHE_MB * MB)) {
      await cache.delete(pedido(k));
      delete i[k];
    }
    gravarIndice(i);
  } catch {
    /* cota do navegador cheia ou modo privado: segue sem guardar */
  }
}

export async function tirarDoAparelho(chave: string) {
  try {
    const i = lerIndice();
    delete i[chave];
    gravarIndice(i);
    if (disponivel()) await (await caches.open(NOME)).delete(pedido(chave));
  } catch {
    /* nada a tirar */
  }
}

export async function limparPdfsDoAparelho() {
  try {
    localStorage.removeItem(INDICE);
    if (disponivel()) await caches.delete(NOME);
  } catch {
    /* nada a limpar */
  }
}

// Baixa o PDF inteiro avisando o progresso. Devolve null quando o arquivo é grande demais para
// baixar de uma vez (aí o pdf.js lê por partes).
export async function baixarComProgresso(
  url: string,
  onProgresso: (recebido: number, total: number) => void,
  sinal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const r = await fetch(url, sinal ? { signal: sinal } : {});
  if (!r.ok) throw new Error(`Falha ao baixar o PDF (${r.status}).`);
  const total = Number(r.headers.get("Content-Length")) || 0;
  if (total > LIMITE_BAIXAR_INTEIRO_MB * MB) {
    void r.body?.cancel();
    return null;
  }
  if (!r.body) return r.arrayBuffer();
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let recebido = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    recebido += value.byteLength;
    onProgresso(recebido, total);
  }
  const tudo = new Uint8Array(recebido);
  let pos = 0;
  for (const p of partes) {
    tudo.set(p, pos);
    pos += p.byteLength;
  }
  return tudo.buffer;
}
