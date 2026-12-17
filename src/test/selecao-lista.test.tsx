import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { BarraSelecao, ConfirmarExclusao, ItemSelecionavel } from "@/components/Selecao";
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
