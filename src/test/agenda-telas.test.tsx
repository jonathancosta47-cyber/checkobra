// Agenda e atas na tela (banco simulado): remarcar arrastando na semana e ata com itens de ação
// que viram tarefas.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PerfilValor } from "@/components/PerfilContext";
import { instante } from "@/lib/agenda";

const evento = {
  id: "ev1",
  empresa_id: "e",
  empreendimento_id: "emp",
  titulo: "Reunião de obra",
  tipo: "reuniao",
  inicio: instante("2027-01-05", "08:00"),
  fim: instante("2027-01-05", "09:00"),
  dia_inteiro: false,
  local: "Canteiro",
  link: "",
  pauta: "",
  modelo_reuniao: "obra_semanal",
  recorrencia: null,
  lembretes: [1440, 30],
  cancelado: false,
  organizador_id: "eu",
  sequencia: 0,
  created_at: "",
  updated_at: "",
  participantes: [
    {
      id: "p1",
      evento_id: "ev1",
      perfil_id: "ana",
      equipe_id: null,
      nome: "",
      email: "",
      resposta: "aceito",
    },
  ],
};
const store = {
  eventosDaAgenda: vi.fn(async () => [evento]),
  prazosNoPeriodo: vi.fn(async () => []),
  lerPreferencias: vi.fn(async () => null),
  salvarPreferencias: vi.fn(),
  atualizarEvento: vi.fn(async () => undefined),
  lerEvento: vi.fn(async () => evento),
  lerAta: vi.fn(async () => null),
  criarAta: vi.fn(async (_id: string, c: Record<string, unknown>) => ({
    id: "ata1",
    status: "rascunho",
    ...c,
  })),
  tarefasDaObra: vi.fn(async () => [
    {
      id: "t1",
      titulo: "Contrato do elevador",
      prazo: "2027-01-02",
      concluida_em: null,
      responsavel_id: "ana",
      equipe_id: null,
      prioridade: "alta",
      etiquetas: [],
      origem: "manual",
    },
  ]),
  pendenciasParaReuniao: vi.fn(async () => [
    { id: "pd", texto: "Falar da caçamba", dono_id: "eu", created_at: "2027-01-01" },
  ]),
  salvarItensAta: vi.fn(async (_a: string, itens: Record<string, unknown>[]) =>
    itens.map((i, k) => ({
      id: (i["id"] as string) ?? `item${k}`,
      ordem: k,
      ...i,
      tarefa_id: i["tarefa_id"] ?? null,
    })),
  ),
  listarQuadros: vi.fn(async () => [{ id: "qobra", tipo: "obra", empreendimento_id: "emp" }]),
  meuQuadro: vi.fn(),
  primeiraLista: vi.fn(async () => "lista1"),
  criarTarefa: vi.fn(async () => ({ id: "tarefa-nova" })),
  salvarAta: vi.fn(async () => undefined),
  triarPendencia: vi.fn(),
  listarReunioes: vi.fn(async () => []),
};
vi.mock("@/lib/tarefas-store", () => store);
vi.mock("@/lib/last-planner-store", () => ({
  carregarPlanejamento: async () => ({ tarefas: [], avancos: [], restricoes: [] }),
}));

const { TelaAgenda } = await import("@/components/tarefas/TelaAgenda");
const { TelaReunioes } = await import("@/components/tarefas/TelaReunioes");

const perfil = {
  id: "eu",
  empresaId: "e",
  empresaNome: "Construtora",
  papel: "engenheiro",
  nome: "Eng",
} as Parameters<typeof PerfilValor>[0]["perfil"];
const ctx = {
  pessoas: new Map([
    ["eu", "Eng"],
    ["ana", "Ana"],
  ]),
  equipes: new Map(),
  agora: { data: "2027-01-06", hora: "10:00" },
};
const pessoas = [
  { id: "eu", nome: "Eng", papel: "engenheiro" },
  { id: "ana", nome: "Ana", papel: "inspetor" },
];

beforeEach(() => vi.clearAllMocks());

