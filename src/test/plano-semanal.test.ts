import { describe, expect, it } from "vitest";
import type { Restricao, Tarefa } from "@/lib/last-planner";
import type { Local } from "@/lib/empreendimentos";
import {
  inicioDaSemanaEscolhida,
  montarPlanoSemanal,
  nomeArquivoPlano,
  type DadosPlano,
} from "@/lib/plano-semanal";

// Quarta-feira; a semana do plano vai de 23/11 (segunda) a 29/11/2026 (domingo).
const HOJE = "2026-11-25";

const tarefa = (
  id: string,
  inicio: string,
  termino: string,
  extra: Partial<Tarefa> = {},
): Tarefa => ({
  id,
  empreendimento_id: "e",
  local_id: null,
  empreiteiro_id: null,
  agrupador: "Estrutura",
  pacote: "",
  nome: `Tarefa ${id}`,
  inicio,
  termino,
  peso: null,
  executado: 0,
  concluida_em: null,
  causa_nao_cumprimento: "",
  responsavel_empreiteiro_id: null,
  responsavel_usuario_id: null,
  responsavel_nome: "",
  acao_corretiva: "",
  codigo_sequencia: "",
  observacao: "",
  ...extra,
});
const restricao = (id: string, tarefa_id: string, extra: Partial<Restricao> = {}): Restricao => ({
  id,
  tarefa_id,
  tipo: "material",
  descricao: `Restrição ${id}`,
  responsavel: "Renata",
  data_limite: "2026-12-10",
  concluida_em: null,
  ...extra,
});
const local = (id: string, nome: string, pai_id: string | null = null): Local => ({
  id,
  empreendimento_id: "e",
  pai_id,
  tipo: pai_id ? "pavimento" : "torre",
  nome,
  ordem: 0,
});
const dados = (over: Partial<DadosPlano> = {}): DadosPlano => ({
  tarefas: [],
  avancos: [],
  restricoes: [],
  locais: [],
  empreiteiros: [],
  ...over,
});

describe("semana escolhida", () => {
  it("sempre de segunda a domingo", () => {
    expect(inicioDaSemanaEscolhida("esta", HOJE)).toBe("2026-11-23");
    expect(inicioDaSemanaEscolhida("proxima", HOJE)).toBe("2026-11-30");
    expect(inicioDaSemanaEscolhida("data", HOJE, "2026-12-06")).toBe("2026-11-30"); // domingo
    expect(inicioDaSemanaEscolhida("data", HOJE, "")).toBe("2026-11-23");
  });
});

describe("tarefas da semana", () => {
  it("entram as que começam ou terminam dentro da semana", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [
          tarefa("comeca", "2026-11-26", "2026-12-15"),
          tarefa("termina", "2026-11-02", "2026-11-23"),
          tarefa("dentro", "2026-11-24", "2026-11-27"),
          tarefa("antes", "2026-11-02", "2026-11-22"),
          tarefa("depois", "2026-11-30", "2026-12-04"),
        ],
      }),
      HOJE,
      HOJE,
    );
    expect(p.inicio).toBe("2026-11-23");
    expect(p.fim).toBe("2026-11-29");
    expect(p.tarefas.map((t) => t.id).sort()).toEqual(["comeca", "dentro", "termina"]);
    expect(p.indicadores.tarefasSemana).toBe(3);
  });

  it("ordena por agrupador (sem agrupador por último) e por início", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [
          tarefa("a2", "2026-11-25", "2026-11-26", { agrupador: "Alvenaria" }),
          tarefa("s", "2026-11-23", "2026-11-24", { agrupador: "" }),
          tarefa("e1", "2026-11-23", "2026-11-24", { agrupador: "Estrutura" }),
          tarefa("a1", "2026-11-24", "2026-11-26", { agrupador: "Alvenaria" }),
        ],
      }),
      HOJE,
      HOJE,
    );
    expect(p.tarefas.map((t) => t.id)).toEqual(["a1", "a2", "e1", "s"]);
    expect(p.tarefas[3]!.agrupador).toBe("Sem agrupador");
  });

  it("mostra local, empreiteiro, previsto no domingo e status de hoje", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [
          tarefa("t", "2026-11-23", "2026-12-02", {
            local_id: "p5",
            empreiteiro_id: "emp1",
            executado: 30,
          }),
          tarefa("geral", "2026-11-23", "2026-11-24"),
        ],
        locais: [local("tA", "Torre A"), local("p5", "5º pavimento", "tA")],
        empreiteiros: [{ id: "emp1", nome: "Construtora Silva" }],
      }),
      HOJE,
      HOJE,
    );
    const t = p.tarefas.find((x) => x.id === "t")!;
    expect(t.local).toBe("Torre A › 5º pavimento");
    expect(t.empreiteiro).toBe("Construtora Silva");
    expect(t.previsto).toBeCloseTo(70); // 7 de 10 dias até domingo
    expect(t.executado).toBe(30);
    const g = p.tarefas.find((x) => x.id === "geral")!;
    expect(g.local).toBe("Empreendimento todo");
    expect(g.empreiteiro).toBe("—");
    expect(g.status).toBe("atrasado");
  });
});

