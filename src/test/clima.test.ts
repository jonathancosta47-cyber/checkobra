import { describe, expect, it } from "vitest";
import previsao from "./fixtures/open-meteo-previsao.json";
import dia from "./fixtures/open-meteo-dia.json";
import geo from "./fixtures/open-meteo-geocodificacao.json";
import {
  cacheValido,
  chaveCache,
  lerDiaObservado,
  lerGeocodificacao,
  lerPrevisao,
  praticavelPelaRegra,
  predominante,
  tempoDoCodigo,
  textoDaCoordenada,
  urlDoDia,
  urlPrevisao,
  urlsOpenMeteo,
  type ConfigClima,
} from "@/lib/clima";

const GRATIS: ConfigClima = { provedor: "open-meteo", apiUrl: "", apiKey: "" };
const PAGO: ConfigClima = { provedor: "open-meteo", apiUrl: "", apiKey: "segredo" };

describe("código WMO", () => {
  it("texto e ícone em português", () => {
    expect(tempoDoCodigo(0)).toMatchObject({ texto: "Céu limpo", icone: "sol" });
    expect(tempoDoCodigo(3)).toMatchObject({ texto: "Nublado", icone: "nuvem" });
    expect(tempoDoCodigo(61)).toMatchObject({ texto: "Chuva fraca", icone: "chuva" });
    expect(tempoDoCodigo(65)).toMatchObject({ texto: "Chuva forte", icone: "chuva_forte" });
    expect(tempoDoCodigo(95)).toMatchObject({ texto: "Tempestade", icone: "tempestade" });
    expect(tempoDoCodigo(null)).toMatchObject({ texto: "Sem informação", icone: "desconhecido" });
    expect(tempoDoCodigo(42).icone).toBe("desconhecido");
  });
});

describe("previsão de 7 dias", () => {
  it("lê o formato diário da Open-Meteo", () => {
    const p = lerPrevisao(previsao);
    expect(p).toHaveLength(7);
    expect(p[2]).toEqual({
      data: "2026-12-09",
      codigo: 95,
      tmin: 17,
      tmax: 24,
      chuva: 22.1,
      probabilidade: 95,
      ventoMax: 41.5,
    });
    expect(p[6]!.codigo).toBeNull();
    expect(lerPrevisao({})).toEqual([]);
  });
});

describe("observado por turno", () => {
  it("predominante: o mais frequente; empate, o mais severo", () => {
    expect(predominante([3, 3, 61])).toBe(3);
    expect(predominante([3, 61])).toBe(61);
    expect(predominante([null, null])).toBeNull();
  });
  it("manhã, tarde e noite com chuva acumulada e sugestão de praticável", () => {
    const d = lerDiaObservado(dia, "2026-12-07")!;
    const [manha, tarde, noite] = d.turnos;
    expect(manha).toEqual({
      turno: "manha",
      codigo: 3,
      chuva: 0.4,
      tempestade: false,
      praticavelSugerido: true,
    });
    // 12h–16h: 0,5 + 0,5 + 8,2 + 3,1 + 0,5 = 12,8 mm, com tempestade
    expect(tarde).toMatchObject({
      turno: "tarde",
      codigo: 61,
      chuva: 12.8,
      tempestade: true,
      praticavelSugerido: false,
    });
    expect(noite).toMatchObject({
      turno: "noite",
      codigo: 61,
      chuva: 1.5,
      praticavelSugerido: true,
    });
    expect(d.ventoMax).toBe(38.5);
    expect(d.chuva).toBe(14.7);
    expect(d.tmin).toBe(Math.min(...dia.hourly.temperature_2m));
    expect(d.tmax).toBe(Math.max(...dia.hourly.temperature_2m));
    expect(lerDiaObservado(dia, "2026-12-08")).toBeNull();
  });
  it("regra configurável: chuva ≥ limite ou tempestade", () => {
    expect(praticavelPelaRegra(4.9, false)).toBe(true);
    expect(praticavelPelaRegra(5, false)).toBe(false);
    expect(praticavelPelaRegra(0, true)).toBe(false);
    expect(praticavelPelaRegra(0, true, { chuvaMm: 5, tempestade: false })).toBe(true);
    expect(praticavelPelaRegra(3, false, { chuvaMm: 2, tempestade: true })).toBe(false);
    const d = lerDiaObservado(dia, "2026-12-07", { chuvaMm: 1, tempestade: true })!;
    expect(d.turnos.map((t) => t.praticavelSugerido)).toEqual([true, false, false]);
  });
});

