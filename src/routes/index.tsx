import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Building2,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  FileBarChart,
  Headset,
  Layers,
  LayoutGrid,
  NotebookPen,
  Plus,
  ShieldCheck,
  ShoppingCart,
  X,
  type LucideIcon,
  HardHat,
  Users,
  ListTodo,
} from "lucide-react";
import { progressoDosEmpreendimentos, urlsDasFotos } from "@/lib/empreendimentos-store";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { Etiqueta, Pagina, Progresso } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { EscolherEmpreendimento, useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarDiarios } from "@/lib/diario-store";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { cartoesParaResumo } from "@/lib/projetos-store";
import { contarModelosProntos } from "@/lib/bim-store";
import { contarChamadosAbertos } from "@/lib/assistencia-store";
import { contarAtrasados } from "@/lib/projetos";
import { demandasParaResumo } from "@/lib/suprimentos-store";
import { alertasEstoque } from "@/lib/estoque-store";
import { resumoInicioSup } from "@/lib/suprimentos";
import { indicadoresSst, type IndicadoresSst } from "@/lib/sst-store";
import { efetivoAgregado } from "@/lib/gp-store";
import { useAssinatura } from "@/components/assinatura-contexto";
import { agoraLocal, statusTarefa } from "@/lib/tarefas";
import { eventosComParticipantes, listarPendencias, minhasTarefas } from "@/lib/tarefas-store";
import { usePendenciasQualidade } from "@/components/pendencias-qualidade";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CheckObra — Gestão inteligente de obras" },
      {
        name: "description",
        content: "Gestão inteligente de obras: empreendimentos, diário, prazo, custo e qualidade.",
      },
      { property: "og:title", content: "CheckObra" },
      { property: "og:description", content: "Gestão inteligente de obras." },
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

// Início: no topo o empreendimento selecionado (trocar e resumo); abaixo, os módulos na ordem da
// barra inferior (RDO, Prazo, Custo, Qualidade, Projetos) e depois os que não estão nela (AT,
// Suprimentos, Relatórios). Respeita o plano (assinatura) e o soGerencia.
function Inicio() {
  const perfil = usePerfil();
  const { lista, atual, erro, recarregar } = useEmpreendimentos();
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 w-full max-w-full space-y-4">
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
              <Building2 className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
            </span>
            <p className="text-lg font-extrabold text-obra-grafite">Nenhum empreendimento ainda</p>
            <p className="mt-1 text-sm text-obra-suave">
              {gerencia(perfil.papel)
                ? "Crie o primeiro: o assistente monta torres, pavimentos e unidades para você."
                : "Nenhum empreendimento foi liberado para você. Peça ao admin da empresa."}
            </p>
            {gerencia(perfil.papel) && (
              <Link to="/empreendimentos/novo" className="obra-btn mt-4 w-full">
                <Plus className="h-5 w-5" aria-hidden /> Novo empreendimento
              </Link>
            )}
          </div>
        ) : atual ? (
          <CardEmpreendimento emp={atual} varios={lista.length > 1} />
        ) : (
          <EscolherEmpreendimento />
        )}
        {atual && <GradeModulos emp={atual} />}
      </div>
    </Pagina>
  );
}

// ───────────── empreendimento selecionado ─────────────

