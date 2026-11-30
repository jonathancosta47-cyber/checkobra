import { describe, expect, it } from "vitest";
import type { Delivery, DeliveryItem } from "@/lib/delivery";
import type { InspecaoResumo } from "@/lib/fvs-db";
import {
  atividadesRecentes,
  contarPendencias,
  destinoDoMais,
  filtrarFvs,
  filtrarRelatorios,
  filtrarVistorias,
  moduloDaRota,
  progressoChamado,
  progressoFvs,
  progressoVistoria,
  registros,
  type ChamadoRegistro,
} from "@/lib/modules";

const at = (p: Partial<ChamadoRegistro>): ChamadoRegistro => ({
  id: "at",
  numero: 1,
  aberto_em: "2026-11-01T12:00:00",
  status: "aberto",
  solicitante_nome: "Cliente",
  sistema_nome: "Impermeabilização",
  local_nome: "Torre A › 1º › Apto 101",
  ...p,
});
const item = (
  result: DeliveryItem["result"],
  status: DeliveryItem["status"] = "Aberta",
): DeliveryItem => ({
  id: Math.random().toString(),
  text: "x",
  criteria: "",
  result,
  description: "",
  location: "",
  photos: [],
  owner: "",
  deadline: "",
  status,
  severity: "",
});
const vistoria = (p: Partial<Delivery> & { itens?: DeliveryItem[] }): Delivery => ({
  id: "v",
  createdAt: "2026-11-02T12:00:00",
  unit: {
    development: "Residencial Vista Verde",
    tower: "Torre A",
    apartment: "101",
    floor: "1",
    area: "",
    date: "",
    inspector: "",
    representative: "",
    buyer: "Maria",
  },
  rooms: [{ id: "r", name: "Sala", items: p.itens ?? [] }],
  documents: [],
  result: "",
  observations: "",
  photos: [],
  signatures: [],
  ...p,
});
const fvs = (p: Partial<InspecaoResumo>): InspecaoResumo => ({
  id: "f",
  numero: 1,
  status: "concluida",
  criadaEm: "2026-11-03T12:00:00",
  concluidaEm: null,
  inspetorId: "u",
  empreendimentoId: "o",
  obra: "Edifício Jardins",
  localId: "l",
  local: "Torre A",
  modelo: "Alvenaria",
  modeloVersao: 1,
  modeloServico: "",
  empreiteiroId: null,
  pdfPath: null,
  pdfGeradoEm: null,
  total: 0,
  respondidos: 0,
  nc: 0,
  ...p,
});

describe("botão + e módulo atual", () => {
  it("cria no módulo da tela; na Início e em Relatórios abre o menu", () => {
    expect(destinoDoMais("/at")).toBe("/at/novo");
    expect(destinoDoMais("/at/abc")).toBe("/at/novo");
    expect(moduloDaRota("/at/abc")).toBe("at");
    expect(moduloDaRota("/atx")).toBeNull();
    expect(destinoDoMais("/vistorias/")).toBe("/vistorias/nova");
    expect(destinoDoMais("/fvs/modelos")).toBe("/fvs/nova");
    expect(destinoDoMais("/")).toBeNull();
    expect(destinoDoMais("/relatorios")).toBeNull();
    expect(destinoDoMais("/configuracoes")).toBeNull();
    expect(moduloDaRota("/osx")).toBeNull();
  });
});

