// Confirmação para excluir PDFs de projeto: escolhe o que sai (só a revisão vigente ou o documento
// inteiro) e avisa o que acontece com marcações e apontamentos.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { apagarRevisoes, type RevisaoRow } from "@/lib/projetos-store";

export interface OpcaoExclusao {
  rotulo: string;
  detalhe?: string | undefined;
  revisoes: RevisaoRow[];
}

export function ExcluirDocumentos({
  titulo,
  opcoes,
  onCancelar,
  onFeito,
}: {
  titulo: string;
  opcoes: OpcaoExclusao[]; // a primeira vem marcada
  onCancelar: () => void;
  onFeito: () => void;
}) {
  const [escolha, setEscolha] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const alvo = opcoes[escolha] ?? opcoes[0];
  const n = alvo?.revisoes.length ?? 0;

  const excluir = async () => {
    if (!alvo) return;
    setOcupado(true);
    setErro("");
    try {
      await apagarRevisoes(alvo.revisoes);
      onFeito();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível excluir.");
      setOcupado(false);
    }
  };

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
        {opcoes.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="sr-only">O que excluir</legend>
            {opcoes.map((o, i) => (
              <label
                key={o.rotulo}
                className={`flex cursor-pointer gap-3 rounded-2xl border p-3 ${
                  i === escolha ? "border-obra-nc bg-obra-destaque-fundo" : "border-obra-borda"
                }`}
              >
                <input
                  type="radio"
                  name="excluir"
                  className="mt-1 h-5 w-5 shrink-0"
                  checked={i === escolha}
                  disabled={ocupado}
                  onChange={() => setEscolha(i)}
                />
                <span className="min-w-0">
                  <span className="block font-bold text-obra-texto">{o.rotulo}</span>
                  {o.detalhe && (
                    <span className="block break-words text-sm text-obra-texto-suave">
                      {o.detalhe}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {opcoes.length === 1 && alvo?.detalhe && (
          <p className="break-words text-sm text-obra-texto">{alvo.detalhe}</p>
        )}
        <p className="text-sm text-obra-texto-suave">
          As marcações desses PDFs são apagadas junto. Os apontamentos continuam, sem o vínculo com
          o PDF. Não dá para desfazer.
        </p>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className="obra-btn min-h-12 flex-1 bg-obra-nc text-white"
            disabled={ocupado || !n}
            onClick={() => void excluir()}
            autoFocus
          >
            <Trash2 className="h-5 w-5" aria-hidden />
            {ocupado ? "Excluindo…" : `Excluir ${n} ${n === 1 ? "arquivo" : "arquivos"}`}
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-12 px-4"
            disabled={ocupado}
            onClick={onCancelar}
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
