import { describe, expect, it } from "vitest";
import {
  conformidadePor,
  cpfOculto,
  cpfValido,
  diasSemAcidente,
  docDoRequisito,
  faseAtual,
  horasHomemDoEfetivo,
  mascararCpf,
  nivelRisco,
  notaInspecao,
  reincidencias,
  revisarPgr,
  saldoEpi,
  situacaoDocsObra,
  situacaoEpi,
  situacaoTrabalhador,
  taxaFrequencia,
  taxaGravidade,
  validarConclusao,
  validarEquipePt,
  vencimento,
  acaoAtrasada,
  csvOcorrencias,
  lerInvestigacao,
  qrDoTrabalhador,
  trabalhadorDoQr,
  APR_PT,
  CHECKLIST_PT,
  situacaoPt,
  validadeSugerida,
  type DocTrab,
} from "@/lib/sst";

const HOJE = "2026-12-13";
const aso = (validade: string, tipo = "aso_periodico"): DocTrab => ({
  tipo,
  emissao: "2026-01-10",
  validade,
});

describe("vencimento", () => {
  it("vencido, vencendo em 30 dias, válido e sem validade", () => {
    expect(vencimento("2026-12-12", HOJE)).toBe("vencido");
    expect(vencimento(HOJE, HOJE)).toBe("vencendo");
    expect(vencimento("2027-01-12", HOJE)).toBe("vencendo");
    expect(vencimento("2027-01-13", HOJE)).toBe("valido");
    expect(vencimento(null, HOJE)).toBe("sem_validade");
  });
});

describe("situação do trabalhador", () => {
  it("apto com ASO e treinamentos da função em dia", () => {
    const r = situacaoTrabalhador(
      [
        aso("2027-06-01"),
        { tipo: "nr18_periodico", emissao: "2026-02-01", validade: "2028-02-01" },
      ],
      ["nr18"],
      HOJE,
    );
    expect(r.situacao).toBe("apto");
  });
  it("bloqueado com NR-35 vencida para a função", () => {
    const r = situacaoTrabalhador(
      [aso("2027-06-01"), { tipo: "nr35", emissao: "2024-01-01", validade: "2026-01-01" }],
      ["nr35"],
      HOJE,
    );
    expect(r.situacao).toBe("bloqueado");
    expect(r.motivos).toContain("NR-35 trabalho em altura vencido");
  });
  it("pendente sem o documento; ASO sempre exigido", () => {
    const r = situacaoTrabalhador([], [], HOJE);
    expect(r.situacao).toBe("pendente");
    expect(r.motivos).toEqual(["Falta ASO"]);
  });
  it("ASO demissional mais recente desliga; o mais recente é o que vale", () => {
    const docs = [
      aso("2027-06-01"),
      { tipo: "aso_demissional", emissao: "2026-11-01", validade: null },
    ];
    expect(situacaoTrabalhador(docs, [], HOJE).situacao).toBe("bloqueado");
    expect(
      docDoRequisito([aso("2026-02-01"), { ...aso("2027-02-01"), emissao: "2026-02-01" }], "aso")
        ?.validade,
    ).toBe("2027-02-01");
  });
  it("aviso do que vence em 30 dias", () => {
    const r = situacaoTrabalhador([aso("2026-12-20")], [], HOJE);
    expect(r.situacao).toBe("apto");
    expect(r.avisos).toHaveLength(1);
  });
});

describe("permissão de trabalho", () => {
  it("equipe de altura: bloqueado e treinamento vencendo antes do fim ficam de fora", () => {
    const ok = { tipo: "nr35", emissao: "2026-01-01", validade: "2028-01-01" };
    const r = validarEquipePt("altura", HOJE, [
      { id: "1", nome: "Ana", situacao: "apto", docs: [ok] },
      { id: "2", nome: "Bia", situacao: "bloqueado", docs: [ok] },
      { id: "3", nome: "Caio", situacao: "apto", docs: [] },
      { id: "4", nome: "Duda", situacao: "apto", docs: [{ ...ok, validade: "2026-12-12" }] },
    ]);
    expect(r.map((x) => x.id)).toEqual(["2", "3", "4"]);
    expect(r[1]!.problemas[0]).toContain("sem NR-35");
  });
});

