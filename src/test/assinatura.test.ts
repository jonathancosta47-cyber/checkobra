import { describe, expect, it } from "vitest";
import {
  emDia,
  faixa,
  linkContato,
  moduloContratado,
  moduloDaRota,
  moduloLiberado,
  modulosLiberados,
  mrr,
  origemModulo,
  podeEscrever,
  situacao,
  usoLimite,
  type ModuloCatalogo,
  type RegrasModulos,
} from "@/lib/assinatura";

const HOJE = "2026-12-09";
const m = (chave: string, extra: Partial<ModuloCatalogo> = {}): ModuloCatalogo => ({
  chave,
  nome: chave,
  descricao: "",
  grupo: "",
  ordem: 0,
  essencial: false,
  ativo_na_plataforma: true,
  ...extra,
});
const CATALOGO = [
  m("inicio", { essencial: true }),
  m("fvs"),
  m("suprimentos"),
  m("bim"),
  m("projetos", { ativo_na_plataforma: false }),
];
const regras = (r: Partial<RegrasModulos> = {}): RegrasModulos => ({
  catalogo: CATALOGO,
  planoModulos: ["fvs", "bim", "projetos"],
  excecoes: [],
  assinatura: { status: "ativa", fim_teste: null, vence_em: null },
  carenciaDias: 7,
  hoje: HOJE,
  ...r,
});

describe("liberação de módulos (mesma regra do banco)", () => {
  it("plano, essencial e módulo desligado na plataforma", () => {
    expect([...modulosLiberados(regras())].sort()).toEqual(["bim", "fvs", "inicio"]);
    expect(moduloLiberado("projetos", regras())).toBe(false); // desligado na plataforma
    expect(moduloLiberado("suprimentos", regras())).toBe(false);
    expect(moduloLiberado("nao_existe", regras())).toBe(false);
  });
  it("extra até uma data e bloqueio explícito", () => {
    const extra = regras({
      excecoes: [{ modulo_chave: "suprimentos", liberado: true, valido_ate: "2026-12-31" }],
    });
    expect(moduloLiberado("suprimentos", extra)).toBe(true);
    const vencido = regras({
      excecoes: [{ modulo_chave: "suprimentos", liberado: true, valido_ate: "2026-12-08" }],
    });
    expect(moduloLiberado("suprimentos", vencido)).toBe(false);
    const bloq = regras({ excecoes: [{ modulo_chave: "bim", liberado: false, valido_ate: null }] });
    expect(moduloLiberado("bim", bloq)).toBe(false);
    expect(origemModulo("bim", bloq)).toBe("bloqueado");
    expect(origemModulo("suprimentos", extra)).toBe("extra");
    expect(origemModulo("fvs", regras())).toBe("plano");
    expect(origemModulo("suprimentos", regras())).toBe("fora");
    expect(origemModulo("inicio", regras())).toBe("essencial");
    expect(origemModulo("projetos", regras())).toBe("desligado");
  });
  it("suspensa: contratado continua (leitura), liberado não (escrita); essencial sempre", () => {
    const s = regras({ assinatura: { status: "suspensa", fim_teste: null, vence_em: null } });
    expect(moduloContratado("fvs", s)).toBe(true);
    expect(moduloLiberado("fvs", s)).toBe(false);
    expect(moduloLiberado("inicio", s)).toBe(true);
    expect(podeEscrever(s.assinatura, 7, HOJE)).toBe(false);
    expect(podeEscrever(null, 7, HOJE)).toBe(true);
  });
  it("teste no prazo/vencido e carência de inadimplência", () => {
    expect(emDia({ status: "teste", fim_teste: HOJE, vence_em: null }, 7, HOJE)).toBe(true);
    expect(emDia({ status: "teste", fim_teste: "2026-12-08", vence_em: null }, 7, HOJE)).toBe(
      false,
    );
    expect(
      emDia({ status: "inadimplente", fim_teste: null, vence_em: "2026-12-02" }, 7, HOJE),
    ).toBe(true);
    expect(
      emDia({ status: "inadimplente", fim_teste: null, vence_em: "2026-12-01" }, 7, HOJE),
    ).toBe(false);
    expect(
      emDia({ status: "inadimplente", fim_teste: null, vence_em: "2026-12-01" }, 10, HOJE),
    ).toBe(true);
    expect(emDia({ status: "cancelada", fim_teste: null, vence_em: null }, 7, HOJE)).toBe(false);
    expect(emDia(null, 7, HOJE)).toBe(false);
  });
});

