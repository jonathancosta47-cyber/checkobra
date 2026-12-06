import { describe, expect, it } from "vitest";
import { tituloDaRota } from "@/components/AppShell";
import { destinoDoMais, emProjetos } from "@/lib/modules";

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
    expect(tituloDaRota("/orcamento")).toBe("Orçamento e Medições");
    expect(tituloDaRota("/orcamento/novo")).toBe("Novo orçamento");
    expect(tituloDaRota("/orcamento/contratos/novo")).toBe("Novo contrato");
    expect(tituloDaRota("/orcamento/contratos/abc")).toBe("Contrato");
    expect(tituloDaRota("/orcamento/medicoes/abc")).toBe("Boletim de medição");
    expect(tituloDaRota("/configuracoes/importacoes/orcamento")).toBe("Importar orçamento");
    expect(tituloDaRota("/orcamento/abc")).toBe("Orçamento");
    expect(tituloDaRota("/configuracoes/importacoes/cronograma")).toBe("Importar cronograma");
    expect(tituloDaRota("/relatorios")).toBe("Relatórios");
    expect(tituloDaRota("/configuracoes")).toBe("Configurações");
    expect(tituloDaRota("/planejamento")).toBe("Last Planner");
    expect(tituloDaRota("/planejamento/nova")).toBe("Nova tarefa");
    expect(tituloDaRota("/planejamento/abc")).toBe("Tarefa");
    expect(tituloDaRota("/planejamento/sequencia")).toBe("Sequenciamento");
    expect(tituloDaRota("/projetos")).toBe("Gestão de Projetos");
    expect(tituloDaRota("/projetos/abc")).toBe("Quadro de projetos");
    expect(tituloDaRota("/projetos/disciplinas")).toBe("Disciplinas e projetistas");
    expect(tituloDaRota("/projetos/revisoes")).toBe("Revisões de projeto");
    expect(tituloDaRota("/suprimentos")).toBe("Gestão de Suprimentos");
    expect(tituloDaRota("/configuracoes/suprimentos")).toBe("Suprimentos");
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
