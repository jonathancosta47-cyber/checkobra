import { describe, expect, it } from "vitest";
import {
  agruparJornadas,
  aplicarTratamentos,
  calcularDia,
  cargaSemanal,
  cercaDoPonto,
  cnoFormatoValido,
  dentroPoligono,
  distanciaM,
  ESCALAS_MODELO,
  espelho,
  jornadaDoDia,
  mascararCno,
  periodoDe,
  proximaMarcacao,
  REGRAS_PADRAO,
  saldoBanco,
  sha256Hex,
  textoHash,
  verificarCadeia,
  type Cerca,
  type Escala,
} from "@/lib/ponto";
import {
  divergenciaMedicao,
  minutosDosPares,
  permanencia,
  presentesAgora,
  ratearDia,
} from "@/lib/efetivo";

const ESC44 = ESCALAS_MODELO[0]!.escala;
const SEM = new Set<string>();
const t = (data: string, h: string) => `${data}T${h}:00-03:00`;
const m = (data: string, h: string) => ({
  data_hora: t(data, h),
  dentro_cerca: true,
  offline: false,
});
const dia = (
  data: string,
  horas: string[],
  extra: Partial<Parameters<typeof calcularDia>[0]> = {},
) =>
  calcularDia({
    data,
    marcacoes: horas.map((h) => m(data, h)),
    jornada: jornadaDoDia(ESC44, data, SEM),
    regras: REGRAS_PADRAO,
    abonoMin: null,
    ultimaSaidaAnterior: null,
    ...extra,
  });

describe("cerca virtual", () => {
  const obra = { lat: -23.55052, lng: -46.633308 };
  it("distância e círculo com folga da precisão do GPS", () => {
    expect(Math.round(distanciaM(obra, { lat: -23.55142, lng: -46.633308 }))).toBe(100);
    const c: Cerca = {
      id: "c",
      empreendimento_id: "e",
      cno_id: "k",
      tipo: "circulo",
      lat: obra.lat,
      lng: obra.lng,
      raio_m: 80,
      poligono: [],
    };
    const p = { lat: -23.55142, lng: -46.633308 }; // 100 m
    expect(cercaDoPonto(p, [c])).toBeNull();
    expect(cercaDoPonto(p, [c], 30)?.id).toBe("c");
    expect(cercaDoPonto(p, [c], 500)).toBeNull(); // folga limitada a 50 m
  });
  it("polígono (côncavo)", () => {
    const L = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 10 },
      { lat: 5, lng: 10 },
      { lat: 5, lng: 5 },
      { lat: 10, lng: 5 },
      { lat: 10, lng: 0 },
    ];
    expect(dentroPoligono({ lat: 2, lng: 2 }, L)).toBe(true);
    expect(dentroPoligono({ lat: 8, lng: 8 }, L)).toBe(false);
  });
});

describe("CNO", () => {
  it("formato de 12 dígitos e máscara 00.000.00000/00", () => {
    expect(cnoFormatoValido("90.012.34567/89")).toBe(true);
    expect(cnoFormatoValido("9001234567")).toBe(false);
    expect(mascararCno("900123456789")).toBe("90.012.34567/89");
    expect(mascararCno("90012")).toBe("90.012");
  });
});

describe("escalas", () => {
  it("44h: seg–qui 9h, sex 8h, sábado folga, feriado folga; 12x36 alterna", () => {
    expect(cargaSemanal(ESC44)).toBe(44 * 60);
    expect(cargaSemanal(ESCALAS_MODELO[1]!.escala)).toBe(44 * 60);
    expect(jornadaDoDia(ESC44, "2026-12-14", SEM).minutos).toBe(540); // segunda
    expect(jornadaDoDia(ESC44, "2026-12-18", SEM).minutos).toBe(480); // sexta
    expect(jornadaDoDia(ESC44, "2026-12-19", SEM).trabalha).toBe(false); // sábado
    expect(jornadaDoDia(ESC44, "2026-12-25", new Set(["2026-12-25"])).trabalha).toBe(false);
    const e: Escala = {
      tipo: "12x36",
      inicio_ciclo: "2026-12-14",
      entrada: "19:00",
      saida: "07:00",
      intervalo_min: 60,
    };
    expect(jornadaDoDia(e, "2026-12-16", SEM)).toMatchObject({
      trabalha: true,
      entrada: 1140,
      saida: 1860,
      minutos: 660,
    });
    expect(jornadaDoDia(e, "2026-12-15", SEM).trabalha).toBe(false);
  });
  it("próxima marcação sugerida", () => {
    expect(proximaMarcacao(0)).toBe("entrada");
    expect(proximaMarcacao(2)).toBe("volta_intervalo");
    expect(proximaMarcacao(1, false)).toBe("saida");
  });
});