describe("situação e faixa do topo", () => {
  it("teste terminando, inadimplência e somente leitura", () => {
    expect(
      faixa(situacao({ status: "teste", fim_teste: "2026-12-14", vence_em: null }, 7, HOJE)),
    ).toEqual({
      tom: "aviso",
      texto: "Seu teste termina em 5 dias.",
      somenteLeitura: false,
    });
    expect(
      faixa(situacao({ status: "teste", fim_teste: HOJE, vence_em: null }, 7, HOJE))?.texto,
    ).toBe("Seu teste termina hoje.");
    expect(
      faixa(situacao({ status: "teste", fim_teste: "2026-12-30", vence_em: null }, 7, HOJE)),
    ).toBeNull();
    expect(
      faixa(situacao({ status: "teste", fim_teste: "2026-12-01", vence_em: null }, 7, HOJE))
        ?.somenteLeitura,
    ).toBe(true);
    expect(
      faixa(situacao({ status: "inadimplente", fim_teste: null, vence_em: "2026-12-05" }, 7, HOJE))
        ?.texto,
    ).toBe("Pagamento pendente. Regularize até 12/12/2026 para não perder a edição.");
    expect(
      faixa(situacao({ status: "inadimplente", fim_teste: null, vence_em: "2026-11-01" }, 7, HOJE))
        ?.somenteLeitura,
    ).toBe(true);
    expect(
      faixa(situacao({ status: "suspensa", fim_teste: null, vence_em: null }, 7, HOJE))?.texto,
    ).toMatch(/somente leitura/);
    expect(
      faixa(situacao({ status: "ativa", fim_teste: null, vence_em: null }, 7, HOJE)),
    ).toBeNull();
    expect(situacao(null, 7, HOJE)).toEqual({ tipo: "sem_assinatura" });
  });
});

describe("uso × limite, rotas, MRR e contato", () => {
  it("percentual, perto do limite e ilimitado", () => {
    expect(usoLimite(2, 3)).toEqual({ uso: 2, limite: 3, pct: 67, perto: false, excedido: false });
    expect(usoLimite(3, 3)).toMatchObject({ pct: 100, perto: true, excedido: false });
    expect(usoLimite(4, 3)).toMatchObject({ excedido: true });
    expect(usoLimite(5, null)).toEqual({
      uso: 5,
      limite: null,
      pct: null,
      perto: false,
      excedido: false,
    });
    expect(usoLimite(1, 0)).toMatchObject({ pct: 100, excedido: true });
  });
  it("rota → módulo", () => {
    expect(moduloDaRota("/suprimentos")).toBe("suprimentos");
    expect(moduloDaRota("/suprimentos/")).toBe("suprimentos");
    expect(moduloDaRota("/suprimentos/requisicoes")).toBe("suprimentos_requisicoes");
    expect(moduloDaRota("/suprimentos/cotacoes")).toBe("suprimentos_cotacoes");
    expect(moduloDaRota("/suprimentos/pedidos/")).toBe("suprimentos_pedidos");
    expect(moduloDaRota("/suprimentos/estoque")).toBe("estoque");
    expect(moduloDaRota("/seguranca")).toBe("sst");
    expect(moduloDaRota("/pessoas/ponto")).toBe("gestao_pessoas");
    expect(moduloDaRota("/seguranca/trabalhadores")).toBe("sst");
    expect(moduloDaRota("/configuracoes/seguranca")).toBe("sst");
    expect(moduloDaRota("/orcamento/contratos/abc")).toBe("medicoes");
    expect(moduloDaRota("/orcamento/abc")).toBe("orcamento");
    expect(moduloDaRota("/empreendimentos/abc/modelos")).toBe("bim");
    expect(moduloDaRota("/empreendimentos/abc")).toBeNull();
    expect(moduloDaRota("/configuracoes/importacoes/cronograma")).toBe("importacoes");
    expect(moduloDaRota("/configuracoes/importacoes/sinapi")).toBe("orcamento");
    expect(moduloDaRota("/configuracoes/empresa")).toBeNull();
    expect(moduloDaRota("/atx")).toBeNull();
    expect(moduloDaRota("/")).toBeNull();
  });
  it("MRR: ativas e inadimplentes, anual ÷ 12", () => {
    const p = { preco_mensal: 300, preco_anual: 3000 };
    expect(
      mrr([
        { status: "ativa", ciclo: "mensal", plano: p },
        { status: "inadimplente", ciclo: "anual", plano: p },
        { status: "teste", ciclo: "mensal", plano: p },
        { status: "ativa", ciclo: "mensal", plano: { preco_mensal: null, preco_anual: null } },
      ]),
    ).toBe(550);
    expect(linkContato("", "BIM")).toBeNull();
    expect(linkContato("vendas@x.com", "Gestão de Suprimentos", "Obra Ltda")).toBe(
      "mailto:vendas@x.com?subject=Quero%20liberar%20o%20m%C3%B3dulo%20Gest%C3%A3o%20de%20Suprimentos&body=Empresa%3A%20Obra%20Ltda",
    );
  });
});
