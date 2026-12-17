// Aba Documentos de Projetos: pastas por disciplina, arrastar documento entre pastas, PDFs soltos
// numa pasta e "Mover" (celular). As consultas ao banco são simuladas.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { PerfilValor } from "@/components/PerfilContext";
import { TIPO_ARRASTO_DOCS } from "@/lib/projetos";
import type { DisciplinaRow, RevisaoRow } from "@/lib/projetos-store";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const ARQ = "11111111-1111-4111-8111-111111111111";
const REV1 = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a21";
const REV2 = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a22";
const rev = (id: string, revisao: string, data: string): RevisaoRow =>
  ({
    id,
    empresa_id: "e",
    empreendimento_id: "emp",
    disciplina_id: null,
    codigo: "ARQ-001",
    titulo: "Planta baixa",
    revisao,
    data,
    status: "em_elaboracao",
    observacao: "",
    arquivo_path: `e/emp/documentos/${id}.pdf`,
    arquivo_nome: "planta.pdf",
    arquivo_sha256: null,
    tamanho: 1000,
    paginas: 1,
    miniatura_path: null,
    enviado_por: null,
    created_at: `${data}T10:00:00Z`,
    updated_at: `${data}T10:00:00Z`,
  }) as RevisaoRow;
const disc = (id: string, nome: string): DisciplinaRow =>
  ({ id, nome, cor: "#2563eb", ordem: 0 }) as DisciplinaRow;

const mover = vi.fn(async (ids: string[], _disciplina: string | null) => ids.length);
let revs: RevisaoRow[] = [];
vi.mock("@/lib/pdf-projetos-store", () => ({
  enviarPdf: vi.fn(),
  LIMITE_PDF_MB: 200,
  listarDocumentosPdf: vi.fn(async () => revs),
  urlsDasMiniaturas: vi.fn(async () => ({})),
}));
vi.mock("@/lib/projetos-store", () => ({
  criarDisciplina: vi.fn(async (_e: string, d: { nome: string }) => disc(ARQ + "x", d.nome)),
  impressaoDigital: vi.fn(async () => null),
  listarDisciplinas: vi.fn(async () => [disc(ARQ, "Arquitetura")]),
  moverParaDisciplina: (ids: string[], d: string | null) => mover(ids, d),
  apagarRevisoes: vi.fn(),
}));

const { TelaDocumentos } = await import("@/components/projetos/TelaDocumentos");

function abrir(papel = "engenheiro") {
  return render(
    <PerfilValor
      perfil={
        { id: "u", empresaId: "e", papel, nome: "Eng" } as Parameters<
          typeof PerfilValor
        >[0]["perfil"]
      }
    >
      <TelaDocumentos
        emp={{ id: "emp", nome: "Obra" } as Parameters<typeof TelaDocumentos>[0]["emp"]}
      />
    </PerfilValor>,
  );
}
const transferencia = (dados: Record<string, string>, files: File[] = []) => ({
  types: [...Object.keys(dados), ...(files.length ? ["Files"] : [])],
  getData: (t: string) => dados[t] ?? "",
  setData: vi.fn(),
  files,
  dropEffect: "",
  effectAllowed: "",
});

