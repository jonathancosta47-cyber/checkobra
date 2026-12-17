import { describe, expect, it } from "vitest";
import {
  arquivoRepetido,
  caminhoNuvem,
  calibrar,
  chaveRevisao,
  compararRevisoes,
  diferencaDePixels,
  escalaDaPrancha,
  formatarBytes,
  formatarMetros,
  lerIndiceCache,
  sobrasDoCache,
  textoCarregamento,
  lerEscala,
  lerMetros,
  escalaDoCanvas,
  lerNomeArquivo,
  listaDoDocumento,
  marcacaoValida,
  medir,
  mesmaRevisao,
  normalizarRotacao,
  ordenarRevisoes,
  paginasVisiveis,
  pdfParaTela,
  pontaDaSeta,
  proximoZoom,
  rolagemProporcional,
  simplificarTraco,
  tamanhoNaTela,
  telaParaPdf,
  tituloApontamento,
  zoomParaCaber,
  COR_IGUAL,
  COR_NOVO,
  COR_REMOVIDO,
  type MarcacaoBase,
  type Pagina,
  type Ponto,
} from "@/lib/pdf-projetos";

// A1 paisagem (841 × 594 mm) em pontos, com viewBox deslocado para pegar o x0/y0
const A1: Pagina = { viewBox: [10, 20, 2394, 1704], rotacao: 0 };
const perto = (a: Ponto, b: Ponto) => {
  expect(a[0]).toBeCloseTo(b[0], 6);
  expect(a[1]).toBeCloseTo(b[1], 6);
};

describe("coordenadas tela ↔ PDF", () => {
  it("sem rotação: origem do PDF embaixo, da tela em cima; zoom multiplica", () => {
    perto(pdfParaTela([10, 1704], A1, { escala: 1, rotacao: 0 }), [0, 0]);
    perto(pdfParaTela([10, 20], A1, { escala: 2, rotacao: 0 }), [0, 1684 * 2]);
    perto(pdfParaTela([2394, 20], A1, { escala: 0.5, rotacao: 0 }), [1192, 842]);
  });

  it("girada 90° no sentido horário (como o pdf.js): canto de cima à esquerda vai para a direita", () => {
    const v = { escala: 1, rotacao: 90 };
    perto(pdfParaTela([10, 1704], A1, v), [1684, 0]);
    expect(tamanhoNaTela(A1, v)).toEqual({ largura: 1684, altura: 2384 });
  });

  it.each([0, 90, 180, 270, 450, -90])("ida e volta com rotação %i e zoom", (rot) => {
    for (const escala of [0.25, 1, 3.7]) {
      const v = { escala, rotacao: rot };
      for (const p of [
        [10, 20],
        [123.4, 567.8],
        [2394, 1704],
        [1500, 30],
      ] as Ponto[]) {
        perto(telaParaPdf(pdfParaTela(p, A1, v), A1, v), p);
      }
    }
  });

  it("rotação própria da página soma com a do usuário", () => {
    const pag: Pagina = { viewBox: [0, 0, 100, 200], rotacao: 90 };
    expect(tamanhoNaTela(pag, { escala: 1, rotacao: 0 })).toEqual({ largura: 200, altura: 100 });
    expect(tamanhoNaTela(pag, { escala: 1, rotacao: 270 })).toEqual({ largura: 100, altura: 200 });
    expect(normalizarRotacao(-90)).toBe(270);
    expect(normalizarRotacao(720)).toBe(0);
  });

  it("zoom para caber na largura e na página; passos do +/−", () => {
    const caixa = { largura: 1208, altura: 500 };
    expect(zoomParaCaber(A1, 0, caixa, "largura", 16)).toBeCloseTo(0.5, 6);
    expect(zoomParaCaber(A1, 0, caixa, "pagina", 16)).toBeCloseTo(484 / 1684, 6);
    expect(proximoZoom(1, 1)).toBe(1.25);
    expect(proximoZoom(1, -1)).toBe(0.8);
    expect(proximoZoom(8, 1)).toBe(8);
  });
});

