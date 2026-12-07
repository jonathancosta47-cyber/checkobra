import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Building2,
  ChevronRight,
  FileBarChart,
  NotebookPen,
  Plus,
  Headset,
  Layers,
  ShoppingCart,
} from "lucide-react";
import { progressoDosEmpreendimentos, urlsDasFotos } from "@/lib/empreendimentos-store";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { Etiqueta, Pagina, Progresso } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarDiarios } from "@/lib/diario-store";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { cartoesParaResumo } from "@/lib/projetos-store";
import { contarModelosProntos } from "@/lib/bim-store";
import { contarChamadosAbertos } from "@/lib/assistencia-store";
import { contarAtrasados } from "@/lib/projetos";
import { PROJETOS, SUPRIMENTOS } from "@/lib/modules";
import { demandasParaResumo } from "@/lib/suprimentos-store";
import { resumoInicioSup } from "@/lib/suprimentos";
import { useAssinatura } from "@/components/assinatura-contexto";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CheckObra — Empreendimentos" },
      {
        name: "description",
        content: "Empreendimentos da sua empresa: assistência técnica, vistorias de entrega e FVS.",
      },
      { property: "og:title", content: "CheckObra" },
      {
        property: "og:description",
        content: "Ordens de serviço, vistorias de entrega e FVS por empreendimento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Inicio,
});

const STATUS: Record<
  Empreendimento["status"],
  { rotulo: string; tom: "ok" | "andamento" | "aberta" }
> = {
  ativa: { rotulo: "Em obra", tom: "andamento" },
  pausada: { rotulo: "Pausado", tom: "aberta" },
  concluida: { rotulo: "Concluído", tom: "ok" },
};

