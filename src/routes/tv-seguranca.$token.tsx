// Placar de Segurança do Trabalho para a TV da obra, sem login, pelo link com token (expira e pode
// ser revogado). Só números agregados: nenhum nome, CPF ou dado de saúde. Atualiza sozinho.
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Maximize, ShieldCheck } from "lucide-react";
import { useAtualizacao } from "@/components/gestao-vista/useModoTv";
import { dataBr } from "@/lib/last-planner";
import { dadosTvSst } from "@/lib/sst-store";

export const Route = createFileRoute("/tv-seguranca/$token")({
  head: () => ({
    meta: [
      { title: "Segurança do Trabalho — TV" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});

type Dados = Awaited<ReturnType<typeof dadosTvSst>>;

function Bloco({
  rotulo,
  valor,
  sub,
  alerta = false,
}: {
  rotulo: string;
  valor: string;
  sub?: string;
  alerta?: boolean;
}) {
  return (
    <div
      className={`rounded-3xl p-5 ${alerta ? "bg-obra-nc text-white" : "bg-white/10 text-white"}`}
    >
      <p className="text-lg font-bold opacity-80">{rotulo}</p>
      <p className="text-6xl font-extrabold tabular-nums">{valor}</p>
      {sub && <p className="text-base opacity-80">{sub}</p>}
    </div>
  );
}

function Page() {
  const { token } = Route.useParams();
  const [d, setD] = useState<Dados | undefined>(undefined);
  const [erro, setErro] = useState(false);
  const carregar = useCallback(() => {
    dadosTvSst(token)
      .then((x) => {
        setD(x);
        setErro(false);
      })
      .catch(() => setErro(true));
  }, [token]);
  useEffect(carregar, [carregar]);
  useAtualizacao(true, carregar);
  if (d === undefined && !erro) return <p className="p-6 text-obra-suave">Carregando…</p>;
  if (!d)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-obra-fundo p-6">
        <p className="obra-card max-w-md p-6 text-center text-obra-grafite">
          Link inválido, expirado ou revogado. Peça um link novo à Segurança do Trabalho.
        </p>
      </div>
    );
  const i = d.indicadores;
  const n = (v: number | null, c = 0) =>
    v === null
      ? "—"
      : v.toLocaleString("pt-BR", { maximumFractionDigits: c, minimumFractionDigits: c });
  return (
    <main className="min-h-dvh space-y-6 bg-obra-grafite p-6 text-white">
      <header className="flex flex-wrap items-center gap-4">
        <ShieldCheck className="h-12 w-12 text-obra-laranja" aria-hidden />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-extrabold">Segurança do Trabalho · {d.empreendimento}</h1>
          <p className="text-lg opacity-80">
            {d.empresa}
            {d.nome ? ` · ${d.nome}` : ""} · atualizado em {dataBr(i.hoje)}
          </p>
        </div>
        <button
          type="button"
          className="rounded-xl bg-white/10 p-3"
          aria-label="Tela cheia"
          onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
        >
          <Maximize className="h-6 w-6" aria-hidden />
        </button>
      </header>
      <section className="rounded-3xl bg-obra-ok p-8 text-center text-white">
        <p className="text-[9rem] font-extrabold leading-none tabular-nums">
          {i.dias_sem_acidente}
        </p>
        <p className="text-3xl font-bold">dias sem acidente com afastamento</p>
      </section>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Bloco
          rotulo="Conformidade das inspeções"
          valor={i.conformidade_30d === null ? "—" : `${n(i.conformidade_30d, 1)}%`}
          sub="últimos 30 dias"
          alerta={i.conformidade_30d !== null && i.conformidade_30d < 80}
        />
        <Bloco
          rotulo="Ações atrasadas"
          valor={String(i.acoes_atrasadas)}
          sub={`${i.acoes_abertas} em aberto`}
          alerta={i.acoes_atrasadas > 0}
        />
        <Bloco
          rotulo="DDS no mês"
          valor={String(i.dds_mes)}
          sub={`${i.presencas_mes} participações`}
        />
        <Bloco
          rotulo="PT vigentes agora"
          valor={String(i.pts_vigentes)}
          sub={`${i.pts_mes} no mês`}
        />
        <Bloco rotulo="Taxa de frequência" valor={n(i.tf, 2)} sub="12 meses (NBR 14280)" />
        <Bloco rotulo="Taxa de gravidade" valor={n(i.tg)} sub="12 meses (NBR 14280)" />
        <Bloco
          rotulo="Frentes paralisadas"
          valor={String(i.paralisacoes)}
          alerta={i.paralisacoes > 0}
        />
        <Bloco
          rotulo="Trabalhadores bloqueados"
          valor={String(i.bloqueados)}
          sub={`de ${i.trabalhadores} ativos`}
          alerta={i.bloqueados > 0}
        />
      </section>
      {i.por_tema_30d.length > 0 && (
        <section className="space-y-3 rounded-3xl bg-white/10 p-6">
          <h2 className="text-2xl font-extrabold">Conformidade por tema (30 dias)</h2>
          {i.por_tema_30d.map((t) => (
            <div key={t.tema} className="space-y-1">
              <div className="flex justify-between text-xl">
                <span>{t.tema}</span>
                <span className="font-extrabold tabular-nums">{n(t.pct, 1)}%</span>
              </div>
              <div className="h-4 overflow-hidden rounded-full bg-white/20" aria-hidden>
                <div
                  className={`h-full rounded-full ${t.pct < 80 ? "bg-obra-nc" : "bg-obra-ok"}`}
                  style={{ width: `${Math.max(2, t.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
