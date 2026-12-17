import { describe, expect, it } from "vitest";
import {
  CORES_ETIQUETA,
  corNovaPasta,
  lerArrastoDocs,
  validarNomePasta,
  abertosPorDisciplina,
  agruparPorDisciplina,
  apontamentosPorSemana,
  avisoWip,
  caminhoProjeto,
  completarMencao,
  conclusaoAoMover,
  corEtiqueta,
  etiquetasEmUso,
  extrairMencoes,
  filtrarCartoes,
  filtroAtivo,
  iniciais,
  normalizarEtiquetas,
  ordemEntre,
  ordemNaPosicao,
  precisaRebalancear,
  proximaRevisaoDoc,
  rebalancear,
  resumo,
  revisoesPorDocumento,
  statusPrazo,
  sugerirPessoas,
  temApontamentoCritico,
  temposDeResolucao,
  termoDeMencao,
  type CartaoBase,
} from "@/lib/projetos";

const HOJE = "2026-12-09"; // quarta
let n = 0;
const cartao = (c: Partial<CartaoBase> = {}): CartaoBase => ({
  id: `c${++n}`,
  lista_id: "l1",
  titulo: "Cartão",
  descricao: "",
  ordem: 1024,
  tipo: "tarefa",
  prioridade: "media",
  disciplina_id: null,
  responsavel_id: null,
  prazo: null,
  etiquetas: [],
  concluido_em: null,
  arquivado: false,
  created_at: "2026-12-01T12:00:00.000Z",
  ...c,
});

describe("ordem dos cartões", () => {
  it("média entre vizinhos; início e fim com passo", () => {
    expect(ordemEntre(null, null)).toBe(1024);
    expect(ordemEntre(1024, 2048)).toBe(1536);
    expect(ordemEntre(null, 1024)).toBe(0);
    expect(ordemEntre(3072, null)).toBe(4096);
    expect(ordemNaPosicao([1024, 2048, 3072], 0)).toEqual({ ordem: 0, rebalancear: false });
    expect(ordemNaPosicao([1024, 2048, 3072], 2)).toEqual({ ordem: 2560, rebalancear: false });
    expect(ordemNaPosicao([1024, 2048], 9)).toEqual({ ordem: 3072, rebalancear: false });
    expect(ordemNaPosicao([], 0)).toEqual({ ordem: 1024, rebalancear: false });
  });
  it("pede rebalanceamento quando os números ficam muito próximos", () => {
    let a = 1024;
    const b = 2048;
    let i = 0;
    while (!precisaRebalancear(a, b) && i < 100) {
      a = ordemEntre(a, b);
      i++;
    }
    expect(i).toBeGreaterThan(20);
    expect(i).toBeLessThan(40);
    expect(ordemNaPosicao([1, 1.0000001], 1).rebalancear).toBe(true);
    expect([...rebalancear(["x", "y", "z"]).entries()]).toEqual([
      ["x", 1024],
      ["y", 2048],
      ["z", 3072],
    ]);
  });
});

describe("status e conclusão", () => {
  it("no prazo, vence hoje, atrasado, concluído, sem prazo", () => {
    expect(statusPrazo({ prazo: "2026-12-10", concluido_em: null }, HOJE)).toBe("no_prazo");
    expect(statusPrazo({ prazo: HOJE, concluido_em: null }, HOJE)).toBe("vence_hoje");
    expect(statusPrazo({ prazo: "2026-12-08", concluido_em: null }, HOJE)).toBe("atrasado");
    expect(statusPrazo({ prazo: "2026-12-01", concluido_em: "2026-12-05T10:00Z" }, HOJE)).toBe(
      "concluido",
    );
    expect(statusPrazo({ prazo: null, concluido_em: null }, HOJE)).toBe("sem_prazo");
  });
  it("entrar na lista de conclusão preenche; sair limpa; entre conclusões mantém", () => {
    const agora = "2026-12-09T15:00:00.000Z";
    expect(conclusaoAoMover(null, true, agora)).toBe(agora);
    expect(conclusaoAoMover("2026-12-01T00:00Z", true, agora)).toBe("2026-12-01T00:00Z");
    expect(conclusaoAoMover("2026-12-01T00:00Z", false, agora)).toBeNull();
    expect(conclusaoAoMover(null, false, agora)).toBeNull();
  });
  it("limite WIP", () => {
    expect(avisoWip(null, 10)).toBeNull();
    expect(avisoWip(3, 3)).toBeNull();
    expect(avisoWip(3, 5)).toBe("Limite WIP: 5 de 3 cartões (passou 2).");
  });
});

