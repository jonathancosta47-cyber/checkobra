import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Local } from "@/lib/empreendimentos";
import {
  casadorDeLocais,
  casarEmpreiteiro,
  chaveDoLocal,
  decodificarTexto,
  detectarSeparador,
  emLotes,
  faltaObrigatoria,
  lerCsv,
  lerData,
  lerMsProject,
  resumosParaGravar,
  lerNumero,
  lerPercentual,
  linhasDaTabela,
  MODELO_CSV,
  montarPrevia,
  resumoPrevia,
  sugerirAtividade,
  sugerirMapa,
  tabelaDaPlanilha,
  tipoDoArquivo,
  validarLinha,
  type LinhaLida,
} from "@/lib/importar-cronograma";

const XML = readFileSync(resolve(__dirname, "fixtures/cronograma-msproject.xml"), "utf8");

const loc = (id: string, tipo: Local["tipo"], pai_id: string | null, nome: string): Local => ({
  id,
  empreendimento_id: "e",
  pai_id,
  tipo,
  nome,
  ordem: 0,
});
const linha = (extra: Partial<LinhaLida> = {}): LinhaLida => ({
  numero: 2,
  chave: "1",
  predecessoras: [],
  agrupador: "",
  pacote: "",
  tarefa: "Tarefa",
  local: "",
  inicio: "2026-03-02",
  termino: "2026-03-06",
  inicioTexto: "02/03/2026",
  terminoTexto: "06/03/2026",
  executado: null,
  peso: null,
  empreiteiro: "",
  ...extra,
});

describe("tipo do arquivo", () => {
  it("reconhece XML, CSV, XLSX e avisa do .mpp", () => {
    expect(tipoDoArquivo("Cronograma.XML")).toBe("xml");
    expect(tipoDoArquivo("plano.csv")).toBe("csv");
    expect(tipoDoArquivo("plano.xlsx")).toBe("xlsx");
    expect(tipoDoArquivo("obra.mpp")).toBe("mpp");
    expect(tipoDoArquivo("foto.jpg")).toBe("desconhecido");
  });
});

describe("MS Project XML (MSPDI)", () => {
  it("resumos viram agrupador e pacote; só as folhas entram; marcos ignorados", () => {
    const r = lerMsProject(XML);
    expect(r.marcos).toBe(1);
    expect(r.resumos).toBe(3); // Estrutura, Apartamento, Revestimentos (o resumo do projeto não conta)
    expect(r.linhas.map((l) => [l.agrupador, l.pacote, l.tarefa])).toEqual([
      ["Estrutura", "", "Concretagem da laje do 5º pavimento"],
      ["Apartamento", "Revestimentos", "Emboço interno"],
      ["Apartamento", "Revestimentos", "Cerâmica paredes e piso"],
      ["Apartamento", "", "Limpeza final"],
    ]);
    expect(r.linhas[0]).toMatchObject({
      inicio: "2026-03-02",
      termino: "2026-03-06",
      executado: 100,
    });
    expect(r.linhas[1]!.executado).toBe(30);
  });

  it("marcos como tarefa de 1 dia, se escolher", () => {
    const r = lerMsProject(XML, "um_dia");
    const marco = r.linhas.find((l) => l.tarefa === "Laje concretada")!;
    expect(marco).toMatchObject({
      inicio: "2026-03-06",
      termino: "2026-03-06",
      agrupador: "Estrutura",
    });
    expect(r.linhas).toHaveLength(5);
  });

  it("EAP: resumos com a mãe certa e as tarefas ligadas ao resumo de cima; marco de verdade", () => {
    const r = lerMsProject(XML, "marco");
    expect(r.estrutura.map((e) => [e.chave, e.nome, e.paiChave, e.nivel])).toEqual([
      ["1", "Estrutura", null, 1],
      ["4", "Apartamento", null, 1],
      ["5", "Revestimentos", "4", 2],
    ]);
    expect(r.linhas.map((l) => [l.tarefa, l.paiChave, !!l.marco])).toEqual([
      ["Concretagem da laje do 5º pavimento", "1", false],
      ["Laje concretada", "1", true],
      ["Emboço interno", "5", false],
      ["Cerâmica paredes e piso", "5", false],
      ["Limpeza final", "4", false],
    ]);
    const marco = r.linhas.find((l) => l.marco)!;
    expect(marco.termino).toBe(marco.inicio);
    // a ordem do arquivo vira a ordem da EAP
    const ordens = r.linhas.map((l) => l.ordem!);
    expect([...ordens].sort((a, b) => a - b)).toEqual(ordens);
  });

  it("resumos para gravar: datas pelas tarefas abaixo, sem resumo vazio, mãe antes da filha", () => {
    const estrutura = [
      { chave: "A", nome: "A", paiChave: null, nivel: 1, ordem: 1, inicio: null, termino: null },
      {
        chave: "B",
        nome: "B",
        paiChave: "A",
        nivel: 2,
        ordem: 2,
        inicio: "2026-03-02",
        termino: "2026-03-20",
      },
      {
        chave: "V",
        nome: "Vazio",
        paiChave: null,
        nivel: 1,
        ordem: 9,
        inicio: "2026-01-01",
        termino: "2026-01-02",
      },
    ];
    const r = resumosParaGravar(estrutura, [
      { paiChave: "B", inicio: "2026-03-05", termino: "2026-03-10" },
      { paiChave: "A", inicio: "2026-02-20", termino: "2026-02-25" },
    ]);
    expect(r.map((x) => [x.chave, x.inicio, x.termino])).toEqual([
      ["A", "2026-02-20", "2026-03-10"],
      ["B", "2026-03-02", "2026-03-20"],
    ]);
  });

  it("erro claro para XML que não é do Project", () => {
    expect(() => lerMsProject("<html><body/></html>")).toThrow(/MS Project/);
    expect(() => lerMsProject("<Project><Tasks>")).toThrow(/corrompido/);
  });
});

