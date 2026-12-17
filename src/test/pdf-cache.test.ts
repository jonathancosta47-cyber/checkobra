import { afterEach, describe, expect, it, vi } from "vitest";
import { baixarComProgresso, guardarNoAparelho, lerDoAparelho } from "@/lib/pdf-cache";
import { LIMITE_BAIXAR_INTEIRO_MB } from "@/lib/pdf-projetos";

const resposta = (partes: Uint8Array[], cabecalhos: Record<string, string> = {}, status = 200) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of partes) c.enqueue(p);
        c.close();
      },
    }),
    { status, headers: cabecalhos },
  );

afterEach(() => vi.unstubAllGlobals());

describe("baixarComProgresso", () => {
  it("junta as partes e avisa o progresso com o total", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        resposta([new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])], { "Content-Length": "5" }),
      ),
    );
    const avisos: [number, number][] = [];
    const dados = await baixarComProgresso("https://x/a.pdf", (r, t) => avisos.push([r, t]));
    expect([...new Uint8Array(dados!)]).toEqual([1, 2, 3, 4, 5]);
    expect(avisos).toEqual([
      [2, 5],
      [5, 5],
    ]);
  });

  it("devolve null quando o arquivo é grande demais para baixar inteiro", async () => {
    const grande = String(LIMITE_BAIXAR_INTEIRO_MB * 1024 * 1024 + 1);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => resposta([], { "Content-Length": grande })),
    );
    expect(await baixarComProgresso("https://x/a.pdf", () => {})).toBeNull();
  });

  it("falha quando o servidor recusa", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => resposta([], {}, 403)),
    );
    await expect(baixarComProgresso("https://x/a.pdf", () => {})).rejects.toThrow("403");
  });
});

describe("PDF no aparelho sem Cache Storage", () => {
  it("não quebra: só não guarda", async () => {
    expect("caches" in window).toBe(false); // jsdom não tem Cache Storage
    await guardarNoAparelho("a/b.pdf", new Blob([new Uint8Array([1])]));
    expect(await lerDoAparelho("a/b.pdf")).toBeNull();
  });
});
