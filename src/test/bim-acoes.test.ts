import { describe, expect, it } from "vitest";
import { descricaoDoElemento, lerIsolar, modeloParaAbrir, paramIsolar } from "@/lib/bim-acoes";

const G = "2O2Fr$t4X7Zf8NOew3FLOH";
describe("ações do modelo", () => {
  it("texto do elemento para o chamado", () => {
    expect(
      descricaoDoElemento({
        categoria: "IFCWINDOW",
        nome: "Janela 120x100",
        globalId: G,
        pavimento: "3º Pavimento",
      }),
    ).toBe(
      `Elemento do modelo 3D: Janelas "Janela 120x100" · pavimento 3º Pavimento · GlobalId ${G}`,
    );
    expect(descricaoDoElemento({ categoria: "IFCSLAB", nome: " ", globalId: G })).toBe(
      `Elemento do modelo 3D: Lajes · GlobalId ${G}`,
    );
  });
  it("parâmetro isolar: ida e volta, recusa lixo", () => {
    const pav = "11111111-2222-4333-8444-555555555555";
    expect(lerIsolar(paramIsolar({ tipo: "guid", guids: [G, G] }))).toEqual({
      tipo: "guid",
      guids: [G, G],
    });
    expect(lerIsolar(paramIsolar({ tipo: "pav", localId: pav }))).toEqual({
      tipo: "pav",
      localId: pav,
    });
    expect(lerIsolar("guid:abc")).toBeNull();
    expect(lerIsolar("pav:x")).toBeNull();
    expect(lerIsolar(undefined)).toBeNull();
  });
  it("modelo a abrir: vínculo manual; senão revisão mais nova com o pavimento (arquitetura primeiro)", () => {
    const m = (id: string, grupo: string, disc: string, data: string, status = "pronto") => ({
      id,
      grupo_id: grupo,
      disciplina: disc,
      created_at: data,
      status,
    });
    const modelos = [
      m("e1", "e", "estrutura", "2026-12-01"),
      m("a1", "a", "arquitetura", "2026-11-01"),
      m("a2", "a", "arquitetura", "2026-12-02"),
      m("x", "x", "eletrica", "2026-12-03", "erro"),
    ];
    const pavs = [
      { modelo_id: "e1", local_id: "P" },
      { modelo_id: "a1", local_id: "P" },
      { modelo_id: "a2", local_id: "P" },
    ];
    expect(modeloParaAbrir(modelos, pavs, "P", [])).toEqual({
      modeloId: "a2",
      isolar: { tipo: "pav", localId: "P" },
    });
    expect(modeloParaAbrir(modelos, pavs, "P", [{ modelo_id: "e1", global_id: G }])).toEqual({
      modeloId: "e1",
      isolar: { tipo: "guid", guids: [G] },
    });
    expect(modeloParaAbrir(modelos, pavs, "Q", [])).toBeNull();
    expect(modeloParaAbrir(modelos, pavs, null, [])).toBeNull();
  });
});