describe("CSV", () => {
  it("separador ; com aspas, acentos e linhas vazias", () => {
    const csv =
      'Agrupador;Tarefa;Início;Término\r\n"Estrutura";"Laje; forma e armação";02/03/2026;06/03/2026\r\n\r\nApartamento;"Emboço ""teto""";2026-03-09;2026-03-20\r\n';
    expect(detectarSeparador(csv)).toBe(";");
    const t = lerCsv(csv);
    expect(t.cabecalho).toEqual(["Agrupador", "Tarefa", "Início", "Término"]);
    expect(t.linhas).toEqual([
      ["Estrutura", "Laje; forma e armação", "02/03/2026", "06/03/2026"],
      ["Apartamento", 'Emboço "teto"', "2026-03-09", "2026-03-20"],
    ]);
  });

  it("separador , detectado sozinho", () => {
    const csv = 'Tarefa,Inicio,Fim,% Executado\nAlvenaria,02/03/2026,13/03/2026,"45,5"\n';
    expect(detectarSeparador(csv)).toBe(",");
    const t = lerCsv(csv);
    const ls = linhasDaTabela(t, sugerirMapa(t.cabecalho));
    expect(ls[0]).toMatchObject({
      numero: 2,
      tarefa: "Alvenaria",
      inicio: "2026-03-02",
      termino: "2026-03-13",
      executado: 45.5,
    });
  });

  it("acentos em UTF-8 (com BOM) e em Windows-1252", () => {
    const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Emboço;Término")]);
    expect(decodificarTexto(utf8)).toBe("Emboço;Término");
    // "Emboço;Término" salvo pelo Excel em ANSI: ç = 0xE7, é = 0xE9
    const ansi = new Uint8Array([
      0x45, 0x6d, 0x62, 0x6f, 0xe7, 0x6f, 0x3b, 0x54, 0xe9, 0x72, 0x6d, 0x69, 0x6e, 0x6f,
    ]);
    expect(decodificarTexto(ansi)).toBe("Emboço;Término");
  });

  it("o modelo de planilha tem o cabeçalho certo e 3 linhas de exemplo", () => {
    const t = lerCsv(MODELO_CSV);
    expect(t.cabecalho).toEqual([
      "Id",
      "Agrupador",
      "Pacote",
      "Tarefa",
      "Local",
      "Início",
      "Término",
      "% Executado",
      "Peso",
      "Empreiteiro",
      "Predecessoras",
    ]);
    expect(t.linhas).toHaveLength(3);
    const mapa = sugerirMapa(t.cabecalho);
    expect(Object.values(mapa).every((v) => v !== null)).toBe(true);
    expect(linhasDaTabela(t, mapa).every((l) => validarLinha(l).length === 0)).toBe(true);
  });

  it("predecessoras da planilha (Id + Predecessoras)", () => {
    const t = lerCsv(MODELO_CSV);
    const ls = linhasDaTabela(t, sugerirMapa(t.cabecalho));
    expect(ls.map((l) => [l.chave, l.predecessoras])).toEqual([
      ["1", []],
      ["2", [{ ref: "1", tipo: "TI", defasagem: 0 }]],
      ["3", [{ ref: "2", tipo: "TI", defasagem: 2 }]],
    ]);
  });
});

