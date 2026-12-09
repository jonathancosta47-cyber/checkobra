import { describe, expect, it, vi, beforeAll } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { Local } from "@/lib/empreendimentos";

// A tela de importação de ponta a ponta, sem banco: CSV com 300 linhas → colunas → locais →
// atividades → prévia → importar (em lotes) → desfazer.
const importarTarefas = vi.fn();
const desfazerImportacao = vi.fn();
const apagarImportadas = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opcoes: object) => opcoes,
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/AcessoConfig", () => ({
  SoGerencia: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/EmpreendimentoContext", () => {
  const emp = { id: "e", nome: "Residencial Exemplo", endereco: "", status: "", foto_path: null };
  return { useEmpreendimentos: () => ({ lista: [emp], atual: emp }) };
});
const locais: Local[] = [
  { id: "t", empreendimento_id: "e", pai_id: null, tipo: "torre", nome: "Torre A", ordem: 1 },
  ...Array.from({ length: 10 }, (_, i): Local => ({
    id: `p${i + 1}`,
    empreendimento_id: "e",
    pai_id: "t",
    tipo: "pavimento",
    nome: `${i + 1}º pavimento`,
    ordem: i + 1,
  })),
];
vi.mock("@/lib/empreendimentos-store", () => ({ listarLocais: async () => locais }));
vi.mock("@/lib/configuracoes-store", () => ({ listarEmpreiteiros: async () => [] }));
vi.mock("@/lib/importacao-store", () => ({
  importarTarefas: (...a: unknown[]) => importarTarefas(...a),
  desfazerImportacao: (...a: unknown[]) => desfazerImportacao(...a),
  apagarImportadas: (...a: unknown[]) => apagarImportadas(...a),
}));
const revincular = vi.fn();
vi.mock("@/lib/vinculo-store", () => ({
  listarRegras: async () => [],
  caminhos: (ls: { id: string; nome: string }[]) => (id: string) =>
    ls.filter((l) => l.id === id).map((l) => l.nome),
  revincular: (...a: unknown[]) => revincular(...a),
}));

beforeAll(() => {
  // o jsdom não tem File.arrayBuffer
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
});

function csv300() {
  const linhas = ["Etapa;Atividade;Pavimento;Data início;Fim;% concluído"];
  for (let i = 0; i < 299; i++) {
    const pav = (i % 10) + 1;
    linhas.push(
      `Apartamento;${i % 2 ? "Emboço interno" : "Alvenaria"};${pav} PAV;02/03/2026;${i === 5 ? "01/03/2026" : "13/03/2026"};${i % 3 ? 0 : 100}`,
    );
  }
  linhas.push("Apartamento;;Garagem;02/03/2026;13/03/2026;0"); // sem nome e local desconhecido
  return linhas.join("\r\n");
}

describe("tela de importação de cronograma", () => {
  it("passo a passo com 300 linhas, importação em lote e desfazer", async () => {
    importarTarefas.mockImplementation(async (p: { tarefas: unknown[] }) => ({
      importacaoId: "imp1",
      importadas: p.tarefas.length,
      atualizadas: 0,
      porUid: 0,
      porChave: 0,
      foraDoCronograma: 0,
      erro: null,
    }));
    revincular.mockResolvedValue({ total: 298, atualizadas: 0, fundidas: 0, semChave: 0 });
    desfazerImportacao.mockResolvedValue(298);
    const { Route } = await import("@/routes/configuracoes.importacoes.cronograma");
    const Tela = (Route as unknown as { component: () => ReactNode }).component;
    const { container } = render(<Tela />);

    // 1. arquivo
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await waitFor(() => expect(input.disabled).toBe(false));
    const arquivo = new File([csv300()], "cronograma.csv", { type: "text/csv" });
    const inicio = performance.now();
    fireEvent.change(input, { target: { files: [arquivo] } });
    await screen.findByText("cronograma.csv");
    expect(screen.getByText("300 linhas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // 2. colunas sugeridas pelos nomes
    const tarefa = (await screen.findByLabelText(/^Tarefa/)) as HTMLSelectElement;
    expect(tarefa.selectedOptions[0]!.textContent).toBe("Atividade");
    expect(
      (screen.getByLabelText(/^Local/) as HTMLSelectElement).selectedOptions[0]!.textContent,
    ).toBe("Pavimento");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // 3. locais: "5 PAV" casou com "Torre A › 5º pavimento"; "Garagem" não
    await screen.findByText(/1 local não reconhecido/);
    const cinco = screen.getByLabelText(/“5 PAV”/) as HTMLSelectElement;
    expect(cinco.selectedOptions[0]!.textContent).toBe("Torre A › 5º pavimento");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // 4. atividades sugeridas
    await screen.findByText(/2 de 2 tarefas com atividade sugerida/);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // 5. prévia: 300 linhas, 2 com erro (término antes do início e nome vazio)
    await screen.findByText("vão entrar");
    expect(screen.getByText("298")).toBeTruthy();
    expect(performance.now() - inicio).toBeLessThan(3000);
    fireEvent.click(screen.getByRole("button", { name: "Com erro" }));
    expect(await screen.findByText(/Término antes do início — não entra/)).toBeTruthy();
    expect(screen.getByText(/Nome da tarefa vazio — não entra/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Importar 298 tarefas" }));
    await screen.findByText("298 tarefas novas");
    const enviado = importarTarefas.mock.calls[0]![0] as {
      modo: string;
      formato: string;
      total: number;
      tarefas: {
        localId: string | null;
        codigoSequencia: string;
        executado: number;
        concluidaEm: string | null;
        pavimento?: string;
        atividade?: string;
      }[];
    };
    expect(enviado.modo).toBe("atualizar"); // reimportar não duplica nem apaga avanços
    expect(enviado.formato).toBe("csv");
    expect(enviado.total).toBe(300);
    expect(enviado.tarefas[0]).toMatchObject({
      localId: "p1",
      codigoSequencia: "ap.alvenaria",
      executado: 100,
      concluidaEm: "2026-03-13",
      pavimento: "pav:1",
      atividade: "ap.alvenaria",
    });
    expect(revincular).toHaveBeenCalledTimes(1);
    expect(enviado.tarefas[1]).toMatchObject({
      codigoSequencia: "ap.emboco-int",
      executado: 0,
      concluidaEm: null,
    });
    expect(apagarImportadas).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Desfazer esta importação/ }));
    await screen.findByText("Importação desfeita");
    expect(desfazerImportacao).toHaveBeenCalledWith("imp1");
  });

  it("arquivo .mpp explica como exportar para XML", async () => {
    const { Route } = await import("@/routes/configuracoes.importacoes.cronograma");
    const Tela = (Route as unknown as { component: () => ReactNode }).component;
    const { container } = render(<Tela />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await waitFor(() => expect(input.disabled).toBe(false));
    fireEvent.change(input, { target: { files: [new File(["x"], "obra.mpp")] } });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Salvar como.*Formato XML/);
  });
});
