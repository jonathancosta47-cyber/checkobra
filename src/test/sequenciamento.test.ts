import { describe, expect, it } from "vitest";
import {
  antecessorasNaSelecao,
  atividade,
  ATIVIDADES,
  atividadesDaFrente,
  FRENTES,
  passosDaFrente,
} from "@/lib/sequenciamento-padrao";
import {
  antecessorasDaTarefa,
  defasagensDaNota,
  gerarProgramacao,
  liberadaPelaSequencia,
  resumoProgramacao,
} from "@/lib/programacao-sequencia";
import type { Tarefa } from "@/lib/last-planner";

describe("catálogo do sequenciamento padrão", () => {
  it("códigos únicos, antecessoras existentes e sem ciclos", () => {
    const codigos = new Set(ATIVIDADES.map((a) => a.codigo));
    expect(codigos.size).toBe(ATIVIDADES.length);
    for (const a of ATIVIDADES)
      for (const d of a.depende) expect(codigos.has(d), `${a.codigo} → ${d}`).toBe(true);
    const estado = new Map<string, number>();
    const temCiclo = (c: string): boolean => {
      if (estado.get(c) === 1) return true;
      if (estado.get(c) === 2) return false;
      estado.set(c, 1);
      const ciclo = atividade(c)!.depende.some(temCiclo);
      estado.set(c, 2);
      return ciclo;
    };
    expect(ATIVIDADES.some((a) => temCiclo(a.codigo))).toBe(false);
  });

  it("toda frente tem atividades e, dentro dela, a antecessora vem antes", () => {
    for (const f of FRENTES) {
      const lista = atividadesDaFrente(f.id);
      expect(lista.length, f.nome).toBeGreaterThan(0);
      const pos = new Map(lista.map((a, i) => [a.codigo, i]));
      for (const a of lista)
        for (const d of a.depende)
          if (pos.has(d)) expect(pos.get(d)!).toBeLessThan(pos.get(a.codigo)!);
    }
  });

  it("passos: atividades paralelas ficam no mesmo passo", () => {
    const p = passosDaFrente("apartamento");
    expect(p.get("ap.estrutura")).toBe(1);
    expect(p.get("ap.chapisco-int")).toBe(2);
    expect(p.get("ap.prumada-hid")).toBe(2);
    expect(p.get("ap.infra-ac")).toBe(p.get("ap.distrib-hid-parede"));
    expect(p.get("ap.emboco-int")).toBeGreaterThan(p.get("ap.contramarco")!);
  });

  it("antecessoras na seleção atravessam as atividades não escolhidas", () => {
    const sel = new Set(["ap.alvenaria", "ap.emboco-int"]);
    expect(antecessorasNaSelecao("ap.emboco-int", sel)).toEqual(["ap.alvenaria"]);
    expect(antecessorasNaSelecao("ap.alvenaria", sel)).toEqual([]);
  });
});

describe("gerar programação", () => {
  it("em sequência no mesmo local, respeitando as antecessoras e as durações", () => {
    const ts = gerarProgramacao({
      codigos: ["ap.alvenaria", "ap.chapisco-int", "ap.encunhamento"],
      locais: [{ id: "p1", nome: "1º pavimento" }],
      inicio: "2026-01-05",
      dias: { "ap.alvenaria": 4 },
    });
    expect(ts.map((t) => [t.codigoSequencia, t.inicio, t.termino])).toEqual([
      ["ap.chapisco-int", "2026-01-05", "2026-01-07"], // 3 dias
      ["ap.alvenaria", "2026-01-08", "2026-01-11"], // 4 dias, depois do chapisco
      ["ap.encunhamento", "2026-01-12", "2026-01-14"],
    ]);
    expect(ts[1]).toMatchObject({
      agrupador: "Apartamento",
      pacote: "Alvenarias externas / internas",
      nome: "Alvenarias externas / internas – 1º pavimento",
      localId: "p1",
    });
  });

  it("atividades paralelas começam juntas", () => {
    const ts = gerarProgramacao({
      codigos: ["ap.encunhamento", "ap.taliscas", "ap.infra-eletrica-alv"],
      locais: [],
      inicio: "2026-01-05",
    });
    const ini = Object.fromEntries(ts.map((t) => [t.codigoSequencia, t.inicio]));
    expect(ini["ap.taliscas"]).toBe(ini["ap.infra-eletrica-alv"]);
    expect(ts.every((t) => t.localId === null && !t.nome.includes("–"))).toBe(true);
  });

  it("vários pavimentos: defasagem e equipe única", () => {
    const base = {
      codigos: ["ap.chapisco-int"],
      inicio: "2026-01-05",
      locais: [
        { id: "p1", nome: "1º" },
        { id: "p2", nome: "2º" },
        { id: "p3", nome: "3º" },
      ],
    };
    expect(gerarProgramacao({ ...base, defasagem: 7 }).map((t) => t.inicio)).toEqual([
      "2026-01-05",
      "2026-01-12",
      "2026-01-19",
    ]);
    // sem defasagem, mas a mesma equipe: um pavimento depois do outro (3 dias cada)
    expect(gerarProgramacao({ ...base, equipeUnica: true }).map((t) => t.inicio)).toEqual([
      "2026-01-05",
      "2026-01-08",
      "2026-01-11",
    ]);
    expect(gerarProgramacao({ ...base }).map((t) => t.inicio)).toEqual([
      "2026-01-05",
      "2026-01-05",
      "2026-01-05",
    ]);
  });

  it("resumo com período total", () => {
    const ts = gerarProgramacao({
      codigos: ["inf.mob-inicial", "inf.locacao"],
      locais: [],
      inicio: "2026-02-01",
    });
    expect(resumoProgramacao(ts)).toEqual({
      tarefas: 2,
      inicio: "2026-02-01",
      termino: "2026-03-07",
    });
    expect(resumoProgramacao([])).toBeNull();
  });
});

