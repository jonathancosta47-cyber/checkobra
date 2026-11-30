import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MODELO_ORCAMENTO_CSV } from "@/lib/importar-orcamento";

// Tela de importação de planilha orçamentária de ponta a ponta, sem banco.
const criarOrcamento = vi.fn();
const criarItens = vi.fn();
const registrarImportacao = vi.fn(async () => "imp-1");

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (o: object) => o,
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/AcessoConfig", () => ({
  SoGerencia: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/EmpreendimentoContext", () => {
  const emp = { id: "e", nome: "Residencial Exemplo", endereco: "", status: "", foto_path: null };
  return { useEmpreendimentos: () => ({ lista: [emp], atual: emp }) };
});
vi.mock("@/lib/sinapi-store", () => ({
  listarReferencias: async () => [
    { id: "ref", mes_referencia: "2026-01-01", uf: "SP", desonerado: false },
  ],
}));
vi.mock("@/lib/importacao-store", () => ({
  registrarImportacao: (...a: unknown[]) => registrarImportacao(...(a as [])),
}));
vi.mock("@/lib/orcamento-store", () => ({
  // o SINAPI tem a alvenaria por 75,89 (igual) e a argamassa por 500,00 (diferente)
  baseSinapiDosCodigos: async () =>
    new Map([
      ["103324", { custo: 75.89, descricao: "ALVENARIA", unidade: "M2" }],
      ["87292", { custo: 500, descricao: "ARGAMASSA", unidade: "M3" }],
    ]),
  criarOrcamento: (...a: unknown[]) => criarOrcamento(...a),
  criarItens: (...a: unknown[]) => criarItens(...a),
}));

beforeAll(() => {
  if (!("arrayBuffer" in File.prototype))
    Object.defineProperty(File.prototype, "arrayBuffer", {
      value(this: File) {
        return new Promise<ArrayBuffer>((ok) => {
          const r = new FileReader();
          r.onload = () => ok(r.result as ArrayBuffer);
          r.readAsArrayBuffer(this);
        });
      },
    });
  if (!globalThis.crypto?.randomUUID)
    Object.defineProperty(globalThis, "crypto", {
      value: { randomUUID: () => Math.random().toString(36).slice(2) },
    });
});

describe("tela de importação de planilha orçamentária", () => {
  it("modelo → colunas → prévia com conferência e divergência → orçamento novo", async () => {
    criarOrcamento.mockResolvedValue({ id: "orc1" });
    criarItens.mockResolvedValue(undefined);
    const { Route } = await import("@/routes/configuracoes.importacoes.orcamento");
    const Tela = (Route as unknown as { component: () => ReactNode }).component;
    const { container } = render(<Tela />);

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await waitFor(() => expect(input.disabled).toBe(false));
    fireEvent.change(input, {
      target: { files: [new File([MODELO_ORCAMENTO_CSV], "orcamento.csv", { type: "text/csv" })] },
    });
    await screen.findByText("orcamento.csv");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    await screen.findByText(/Cabeçalho encontrado na linha/);
    expect(
      (screen.getByLabelText(/^Preço com BDI/) as HTMLSelectElement).selectedOptions[0]!
        .textContent,
    ).toBe("Preço com BDI");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // com o custo da planilha os totais batem
    await screen.findByText("Os totais batem.");
    expect(screen.getByText(/1 custo diferente do SINAPI/)).toBeTruthy();
    // usar o SINAPI em todos muda o total (480,12 → 500,00 na argamassa)
    fireEvent.click(screen.getByRole("button", { name: "Usar o SINAPI em todos" }));
    await screen.findByText(/Diferença de/);
    fireEvent.click(screen.getByRole("button", { name: "Manter a planilha em todos" }));
    await screen.findByText("Os totais batem.");

    fireEvent.click(screen.getByRole("button", { name: "Importar como orçamento novo" }));
    await screen.findByText("Orçamento importado (rascunho)");
    // a importação entra no Histórico, ligada ao orçamento criado
    expect(registrarImportacao).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "orcamento",
        formato: "csv",
        totais: expect.objectContaining({ linhas: 5 }),
      }),
    );
    expect(criarOrcamento).toHaveBeenCalledWith({
      empreendimentoId: "e",
      nome: "orcamento",
      referenciaId: "ref",
      bdi: 25,
    });
    const itens = criarItens.mock.calls[0]![1] as {
      numero: string;
      pai_id: string | null;
      id: string;
      custo_unitario: number;
    }[];
    expect(itens.map((i) => i.numero)).toEqual(["1", "1.1", "1.2", "2", "2.1"]);
    expect(itens[1]!.pai_id).toBe(itens[0]!.id);
    expect(itens[4]!.custo_unitario).toBe(480.12);
  });
});
