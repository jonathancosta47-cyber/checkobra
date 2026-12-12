// Ordem única de execução: frentes na ordem do catálogo e, dentro da frente, as antecessoras antes.
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ATIVIDADES,
  catalogoPadrao,
  compararPorSequencia,
  ordemDaSequencia,
  posicaoNaSequencia,
  type Catalogo,
} from "@/lib/sequenciamento";

const pos = ordemDaSequencia(catalogoPadrao());
const antes = (a: string, b: string) => expect(pos.get(a)!).toBeLessThan(pos.get(b)!);

describe("ordemDaSequencia (padrão TH)", () => {
  it("cobre todas as atividades, sem repetir", () => {
    expect(pos.size).toBe(catalogoPadrao().atividades.length);
    expect(new Set(pos.values()).size).toBe(pos.size);
  });

  it("antecessora sempre antes da sucessora dentro da frente", () => {
    const c = catalogoPadrao();
    for (const a of c.atividades)
      for (const d of a.depende) {
        const da = c.atividades.find((x) => x.codigo === d);
        if (da && da.frente === a.frente) antes(d, a.codigo);
      }
  });

  it("casos do apartamento", () => {
    antes("ap.estrutura", "ap.alvenaria");
    antes("ap.drywall-perfil", "ap.fiacao");
    antes("ap.fiacao", "ap.drywall-chapa");
    antes("ap.massa-pintura-1", "ap.pintura-2");
    antes("ap.pintura-2", "ap.retoque-pintura");
  });

  it("frentes na ordem do catálogo; antecessora de outra frente não bagunça a frente", () => {
    antes("inf.fund-superficiais", "ap.estrutura");
    antes("ap.vistoria-cliente", "sac.chapisco-emboco"); // sacadas depois de todo o apartamento
    // o emboço externo da sacada depende do emboço interno do apto: respeitado pela ordem das frentes
    antes("ap.emboco-int", "sac.chapisco-emboco");
  });

  it("tarefa avulsa (sem código) vai para o fim", () => {
    const ts = [{ c: "" }, { c: "ap.pintura-2" }, { c: "ap.estrutura" }];
    expect(ts.sort(compararPorSequencia((t) => t.c)).map((t) => t.c)).toEqual([
      "ap.estrutura",
      "ap.pintura-2",
      "",
    ]);
    expect(posicaoNaSequencia("nao.existe")).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("ciclo dá erro claro", () => {
    const c: Catalogo = {
      frentes: [{ id: "f", nome: "F", descricao: "", porPavimento: false, ordem: 1, ativo: true }],
      atividades: [
        { codigo: "f.a", frente: "f", nome: "A", depende: ["f.b"], dias: 1, ordem: 1, ativo: true },
        { codigo: "f.b", frente: "f", nome: "B", depende: ["f.a"], dias: 1, ordem: 2, ativo: true },
      ],
    };
    expect(() => ordemDaSequencia(c)).toThrow(/Ciclo no sequenciamento \(f\): f\.a, f\.b/);
  });

  it("a lista em uso (ATIVIDADES) segue a mesma ordem", () => {
    const ps = ATIVIDADES.map((a) => posicaoNaSequencia(a.codigo));
    expect(ps).toEqual([...ps].sort((a, b) => a - b));
    writeFileSync(
      "C:/Users/User/AppData/Local/Temp/claude/ec29f026d20d029c/46a9b619-d4cf-459f-a863-445c08748144/scratchpad/ordem-ap.txt",
      ATIVIDADES.filter((a) => a.frente === "apartamento")
        .map((a, i) => `${i + 1}. ${a.nome} (${a.codigo})`)
        .join("\n"),
    );
  });
});

describe("ordem de execução nas telas", () => {
  it("sequência → pavimento de baixo para cima → início; avulsa no fim", async () => {
    const { ordemDeExecucao } = await import("@/lib/last-planner");
    const t = (nome: string, codigo: string, pavimento: string, inicio = "2027-01-01") => ({
      nome,
      codigo,
      pavimento,
      inicio,
    });
    const ts = [
      t("avulsa", "", "pav:1"),
      t("alv 2º", "ap.alvenaria", "pav:2"),
      t("alv térreo", "ap.alvenaria", "terreo"),
      t("estr 5º", "ap.estrutura", "pav:5"),
      t("alv 1º", "ap.alvenaria", "pav:1"),
    ];
    expect(
      ts
        .sort(
          ordemDeExecucao(
            (x) => x.codigo,
            (x) => x.pavimento,
          ),
        )
        .map((x) => x.nome),
    ).toEqual(["estr 5º", "alv térreo", "alv 1º", "alv 2º", "avulsa"]);
  });

  it("Painel: grupos na ordem da sequência", async () => {
    const { porGrupo } = await import("@/lib/last-planner");
    const base = {
      empreendimento_id: "e",
      local_id: null,
      empreiteiro_id: null,
      pacote: "",
      peso: null,
      executado: 0,
      concluida_em: null,
      causa_nao_cumprimento: "",
      responsavel_empreiteiro_id: null,
      responsavel_usuario_id: null,
      responsavel_nome: "",
      acao_corretiva: "",
      observacao: "",
      inicio: "2027-01-01",
      termino: "2027-01-10",
    };
    const gs = porGrupo(
      [
        {
          ...base,
          id: "1",
          nome: "Pintura",
          agrupador: "Acabamento",
          codigo_sequencia: "ap.pintura-2",
        },
        {
          ...base,
          id: "2",
          nome: "Laje",
          agrupador: "Estrutura",
          codigo_sequencia: "ap.estrutura",
        },
      ],
      "agrupador",
      "2027-01-05",
    );
    expect(gs.map((g) => g.grupo)).toEqual(["Estrutura", "Acabamento"]);
  });
});