describe("mapa de colunas", () => {
  it("sugere pelos nomes dos cabeçalhos (sem acento e com sinônimos)", () => {
    const m = sugerirMapa([
      "Nome da tarefa",
      "Data de início",
      "Fim",
      "Pavimento",
      "% concluído",
      "Etapa",
    ]);
    expect(m).toMatchObject({
      tarefa: 0,
      inicio: 1,
      termino: 2,
      local: 3,
      executado: 4,
      agrupador: 5,
    });
    expect(m.peso).toBeNull();
    expect(faltaObrigatoria(m)).toEqual([]);
    expect(faltaObrigatoria(sugerirMapa(["Descrição", "Começo"]))).toEqual(["Término"]);
  });

  it("planilha do XLSX: primeira linha com conteúdo é o cabeçalho; Date do Excel vira data", () => {
    const t = tabelaDaPlanilha([
      [null, null],
      ["Tarefa", "Início"],
      ["Forma", new Date(Date.UTC(2026, 2, 2))],
    ]);
    expect(t.cabecalho).toEqual(["Tarefa", "Início"]);
    expect(lerData(t.linhas[0]![1]!)).toBe("2026-03-02");
  });
});

describe("datas e números", () => {
  it("formato brasileiro e ISO, com ou sem hora", () => {
    expect(lerData("02/03/2026")).toBe("2026-03-02");
    expect(lerData("2/3/26")).toBe("2026-03-02");
    expect(lerData("2026-03-02")).toBe("2026-03-02");
    expect(lerData("2026-03-02T08:00:00")).toBe("2026-03-02");
    expect(lerData("02/03/2026 08:00")).toBe("2026-03-02");
    expect(lerData(46083)).toBe("2026-03-02"); // série do Excel
  });
  it("datas impossíveis ou vazias", () => {
    expect(lerData("31/02/2026")).toBeNull();
    expect(lerData("2026-13-01")).toBeNull();
    expect(lerData("amanhã")).toBeNull();
    expect(lerData("")).toBeNull();
    expect(lerData(null)).toBeNull();
  });
  it("números e percentuais", () => {
    expect(lerNumero("1.234,5")).toBe(1234.5);
    expect(lerNumero("45%")).toBe(45);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("abc")).toBeNaN();
    expect(lerPercentual(0.45)).toBeCloseTo(45); // célula do Excel formatada em %
    expect(lerPercentual("0,5%")).toBe(0.5);
    expect(lerPercentual(100)).toBe(100);
  });
});

describe("casar locais", () => {
  const locais = [
    loc("tA", "torre", null, "Torre A"),
    loc("a5", "pavimento", "tA", "5º pavimento"),
    loc("aT", "pavimento", "tA", "Térreo"),
    loc("a101", "unidade", "a5", "501"),
    loc("tB", "torre", null, "Torre B"),
    loc("b5", "pavimento", "tB", "5º pavimento"),
    loc("pisc", "area_comum", null, "Piscina"),
  ];

  it("chave canônica do pavimento", () => {
    for (const s of ["5º pav", "5 PAV", "Pavimento 5", "5º pavimento", "Pav. 05", "5o andar"])
      expect(chaveDoLocal(s), s).toBe("pav:5");
    expect(chaveDoLocal("Térreo")).toBe("terreo");
    expect(chaveDoLocal("Subsolo")).toBe("subsolo:1");
    expect(chaveDoLocal("Apto 501")).toBe("unid:501");
    expect(chaveDoLocal("Piscina")).toBeNull();
  });

  it("com duas torres, usa a torre escrita no texto; sem ela fica sem local", () => {
    const c = casadorDeLocais(locais);
    expect(c.casar("Torre B - 5 PAV")).toBe("b5");
    expect(c.casar("5º pav torre a")).toBe("a5");
    expect(c.casar("5º pav")).toBeNull(); // ambíguo
    expect(c.casar("terreo")).toBe("aT");
    expect(c.casar("PISCINA")).toBe("pisc");
    expect(c.casar("Torre A 5º pavimento")).toBe("a5"); // caminho completo
    expect(c.casar("")).toBeNull();
    expect(c.casar("Garagem")).toBeNull();
  });

  it("numa torre só, o pavimento casa direto", () => {
    const c = casadorDeLocais(locais.filter((l) => !["tB", "b5"].includes(l.id)));
    expect(c.casar("Pavimento 5")).toBe("a5");
  });
});