describe("agenda", () => {
  it("mostra a reunião na semana e remarca arrastando para outro dia e horário", async () => {
    render(
      <PerfilValor perfil={perfil}>
        <TelaAgenda
          emp={{ id: "emp", nome: "Obra" } as never}
          pessoas={pessoas}
          equipes={[]}
          ctx={ctx}
          eventoAberto={null}
          onAbrirEvento={vi.fn()}
          onAbrirTarefa={vi.fn()}
          onAta={vi.fn()}
        />
      </PerfilValor>,
    );
    const bloco = await screen.findByTitle(/Reunião de obra · 08:00–09:00/);
    expect(bloco).toHaveAttribute("draggable", "true");
    // solta na quinta (07/01), a 10h da grade (44 px por hora)
    const dados: Record<string, string> = {};
    // o jsdom não tem DragEvent: monta o evento com a posição e o dataTransfer
    const arrasto = (tipo: string, clientY: number) => {
      const e = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientY });
      Object.defineProperty(e, "dataTransfer", {
        value: {
          setData: (k: string, v: string) => (dados[k] = v),
          getData: (k: string) => dados[k] ?? "",
          effectAllowed: "",
          dropEffect: "",
        },
      });
      return e;
    };
    bloco.getBoundingClientRect = () => ({ top: 0, left: 0, right: 50, bottom: 44 }) as DOMRect;
    fireEvent(bloco, arrasto("dragstart", 0));
    const colunas = bloco.parentElement!.parentElement!.children;
    const quinta = colunas[4] as HTMLElement; // 0 = horas, 1 = seg … 4 = qui
    quinta.getBoundingClientRect = () => ({ top: 0, left: 0, right: 100, bottom: 1056 }) as DOMRect;
    fireEvent(quinta, arrasto("drop", 10 * 44)); // 10h na grade (44 px por hora)
    await waitFor(() => expect(store.atualizarEvento).toHaveBeenCalled());
    expect(store.atualizarEvento).toHaveBeenCalledWith("ev1", {
      inicio: instante("2027-01-07", "10:00"),
      fim: instante("2027-01-07", "11:00"),
    });
  });
});

describe("ata", () => {
  it("começa com a pauta automática e o item de ação vira tarefa ao salvar", async () => {
    const onAbrirTarefa = vi.fn();
    render(
      <PerfilValor perfil={perfil}>
        <TelaReunioes
          emp={{ id: "emp", nome: "Obra" } as never}
          pessoas={pessoas}
          equipes={[]}
          ctx={ctx}
          eventoAberto="ev1"
          onAbrir={vi.fn()}
          onAbrirTarefa={onAbrirTarefa}
        />
      </PerfilValor>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Começar a ata" }));
    await waitFor(() => expect(store.criarAta).toHaveBeenCalled());
    const assuntos = (
      store.criarAta.mock.calls[0]![1] as { assuntos: { titulo: string }[] }
    ).assuntos.map((a) => a.titulo);
    expect(assuntos).toContain("Tarefas atrasadas (1)");
    expect(assuntos).toContain("Pendências trazidas para a reunião (1)");
    // presença vem dos convidados
    const presenca = await screen.findByRole("region", { name: "Presença" });
    fireEvent.click(within(presenca).getByLabelText("Ana"));
    // item de ação
    fireEvent.click(screen.getByRole("button", { name: /Item de ação/ }));
    fireEvent.change(screen.getByLabelText("O que fazer"), {
      target: { value: "Enviar cronograma" },
    });
    fireEvent.change(screen.getByLabelText("Responsável"), { target: { value: "ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(store.criarTarefa).toHaveBeenCalled());
    expect(store.criarTarefa).toHaveBeenCalledWith(
      expect.objectContaining({
        quadro_id: "qobra",
        titulo: "Enviar cronograma",
        responsavel_id: "ana",
        origem: "ata",
        empreendimento_id: "emp",
      }),
    );
    expect(await screen.findByText(/1 item virou tarefa/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver a tarefa criada" }));
    expect(onAbrirTarefa).toHaveBeenCalledWith("tarefa-nova");
  });
});
