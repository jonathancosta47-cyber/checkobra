import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  Headset,
  MapPin,
  MessageSquare,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { chamadoPublico, type ChamadoPublico } from "@/lib/assistencia-store";
import { etapasDoCliente, numeroAt, ROTULO_STATUS_AT, type StatusAt } from "@/lib/assistencia";
import { dataBr } from "@/lib/last-planner";

// Acompanhamento do chamado pelo cliente, sem login, pelo link com o token secreto.
export const Route = createFileRoute("/acompanhar/$token")({
  head: () => ({
    meta: [
      { title: "Acompanhar chamado — Assistência Técnica" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});

const dataHora = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

function Page() {
  const { token } = Route.useParams();
  const [c, setC] = useState<ChamadoPublico | null | undefined>(undefined);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    chamadoPublico(token)
      .then(setC)
      .catch(() => setErro(true));
  }, [token]);

  return (
    <div className="min-h-dvh bg-obra-fundo">
      <header className="obra-cabecalho px-4 pb-10 pt-5 text-center">
        <p className="flex items-center justify-center gap-2 text-lg font-extrabold">
          <Headset className="h-5 w-5" aria-hidden /> Assistência Técnica
        </p>
        {c && <p className="text-sm font-semibold opacity-80">{c.empresa}</p>}
      </header>
      <main className="relative z-10 mx-auto -mt-7 w-full max-w-lg space-y-4 px-4 pb-10">
        {erro ? (
          <p role="alert" className="obra-alerta-erro">
            Não foi possível carregar o chamado. Verifique a internet e tente de novo.
          </p>
        ) : c === undefined ? (
          <p role="status" className="obra-card p-5 text-center text-obra-suave">
            Carregando…
          </p>
        ) : c === null ? (
          <div className="obra-card space-y-2 p-6 text-center">
            <p className="font-extrabold text-obra-grafite">Link inválido ou expirado</p>
            <p className="text-sm text-obra-suave">
              Peça um novo link de acompanhamento à equipe de assistência técnica.
            </p>
          </div>
        ) : (
          <Chamado c={c} />
        )}
      </main>
    </div>
  );
}

function Chamado({ c }: { c: ChamadoPublico }) {
  const etapas = etapasDoCliente(c);
  const encerradoSemReparo = c.status === "cancelado" || c.status === "improcedente";
  return (
    <>
      <section className="obra-card space-y-2 p-4">
        <p className="text-xs font-bold text-obra-suave">
          {numeroAt(c.numero)} · aberto em {dataHora(c.aberto_em)}
        </p>
        <p className="text-xl font-extrabold text-obra-grafite">
          {ROTULO_STATUS_AT[c.status as StatusAt]}
        </p>
        <p className="flex items-start gap-1.5 text-sm font-bold text-obra-grafite">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-obra-laranja-texto" aria-hidden />
          {c.empreendimento} · {c.local}
        </p>
        {c.sistema && <p className="text-sm text-obra-grafite">{c.sistema}</p>}
        <p className="whitespace-pre-wrap text-sm text-obra-suave">{c.descricao}</p>
        {c.garantia === "dentro" && c.garantia_ate && (
          <p className="inline-flex items-center gap-1 rounded-full bg-obra-ok-fundo px-3 py-1 text-xs font-bold text-obra-ok">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Dentro da garantia até{" "}
            {dataBr(c.garantia_ate)}
          </p>
        )}
      </section>

      {c.visita_agendada_para && c.status === "visita_agendada" && (
        <section
          className="obra-card flex items-center gap-3 border-2 border-obra-laranja p-4"
          role="status"
        >
          <Clock className="h-6 w-6 shrink-0 text-obra-laranja-texto" aria-hidden />
          <div>
            <p className="text-xs font-bold text-obra-suave">Visita técnica agendada</p>
            <p className="font-extrabold text-obra-grafite">{dataHora(c.visita_agendada_para)}</p>
          </div>
        </section>
      )}

      {encerradoSemReparo ? (
        <section className="obra-card space-y-2 p-4">
          <p className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <XCircle className="h-5 w-5 text-obra-nc" aria-hidden />
            {c.status === "improcedente" ? "Chamado não procedente" : "Chamado cancelado"}
          </p>
          {c.justificativa && (
            <p className="whitespace-pre-wrap text-sm text-obra-grafite">{c.justificativa}</p>
          )}
        </section>
      ) : (
        <section className="obra-card p-4" aria-labelledby="t-etapas">
          <h2 id="t-etapas" className="mb-3 font-extrabold text-obra-grafite">
            Andamento
          </h2>
          <ol className="space-y-3">
            {etapas.map((e) => (
              <li key={e.rotulo} className="flex items-start gap-3">
                {e.feita ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-obra-ok" aria-hidden />
                ) : e.atual ? (
                  <Clock className="h-5 w-5 shrink-0 text-obra-laranja-texto" aria-hidden />
                ) : (
                  <Circle className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                )}
                <span className="min-w-0">
                  <span
                    className={`block text-sm font-bold ${e.feita || e.atual ? "text-obra-grafite" : "text-obra-suave"}`}
                  >
                    {e.rotulo}
                    <span className="sr-only">
                      {e.feita ? " (feito)" : e.atual ? " (em andamento)" : " (a fazer)"}
                    </span>
                  </span>
                  {e.em && <span className="block text-xs text-obra-suave">{dataHora(e.em)}</span>}
                </span>
              </li>
            ))}
          </ol>
          {c.solucao && (
            <p className="mt-3 rounded-2xl bg-obra-fundo p-3 text-sm text-obra-grafite">
              <strong>Serviço realizado:</strong> {c.solucao}
            </p>
          )}
        </section>
      )}

      {c.eventos.some((e) => e.tipo !== "status") && (
        <section className="obra-card space-y-2 p-4" aria-labelledby="t-recados">
          <h2 id="t-recados" className="font-extrabold text-obra-grafite">
            Recados da equipe
          </h2>
          <ul className="space-y-2">
            {[...c.eventos]
              .filter((e) => e.tipo !== "status")
              .reverse()
              .map((e, k) => (
                <li key={k} className="flex items-start gap-2 text-sm">
                  <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
                  <span>
                    <span className="block text-xs text-obra-suave">{dataHora(e.em)}</span>
                    <span className="whitespace-pre-wrap text-obra-grafite">{e.comentario}</span>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
      <p className="text-center text-xs text-obra-suave">
        Esta página mostra só o andamento do seu chamado. Guarde o link; para dúvidas, fale com a
        equipe de assistência técnica.
      </p>
    </>
  );
}
