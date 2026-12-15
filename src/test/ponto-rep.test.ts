// Arquivos do REP-P conferidos campo a campo contra os leiautes do MTE (AFD "004" e AEJ "002"):
// posições e tamanhos das tabelas, CRC-16/KERMIT pelo exemplo do próprio leiaute, data/hora pelo
// exemplo "2021-04-27T16:44:00-0300", CR LF, ISO 8859-1, trailer e linha de assinatura.
import { describe, expect, it } from "vitest";
import {
  crc16Kermit,
  dataHoraLeiaute,
  gerarAej,
  gerarAfd,
  LINHA_ASSINATURA,
  nomeAfd,
  paraLatin1,
  registro1,
  registro5,
  registro9,
  type DadosAfd,
  type RegistroRep,
} from "@/lib/ponto-rep";
import { sha256Hex, type Escala } from "@/lib/ponto";

// Fatia por posição do leiaute (1-based, inclusiva).
const pos = (linha: string, ini: number, fim: number) => linha.slice(ini - 1, fim);

const base: Omit<DadosAfd, "registros"> = {
  empregador: { tipo: "1", documento: "12.345.678/0001-95", nome: "Construtora Exemplo Ltda" },
  inpi: "512023001234",
  desenvolvedor: { tipo: "1", documento: "98765432000110" },
  inicio: "2026-11-21",
  fim: "2026-12-20",
  geradoEm: "2026-12-21T13:30:45Z",
};
const reg = (x: Partial<RegistroRep>): RegistroRep => ({
  nsr: 1,
  tipo: 7,
  data_hora: "2026-12-01T10:02:37Z",
  gravado_em: "2026-12-01T10:02:39Z",
  cpf: "52998224725",
  nome: "",
  operacao: "",
  origem: "celular",
  offline: false,
  fuso: "America/Sao_Paulo",
  ...x,
});

describe("utilitários do leiaute", () => {
  it("CRC-16/KERMIT: '123456789' gera 0x2189 (exemplo do leiaute do AFD)", () => {
    expect(crc16Kermit(paraLatin1("123456789"))).toBe(0x2189);
  });
  it("data e hora no formato do exemplo, segundos fixos em 00 e fuso com sinal", () => {
    expect(dataHoraLeiaute("2021-04-27T19:44:31Z")).toBe("2021-04-27T16:44:00-0300");
    expect(dataHoraLeiaute("2021-04-27T19:44:31Z", "America/Manaus")).toBe(
      "2021-04-27T15:44:00-0400",
    );
    expect(dataHoraLeiaute("2021-04-27T19:44:00Z", "UTC")).toBe("2021-04-27T19:44:00+0000");
    expect(dataHoraLeiaute("2021-04-27T19:44:00Z")).toHaveLength(24);
  });
  it("ISO 8859-1: acentos em um byte; fora da tabela vira '?'", () => {
    expect([...paraLatin1("ção")]).toEqual([0xe7, 0xe3, 0x6f]);
    expect([...paraLatin1("€")]).toEqual([0x3f]);
  });
});

