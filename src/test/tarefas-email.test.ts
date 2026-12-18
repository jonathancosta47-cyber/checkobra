import { describe, expect, it } from "vitest";
import {
  avisosDePrazo,
  dobrar,
  emBrasilia,
  envioSemanalDevido,
  lembretesDevidos,
  montarEmailConvite,
  montarEmailNotificacao,
  montarEmailResumoDiario,
  montarIcs,
  montarIcsFeed,
  normalizarEmails,
  ocorreNoDia,
  resumoDevido,
  rruleDe,
} from "../../supabase/functions/_shared/tarefas-email";

const ev = {
  id: "ev1",
  titulo: "Reunião de obra; semanal, com cliente",
  inicio: "2027-01-05T11:00:00Z", // 08:00 em Brasília
  fim: "2027-01-05T12:30:00Z",
  dia_inteiro: false,
  local: "Canteiro",
  link: "https://meet.example/abc",
  pauta: "Andamento\nSuprimentos",
  sequencia: 2,
  cancelado: false,
  recorrencia: { freq: "semanal", intervalo: 1, dias_semana: [2, 4], ate: "2027-03-31" },
  lembretes: [1440, 30],
};

describe("calendário (.ics)", () => {
  it("convite REQUEST com UID fixo, sequência, horário em UTC, repetição e lembretes", () => {
    const ics = montarIcs(ev, {
      metodo: "REQUEST",
      organizador: { nome: "Ana", email: "ana@obra.com" },
      convidados: [{ nome: "Projetista", email: "p@x.com", resposta: "aceito" }],
      agora: "2027-01-01T10:00:00Z",
    });
    expect(ics).toContain("METHOD:REQUEST\r\n");
    expect(ics).toContain("UID:ev1@checkobra\r\n");
    expect(ics).toContain("SEQUENCE:2\r\n");
    expect(ics).toContain("DTSTART:20270105T110000Z\r\n");
    expect(ics).toContain("DTEND:20270105T123000Z\r\n");
    expect(ics).toContain(String.raw`SUMMARY:Reunião de obra\; semanal\, com cliente`);
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270331T235959Z");
    expect(ics).toContain("PARTSTAT=ACCEPTED");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    // nenhuma linha passa de 75 bytes
    for (const l of ics.split("\r\n"))
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
  it("cancelamento e dia inteiro", () => {
    const c = montarIcs(
      {
        ...ev,
        dia_inteiro: true,
        inicio: "2027-01-05T03:00:00Z",
        fim: "2027-01-06T02:59:00Z",
        recorrencia: null,
      },
      { metodo: "CANCEL", organizador: { nome: "Ana", email: "a@x.com" }, convidados: [] },
    );
    expect(c).toContain("METHOD:CANCEL");
    expect(c).toContain("STATUS:CANCELLED");
    expect(c).toContain("DTSTART;VALUE=DATE:20270105");
    expect(c).toContain("DTEND;VALUE=DATE:20270106");
    expect(c).not.toContain("VALARM");
  });
  it("feed para assinar e regras de repetição", () => {
    const f = montarIcsFeed([ev], "CheckObra — Ana", "https://app");
    expect(f).toContain("METHOD:PUBLISH");
    expect(f).toContain("X-WR-CALNAME:CheckObra — Ana");
    expect(rruleDe({ freq: "mensal", intervalo: 2, dia_mes: 31 })).toBe(
      "RRULE:FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=31",
    );
    expect(rruleDe(null)).toBeNull();
    expect(
      dobrar("x".repeat(160))
        .split("\r\n ")
        .map((p) => p.length),
    ).toEqual([75, 74, 11]);
  });
});

describe("e-mails", () => {
  it("convite do externo traz os botões com o token e o do interno o link da agenda", () => {
    const base = {
      situacao: "novo" as const,
      titulo: "Reunião com projetistas",
      inicio: ev.inicio,
      fim: ev.fim,
      dia_inteiro: false,
      local: "Sala 2",
      link: "",
      pauta: "Compatibilização",
      organizador: "Ana",
      empresa: "Construtora",
      destinatario: "Paulo",
    };
    const ext = montarEmailConvite({
      ...base,
      respostas: {
        aceitar: "https://app/convite/t?r=aceito",
        talvez: "https://app/convite/t?r=talvez",
        recusar: "https://app/convite/t?r=recusado",
      },
    });
    expect(ext.assunto).toBe(
      "Convite: Reunião com projetistas — terça, 05/01/2027, 08:00 às 09:30",
    );
    expect(ext.html).toContain("https://app/convite/t?r=aceito");
    const canc = montarEmailConvite({ ...base, situacao: "cancelado", app: "https://app/x" });
    expect(canc.assunto.startsWith("Cancelado: ")).toBe(true);
    expect(canc.html).not.toContain("Responder na agenda");
  });
  it("notificação com link e resumo diário", () => {
    const n = montarEmailNotificacao(
      {
        tipo: "atribuida",
        titulo: "Tarefa para você: <Cotar aço>",
        corpo: "Atribuída por Eng",
        link: "/tarefas?tarefa=1",
      },
      "https://app/",
    );
    expect(n.html).toContain("&lt;Cotar aço&gt;");
    expect(n.texto).toContain("https://app/tarefas?tarefa=1");
    const r = montarEmailResumoDiario(
      {
        nome: "Ana Souza",
        data: "2027-01-06",
        compromissos: [{ hora: "08:00", titulo: "Reunião", local: "" }],
        vencemHoje: [],
        atrasadas: [{ titulo: "Contrato", dias: 3 }],
        caixa: 2,
      },
      "https://app",
    );
    expect(r.assunto).toBe("Seu dia: 1 compromisso, 1 tarefa atrasada");
    expect(r.html).toContain("Bom dia, Ana!");
    expect(normalizarEmails("a@x.com; B@X.com,  ruim a@x.com")).toEqual({
      validos: ["a@x.com", "b@x.com"],
      invalidos: ["ruim"],
    });
  });
});

describe("o que está na hora", () => {
  it("horário de Brasília, resumo diário e envio semanal uma vez", () => {
    const a = emBrasilia("2027-01-08T20:05:00Z"); // sexta 17:05
    expect(a).toEqual({ data: "2027-01-08", hora: "17:05", h: 17, dow: 5 });
    expect(resumoDevido({ resumo_diario: true, resumo_hora: 7, resumo_enviado_em: null }, a)).toBe(
      true,
    );
    expect(
      resumoDevido({ resumo_diario: true, resumo_hora: 7, resumo_enviado_em: "2027-01-08" }, a),
    ).toBe(false);
    expect(resumoDevido({ resumo_diario: true, resumo_hora: 18, resumo_enviado_em: null }, a)).toBe(
      false,
    );
    expect(
      envioSemanalDevido({ ativo: true, dia_semana: 5, hora: 17, ultimo_envio: null }, a),
    ).toBe(true);
    expect(
      envioSemanalDevido({ ativo: true, dia_semana: 5, hora: 17, ultimo_envio: "2027-01-08" }, a),
    ).toBe(false);
    expect(
      envioSemanalDevido({ ativo: true, dia_semana: 4, hora: 17, ultimo_envio: null }, a),
    ).toBe(false);
  });
  it("repetições e lembretes devidos (sem repetir)", () => {
    expect(ocorreNoDia(ev.recorrencia, "2027-01-05", "2027-01-07")).toBe(true); // quinta
    expect(ocorreNoDia(ev.recorrencia, "2027-01-05", "2027-01-08")).toBe(false);
    expect(ocorreNoDia(ev.recorrencia, "2027-01-05", "2027-04-01")).toBe(false); // passou do "até"
    expect(
      ocorreNoDia({ freq: "mensal", intervalo: 1, dia_mes: 31 }, "2027-01-31", "2027-02-28"),
    ).toBe(true);
    // quinta 07/01 às 08:00: lembrete de 30 min às 07:30 (10:30 UTC)
    const devidos = lembretesDevidos([ev], "2027-01-07T10:35:00Z", 10, new Set());
    expect(devidos).toEqual([
      { evento_id: "ev1", dia: "2027-01-07", minutos: 30, inicio: "2027-01-07T11:00:00.000Z" },
    ]);
    expect(
      lembretesDevidos([ev], "2027-01-07T10:35:00Z", 10, new Set(["ev1|2027-01-07|30"])),
    ).toEqual([]);
    // o de 1 dia antes da quinta saiu na quarta 08:00
    expect(
      lembretesDevidos([ev], "2027-01-06T11:05:00Z", 10, new Set()).map((x) => [x.dia, x.minutos]),
    ).toEqual([["2027-01-07", 1440]]);
  });
  it("avisos de prazo: amanhã e atrasadas, só com responsável e abertas", () => {
    const t = (id: string, prazo: string | null, resp: string | null = "u", feita = false) => ({
      id,
      prazo,
      responsavel_id: resp,
      concluida_em: feita ? "x" : null,
    });
    const a = avisosDePrazo(
      [
        t("a", "2027-01-07"),
        t("b", "2027-01-05"),
        t("c", "2027-01-05", null),
        t("d", "2027-01-04", "u", true),
      ],
      "2027-01-06",
    );
    expect(a.amanha.map((x) => x.id)).toEqual(["a"]);
    expect(a.atrasadas.map((x) => x.id)).toEqual(["b"]);
  });
});