function CardEmpreendimento({ emp, varios }: { emp: Empreendimento; varios: boolean }) {
  const perfil = usePerfil();
  const [foto, setFoto] = useState<string | null>(null);
  const [p, setP] = useState<{ pct: number; aprovadas: number; total: number } | null>(null);
  const [trocar, setTrocar] = useState(false);
  useEffect(() => {
    setFoto(null);
    setP(null);
    if (emp.foto_path)
      void urlsDasFotos([emp.foto_path]).then((u) => setFoto(u[emp.foto_path!] ?? null));
    progressoDosEmpreendimentos([emp.id])
      .then((r) => setP(r[emp.id] ?? { pct: 0, aprovadas: 0, total: 0 }))
      .catch(() => setP(null));
  }, [emp.id, emp.foto_path]);
  const st = STATUS[emp.status];
  return (
    <section
      className="obra-card w-full max-w-full overflow-hidden"
      aria-label="Empreendimento selecionado"
    >
      <div className="flex min-w-0 items-center gap-3 p-4">
        {foto ? (
          <img src={foto} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" />
        ) : (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-obra-bege">
            <Building2 className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
          </span>
        )}
        <Link to="/empreendimentos/$id" params={{ id: emp.id }} className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold text-obra-grafite">
            {emp.nome}
          </span>
          <span className="block truncate text-xs text-obra-suave">
            {emp.endereco || "Sem endereço"}
          </span>
        </Link>
        <Etiqueta tom={st.tom}>{st.rotulo}</Etiqueta>
      </div>
      <dl className="grid grid-cols-3 gap-2 px-4">
        <Numero rotulo="Entregues" valor={p ? String(p.aprovadas) : "…"} />
        <Numero rotulo="Unidades" valor={p ? String(p.total) : "…"} />
        <Numero rotulo="Progresso" valor={p ? `${p.pct}%` : "…"} />
      </dl>
      <div className="px-4 pt-3">
        <Progresso valor={p?.pct ?? 0} />
      </div>
      <div className="flex flex-wrap gap-2 p-4">
        {varios && (
          <button
            type="button"
            className="obra-btn-claro min-h-11 flex-1 px-3 text-sm"
            onClick={() => setTrocar(true)}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden /> Trocar empreendimento
          </button>
        )}
        {gerencia(perfil.papel) && (
          <Link to="/empreendimentos/novo" className="obra-btn-claro min-h-11 flex-1 px-3 text-sm">
            <Plus className="h-4 w-4" aria-hidden /> Novo
          </Link>
        )}
      </div>
      {trocar && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Trocar empreendimento"
        >
          <button
            type="button"
            className="absolute inset-0 bg-obra-grafite/40"
            aria-label="Fechar"
            onClick={() => setTrocar(false)}
          />
          <div className="absolute inset-x-0 top-4 mx-auto max-w-lg px-3">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                className="obra-icone-btn bg-obra-card"
                aria-label="Fechar"
                onClick={() => setTrocar(false)}
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <EscolherEmpreendimento
              titulo="Trocar empreendimento"
              onEscolhido={() => setTrocar(false)}
            />
          </div>
        </div>
      )}
    </section>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-obra-fundo px-2 py-2 text-center">
      <dd className="truncate text-lg font-extrabold tabular-nums text-obra-grafite">{valor}</dd>
      <dt className="truncate text-[11px] font-bold text-obra-suave">{rotulo}</dt>
    </div>
  );
}

// ───────────── módulos ─────────────

function GradeModulos({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const algum = (...m: string[]) => m.some((x) => liberado(x));
  return (
    <ul
      className="grid w-full max-w-full grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"
      aria-label="Módulos"
    >
      {algum("diario_obra") && <CardRdo emp={emp} />}
      {algum("planejamento") && (
        <CardModulo
          to="/planejamento"
          Icone={CalendarClock}
          titulo="Prazo"
          resumo="Last Planner · PPC e restrições"
        />
      )}
      {algum("gestao_vista") && (
        <CardModulo
          to="/gestao-vista"
          Icone={LayoutGrid}
          titulo="Gestão à Vista"
          resumo="Atividades × pavimentos do cronograma"
        />
      )}
      {gerencia(perfil.papel) && algum("orcamento", "medicoes") && (
        <CardModulo
          to="/orcamento"
          Icone={CircleDollarSign}
          titulo="Custo"
          resumo="Orçamento e medições"
        />
      )}
      {algum("vistorias", "fvs") && <CardQualidade />}
      {algum("projetos", "bim") && (
        <CardProjetos emp={emp} quadros={liberado("projetos")} modelos={liberado("bim")} />
      )}
      {algum("tarefas") && <CardTarefas emp={emp} />}
      {algum("assistencia_tecnica") && <CardAt emp={emp} />}
      {algum("suprimentos") && <CardSuprimentos emp={emp} />}
      {algum("sst") && <CardSeguranca emp={emp} />}
      {algum("gestao_pessoas") && <CardPessoas emp={emp} />}
      <CardModulo
        to="/relatorios"
        Icone={FileBarChart}
        titulo="Relatórios"
        resumo="Indicadores de AT, vistorias e FVS"
      />
    </ul>
  );
}

// Card de módulo: ícone, título (15 px) e uma linha de resumo (12 px, truncada).
function CardModulo({
  to,
  Icone,
  titulo,
  resumo,
  alerta,
}: {
  to:
    | "/diario/hoje"
    | "/planejamento"
    | "/gestao-vista"
    | "/orcamento"
    | "/qualidade"
    | "/projetos"
    | "/tarefas"
    | "/at"
    | "/suprimentos"
    | "/seguranca"
    | "/pessoas"
    | "/relatorios";
  Icone: LucideIcon;
  titulo: string;
  resumo: ReactNode;
  alerta?: boolean;
}) {
  return (
    <li className="min-w-0">
      <Link
        to={to}
        className="obra-card flex h-full min-h-[76px] min-w-0 items-center gap-2.5 p-3 transition active:scale-[0.99]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-obra-marca text-obra-dourado-claro">
          <Icone className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-extrabold leading-tight text-obra-grafite">
            {titulo}
          </span>
          <span
            className={`mt-0.5 block truncate text-xs ${alerta ? "font-bold text-obra-nc" : "text-obra-suave"}`}
          >
            {resumo}
          </span>
        </span>
      </Link>
    </li>
  );
}

function CardRdo({ emp }: { emp: Empreendimento }) {
  const hoje = hojeLocal();
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setStatus(undefined);
    listarDiarios(emp.id, hoje, hoje)
      .then((l) => setStatus(l[0]?.status ?? null))
      .catch(() => setStatus(undefined));
  }, [emp.id, hoje]);
  const texto =
    status === "fechado"
      ? "Fechado"
      : status === "rascunho"
        ? "Em rascunho"
        : status === null
          ? "Não preenchido"
          : "…";
  return (
    <CardModulo
      to="/diario/hoje"
      Icone={NotebookPen}
      titulo="RDO"
      resumo={`Hoje (${dataBr(hoje).slice(0, 5)}): ${texto}`}
      alerta={status === null}
    />
  );
}

