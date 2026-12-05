import { describe, expect, it } from "vitest";
import {
  agruparRevisoes,
  arvorePorCategoria,
  arvorePorPavimento,
  avisoModeloGrande,
  formatarPropriedades,
  formatarTamanho,
  lerSchemaIfc,
  limiteEnvioBytes,
  nomeSugerido,
  pareceIfc,
  pavimentosDaArvore,
  progressoTotal,
  proximaRevisao,
  rotuloCategoria,
  validarArquivoIfc,
  validarCompactado,
  avisoConversaoPesada,
  ehRecusaDeTamanho,
  LimiteExcedido,
  mensagemLimiteApp,
  mensagemRecusaSupabase,
  oferecePlanoB,
  rotuloLimite,
  type NoEspacial,
} from "@/lib/bim";

const MB = 1024 * 1024;

describe("arquivo", () => {
  it("valida extensão, vazio e limite", () => {
    expect(validarArquivoIfc("projeto.IFC", 3 * MB, 50 * MB)).toBeNull();
    expect(validarArquivoIfc("projeto.ifczip", 3 * MB, 50 * MB)).toMatch(/\.ifc/);
    expect(validarArquivoIfc("planta.dwg", 3 * MB, 50 * MB)).toMatch(/\.ifc/);
    expect(validarArquivoIfc("a.ifc", 0, 50 * MB)).toMatch(/vazio/);
    expect(validarArquivoIfc("a.ifc", 200 * MB, 50 * MB)).toBeNull(); // compactado deve caber
    expect(validarArquivoIfc("a.ifc", 400 * MB, 50 * MB)).toMatch(/cerca de 300 MB/);
    expect(validarArquivoIfc("a.ifc", 400 * MB, limiteEnvioBytes("1024"))).toBeNull();
  });
  it("depois de compactar: confere o tamanho real; aviso de conversão pesada", () => {
    expect(validarCompactado(40 * MB, 50 * MB)).toBeNull();
    expect(validarCompactado(60 * MB, 50 * MB)).toBe(
      "O IFC compactado ficou com 60 MB e o limite configurado no CheckObra é 50 MB. Peça ao administrador para aumentar VITE_BIM_LIMITE_MB (e o limite do Supabase).",
    );
    expect(validarCompactado(60 * MB, limiteEnvioBytes("1024"))).toBeNull();
    expect(avisoConversaoPesada(500 * MB)).toMatch(/computador/);
    expect(avisoConversaoPesada(100 * MB)).toBeNull();
  });
  it("limite pela variável de ambiente, tamanho em português", () => {
    expect(limiteEnvioBytes(undefined)).toBe(50 * MB);
    expect(limiteEnvioBytes("500")).toBe(500 * MB);
    expect(limiteEnvioBytes("x")).toBe(50 * MB);
    expect(formatarTamanho(512)).toBe("512 B");
    expect(formatarTamanho(250_000)).toBe("244 KB");
    expect(formatarTamanho(2.5 * MB)).toBe("2,5 MB");
    expect(formatarTamanho(120 * MB)).toBe("120 MB");
    expect(formatarTamanho(1024 * MB)).toBe("1 GB");
    expect(formatarTamanho(1536 * MB)).toBe("1,5 GB");
    expect(rotuloLimite(limiteEnvioBytes("1024"))).toBe("Limite por arquivo: 1 GB");
    expect(rotuloLimite(limiteEnvioBytes(undefined))).toBe("Limite por arquivo: 50 MB");
  });
  it("limite do app × recusa do Supabase", () => {
    expect(mensagemLimiteApp(80 * MB, 50 * MB, "O modelo convertido")).toMatch(
      /^O modelo convertido ficou com 80 MB e o limite configurado no CheckObra é 50 MB/,
    );
    expect(mensagemRecusaSupabase(120 * MB)).toBe(
      "O Supabase recusou o arquivo: o limite global de arquivo do projeto é menor que 120 MB. Ajuste em Supabase › Storage › Settings › Global file size limit.",
    );
    expect(ehRecusaDeTamanho(413, "")).toBe(true);
    expect(
      ehRecusaDeTamanho(undefined, "tus: unexpected response, response text: Payload too large"),
    ).toBe(true);
    expect(ehRecusaDeTamanho(400, "The object exceeded the maximum allowed size")).toBe(true);
    expect(ehRecusaDeTamanho(401, "invalid JWT")).toBe(false);
    expect(ehRecusaDeTamanho(null, "Failed to fetch")).toBe(false);
  });
  it("plano B só para arquivo grande demais", () => {
    expect(oferecePlanoB(new LimiteExcedido("x", "app"))).toBe(true);
    expect(oferecePlanoB(new LimiteExcedido("x", "supabase"))).toBe(true);
    expect(oferecePlanoB(new Error("rede"))).toBe(false);
  });
  it("cabeçalho e schema do IFC", () => {
    expect(pareceIfc("ISO-10303-21;\nHEADER;")).toBe(true);
    expect(pareceIfc("<!DOCTYPE html>")).toBe(false);
    expect(lerSchemaIfc("FILE_SCHEMA(('IFC4'));")).toBe("IFC4");
    expect(lerSchemaIfc("FILE_SCHEMA (( 'IFC2X3' ));")).toBe("IFC2X3");
    expect(lerSchemaIfc("FILE_SCHEMA(('IFC4X3_ADD2'));")).toBe("IFC4X3");
    expect(lerSchemaIfc("sem cabeçalho")).toBeNull();
    expect(nomeSugerido("Residencial_Aurora_ARQ.ifc")).toBe("Residencial Aurora ARQ");
  });
});

