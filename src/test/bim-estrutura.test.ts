import { describe, expect, it } from "vitest";
import {
  atividadeDoElemento,
  chaveDoPavimento,
  MAPA_PADRAO,
  mapaEmUso,
  pavimentosParaCriar,
  problemaDaRegra,
  sugerirCasamento,
} from "@/lib/bim-estrutura";
import { catalogoPadrao } from "@/lib/sequenciamento";

describe("pavimentos", () => {
  it("chave do pavimento pelo nome", () => {
    expect(chaveDoPavimento("5º PAV")).toEqual({ tipo: "num", n: 5 });
    expect(chaveDoPavimento("Pavimento 5")).toEqual({ tipo: "num", n: 5 });
    expect(chaveDoPavimento("02 - Floor")).toEqual({ tipo: "num", n: 2 });
    expect(chaveDoPavimento("Térreo")).toEqual({ tipo: "terreo" });
    expect(chaveDoPavimento("01 - Entry Level")).toEqual({ tipo: "terreo" });
    expect(chaveDoPavimento("Sub Level")).toEqual({ tipo: "subsolo", n: 1 });
    expect(chaveDoPavimento("Subsolo 2")).toEqual({ tipo: "subsolo", n: 2 });
    expect(chaveDoPavimento("Roof")).toEqual({ tipo: "cobertura" });
    expect(chaveDoPavimento("Mezanino")).toEqual({ tipo: "outro" });
  });

  it("casamento: nome igual, mesmo pavimento e, o que sobra, pela ordem", () => {
    const ifc = [
      { localId: 1, nome: "Sub Level", elevacao: -2.5 },
      { localId: 2, nome: "01 - Entry Level", elevacao: 0 },
      { localId: 3, nome: "02 - Floor", elevacao: 3.8 },
      { localId: 4, nome: "Mezanino", elevacao: 5 },
      { localId: 5, nome: "Cobertura", elevacao: 11 },
    ];
    const obra = [
      { id: "t", nome: "Térreo", ordem: 2 },
      { id: "s", nome: "Subsolo 1", ordem: 1 },
      { id: "p2", nome: "2º Pavimento", ordem: 3 },
      { id: "x", nome: "Pav. técnico", ordem: 4 },
      { id: "c", nome: "Cobertura", ordem: 5 },
    ];
    expect(sugerirCasamento(ifc, obra)).toEqual([
      { storeyLocalId: 1, localId: "s", motivo: "numero" },
      { storeyLocalId: 2, localId: "t", motivo: "numero" },
      { storeyLocalId: 3, localId: "p2", motivo: "numero" },
      { storeyLocalId: 4, localId: "x", motivo: "ordem" },
      { storeyLocalId: 5, localId: "c", motivo: "nome" },
    ]);
  });

  it("sobrando quantidades diferentes, não chuta; estrutura vazia fica sem casamento", () => {
    const ifc = [
      { localId: 1, nome: "Nível A", elevacao: 0 },
      { localId: 2, nome: "Nível B", elevacao: 3 },
    ];
    expect(
      sugerirCasamento(ifc, [{ id: "a", nome: "Pav. técnico", ordem: 1 }]).map((c) => c.localId),
    ).toEqual([null, null]);
    expect(sugerirCasamento(ifc, []).every((c) => c.localId === null)).toBe(true);
  });

  it("criar pavimentos pela elevação", () => {
    expect(
      pavimentosParaCriar([
        { localId: 2, nome: "1º Pavimento", elevacao: 3 },
        { localId: 1, nome: "Térreo", elevacao: 0 },
        { localId: 3, nome: " ", elevacao: 6 },
      ]),
    ).toEqual([
      { storeyLocalId: 1, nome: "Térreo", ordem: 1 },
      { storeyLocalId: 2, nome: "1º Pavimento", ordem: 2 },
      { storeyLocalId: 3, nome: "Pavimento 3", ordem: 3 },
    ]);
  });
});

describe("mapa categoria → atividade", () => {
  it("regra com palavras do nome/tipo vem antes da geral", () => {
    expect(atividadeDoElemento("IFCWALL", "Parede básica: Alvenaria 14 cm", MAPA_PADRAO)).toBe(
      "ap.alvenaria",
    );
    expect(
      atividadeDoElemento(
        "IFCWALLSTANDARDCASE",
        "Basic Wall: Exterior - 300mm Concrete",
        MAPA_PADRAO,
      ),
    ).toBe("ap.estrutura");
    expect(atividadeDoElemento("IFCSLAB", "Floor: Contrapiso 5 cm", MAPA_PADRAO)).toBe(
      "ap.contrapiso-seco",
    );
    expect(atividadeDoElemento("IFCSLAB", "Laje maciça 12 cm", MAPA_PADRAO)).toBe("ap.estrutura");
    expect(atividadeDoElemento("ifcdoor", "Porta corta-fogo P90", MAPA_PADRAO)).toBe("esc.pcf");
    expect(atividadeDoElemento("IFCCOVERING", "Revestimento cerâmico 30x60", MAPA_PADRAO)).toBe(
      "ap.ceramica",
    );
    expect(atividadeDoElemento("IFCFURNITURE", "Sofá", MAPA_PADRAO)).toBeNull();
    expect(atividadeDoElemento(null, "", MAPA_PADRAO)).toBeNull();
  });
  it("todas as atividades do mapa padrão existem no sequenciamento padrão", () => {
    const codigos = new Set(catalogoPadrao().atividades.map((a) => a.codigo));
    expect(MAPA_PADRAO.filter((r) => !codigos.has(r.atividade)).map((r) => r.atividade)).toEqual(
      [],
    );
  });
  it("mapa da empresa substitui o padrão; validação de regra", () => {
    const empresa = [{ categoria: "IFCWALL", palavras: "", atividade: "ap.drywall-perfil" }];
    expect(atividadeDoElemento("IFCWALL", "x", mapaEmUso(empresa))).toBe("ap.drywall-perfil");
    expect(mapaEmUso([])).toBe(MAPA_PADRAO);
    expect(problemaDaRegra({ categoria: "parede", palavras: "", atividade: "x" }, [])).toMatch(
      /inválida/,
    );
    expect(problemaDaRegra({ categoria: "IFCWALL", palavras: "", atividade: "" }, [])).toMatch(
      /atividade/,
    );
    expect(
      problemaDaRegra({ categoria: "ifcwall", palavras: "", atividade: "x" }, empresa),
    ).toMatch(/Já existe/);
  });
});