describe("lookahead", () => {
  it("tarefas que começam nas 3 semanas seguintes, com a semana e o que as impede", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [
          tarefa("s1", "2026-11-30", "2026-12-04"),
          tarefa("s3", "2026-12-20", "2026-12-24"),
          tarefa("fora", "2026-12-21", "2026-12-24"),
          tarefa("semana", "2026-11-27", "2026-12-04"),
          // emboço depende do contramarco, que ainda está em andamento no mesmo pavimento
          tarefa("cm", "2026-11-23", "2026-11-27", {
            codigo_sequencia: "ap.contramarco",
            local_id: "p1",
            executado: 50,
          }),
          tarefa("emb", "2026-12-07", "2026-12-11", {
            codigo_sequencia: "ap.emboco-int",
            local_id: "p1",
          }),
        ],
        restricoes: [restricao("r1", "s1"), restricao("r2", "s3", { concluida_em: "2026-11-20" })],
      }),
      HOJE,
      HOJE,
    );
    expect(p.lookahead.map((t) => [t.id, t.semana])).toEqual([
      ["s1", 1],
      ["emb", 2],
      ["s3", 3],
    ]);
    const [s1, emb, s3] = p.lookahead;
    expect(s1).toMatchObject({ restricoesPendentes: 1, impedida: true });
    expect(emb!.antecessorasPendentes).toContain("Contramarco");
    expect(emb!.impedida).toBe(true);
    expect(s3).toMatchObject({
      restricoesPendentes: 0,
      antecessorasPendentes: [],
      impedida: false,
    });
  });
});

describe("restrições pendentes", () => {
  it("só as pendentes, atrasadas primeiro e depois pelo prazo", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [tarefa("t", "2026-11-23", "2026-11-27", { nome: "Forma" })],
        restricoes: [
          restricao("semPrazo", "t", { data_limite: null }),
          restricao("depois", "t", { data_limite: "2026-12-20" }),
          restricao("atrasada", "t", { data_limite: "2026-11-20" }),
          restricao("logo", "t", { data_limite: "2026-11-27" }),
          restricao("feita", "t", { concluida_em: "2026-11-24" }),
        ],
      }),
      HOJE,
      HOJE,
    );
    expect(p.restricoes.map((r) => r.id)).toEqual(["atrasada", "logo", "depois", "semPrazo"]);
    expect(p.restricoes[0]).toMatchObject({
      tipo: "Material",
      tarefa: "Forma",
      status: "atrasada",
    });
    expect(p.indicadores.restricoesPendentes).toBe(4);
    expect(p.indicadores.restricoesAtrasadas).toBe(1);
  });
});

describe("indicadores, PPC e causas", () => {
  it("PPC da semana anterior, média de 4 semanas e causas da semana anterior", () => {
    const p = montarPlanoSemanal(
      dados({
        tarefas: [
          // semana anterior (16 a 22/11): 1 de 2 cumprida → 50%
          tarefa("ok", "2026-11-16", "2026-11-18", { executado: 100, concluida_em: "2026-11-18" }),
          tarefa("nao", "2026-11-16", "2026-11-20", {
            executado: 60,
            causa_nao_cumprimento: "Material",
          }),
          // duas semanas antes (09 a 15/11): 1 de 1 → 100%
          tarefa("ok2", "2026-11-09", "2026-11-12", { executado: 100, concluida_em: "2026-11-12" }),
          // semana mais antiga, não cumprida e sem causa (não entra nas causas da semana anterior)
          tarefa("velha", "2026-10-01", "2026-10-07", { executado: 10 }),
        ],
      }),
      HOJE,
      HOJE,
    );
    expect(p.ppc).toHaveLength(8);
    expect(p.ppc[7]!.inicio).toBe("2026-11-16");
    expect(p.indicadores.ppcAnterior).toBe(50);
    expect(p.indicadores.ppcMedio4).toBe(75); // semanas sem tarefas não entram na média
    expect(p.causas).toEqual([{ causa: "Material", qtd: 1 }]);
    expect(p.indicadores.idp).not.toBeNull();
    expect(p.indicadores.executado).toBeGreaterThan(0);
  });

  it("sem tarefas, os indicadores ficam vazios sem erro", () => {
    const p = montarPlanoSemanal(dados(), HOJE, HOJE);
    expect(p.indicadores).toMatchObject({
      ppcAnterior: null,
      ppcMedio4: null,
      idp: null,
      tarefasSemana: 0,
      restricoesPendentes: 0,
    });
    expect(p.tarefas).toEqual([]);
    expect(p.lookahead).toEqual([]);
  });
});