function Inicio() {
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const { lista, erro, recarregar } = useEmpreendimentos();
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [progresso, setProgresso] = useState<
    Awaited<ReturnType<typeof progressoDosEmpreendimentos>>
  >({});

  useEffect(() => {
    if (!lista?.length) return;
    urlsDasFotos(lista.map((e) => e.foto_path ?? "")).then(setFotos);
    progressoDosEmpreendimentos(lista.map((e) => e.id))
      .then(setProgresso)
      .catch(() => setProgresso({}));
  }, [lista]);

  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        {gerencia(perfil.papel) && (
          <Link to="/empreendimentos/novo" className="obra-btn w-full shadow-obra">
            <Plus className="h-5 w-5" aria-hidden /> Novo empreendimento
          </Link>
        )}
        {liberado("diario_obra") && <RdoDeHoje />}
        {(liberado("projetos") ||
          liberado("bim") ||
          liberado("suprimentos") ||
          liberado("assistencia_tecnica")) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {(liberado("projetos") || liberado("bim")) && (
              <ResumoProjetos quadros={liberado("projetos")} modelos={liberado("bim")} />
            )}
            {liberado("assistencia_tecnica") && <ResumoAt />}
            {liberado("suprimentos") && <ResumoSuprimentos />}
          </div>
        )}
        {erro && (
          <div className="obra-card space-y-2 p-4">
            <p role="alert" className="obra-alerta-erro">
              Não foi possível carregar os empreendimentos.
            </p>
            <button
              type="button"
              className="obra-btn-claro w-full"
              onClick={() => void recarregar()}
            >
              Tentar de novo
            </button>
          </div>
        )}
        {lista === null ? (
          <p role="status" className="obra-card p-5 text-center text-obra-suave">
            Carregando…
          </p>
        ) : lista.length === 0 ? (
          <div className="obra-card px-6 py-10 text-center">
            <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
              <Building2 className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
            </span>
            <p className="text-lg font-extrabold text-obra-grafite">Nenhum empreendimento ainda</p>
            <p className="mt-1 text-sm text-obra-suave">
              {gerencia(perfil.papel)
                ? "Crie o primeiro: o assistente monta torres, pavimentos e unidades para você."
                : "Nenhum empreendimento foi liberado para você. Peça ao admin da empresa."}
            </p>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {lista.map((e) => {
              const p = progresso[e.id];
              const st = STATUS[e.status];
              return (
                <li key={e.id}>
                  <Link
                    to="/empreendimentos/$id"
                    params={{ id: e.id }}
                    className="obra-card block overflow-hidden transition active:scale-[0.99]"
                  >
                    {e.foto_path && fotos[e.foto_path] ? (
                      <img
                        src={fotos[e.foto_path]}
                        alt=""
                        className="h-36 w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className="flex h-36 w-full items-center justify-center bg-[repeating-linear-gradient(135deg,var(--obra-bege)_0_14px,var(--obra-fundo)_14px_28px)]"
                        aria-hidden
                      >
                        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-card shadow-obra">
                          <Building2 className="h-7 w-7 text-obra-laranja-texto" />
                        </span>
                      </div>
                    )}
                    <div className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-lg font-extrabold text-obra-grafite">
                            {e.nome}
                          </p>
                          <p className="truncate text-sm text-obra-suave">
                            {e.endereco || "Sem endereço"}
                          </p>
                        </div>
                        <Etiqueta tom={st.tom}>{st.rotulo}</Etiqueta>
                      </div>
                      <Progresso valor={p?.pct ?? 0} />
                      <p className="text-xs text-obra-suave">
                        {p
                          ? `${p.aprovadas} de ${p.total} unidades entregues`
                          : "Calculando progresso…"}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {/* Relatórios saiu da barra inferior: o atalho fica aqui para todos (o inspetor não vê
            Configurações, onde admin e engenheiro também o encontram) */}
        <Link
          to="/relatorios"
          className="obra-card flex min-h-18 items-center gap-3 px-4 py-4 transition active:scale-[0.99]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-obra-laranja text-obra-grafite">
            <FileBarChart className="h-6 w-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold text-obra-grafite">Relatórios</span>
            <span className="block text-sm text-obra-suave">
              Indicadores e relatórios de AT, vistorias e FVS
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
        </Link>
      </div>
    </Pagina>
  );
}

// Atalho "RDO de hoje" do empreendimento atual, com a situação do dia.
function RdoDeHoje() {
  const { atual } = useEmpreendimentos();
  const hoje = hojeLocal();
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!atual) return;
    listarDiarios(atual.id, hoje, hoje)
      .then((l) => setStatus(l[0]?.status ?? null))
      .catch(() => setStatus(undefined));
  }, [atual, hoje]);
  if (!atual) return null;
  return (
    <Link to="/diario/hoje" className="obra-card flex min-h-16 items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
        <NotebookPen className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-obra-grafite">RDO de hoje · {dataBr(hoje)}</span>
        <span className="block truncate text-sm text-obra-suave">
          {atual.nome} ·{" "}
          {status === "fechado"
            ? "Fechado"
            : status === "rascunho"
              ? "Em rascunho"
              : status === null
                ? "Não preenchido"
                : "…"}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
    </Link>
  );
}

// Projetos (Gestão de Projetos + BIM) do empreendimento atual: cartões abertos e atrasados e nº
// de modelos.
function ResumoProjetos({ quadros, modelos }: { quadros: boolean; modelos: boolean }) {
  const { atual } = useEmpreendimentos();
  const [n, setN] = useState<{ abertos: number; atrasados: number; modelos: number } | null>(null);
  useEffect(() => {
    if (!atual) return;
    setN(null);
    Promise.all([
      quadros ? cartoesParaResumo(atual.id).catch(() => []) : Promise.resolve([]),
      modelos ? contarModelosProntos(atual.id).catch(() => 0) : Promise.resolve(0),
    ]).then(([cs, m]) => setN({ abertos: cs.length, atrasados: contarAtrasados(cs), modelos: m }));
  }, [atual, quadros, modelos]);
  if (!atual) return null;
  const partes =
    n === null
      ? null
      : [
          ...(quadros
            ? [`${n.abertos} ${n.abertos === 1 ? "cartão aberto" : "cartões abertos"}`]
            : []),
          ...(modelos ? [`${n.modelos} ${n.modelos === 1 ? "modelo" : "modelos"}`] : []),
        ];
  return (
    <Link to="/projetos" className="obra-card flex min-h-16 items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
        <Layers className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-obra-grafite">{PROJETOS.nome}</span>
        <span className="block truncate text-sm text-obra-suave">
          {atual.nome} · {partes === null ? "…" : partes.join(" · ")}
          {n && quadros && n.atrasados > 0 && (
            <span className="font-bold text-obra-nc">
              {" "}
              · {n.atrasados} {n.atrasados === 1 ? "atrasado" : "atrasados"}
            </span>
          )}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
    </Link>
  );
}

// Assistência Técnica (saiu da barra de baixo): chamados em aberto do empreendimento atual.
function ResumoAt() {
  const { atual } = useEmpreendimentos();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!atual) return;
    setN(null);
    contarChamadosAbertos(atual.id)
      .then(setN)
      .catch(() => setN(null));
  }, [atual]);
  if (!atual) return null;
  return (
    <Link to="/at" className="obra-card flex min-h-16 items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
        <Headset className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-obra-grafite">Assistência Técnica</span>
        <span className="block truncate text-sm text-obra-suave">
          {atual.nome} ·{" "}
          {n === null ? "…" : `${n} ${n === 1 ? "chamado em aberto" : "chamados em aberto"}`}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
    </Link>
  );
}

// Gestão de Suprimentos: demandas abertas, a pedir esta semana e atrasadas (do empreendimento atual;
// suprimentos e admin veem todas as obras).
function ResumoSuprimentos() {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const todas = perfil.papel === "suprimentos" || perfil.papel === "admin_empresa";
  const [n, setN] = useState<ReturnType<typeof resumoInicioSup> | null>(null);
  useEffect(() => {
    if (!atual && !todas) return;
    setN(null);
    demandasParaResumo(todas ? null : (atual?.id ?? null))
      .then((ds) => setN(resumoInicioSup(ds)))
      .catch(() => setN(null));
  }, [atual, todas]);
  if (!atual && !todas) return null;
  return (
    <Link to="/suprimentos" className="obra-card flex min-h-16 items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
        <ShoppingCart className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-obra-grafite">{SUPRIMENTOS.nome}</span>
        <span className="block truncate text-sm text-obra-suave">
          {todas ? "Todas as obras" : atual?.nome} ·{" "}
          {n === null ? (
            "…"
          ) : (
            <>
              {n.abertas} {n.abertas === 1 ? "aberta" : "abertas"}
              {n.aPedirSemana > 0 && <> · {n.aPedirSemana} a pedir na semana</>}
              {n.atrasadas > 0 && (
                <span className="font-bold text-obra-nc">
                  {" "}
                  · {n.atrasadas} {n.atrasadas === 1 ? "atrasada" : "atrasadas"}
                </span>
              )}
            </>
          )}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
    </Link>
  );
}
