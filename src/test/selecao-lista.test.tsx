import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import {
  AreaSelecao,
  BarraSelecao,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao, type Selecao } from "@/lib/selecao";

function Lista({ selecao, onAbrir }: { selecao: Selecao; onAbrir: (id: string) => void }) {
  return (
    <ul>
      {[
        { id: "a", pode: true },
        { id: "b", pode: false },
      ].map((x) => (
        <ItemSelecionavel
          key={x.id}
          selecao={selecao}
          id={x.id}
          rotulo={`Item ${x.id}`}
          podeExcluir={x.pode}
          onExcluir={() => onAbrir(`excluir-${x.id}`)}
        >
          <button type="button" onClick={() => onAbrir(x.id)}>
            Abrir {x.id}
          </button>
        </ItemSelecionavel>
      ))}
    </ul>
  );
}

describe("seleção e exclusão nas listas", () => {
  it("fora do modo seleção: abre o item e só mostra a lixeira para quem pode", () => {
    const { result } = renderHook(() => useSelecao());
    const onAbrir = vi.fn();
    render(<Lista selecao={result.current} onAbrir={onAbrir} />);
    fireEvent.click(screen.getByText("Abrir a"));
    expect(onAbrir).toHaveBeenCalledWith("a");
    expect(screen.getByRole("button", { name: "Excluir Item a" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir Item b" })).toBeNull();
  });

  it("no modo seleção: marca sem abrir, não aninha botões e bloqueia quem não pode", () => {
    const { result, rerender: rerenderHook } = renderHook(() => useSelecao());
    act(() => result.current.iniciar());
    rerenderHook();
    const onAbrir = vi.fn();
    const { rerender, container } = render(<Lista selecao={result.current} onAbrir={onAbrir} />);
    expect(container.querySelector("button button, button a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Item a" }));
    rerenderHook();
    rerender(<Lista selecao={result.current} onAbrir={onAbrir} />);
    expect(result.current.ids.has("a")).toBe(true);
    expect(screen.getByRole("button", { name: "Selecionar Item a" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Selecionar Item b" })).toBeDisabled();
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it("barra: Todos marca só os que a pessoa pode excluir", () => {
    const { result, rerender } = renderHook(() => useSelecao());
    act(() => result.current.iniciar());
    rerender();
    render(<BarraSelecao selecao={result.current} selecionaveis={["a"]} onExcluir={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    rerender();
    expect([...result.current.ids]).toEqual(["a"]);
  });

  it("confirmação avisa quando o banco recusa parte", async () => {
    const onFeito = vi.fn();
    render(
      <ConfirmarExclusao
        titulo="Excluir 2?"
        texto="Fotos vão junto."
        quantidade={2}
        excluir={async () => 1}
        onCancelar={vi.fn()}
        onFeito={onFeito}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Excluir 2/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 item não foi excluído");
    expect(onFeito).not.toHaveBeenCalled();
  });
});

// Lista completa como nas telas: área do laço, barra e itens (c não pode ser excluído).
function Tela({ onAbrir = vi.fn() }: { onAbrir?: (id: string) => void }) {
  const selecao = useSelecao();
  const itens = [
    { id: "a", pode: true },
    { id: "b", pode: true },
    { id: "c", pode: false },
    { id: "d", pode: true },
  ];
  const selecionaveis = itens.filter((x) => x.pode).map((x) => x.id);
  return (
    <>
      <BarraSelecao selecao={selecao} selecionaveis={selecionaveis} onExcluir={vi.fn()} />
      {!selecao.ativo && (
        <button type="button" onClick={selecao.iniciar}>
          Selecionar
        </button>
      )}
      <AreaSelecao selecao={selecao} habilitado>
        <ul>
          {itens.map((x) => (
            <ItemSelecionavel
              key={x.id}
              selecao={selecao}
              id={x.id}
              rotulo={`Item ${x.id}`}
              podeExcluir={x.pode}
              onExcluir={vi.fn()}
            >
              <a href="#" onClick={() => onAbrir(x.id)}>
                Abrir {x.id}
              </a>
            </ItemSelecionavel>
          ))}
        </ul>
      </AreaSelecao>
    </>
  );
}
const item = (id: string) => screen.getByRole("button", { name: `Selecionar Item ${id}` });

describe("selecionar vários de uma vez (todas as listas)", () => {
  it("Shift + clique marca o intervalo e pula quem não pode", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    fireEvent.click(item("a"));
    fireEvent.click(item("d"), { shiftKey: true });
    expect(screen.getByText("3 selecionados")).toBeInTheDocument(); // a, b, d (c bloqueado)
    expect(item("c")).toHaveAttribute("aria-pressed", "false");
  });

  it("Ctrl+A marca todos os que pode; Esc sai", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByText("3 selecionados")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("3 selecionados")).toBeNull();
    expect(screen.getByRole("button", { name: "Selecionar" })).toBeInTheDocument();
  });

  it("toque longo abre a seleção com o item marcado, sem abrir o item", () => {
    const onAbrir = vi.fn();
    render(<Tela onAbrir={onAbrir} />);
    const li = screen.getByText("Abrir b").closest("li")!;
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
    fireEvent.click(item("b")); // o clique do mesmo toque
    expect(item("b")).toHaveAttribute("aria-pressed", "true");
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it("toque que arrasta (rolar a tela) não abre a seleção", () => {
    render(<Tela />);
    const li = screen.getByText("Abrir b").closest("li")!;
    vi.useFakeTimers();
    try {
      const dedo = (tipo: string, y: number) => {
        const e = new MouseEvent(tipo, { bubbles: true, clientX: 5, clientY: y });
        Object.defineProperty(e, "pointerType", { value: "touch" });
        return e;
      };
      act(() => {
        li.dispatchEvent(dedo("pointerdown", 5));
        li.dispatchEvent(dedo("pointermove", 60)); // o dedo desceu: é rolagem
      });
      act(() => {
        vi.advanceTimersByTime(600);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByRole("button", { name: "Selecionar" })).toBeInTheDocument();
  });

  it("laço do mouse marca os itens que o retângulo toca e abre a seleção", () => {
    const { container } = render(<Tela />);
    const itens = [...container.querySelectorAll("li")];
    itens.forEach((el, i) =>
      vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: i * 100,
        right: 100,
        bottom: i * 100 + 50,
        width: 100,
        height: 50,
        x: 0,
        y: i * 100,
        toJSON: () => ({}),
      } as DOMRect),
    );
    const ev = (tipo: string, x: number, y: number) => {
      const e = new MouseEvent(tipo, { bubbles: true, clientX: x, clientY: y, button: 0 });
      Object.defineProperty(e, "pointerType", { value: "mouse" });
      return e;
    };
    const area = container.querySelector("[data-sel-area]")!;
    act(() => {
      area.dispatchEvent(ev("pointerdown", 150, 20));
      window.dispatchEvent(ev("pointermove", 50, 220)); // a, b, c (c não pode)
      window.dispatchEvent(ev("pointerup", 50, 220));
    });
    expect(screen.getByText("2 selecionados")).toBeInTheDocument();
    expect(item("a")).toHaveAttribute("aria-pressed", "true");
    expect(item("b")).toHaveAttribute("aria-pressed", "true");
    expect(item("d")).toHaveAttribute("aria-pressed", "false");
  });
});