describe("provedor e URLs", () => {
  it("sem chave usa o endpoint gratuito; com chave, o comercial e manda apikey", () => {
    expect(urlsOpenMeteo(GRATIS).previsao).toBe("https://api.open-meteo.com/v1/forecast");
    expect(urlsOpenMeteo(PAGO).previsao).toBe("https://customer-api.open-meteo.com/v1/forecast");
    expect(urlPrevisao(GRATIS, -23.55, -46.63)).not.toContain("apikey");
    expect(urlPrevisao(PAGO, -23.55, -46.63)).toContain("apikey=segredo");
    expect(urlPrevisao(GRATIS, -23.55, -46.63)).toContain("forecast_days=7");
  });
  it("dia recente pela previsão; dia antigo pelo arquivo (histórico)", () => {
    expect(urlDoDia(GRATIS, 1, 2, "2026-12-05", "2026-12-07")).toContain(
      "api.open-meteo.com/v1/forecast",
    );
    expect(urlDoDia(GRATIS, 1, 2, "2026-11-20", "2026-12-07")).toContain(
      "archive-api.open-meteo.com/v1/archive",
    );
    expect(urlDoDia(GRATIS, 1, 2, "2026-11-20", "2026-12-07")).toContain("start_date=2026-11-20");
  });
});

describe("cache", () => {
  const agora = new Date("2026-12-07T14:20:00Z");
  it("previsão vale até virar a hora", () => {
    expect(chaveCache("previsao", agora)).toBe("previsao");
    expect(
      cacheValido({ tipo: "previsao", obtido_em: "2026-12-07T14:01:00Z" }, agora, "2026-12-07"),
    ).toBe(true);
    expect(
      cacheValido({ tipo: "previsao", obtido_em: "2026-12-07T13:59:00Z" }, agora, "2026-12-07"),
    ).toBe(false);
  });
  it("dia passado obtido depois que o dia acabou é definitivo; hoje, até virar a hora", () => {
    expect(chaveCache("dia", agora, "2026-12-01")).toBe("dia:2026-12-01");
    expect(
      cacheValido(
        { tipo: "dia", data: "2026-12-01", obtido_em: "2026-12-03T10:00:00Z" },
        agora,
        "2026-12-07",
      ),
    ).toBe(true);
    expect(
      cacheValido(
        { tipo: "dia", data: "2026-12-07", obtido_em: "2026-12-07T13:00:00Z" },
        agora,
        "2026-12-07",
      ),
    ).toBe(false);
    expect(
      cacheValido(
        { tipo: "dia", data: "2026-12-07", obtido_em: "2026-12-07T14:05:00Z" },
        agora,
        "2026-12-07",
      ),
    ).toBe(true);
    // dia passado obtido no próprio dia (incompleto): só vale na mesma hora
    expect(
      cacheValido(
        { tipo: "dia", data: "2026-12-06", obtido_em: "2026-12-06T15:00:00Z" },
        agora,
        "2026-12-07",
      ),
    ).toBe(false);
  });
});

describe("geocodificação", () => {
  it("só lugares do Brasil, com a UF", () => {
    expect(lerGeocodificacao(geo)).toEqual([
      { nome: "Campinas", uf: "SP", latitude: -22.90556, longitude: -47.06083 },
      { nome: "Campinas do Sul", uf: "RS", latitude: -27.7172, longitude: -52.6247 },
    ]);
    expect(textoDaCoordenada(-22.90556, -47.06083)).toBe("22.9056° S, 47.0608° O");
  });
});
