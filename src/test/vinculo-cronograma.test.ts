import { describe, expect, it } from "vitest";
import {
  alturaPavimento,
  camposDaReimportacao,
  casarImportacao,
  chavePavimento,
  chaveTorre,
  datasReais,
  extrairChaves,
  nomeSemLocal,
  paresParaFundir,
  regrasDe,
  rotuloDaAtividade,
  rotuloPavimento,
  semRegras,
  type AtividadeSeq,
  type Candidata,
  type LinhaParaVinculo,
  chavesDaObra,
  classificarVinculos,
  cronogramaAntigo,
  atividadesSemSequencia,
  lotesNaoReconhecidos,
  pavimentoDaTarefa,
} from "@/lib/vinculo-cronograma";

const SEQ: AtividadeSeq[] = [
  { codigo: "ap.alvenaria", nome: "Elevação Alvenaria", frente: "apartamento" },
  { codigo: "ap.contrapiso", nome: "Contrapiso", frente: "apartamento" },
];

describe("pavimento", () => {
  it.each([
    ["12º Pav.", "pav:12"],
    ["12 PAV", "pav:12"],
    ["12º Pavimento", "pav:12"],
    ["Pavimento 12", "pav:12"],
    ["Alvenaria - 12º Pav.", "pav:12"],
    ["3o andar", "pav:3"],
    ["12", "pav:12"],
    ["Térreo", "terreo"],
    ["Pavimento térreo", "terreo"],
    ["Subsolo 1", "subsolo:1"],
    ["Subsolo", "subsolo:1"],
    ["2º Subsolo", "subsolo:2"],
    ["SS2", "subsolo:2"],
    ["Cobertura", "cobertura"],
    ["Barrilete", "barrilete"],
    ["Caixa d'água", "caixa_dagua"],
    ["Caixa dágua superior", "caixa_dagua"],
    ["Alvenaria", null],
    ["Pavimento tipo", null],
  ])("%s → %s", (texto, chave) => {
    expect(chavePavimento(texto)).toBe(chave);
  });

  it("rótulo e ordem de cima para baixo", () => {
    expect(rotuloPavimento("pav:1")).toBe("01º Pav.");
    expect(rotuloPavimento("caixa_dagua")).toBe("Caixa d'água");
    const ordem = [
      "terreo",
      "pav:2",
      "subsolo:2",
      "cobertura",
      "pav:10",
      "barrilete",
      "subsolo:1",
      "caixa_dagua",
    ].sort((a, b) => alturaPavimento(b) - alturaPavimento(a));
    expect(ordem).toEqual([
      "cobertura",
      "caixa_dagua",
      "barrilete",
      "pav:10",
      "pav:2",
      "terreo",
      "subsolo:1",
      "subsolo:2",
    ]);
  });
});

