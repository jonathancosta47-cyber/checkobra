import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, X } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { alterarCausa, criarCausas, listarCausas, renomearCausa } from "@/lib/reuniao-store";
import { causasPadrao, problemaDaCausa, type CausaCadastro } from "@/lib/reuniao-semanal";

export const Route = createFileRoute("/configuracoes/causas")({
  head: () => ({ meta: [{ title: "Causas de atraso — Configurações — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro cadastram as causas de atraso.">
          <Causas />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function Causas() {
  const [lista, setLista] = useState<CausaCadastro[] | null>(null);
  const [nova, setNova] = useState("");
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(
    () =>
      listarCausas()
        .then(setLista)
        .catch(() => setMsg({ tipo: "erro", texto: "Não foi possível carregar as causas." })),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const executar = async (fn: () => Promise<void>, ok?: string) => {
    setOcupado(true);
    setMsg(null);
    try {
      await fn();
      await carregar();
      if (ok) setMsg({ tipo: "ok", texto: ok });
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível salvar. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };

  if (!lista)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        {msg?.texto ?? "Carregando…"}
      </p>
    );

  const nomes = lista.map((c) => c.nome);
  const personalizada = lista.length > 0;
  const adicionar = () => {
    const p = problemaDaCausa(nova, personalizada ? nomes : causasPadrao());
    if (p) return setMsg({ tipo: "erro", texto: p });
    void executar(async () => {
      // a primeira causa própria grava também a lista padrão, para a empresa editar tudo
      if (!personalizada) await criarCausas(causasPadrao());
      await criarCausas(
        [nova],
        (personalizada ? Math.max(0, ...lista.map((c) => c.ordem)) : causasPadrao().length) + 1,
      );
      setNova("");
    }, "Causa incluída.");
  };
  const ordenada = [...lista].sort(
    (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const mover = (k: number, d: -1 | 1) => {
    const a = ordenada[k]!;
    const b = ordenada[k + d]!;
    void executar(async () => {
      await alterarCausa(a.id, { ordem: b.ordem === a.ordem ? a.ordem + d : b.ordem });
      await alterarCausa(b.id, { ordem: a.ordem });
    });
  };

  return (
    <>
      <section className="obra-card space-y-3 p-4" aria-label="Causas de atraso">
        <h2 className="font-extrabold text-obra-grafite">Causas de não cumprimento</h2>
        <p className="text-sm text-obra-suave">
          São as opções da reunião semanal e da tela da tarefa, e agrupam o gráfico de causas do
          painel. Renomear atualiza as tarefas que já usam a causa; desativar tira da lista sem
          mexer nas tarefas antigas.
        </p>
        {!personalizada && (
          <div className="space-y-2 rounded-2xl bg-obra-bege p-3">
            <p className="text-sm text-obra-grafite">Sua empresa usa a lista padrão:</p>
            <p className="text-sm text-obra-suave">{causasPadrao().join(" · ")}</p>
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              disabled={ocupado}
              onClick={() =>
                void executar(() => criarCausas(causasPadrao()), "Lista pronta para editar.")
              }
            >
              Personalizar a lista
            </button>
          </div>
        )}
        {personalizada && (
          <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
            {ordenada.map((c, k) => (
              <li key={c.id} className="flex items-center gap-1 p-2 pl-3">
                {editando?.id === c.id ? (
                  <>
                    <input
                      className="obra-input min-w-0 flex-1"
                      aria-label="Novo nome da causa"
                      value={editando.nome}
                      autoFocus
                      onChange={(e) => setEditando({ id: c.id, nome: e.target.value })}
                    />
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label="Salvar nome"
                      disabled={ocupado}
                      onClick={() => {
                        const p = problemaDaCausa(editando.nome, nomes, c.nome);
                        if (p) return setMsg({ tipo: "erro", texto: p });
                        void executar(async () => {
                          await renomearCausa(c.id, editando.nome);
                          setEditando(null);
                        }, "Causa renomeada; as tarefas foram atualizadas.");
                      }}
                    >
                      <Check className="h-5 w-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label="Cancelar"
                      onClick={() => setEditando(null)}
                    >
                      <X className="h-5 w-5" aria-hidden />
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      className={`min-w-0 flex-1 ${c.ativo ? "font-bold text-obra-grafite" : "text-obra-suave line-through"}`}
                    >
                      {c.nome}
                    </span>
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label={`Subir ${c.nome}`}
                      disabled={ocupado || k === 0}
                      onClick={() => mover(k, -1)}
                    >
                      <ArrowUp className="h-5 w-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label={`Descer ${c.nome}`}
                      disabled={ocupado || k === ordenada.length - 1}
                      onClick={() => mover(k, 1)}
                    >
                      <ArrowDown className="h-5 w-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label={`Renomear ${c.nome}`}
                      onClick={() => setEditando({ id: c.id, nome: c.nome })}
                    >
                      <Pencil className="h-5 w-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3 text-xs"
                      disabled={ocupado}
                      onClick={() => void executar(() => alterarCausa(c.id, { ativo: !c.ativo }))}
                    >
                      {c.ativo ? "Desativar" : "Ativar"}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <input
            className="obra-input min-w-0 flex-1"
            placeholder="Nova causa (ex.: Falta de frente liberada)"
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && adicionar()}
          />
          <button
            type="button"
            className="obra-btn px-4"
            disabled={ocupado}
            onClick={adicionar}
            aria-label="Incluir causa"
          >
            <Plus className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </section>
      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "obra-aviso"}
        >
          {msg.texto}
        </p>
      )}
    </>
  );
}