function CardQualidade() {
  const { liberado } = useAssinatura();
  const n = usePendenciasQualidade(true, liberado);
  return (
    <CardModulo
      to="/qualidade"
      Icone={ShieldCheck}
      titulo="Qualidade"
      resumo={n ? `${n} ${n === 1 ? "pendência" : "pendências"}` : "Vistorias e FVS"}
      alerta={n > 0}
    />
  );
}

function CardProjetos({
  emp,
  quadros,
  modelos,
}: {
  emp: Empreendimento;
  quadros: boolean;
  modelos: boolean;
}) {
  const [n, setN] = useState<{ abertos: number; atrasados: number; modelos: number } | null>(null);
  useEffect(() => {
    setN(null);
    Promise.all([
      quadros ? cartoesParaResumo(emp.id).catch(() => []) : Promise.resolve([]),
      modelos ? contarModelosProntos(emp.id).catch(() => 0) : Promise.resolve(0),
    ]).then(([cs, m]) => setN({ abertos: cs.length, atrasados: contarAtrasados(cs), modelos: m }));
  }, [emp.id, quadros, modelos]);
  const partes =
    n === null
      ? ["…"]
      : [
          ...(quadros ? [`${n.abertos} abertos`] : []),
          ...(quadros && n.atrasados ? [`${n.atrasados} atrasados`] : []),
          ...(modelos ? [`${n.modelos} ${n.modelos === 1 ? "modelo" : "modelos"}`] : []),
        ];
  return (
    <CardModulo
      to="/projetos"
      Icone={Layers}
      titulo="Projetos"
      resumo={partes.join(" · ")}
      alerta={!!n?.atrasados}
    />
  );
}

// Agenda e Tarefas: meus compromissos hoje, minhas tarefas atrasadas e a caixa de entrada.
function CardTarefas({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const [n, setN] = useState<{ hoje: number; atrasadas: number; caixa: number } | null>(null);
  useEffect(() => {
    setN(null);
    const agora = agoraLocal();
    const ini = new Date(`${agora.data}T00:00:00`).toISOString();
    const fim = new Date(`${agora.data}T23:59:59`).toISOString();
    Promise.all([
      eventosComParticipantes(ini, fim).catch(() => []),
      minhasTarefas(perfil.id).catch(() => []),
      listarPendencias().catch(() => []),
    ]).then(([ev, ts, ps]) =>
      setN({
        hoje: ev.filter(
          (e) =>
            e.organizador_id === perfil.id ||
            e.participantes.some((p) => p.perfil_id === perfil.id) ||
            e.empreendimento_id === emp.id,
        ).length,
        atrasadas: ts.filter((t) => statusTarefa(t, agora) === "atrasada").length,
        caixa: ps.filter((p) => p.status === "caixa").length,
      }),
    );
  }, [emp.id, perfil.id]);
  const partes =
    n === null
      ? ["…"]
      : [
          `${n.hoje} ${n.hoje === 1 ? "compromisso hoje" : "compromissos hoje"}`,
          ...(n.atrasadas
            ? [`${n.atrasadas} ${n.atrasadas === 1 ? "atrasada" : "atrasadas"}`]
            : []),
          ...(n.caixa ? [`${n.caixa} na caixa`] : []),
        ];
  return (
    <CardModulo
      to="/tarefas"
      Icone={ListTodo}
      titulo="Agenda e Tarefas"
      resumo={partes.join(" · ")}
      alerta={!!n?.atrasadas}
    />
  );
}

function CardAt({ emp }: { emp: Empreendimento }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    setN(null);
    contarChamadosAbertos(emp.id)
      .then(setN)
      .catch(() => setN(null));
  }, [emp.id]);
  return (
    <CardModulo
      to="/at"
      Icone={Headset}
      titulo="AT"
      resumo={n === null ? "…" : `${n} ${n === 1 ? "chamado aberto" : "chamados abertos"}`}
    />
  );
}