describe("desempenho", () => {
  it("só as páginas perto da área visível são desenhadas", () => {
    const alturas = Array(50).fill(1000) as number[];
    expect(paginasVisiveis(alturas, 10, 0, 800, 0)).toEqual([0]);
    expect(paginasVisiveis(alturas, 10, 5050, 800, 0)).toEqual([5]);
    expect(paginasVisiveis(alturas, 10, 5050, 800)).toEqual([4, 5, 6]);
  });

  it("resolução do canvas segue a densidade da tela até o limite de pixels", () => {
    expect(escalaDoCanvas(800, 600, 2)).toBe(2);
    expect(escalaDoCanvas(800, 600, 0.5)).toBe(1);
    // A0 com zoom alto: 10000 × 7000 css px estoura → reduz para caber em 16 M px
    const e = escalaDoCanvas(10000, 7000, 2);
    expect(10000 * 7000 * e * e).toBeCloseTo(16_000_000, -2);
  });
});

describe("revisões", () => {
  it("ordem R00 < R01 < R10; Rev 2 e números; letras depois; o resto por último", () => {
    const revs = ["R10", "R01", "A", "R00", "Rev 2", "B", "preliminar"];
    expect([...revs].sort(compararRevisoes)).toEqual([
      "R00",
      "R01",
      "Rev 2",
      "R10",
      "A",
      "B",
      "preliminar",
    ]);
    expect(chaveRevisao("r03")).toEqual([0, 3, ""]);
  });

  it("vigente: a aprovada mais recente; sem aprovada, a mais nova não substituída", () => {
    const r = (id: string, revisao: string, status: string) => ({ id, revisao, status });
    const com = ordenarRevisoes([
      r("c", "R02", "em_elaboracao"),
      r("a", "R00", "substituido"),
      r("b", "R01", "aprovado"),
    ]);
    expect(com.map((x) => x.revisao)).toEqual(["R00", "R01", "R02"]);
    expect(com.find((x) => x.vigente)?.id).toBe("b");
    const sem = ordenarRevisoes([r("a", "R00", "substituido"), r("b", "R01", "para_aprovacao")]);
    expect(sem.find((x) => x.vigente)?.id).toBe("b");
  });

  it("lê código e revisão do nome do arquivo", () => {
    expect(lerNomeArquivo("ARQ-EX-001_R02.pdf")).toEqual({ codigo: "ARQ-EX-001", revisao: "R02" });
    expect(lerNomeArquivo("EST 12 rev3.PDF")).toEqual({ codigo: "EST 12", revisao: "R03" });
    expect(lerNomeArquivo("planta baixa.pdf")).toEqual({ codigo: "planta baixa", revisao: null });
  });
});

describe("escala e medição", () => {
  it("calibra com uma cota conhecida e mede outra distância", () => {
    const f = calibrar([0, 0], [100, 0], 5)!; // 100 pt = 5 m
    expect(medir([0, 0], [30, 40], f)).toBeCloseTo(2.5, 9);
    expect(calibrar([0, 0], [0, 0], 5)).toBeNull();
    expect(calibrar([0, 0], [1, 0], 0)).toBeNull();
  });

  it("formata metros e centímetros; lê o que foi digitado", () => {
    expect(formatarMetros(3.456)).toBe("3,46 m");
    expect(formatarMetros(12)).toBe("12,00 m");
    expect(formatarMetros(0.455)).toBe("45,5 cm");
    expect(lerMetros("5,20")).toBe(5.2);
    expect(lerMetros(" 5.2 m ")).toBe(5.2);
    expect(lerMetros("0")).toBeNull();
    expect(lerMetros("abc")).toBeNull();
  });

  it("escala guardada: só aceita valor válido", () => {
    expect(lerEscala('{"metrosPorPonto":0.01,"origem":"1:50"}')).toEqual({
      metrosPorPonto: 0.01,
      origem: "1:50",
    });
    expect(lerEscala('{"metrosPorPonto":-1,"origem":"x"}')).toBeNull();
    expect(lerEscala("{quebrado")).toBeNull();
    expect(lerEscala(null)).toBeNull();
  });

  it("escala da prancha 1:50 → 1 pt no papel = 1/72 pol × 50", () => {
    expect(escalaDaPrancha("1:50")).toBeCloseTo((0.0254 / 72) * 50, 12);
    expect(escalaDaPrancha("1/100")).toBeCloseTo((0.0254 / 72) * 100, 12);
    expect(escalaDaPrancha("escala")).toBeNull();
  });
});

