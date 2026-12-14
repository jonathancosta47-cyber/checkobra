import { describe, expect, it } from "vitest";
import { montarEmailNcEmpreiteiro } from "../../supabase/functions/_shared/sst-email";

describe("e-mail de não conformidade ao empreiteiro", () => {
  it("urgente com grave e iminente; escapa o texto; prazo e referência", () => {
    const e = montarEmailNcEmpreiteiro({
      empresa: "Construtora",
      empreiteiro: "Andaimes <SA>",
      obra: "Aurora",
      numero: 7,
      tema: "Trabalho em altura",
      data: "2026-12-13",
      local: "3º pavimento",
      itens: [
        {
          texto: "Guarda-corpo ausente",
          referencia: "NR-18 · Proteção contra quedas",
          gravidade: "grave_iminente",
          observacao: "Borda leste",
          prazo: "2026-12-13",
        },
        {
          texto: "Sinalização",
          referencia: "",
          gravidade: "baixa",
          observacao: "",
          prazo: "2026-12-28",
        },
      ],
    });
    expect(e.assunto).toBe("[URGENTE] Não conformidades de segurança INS-0007 — Aurora");
    expect(e.html).toContain("Andaimes &lt;SA&gt;");
    expect(e.html).toContain("GRAVE E IMINENTE");
    expect(e.html).toContain("NR-18 · Proteção contra quedas");
    expect(e.texto).toContain("prazo 28/12/2026");
  });
});