describe("nome do arquivo", () => {
  it("sem acentos nem espaços", () => {
    expect(nomeArquivoPlano("Residencial São João — Torre 1", "2026-11-23")).toBe(
      "plano-semanal-residencial-sao-joao-torre-1-2026-11-23.pdf",
    );
    expect(nomeArquivoPlano("", "2026-11-23")).toBe("plano-semanal-empreendimento-2026-11-23.pdf");
  });
});

describe("PDF do plano semanal", () => {
  it("gera várias páginas com tabelas longas sem erro", async () => {
    const { gerarPdfPlanoSemanal, textoPdf } = await import("@/lib/plano-semanal-pdf");
    const tarefas: Tarefa[] = [];
    for (let i = 0; i < 45; i++)
      tarefas.push(
        tarefa(`t${i}`, "2026-11-23", "2026-11-27", {
          agrupador: i % 3 ? "Alvenaria" : "Instalações elétricas e hidráulicas do pavimento tipo",
          nome: `Elevação de alvenaria de vedação com bloco cerâmico ${i}, incluindo vergas e contravergas`,
          executado: (i * 7) % 100,
        }),
      );
    for (let i = 0; i < 20; i++)
      tarefas.push(tarefa(`l${i}`, "2026-12-0" + ((i % 9) + 1), "2026-12-15"));
    // histórico para o gráfico de PPC e as causas
    const causas = ["Material", "Mão de obra", "Clima", ""];
    for (let w = 0; w < 8; w++)
      for (let k = 0; k < 5; k++) {
        const fim = `2026-${w < 1 ? "09-30" : w < 6 ? `10-${String(1 + (w - 1) * 7).padStart(2, "0")}` : `11-${String(9 + (w - 6) * 7).padStart(2, "0")}`}`;
        const ok = (k + w) % 3 !== 0;
        tarefas.push(
          tarefa(`h${w}-${k}`, "2026-09-01", fim, {
            executado: ok ? 100 : 50,
            concluida_em: ok ? fim : null,
            causa_nao_cumprimento: ok ? "" : causas[(k + w) % 4]!,
          }),
        );
      }
    for (let k = 0; k < 4; k++)
      tarefas.push(
        tarefa(`ant${k}`, "2026-11-16", "2026-11-20", { causa_nao_cumprimento: causas[k]! }),
      );
    const restricoes = Array.from({ length: 15 }, (_, i) =>
      restricao(`r${i}`, `l${i}`, { data_limite: i % 2 ? "2026-11-20" : "2026-12-10" }),
    );
    const plano = montarPlanoSemanal(dados({ tarefas, restricoes }), HOJE, HOJE);
    const blob = await gerarPdfPlanoSemanal(plano, {
      empresa: "Construtora Exemplo",
      empreendimento: "Residencial São João",
      emissao: HOJE,
    });
    const bytes = await new Promise<Uint8Array>((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
      r.onerror = falha;
      r.readAsArrayBuffer(blob);
    });
    const texto = new TextDecoder("latin1").decode(bytes);
    expect(texto.startsWith("%PDF")).toBe(true);
    expect((texto.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(2);
    if (process.env["PLANO_PDF_SAIDA"]) {
      const fs = await import("node:fs");
      fs.writeFileSync(process.env["PLANO_PDF_SAIDA"], bytes);
    }
    expect(textoPdf("Ação — 5º pav ✓")).toBe("Ação — 5º pav ?");
  });
});