describe("revisões e envio", () => {
  it("próxima revisão", () => {
    expect(proximaRevisao([])).toBe("R00");
    expect(proximaRevisao(["R00", "R01"])).toBe("R02");
    expect(proximaRevisao(["R9"])).toBe("R10");
    expect(proximaRevisao(["Rev 3", "Rev 1"])).toBe("Rev 4");
    expect(proximaRevisao(["Inicial"])).toBe("Inicial 2");
  });
  it("agrupa revisões: a mais nova é a atual; ordena por disciplina", () => {
    const m = (id: string, grupo: string, disc: string, rev: string, data: string) => ({
      id,
      grupo_id: grupo,
      nome: disc,
      disciplina: disc,
      revisao: rev,
      status: "pronto",
      created_at: data,
    });
    const g = agruparRevisoes([
      m("e1", "e1", "estrutura", "R00", "2026-12-01"),
      m("a1", "a1", "arquitetura", "R00", "2026-11-01"),
      m("a2", "a1", "arquitetura", "R01", "2026-12-02"),
    ]);
    expect(g.map((x) => [x.atual.id, x.anteriores.map((a) => a.id)])).toEqual([
      ["a2", ["a1"]],
      ["e1", []],
    ]);
  });
  it("progresso total por fase e aviso de modelo grande no celular", () => {
    expect(progressoTotal("compactando", 0)).toBe(2);
    expect(progressoTotal("enviando_ifc", 0)).toBe(8);
    expect(progressoTotal("enviando_ifc", 1)).toBe(45);
    expect(progressoTotal("convertendo", 0.5)).toBe(68);
    expect(progressoTotal("pronto", 0)).toBe(100);
    expect(avisoModeloGrande(80 * MB, true)).toMatch(/80 MB/);
    expect(avisoModeloGrande(80 * MB, false)).toBeNull();
    expect(avisoModeloGrande(5 * MB, true)).toBeNull();
  });
});

