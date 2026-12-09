// Obra de exemplo de ponta a ponta na lógica: XML do MS Project com EAP Torre › Pavimento ›
// Atividade (e alguns itens com o pavimento no nome) → chaves do vínculo → matriz da Gestão à
// Vista → reimportação do mesmo arquivo e de uma versão alterada.
import { describe, expect, it } from "vitest";
import { lerMsProject } from "@/lib/importar-cronograma";
import { montarMatriz, type ItemGV } from "@/lib/gestao-vista";
import { ordenarCatalogo, catalogoPadrao } from "@/lib/sequenciamento";
import { casarImportacao, extrairChaves, semRegras } from "@/lib/vinculo-cronograma";

const SEQ = ordenarCatalogo(catalogoPadrao()).atividades.map((a) => ({
  codigo: a.codigo,
  nome: a.nome,
  frente: a.frente,
}));

let uid = 0;
const task = (
  nome: string,
  nivel: number,
  o: { resumo?: boolean; ini?: string; fim?: string; pct?: number } = {},
) =>
  `<Task><UID>${++uid}</UID><Name>${nome}</Name><OutlineLevel>${nivel}</OutlineLevel><Summary>${o.resumo ? 1 : 0}</Summary>` +
  `<Start>${o.ini ?? "2027-03-01"}T08:00:00</Start><Finish>${o.fim ?? "2027-03-10"}T17:00:00</Finish>` +
  `<PercentComplete>${o.pct ?? 0}</PercentComplete></Task>`;

function xmlExemplo(semContrapiso3 = false, adiar = false) {
  uid = 0;
  const pavs = ["Subsolo 1", "Térreo", "1º Pavimento", "2º Pavimento", "3º Pavimento", "Cobertura"];
  // nomes iguais aos da sequência padrão ("Contrapiso" casa com o das sacadas)
  const atividades = ["Estrutura", "Alvenarias externas / internas", "Contrapiso"];
  const t: string[] = [task("Obra", 0, { resumo: true }), task("Mobilização do canteiro", 1)];
  t.push(task("Torre A", 1, { resumo: true }));
  pavs.forEach((p, i) => {
    t.push(task(p, 2, { resumo: true }));
    atividades.forEach((a, k) => {
      const ini = `2027-0${3 + k}-${String(1 + i * 3).padStart(2, "0")}`;
      const pular = semContrapiso3 && p === "3º Pavimento" && a === "Contrapiso";
      if (pular) {
        uid++; // mantém os UIDs dos outros itens
        return;
      }
      const inicio = adiar && p === "1º Pavimento" && a === "Estrutura" ? "2027-03-20" : ini;
      t.push(task(a, 3, { ini: inicio, fim: inicio }));
    });
  });
  // fora da EAP: pavimento no nome
  t.push(task("Barrilete - impermeabilização", 1));
  t.push(task("Alvenaria - 4º Pav.", 1));
  t.push(task("Caixa d'água - impermeabilização", 1));
  return `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Tasks>${t.join("")}</Tasks></Project>`;
}

function chavesDoArquivo(xml: string) {
  const r = lerMsProject(xml, "marco");
  const nomes = new Map(r.estrutura.map((e) => [e.chave, e]));
  return r.linhas.map((l) => {
    const ancestrais: string[] = [];
    for (let c = l.paiChave ?? null; c; c = nomes.get(c)?.paiChave ?? null)
      ancestrais.push(nomes.get(c)!.nome);
    return {
      linha: l,
      ...extrairChaves(
        { nome: l.tarefa, codigoSequencia: "", local: [], ancestrais },
        SEQ,
        semRegras(),
      ),
    };
  });
}

describe("obra de exemplo: XML do MS Project → vínculo → Gestão à Vista", () => {
  const itens = chavesDoArquivo(xmlExemplo());

  it("reconhece pavimento e atividade pela EAP e pelo nome", () => {
    const comChave = itens.filter((i) => i.pavimento && i.atividade);
    const sem = itens.filter((i) => !i.pavimento || !i.atividade).map((i) => i.linha.tarefa);
    expect(itens).toHaveLength(22); // 6 pavimentos × 3 atividades + 4 avulsas
    expect(comChave).toHaveLength(21);
    expect(sem).toEqual(["Mobilização do canteiro"]);
    expect(itens.find((i) => i.linha.tarefa === "Alvenaria - 4º Pav.")).toMatchObject({
      pavimento: "pav:4",
    });
    expect(itens.every((i) => !i.pavimento || i.torre === "torre a" || !i.linha.paiChave)).toBe(
      true,
    );
  });

  it("matriz: colunas pela sequência e linhas de cima para baixo", () => {
    const gv: ItemGV[] = itens.map((i, k) => ({
      id: `t${k}`,
      nome: i.linha.tarefa,
      torre: i.torre,
      pavimento: i.pavimento,
      atividade: i.atividade,
      inicio: i.linha.inicio!,
      termino: i.linha.termino!,
      executado: 0,
      peso: null,
      concluidaEm: null,
      inicioReal: null,
      baseInicio: null,
      baseFim: null,
      ordemEap: i.linha.ordem ?? null,
    }));
    const m = montarMatriz(gv, { hoje: "2027-03-15", sequencia: SEQ });
    expect(m.linhas.map((l) => l.rotulo)).toEqual([
      "Cobertura",
      "Caixa d'água",
      "Barrilete",
      "04º Pav.",
      "03º Pav.",
      "02º Pav.",
      "01º Pav.",
      "Térreo",
      "Subsolo 1",
    ]);
    const cols = m.colunas.map((c) => c.chave);
    expect(cols.indexOf("ap.estrutura")).toBeLessThan(cols.indexOf("ap.alvenaria"));
    expect(cols.indexOf("ap.alvenaria")).toBeLessThan(cols.indexOf("sac.contrapiso"));
    expect(cols.indexOf("ap.alvenaria")).toBeGreaterThan(-1);
  });

  it("reimportar o mesmo arquivo não cria nada; versão alterada mexe só no que mudou", () => {
    // o que já está no banco depois da 1ª importação
    const existentes = itens.map((i) => ({
      id: `id-${i.linha.chave}`,
      uid: i.linha.chave,
      torre: i.torre,
      pavimento: i.pavimento,
      atividade: i.atividade,
      inicio: i.linha.inicio!,
      termino: i.linha.termino!,
    }));
    const novo = (x: ReturnType<typeof chavesDoArquivo>) =>
      x.map((i) => ({
        chave: i.linha.chave,
        torre: i.torre,
        pavimento: i.pavimento,
        atividade: i.atividade,
        inicio: i.linha.inicio!,
        termino: i.linha.termino!,
      }));
    const mesmo = casarImportacao(novo(itens), existentes);
    expect(mesmo.porUid).toBe(22);
    expect(mesmo.pares.size).toBe(22);
    expect(mesmo.foraDoCronograma).toEqual([]);

    const alterado = chavesDoArquivo(xmlExemplo(true, true));
    const r = casarImportacao(novo(alterado), existentes);
    expect(r.pares.size).toBe(21); // todos casam pelo UID (as datas mudam na mesma linha)
    expect(r.foraDoCronograma).toHaveLength(1); // contrapiso do 3º sumiu: fica, sem vínculo
    const adiado = alterado.find((i) => i.pavimento === "pav:1" && i.atividade === "ap.estrutura")!;
    expect(adiado.linha.inicio).toBe("2027-03-20");
    expect(r.pares.get(adiado.linha.chave)).toBe(`id-${adiado.linha.chave}`);
  });
});