describe("pendências e progresso", () => {
  const dados = registros(
    [
      at({ id: "a", status: "aberto" }),
      at({ id: "b", status: "em_execucao" }),
      at({ id: "c", status: "concluido" }),
      at({ id: "d", status: "improcedente" }),
    ],
    [
      vistoria({ id: "v1", itens: [item("NC", "Aberta"), item("C")] }),
      vistoria({ id: "v2", itens: [item("NC", "Encerrada")] }),
    ],
    [
      fvs({ id: "f1", total: 1, respondidos: 1, nc: 1 }),
      fvs({ id: "f2", total: 1, respondidos: 1, nc: 0 }),
    ],
  );

  it("conta chamados não encerrados, unidades com pendência aberta e fichas com NC", () => {
    expect(contarPendencias(dados)).toEqual({ at: 2, vistorias: 1, fvs: 1 });
  });

  it("calcula o progresso de cada tipo de registro", () => {
    expect(progressoChamado(at({ status: "concluido" }))).toBe(100);
    expect(progressoChamado(at({ status: "vistoriado" }))).toBe(50);
    expect(progressoChamado(at({ status: "aberto" }))).toBe(0);
    expect(
      progressoVistoria(vistoria({ itens: [item("C"), item(null), item("NC"), item(null)] })),
    ).toBe(50);
    expect(progressoFvs(fvs({ total: 3, respondidos: 1 }))).toBe(33);
    expect(progressoFvs(fvs({ total: 0 }))).toBe(0);
  });

  it("atividades recentes vêm da mais nova para a mais antiga", () => {
    expect(atividadesRecentes(dados, 2).map((r) => r.modulo)).toEqual(["fvs", "fvs"]);
    expect(atividadesRecentes(dados).length).toBe(5);
    expect(dados.find((r) => r.id === "b")).toMatchObject({
      titulo: "AT #0001 · Cliente",
      detalhe: "Torre A › 1º › Apto 101 · Impermeabilização",
      situacao: "Em execução",
      pendente: true,
    });
  });
});

describe("filtros de cada módulo", () => {
  it("Vistorias: pendência, obra e busca", () => {
    const lista = [
      vistoria({ id: "1", itens: [item("NC")] }),
      vistoria({
        id: "2",
        unit: { ...vistoria({}).unit, development: "Edifício Jardins", apartment: "202" },
      }),
    ];
    expect(filtrarVistorias(lista, { pendencia: "com" }).map((d) => d.id)).toEqual(["1"]);
    expect(filtrarVistorias(lista, { pendencia: "sem" }).map((d) => d.id)).toEqual(["2"]);
    expect(filtrarVistorias(lista, { obra: "Edifício Jardins" }).map((d) => d.id)).toEqual(["2"]);
    expect(filtrarVistorias(lista, { q: "202" }).map((d) => d.id)).toEqual(["2"]);
  });

  it("FVS: NC, status, obra e modelo", () => {
    const lista = [
      fvs({ id: "1", nc: 2 }),
      fvs({ id: "2", modelo: "Contrapiso", obra: "Vista Verde", status: "rascunho" }),
    ];
    expect(filtrarFvs(lista, { nc: "com" }).map((f) => f.id)).toEqual(["1"]);
    expect(filtrarFvs(lista, { status: "rascunho" }).map((f) => f.id)).toEqual(["2"]);
    expect(filtrarFvs(lista, { modelo: "Contrapiso" }).map((f) => f.id)).toEqual(["2"]);
    expect(filtrarFvs(lista, { obra: "Edifício Jardins" }).map((f) => f.id)).toEqual(["1"]);
  });
});

describe("relatórios", () => {
  const dados = registros(
    [at({ id: "o", aberto_em: "2026-10-05T10:00:00", local_nome: "Torre B › Apto 202" })],
    [vistoria({ id: "v", createdAt: "2026-11-10T10:00:00" })],
    [fvs({ id: "f", criadaEm: "2026-11-20T10:00:00" })],
  );
  it("filtra por módulo, obra e período, do mais novo para o mais antigo", () => {
    expect(filtrarRelatorios(dados, {}).map((r) => r.id)).toEqual(["f", "v", "o"]);
    expect(filtrarRelatorios(dados, { modulo: "vistorias" }).map((r) => r.id)).toEqual(["v"]);
    expect(filtrarRelatorios(dados, { obra: "jardins" }).map((r) => r.id)).toEqual(["f"]);
    expect(filtrarRelatorios(dados, { obra: "apto 202" }).map((r) => r.id)).toEqual(["o"]);
    expect(filtrarRelatorios(dados, { modulo: "at" }).map((r) => r.id)).toEqual(["o"]);
    expect(
      filtrarRelatorios(dados, { de: "2026-11-01", ate: "2026-11-15" }).map((r) => r.id),
    ).toEqual(["v"]);
  });
});