describe("inspeção", () => {
  it("nota ignora não se aplica e sem resposta", () => {
    expect(
      notaInspecao([
        { resultado: "C" },
        { resultado: "C" },
        { resultado: "NC" },
        { resultado: "NA" },
        { resultado: null },
      ]),
    ).toBe(66.7);
    expect(notaInspecao([{ resultado: "NA" }])).toBeNull();
  });
  it("concluir exige todas as respostas e gravidade nas não conformidades", () => {
    const e = validarConclusao([
      { resultado: null, gravidade: null, texto: "a" },
      { resultado: "NC", gravidade: null, texto: "Guarda-corpo" },
    ]);
    expect(e).toHaveLength(2);
    expect(e[1]).toContain("Guarda-corpo");
  });
  it("conformidade por tema e reincidência por empreiteiro × tema", () => {
    const c = conformidadePor([
      { chave: "altura", resultado: "C" },
      { chave: "altura", resultado: "NC" },
      { chave: "epi", resultado: "C" },
      { chave: "epi", resultado: "NA" },
    ]);
    expect(c).toEqual([
      { chave: "altura", conformes: 1, respondidos: 2, pct: 50 },
      { chave: "epi", conformes: 1, respondidos: 1, pct: 100 },
    ]);
    const r = reincidencias([
      { inspecao_id: "i1", empreiteiro: "X", tema: "altura" },
      { inspecao_id: "i1", empreiteiro: "X", tema: "altura" },
      { inspecao_id: "i2", empreiteiro: "X", tema: "altura" },
      { inspecao_id: "i3", empreiteiro: "Y", tema: "altura" },
    ]);
    expect(r).toEqual([{ empreiteiro: "X", tema: "altura", inspecoes: 2 }]);
  });
  it("ação atrasada só aberta ou aguardando verificação", () => {
    expect(acaoAtrasada({ status: "aberta", prazo: "2026-12-12" }, HOJE)).toBe(true);
    expect(acaoAtrasada({ status: "concluida", prazo: "2026-12-12" }, HOJE)).toBe(false);
    expect(acaoAtrasada({ status: "aberta", prazo: HOJE }, HOJE)).toBe(false);
  });
});

describe("PGR e documentos da obra", () => {
  it("matriz 5×5", () => {
    expect(nivelRisco(1, 4)).toEqual({ pontos: 4, nivel: "baixo" });
    expect(nivelRisco(3, 3)).toEqual({ pontos: 9, nivel: "moderado" });
    expect(nivelRisco(4, 4)).toEqual({ pontos: 16, nivel: "alto" });
    expect(nivelRisco(5, 4)).toEqual({ pontos: 20, nivel: "critico" });
    expect(nivelRisco(9, 0).pontos).toBe(5);
  });
  it("fase da obra pelas tarefas de hoje e sugestão de revisar o PGR", () => {
    const f = faseAtual(
      [
        { nome: "Laje 3º pav", inicio: "2026-12-01", termino: "2026-12-20" },
        { nome: "Pilares 4º", agrupador: "Estrutura", inicio: "2026-12-10", termino: "2026-12-30" },
        { nome: "Alvenaria térreo", inicio: "2026-12-12", termino: "2026-12-30" },
        { nome: "Pintura", inicio: "2027-03-01", termino: "2027-04-01" },
      ],
      HOJE,
    );
    expect(f).toBe("estrutura");
    expect(revisarPgr("fundacao", f)).toBe(true);
    expect(revisarPgr("estrutura", f)).toBe(false);
    expect(revisarPgr("estrutura", null)).toBe(false);
  });
  it("documentos: vigente pela versão, faltando e vencidos", () => {
    const s = situacaoDocsObra(
      [
        { tipo: "pgr", versao: 1, validade: "2026-01-01" },
        { tipo: "pgr", versao: 2, validade: "2027-12-01" },
        { tipo: "pcmso", versao: 1, validade: "2026-12-01" },
      ],
      HOJE,
    );
    expect(s.vigente.get("pgr")?.versao).toBe(2);
    expect(s.vencidos).toEqual(["pcmso"]);
    expect(s.faltando).toContain("area_vivencia");
    expect(s.faltando).not.toContain("pgr");
  });
});

