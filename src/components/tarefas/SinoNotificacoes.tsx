// Sino no cabeçalho: notificações de Agenda e Tarefas dentro do app (contador de não lidas, lista
// com link para o item, marcar como lida). Só aparece com o módulo "tarefas" no plano.
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, X } from "lucide-react";
import { useAssinatura } from "@/components/assinatura-contexto";
import {
  contarNaoLidas,
  listarNotificacoes,
  marcarLidas,
  type NotificacaoRow,
} from "@/lib/tarefas-store";

const quando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

export function SinoNotificacoes() {
  const { liberado, carregando } = useAssinatura();
  const ativo = !carregando && liberado("tarefas");
  const navigate = useNavigate();
  const [n, setN] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<NotificacaoRow[] | null>(null);
  const botao = useRef<HTMLButtonElement>(null);

  const contar = useCallback(() => {
    if (!ativo) return;
    void contarNaoLidas()
      .then(setN)
      .catch(() => undefined);
  }, [ativo]);
  useEffect(() => {
    contar();
    const id = window.setInterval(contar, 60_000);
    window.addEventListener("focus", contar);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", contar);
    };
  }, [contar]);
  useEffect(() => {
    if (!aberto) return;
    setLista(null);
    void listarNotificacoes()
      .then(setLista)
      .catch(() => setLista([]));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  if (!ativo) return null;

  const abrir = (x: NotificacaoRow) => {
    setAberto(false);
    if (!x.lida_em) {
      void marcarLidas([x.id]).finally(contar);
    }
    if (!x.link) return;
    const u = new URL(x.link, window.location.origin);
    void navigate({ to: u.pathname, search: Object.fromEntries(u.searchParams) as never });
  };

  return (
    <>
      <button
        ref={botao}
        type="button"
        className="obra-icone-btn relative"
        aria-label={n ? `Notificações: ${n} não lidas` : "Notificações"}
        title="Notificações"
        aria-haspopup="dialog"
        onClick={() => setAberto(true)}
      >
        <Bell className="h-5 w-5" aria-hidden />
        {n > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-obra-nc px-1 text-center text-[11px] font-extrabold leading-5 text-white"
            aria-hidden
          >
            {n > 99 ? "99+" : n}
          </span>
        )}
      </button>
      {aberto && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Notificações"
        >
          <button
            type="button"
            className="absolute inset-0 bg-obra-grafite/40"
            aria-label="Fechar"
            onClick={() => setAberto(false)}
          />
          <div className="absolute inset-x-2 top-2 mx-auto max-w-md overflow-hidden rounded-2xl bg-obra-card text-obra-grafite shadow-obra">
            <div className="flex items-center gap-2 border-b border-obra-borda p-3">
              <h2 className="flex-1 font-extrabold">Notificações</h2>
              {n > 0 && (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-bold text-obra-acao"
                  onClick={() =>
                    void marcarLidas("todas").then(() => {
                      setLista(
                        (l) =>
                          l?.map((x) => ({
                            ...x,
                            lida_em: x.lida_em ?? new Date().toISOString(),
                          })) ?? l,
                      );
                      setN(0);
                    })
                  }
                >
                  <CheckCheck className="h-4 w-4" aria-hidden /> Marcar todas
                </button>
              )}
              <button
                type="button"
                className="obra-icone-btn"
                aria-label="Fechar"
                onClick={() => setAberto(false)}
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto">
              {lista === null ? (
                <p className="p-4 text-center text-sm text-obra-suave">Carregando…</p>
              ) : !lista.length ? (
                <p className="p-4 text-center text-sm text-obra-suave">Nenhuma notificação.</p>
              ) : (
                <ul className="divide-y divide-obra-borda">
                  {lista.map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        className={`flex w-full gap-2 p-3 text-left hover:bg-obra-fundo ${x.lida_em ? "" : "bg-obra-destaque-fundo"}`}
                        onClick={() => abrir(x)}
                      >
                        {!x.lida_em && (
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-obra-nc"
                            aria-label="Não lida"
                          />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-bold">{x.titulo}</span>
                          {x.corpo && (
                            <span className="block break-words text-xs text-obra-suave">
                              {x.corpo}
                            </span>
                          )}
                          <span className="block text-[11px] text-obra-suave">
                            {quando(x.created_at)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
