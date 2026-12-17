// Escolher a pasta (disciplina) para onde vão os documentos: no celular e no teclado, onde arrastar
// não funciona. Também cria uma pasta nova e já move para ela.
import { useState } from "react";
import { Folder, FolderPlus } from "lucide-react";
import { validarNomePasta } from "@/lib/projetos";
import type { DisciplinaRow } from "@/lib/projetos-store";

export function MoverParaPasta({
  titulo,
  disciplinas,
  atual,
  onMover,
  onCriarPasta,
  onCancelar,
}: {
  titulo: string;
  disciplinas: DisciplinaRow[];
  atual: string | null | undefined; // pasta de hoje (um documento só); undefined = vários
  onMover: (disciplinaId: string | null, nomeDaPasta?: string) => Promise<void>;
  onCriarPasta: (nome: string) => Promise<DisciplinaRow>;
  onCancelar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [nome, setNome] = useState("");

  const fazer = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover.");
      setOcupado(false);
    }
  };
  const criarEMover = () => {
    const problema = validarNomePasta(nome, disciplinas);
    if (problema) return setErro(problema);
    void fazer(async () => {
      const d = await onCriarPasta(nome);
      await onMover(d.id, d.nome);
    });
  };

  const opcoes: { id: string | null; nome: string; cor: string }[] = [
    ...disciplinas.map((d) => ({ id: d.id, nome: d.nome, cor: d.cor })),
    { id: null, nome: "Sem disciplina", cor: "var(--obra-neutro)" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onCancelar()}
    >
      <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <h2 className="break-words font-extrabold text-obra-grafite">{titulo}</h2>
        <ul className="space-y-1">
          {opcoes.map((o) => {
            const aqui = atual !== undefined && (atual ?? null) === o.id;
            return (
              <li key={o.id ?? "sem"}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-obra-borda px-3 text-left font-bold text-obra-texto hover:bg-obra-fundo disabled:opacity-50"
                  disabled={ocupado || aqui}
                  onClick={() => void fazer(() => onMover(o.id))}
                >
                  <Folder className="h-5 w-5 shrink-0" style={{ color: o.cor }} aria-hidden />
                  <span className="min-w-0 flex-1 break-words">{o.nome}</span>
                  {aqui && (
                    <span className="text-xs font-semibold text-obra-texto-suave">atual</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <label className="obra-label text-sm">
            Ou crie uma pasta nova
            <input
              className="obra-input mt-1"
              value={nome}
              maxLength={80}
              placeholder="Ex.: Arquitetura"
              disabled={ocupado}
              onChange={(e) => {
                setNome(e.target.value);
                setErro("");
              }}
              onKeyDown={(e) => e.key === "Enter" && criarEMover()}
            />
          </label>
          <button
            type="button"
            className="obra-btn-claro min-h-11 w-full text-sm"
            disabled={ocupado || !nome.trim()}
            onClick={criarEMover}
          >
            <FolderPlus className="h-5 w-5" aria-hidden /> Criar e mover
          </button>
        </div>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="obra-btn-claro min-h-12 w-full"
          disabled={ocupado}
          onClick={onCancelar}
        >
          {ocupado ? "Movendo…" : "Cancelar"}
        </button>
      </div>
    </div>
  );
}