describe("atividade e torre", () => {
  it("tira o pavimento do nome", () => {
    expect(nomeSemLocal("Alvenaria - 12º Pav.")).toBe("Alvenaria");
    expect(nomeSemLocal("Contrapiso 3º pavimento")).toBe("Contrapiso");
    expect(nomeSemLocal("Reboco interno (Torre A)")).toBe("Reboco interno");
  });

  it("torre/bloco", () => {
    expect(chaveTorre("Torre A - 3º pav")).toBe("torre a");
    expect(chaveTorre("BLOCO 2")).toBe("bloco 2");
    expect(chaveTorre("Alvenaria")).toBeNull();
  });

  it("pelo nome, pela sequência, pelo código e pelas regras", () => {
    const r = semRegras();
    const item = (nome: string, extra: Partial<Parameters<typeof extrairChaves>[0]> = {}) =>
      extrairChaves({ nome, codigoSequencia: "", local: [], ancestrais: [], ...extra }, SEQ, r);
    expect(item("Contrapiso - 5º Pav.")).toEqual({
      torre: "",
      pavimento: "pav:5",
      atividade: "ap.contrapiso",
    });
    expect(item("Gesso liso 5º pavimento").atividade).toBe("gesso liso");
    expect(item("Qualquer", { codigoSequencia: "ap.alvenaria" }).atividade).toBe("ap.alvenaria");
    const comRegra = extrairChaves(
      { nome: "Alv. vedação 12 PAV", codigoSequencia: "", local: [], ancestrais: [] },
      SEQ,
      regrasDe([
        { tipo: "atividade", de: "alv vedacao", para: "ap.alvenaria" },
        { tipo: "pavimento", de: "12 pav", para: "pav:12" },
      ]),
    );
    expect(comRegra).toEqual({ torre: "", pavimento: "pav:12", atividade: "ap.alvenaria" });
  });

  it("pela EAP: pavimento-pai com atividade-filha, e atividade-pai com pavimento-filho", () => {
    const r = semRegras();
    expect(
      extrairChaves(
        {
          nome: "Contrapiso",
          codigoSequencia: "",
          local: [],
          ancestrais: ["8º Pavimento", "Torre B"],
        },
        SEQ,
        r,
      ),
    ).toEqual({ torre: "torre b", pavimento: "pav:8", atividade: "ap.contrapiso" });
    expect(
      extrairChaves(
        {
          nome: "8º Pavimento",
          codigoSequencia: "",
          local: [],
          ancestrais: ["Elevação Alvenaria", "Estrutura"],
        },
        SEQ,
        r,
      ),
    ).toEqual({ torre: "", pavimento: "pav:8", atividade: "ap.alvenaria" });
  });

  it("pelo local da tarefa (o local vence o nome)", () => {
    expect(
      extrairChaves(
        {
          nome: "Contrapiso",
          codigoSequencia: "",
          local: ["Torre A", "3º pavimento"],
          ancestrais: [],
        },
        SEQ,
        semRegras(),
      ),
    ).toEqual({ torre: "torre a", pavimento: "pav:3", atividade: "ap.contrapiso" });
  });

  it("rótulo da atividade", () => {
    expect(rotuloDaAtividade("ap.alvenaria", SEQ)).toBe("Elevação Alvenaria");
    expect(rotuloDaAtividade("gesso liso", SEQ, "Gesso liso - 5º Pav.")).toBe("Gesso liso");
  });
});

const c = (
  id: string,
  uid: string | null,
  pav: string,
  ativ: string,
  inicio = "2027-01-01",
  termino = "2027-01-10",
): Candidata => ({
  id,
  uid,
  torre: "",
  pavimento: pav,
  atividade: ativ,
  inicio,
  termino,
});