describe("árvore do modelo", () => {
  // formato real do Fragments: nó de categoria (localId nulo) com os itens como filhos
  const raiz: NoEspacial = {
    category: "IFCPROJECT",
    localId: null,
    children: [
      {
        category: null,
        localId: 1,
        children: [
          {
            category: "IFCBUILDINGSTOREY",
            localId: null,
            children: [
              {
                category: null,
                localId: 20,
                children: [
                  {
                    category: "IFCWALL",
                    localId: null,
                    children: [
                      { category: null, localId: 201 },
                      { category: null, localId: 202 },
                    ],
                  },
                  {
                    category: "IFCOPENINGELEMENT",
                    localId: null,
                    children: [{ category: null, localId: 203 }],
                  },
                ],
              },
              {
                category: null,
                localId: 10,
                children: [
                  {
                    category: "IFCSLAB",
                    localId: null,
                    children: [{ category: null, localId: 101 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const nomes = new Map([
    [10, { nome: "Térreo", elevacao: 0 }],
    [20, { nome: "1º Pavimento", elevacao: 3.06 }],
  ]);
  const cat: Record<number, string> = {
    101: "IFCSLAB",
    201: "IFCWALL",
    202: "IFCWALLSTANDARDCASE",
    203: "IFCOPENINGELEMENT",
  };
  it("pavimentos pela elevação, elementos por categoria (sem aberturas)", () => {
    const pavs = pavimentosDaArvore(raiz, nomes);
    expect(pavs.map((p) => p.nome)).toEqual(["Térreo", "1º Pavimento"]);
    const arv = arvorePorPavimento(raiz, pavs, (id) => cat[id]);
    expect(arv[1]).toMatchObject({ rotulo: "1º Pavimento", ids: [201, 202, 203] });
    expect(arv[1]!.filhos).toEqual([
      { chave: "pav:20:Paredes", rotulo: "Paredes", ids: [201, 202] },
    ]);
    expect(arv[0]!.filhos[0]).toMatchObject({ rotulo: "Lajes", ids: [101] });
  });
  it("por categoria junta as variações e tira as não visíveis", () => {
    const arv = arvorePorCategoria({
      IFCWALL: [1],
      IFCWALLSTANDARDCASE: [2],
      IFCSPACE: [3],
      IFCDOOR: [4],
      IFCBEAM: [],
    });
    expect(arv.map((g) => [g.rotulo, g.ids])).toEqual([
      ["Paredes", [1, 2]],
      ["Portas", [4]],
    ]);
    expect(rotuloCategoria("IFCFLOWCONTROLLER")).toBe("FLOWCONTROLLER");
  });
});

describe("propriedades", () => {
  it("identificação, material, psets e quantidades", () => {
    const s = formatarPropriedades({
      _category: { value: "IFCWALLSTANDARDCASE" },
      _guid: { value: "2O2Fr$t4X7Zf8NOew3FLOH" },
      Name: { value: "Parede básica: Alvenaria 14 cm" },
      ContainedInStructure: [{ Name: { value: "Térreo" } }],
      HasAssociations: [
        {
          _category: { value: "IFCMATERIALLAYERSETUSAGE" },
          ForLayerSet: [
            {
              _category: { value: "IFCMATERIALLAYERSET" },
              MaterialLayers: [
                {
                  _category: { value: "IFCMATERIALLAYER" },
                  Material: [
                    { _category: { value: "IFCMATERIAL" }, Name: { value: "Bloco cerâmico" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
      IsDefinedBy: [
        {
          _category: { value: "IFCPROPERTYSET" },
          Name: { value: "Pset_WallCommon" },
          HasProperties: [
            { Name: { value: "IsExternal" }, NominalValue: { value: true } },
            { Name: { value: "LoadBearing" }, NominalValue: { value: false } },
          ],
        },
        {
          _category: { value: "IFCELEMENTQUANTITY" },
          Name: { value: "" },
          Quantities: [
            { Name: { value: "NetSideArea" }, AreaValue: { value: 12.4567 } },
            { Name: { value: "Length" }, LengthValue: { value: 4.2 } },
          ],
        },
      ],
    });
    expect(s[0]!.linhas).toEqual([
      { rotulo: "Nome", valor: "Parede básica: Alvenaria 14 cm" },
      { rotulo: "Categoria", valor: "Paredes" },
      { rotulo: "GlobalId", valor: "2O2Fr$t4X7Zf8NOew3FLOH" },
      { rotulo: "Pavimento", valor: "Térreo" },
      { rotulo: "Material", valor: "Bloco cerâmico" },
    ]);
    expect(s[1]).toEqual({
      titulo: "Pset_WallCommon",
      linhas: [
        { rotulo: "IsExternal", valor: "Sim" },
        { rotulo: "LoadBearing", valor: "Não" },
      ],
    });
    expect(s[2]).toEqual({
      titulo: "Quantidades",
      linhas: [
        { rotulo: "NetSideArea", valor: "12,457 m²" },
        { rotulo: "Length", valor: "4,2 m" },
      ],
    });
  });
});
