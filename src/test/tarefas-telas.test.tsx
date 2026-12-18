// Agenda e Tarefas na tela (banco simulado): sino de notificações, "+ Tarefa" e pendência que
// vira tarefa.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { AssinaturaCtx, type ValorAssinatura } from "@/components/assinatura-contexto";
import { PerfilValor } from "@/components/PerfilContext";

const navegar = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navegar,
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));

const store = {
  contarNaoLidas: vi.fn(async () => 2),
  listarNotificacoes: vi.fn(async () => [
    {
      id: "n1",
      titulo: "Tarefa para você: Cotar aço",
      corpo: "Atribuída por Eng",
      link: "/tarefas?tarefa=t1",
      lida_em: null,
      created_at: new Date().toISOString(),
    },
  ]),
  marcarLidas: vi.fn(async () => undefined),
  meuQuadro: vi.fn(async () => "q-pessoal"),
  primeiraLista: vi.fn(async (q: string) => `lista-de-${q}`),
  criarTarefa: vi.fn(async (t: Record<string, unknown>) => ({ ...t, id: "nova" })),
  listarPendencias: vi.fn(async () => [
    {
      id: "p1",
      texto: "Ligar para o fornecedor de aço\nantes das 10h",
      status: "caixa",
      foto_path: null,
      audio_path: null,
      empreendimento_id: "emp",
      created_at: "2027-01-06T12:00:00Z",
    },
  ]),
  urlsDosArquivos: vi.fn(async () => ({})),
  anotarPendencia: vi.fn(),
  apagarPendencia: vi.fn(),
  triarPendencia: vi.fn(async () => undefined),
};
vi.mock("@/lib/tarefas-store", () => store);

const { SinoNotificacoes } = await import("@/components/tarefas/SinoNotificacoes");
const { NovaTarefa } = await import("@/components/tarefas/NovaTarefa");
const { TelaPendencias } = await import("@/components/tarefas/TelaPendencias");

const assinatura = (liberado: boolean) =>
  ({ carregando: false, liberado: () => liberado }) as unknown as ValorAssinatura;
const perfil = { id: "eu", empresaId: "e", papel: "engenheiro", nome: "Eng" } as Parameters<
  typeof PerfilValor
>[0]["perfil"];

beforeEach(() => vi.clearAllMocks());

describe("sino de notificações", () => {
  it("não aparece sem o módulo no plano", () => {
    render(
      <AssinaturaCtx.Provider value={assinatura(false)}>
        <SinoNotificacoes />
      </AssinaturaCtx.Provider>,
    );
    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull();
  });

  it("mostra o contador, abre a lista e leva ao item marcando como lida", async () => {
    render(
      <AssinaturaCtx.Provider value={assinatura(true)}>
        <SinoNotificacoes />
      </AssinaturaCtx.Provider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Notificações: 2 não lidas" }));
    fireEvent.click(await screen.findByText("Tarefa para você: Cotar aço"));
    expect(store.marcarLidas).toHaveBeenCalledWith(["n1"]);
    expect(navegar).toHaveBeenCalledWith({ to: "/tarefas", search: { tarefa: "t1" } });
  });
});

describe("+ Tarefa", () => {
  it("cria no quadro escolhido, na primeira lista aberta, comigo de responsável", async () => {
    const onCriada = vi.fn();
    render(
      <NovaTarefa
        quadros={[
          { id: "q-obra", tipo: "obra", nome: "Obra", empreendimento_id: "emp" } as never,
          { id: "q-pessoal", tipo: "pessoal", nome: "Minhas", empreendimento_id: null } as never,
        ]}
        nomeQuadro={(q) => q.nome}
        pessoas={[{ id: "eu", nome: "Eng", papel: "engenheiro" }]}
        eu="eu"
        onCancelar={vi.fn()}
        onCriada={onCriada}
      />,
    );
    fireEvent.change(screen.getByLabelText("O que precisa ser feito"), {
      target: { value: "Enviar boleto" },
    });
    fireEvent.change(screen.getByLabelText("Quadro"), { target: { value: "q-obra" } });
    fireEvent.click(screen.getByRole("button", { name: "Urgente" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar tarefa" }));
    await waitFor(() => expect(onCriada).toHaveBeenCalled());
    expect(store.criarTarefa).toHaveBeenCalledWith(
      expect.objectContaining({
        quadro_id: "q-obra",
        lista_id: "lista-de-q-obra",
        titulo: "Enviar boleto",
        responsavel_id: "eu",
        prioridade: "urgente",
        empreendimento_id: "emp",
        origem: "manual",
      }),
    );
  });
});

describe("pendências", () => {
  it("a pendência vira tarefa (título da 1ª linha) ou vai para a próxima reunião", async () => {
    const onVirarTarefa = vi.fn();
    render(
      <PerfilValor perfil={perfil}>
        <TelaPendencias
          emp={{ id: "emp", nome: "Obra" } as never}
          versao={0}
          focar={false}
          onVirarTarefa={onVirarTarefa}
          onVirarCompromisso={vi.fn()}
        />
      </PerfilValor>,
    );
    const caixa = await screen.findByRole("region", { name: "Caixa de entrada" });
    fireEvent.click(within(caixa).getByRole("button", { name: /Virar tarefa/ }));
    expect(onVirarTarefa).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }));
    fireEvent.click(within(caixa).getByRole("button", { name: /Próxima reunião/ }));
    await waitFor(() => expect(store.triarPendencia).toHaveBeenCalledWith("p1", "reuniao"));
  });
});