describe("desenho", () => {
  it("nuvem fecha o retângulo com arcos", () => {
    const d = caminhoNuvem([0, 0], [80, 40], 10);
    expect(d.startsWith("M 0.00 0.00")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect((d.match(/A /g) ?? []).length).toBe(4 + 2 + 4 + 2);
  });

  it("ponta da seta fica atrás da ponta, dos dois lados", () => {
    const [a, b] = pontaDaSeta([0, 0], [100, 0], 10);
    expect(a[0]).toBeLessThan(100);
    expect(b[0]).toBeLessThan(100);
    expect(a[1]).toBeCloseTo(-b[1], 9);
  });

  it("caneta: tira pontos colados e mantém o último", () => {
    const t = simplificarTraco(
      [
        [0, 0],
        [0.5, 0],
        [2, 0],
        [2.2, 0],
        [5, 0],
        [5.1, 0],
      ],
      1.5,
    );
    expect(t).toEqual([
      [0, 0],
      [2, 0],
      [5, 0],
      [5.1, 0],
    ]);
  });

  it("validação das marcações", () => {
    expect(marcacaoValida({ tipo: "nuvem", pontos: [[0, 0]], texto: "" })).toBe(false);
    expect(
      marcacaoValida({
        tipo: "retangulo",
        pontos: [
          [0, 0],
          [10, 10],
        ],
        texto: "",
      }),
    ).toBe(true);
    expect(marcacaoValida({ tipo: "texto", pontos: [[0, 0]], texto: "  " })).toBe(false);
    expect(marcacaoValida({ tipo: "texto", pontos: [[0, 0]], texto: "Ver cota" })).toBe(true);
    expect(marcacaoValida({ tipo: "x", pontos: [[0, 0]], texto: "a" })).toBe(false);
  });
});

describe("comparação", () => {
  it("verde = só na nova, bordô = só na antiga, cinza = nas duas, branco = vazio", () => {
    const px = (...v: number[]) => new Uint8ClampedArray(v);
    const preto = [0, 0, 0, 255];
    const branco = [255, 255, 255, 255];
    const antiga = px(...preto, ...branco, ...preto, ...branco);
    const nova = px(...preto, ...preto, ...branco, ...branco);
    const d = diferencaDePixels(antiga, nova);
    expect([...d.slice(0, 3)]).toEqual(COR_IGUAL);
    expect([...d.slice(4, 7)]).toEqual(COR_NOVO);
    expect([...d.slice(8, 11)]).toEqual(COR_REMOVIDO);
    expect([...d.slice(12, 15)]).toEqual([255, 255, 255]);
  });

  it("rolagem sincronizada proporcional", () => {
    expect(rolagemProporcional(500, 2000, 1000, 4000, 1000)).toBe(1500);
    expect(rolagemProporcional(0, 500, 1000, 4000, 1000)).toBe(0);
  });
});

describe("lista do documento", () => {
  const m = (id: string, pagina: number, em: string, texto = ""): MarcacaoBase => ({
    id,
    pagina,
    tipo: "nuvem",
    pontos: [
      [0, 0],
      [1, 1],
    ],
    texto,
    cor: "#702B32",
    autor_id: "u1",
    created_at: em,
  });
  it("numera por página e data, liga o apontamento e lista os soltos", () => {
    const { linhas, soltos } = listaDoDocumento(
      [
        m("b", 2, "2026-12-02T10:00"),
        m("a", 1, "2026-12-03T10:00", "Pilar"),
        m("c", 2, "2026-12-01"),
      ],
      [
        {
          id: "k1",
          titulo: "Ap 1",
          pdf_marcacao_id: "b",
          pdf_pagina: 2,
          concluido_em: null,
          prioridade: "alta",
        },
        {
          id: "k2",
          titulo: "Sem marcação",
          pdf_marcacao_id: null,
          pdf_pagina: 3,
          concluido_em: "2026-12-04",
          prioridade: "baixa",
        },
      ],
      { u1: "Eng. Ana" },
    );
    expect(linhas.map((l) => [l.numero, l.marcacao.id])).toEqual([
      [1, "a"],
      [2, "c"],
      [3, "b"],
    ]);
    expect(linhas[2]!.cartao?.id).toBe("k1");
    expect(linhas[0]!.autor).toBe("Eng. Ana");
    expect(soltos.map((c) => c.id)).toEqual(["k2"]);
  });

  it("título do apontamento com código, revisão e página", () => {
    expect(tituloApontamento("ARQ-001", "R02", 3, " Conflito viga ")).toBe(
      "ARQ-001 R02 · p. 3 · Conflito viga",
    );
    expect(tituloApontamento("ARQ-001", "R02", 3, "")).toBe("ARQ-001 R02 · p. 3");
  });
});

describe("carregamento e cache de PDF no aparelho", () => {
  it("tira do cache os usados há mais tempo até caber no limite", () => {
    const indice = {
      a: { tam: 100, uso: 3 },
      b: { tam: 100, uso: 1 },
      c: { tam: 100, uso: 2 },
    };
    expect(sobrasDoCache(indice, 300)).toEqual([]);
    expect(sobrasDoCache(indice, 250)).toEqual(["b"]);
    expect(sobrasDoCache(indice, 100)).toEqual(["b", "c"]);
    expect(sobrasDoCache({}, 0)).toEqual([]);
  });

  it("lê o índice do cache e ignora lixo", () => {
    expect(lerIndiceCache(null)).toEqual({});
    expect(lerIndiceCache("{x")).toEqual({});
    expect(lerIndiceCache("[]")).toEqual({});
    expect(lerIndiceCache('{"a":{"tam":5,"uso":1},"b":{"tam":"x"}}')).toEqual({
      a: { tam: 5, uso: 1 },
    });
  });

  it("formata bytes e o texto do carregamento", () => {
    expect(formatarBytes(2048)).toBe("2 kB");
    expect(formatarBytes(12_345_678)).toBe("11,8 MB");
    expect(textoCarregamento("baixando", 0.454, 9 * 1048576, 20 * 1048576)).toBe(
      "Baixando o PDF… 45% (9 MB de 20 MB)",
    );
    expect(textoCarregamento("baixando", 0)).toBe("Baixando o PDF… 0%");
    expect(textoCarregamento("aparelho", 1)).toBe("Abrindo do aparelho… 100%");
    expect(textoCarregamento("paginas", 0.5)).toBe("Preparando as páginas… 50%");
  });
});

describe("arquivos repetidos", () => {
  const enviado = (
    nome: string,
    tamanho: number,
    hash: string | null,
    codigo = "ARQ-001",
    revisao = "R00",
  ) => ({ codigo, revisao, arquivo_nome: nome, tamanho, arquivo_sha256: hash });

  it("reconhece o mesmo conteúdo, mesmo com outro nome", () => {
    const lista = [enviado("planta.pdf", 10, "a".repeat(64))];
    expect(arquivoRepetido({ nome: "outro.pdf", tamanho: 10, hash: "a".repeat(64) }, lista)).toBe(
      lista[0],
    );
    expect(arquivoRepetido({ nome: "planta.pdf", tamanho: 10, hash: "b".repeat(64) }, lista)).toBe(
      null,
    );
  });

  it("sem a impressão digital, compara nome e tamanho", () => {
    const lista = [enviado("Planta.PDF", 10, null)];
    expect(arquivoRepetido({ nome: " planta.pdf", tamanho: 10, hash: "a".repeat(64) }, lista)).toBe(
      lista[0],
    );
    expect(arquivoRepetido({ nome: "planta.pdf", tamanho: 11, hash: null }, lista)).toBe(null);
    expect(arquivoRepetido({ nome: "planta.pdf", tamanho: 10, hash: null }, [])).toBe(null);
  });

  it("mesma revisão ignora maiúsculas e espaços, como o banco", () => {
    expect(
      mesmaRevisao({ codigo: " arq-001", revisao: "r01" }, { codigo: "ARQ-001", revisao: "R01 " }),
    ).toBe(true);
    expect(
      mesmaRevisao({ codigo: "ARQ-001", revisao: "R01" }, { codigo: "ARQ-001", revisao: "R02" }),
    ).toBe(false);
  });
});