describe("cálculo do dia", () => {
  it("dentro da tolerância (até 5 min por marcação e 10 no dia): não desconta nem paga extra", () => {
    const d = dia("2026-12-14", ["07:04", "12:00", "13:00", "17:03"]);
    expect(d).toMatchObject({ normais: 540, extras50: 0, atraso: 0, inconsistencias: [] });
  });
  it("passou da tolerância: atraso conta inteiro e extras", () => {
    const a = dia("2026-12-14", ["07:20", "12:00", "13:00", "17:00"]);
    expect(a).toMatchObject({ atraso: 20, normais: 520, extras50: 0 });
    const x = dia("2026-12-14", ["07:00", "12:00", "13:00", "18:30"]);
    expect(x).toMatchObject({ normais: 540, extras50: 90 });
  });
  it("intervalo curto, marcação ímpar, fora da cerca e offline viram inconsistência", () => {
    expect(dia("2026-12-14", ["07:00", "12:00", "12:30", "17:00"]).inconsistencias).toContain(
      "intervalo_curto",
    );
    expect(dia("2026-12-14", ["07:00", "12:00", "13:00"]).inconsistencias).toContain(
      "marcacao_impar",
    );
    const d = calcularDia({
      data: "2026-12-14",
      marcacoes: [
        { data_hora: t("2026-12-14", "07:00"), dentro_cerca: false, offline: true },
        { data_hora: t("2026-12-14", "17:00"), dentro_cerca: true, offline: false },
      ],
      jornada: jornadaDoDia(ESC44, "2026-12-14", SEM),
      regras: REGRAS_PADRAO,
      abonoMin: null,
      ultimaSaidaAnterior: t("2026-12-13", "23:00"),
    });
    expect(d.inconsistencias).toEqual(
      expect.arrayContaining(["fora_da_cerca", "offline", "interjornada_curta"]),
    );
  });
  it("falta, abono e trabalho em folga (100%)", () => {
    expect(dia("2026-12-14", [])).toMatchObject({ falta: 540, inconsistencias: ["falta"] });
    expect(dia("2026-12-14", [], { abonoMin: Number.POSITIVE_INFINITY })).toMatchObject({
      falta: 0,
      normais: 540,
    });
    const meio = dia("2026-12-14", ["07:00", "12:00"], { abonoMin: 240 });
    expect(meio).toMatchObject({ saidaAntecipada: 0, normais: 540, falta: 0 });
    expect(dia("2026-12-19", ["07:00", "11:00"])).toMatchObject({
      extras100: 240,
      inconsistencias: ["sem_escala"],
    });
  });
  it("hora noturna reduzida: 22h–05h real = 8h computadas", () => {
    const e: Escala = {
      tipo: "12x36",
      inicio_ciclo: "2026-12-14",
      entrada: "22:00",
      saida: "05:00",
      intervalo_min: 0,
    };
    const d = calcularDia({
      data: "2026-12-14",
      marcacoes: [m("2026-12-14", "22:00"), m("2026-12-15", "05:00")],
      jornada: jornadaDoDia(e, "2026-12-14", SEM),
      regras: REGRAS_PADRAO,
      abonoMin: null,
      ultimaSaidaAnterior: null,
    });
    expect(d.noturnas).toBe(480);
    // 7 h reais = 8 h computadas, e a jornada prevista também é contada assim: sem extra
    expect(d).toMatchObject({ previsto: 480, normais: 480, extras50: 0 });
  });
});

describe("espelho, tratamentos e jornadas que viram a noite", () => {
  it("a saída depois da meia-noite fica no dia em que a jornada começou", () => {
    const g = agruparJornadas([
      { data_hora: t("2026-12-14", "19:00") },
      { data_hora: t("2026-12-15", "07:00") },
    ]);
    expect([...g.keys()]).toEqual(["2026-12-14"]);
  });
  it("desconsiderar e incluir sem mexer na marcação original; anular desfaz", () => {
    const ms = [
      { id: "a", nsr: 1, data_hora: t("2026-12-14", "07:00"), dentro_cerca: true, offline: false },
      { id: "b", nsr: 2, data_hora: t("2026-12-14", "07:01"), dentro_cerca: true, offline: false },
      { id: "c", nsr: 3, data_hora: t("2026-12-14", "17:00"), dentro_cerca: true, offline: false },
    ];
    const tr = [
      {
        id: "t1",
        tipo: "desconsiderar" as const,
        data: "2026-12-14",
        marcacao_id: "b",
        data_hora: null,
        minutos: null,
        tratamento_id: null,
        motivo: "duplicada",
      },
      {
        id: "t2",
        tipo: "inclusao" as const,
        data: "2026-12-14",
        marcacao_id: null,
        data_hora: t("2026-12-14", "12:00"),
        minutos: null,
        tratamento_id: null,
        motivo: "esqueceu",
      },
      {
        id: "t3",
        tipo: "inclusao" as const,
        data: "2026-12-14",
        marcacao_id: null,
        data_hora: t("2026-12-14", "13:00"),
        minutos: null,
        tratamento_id: null,
        motivo: "esqueceu",
      },
    ];
    const ef = aplicarTratamentos(ms, tr);
    expect(ef.map((x) => x.id)).toEqual(["a", "t2", "t3", "c"]);
    const anulado = aplicarTratamentos(ms, [
      ...tr,
      { ...tr[0]!, id: "t4", tipo: "anular", tratamento_id: "t1" },
    ]);
    expect(anulado.map((x) => x.id)).toContain("b");
    const e = espelho({
      inicio: "2026-12-14",
      fim: "2026-12-15",
      marcacoes: ef,
      tratamentos: tr,
      escala: ESC44,
      feriados: SEM,
      regras: REGRAS_PADRAO,
    });
    expect(e.dias[0]).toMatchObject({ normais: 540, inconsistencias: [] });
    expect(e.dias[1]).toMatchObject({ falta: 540 });
    expect(e.totais).toMatchObject({ previsto: 1080, normais: 540, falta: 540, diasComFalta: 1 });
  });
});