describe("indicadores", () => {
  const disc = [
    { id: "arq", nome: "Arquitetura", cor: "#2563eb" },
    { id: "est", nome: "Estrutural", cor: "#dc2626" },
    { id: "ele", nome: "Elétrico", cor: "#ca8a04" },
  ];
  const cs = [
    cartao({ disciplina_id: "arq", prazo: "2026-12-01" }),
    cartao({ disciplina_id: "arq" }),
    cartao({ disciplina_id: "est", prazo: HOJE }),
    cartao({ disciplina_id: "est", concluido_em: "2026-12-05T12:00:00.000Z" }),
    cartao({ disciplina_id: "sumiu" }),
    cartao({ disciplina_id: "ele", arquivado: true, prazo: "2026-11-01" }),
  ];
  it("abertos por disciplina (arquivados e concluídos fora; órfãos em 'Sem disciplina')", () => {
    expect(abertosPorDisciplina(cs, disc).map((d) => [d.nome, d.abertos])).toEqual([
      ["Arquitetura", 2],
      ["Estrutural", 1],
      ["Sem disciplina", 1],
    ]);
    expect(resumo(cs, HOJE)).toEqual({ abertos: 4, atrasados: 1, concluidos: 1 });
  });
  it("lead time e cycle time pelo histórico", () => {
    const a = cartao({
      created_at: "2026-12-01T00:00:00.000Z",
      concluido_em: "2026-12-05T00:00:00.000Z",
    });
    const b = cartao({
      created_at: "2026-12-02T00:00:00.000Z",
      concluido_em: "2026-12-04T00:00:00.000Z",
    });
    const t = temposDeResolucao(
      [a, b, cartao()],
      [
        { cartao_id: a.id, de_lista_id: null, para_lista_id: "l1", em: a.created_at },
        { cartao_id: a.id, de_lista_id: "l1", para_lista_id: "l2", em: "2026-12-03T00:00:00.000Z" },
        { cartao_id: a.id, de_lista_id: "l2", para_lista_id: "l5", em: "2026-12-05T00:00:00.000Z" },
      ],
    );
    expect(t).toEqual({ leadTimeDias: 3, cycleTimeDias: 2, resolvidos: 2 });
    expect(temposDeResolucao([cartao()], [])).toEqual({
      leadTimeDias: null,
      cycleTimeDias: null,
      resolvidos: 0,
    });
  });
  it("apontamentos abertos × resolvidos por semana", () => {
    const s = apontamentosPorSemana(
      [
        cartao({ tipo: "apontamento", created_at: "2026-12-08T12:00:00.000Z" }),
        cartao({
          tipo: "apontamento",
          created_at: "2026-12-01T12:00:00.000Z",
          concluido_em: "2026-12-09T12:00:00.000Z",
        }),
        cartao({ tipo: "tarefa", created_at: "2026-12-08T12:00:00.000Z" }),
      ],
      HOJE,
      2,
    );
    expect(s).toEqual([
      { semana: "2026-11-30", abertos: 1, resolvidos: 0 },
      { semana: "2026-12-07", abertos: 1, resolvidos: 1 },
    ]);
  });
  it("alerta de apontamento crítico aberto", () => {
    expect(temApontamentoCritico([cartao({ tipo: "apontamento", prioridade: "critica" })])).toBe(
      true,
    );
    expect(
      temApontamentoCritico([
        cartao({ tipo: "apontamento", prioridade: "critica", concluido_em: "2026-12-01T00:00Z" }),
        cartao({ tipo: "tarefa", prioridade: "critica" }),
      ]),
    ).toBe(false);
  });
});

