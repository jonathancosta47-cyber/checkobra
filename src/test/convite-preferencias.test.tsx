// Convite público (convidado de fora, sem login) e preferências de e-mail (banco simulado).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { PerfilValor } from "@/components/PerfilContext";

let busca: Record<string, string> = {};
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (op: { component: () => ReactNode }) => ({
    ...op,
    useParams: () => ({ token: "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a21" }),
    useSearch: () => busca,
  }),
}));
const convite = {
  titulo: "Reunião com projetistas",
  inicio: "2027-01-05T11:00:00Z",
  fim: "2027-01-05T12:00:00Z",
  dia_inteiro: false,
  local: "Sala 2",
  link: "",
  organizador: "Ana",
  empresa: "Construtora",
  nome: "Paulo",
  resposta: "pendente",
  cancelado: false,
};
const store = {
  lerConvite: vi.fn(async () => convite),
  responderConviteExterno: vi.fn(async () => true),
  lerPreferencias: vi.fn(async () => ({
    emails: ["atribuida", "convite"],
    resumo_diario: false,
    resumo_hora: 7,
    ics_token: "11111111-1111-4111-8111-111111111111",
  })),
  salvarPreferencias: vi.fn(async () => undefined),
  novoLinkIcs: vi.fn(async () => "22222222-2222-4222-8222-222222222222"),
  linkIcs: (t: string) => `https://x.supabase.co/functions/v1/enviar-email-suprimentos?ics=${t}`,
};
vi.mock("@/lib/tarefas-store", () => store);

const { Route } = await import("@/routes/convite.$token");
const Convite = (Route as unknown as { component: () => ReactNode }).component;
const { PreferenciasTarefas } = await import("@/components/tarefas/Preferencias");

beforeEach(() => {
  vi.clearAllMocks();
  busca = {};
});

describe("convite público", () => {
  it("mostra o convite no horário de Brasília e registra a resposta", async () => {
    render(<Convite />);
    expect(
      await screen.findByText(/terça-feira, 05\/01\/2027, 08:00 às 09:00/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Talvez" }));
    await waitFor(() =>
      expect(store.responderConviteExterno).toHaveBeenCalledWith(
        "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a21",
        "talvez",
      ),
    );
    expect(await screen.findByText(/Resposta registrada: Talvez/)).toBeInTheDocument();
  });
  it("o botão do e-mail (?r=aceito) responde com um clique; cancelado não deixa responder", async () => {
    busca = { r: "aceito" };
    const { unmount } = render(<Convite />);
    await waitFor(() =>
      expect(store.responderConviteExterno).toHaveBeenCalledWith(expect.any(String), "aceito"),
    );
    unmount();
    store.lerConvite.mockResolvedValueOnce({ ...convite, cancelado: true });
    busca = { r: "aceito" };
    vi.clearAllMocks();
    render(<Convite />);
    expect(await screen.findByText("Este compromisso foi cancelado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vou" })).toBeNull();
    expect(store.responderConviteExterno).not.toHaveBeenCalled();
  });
});

describe("preferências", () => {
  it("escolhe os e-mails e o resumo diário; gera um link novo da agenda", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <PerfilValor
        perfil={
          { id: "eu", empresaId: "e", papel: "engenheiro", nome: "Eng" } as Parameters<
            typeof PerfilValor
          >[0]["perfil"]
        }
      >
        <PreferenciasTarefas onFechar={vi.fn()} />
      </PerfilValor>,
    );
    fireEvent.click(await screen.findByLabelText("Menção (@) em comentário"));
    fireEvent.click(screen.getByLabelText("Convite de reunião"));
    fireEvent.click(screen.getByLabelText("Resumo diário por e-mail"));
    fireEvent.change(screen.getByLabelText("Horário"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preferências" }));
    await waitFor(() =>
      expect(store.salvarPreferencias).toHaveBeenCalledWith("eu", {
        emails: ["atribuida", "mencao"],
        resumo_diario: true,
        resumo_hora: 8,
      }),
    );
    expect((screen.getByLabelText("Link da agenda") as HTMLInputElement).value).toContain(
      "ics=1111",
    );
    fireEvent.click(screen.getByRole("button", { name: /Gerar um link novo/ }));
    await waitFor(() =>
      expect((screen.getByLabelText("Link da agenda") as HTMLInputElement).value).toContain(
        "ics=2222",
      ),
    );
  });
});
