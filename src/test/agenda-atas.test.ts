import { describe, expect, it } from "vitest";
import {
  conflitos,
  diasDaVisao,
  dispor,
  horaDaGrade,
  horaEmBrasilia,
  instante,
  ocorrencias,
  remarcar,
  rotuloHorario,
} from "@/lib/agenda";
import {
  assuntosAutomaticos,
  faltasParaRevisao,
  lerAssuntos,
  modelo,
  presencasDosConvidados,
  proximoStatus,
  tarefasDosItens,
} from "@/lib/atas";
import { montarSemana, nomeArquivoSemana, type TarefaSemana } from "@/lib/semana-tarefas";

const ev = (id: string, ini: string, fim: string, extra: Record<string, unknown> = {}) => ({
  id,
  titulo: id,
  inicio: instante(ini.slice(0, 10), ini.slice(11)),
  fim: instante(fim.slice(0, 10), fim.slice(11)),
  dia_inteiro: false,
  ...extra,
});

describe("agenda: horário de Brasília e ocorrências", () => {
  it("converte dia + hora de Brasília e volta", () => {
    expect(instante("2027-01-06", "09:30")).toBe("2027-01-06T12:30:00.000Z");
    expect(horaEmBrasilia("2027-01-06T12:30:00Z")).toBe("09:30");
  });
  it("expande a reunião semanal só no período pedido", () => {
    const r = ev("obra", "2027-01-04 08:00", "2027-01-04 09:00", {
      recorrencia: { freq: "semanal", intervalo: 1 },
    });
    const occ = ocorrencias([r], "2027-01-10", "2027-01-24");
    expect(occ.map((o) => o.chave)).toEqual(["obra@2027-01-11", "obra@2027-01-18"]);
    expect(horaEmBrasilia(occ[0]!.inicio)).toBe("08:00");
    expect(occ[0]!.repeticao).toBe(true);
    // cancelado não aparece
    expect(ocorrencias([{ ...r, cancelado: true }], "2027-01-04", "2027-01-24")).toEqual([]);
  });
  it("coloca eventos sobrepostos lado a lado", () => {
    const occ = ocorrencias(
      [
        ev("a", "2027-01-06 09:00", "2027-01-06 10:00"),
        ev("b", "2027-01-06 09:30", "2027-01-06 11:00"),
        ev("c", "2027-01-06 11:00", "2027-01-06 12:00"),
      ],
      "2027-01-06",
      "2027-01-06",
    );
    const p = dispor(occ, "2027-01-06");
    const por = Object.fromEntries(p.map((x) => [x.evento.id, [x.de, x.ate, x.coluna, x.colunas]]));
    expect(por).toEqual({ a: [540, 600, 0, 2], b: [570, 660, 1, 2], c: [660, 720, 0, 1] });
  });
  it("conflitos por pessoa e remarcar mantendo a duração", () => {
    const evs = [
      { ...ev("x", "2027-01-06 09:00", "2027-01-06 10:00"), pessoas: ["u1", "u2"] },
      { ...ev("y", "2027-01-06 10:00", "2027-01-06 11:00"), pessoas: ["u1"] },
    ];
    const h = { inicio: instante("2027-01-06", "09:30"), fim: instante("2027-01-06", "10:00") };
    const c = conflitos(evs, h);
    expect([...c.keys()].sort()).toEqual(["u1", "u2"]);
    expect(c.get("u1")!.map((e) => e.id)).toEqual(["x"]); // encostar às 10:00 não conta
    const r = remarcar(evs[0]!, "2027-01-08", "14:00");
    expect(rotuloHorario({ ...r, dia_inteiro: false })).toBe("14:00–15:00");
    expect(horaDaGrade(9 * 60 + 8)).toBe("09:15");
  });
  it("dias da semana e do mês", () => {
    expect(diasDaVisao("semana", "2027-01-06")[0]).toBe("2027-01-04");
    const mes = diasDaVisao("mes", "2027-02-10");
    expect(mes[0]).toBe("2027-02-01");
    expect(mes.at(-1)).toBe("2027-02-28");
    expect(mes.length % 7).toBe(0);
  });
});