describe("filtros", () => {
  const cs = [
    cartao({
      titulo: "Furo na viga V12",
      disciplina_id: "est",
      prioridade: "critica",
      tipo: "apontamento",
      etiquetas: ["Shaft"],
      prazo: "2026-12-01",
    }),
    cartao({ titulo: "Quadro elétrico", responsavel_id: "u1", prazo: HOJE }),
    cartao({ titulo: "Entregar memorial", tipo: "entrega", prazo: "2026-12-14" }),
    cartao({ titulo: "Concluída", concluido_em: "2026-12-02T00:00Z" }),
    cartao({ titulo: "Arquivada", arquivado: true }),
  ];
  const titulos = (f: Parameters<typeof filtrarCartoes>[1]) =>
    filtrarCartoes(cs, f, HOJE).map((c) => c.titulo);
  it("por disciplina, responsável, etiqueta, prioridade, tipo, prazo e texto", () => {
    expect(titulos({})).toHaveLength(4);
    expect(titulos({ disciplina: "est" })).toEqual(["Furo na viga V12"]);
    expect(titulos({ disciplina: "sem" })).toHaveLength(3);
    expect(titulos({ responsavel: "u1" })).toEqual(["Quadro elétrico"]);
    expect(titulos({ etiqueta: "shaft" })).toEqual(["Furo na viga V12"]);
    expect(titulos({ prioridade: "critica", tipo: "apontamento" })).toEqual(["Furo na viga V12"]);
    expect(titulos({ prazo: "atrasado" })).toEqual(["Furo na viga V12"]);
    expect(titulos({ prazo: "hoje" })).toEqual(["Quadro elétrico"]);
    expect(titulos({ prazo: "semana" })).toEqual(["Quadro elétrico", "Entregar memorial"]);
    expect(titulos({ prazo: "sem_prazo" })).toEqual(["Concluída"]);
    expect(titulos({ q: "eletrico" })).toEqual(["Quadro elétrico"]);
    expect(titulos({ q: "viga furo" })).toEqual(["Furo na viga V12"]);
    expect(titulos({ concluidos: false })).toHaveLength(3);
    expect(filtroAtivo({})).toBe(false);
    expect(filtroAtivo({ q: "  " })).toBe(false);
    expect(filtroAtivo({ tipo: "entrega" })).toBe(true);
  });
  it("etiquetas: em uso, normalização e cor fixa", () => {
    expect(etiquetasEmUso([{ etiquetas: ["b", "A "] }, { etiquetas: ["b"] }])).toEqual(["A", "b"]);
    expect(normalizarEtiquetas("Shaft,  urgente ; shaft\n")).toEqual(["Shaft", "urgente", "shaft"]);
    expect(corEtiqueta("Shaft")).toBe(corEtiqueta(" shaft "));
    expect(corEtiqueta("x")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("menções e aparência", () => {
  const pessoas = [
    { id: "1", nome: "João Silva" },
    { id: "2", nome: "Ana" },
    { id: "3", nome: "Anabela Costa" },
  ];
  it("extrai menções por nome completo, sem acento", () => {
    expect(extrairMencoes("@joao silva confere? @Ana", pessoas)).toEqual(["1", "2"]);
    expect(extrairMencoes("@Anabela Costa", pessoas)).toEqual(["3"]);
    expect(extrairMencoes("e-mail ana@x.com", pessoas)).toEqual([]);
  });
  it("sugestão enquanto digita", () => {
    expect(termoDeMencao("Oi @an")).toBe("an");
    expect(termoDeMencao("@João S")).toBe("João S");
    expect(termoDeMencao("sem arroba")).toBeNull();
    expect(sugerirPessoas("an", pessoas).map((p) => p.id)).toEqual(["2", "3"]);
    expect(completarMencao("Oi @an", "Ana")).toBe("Oi @Ana ");
    expect(iniciais("João da Silva")).toBe("JS");
    expect(iniciais("ana")).toBe("A");
    expect(iniciais("")).toBe("?");
  });
});

describe("visões e revisões", () => {
  it("agrupa por disciplina com 'sem disciplina' no fim", () => {
    const g = agruparPorDisciplina(
      [cartao({ disciplina_id: "est" }), cartao({}), cartao({ disciplina_id: "est" })],
      [
        { id: "arq", nome: "Arquitetura", cor: "#000000" },
        { id: "est", nome: "Estrutural", cor: "#111111" },
      ],
    );
    expect(g.map((x) => [x.disciplina?.nome ?? null, x.cartoes.length])).toEqual([
      ["Estrutural", 2],
      [null, 1],
    ]);
  });
  it("revisão vigente em destaque; substituídas depois", () => {
    const r = (id: string, codigo: string, revisao: string, status: string, data: string) => ({
      id,
      disciplina_id: "arq",
      codigo,
      titulo: "",
      revisao,
      data,
      status,
      created_at: `${data}T00:00:00Z`,
    });
    const docs = revisoesPorDocumento([
      r("a0", "ARQ-002", "R00", "substituido", "2026-11-01"),
      r("a1", "ARQ-002", "R01", "aprovado", "2026-11-10"),
      r("a2", "ARQ-002", "R02", "em_elaboracao", "2026-12-01"),
      r("b0", "ARQ-001", "R00", "para_aprovacao", "2026-12-02"),
    ]);
    expect(docs.map((d) => [d.codigo, d.vigente.id, d.anteriores.map((x) => x.id)])).toEqual([
      ["ARQ-001", "b0", []],
      ["ARQ-002", "a1", ["a2", "a0"]],
    ]);
    expect(proximaRevisaoDoc([])).toBe("R00");
    expect(proximaRevisaoDoc(["R00", "R03"])).toBe("R04");
    expect(caminhoProjeto("e", "m", "cartao", "Planta Baixa ç.pdf")).toMatch(
      /^e\/m\/cartao\/\d+-Planta_Baixa_c\.pdf$/,
    );
  });
});

describe("pastas da aba Documentos", () => {
  it("valida o nome da pasta nova", () => {
    const existentes = [{ nome: "Arquitetura" }, { nome: "Estrutura " }];
    expect(validarNomePasta("  ", existentes)).toBe("Dê um nome à pasta.");
    expect(validarNomePasta("x".repeat(81), existentes)).toMatch(/longo/);
    expect(validarNomePasta(" arquitetura", existentes)).toBe("Já existe a pasta “arquitetura”.");
    expect(validarNomePasta("ESTRUTURA", existentes)).toMatch(/Já existe/);
    expect(validarNomePasta("Hidráulica", existentes)).toBe("");
  });

  it("escolhe uma cor ainda não usada", () => {
    expect(corNovaPasta([])).toBe(CORES_ETIQUETA[0]);
    expect(corNovaPasta([CORES_ETIQUETA[0].toUpperCase()])).toBe(CORES_ETIQUETA[1]);
    expect(corNovaPasta([...CORES_ETIQUETA])).toBe(CORES_ETIQUETA[0]);
  });

  it("lê os documentos arrastados e ignora lixo", () => {
    const id = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a2b";
    expect(lerArrastoDocs(JSON.stringify([id, "x", 3]))).toEqual([id]);
    expect(lerArrastoDocs("{x")).toEqual([]);
    expect(lerArrastoDocs('{"a":1}')).toEqual([]);
  });
});
