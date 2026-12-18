// Convite de reunião para quem é de fora (sem login), pelo link do e-mail: mostra o compromisso e
// registra a resposta (Vou / Talvez / Não vou). ?r=aceito|talvez|recusado responde com um clique.
// O banco só devolve este convite pelo token (tar_convite_por_token / tar_responder_convite_externo).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, CheckCircle2, Link2, MapPin } from "lucide-react";
import { lerConvite, responderConviteExterno, type ConvitePublico } from "@/lib/tarefas-store";

type Resposta = "aceito" | "talvez" | "recusado";
const ROTULO: Record<Resposta, string> = { aceito: "Vou", talvez: "Talvez", recusado: "Não vou" };

export const Route = createFileRoute("/convite/$token")({
  validateSearch: (s: Record<string, unknown>): { r?: Resposta | undefined } =>
    s["r"] === "aceito" || s["r"] === "talvez" || s["r"] === "recusado" ? { r: s["r"] } : {},
  head: () => ({
    meta: [
      { title: "Convite de reunião" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});

const quando = (c: ConvitePublico) => {
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(new Date(iso));
  const dia = fmt(c.inicio, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  if (c.dia_inteiro) return `${dia} (dia inteiro)`;
  const h = { hour: "2-digit", minute: "2-digit" } as const;
  return `${dia}, ${fmt(c.inicio, h)} às ${fmt(c.fim, h)}`;
};

function Page() {
  const { token } = Route.useParams();
  const { r } = Route.useSearch();
  const [c, setC] = useState<ConvitePublico | null | undefined>(undefined);
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const automatico = useRef(false);

  const responder = async (x: Resposta) => {
    setOcupado(true);
    setErro("");
    try {
      const ok = await responderConviteExterno(token, x);
      if (!ok) throw new Error("Convite não encontrado.");
      setResposta(x);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar a resposta.");
    } finally {
      setOcupado(false);
    }
  };

  useEffect(() => {
    void lerConvite(token).then((x) => {
      setC(x);
      if (x && !x.cancelado && r && !automatico.current) {
        automatico.current = true;
        void responder(r);
      } else if (x && x.resposta !== "pendente") setResposta(x.resposta as Resposta);
    });
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <main className="min-h-dvh bg-obra-fundo px-4 py-8">
      <div className="mx-auto max-w-md space-y-4">
        <div className="rounded-2xl bg-obra-marca p-4 text-obra-sobre-verde shadow-obra">
          <p className="text-sm font-bold text-obra-dourado-claro">
            Convite{c?.empresa ? ` · ${c.empresa}` : ""}
          </p>
          <h1 className="break-words text-xl font-extrabold">{c?.titulo ?? "Reunião"}</h1>
        </div>
        {c === undefined && (
          <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>
        )}
        {c === null && (
          <p className="obra-card p-4 text-center text-obra-grafite">
            Convite não encontrado. O link pode ter sido digitado errado ou o compromisso foi
            excluído.
          </p>
        )}
        {c && (
          <div className="obra-card space-y-3 p-4 text-obra-grafite">
            {c.cancelado && <p className="obra-alerta-erro">Este compromisso foi cancelado.</p>}
            <p className="flex items-start gap-2">
              <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
              <span className="first-letter:uppercase">{quando(c)}</span>
            </p>
            {c.local && (
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-obra-suave" aria-hidden /> {c.local}
              </p>
            )}
            {c.link && (
              <p className="flex items-start gap-2">
                <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                <a
                  href={c.link}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all font-bold text-obra-acao"
                >
                  Entrar na videochamada
                </a>
              </p>
            )}
            <p className="text-sm text-obra-suave">Organizador: {c.organizador || "—"}</p>
            {!c.cancelado && (
              <>
                <p className="font-bold">{c.nome ? `${c.nome}, você vai?` : "Você vai?"}</p>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(ROTULO) as Resposta[]).map((x) => (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={resposta === x}
                      disabled={ocupado}
                      className={`min-h-12 rounded-xl border font-bold ${
                        resposta === x
                          ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                          : "border-obra-borda"
                      }`}
                      onClick={() => void responder(x)}
                    >
                      {ROTULO[x]}
                    </button>
                  ))}
                </div>
                {resposta && (
                  <p
                    role="status"
                    className="flex items-center gap-2 text-sm font-bold text-obra-ok"
                  >
                    <CheckCircle2 className="h-5 w-5" aria-hidden /> Resposta registrada:{" "}
                    {ROTULO[resposta]}. O organizador foi avisado.
                  </p>
                )}
              </>
            )}
            {erro && (
              <p role="alert" className="obra-alerta-erro">
                {erro}
              </p>
            )}
          </div>
        )}
        <p className="text-center text-xs text-obra-suave">CheckObra · Agenda e Tarefas</p>
      </div>
    </main>
  );
}