describe("casamento na reimportação", () => {
  it("primeiro pelo UID, depois pela chave; empate fica com as datas mais próximas", () => {
    const existentes = [
      c("t1", "10", "pav:1", "alv"),
      c("t2", null, "pav:2", "alv", "2027-01-01", "2027-01-10"),
      c("t3", null, "pav:2", "alv", "2027-03-01", "2027-03-10"),
      c("t4", "99", "pav:9", "alv"),
    ];
    const r = casarImportacao(
      [
        {
          chave: "10",
          torre: "",
          pavimento: "pav:7",
          atividade: "outra",
          inicio: "2027-01-01",
          termino: "2027-01-02",
        },
        {
          chave: "20",
          torre: "",
          pavimento: "pav:2",
          atividade: "alv",
          inicio: "2027-03-02",
          termino: "2027-03-12",
        },
        {
          chave: "30",
          torre: "",
          pavimento: "pav:5",
          atividade: "alv",
          inicio: "2027-01-01",
          termino: "2027-01-02",
        },
      ],
      existentes,
    );
    expect(r.pares.get("10")).toBe("t1"); // UID vence mesmo com chave diferente
    expect(r.pares.get("20")).toBe("t3"); // datas mais próximas
    expect(r.pares.has("30")).toBe(false); // novo: cria
    expect(r.porUid).toBe(1);
    expect(r.porChave).toBe(1);
    expect(r.foraDoCronograma).toEqual(["t4"]); // sumiu do arquivo: fica, sem vínculo
  });

  it("reimportar o mesmo arquivo casa tudo pelo UID e não cria nada", () => {
    const existentes = [c("a", "1", "pav:1", "alv"), c("b", "2", "pav:2", "alv")];
    const r = casarImportacao(
      existentes.map((e) => ({ ...e, chave: e.uid! })),
      existentes,
    );
    expect(r.pares.size).toBe(2);
    expect(r.porUid).toBe(2);
    expect(r.foraDoCronograma).toEqual([]);
  });

  it("uma linha com UID que ainda está no arquivo não é pega pela chave de outro item", () => {
    const r = casarImportacao(
      [
        {
          chave: "1",
          torre: "",
          pavimento: "pav:1",
          atividade: "alv",
          inicio: "2027-01-01",
          termino: "2027-01-10",
        },
        {
          chave: "2",
          torre: "",
          pavimento: "pav:1",
          atividade: "alv",
          inicio: "2027-01-01",
          termino: "2027-01-10",
        },
      ],
      [c("a", "1", "pav:1", "alv")],
    );
    expect(r.pares.get("1")).toBe("a");
    expect(r.pares.has("2")).toBe(false);
  });

  it("a reimportação muda datas e EAP, nunca o % executado", () => {
    const campos = camposDaReimportacao({
      uid: "5",
      inicio: "2027-02-01",
      termino: "2027-02-09",
      marco: false,
      ordem: 4,
    });
    expect(campos).toMatchObject({
      inicio: "2027-02-01",
      termino: "2027-02-09",
      ordem_eap: 4,
      fora_do_cronograma_em: null,
    });
    expect(campos).not.toHaveProperty("executado");
    expect(
      camposDaReimportacao({
        uid: "6",
        inicio: "2027-02-01",
        termino: "2027-02-01",
        marco: true,
        ordem: null,
      }).tipo,
    ).toBe("marco");
  });
});

describe("fundir tarefas do Prazo com itens do cronograma", () => {
  it("pela chave, datas mais próximas, sem repetir tarefa", () => {
    const pares = paresParaFundir(
      [
        c("i1", "1", "pav:1", "alv"),
        c("i2", "2", "pav:1", "alv", "2027-05-01", "2027-05-05"),
        c("i3", "3", "", "alv"),
      ],
      [c("t1", null, "pav:1", "alv", "2027-05-02", "2027-05-06"), c("t2", null, "pav:1", "alv")],
    );
    expect(pares).toEqual([
      { item: "i1", tarefa: "t2" },
      { item: "i2", tarefa: "t1" },
    ]);
  });
});

describe("realizado", () => {
  it("início real = primeiro avanço com % > 0", () => {
    const m = datasReais([
      { tarefa_id: "a", data: "2027-01-05", executado: 10 },
      { tarefa_id: "a", data: "2027-01-03", executado: 0 },
      { tarefa_id: "a", data: "2027-01-04", executado: 5 },
    ]);
    expect(m.get("a")).toBe("2027-01-04");
    expect(m.has("b")).toBe(false);
  });
});

