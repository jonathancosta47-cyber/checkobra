import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { definirAtividadesDoModelo, lerAtividadesDoModelo } from "@/lib/configuracoes-store";
import {
  atividadesDaFrente,
  FRENTES,
  rotuloAtividade,
  type Frente,
} from "@/lib/sequenciamento-padrao";

// Liga o modelo de FVS às atividades do sequenciamento executivo: nas tarefas dessas atividades
// o Last Planner recomenda este modelo ao abrir a FVS.
export function AtividadesDoModelo({
  modeloId,
  editavel,
}: {
  modeloId: string;
  editavel: boolean;
}) {
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [frente, setFrente] = useState<Frente>("apartamento");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mudou, setMudou] = useState(false);

  useEffect(() => {
    lerAtividadesDoModelo(modeloId)
      .then(setCodigos)
      .catch(() => setCodigos([]));
  }, [modeloId]);

  if (!codigos) return null;
  const sel = new Set(codigos);
  const alternar = (c: string) => {
    setCodigos(sel.has(c) ? codigos.filter((x) => x !== c) : [...codigos, c]);
    setMudou(true);
    setMsg(null);
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Atividades do sequenciamento">
      <div>
        <h3 className="text-base font-extrabold text-obra-grafite">Atividades do sequenciamento</h3>
        <p className="text-xs text-obra-suave">
          Nas tarefas destas atividades, o Last Planner recomenda este modelo ao abrir a FVS.
        </p>
      </div>
      {codigos.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {codigos.map((c) => (
            <li
              key={c}
              className="rounded-full bg-obra-ok-fundo px-2.5 py-1 text-xs font-bold text-obra-ok"
            >
              {rotuloAtividade(c)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-obra-suave">Nenhuma atividade ligada.</p>
      )}
      {editavel && (
        <>
          <label className="block">
            <span className="obra-label">Frente</span>
            <select
              className="field w-full"
              value={frente}
              onChange={(e) => setFrente(e.target.value as Frente)}
            >
              {FRENTES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <ul className="max-h-72 space-y-1 overflow-auto">
            {atividadesDaFrente(frente).map((a) => {
              const on = sel.has(a.codigo);
              return (
                <li key={a.codigo}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => alternar(a.codigo)}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left text-sm ${on ? "border-obra-laranja bg-obra-bege/60" : "border-obra-borda"}`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${on ? "border-obra-laranja-forte bg-obra-laranja-forte text-white" : "border-obra-borda-campo"}`}
                    >
                      {on && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
                    </span>
                    <span className="font-semibold text-obra-grafite">{a.nome}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {msg && (
            <p
              role={msg.tipo === "erro" ? "alert" : "status"}
              className={
                msg.tipo === "erro" ? "obra-alerta-erro" : "text-sm font-bold text-obra-ok"
              }
            >
              {msg.texto}
            </p>
          )}
          <button
            type="button"
            className="obra-btn w-full"
            disabled={!mudou || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const ok = await definirAtividadesDoModelo(modeloId, codigos);
                setMsg(
                  ok
                    ? { tipo: "ok", texto: "Atividades salvas." }
                    : { tipo: "erro", texto: "Sem permissão para alterar este modelo." },
                );
                if (ok) setMudou(false);
              } catch {
                setMsg({ tipo: "erro", texto: "Não foi possível salvar as atividades." });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Salvando…" : "Salvar atividades"}
          </button>
        </>
      )}
    </section>
  );
}
