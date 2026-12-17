// Visualizador de PDF: recolher o painel da direita e ocultar as marcações para ver a prancha
// inteira; a escolha fica no aparelho. O PDF fica "carregando" (pdf.js não roda no teste).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/projetos/pdf/usePdf", () => ({
  usePdf: () => ({ fase: "carregando", etapa: "baixando", progresso: 0 }),
}));
const { VisualizadorPdf } = await import("@/components/projetos/pdf/VisualizadorPdf");

const marcacao = {
  id: "m1",
  pagina: 1,
  tipo: "nuvem",
  pontos: [
    [0, 0],
    [10, 10],
  ] as [number, number][],
  texto: "",
  cor: "#702B32",
  autor_id: null,
  created_at: "2026-12-17T10:00:00Z",
};
const abrir = () =>
  render(
    <VisualizadorPdf
      url="https://x/a.pdf"
      titulo="ARQ-001 · R00"
      marcacoes={[marcacao] as never}
      lateral={<p>Lista de marcações e revisões</p>}
    />,
  );

// armazenamento do aparelho simulado (o localStorage do Node no teste vem vazio)
function armazenamento() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("ver a prancha inteira", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", armazenamento());
  });

  it("recolhe e mostra o painel; a escolha fica guardada", () => {
    const { unmount } = abrir();
    expect(screen.getByText("Lista de marcações e revisões")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recolher o painel" }));
    expect(screen.queryByText("Lista de marcações e revisões")).toBeNull();
    expect(localStorage.getItem("checkobra:pdf-painel")).toBe("0");
    unmount();
    abrir(); // outro documento: continua recolhido
    expect(screen.queryByText("Lista de marcações e revisões")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar o painel" }));
    expect(screen.getByText("Lista de marcações e revisões")).toBeInTheDocument();
  });

  it("oculta as marcações com aviso para mostrar de novo", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar marcações" }));
    expect(localStorage.getItem("checkobra:pdf-marcacoes")).toBe("0");
    const aviso = screen.getByRole("button", { name: /1 marcação oculta/ });
    fireEvent.click(aviso);
    expect(screen.getByRole("button", { name: "Ocultar marcações" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /marcação oculta/ })).toBeNull();
  });
});
