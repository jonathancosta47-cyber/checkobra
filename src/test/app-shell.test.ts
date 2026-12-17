import { describe, expect, it } from "vitest";
import { tituloDaRota } from "@/components/AppShell";
import {
  destinoDoMais,
  emProjetos,
  emQualidade,
  itensDaBarra,
  pendenciasQualidade,
} from "@/lib/modules";
import { DIREITA, ESQUERDA, itemAtivo } from "@/components/barra-itens";
import { abaInicial, abasLiberadas, ABAS_PROJETOS, ABAS_QUALIDADE } from "@/lib/abas";
import { modulosDaRota } from "@/lib/assinatura";

describe("título do cabeçalho", () => {
  it("mostra o nome da tela de acordo com a rota", () => {
    expect(tituloDaRota("/")).toBe("Empreendimentos");
    expect(tituloDaRota("/empreendimentos/novo")).toBe("Novo empreendimento");
    expect(tituloDaRota("/empreendimentos/abc")).toBe("Empreendimento");
    expect(tituloDaRota("/empreendimentos/abc/estrutura")).toBe("Estrutura");
    expect(tituloDaRota("/at")).toBe("Assistência Técnica");
    expect(tituloDaRota("/at/")).toBe("Assistência Técnica");
    expect(tituloDaRota("/at/novo")).toBe("Novo chamado");
    expect(tituloDaRota("/at/abc")).toBe("Chamado de AT");
    expect(tituloDaRota("/atx")).toBe("CheckObra");
    expect(tituloDaRota("/vistorias")).toBe("Vistorias de entrega");
    expect(tituloDaRota("/vistorias/abc")).toBe("Vistoria de entrega");
    expect(tituloDaRota("/fvs")).toBe("FVS");
    expect(tituloDaRota("/fvs/nova")).toBe("Ficha FVS");
    expect(tituloDaRota("/fvs/123")).toBe("Ficha FVS");
    expect(tituloDaRota("/configuracoes/modelos")).toBe("Modelos de FVS");
    expect(tituloDaRota("/configuracoes/modelos/novo")).toBe("Novo modelo de FVS");
    expect(tituloDaRota("/configuracoes/modelos/abc")).toBe("Modelo de FVS");
    expect(tituloDaRota("/configuracoes/empreiteiros")).toBe("Empreiteiros");
    expect(tituloDaRota("/configuracoes/empresa")).toBe("Empresa");
    expect(tituloDaRota("/configuracoes/assistencia")).toBe("Assistência técnica");
    expect(tituloDaRota("/configuracoes/padrao")).toBe("Modelos padrão");
    expect(tituloDaRota("/configuracoes/importacoes")).toBe("Importações");
    expect(tituloDaRota("/configuracoes/importacoes/sinapi")).toBe("Importar base SINAPI");
    expect(tituloDaRota("/configuracoes/sinapi")).toBe("Base SINAPI");
    expect(tituloDaRota("/configuracoes/insumos")).toBe("Insumos e composições");
    expect(tituloDaRota("/configuracoes/sequenciamento")).toBe("Sequenciamento executivo");
    expect(tituloDaRota("/sequenciamento/ap.alvenaria")).toBe("Atividade");
    expect(tituloDaRota("/orcamento")).toBe("Custo");
    expect(tituloDaRota("/orcamento/novo")).toBe("Novo orçamento");
    expect(tituloDaRota("/orcamento/contratos/novo")).toBe("Novo contrato");
    expect(tituloDaRota("/orcamento/contratos/abc")).toBe("Contrato");
    expect(tituloDaRota("/orcamento/medicoes/abc")).toBe("Boletim de medição");
    expect(tituloDaRota("/configuracoes/importacoes/orcamento")).toBe("Importar orçamento");
    expect(tituloDaRota("/orcamento/abc")).toBe("Orçamento");
    expect(tituloDaRota("/configuracoes/importacoes/cronograma")).toBe("Importar cronograma");
    expect(tituloDaRota("/relatorios")).toBe("Relatórios");
    expect(tituloDaRota("/configuracoes")).toBe("Configurações");
    expect(tituloDaRota("/planejamento")).toBe("Prazo");
    expect(tituloDaRota("/planejamento/nova")).toBe("Nova tarefa");
    expect(tituloDaRota("/planejamento/abc")).toBe("Tarefa");
    expect(tituloDaRota("/planejamento/sequencia")).toBe("Sequenciamento");
    expect(tituloDaRota("/projetos")).toBe("Projetos");
    expect(tituloDaRota("/qualidade")).toBe("Qualidade");
    expect(tituloDaRota("/diario")).toBe("RDO");
    expect(tituloDaRota("/diario/2026-12-06")).toBe("RDO");
    expect(tituloDaRota("/projetos/abc")).toBe("Quadro de projetos");
    expect(tituloDaRota("/suprimentos")).toBe("Gestão de Suprimentos");
    expect(tituloDaRota("/configuracoes/suprimentos")).toBe("Suprimentos");
    expect(tituloDaRota("/configuracoes/assinatura")).toBe("Assinatura");
  });
});

describe("botão + no Last Planner", () => {
  it("leva direto para programar uma nova tarefa", () => {
    expect(destinoDoMais("/planejamento")).toBe("/planejamento/nova");
    expect(destinoDoMais("/planejamento/abc")).toBe("/planejamento/nova");
    expect(destinoDoMais("/planejamentos")).toBeNull();
    expect(destinoDoMais("/")).toBeNull();
    expect(destinoDoMais("/projetos")).toBeNull(); // o + abre o menu
    expect(emProjetos("/projetos/abc")).toBe(true);
    expect(emProjetos("/projetosx")).toBe(false);
  });
});