describe("sugerir atividade do sequenciamento", () => {
  it("compara sem acento, maiúsculas e palavras como de/da", () => {
    expect(sugerirAtividade("EMBOÇO INTERNO")).toBe("ap.emboco-int");
    expect(sugerirAtividade("Alvenaria")).toBe("ap.alvenaria");
    expect(sugerirAtividade("Cerâmica de paredes e do piso")).toBe("ap.ceramica");
    expect(sugerirAtividade("Teste de estanqueidade do gás")).toBe("ap.teste-gas");
  });
  it("nada parecido fica avulsa", () => {
    expect(sugerirAtividade("Reunião com a prefeitura")).toBe("");
    expect(sugerirAtividade("")).toBe("");
  });
});

describe("empreiteiros", () => {
  const emps = [
    { id: "1", nome: "Construtora Silva Ltda" },
    { id: "2", nome: "Gesso Forte" },
  ];
  it("pelo nome, sem acento e por parte do nome quando não há dúvida", () => {
    expect(casarEmpreiteiro("GESSO FORTE", emps)).toBe("2");
    expect(casarEmpreiteiro("Silva", emps)).toBe("1");
    expect(casarEmpreiteiro("Outro", emps)).toBeNull();
    expect(casarEmpreiteiro("", emps)).toBeNull();
  });
});

describe("validação e prévia", () => {
  it("erros por linha", () => {
    expect(validarLinha(linha())).toEqual([]);
    expect(validarLinha(linha({ tarefa: "" }))).toEqual(["Nome da tarefa vazio"]);
    expect(validarLinha(linha({ inicio: null, inicioTexto: "31/02/2026" }))).toEqual([
      "Início inválido (31/02/2026)",
    ]);
    expect(validarLinha(linha({ termino: null, terminoTexto: "" }))).toEqual([
      "Sem data de término",
    ]);
    expect(validarLinha(linha({ inicio: "2026-03-10", termino: "2026-03-02" }))).toEqual([
      "Término antes do início",
    ]);
    expect(validarLinha(linha({ executado: 150 }))).toEqual(["% executado fora de 0 a 100"]);
    expect(validarLinha(linha({ peso: 0 }))).toEqual(["Peso precisa ser maior que zero"]);
  });

  it("prévia casa local, atividade e empreiteiro e conta erros", () => {
    const locais = [
      loc("t", "torre", null, "Torre A"),
      loc("p5", "pavimento", "t", "5º pavimento"),
    ];
    const p = montarPrevia(
      [
        linha({ tarefa: "Emboço interno", local: "5 pav", empreiteiro: "gesso forte" }),
        linha({ tarefa: "Reunião de obra", local: "Garagem" }),
        linha({ tarefa: "" }),
      ],
      locais,
      [{ id: "g", nome: "Gesso Forte" }],
    );
    expect(p[0]).toMatchObject({
      localId: "p5",
      localCasado: true,
      codigoSequencia: "ap.emboco-int",
      empreiteiroId: "g",
      erros: [],
    });
    expect(p[1]).toMatchObject({ localId: null, localCasado: false, codigoSequencia: "" });
    expect(resumoPrevia(p)).toEqual({
      total: 3,
      validas: 2,
      comErro: 1,
      semLocal: 1,
      comAtividade: 1,
    });
  });

  it("lotes de no máximo 500", () => {
    const lotes = emLotes(Array.from({ length: 1201 }, (_, i) => i));
    expect(lotes.map((l) => l.length)).toEqual([500, 500, 201]);
    expect(emLotes([])).toEqual([]);
  });
});

describe("coluna Lote (pavimento) da planilha", () => {
  it("é reconhecida como Local, e os valores dela viram pavimento", () => {
    const m = sugerirMapa([
      "Pacote de trabalho/tarefas",
      "Lote",
      "Data de Início",
      "Data de Término",
      "Data de referência",
      "Previsto",
      "Realizado",
    ]);
    expect(m.local).toBe(1);
    expect(chaveDoLocal("2º PAV")).toBe("pav:2");
    expect(chaveDoLocal("TÉRREO")).toBe("terreo");
    expect(chaveDoLocal("SS2")).toBe("subsolo:2");
  });
});