describe("atas", () => {
  const agora = { data: "2027-01-06", hora: "10:00" };
  it("modelo da reunião de obra: pauta + atrasadas + restrições + pendências", () => {
    const a = assuntosAutomaticos(
      modelo("obra_semanal"),
      {
        tarefas: [
          {
            id: "t",
            titulo: "Contrato do elevador",
            prazo: "2027-01-03",
            concluida_em: null,
            responsavel_id: "u",
            equipe_id: null,
            prioridade: "alta",
            etiquetas: [],
            origem: "manual",
            responsavel: "Ana",
          },
        ],
        restricoes: [
          {
            descricao: "Projeto de fôrma",
            responsavel: "Projetista",
            data_limite: "2027-01-08",
            concluida_em: null,
          },
          { descricao: "Futura", responsavel: "", data_limite: "2027-03-01", concluida_em: null },
        ],
        atrasosPrazo: [
          { tarefa: "Alvenaria 3º pav.", termino: "2027-01-02", responsavel: "Empreiteira X" },
        ],
        pendencias: [{ texto: "Falar da caçamba" }],
      },
      agora,
    );
    expect(a.slice(0, 5).map((x) => x.origem)).toEqual([
      "pauta",
      "pauta",
      "pauta",
      "pauta",
      "pauta",
    ]);
    expect(a.slice(5).map((x) => x.titulo)).toEqual([
      "Tarefas atrasadas (1)",
      "Restrições do Prazo (1)",
      "Atividades atrasadas no Prazo (1)",
      "Pendências trazidas para a reunião (1)",
    ]);
    expect(a[5]!.anotacoes).toBe("• Contrato do elevador — Ana (3 dias)");
  });
  it("presença pelos convidados, mantendo o que foi marcado", () => {
    const p = presencasDosConvidados(
      [
        { perfil_id: "u1", nome: "Ana" },
        { participante_id: "x1", nome: "Projetista" },
      ],
      [
        { nome: "Ana", perfil_id: "u1", presente: true },
        { nome: "Visitante", presente: true },
      ],
    );
    expect(p.map((x) => [x.nome, x.presente])).toEqual([
      ["Ana", true],
      ["Projetista", false],
      ["Visitante", true],
    ]);
  });
  it("itens de ação viram tarefas (só os novos) e o fluxo de aprovação", () => {
    const itens = [
      { descricao: "Enviar cronograma revisado", responsavel_id: "u1", prazo: "2027-01-10" },
      { descricao: "Já virou", responsavel_id: "u2", prazo: null, tarefa_id: "t9" },
      { descricao: "  ", responsavel_id: null, prazo: null },
    ];
    const t = tarefasDosItens(itens, { titulo: "Reunião de obra", dia: "2027-01-06" });
    expect(t).toHaveLength(1);
    expect(t[0]!.descricao).toBe('Item de ação da ata "Reunião de obra" de 06/01/2027.');
    expect(
      faltasParaRevisao({
        presencas: [],
        assuntos: [],
        itens: [{ descricao: "X", responsavel_id: null, prazo: null }],
      }),
    ).toEqual(["marque quem esteve presente", "todo item de ação precisa de responsável"]);
    expect(proximoStatus("rascunho", "enviar")).toBe("revisao");
    expect(proximoStatus("revisao", "aprovar")).toBe("aprovada");
    expect(proximoStatus("aprovada", "voltar")).toBe("aprovada");
    expect(lerAssuntos([{ titulo: "A", decisoes: ["x", " "] }, null, { titulo: "" }])).toEqual([
      { titulo: "A", anotacoes: "", decisoes: ["x"] },
    ]);
  });
});

describe("PDF da semana: dados", () => {
  const t = (o: Partial<TarefaSemana>): TarefaSemana => ({
    id: Math.random().toString(36),
    titulo: "T",
    responsavel_id: null,
    equipe_id: null,
    prioridade: "media",
    etiquetas: [],
    origem: "manual",
    prazo: null,
    concluida_em: null,
    responsavel: "",
    equipe: "",
    quadro: "Obra",
    ...o,
  });
  it("separa concluídas, atrasadas, em andamento e próxima semana; indicadores por equipe", () => {
    const d = montarSemana(
      "2027-01-04",
      {
        tarefas: [
          t({
            titulo: "Feita no prazo",
            prazo: "2027-01-05",
            concluida_em: "2027-01-05T15:00:00Z",
            equipe: "Suprimentos",
          }),
          t({
            titulo: "Feita atrasada",
            prazo: "2027-01-04",
            concluida_em: "2027-01-07T15:00:00Z",
            equipe: "Suprimentos",
          }),
          t({ titulo: "Atrasada", prazo: "2027-01-02", responsavel: "Ana", equipe: "Engenharia" }),
          t({ titulo: "Andando", prazo: "2027-01-09" }),
          t({ titulo: "Semana que vem", prazo: "2027-01-12" }),
        ],
        eventos: [
          {
            id: "e",
            titulo: "Reunião de obra",
            inicio: instante("2027-01-05", "08:00"),
            fim: instante("2027-01-05", "09:00"),
            dia_inteiro: false,
            local: "Obra",
            tipo: "reuniao",
          },
        ],
        reunioes: [
          {
            titulo: "Reunião de obra",
            inicio: instante("2027-01-05", "08:00"),
            status: "aprovada",
            decisoes: [{ assunto: "Suprimentos", decisao: "Comprar aço" }],
            itens: [],
          },
        ],
      },
      { data: "2027-01-06", hora: "10:00" },
    );
    expect(d.agenda[1]!.eventos).toEqual([
      { hora: "08:00", titulo: "Reunião de obra", local: "Obra", tipo: "reuniao" },
    ]);
    expect(d.concluidas.map((x) => [x.titulo, x.noPrazo])).toEqual([
      ["Feita no prazo", true],
      ["Feita atrasada", false],
    ]);
    expect(d.atrasadas.map((x) => [x.titulo, x.dias])).toEqual([["Atrasada", 4]]);
    expect(d.andamento.map((x) => x.titulo)).toEqual(["Andando"]);
    expect(d.proxima.map((x) => x.titulo)).toEqual(["Semana que vem"]);
    expect(d.indicadores.percNoPrazo).toBe(50);
    expect(d.porEquipe.find((e) => e.equipe === "Suprimentos")).toMatchObject({
      concluidas: 2,
      percNoPrazo: 50,
    });
    expect(d.reunioes).toHaveLength(1);
    expect(nomeArquivoSemana("Obra Ação Já", "2027-01-04")).toBe(
      "semana-obra-acao-ja-2027-01-04.pdf",
    );
  });
});