describe("obra inteira", () => {
  const linha = (id: string, extra: Partial<LinhaParaVinculo> = {}): LinhaParaVinculo => ({
    id,
    nome: id,
    tipo: "tarefa",
    origem: "importacao",
    uid_externo: id,
    codigo_sequencia: "",
    local_id: null,
    pai_id: null,
    torre: "",
    pavimento: "",
    atividade_chave: "",
    chave_manual: false,
    fora_do_cronograma_em: null,
    ...extra,
  });

  it("chaves pela EAP e pelo local; resumo fica fora; corrigida à mão não muda", () => {
    const ls = [
      linha("r", { tipo: "resumo", nome: "Torre A" }),
      linha("p", { tipo: "resumo", nome: "5º Pavimento", pai_id: "r" }),
      linha("t", { nome: "Contrapiso", pai_id: "p" }),
      linha("l", { nome: "Contrapiso", local_id: "loc" }),
      linha("m", {
        nome: "Contrapiso 1º pav",
        chave_manual: true,
        pavimento: "pav:9",
        atividade_chave: "x",
      }),
    ];
    const ch = chavesDaObra(ls, () => ["Torre B", "2º pavimento"], SEQ, semRegras());
    expect(ch.has("r")).toBe(false);
    expect(ch.get("t")).toEqual({
      torre: "torre a",
      pavimento: "pav:5",
      atividade: "ap.contrapiso",
    });
    expect(ch.get("l")).toEqual({
      torre: "torre b",
      pavimento: "pav:2",
      atividade: "ap.contrapiso",
    });
    expect(ch.get("m")).toEqual({ torre: "", pavimento: "pav:9", atividade: "x" });
  });

  it("três listas: vinculados, sem chave e fora do cronograma (item apagado ou tarefa avulsa)", () => {
    const r = classificarVinculos([
      linha("ok", { pavimento: "pav:1", atividade_chave: "a" }),
      linha("sem", { pavimento: "", atividade_chave: "a" }),
      linha("apagado", {
        pavimento: "pav:1",
        atividade_chave: "a",
        fora_do_cronograma_em: "2027-01-01",
      }),
      linha("manual", {
        origem: "manual",
        uid_externo: null,
        pavimento: "pav:1",
        atividade_chave: "a",
      }),
      linha("res", { tipo: "resumo" }),
    ]);
    expect(r.vinculados.map((l) => l.id)).toEqual(["ok"]);
    expect(r.semChave.map((l) => l.id)).toEqual(["sem"]);
    expect(r.foraDoCronograma.map((l) => l.id)).toEqual(["apagado", "manual"]);
    // obra sem cronograma importado: a tarefa manual não é "sem vínculo"
    const s = classificarVinculos([
      linha("manual", {
        origem: "manual",
        uid_externo: null,
        pavimento: "pav:1",
        atividade_chave: "a",
      }),
    ]);
    expect(s.vinculados).toHaveLength(1);
  });
});

describe("substituir o cronograma", () => {
  const l = (id: string, extra: Partial<LinhaParaVinculo> = {}) => ({
    id,
    tipo: "tarefa",
    origem: "importacao",
    uid_externo: id,
    pai_id: null as string | null,
    ...extra,
  });

  it("apaga itens e resumos do cronograma (inclusive os sem vínculo) e mantém as tarefas avulsas", () => {
    const r = cronogramaAntigo(
      [
        l("res", { tipo: "resumo" }),
        l("a", { pai_id: "res" }),
        l("b", { pai_id: "res" }),
        l("obsoleta"), // ficou "fora do cronograma" numa reimportação
        l("fundida", { origem: "manual" }), // tarefa do Prazo vinculada a um item (tem UID)
        l("manual", { origem: "manual", uid_externo: null, pai_id: "res" }),
        l("seq", { origem: "sequencia", uid_externo: null }),
      ],
      new Set(["a", "fundida", "manual"]),
    );
    expect(r.apagar.sort()).toEqual(["a", "b", "fundida", "obsoleta", "res"]);
    expect(r).toMatchObject({ tarefas: 4, resumos: 1, comAvanco: 2, soltar: ["manual"] });
  });

  it("obra sem cronograma importado: nada sai", () => {
    expect(
      cronogramaAntigo([l("m", { origem: "manual", uid_externo: null })], new Set()).apagar,
    ).toEqual([]);
  });
});