describe("período e banco de horas", () => {
  it("período de 21 a 20 e mês civil", () => {
    expect(periodoDe("2026-12-14", 20)).toEqual({ inicio: "2026-11-21", fim: "2026-12-20" });
    expect(periodoDe("2026-12-21", 20)).toEqual({ inicio: "2026-12-21", fim: "2027-01-20" });
    expect(periodoDe("2026-02-10", 31)).toEqual({ inicio: "2026-02-01", fim: "2026-02-28" });
  });
  it("débito consome o crédito mais antigo; crédito vencido sai do saldo", () => {
    const s = saldoBanco(
      [
        { competencia: "2026-06-20", minutos: 120, vencimento: "2026-12-10" },
        { competencia: "2026-09-20", minutos: 300, vencimento: "2027-01-05" },
        { competencia: "2026-10-20", minutos: -60, vencimento: null },
      ],
      "2026-12-14",
    );
    expect(s).toEqual({ saldo: 300, vencendo30: 300, vencido: 60 });
  });
});

describe("hash encadeado", () => {
  it("encadeia e detecta alteração", async () => {
    const base = { pessoa_id: "p", lat: -23.5, lng: -46.6, offline: false, origem: "celular" };
    const m1 = { ...base, nsr: 1, hash_anterior: "", data_hora: "2026-12-14T10:00:00Z" };
    const h1 = await sha256Hex(textoHash(m1));
    const m2 = { ...base, nsr: 2, hash_anterior: h1, data_hora: "2026-12-14T20:00:00Z" };
    const h2 = await sha256Hex(textoHash(m2));
    expect(textoHash(m1)).toBe("|1|p|2026-12-14T10:00:00Z|-23.500000|-46.600000|0|celular");
    expect(
      await verificarCadeia([
        { ...m1, hash: h1 },
        { ...m2, hash: h2 },
      ]),
    ).toEqual({ ok: true, quebraNsr: null });
    expect(
      await verificarCadeia([
        { ...m1, hash: h1 },
        { ...m2, data_hora: "2026-12-14T19:00:00Z", hash: h2 },
      ]),
    ).toEqual({ ok: false, quebraNsr: 2 });
  });
});

describe("efetivo", () => {
  it("presentes agora, permanência e rateio por CNO", () => {
    const p = presentesAgora({
      marcacoes: [
        { pessoa_id: "a", data_hora: t("2026-12-14", "07:00") },
        { pessoa_id: "b", data_hora: t("2026-12-14", "07:00") },
        { pessoa_id: "b", data_hora: t("2026-12-14", "12:00") },
      ],
      acessos: [
        { pessoa_id: "x", data_hora: t("2026-12-14", "07:00"), tipo: "entrada" },
        { pessoa_id: "y", data_hora: t("2026-12-14", "07:00"), tipo: "entrada", permitido: false },
        { pessoa_id: "z", data_hora: t("2026-12-14", "07:00"), tipo: "entrada" },
        { pessoa_id: "z", data_hora: t("2026-12-14", "11:30"), tipo: "saida" },
      ],
    });
    expect(p).toEqual({ proprios: ["a"], terceiros: ["x"] });
    expect(
      permanencia([
        { pessoa_id: "z", data_hora: t("2026-12-14", "07:00"), tipo: "entrada" },
        { pessoa_id: "z", data_hora: t("2026-12-14", "11:30"), tipo: "saida" },
      ]).get("z"),
    ).toBe(270);
    const r = ratearDia({
      pessoa_id: "a",
      data: "2026-12-14",
      trabalhado: 480,
      cnoDaMarcacao: "cno1",
      alocacoes: [
        { pessoa_id: "a", data: "2026-12-14", cno_id: "cno2", servico: "3.1", minutos: 240 },
      ],
    });
    expect(r.map((x) => [x.cno_id, x.minutos])).toEqual([
      ["cno2", 240],
      ["cno1", 240],
    ]);
    expect(divergenciaMedicao(110, 100)).toEqual({ dif: 10, pct: 10, alerta: false });
    expect(divergenciaMedicao(130, 100).alerta).toBe(true);
  });
});

describe("minutos pelos pares", () => {
  it("soma os pares e ignora a marcação sem par", () => {
    const d = "2026-12-14";
    expect(minutosDosPares([t(d, "07:00"), t(d, "12:00"), t(d, "13:00"), t(d, "17:00")])).toBe(540);
    expect(minutosDosPares([t(d, "07:00"), t(d, "12:00"), t(d, "13:00")])).toBe(300);
  });
});
