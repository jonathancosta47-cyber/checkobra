// Preferências de Agenda e Tarefas: quais avisos chegam por e-mail (no app chegam sempre), resumo
// diário (sim/não e horário) e o link privado da agenda (.ics) para assinar no Google/Outlook.
import { useEffect, useState } from "react";
import { Copy, RefreshCw, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { lerPreferencias, linkIcs, novoLinkIcs, salvarPreferencias } from "@/lib/tarefas-store";

const TIPOS: { v: string; l: string }[] = [
  { v: "atribuida", l: "Tarefa atribuída a mim" },
  { v: "atribuida_equipe", l: "Tarefa para a minha equipe" },
  { v: "prazo_amanha", l: "Prazo amanhã" },
  { v: "atrasada", l: "Tarefa atrasada" },
  { v: "mencao", l: "Menção (@) em comentário" },
  { v: "prazo_alterado", l: "Mudança de prazo" },
  { v: "responsavel_alterado", l: "Mudança de responsável" },
  { v: "concluida", l: "Tarefa que pedi foi concluída" },
  { v: "convite", l: "Convite de reunião" },
  { v: "evento_alterado", l: "Reunião remarcada" },
  { v: "evento_cancelado", l: "Reunião cancelada" },
  { v: "lembrete", l: "Lembrete antes do compromisso" },
  { v: "ata_revisao", l: "Ata para revisar" },
  { v: "ata_aprovada", l: "Ata aprovada" },
];

export function PreferenciasTarefas({ onFechar }: { onFechar: () => void }) {
  const perfil = usePerfil();
  const [emails, setEmails] = useState<string[] | null>(null);
  const [resumo, setResumo] = useState(false);
  const [hora, setHora] = useState(7);
  const [token, setToken] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    void lerPreferencias()
      .then((p) => {
        setEmails(p?.emails ?? TIPOS.map((t) => t.v));
        setResumo(p?.resumo_diario ?? false);
        setHora(p?.resumo_hora ?? 7);
        setToken(p?.ics_token ?? "");
      })
      .catch(() => setEmails(TIPOS.map((t) => t.v)));
  }, []);

  const salvar = async () => {
    if (!emails) return;
    setOcupado(true);
    setErro("");
    try {
      await salvarPreferencias(perfil.id, { emails, resumo_diario: resumo, resumo_hora: hora });
      if (!token) setToken((await lerPreferencias())?.ics_token ?? "");
      setAviso("Preferências salvas.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  const gerarLink = async () => {
    if (
      token &&
      !window.confirm(
        "Gerar um link novo? O link antigo para de funcionar nas agendas onde foi assinado.",
      )
    )
      return;
    try {
      setToken(await novoLinkIcs(perfil.id));
      setAviso("Link novo gerado.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o link.");
    }
  };
  const url = token ? linkIcs(token) : "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Preferências de Agenda e Tarefas"
      onKeyDown={(e) => e.key === "Escape" && onFechar()}
    >
      <div className="max-h-[94vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Preferências</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {emails === null ? (
          <p className="text-sm text-obra-suave">Carregando…</p>
        ) : (
          <>
            <fieldset>
              <legend className="font-extrabold text-obra-grafite">Receber por e-mail</legend>
              <p className="text-xs text-obra-suave">
                Os avisos sempre aparecem no sino; aqui você escolhe quais também chegam por e-mail.
              </p>
              <ul className="mt-2 space-y-1">
                {TIPOS.map((t) => (
                  <li key={t.v}>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={emails.includes(t.v)}
                        onChange={(e) =>
                          setEmails(
                            e.target.checked ? [...emails, t.v] : emails.filter((x) => x !== t.v),
                          )
                        }
                      />
                      {t.l}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <fieldset className="space-y-2 rounded-2xl bg-obra-fundo p-3">
              <label className="flex min-h-11 items-center gap-2 font-bold text-obra-grafite">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={resumo}
                  onChange={(e) => setResumo(e.target.checked)}
                />
                Resumo diário por e-mail
              </label>
              <p className="text-xs text-obra-suave">
                Compromissos do dia, tarefas que vencem hoje e atrasadas. Dia sem nada não manda.
              </p>
              <label className="obra-label text-sm">
                Horário
                <select
                  className="obra-input mt-1"
                  value={hora}
                  disabled={!resumo}
                  onChange={(e) => setHora(Number(e.target.value))}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
            <button
              type="button"
              className="obra-btn min-h-12 w-full"
              disabled={ocupado}
              onClick={() => void salvar()}
            >
              {ocupado ? "Salvando…" : "Salvar preferências"}
            </button>
            <section className="space-y-2 border-t border-obra-borda pt-3">
              <h3 className="font-extrabold text-obra-grafite">
                Minha agenda no Google ou Outlook
              </h3>
              <p className="text-xs text-obra-suave">
                Copie o link e, no Google Agenda, use “Outras agendas › Do URL” (no Outlook,
                “Adicionar agenda › Da internet”). Só leitura; atualiza sozinho de tempos em tempos.
                Quem tiver o link vê seus compromissos: não compartilhe.
              </p>
              {url ? (
                <div className="flex gap-2">
                  <input
                    className="obra-input text-xs"
                    readOnly
                    value={url}
                    aria-label="Link da agenda"
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3"
                    aria-label="Copiar o link"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(url)
                        .then(() => setAviso("Link copiado."))
                        .catch(() => setErro("Não foi possível copiar."))
                    }
                  >
                    <Copy className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              ) : (
                <p className="text-sm text-obra-suave">Salve as preferências ou gere o link.</p>
              )}
              <button
                type="button"
                className="obra-btn-claro min-h-11 w-full text-sm"
                onClick={() => void gerarLink()}
              >
                <RefreshCw className="h-4 w-4" aria-hidden />{" "}
                {token ? "Gerar um link novo (revoga o antigo)" : "Gerar o link"}
              </button>
            </section>
          </>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className="obra-aviso">
            {aviso}
          </p>
        )}
      </div>
    </div>
  );
}
