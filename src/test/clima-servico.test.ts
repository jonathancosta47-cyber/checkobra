import { describe, expect, it, vi } from "vitest";
import previsao from "./fixtures/open-meteo-previsao.json";
import dia from "./fixtures/open-meteo-dia.json";
import geo from "./fixtures/open-meteo-geocodificacao.json";
import {
  atenderClima,
  configDoAmbiente,
  hojeNoBrasil,
  type DependenciasClima,
  type RegistroCache,
} from "@/lib/clima-servico";

const agora = new Date("2026-12-07T14:20:00Z");
function deps(over: Partial<DependenciasClima> = {}) {
  const cache = new Map<string, RegistroCache>();
  const buscar = vi.fn(async (url: string) =>
    url.includes("geocoding") ? geo : url.includes("daily=") ? previsao : dia,
  );
  const d: DependenciasClima = {
    cfg: { provedor: "open-meteo", apiUrl: "", apiKey: "" },
    agora,
    hoje: "2026-12-07",
    lerEmpreendimento: async (id) =>
      id === "e1"
        ? { latitude: -22.9, longitude: -47.06 }
        : id === "sem"
          ? { latitude: null, longitude: null }
          : null,
    lerCache: async (e, c) => cache.get(`${e}|${c}`) ?? null,
    gravarCache: async (e, r) => {
      cache.set(`${e}|${r.chave}`, { ...r, obtido_em: agora.toISOString() });
    },
    buscar,
    ...over,
  };
  return { d, cache, buscar };
}

describe("serviço de clima", () => {
  it("previsão: chama o provedor uma vez e depois serve do cache na mesma hora", async () => {
    const { d, buscar } = deps();
    const r1 = await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d);
    expect(r1.status).toBe(200);
    expect((r1.corpo as { dados: unknown[]; cache: boolean }).dados).toHaveLength(7);
    expect((r1.corpo as { cache: boolean }).cache).toBe(false);
    const r2 = await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d);
    expect((r2.corpo as { cache: boolean }).cache).toBe(true);
    expect(buscar).toHaveBeenCalledTimes(1);
  });
  it("na hora seguinte, busca de novo", async () => {
    const { d, buscar } = deps();
    await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d);
    await atenderClima(
      { tipo: "previsao", empreendimentoId: "e1" },
      { ...d, agora: new Date("2026-12-07T15:01:00Z") },
    );
    expect(buscar).toHaveBeenCalledTimes(2);
  });
  it("dia: turnos do observado; dia futuro e data inválida recusados", async () => {
    const { d } = deps();
    const r = await atenderClima({ tipo: "dia", empreendimentoId: "e1", data: "2026-12-07" }, d);
    expect(r.status).toBe(200);
    expect((r.corpo as { dados: { turnos: unknown[] } }).dados.turnos).toHaveLength(3);
    expect(
      (await atenderClima({ tipo: "dia", empreendimentoId: "e1", data: "2026-12-08" }, d)).status,
    ).toBe(400);
    expect(
      (await atenderClima({ tipo: "dia", empreendimentoId: "e1", data: "07/12/2026" }, d)).status,
    ).toBe(400);
  });
  it("sem localização, sem acesso ou sem empreendimento", async () => {
    const { d, buscar } = deps();
    expect((await atenderClima({ tipo: "previsao", empreendimentoId: "sem" }, d)).status).toBe(409);
    expect((await atenderClima({ tipo: "previsao", empreendimentoId: "outro" }, d)).status).toBe(
      404,
    );
    expect((await atenderClima({ tipo: "previsao" }, d)).status).toBe(400);
    expect(buscar).not.toHaveBeenCalled();
  });
  it("provedor fora: devolve o último do cache (desatualizado) ou 502", async () => {
    const { d } = deps();
    await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d);
    const fora = {
      ...d,
      agora: new Date("2026-12-07T18:00:00Z"),
      buscar: async () => Promise.reject(new Error("fora")),
    };
    const r = await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, fora);
    expect(r.status).toBe(200);
    expect((r.corpo as { desatualizado: boolean }).desatualizado).toBe(true);
    const { d: d2 } = deps({ buscar: async () => Promise.reject(new Error("fora")) });
    expect((await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d2)).status).toBe(502);
  });
  it("cache de outro lugar (coordenadas mudaram) não vale", async () => {
    const { d, buscar } = deps();
    await atenderClima({ tipo: "previsao", empreendimentoId: "e1" }, d);
    await atenderClima(
      { tipo: "previsao", empreendimentoId: "e1" },
      { ...d, lerEmpreendimento: async () => ({ latitude: -23.5, longitude: -46.6 }) },
    );
    expect(buscar).toHaveBeenCalledTimes(2);
  });
  it("geocodificação e configuração pelo ambiente", async () => {
    const { d } = deps();
    const r = await atenderClima({ tipo: "geocodificar", termo: "Campinas" }, d);
    expect((r.corpo as { lugares: { uf: string }[] }).lugares.map((l) => l.uf)).toEqual([
      "SP",
      "RS",
    ]);
    expect((await atenderClima({ tipo: "geocodificar", termo: "a" }, d)).status).toBe(400);
    expect(configDoAmbiente({})).toEqual({ provedor: "open-meteo", apiUrl: "", apiKey: "" });
    expect(configDoAmbiente({ CLIMA_API_KEY: "k" }).apiKey).toBe("k");
    expect(hojeNoBrasil(new Date("2026-12-08T02:00:00Z"))).toBe("2026-12-07"); // 23h em São Paulo
  });
});