describe("AFD (leiaute 004)", () => {
  it("cabeçalho: 302 posições, campos nas posições da tabela do tipo 1 e CRC do registro", () => {
    const l = registro1({ ...base, registros: [] });
    expect(l).toHaveLength(302);
    expect(pos(l, 1, 9)).toBe("000000000");
    expect(pos(l, 10, 10)).toBe("1");
    expect(pos(l, 11, 11)).toBe("1");
    expect(pos(l, 12, 25)).toBe("12345678000195");
    expect(pos(l, 26, 39)).toBe(" ".repeat(14)); // CNO, quando existir
    expect(pos(l, 40, 189).trimEnd()).toBe("Construtora Exemplo Ltda");
    expect(pos(l, 190, 206)).toBe("512023001234     ");
    expect(pos(l, 207, 216)).toBe("2026-11-21");
    expect(pos(l, 217, 226)).toBe("2026-12-20");
    expect(pos(l, 227, 250)).toBe("2026-12-21T10:30:00-0300");
    expect(pos(l, 251, 253)).toBe("004");
    expect(pos(l, 254, 254)).toBe("1");
    expect(pos(l, 255, 268)).toBe("98765432000110");
    expect(pos(l, 269, 298)).toBe(" ".repeat(30));
    expect(pos(l, 299, 302)).toMatch(/^[0-9A-F]{4}$/);
    expect(pos(l, 299, 302)).toBe(
      crc16Kermit(paraLatin1(l.slice(0, 298)))
        .toString(16)
        .toUpperCase()
        .padStart(4, "0"),
    );
  });
  it("tipo 5: 118 posições conforme a tabela", () => {
    const l = registro5(
      reg({ tipo: 5, nsr: 12, operacao: "I", nome: "José da Conceição", cpf: "529.982.247-25" }),
    );
    expect(l).toHaveLength(118);
    expect(pos(l, 1, 9)).toBe("000000012");
    expect(pos(l, 10, 10)).toBe("5");
    expect(pos(l, 11, 34)).toBe("2026-12-01T07:02:00-0300");
    expect(pos(l, 35, 35)).toBe("I");
    expect(pos(l, 36, 47)).toBe("52998224725 ");
    expect(pos(l, 48, 99).trimEnd()).toBe("José da Conceição");
    expect(pos(l, 115, 118)).toMatch(/^[0-9A-F]{4}$/);
  });
  it("tipo 7: 137 posições, hash SHA-256 encadeado; trailer conta por tipo; assinatura no fim; CR LF", async () => {
    const registros = [
      reg({ tipo: 5, nsr: 1, operacao: "I", nome: "Ana", data_hora: "2026-11-01T12:00:00Z" }),
      reg({ nsr: 2, data_hora: "2026-11-10T10:00:00Z", gravado_em: "2026-11-10T10:00:01Z" }), // fora do período
      reg({ nsr: 3, origem: "totem", offline: true }),
      reg({ nsr: 4, data_hora: "2026-12-01T20:01:00Z", gravado_em: "2026-12-01T20:01:02Z" }),
    ];
    const { linhas, texto } = await gerarAfd({ ...base, registros });
    expect(linhas).toHaveLength(5); // cabeçalho, 2 × tipo 7, trailer, assinatura
    const [, a, b, t, ass] = linhas as [string, string, string, string, string];
    expect(a).toHaveLength(137);
    expect(pos(a, 1, 9)).toBe("000000003");
    expect(pos(a, 10, 10)).toBe("7");
    expect(pos(a, 11, 34)).toBe("2026-12-01T07:02:00-0300");
    expect(pos(a, 35, 46)).toBe("52998224725 ");
    expect(pos(a, 47, 70)).toBe("2026-12-01T07:02:00-0300");
    expect(pos(a, 71, 72)).toBe("02");
    expect(pos(a, 73, 73)).toBe("1");
    // o hash do NSR 3 encadeia no do NSR 2, que ficou fora do arquivo mas faz parte da sequência
    const semHash2 =
      "000000002" +
      "7" +
      "2026-11-10T07:00:00-0300" +
      "52998224725 " +
      "2026-11-10T07:00:00-0300" +
      "02" +
      "0";
    const h2 = await sha256Hex(semHash2);
    expect(pos(a, 74, 137)).toBe(await sha256Hex(a.slice(0, 73) + h2));
    expect(pos(b, 74, 137)).toBe(await sha256Hex(b.slice(0, 73) + pos(a, 74, 137)));
    expect(t).toBe(registro9({ 7: 2 }));
    expect(t).toHaveLength(64);
    expect(pos(t, 1, 9)).toBe("999999999");
    expect(pos(t, 55, 63)).toBe("000000002");
    expect(pos(t, 64, 64)).toBe("9");
    expect(ass).toBe(LINHA_ASSINATURA);
    expect(ass).toHaveLength(100);
    expect(texto.endsWith("ASSINATURA_DIGITAL_EM_ARQUIVO_P7S" + " ".repeat(67) + "\r\n")).toBe(
      true,
    );
    expect(texto.split("\r\n")).toHaveLength(6); // 5 linhas + vazio depois do último CR LF
    expect(texto).not.toMatch(/\r\n\r\n/);
  });
  it("nome do arquivo do REP-P: AFD + INPI + CNPJ + REP_P", () => {
    expect(nomeAfd("512023001234", "12.345.678/0001-95")).toBe(
      "AFD51202300123412345678000195REP_P.txt",
    );
  });
});

