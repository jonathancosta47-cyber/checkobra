// Versão nova publicada com o app aberto: os pedaços de código (chunks) da versão antiga deixam
// de existir no site (404) e a próxima tela que precisa de um deles falha. Em vez de mostrar a
// tela de erro, o app recarrega uma vez para pegar a versão nova (com trava contra loop).

const PADROES = [
  /failed to fetch dynamically imported module/i, // Chrome
  /importing a module script failed/i, // Safari
  /error loading dynamically imported module/i, // Firefox
  /unable to preload css/i,
  /chunkloaderror|loading chunk \S+ failed/i,
  /is not a valid javascript mime type/i, // o 404 devolve HTML no lugar do .js
  /'text\/html' is not a valid/i,
];

export function ehErroDeVersao(erro: unknown): boolean {
  if (!erro) return false;
  const texto =
    erro instanceof Error
      ? `${erro.name} ${erro.message}`
      : typeof erro === "object" && "message" in erro
        ? String((erro as { message: unknown }).message)
        : String(erro);
  return PADROES.some((p) => p.test(texto));
}

const CHAVE = "checkobra:recarregado-em";
const INTERVALO_MINIMO_MS = 15_000;

// Recarrega se não recarregou há pouco (senão um 404 de verdade viraria um loop).
export function podeRecarregar(ultimo: number | null, agora: number) {
  return ultimo === null || agora - ultimo > INTERVALO_MINIMO_MS;
}

export function recarregarParaVersaoNova(): boolean {
  if (typeof window === "undefined") return false;
  let ultimo: number | null = null;
  try {
    const v = sessionStorage.getItem(CHAVE);
    ultimo = v ? Number(v) : null;
  } catch {
    /* sem armazenamento: recarrega mesmo assim */
  }
  const agora = Date.now();
  if (!podeRecarregar(ultimo, agora)) return false;
  try {
    sessionStorage.setItem(CHAVE, String(agora));
  } catch {
    /* idem */
  }
  window.location.reload();
  return true;
}
