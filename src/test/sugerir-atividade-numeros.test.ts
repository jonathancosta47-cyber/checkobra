// Casamento do nome importado com o sequenciamento: números, ordinais, frações e etapas não podem
// juntar tarefas diferentes (ex.: "DW (2/2)" × "Pint. 2ª demão").
import { describe, expect, it } from "vitest";
import { sugerirAtividade } from "@/lib/importar-cronograma";

describe("sugerirAtividade com números e etapas", () => {
  it("DW (2/2) e Pint. 2ª demão não caem na mesma atividade", () => {
    const dw = sugerirAtividade("DW (2/2)");
    const pint = sugerirAtividade("Pint. 2ª demão");
    expect(pint).not.toBe("");
    expect(dw).not.toBe(pint);
  });
});

describe("números, etapas e abreviações", () => {
  it.each([
    ["DW (1/2)", "ap.drywall-perfil"],
    ["DW perfil", "ap.drywall-perfil"],
    ["Guias/montantes drywall", "ap.drywall-perfil"],
    ["DW (2/2)", "ap.drywall-chapa"],
    ["DW chapa", "ap.drywall-chapa"],
    ["Fechamento drywall", "ap.drywall-chapa"],
    ["Pint. 1ª demão", "ap.massa-pintura-1"],
    ["Massa corrida", "ap.massa-pintura-1"],
    ["M.CORR/1ª DEMÃO", "ap.massa-pintura-1"],
    ["Pint. 2ª demão", "ap.pintura-2"],
    ["Pint 2° demão", "ap.pintura-2"],
    ["PINT 2ª DEMÃO", "ap.pintura-2"],
    ["Pintura 2ª demão", "ap.pintura-2"],
    ["Retoque", "ap.retoque-pintura"],
    ["3ª demão", "ap.retoque-pintura"],
    ["ALV EXT/INT", "ap.alvenaria"],
    ["EMB INT", "ap.emboco-int"],
    ["Contrap. área úmida", "ap.contrapiso-umida"],
  ])("%s → %s", (nome, codigo) => {
    expect(sugerirAtividade(nome)).toBe(codigo);
  });

  it("Pintura 1ª demão × Pintura 2ª demão: números diferentes não casam", () => {
    expect(sugerirAtividade("Pintura 1ª demão")).toBe("ap.massa-pintura-1");
    expect(sugerirAtividade("Pintura 2ª demão")).toBe("ap.pintura-2");
  });

  it("DW (1/2) × DW (2/2) em atividades diferentes", () => {
    expect(sugerirAtividade("DW (1/2)")).not.toBe(sugerirAtividade("DW (2/2)"));
  });

  it("nome que cita outra frente não vai para a do apartamento", () => {
    expect(sugerirAtividade("PINT 2ª DEMÃO HALL")).not.toBe("ap.pintura-2");
    expect(sugerirAtividade("M.CORR/1ª DEMÃO HALL")).not.toBe("ap.massa-pintura-1");
  });

  it("número sozinho não é palavra em comum", () => {
    expect(sugerirAtividade("2")).toBe("");
    expect(sugerirAtividade("Etapa 2/2")).toBe("");
  });

  it("casos que já passavam continuam", () => {
    expect(sugerirAtividade("Alvenaria")).toBe("ap.alvenaria");
    expect(sugerirAtividade("Emboço interno")).toBe("ap.emboco-int");
    expect(sugerirAtividade("Estrutura")).toBe("ap.estrutura");
  });
});

describe("nomes reais da obra (abreviados)", () => {
  it.each([
    ["IMP INT", "ap.imperm-umida"],
    ["CERAM PAR", "ap.ceramica"],
    ["CONTPISO A.M", "ap.contrapiso-umida"],
    ["CONTPISO SAC", "sac.contrapiso"],
    ["FORRO SAC", "sac.forro-gesso"],
    ["FORROS", "ap.forro-gesso"],
    ["FORRO HALL", "hall.forro"],
    ["PORCE PISO", ""],
    ["PORCE PISO HALL", "hall.porcelanato"],
    ["TAMP/CUB", "ap.tampos"],
  ])("%s → %s", (nome, codigo) => {
    expect(sugerirAtividade(nome)).toBe(codigo);
  });
});