describe("AEJ (leiaute 002)", () => {
  const escala: Escala = {
    tipo: "semanal",
    dias: [1, 2, 3, 4, 5].map((dow) => ({
      dow,
      entrada: "07:00",
      saida: "17:00",
      intervalo_min: 60,
    })),
  };
  const dia = (data: string, x: Partial<import("@/lib/ponto").Dia> = {}) => ({
    data,
    previsto: 540,
    trabalhado: 540,
    normais: 540,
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
  const m = (id: string, nsr: number, iso: string) => ({
    id,
    nsr,
    data_hora: iso,
    dentro_cerca: true,
    offline: false,
  });
  const r = gerarAej({
    empregador: { tipo: "1", documento: "12345678000195", nome: "Construtora Exemplo Ltda" },
    inpi: "512023001234",
    inicio: "2026-12-01",
    fim: "2026-12-02",
    geradoEm: "2026-12-21T13:30:00Z",
    ptrp: {
      nome: "CheckObra",
      versao: "1.0",
      desenvolvedor: {
        tipo: "1",
        documento: "98765432000110",
        nome: "Desenvolvedor",
        email: "dev@exemplo.com",
      },
    },
    pessoas: [
      {
        cpf: "52998224725",
        nome: "Ana",
        escala,
        dias: [dia("2026-12-01"), dia("2026-12-02", { trabalhado: 0, normais: 0, falta: 540 })],
        marcacoes: [
          m("a", 1, "2026-12-01T10:00:00Z"),
          m("b", 2, "2026-12-01T15:00:00Z"),
          m("c", 3, "2026-12-01T15:05:00Z"), // duplicada, desconsiderada
          m("d", 4, "2026-12-01T16:00:00Z"),
        ],
        tratamentos: [
          {
            id: "t1",
            tipo: "desconsiderar",
            data: "2026-12-01",
            marcacao_id: "c",
            data_hora: null,
            minutos: null,
            tratamento_id: null,
            motivo: "Marcação em duplicidade",
          },
          {
            id: "t2",
            tipo: "inclusao",
            data: "2026-12-01",
            marcacao_id: null,
            data_hora: "2026-12-01T20:00:00Z",
            minutos: null,
            tratamento_id: null,
            motivo: "Esqueceu de marcar a saída",
          },
        ],
        banco: [{ competencia: "2026-12-02", minutos: -30 }],
      },
    ],
  });
  it("campos separados por '|' na ordem das tabelas; versão 002; DH no formato do leiaute", () => {
    expect(r.linhas[0]).toBe(
      "01|1|12345678000195|||Construtora Exemplo Ltda|2026-12-01|2026-12-02|2026-12-21T10:30:00-0300|002",
    );
    expect(r.linhas[1]).toBe("02|1|3|512023001234");
    expect(r.linhas[2]).toBe("03|1|52998224725|Ana");
    expect(r.linhas[3]).toBe("04|0700-1700-60|540|0700|1700");
  });
  it("marcações: E/S em pares, original 'O' com o REP, inclusão 'I' com motivo, desconsiderada 'D'", () => {
    const m05 = r.linhas.filter((l) => l.startsWith("05|"));
    expect(m05).toEqual([
      "05|1|2026-12-01T07:00:00-0300|1|E|1|O|0700-1700-60|",
      "05|1|2026-12-01T12:00:00-0300|1|S|1|O||",
      "05|1|2026-12-01T13:00:00-0300|1|E|2|O||",
      "05|1|2026-12-01T17:00:00-0300||S|2|I||Esqueceu de marcar a saída",
      "05|1|2026-12-01T12:05:00-0300|1|D|0|O||Marcação em duplicidade",
    ]);
  });
  it("ausências e banco (07), PTRP (08), trailer (99) e assinatura", () => {
    expect(r.linhas.filter((l) => l.startsWith("07|"))).toEqual([
      "07|1|2|2026-12-02||",
      "07|1|3|2026-12-02|30|2",
    ]);
    expect(r.linhas.find((l) => l.startsWith("08|"))).toBe(
      "08|CheckObra|1.0|1|98765432000110|Desenvolvedor|dev@exemplo.com",
    );
    expect(r.linhas.at(-2)).toBe("99|1|1|1|1|5|0|2|1");
    expect(r.linhas.at(-1)).toBe(LINHA_ASSINATURA);
    expect(r.texto.endsWith("\r\n")).toBe(true);
    expect(r.avisos).toEqual([]);
  });
});
