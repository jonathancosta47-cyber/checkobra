import { describe, expect, it } from "vitest";
import { instante } from "@/lib/agenda";
import { montarSemana, type TarefaSemana } from "@/lib/semana-tarefas";

const bytesDe = (blob: Blob) =>
  new Promise<Uint8Array>((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = falha;
    r.readAsArrayBuffer(blob);
  });
async function conferir(blob: Blob, saida?: string) {
  const bytes = await bytesDe(blob);
  expect(new TextDecoder("latin1").decode(bytes).startsWith("%PDF")).toBe(true);
  if (saida) {
    const fs = await import("node:fs");
    fs.writeFileSync(saida, bytes);
  }
}

describe("PDFs de Agenda e Tarefas", () => {
  it("ata com presença, assuntos, decisões e itens de ação", async () => {
    const { gerarPdfAta } = await import("@/lib/tarefas-pdf");
    const blob = await gerarPdfAta({
      empresa: "Construtora Exemplo",
      empreendimento: "Residencial São João",
      titulo: "Reunião de obra semanal",
      inicio: instante("2027-01-05", "08:00"),
      fim: instante("2027-01-05", "09:30"),
      dia_inteiro: false,
      local: "Canteiro — sala de reuniões",
      organizador: "Ana Engenheira",
      status: "aprovada",
      aprovadaPor: "Carlos Diretor",
      aprovadaEm: "2027-01-06T13:00:00Z",
      presencas: [
        { nome: "Ana Engenheira", presente: true },
        { nome: "Bruno Suprimentos", presente: true },
        { nome: "Projetista Estrutural", presente: false },
      ],
      assuntos: [
        {
          titulo: "Restrições do Prazo (2)",
          anotacoes:
            "• Projeto de fôrma — Projetista — 08/01\n• Liberação da betoneira — Bruno — 07/01",
          decisoes: ["Cobrar o projeto de fôrma até quinta", "Alugar betoneira reserva"],
        },
        { titulo: "Segurança", anotacoes: "Sem ocorrências na semana.", decisoes: [] },
      ],
      itens: Array.from({ length: 6 }, (_, k) => ({
        descricao: `Item de ação ${k + 1}: enviar o cronograma revisado de concretagem para o cliente e o projetista`,
        responsavel_id: "u",
        responsavel: k % 2 ? "Bruno Suprimentos" : "Ana Engenheira",
        prazo: `2027-01-1${k}`,
      })),
    });
    await conferir(blob, process.env["ATA_PDF_SAIDA"]);
  });

  it("semana com agenda, atrasadas, concluídas, próxima semana, reuniões e indicadores", async () => {
    const { gerarPdfSemana } = await import("@/lib/tarefas-pdf");
    const t = (o: Partial<TarefaSemana>): TarefaSemana => ({
      id: Math.random().toString(36),
      titulo: "Tarefa",
      responsavel_id: null,
      equipe_id: null,
      prioridade: "media",
      etiquetas: [],
      origem: "manual",
      prazo: null,
      concluida_em: null,
      responsavel: "Ana",
      equipe: "Engenharia",
      quadro: "Obra",
      ...o,
    });
    const tarefas: TarefaSemana[] = [];
    for (let i = 0; i < 25; i++)
      tarefas.push(
        t({
          titulo: `Conferir medição da empreiteira de alvenaria ${i}`,
          prazo: `2027-01-0${(i % 7) + 1}`,
          concluida_em: i % 3 ? null : `2027-01-0${(i % 5) + 4}T15:00:00Z`,
          equipe: i % 2 ? "Suprimentos" : "Engenharia",
          responsavel: i % 2 ? "Bruno" : "Ana",
          prioridade: i % 4 ? "media" : "urgente",
        }),
      );
    tarefas.push(
      t({ titulo: "Renovar seguro da obra", prazo: "2027-01-13", equipe: "Administrativo" }),
    );
    const semana = montarSemana(
      "2027-01-04",
      {
        tarefas,
        eventos: [
          {
            id: "r",
            titulo: "Reunião de obra",
            inicio: instante("2027-01-04", "08:00"),
            fim: instante("2027-01-04", "09:00"),
            dia_inteiro: false,
            local: "Canteiro",
            tipo: "reuniao",
            recorrencia: { freq: "semanal", intervalo: 1, dias_semana: [1, 4] },
          },
          {
            id: "v",
            titulo: "Vistoria da prefeitura",
            inicio: instante("2027-01-06", "14:00"),
            fim: instante("2027-01-06", "15:00"),
            dia_inteiro: false,
            local: "",
            tipo: "vistoria",
          },
        ],
        reunioes: [
          {
            titulo: "Reunião de obra",
            inicio: instante("2027-01-04", "08:00"),
            status: "aprovada",
            decisoes: [{ assunto: "Suprimentos", decisao: "Comprar o aço do 4º pavimento" }],
            itens: [
              { descricao: "Enviar pedido de aço", responsavel: "Bruno", prazo: "2027-01-07" },
            ],
          },
        ],
      },
      { data: "2027-01-06", hora: "10:00" },
    );
    const blob = await gerarPdfSemana(semana, {
      empresa: "Construtora Exemplo",
      recorte: "Obra: Residencial São João",
      emissao: "2027-01-08",
    });
    await conferir(blob, process.env["SEMANA_PDF_SAIDA"]);
  });
});