describe("indicadores", () => {
  it("dias sem acidente com afastamento", () => {
    const os = [
      { tipo: "acidente_com_afastamento", data: "2026-11-13" },
      { tipo: "quase_acidente", data: "2026-12-10" },
    ];
    expect(diasSemAcidente(os, HOJE, "2026-01-01")).toBe(30);
    expect(diasSemAcidente([], HOJE, "2026-12-01")).toBe(12);
  });
  it("taxas de frequência e gravidade (NBR 14280)", () => {
    expect(taxaFrequencia(2, 200_000)).toBe(10);
    expect(taxaGravidade(15, 200_000)).toBe(75);
    expect(taxaFrequencia(1, 0)).toBeNull();
    expect(horasHomemDoEfetivo([{ quantidade: 10 }, { quantidade: 5 }], 8)).toBe(120);
  });
});

describe("EPI e CPF", () => {
  it("CA vencido, troca periódica e saldo", () => {
    expect(
      situacaoEpi(
        { ca_validade: "2026-12-01", troca_dias: 30, ultima_entrega: "2026-11-13" },
        HOJE,
      ),
    ).toEqual({ caVencido: true, trocaVencida: true, proximaTroca: "2026-12-13" });
    expect(
      saldoEpi([
        { tipo: "entrega", quantidade: 2 },
        { tipo: "troca", quantidade: 1 },
        { tipo: "devolucao", quantidade: 1 },
      ]),
    ).toBe(1);
  });
  it("CPF: dígitos, máscara e oculto", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(mascararCpf("52998224725")).toBe("529.982.247-25");
    expect(cpfOculto("52998224725")).toBe("529.***.***-25");
  });
});

describe("validade sugerida", () => {
  it("soma os meses do tipo e respeita o fim do mês", () => {
    expect(validadeSugerida("nr35", "2026-01-31")).toBe("2028-01-31");
    expect(validadeSugerida("aso_periodico", "2026-01-31")).toBe("2027-01-31");
    expect(validadeSugerida("nr33", "2025-02-28")).toBe("2026-02-28");
    expect(validadeSugerida("aso_periodico", "2027-02-29")).toBeNull();
    expect(validadeSugerida("nr06", "2026-01-10")).toBeNull();
  });
});

describe("PT: situação no turno e modelos", () => {
  it("vigente, agendada e vencida só para emitida", () => {
    const p = { status: "emitida", inicio: "2026-12-13T07:00:00Z", fim: "2026-12-13T17:00:00Z" };
    expect(situacaoPt(p, "2026-12-13T10:00:00Z")).toBe("vigente");
    expect(situacaoPt(p, "2026-12-13T06:00:00Z")).toBe("agendada");
    expect(situacaoPt(p, "2026-12-13T18:00:00Z")).toBe("vencida");
    expect(situacaoPt({ ...p, status: "encerrada" }, "2026-12-13T18:00:00Z")).toBe("encerrada");
    for (const t of ["altura", "confinado", "quente", "eletricidade", "icamento"] as const) {
      expect(CHECKLIST_PT[t].length).toBeGreaterThan(3);
      expect(APR_PT[t].length).toBeGreaterThan(0);
    }
  });
});

describe("crachá", () => {
  it("QR do trabalhador ida e volta", () => {
    const id = "0f0e0d0c-0b0a-4000-8000-000000000001";
    expect(trabalhadorDoQr(qrDoTrabalhador(id))).toBe(id);
    expect(trabalhadorDoQr(`checkobra:oc:${id}`)).toBeNull();
  });
});

describe("ocorrências", () => {
  it("investigação tolerante e CSV com escape", () => {
    expect(lerInvestigacao(null)).toEqual({
      metodo: "5porques",
      porques: ["", "", "", "", ""],
      causas: [],
      causa_raiz: "",
    });
    expect(lerInvestigacao({ metodo: "arvore", causas: ["a"], causa_raiz: "x" }).metodo).toBe(
      "arvore",
    );
    const csv = csvOcorrencias([
      {
        numero: 3,
        tipo: "quase_acidente",
        data: "2026-12-13",
        hora: "09:30:00",
        obra: "Aurora",
        trabalhador: "Ana",
        empresa: "Própria",
        local: "3º pav",
        descricao: 'Tábua "solta"; quase caiu',
        parte_corpo: "",
        gravidade: "leve",
        cat_emitida: false,
        cat_numero: "",
        dias_perdidos: 0,
        dias_debitados: 0,
        testemunhas: "",
      },
    ]);
    const [cab, l] = csv.split("\r\n");
    expect(cab!.split(";")).toHaveLength(16);
    expect(l).toContain("OC-0003;Quase acidente;2026-12-13;09:30");
    expect(l).toContain('"Tábua ""solta""; quase caiu"');
  });
});