describe("pavimento da tarefa (para mostrar)", () => {
  const locais = [
    {
      id: "t",
      empreendimento_id: "e",
      pai_id: null,
      tipo: "torre" as const,
      nome: "Torre A",
      ordem: 1,
    },
    {
      id: "p",
      empreendimento_id: "e",
      pai_id: "t",
      tipo: "pavimento" as const,
      nome: "12º pavimento",
      ordem: 12,
    },
    {
      id: "u",
      empreendimento_id: "e",
      pai_id: "p",
      tipo: "unidade" as const,
      nome: "Apto 1201",
      ordem: 1,
    },
  ];
  it("o do vínculo; senão pelo local (unidade → pavimento); senão pelo nome", () => {
    expect(pavimentoDaTarefa({ pavimento: "terreo", local_id: "u", nome: "x" }, locais)).toBe(
      "terreo",
    );
    expect(pavimentoDaTarefa({ pavimento: "", local_id: "u", nome: "Pintura" }, locais)).toBe(
      "pav:12",
    );
    expect(pavimentoDaTarefa({ local_id: null, nome: "Alvenaria - 3º Pav." }, locais)).toBe(
      "pav:3",
    );
    expect(pavimentoDaTarefa({ local_id: "t", nome: "Fachada" }, locais)).toBe("");
  });
});

describe("texto do lote", () => {
  const base = {
    id: "x",
    nome: "Alvenaria",
    tipo: "tarefa",
    origem: "importacao",
    uid_externo: "1",
    codigo_sequencia: "",
    local_id: null,
    pai_id: null,
    torre: "",
    pavimento: "",
    atividade_chave: "",
    chave_manual: false,
    fora_do_cronograma_em: null,
  };
  it("o lote vira pavimento mesmo sem local cadastrado, e a regra da obra vale para ele", () => {
    const ch = chavesDaObra(
      [
        { ...base, id: "a", local_texto: "10º PAV OESTE" },
        { ...base, id: "b", local_texto: "SS2" },
        { ...base, id: "c", local_texto: "FL LAT DIR – 9º AO 5º PVTO" },
      ],
      () => [],
      [],
      regrasDe([{ tipo: "pavimento", de: "fl lat dir 9 ao 5 pvto", para: "pav:5" }]),
    );
    expect(ch.get("a")!.pavimento).toBe("pav:10");
    expect(ch.get("b")!.pavimento).toBe("subsolo:2");
    expect(ch.get("c")!.pavimento).toBe("pav:5");
  });

  it("lista os lotes não reconhecidos, com a quantidade", () => {
    expect(
      lotesNaoReconhecidos([
        { tipo: "tarefa", pavimento: "", local_texto: "GERAL" },
        { tipo: "tarefa", pavimento: "", local_texto: "geral" },
        { tipo: "tarefa", pavimento: "", local_texto: "CANTEIRO" },
        { tipo: "tarefa", pavimento: "pav:2", local_texto: "2º PAV" },
        { tipo: "resumo", pavimento: "", local_texto: "X" },
        { tipo: "tarefa", pavimento: "", local_texto: "" },
      ]),
    ).toEqual([
      { texto: "GERAL", qtd: 2 },
      { texto: "CANTEIRO", qtd: 1 },
    ]);
  });
});

describe("atividades do cronograma sem vínculo com a sequência", () => {
  it("agrupa pela chave, com exemplo e quantidade; as já ligadas ficam de fora", () => {
    const l = (nome: string, atividade_chave: string, extra = {}) => ({
      nome,
      tipo: "tarefa",
      atividade_chave,
      fora_do_cronograma_em: null as string | null,
      ...extra,
    });
    expect(
      atividadesSemSequencia(
        [
          l("CHAP INT - 2º PAV", "chap int"),
          l("CHAP INT - 3º PAV", "chap int"),
          l("PRUM HID - 2º PAV", "prum hid"),
          l("ESTRUTURA - 2º PAV", "ap.estrutura"),
          l("Resumo", "x", { tipo: "resumo" }),
          l("Sumiu", "y", { fora_do_cronograma_em: "2027-01-01" }),
        ],
        new Set(["ap.estrutura"]),
      ),
    ).toEqual([
      { chave: "chap int", exemplo: "CHAP INT", qtd: 2 },
      { chave: "prum hid", exemplo: "PRUM HID", qtd: 1 },
    ]);
  });
});
