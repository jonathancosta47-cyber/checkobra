import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize } from "lucide-react";
import { LegendaGV, MatrizGestaoVista } from "@/components/gestao-vista/MatrizGestaoVista";
import { useAtualizacao, useAutoRolagem } from "@/components/gestao-vista/useModoTv";
import { contarStatusGV, FRENTE_PADRAO, montarMatriz } from "@/lib/gestao-vista";
import { dadosDaTv, type DadosTv } from "@/lib/gestao-vista-store";
import { hojeLocal } from "@/lib/last-planner";
import { rotuloTorre } from "@/lib/vinculo-cronograma";

// TV da Gestão à Vista, sem login, pelo link com token (expira e pode ser revogado).
export const Route = createFileRoute("/tv/$token")({
  head: () => ({
    meta: [
      { title: "Gestão à Vista — TV" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});

const OPCOES = { termino: false, inicioReal: false, base: false };

function Page() {
  const { token } = Route.useParams();
  const [d, setD] = useState<DadosTv | null | undefined>(undefined);
  const [erro, setErro] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const carregar = useCallback(() => {
    dadosDaTv(token)
      .then((x) => {
        setD(x);
        setErro(false);
      })
      .catch(() => setErro(true));
  }, [token]);
  useEffect(carregar, [carregar]);
  useAtualizacao(true, carregar);
  useAutoRolagem(caixa, !!d);
  const matriz = useMemo(
    () =>
      d
        ? montarMatriz(d.itens, {
            hoje: hojeLocal(),
            sequencia: d.sequencia,
            ordem: d.ordemColunas,
            // mesma primeira linha do painel: a sequência executiva do apartamento
            frente: FRENTE_PADRAO,
            incluirSemFrente: true,
            todasDaFrente: true,
          })
        : null,
    [d],
  );

  if (d === undefined && !erro) return <p className="p-6 text-obra-suave">Carregando…</p>;
  if (!d || !matriz)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-obra-fundo p-6">
        <p role="alert" className="obra-card max-w-md p-6 text-center text-obra-grafite">
          {erro
            ? "Sem conexão. Tentando de novo em 5 minutos."
            : "Este link de TV não vale mais (expirou ou foi revogado). Peça um novo à equipe da obra."}
        </p>
      </div>
    );
  return (
    <div className="h-dvh overflow-hidden bg-obra-fundo p-4">
      <div className="mb-2 flex flex-wrap items-center gap-3 rounded-2xl border-b-4 border-obra-destaque bg-obra-marca px-4 py-2 text-obra-sobre-verde">
        <h1 className="text-2xl font-extrabold">
          Gestão à Vista · {d.empreendimento}
          {d.torre ? ` · ${rotuloTorre(d.torre)}` : ""}
        </h1>
        <span className="text-sm text-obra-dourado-claro">
          {d.empresa} · atualizado às{" "}
          {new Date(d.geradoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
        </span>
        <button
          type="button"
          className="obra-btn-claro ml-auto min-h-11 text-sm"
          onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}
        >
          <Maximize className="h-5 w-5" aria-hidden /> Tela cheia
        </button>
      </div>
      <div className="space-y-2">
        <LegendaGV contagem={contarStatusGV(matriz)} tv />
        {matriz.celulas.size ? (
          <MatrizGestaoVista
            ref={caixa}
            matriz={matriz}
            opcoes={OPCOES}
            tv
            altura="max-h-[calc(100dvh-7rem)]"
          />
        ) : (
          <p className="obra-card p-6 text-obra-suave">Nenhum item do cronograma para mostrar.</p>
        )}
      </div>
    </div>
  );
}
