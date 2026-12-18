// "Tarefas ligadas" + "Criar tarefa" nas telas dos outros módulos (banco simulado).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { AssinaturaCtx, type ValorAssinatura } from "@/components/assinatura-contexto";
import { PerfilValor } from "@/components/PerfilContext";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/EmpreendimentoContext", () => ({
  useEmpreendimentos: () => ({ lista: [{ id: "emp", nome: "Residencial" }] }),
}));
const store = {
  tarefasDoVinculo: vi.fn(async () => [
    {
      id: "t1",
      titulo: "Trocar a válvula",
      prazo: "2020-01-01",
      prazo_hora: null,
      concluida_em: null,
    },
  ]),
  meuQuadro: vi.fn(async () => "qp"),
  listarQuadros: vi.fn(async () => [
    { id: "qp", tipo: "pessoal", nome: "Minhas", empreendimento_id: null, equipe_id: null },
    { id: "qo", tipo: "obra", nome: "Tarefas da obra", empreendimento_id: "emp", equipe_id: null },
  ]),
  listarPessoas: vi.fn(async () => [{ id: "eu", nome: "Eng", papel: "engenheiro" }]),
  listarEquipes: vi.fn(async () => []),
  nomeDoQuadro: (q: { nome: string }) => q.nome,
  primeiraLista: vi.fn(async (q: string) => `lista-${q}`),
  criarTarefa: vi.fn(async (t: Record<string, unknown>) => ({ ...t, id: "nova" })),
};
vi.mock("@/lib/tarefas-store", () => store);
const { TarefasDoItem } = await import("@/components/tarefas/TarefasDoItem");

const tela = (liberado: boolean) =>
  render(
    <AssinaturaCtx.Provider
      value={{ carregando: false, liberado: () => liberado } as unknown as ValorAssinatura}
    >
      <PerfilValor
        perfil={
          { id: "eu", empresaId: "e", papel: "engenheiro", nome: "Eng" } as Parameters<
            typeof PerfilValor
          >[0]["perfil"]
        }
      >
        <TarefasDoItem
          tipo="at"
          id="chamado1"
          rotulo="AT-0012 · Apto 302"
          titulo="AT-0012 (Apto 302): vazamento"
          empreendimentoId="emp"
        />
      </PerfilValor>
    </AssinaturaCtx.Provider>,
  );

beforeEach(() => vi.clearAllMocks());

describe("tarefas ligadas a um item de outro módulo", () => {
  it("não aparece sem o módulo no plano", () => {
    tela(false);
    expect(screen.queryByRole("button", { name: /Criar tarefa/ })).toBeNull();
    expect(store.tarefasDoVinculo).not.toHaveBeenCalled();
  });

  it("lista as ligadas e cria a tarefa com o vínculo, no quadro da obra", async () => {
    tela(true);
    expect(await screen.findByText("Trocar a válvula")).toBeInTheDocument();
    expect(screen.getByText("Atrasada")).toBeInTheDocument();
    expect(store.tarefasDoVinculo).toHaveBeenCalledWith("at", "chamado1");
    fireEvent.click(screen.getByRole("button", { name: /Criar tarefa/ }));
    expect(await screen.findByLabelText("O que precisa ser feito")).toHaveValue(
      "AT-0012 (Apto 302): vazamento",
    );
    expect(screen.getByLabelText("Quadro")).toHaveValue("qo");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Criar tarefa" }),
    );
    await waitFor(() => expect(store.criarTarefa).toHaveBeenCalled());
    expect(store.criarTarefa).toHaveBeenCalledWith(
      expect.objectContaining({
        quadro_id: "qo",
        lista_id: "lista-qo",
        origem: "modulo",
        vinculo_tipo: "at",
        vinculo_id: "chamado1",
        vinculo_rotulo: "AT-0012 · Apto 302",
        empreendimento_id: "emp",
      }),
    );
    await waitFor(() => expect(store.tarefasDoVinculo).toHaveBeenCalledTimes(2)); // recarregou
  });
});