describe("antecessoras de uma tarefa programada", () => {
  const t = (id: string, codigo: string, local: string | null, executado: number): Tarefa => ({
    id,
    empreendimento_id: "e",
    local_id: local,
    empreiteiro_id: null,
    agrupador: "",
    pacote: "",
    nome: id,
    inicio: "2026-01-01",
    termino: "2026-01-05",
    peso: null,
    executado,
    concluida_em: null,
    causa_nao_cumprimento: "",
    responsavel_empreiteiro_id: null,
    responsavel_usuario_id: null,
    responsavel_nome: "",
    acao_corretiva: "",
    observacao: "",
    codigo_sequencia: codigo,
  });
  const todas = [
    t("cm1", "ap.contramarco", "p1", 100),
    t("ac1", "ap.infra-ac", "p1", 40),
    t("cm2", "ap.contramarco", "p2", 0),
  ];
  it("procura no mesmo local e diz se está concluída, pendente ou não programada", () => {
    const ants = antecessorasDaTarefa({ codigo_sequencia: "ap.emboco-int", local_id: "p1" }, todas);
    expect(ants.map((a) => [a.codigo, a.situacao, a.tarefas.map((x) => x.id)])).toEqual([
      ["ap.contramarco", "concluida", ["cm1"]],
      ["ap.infra-ac", "pendente", ["ac1"]],
      ["ap.distrib-hid-parede", "nao_programada", []],
    ]);
    expect(liberadaPelaSequencia(ants)).toBe(false);
  });
  it("tarefa avulsa não tem antecessoras", () => {
    expect(antecessorasDaTarefa({ codigo_sequencia: "", local_id: null }, todas)).toEqual([]);
  });
});

describe("defasagem entre pavimentos das notas do fluxograma", () => {
  const pavs = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, nome: `${n}º pavimento` }));
  it("encunhamento anda 2 pavimentos abaixo da alvenaria", () => {
    const ts = gerarProgramacao({
      codigos: ["ap.alvenaria", "ap.encunhamento"],
      locais: pavs,
      inicio: "2027-01-04",
      defasagem: 7,
    });
    const fimAlv = (p: string) =>
      ts.find((t) => t.codigoSequencia === "ap.alvenaria" && t.localId === p)!.termino;
    const iniEnc = (p: string) =>
      ts.find((t) => t.codigoSequencia === "ap.encunhamento" && t.localId === p)!.inicio;
    expect(iniEnc("p1") > fimAlv("p3")).toBe(true); // 1º espera a alvenaria do 3º
    expect(iniEnc("p3") > fimAlv("p4")).toBe(true); // perto do topo: espera o último
  });
  it("impermeabilização espera a distribuição do teto do pavimento acima", () => {
    expect([...defasagensDaNota(atividade("ap.imperm-umida")!).entries()]).toEqual([
      ["ap.distrib-hidross-teto", 1],
    ]);
    expect([...defasagensDaNota(atividade("ap.encunhamento")!).entries()]).toEqual([
      ["ap.alvenaria", 2],
    ]);
    // "Pavimento abaixo": a aranha de ralo espera o contrapiso do pavimento de cima
    expect([...defasagensDaNota(atividade("ap.ralos")!).entries()]).toEqual([
      ["ap.contrapiso-umida", 1],
    ]);
  });
});

describe("aranha de ralo", () => {
  it("espera o contrapiso da área úmida do pavimento de cima", () => {
    const pavs = [1, 2, 3].map((n) => ({ id: `p${n}`, nome: `${n}º pavimento` }));
    const ts = gerarProgramacao({
      codigos: ["ap.contrapiso-umida", "ap.ralos"],
      locais: pavs,
      inicio: "2027-01-04",
      defasagem: 7,
    });
    const fimContrapiso = (p: string) =>
      ts.find((t) => t.codigoSequencia === "ap.contrapiso-umida" && t.localId === p)!.termino;
    const iniRalos = (p: string) =>
      ts.find((t) => t.codigoSequencia === "ap.ralos" && t.localId === p)!.inicio;
    expect(iniRalos("p1") > fimContrapiso("p2")).toBe(true);
    expect(iniRalos("p2") > fimContrapiso("p3")).toBe(true);
    expect(iniRalos("p3") > fimContrapiso("p3")).toBe(true); // último: o próprio pavimento
  });
});