describe("pastas na aba Documentos", () => {
  beforeEach(() => {
    revs = [rev(REV1, "R00", "2026-12-01"), rev(REV2, "R01", "2026-12-10")];
    mover.mockClear();
  });

  it("mostra a pasta vazia da disciplina e o documento sem disciplina", async () => {
    abrir();
    const pasta = await screen.findByRole("region", { name: "Pasta Arquitetura" });
    expect(within(pasta).getByText(/Pasta vazia/)).toBeInTheDocument();
    const sem = screen.getByRole("region", { name: "Pasta Sem disciplina" });
    expect(within(sem).getByText("ARQ-001")).toBeInTheDocument();
  });

  it("arrastar o documento para a pasta muda a disciplina de todas as revisões", async () => {
    abrir();
    const pasta = await screen.findByRole("region", { name: "Pasta Arquitetura" });
    const dt = transferencia({ [TIPO_ARRASTO_DOCS]: JSON.stringify([REV2]) });
    fireEvent.dragOver(pasta, { dataTransfer: dt });
    expect(within(pasta).getByText("Solte aqui")).toBeInTheDocument();
    fireEvent.drop(pasta, { dataTransfer: dt });
    await waitFor(() => expect(mover).toHaveBeenCalledTimes(1));
    expect(new Set(mover.mock.calls[0]![0])).toEqual(new Set([REV1, REV2]));
    expect(mover.mock.calls[0]![1]).toBe(ARQ);
    expect(await screen.findByText("ARQ-001 movido para Arquitetura.")).toBeInTheDocument();
  });

  it("PDF do computador solto na pasta abre o envio com a disciplina dela", async () => {
    abrir();
    const pasta = await screen.findByRole("region", { name: "Pasta Arquitetura" });
    const pdf = new File(["%PDF"], "EST-001_R00.pdf", { type: "application/pdf" });
    fireEvent.drop(pasta, { dataTransfer: transferencia({}, [pdf]) });
    const envio = await screen.findByRole("region", { name: "Enviar PDFs" });
    expect(await within(envio).findByText("EST-001_R00.pdf")).toBeInTheDocument();
    expect(within(envio).getByLabelText("Disciplina para os próximos arquivos")).toHaveValue(ARQ);
  });

  it("botão Mover (celular) leva para a pasta escolhida", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Mover ARQ-001 para outra pasta" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: /Arquitetura/ }));
    await waitFor(() => expect(mover).toHaveBeenCalledWith(expect.any(Array), ARQ));
  });

  it("vários de uma vez: marcar a pasta e arrastar um marcado leva todos", async () => {
    const EST = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a23";
    revs = [...revs, { ...rev(EST, "R00", "2026-12-05"), codigo: "EST-001", titulo: "" }];
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar" }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos de Sem disciplina" }));
    expect(screen.getByText("2 selecionados")).toBeInTheDocument();
    // arrasta o cartão do ARQ-001 (marcado): o pacote leva os dois documentos
    const dados: Record<string, string> = {};
    const inicio = {
      setData: (t: string, v: string) => (dados[t] = v),
      setDragImage: vi.fn(),
      effectAllowed: "",
    };
    const cartao = screen.getByRole("button", { name: /Selecionar ARQ-001/ }).closest("li")!;
    fireEvent.dragStart(cartao, { dataTransfer: inicio });
    expect(inicio.setDragImage).toHaveBeenCalled();
    const pasta = screen.getByRole("region", { name: "Pasta Arquitetura" });
    fireEvent.drop(pasta, { dataTransfer: transferencia(dados) });
    await waitFor(() => expect(mover).toHaveBeenCalledTimes(1));
    expect(new Set(mover.mock.calls[0]![0])).toEqual(new Set([REV1, REV2, EST]));
    expect(await screen.findByText("2 documentos movidos para Arquitetura.")).toBeInTheDocument();
  });

  it("vários de uma vez pelo botão Mover para pasta (celular)", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar" }));
    fireEvent.click(screen.getByRole("button", { name: /Selecionar ARQ-001/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mover para pasta" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: /Arquitetura/ }),
    );
    await waitFor(() => expect(mover).toHaveBeenCalledWith(expect.any(Array), ARQ));
  });

  describe("selecionar vários de uma vez", () => {
    const EST = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a23";
    const HID = "0b9c7a52-1f2e-4c3d-9a8b-7c6d5e4f3a24";
    beforeEach(() => {
      revs = [
        ...revs,
        { ...rev(EST, "R00", "2026-12-05"), codigo: "EST-001", titulo: "" },
        { ...rev(HID, "R00", "2026-12-06"), codigo: "HID-001", titulo: "" },
      ];
    });
    const cartao = (codigo: string) =>
      screen.getByRole("button", { name: new RegExp(`Selecionar ${codigo}`) });

    it("Shift + clique marca o intervalo; Ctrl+A marca todos", async () => {
      abrir();
      fireEvent.click(await screen.findByRole("button", { name: "Selecionar" }));
      fireEvent.click(cartao("ARQ-001"));
      fireEvent.click(cartao("HID-001"), { shiftKey: true });
      expect(screen.getByText("3 selecionados")).toBeInTheDocument();
      expect(cartao("EST-001")).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
      fireEvent.keyDown(window, { key: "a", ctrlKey: true });
      expect(screen.getByText("3 selecionados")).toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByText("3 selecionados")).toBeNull();
    });

    it("toque longo no celular abre a seleção com o documento marcado", async () => {
      abrir();
      const li = (await screen.findByText("EST-001")).closest("li")!;
      vi.useFakeTimers();
      try {
        fireEvent.pointerDown(li, { clientX: 5, clientY: 5 });
        act(() => {
          vi.advanceTimersByTime(600);
        });
        fireEvent.pointerUp(li);
      } finally {
        vi.useRealTimers();
      }
      expect(screen.getByText("1 selecionado")).toBeInTheDocument();
      expect(cartao("EST-001")).toHaveAttribute("aria-pressed", "true");
      // o clique que vem do mesmo toque não desmarca
      fireEvent.click(cartao("EST-001"));
      expect(cartao("EST-001")).toHaveAttribute("aria-pressed", "true");
    });

    it("laço do mouse num espaço vazio marca os cartões que ele toca", async () => {
      const { container } = abrir();
      await screen.findByText("HID-001");
      const caixa = (el: Element, top: number) =>
        vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
          left: 0,
          top,
          right: 100,
          bottom: top + 50,
          width: 100,
          height: 50,
          x: 0,
          y: top,
          toJSON: () => ({}),
        } as DOMRect);
      const itens = [...container.querySelectorAll("[data-doc-id]")];
      itens.forEach((el, i) => caixa(el, i * 100)); // ARQ 0-50, EST 100-150, HID 200-250
      const ev = (tipo: string, x: number, y: number) => {
        const e = new MouseEvent(tipo, { bubbles: true, clientX: x, clientY: y, button: 0 });
        Object.defineProperty(e, "pointerType", { value: "mouse" });
        return e;
      };
      const area = screen.getByRole("region", { name: "Pasta Sem disciplina" });
      act(() => {
        area.dispatchEvent(ev("pointerdown", 150, 20));
        window.dispatchEvent(ev("pointermove", 50, 120));
        window.dispatchEvent(ev("pointerup", 50, 120));
      });
      expect(screen.getByText("2 selecionados")).toBeInTheDocument();
      expect(cartao("ARQ-001")).toHaveAttribute("aria-pressed", "true");
      expect(cartao("EST-001")).toHaveAttribute("aria-pressed", "true");
      expect(cartao("HID-001")).toHaveAttribute("aria-pressed", "false");
    });
  });

  it("quem não gerencia não arrasta nem move", async () => {
    abrir("inspetor");
    const pasta = await screen.findByRole("region", { name: "Pasta Arquitetura" });
    fireEvent.drop(pasta, {
      dataTransfer: transferencia({ [TIPO_ARRASTO_DOCS]: JSON.stringify([REV2]) }),
    });
    expect(screen.queryByRole("button", { name: /Mover ARQ-001/ })).toBeNull();
    expect(mover).not.toHaveBeenCalled();
  });
});
