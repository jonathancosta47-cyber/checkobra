// Peças do painel master: confirmação com motivo e título de seção.
import { useState, type ReactNode } from "react";

export function Secao({
  titulo,
  children,
  acao,
}: {
  titulo: string;
  children: ReactNode;
  acao?: ReactNode;
}) {
  return (
    <section className="obra-card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-extrabold text-obra-grafite">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

// Confirmação de ação sensível (suspender, cancelar…) com motivo obrigatório.
export function Confirmar({
  titulo,
  texto,
  rotulo,
  perigo,
  onConfirmar,
  onCancelar,
}: {
  titulo: string;
  texto: string;
  rotulo: string;
  perigo?: boolean;
  onConfirmar: (motivo: string) => Promise<void>;
  onCancelar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <h2 className="font-extrabold text-obra-grafite">{titulo}</h2>
        <p className="text-sm text-obra-suave">{texto}</p>
        <label className="obra-label">
          Motivo
          <textarea
            className="obra-input mt-1 min-h-16"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            autoFocus
          />
        </label>
        {erro && <p className="obra-alerta-erro">{erro}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className={`obra-btn flex-1 ${perigo ? "bg-obra-nc text-white" : ""}`}
            disabled={ocupado || !motivo.trim()}
            onClick={async () => {
              setOcupado(true);
              setErro("");
              try {
                await onConfirmar(motivo.trim());
              } catch (e) {
                setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
                setOcupado(false);
              }
            }}
          >
            {ocupado ? "Aguarde…" : rotulo}
          </button>
          <button type="button" className="obra-btn-claro px-4" onClick={onCancelar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
