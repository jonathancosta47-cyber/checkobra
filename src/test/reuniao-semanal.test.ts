import { describe, expect, it } from "vitest";
import type { Tarefa } from "@/lib/last-planner";
import {
  camposDoResponsavel,
  causasEmUso,
  lerResponsavel,
  montarReuniao,
  opcoesDeCausa,
  problemaDaCausa,
  responsavelDoValor,
  semanaEmAnalise,
  valorDoResponsavel,
} from "@/lib/reuniao-semanal";

const t = (
  id: string,
  termino: string,
  executado: number,
  extra: Partial<Tarefa> = {},
): Tarefa => ({
  id,
  empreendimento_id: "e",
  local_id: null,
  empreiteiro_id: null,
  agrupador: "",
  pacote: "",
  nome: id,
  inicio: "2026-11-01",
  termino,
  peso: null,
  executado,
  concluida_em: executado >= 100 ? termino : null,
  causa_nao_cumprimento: "",
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
  codigo_sequencia: "",
  observacao: "",
  ...extra,
});
const nomes = {
  empreiteiro: (id: string) => ({ e1: "Alvenarias Silva" })[id],
  usuario: (id: string) => ({ u1: "Eng. Ana" })[id],
};

describe("causas da empresa", () => {
  it("sem cadastro usa a padrão; com cadastro, só as ativas na ordem", () => {
    expect(causasEmUso([])).toContain("Clima");
    expect(
      causasEmUso([
        { id: "1", nome: "Chuva", ordem: 2, ativo: true },
        { id: "2", nome: "Material", ordem: 1, ativo: true },
        { id: "3", nome: "Antiga", ordem: 0, ativo: false },
      ]),
    ).toEqual(["Material", "Chuva"]);
    expect(opcoesDeCausa(["Material"], "Antiga")).toEqual(["Material", "Antiga"]);
    expect(opcoesDeCausa(["Material"], "")).toEqual(["Material"]);
  });
  it("valida nome novo ou renomeado", () => {
    expect(problemaDaCausa(" ", [])).toMatch(/Escreva/);
    expect(problemaDaCausa("material", ["Material"])).toMatch(/Já existe/);
    expect(problemaDaCausa("Material", ["Material"], "Material")).toBeNull();
    expect(problemaDaCausa("Falta de projeto", ["Material"])).toBeNull();
  });
});

describe("responsável", () => {
  it("um tipo por vez, ida e volta pelo seletor", () => {
    const r = responsavelDoValor("e:e1");
    expect(camposDoResponsavel(r)).toEqual({
      responsavel_empreiteiro_id: "e1",
      responsavel_usuario_id: null,
      responsavel_nome: "",
    });
    expect(
      valorDoResponsavel(lerResponsavel(camposDoResponsavel(responsavelDoValor("u:u1")))),
    ).toBe("u:u1");
    expect(lerResponsavel(camposDoResponsavel(responsavelDoValor("n", " Zé do gesso ")))).toEqual({
      tipo: "nome",
      nome: "Zé do gesso",
    });
    expect(camposDoResponsavel(responsavelDoValor(""))).toEqual({
      responsavel_empreiteiro_id: null,
      responsavel_usuario_id: null,
      responsavel_nome: "",
    });
  });
});

describe("reunião", () => {
  it("semana em análise é a anterior", () => {
    expect(semanaEmAnalise("2026-11-30")).toBe("2026-11-23"); // segunda
    expect(semanaEmAnalise("2026-12-03")).toBe("2026-11-23");
  });
  it("tarefas da semana, cumpriu ou não, pendências, anteriores e resumos", () => {
    const r = montarReuniao(
      [
        t("ok", "2026-11-25", 100),
        t("sem-causa", "2026-11-26", 60),
        t("completa", "2026-11-27", 40, {
          causa_nao_cumprimento: "Material",
          responsavel_empreiteiro_id: "e1",
          acao_corretiva: "Comprar bloco",
        }),
        t("so-causa", "2026-11-24", 10, { causa_nao_cumprimento: "Material" }),
        t("antiga", "2026-11-13", 80, {
          causa_nao_cumprimento: "Projeto / definição",
          responsavel_usuario_id: "u1",
        }),
        t("antiga-feita", "2026-11-13", 100),
        t("futura", "2026-12-02", 0),
      ],
      "2026-11-23",
      "2026-11-30",
      nomes,
    );
    expect(r.daSemana.map((l) => [l.tarefa.id, l.cumpriu, l.pendente])).toEqual([
      ["so-causa", false, true],
      ["sem-causa", false, true],
      ["completa", false, false],
      ["ok", true, false],
    ]);
    expect(r.daSemana[2]).toMatchObject({ responsavel: "Alvenarias Silva", acao: "Comprar bloco" });
    expect(r.anteriores.map((l) => [l.tarefa.id, l.responsavel])).toEqual([["antiga", "Eng. Ana"]]);
    expect(r).toMatchObject({ planejadas: 4, cumpridas: 1, ppc: 25, pendentes: 2 });
    expect(r.porCausa).toEqual([
      ["Material", 2],
      ["Projeto / definição", 1],
      ["Sem causa informada", 1],
    ]);
    expect(r.porResponsavel[0]).toEqual(["Sem responsável", 2]);
  });
  it("concluída depois do fim da semana não conta como cumprida", () => {
    const r = montarReuniao(
      [t("atrasou", "2026-11-25", 100, { concluida_em: "2026-11-28" })],
      "2026-11-23",
      "2026-12-01",
      nomes,
    );
    expect(r.daSemana[0]!.cumpriu).toBe(false);
  });
});

describe("reunião no formato do Plano semanal", () => {
  it("mesmas linhas do plano (começam ou terminam na semana), PPC e causas da própria semana", async () => {
    const { montarReuniaoNoPlano } = await import("@/lib/reuniao-semanal");
    const tarefas = [
      t("ok", "2026-11-25", 100),
      t("nao", "2026-11-26", 60, {
        causa_nao_cumprimento: "Material",
        responsavel_empreiteiro_id: "e1",
      }),
      t("comeca", "2026-12-10", 10, { inicio: "2026-11-24" }),
      t("fora", "2026-12-20", 0, { inicio: "2026-12-10" }),
    ];
    const { plano, info, reuniao } = montarReuniaoNoPlano(
      {
        tarefas,
        avancos: [],
        restricoes: [],
        locais: [],
        empreiteiros: [{ id: "e1", nome: "Alvenarias Silva" }],
      },
      "2026-11-23",
      "2026-11-30",
      nomes,
    );
    expect(plano.tarefas.map((l) => l.id).sort()).toEqual(["comeca", "nao", "ok"]);
    expect(plano.indicadores.ppcAnterior).toBe(50);
    expect(plano.ppc.at(-1)!.inicio).toBe("2026-11-23");
    expect(plano.causas).toEqual([{ causa: "Material", qtd: 1 }]);
    expect(info.get("ok")).toMatchObject({ cumpriu: true, precisaCausa: false });
    expect(info.get("nao")).toMatchObject({
      cumpriu: false,
      precisaCausa: true,
      causa: "Material",
      responsavel: "Alvenarias Silva",
    });
    expect(info.get("comeca")!.cumpriu).toBeNull();
    expect(reuniao.pendentes).toBe(0);
  });
});