// Segurança do Trabalho: dias sem acidente, ações atrasadas e documentos vencendo (da obra atual).
function CardSeguranca({ emp }: { emp: Empreendimento }) {
  const [i, setI] = useState<IndicadoresSst | null | undefined>(undefined);
  useEffect(() => {
    setI(undefined);
    indicadoresSst(emp.id)
      .then(setI)
      .catch(() => setI(null));
  }, [emp.id]);
  const resumo =
    i === undefined
      ? "…"
      : i === null
        ? "Inspeções, PT, DDS e EPI"
        : [
            `${i.dias_sem_acidente} dias sem acidente`,
            ...(i.acoes_atrasadas ? [`${i.acoes_atrasadas} ações atrasadas`] : []),
            ...(i.docs_vencendo_30d ? [`${i.docs_vencendo_30d} docs vencendo`] : []),
            ...(i.bloqueados ? [`${i.bloqueados} bloqueados`] : []),
            ...(i.paralisacoes ? [`${i.paralisacoes} frente(s) parada(s)`] : []),
          ].join(" · ");
  return (
    <CardModulo
      to="/seguranca"
      Icone={HardHat}
      titulo="Segurança"
      resumo={resumo}
      alerta={!!i && (i.acoes_atrasadas > 0 || i.paralisacoes > 0 || i.bloqueados > 0)}
    />
  );
}

// Gestão de Pessoas: efetivo do dia na obra atual (agregado, sem nomes).
function CardPessoas({ emp }: { emp: Empreendimento }) {
  const [n, setN] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    setN(undefined);
    efetivoAgregado(
      emp.id,
      new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
    )
      .then((l) => setN(l ? l.reduce((s, x) => s + x.quantidade, 0) : null))
      .catch(() => setN(null));
  }, [emp.id]);
  return (
    <CardModulo
      to="/pessoas"
      Icone={Users}
      titulo="Pessoas"
      resumo={
        n === undefined
          ? "…"
          : n === null
            ? "Ponto, efetivo e fechamento"
            : `${n} ${n === 1 ? "pessoa" : "pessoas"} na obra hoje`
      }
    />
  );
}

function CardSuprimentos({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const todas = perfil.papel === "suprimentos" || perfil.papel === "admin_empresa";
  const [n, setN] = useState<ReturnType<typeof resumoInicioSup> | null>(null);
  const { liberado } = useAssinatura();
  const comEstoque = liberado("estoque");
  const [est, setEst] = useState<Awaited<ReturnType<typeof alertasEstoque>>>(null);
  useEffect(() => {
    setN(null);
    demandasParaResumo(todas ? null : emp.id)
      .then((ds) => setN(resumoInicioSup(ds)))
      .catch(() => setN(null));
  }, [emp.id, todas]);
  useEffect(() => {
    if (!comEstoque) return;
    alertasEstoque(todas ? null : emp.id, hojeLocal())
      .then(setEst)
      .catch(() => setEst(null));
  }, [emp.id, todas, comEstoque]);
  const resumo =
    n === null
      ? "…"
      : [
          `${n.abertas} ${n.abertas === 1 ? "aberta" : "abertas"}`,
          ...(n.aPedirSemana ? [`${n.aPedirSemana} a pedir`] : []),
          ...(n.atrasadas ? [`${n.atrasadas} atrasadas`] : []),
          ...(est?.abaixoMinimo ? [`${est.abaixoMinimo} abaixo do mínimo`] : []),
          ...(est?.vencidos ? [`${est.vencidos} vencidos`] : []),
          ...(est?.vencendo ? [`${est.vencendo} vencendo`] : []),
        ].join(" · ");
  return (
    <CardModulo
      to="/suprimentos"
      Icone={ShoppingCart}
      titulo="Suprimentos"
      resumo={resumo}
      alerta={!!n?.atrasadas || !!est?.abaixoMinimo || !!est?.vencidos}
    />
  );
}
