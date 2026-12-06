// "Enviar para suprimentos": escolhe o responsável (usuários com papel suprimentos) e outros
// destinatários (e-mails livres), mostra a prévia montada pela Edge Function e envia.
import { useEffect, useState } from "react";
import { Mail, X } from "lucide-react";
import { normalizarEmails } from "../../../supabase/functions/_shared/suprimentos-email";
import {
  compradores,
  emailConfigurado,
  enviarEmailDemanda,
  previaEmail,
  type Pessoa,
} from "@/lib/suprimentos-store";

export function EnviarEmail({
  demandaId,
  responsavelAtual,
  pessoas,
  onEnviado,
  onFechar,
}: {
  demandaId: string;
  responsavelAtual: string | null;
  pessoas: Pessoa[];
  onEnviado: (responsavel: string | null) => void;
  onFechar: () => void;
}) {
  const lista = compradores(pessoas);
  const [responsavel, setResponsavel] = useState(responsavelAtual ?? lista[0]?.id ?? "");
  const [emails, setEmails] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [config, setConfig] = useState<{ configurado: boolean; mensagem: string } | null>(null);
  const [previa, setPrevia] = useState<{
    assunto: string;
    html: string;
    para: string[];
    copia: string[];
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    emailConfigurado()
      .then(setConfig)
      .catch((e: unknown) =>
        setConfig({ configurado: false, mensagem: e instanceof Error ? e.message : String(e) }),
      );
  }, []);

  const pedido = () => {
    const { validos, invalidos } = normalizarEmails(emails);
    if (invalidos.length) throw new Error(`E-mail inválido: ${invalidos.join(", ")}`);
    return {
      demanda_id: demandaId,
      responsavel_id: responsavel || null,
      emails: validos,
      mensagem,
    };
  };
  const verPrevia = async () => {
    setErro("");
    setOcupado(true);
    try {
      const r = await previaEmail(pedido());
      setPrevia({ ...r.previa, para: r.para, copia: r.copia });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível montar a prévia.");
    } finally {
      setOcupado(false);
    }
  };
  const enviar = async () => {
    setErro("");
    setOcupado(true);
    try {
      const r = await enviarEmailDemanda(pedido());
      setOk(`Enviado para ${[...r.para, ...r.copia].join(", ")}.`);
      onEnviado(responsavel || null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/40 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar para suprimentos"
    >
      <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center gap-2">
          <Mail className="h-5 w-5 text-obra-laranja-texto" aria-hidden />
          <h2 className="flex-1 font-extrabold text-obra-grafite">Enviar para suprimentos</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {config && !config.configurado && (
          <p role="alert" className="obra-alerta-erro mb-3">
            Envio de e-mail não configurado.{" "}
            {config.mensagem.replace(/^Envio de e-mail não configurado[:.]?\s*/i, "")} O responsável
            ainda é gravado na demanda se você tocar em Enviar.
          </p>
        )}
        <div className="space-y-3">
          <label className="obra-label">
            Responsável (comprador)
            <select
              className="obra-input mt-1"
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
            >
              <option value="">— sem responsável —</option>
              {lista.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                  {p.papel === "admin_empresa" ? " (admin)" : ""}
                </option>
              ))}
            </select>
          </label>
          {lista.length === 0 && (
            <p className="text-xs text-obra-suave">
              Nenhum usuário com o papel Suprimentos. O admin define em Configurações › Suprimentos.
            </p>
          )}
          <label className="obra-label">
            Outros destinatários (opcional)
            <input
              className="obra-input mt-1"
              value={emails}
              placeholder="email@empresa.com, outro@empresa.com"
              onChange={(e) => setEmails(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Mensagem (opcional)
            <textarea
              className="obra-input mt-1 min-h-16"
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
            />
          </label>
          {previa && (
            <div className="space-y-1">
              <p className="text-xs text-obra-suave">
                Para: {previa.para.join(", ") || "—"}
                {previa.copia.length ? ` · Cópia: ${previa.copia.join(", ")}` : ""}
              </p>
              <p className="text-sm font-bold text-obra-grafite">{previa.assunto}</p>
              <iframe
                title="Prévia do e-mail"
                sandbox=""
                srcDoc={previa.html}
                className="h-80 w-full rounded-xl border border-obra-borda bg-white"
              />
            </div>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          {ok && (
            <p
              role="status"
              className="rounded-xl bg-obra-ok-fundo p-3 text-sm font-bold text-obra-ok"
            >
              {ok}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn-claro flex-1"
              disabled={ocupado}
              onClick={() => void verPrevia()}
            >
              Ver prévia
            </button>
            <button
              type="button"
              className="obra-btn flex-1"
              disabled={ocupado || !!ok}
              onClick={() => void enviar()}
            >
              {ocupado ? "Aguarde…" : "Enviar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