describe("barra de baixo conforme o plano", () => {
  const rotulos = (b: { esquerda: { label: string }[]; direita: { label: string }[] }) => [
    ...b.esquerda.map((i) => i.label),
    "+",
    ...b.direita.map((i) => i.label),
  ];
  it("ordem e rótulos novos: Início · RDO · Prazo | + | Custo · Qualidade · Projetos", () => {
    expect(rotulos(itensDaBarra(ESQUERDA, DIREITA, true))).toEqual([
      "Início",
      "RDO",
      "Prazo",
      "+",
      "Custo",
      "Qualidade",
      "Projetos",
    ]);
    // o inspetor não vê Custo
    expect(rotulos(itensDaBarra(ESQUERDA, DIREITA, false))).not.toContain("Custo");
    // rótulos de até 9 letras (cabem a 360 px)
    expect([...ESQUERDA, ...DIREITA].every((i) => i.label.length <= 9)).toBe(true);
    // a AT saiu da barra (fica na Início e no menu do "+")
    expect([...ESQUERDA, ...DIREITA].some((i) => (i.to as string) === "/at")).toBe(false);
  });
  it("Qualidade e Projetos aparecem com um ou os dois módulos liberados", () => {
    const so = (...m: string[]) => itensDaBarra(ESQUERDA, DIREITA, true, (x) => m.includes(x));
    expect(rotulos(so("fvs"))).toContain("Qualidade");
    expect(rotulos(so("vistorias"))).toContain("Qualidade");
    expect(rotulos(so("bim"))).toContain("Projetos");
    expect(rotulos(so("projetos"))).toContain("Projetos");
    expect(rotulos(so("diario_obra"))).toEqual(["Início", "RDO", "+"]);
    // Início não depende de módulo; Custo aparece com Medições
    expect(rotulos(so("medicoes"))).toEqual(["Início", "+", "Custo"]);
    expect(so().colunas).toBe("repeat(1,minmax(0,1fr)) 4.5rem repeat(0,minmax(0,1fr))");
  });
  it("item ativo: Início só na própria; Qualidade nas rotas antigas; Projetos no BIM", () => {
    const q = DIREITA.find((i) => i.to === "/qualidade")!;
    const p = DIREITA.find((i) => i.to === "/projetos")!;
    const ini = ESQUERDA.find((i) => i.to === "/")!;
    expect(itemAtivo("/", ini)).toBe(true);
    expect(itemAtivo("/diario", ini)).toBe(false);
    expect(itemAtivo("/qualidade", q)).toBe(true);
    expect(itemAtivo("/fvs/123", q)).toBe(true);
    expect(itemAtivo("/vistorias/nova", q)).toBe(true);
    expect(itemAtivo("/bim/abc", p)).toBe(true);
    expect(itemAtivo("/empreendimentos/x/modelos", p)).toBe(true);
    expect(itemAtivo("/projetos/abc", p)).toBe(true);
    expect(itemAtivo("/fvsx", q)).toBe(false);
  });
});

describe("abas de Qualidade e Projetos", () => {
  const todos = () => true;
  it("só as abas liberadas; a pedida, senão a última, senão a primeira", () => {
    expect(abasLiberadas(ABAS_QUALIDADE, todos).map((a) => a.v)).toEqual(["vistorias", "fvs"]);
    expect(abasLiberadas(ABAS_QUALIDADE, (m) => m === "fvs").map((a) => a.v)).toEqual(["fvs"]);
    expect(abasLiberadas(ABAS_PROJETOS, (m) => m === "bim").map((a) => a.v)).toEqual(["modelos"]);
    expect(abasLiberadas(ABAS_PROJETOS, (m) => m === "projetos").map((a) => a.v)).toEqual([
      "quadros",
      "documentos",
      "revisoes",
      "disciplinas",
    ]);
    const q = abasLiberadas(ABAS_QUALIDADE, todos);
    expect(abaInicial(q, "fvs", "vistorias")).toBe("fvs");
    expect(abaInicial(q, undefined, "fvs")).toBe("fvs");
    expect(abaInicial(q, undefined, null)).toBe("vistorias");
    expect(
      abaInicial(
        abasLiberadas(ABAS_QUALIDADE, (m) => m === "fvs"),
        "vistorias",
        "vistorias",
      ),
    ).toBe("fvs");
    expect(abaInicial([], undefined, null)).toBeNull();
  });
  it("as telas unificadas abrem com qualquer um dos módulos", () => {
    expect(modulosDaRota("/qualidade")).toEqual(["vistorias", "fvs"]);
    expect(modulosDaRota("/projetos")).toEqual(["projetos", "bim"]);
    expect(modulosDaRota("/projetos/abc")).toEqual(["projetos"]);
    expect(modulosDaRota("/fvs/123")).toEqual(["fvs"]);
    expect(modulosDaRota("/bim/abc")).toEqual(["bim"]);
  });
  it("+ em Qualidade abre o menu curto; pendências somam as duas", () => {
    expect(emQualidade("/qualidade")).toBe(true);
    expect(destinoDoMais("/vistorias/abc")).toBe("/vistorias/nova");
    expect(
      pendenciasQualidade(
        [{ rooms: [{ items: [{ result: "NC" }] }] } as never],
        [{ nc: 2 } as never, { nc: 0 } as never],
      ),
    ).toBe(2);
    expect(pendenciasQualidade([], [{ nc: 1 } as never], (m) => m !== "fvs")).toBe(0);
  });
});
