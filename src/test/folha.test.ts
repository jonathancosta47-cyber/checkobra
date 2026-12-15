import { describe, expect, it } from "vitest";
import { horasDecimais, horasPorCno } from "@/lib/folha";
import type { Dia } from "@/lib/ponto";

const dia = (data: string, x: Partial<Dia> = {}): Dia => ({
  data,
  previsto: 480,
  trabalhado: 480,
  normais: 480,
  extras50: 0,
  extras100: 0,
  noturnas: 0,
  atraso: 0,
  saidaAntecipada: 0,
  falta: 0,
  abono: 0,
  intervalo: 60,
  inconsistencias: [],
  ...x,
});

describe("resumo para a folha", () => {
  it("o dia vai para o CNO da marcação; falta vai para o CNO padrão", () => {
    const r = horasPorCno(
      [
        dia("2026-12-01", { extras50: 60 }),
        dia("2026-12-02"),
        dia("2026-12-03", { trabalhado: 0, normais: 0, falta: 480 }),
      ],
      [
        { data_hora: "2026-12-01T10:00:00Z", cno_id: "A" },
        { data_hora: "2026-12-01T21:00:00Z", cno_id: "A" },
        { data_hora: "2026-12-02T10:00:00Z", cno_id: null },
        { data_hora: "2026-12-02T11:00:00Z", cno_id: "B" },
      ],
      "P",
    );
    expect(r.get("A")).toMatchObject({ dias: 1, normais: 480, extras50: 60 });
    expect(r.get("B")).toMatchObject({ dias: 1, normais: 480 });
    expect(r.get("P")).toMatchObject({ dias: 0, falta: 480, diasComFalta: 1 });
  });
  it("horas decimais com 2 casas", () => {
    expect(horasDecimais(90)).toBe(1.5);
    expect(horasDecimais(50)).toBe(0.83);
  });
});
