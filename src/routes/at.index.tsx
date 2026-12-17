import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Headset,
  MapPin,
  Repeat,
  User,
} from "lucide-react";
import { BuscaCard, Etiqueta, Pagina, Pilulas, Progresso, Vazio } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { SeloSla } from "@/components/SeloSla";
import { PainelAt } from "@/components/PainelAt";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  apagarChamados,
  lerSla,
  listarChamadosComLocal,
  listarPessoas,
  feriadosParaSla,
  type ChamadoComLocal,
  type Pessoa,
} from "@/lib/assistencia-store";
import {
  diasEmAberto,
  filtrarChamados,
  numeroAt,
  PRIORIDADES,
  progressoAt,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS_AT,
  seloSla,
  TOM_STATUS_AT,
  type FiltrosAt,
  type Prioridade,
  type RegraSla,
  type StatusAt,
  visitasDaSemana,
} from "@/lib/assistencia";
import { dataBr, hojeLocal, inicioDaSemana, somarDias } from "@/lib/last-planner";

export const Route = createFileRoute("/at/")({
  head: () => ({
    meta: [
      { title: "Assistência Técnica — CheckObra" },
      {
        name: "description",
        content: "Chamados de assistência técnica pós-obra com fotos, checklist e assinaturas.",
      },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <ComEmpreendimento>{(emp) => <TelaAt key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  );
}

type Aba = "lista" | "agenda" | "painel";
const STATUS_FILTRO: { v: NonNullable<FiltrosAt["status"]>; l: string }[] = [
  { v: "abertos", l: "Em aberto" },
  { v: "todos", l: "Todos" },
  ...(
    [
      "aberto",
      "triagem",
      "visita_agendada",
      "vistoriado",
      "em_execucao",
      "aguardando_aceite",
      "concluido",
      "improcedente",
      "cancelado",
    ] as StatusAt[]
  ).map((v) => ({ v, l: ROTULO_STATUS_AT[v] })),
];

function TelaAt({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const [aba, setAba] = useState<Aba>("lista");
  const [chamados, setChamados] = useState<ChamadoComLocal[] | null>(null);
  const [regras, setRegras] = useState<RegraSla[]>([]);
  const [feriados, setFeriados] = useState<Set<string>>(new Set());
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState("");

  const carregarChamados = () =>
    Promise.all([listarChamadosComLocal(emp.id), lerSla()])
      .then(([cs, sla]) => {
        setRegras(sla.regras);
        setChamados(cs);
      })
      .catch(() => setErro("Não foi possível carregar os chamados. Verifique a internet."));
  useEffect(() => {
    void carregarChamados();
    feriadosParaSla()
      .then(setFeriados)
      .catch(() => undefined);
    listarPessoas()
      .then(setPessoas)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);

  return (
    <>
      <div className="obra-card relative z-10 -mt-7 p-2">
        <Pilulas
          label="Visão da assistência técnica"
          opcoes={[
            { v: "lista" as const, l: "Chamados" },
            { v: "agenda" as const, l: "Agenda" },
            { v: "painel" as const, l: "Painel" },
          ]}
          valor={aba}
          onChange={setAba}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro mt-4">
          {erro}
        </p>
      )}
      {!chamados && !erro && (
        <p role="status" className="mt-6 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {chamados && aba === "lista" && (
        <Lista
          chamados={chamados}
          regras={regras}
          feriados={feriados}
          usuario={perfil.id}
          podeExcluir={perfil.papel === "admin_empresa" || perfil.papel === "engenheiro"}
          onExcluidos={() => void carregarChamados()}
        />
      )}
      {chamados && aba === "agenda" && <Agenda chamados={chamados} pessoas={pessoas} />}
      {chamados && aba === "painel" && (
        <PainelAt chamados={chamados} regras={regras} feriados={feriados} emp={emp} />
      )}
    </>
  );
}

function Lista({
  chamados,
  regras,
  feriados,
  usuario,
  podeExcluir,
  onExcluidos,
}: {
  chamados: ChamadoComLocal[];
  regras: RegraSla[];
  feriados: ReadonlySet<string>;
  usuario: string;
  podeExcluir: boolean; // admin/engenheiro (regra do banco)
  onExcluidos: () => void;
}) {
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<NonNullable<FiltrosAt["status"]>>("abertos");
  const [prioridade, setPrioridade] = useState<Prioridade | "todas">("todas");
  const [sistema, setSistema] = useState("");
  const [localId, setLocalId] = useState("");
  const [slaVencido, setSlaVencido] = useState(false);
  const [minhas, setMinhas] = useState(false);
  const agora = useMemo(() => new Date(), []);
  const lista = filtrarChamados(
    chamados,
    { q, status, prioridade, sistema, localId, slaVencido, minhas: minhas ? usuario : null },
    regras,
    agora,
    feriados,
  );
  const sistemas = [...new Set(chamados.map((c) => c.sistema_nome).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
  const locais = [...new Map(chamados.map((c) => [c.local_id, c.local_nome])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1], "pt-BR", { numeric: true }),
  );
  // reincidência: mais de um chamado na mesma unidade e no mesmo sistema
  const reincidentes = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of chamados)
      if (c.sistema_nome)
        n.set(
          `${c.local_id}|${c.sistema_nome}`,
          (n.get(`${c.local_id}|${c.sistema_nome}`) ?? 0) + 1,
        );
    return n;
  }, [chamados]);

  return (
    <>
      <div className="mt-4">
        <BuscaCard
          label="Buscar chamado"
          placeholder="Nº, solicitante, unidade, sistema ou descrição"
          value={q}
          onChange={setQ}
          sobreposto={false}
        />
      </div>
      <div className="mt-3 space-y-2">
        <Pilulas
          label="Filtrar por status"
          opcoes={STATUS_FILTRO}
          valor={status}
          onChange={setStatus}
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="block">
            <span className="sr-only">Prioridade</span>
            <select
              className="field w-full text-sm font-semibold"
              value={prioridade}
              onChange={(e) => setPrioridade(e.target.value as Prioridade | "todas")}
              aria-label="Prioridade"
            >
              <option value="todas">Toda prioridade</option>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Sistema</span>
            <select
              className="field w-full text-sm font-semibold"
              value={sistema}
              onChange={(e) => setSistema(e.target.value)}
              aria-label="Sistema"
            >
              <option value="">Todo sistema</option>
              {sistemas.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 block sm:col-span-1">
            <span className="sr-only">Unidade ou área comum</span>
            <select
              className="field w-full text-sm font-semibold"
              value={localId}
              onChange={(e) => setLocalId(e.target.value)}
              aria-label="Unidade ou área comum"
            >
              <option value="">Toda unidade</option>
              {locais.map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              [slaVencido, setSlaVencido, "SLA vencido"],
              [minhas, setMinhas, "Minhas"],
            ] as const
          ).map(([v, set, l]) => (
            <button
              key={l}
              type="button"
              aria-pressed={v}
              onClick={() => set(!v)}
              className={`min-h-11 rounded-full border px-4 text-sm font-bold ${v ? "border-obra-laranja bg-obra-acao text-white" : "border-obra-borda bg-obra-card text-obra-suave"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 mt-4 flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm font-bold text-obra-suave">
          {lista.length} de {chamados.length} {chamados.length === 1 ? "chamado" : "chamados"}
        </p>
        {podeExcluir && lista.length > 0 && <BotaoSelecionar selecao={selecao} />}
      </div>
      <BarraSelecao
        selecao={selecao}
        selecionaveis={podeExcluir ? lista.map((c) => c.id) : []}
        onExcluir={() => setExcluir([...selecao.ids])}
      />
      {mensagem && (
        <p role="status" className="obra-aviso my-3">
          {mensagem}
        </p>
      )}
      {lista.length === 0 ? (
        <Vazio
          modulo="at"
          titulo={chamados.length ? "Nenhum chamado com esses filtros" : "Nenhum chamado ainda"}
          texto={
            chamados.length
              ? "Limpe a busca ou mude os filtros."
              : "Toque no + para abrir o primeiro chamado."
          }
        />
      ) : (
        <AreaSelecao selecao={selecao} habilitado={podeExcluir}>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {lista.map((c) => {
              const selo = seloSla(c, regras, agora, feriados);
              const reinc = (reincidentes.get(`${c.local_id}|${c.sistema_nome}`) ?? 0) > 1;
              const dias = diasEmAberto(c, agora);
              return (
                <ItemSelecionavel
                  key={c.id}
                  selecao={selecao}
                  id={c.id}
                  rotulo={`${numeroAt(c.numero)} · ${c.local_nome}`}
                  podeExcluir={podeExcluir}
                  onExcluir={() => setExcluir([c.id])}
                >
                  <Link
                    to="/at/$id"
                    params={{ id: c.id }}
                    className="obra-card flex h-full flex-col gap-2 p-4 transition active:scale-[0.99]"
                  >
                    <div
                      className={`flex items-start justify-between gap-2 ${podeExcluir && !selecao.ativo ? "pr-12" : ""}`}
                    >
                      <span className="text-xs font-bold text-obra-suave">
                        {numeroAt(c.numero)} · {dataBr(c.aberto_em.slice(0, 10))}
                      </span>
                      <Etiqueta tom={TOM_STATUS_AT[c.status]}>
                        {ROTULO_STATUS_AT[c.status]}
                      </Etiqueta>
                    </div>
                    <p className="flex items-center gap-1.5 font-extrabold text-obra-grafite">
                      <MapPin className="h-4 w-4 shrink-0 text-obra-dourado-texto" aria-hidden />{" "}
                      {c.local_nome}
                    </p>
                    <p className="text-sm text-obra-grafite">
                      {c.sistema_nome || "Sistema não informado"}
                    </p>
                    <p className="line-clamp-2 text-sm text-obra-suave">{c.descricao}</p>
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-1 font-bold ${c.prioridade === "urgente" || c.prioridade === "alta" ? "bg-obra-nc-fundo text-obra-nc" : "bg-obra-fundo text-obra-grafite"}`}
                      >
                        {ROTULO_PRIORIDADE[c.prioridade]}
                      </span>
                      {selo && <SeloSla selo={selo} />}
                      <span className="rounded-full bg-obra-fundo px-2.5 py-1 font-bold text-obra-grafite">
                        {dias} {dias === 1 ? "dia" : "dias"}
                      </span>
                      {reinc && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-obra-bege px-2.5 py-1 font-bold text-obra-laranja-texto">
                          <Repeat className="h-3.5 w-3.5" aria-hidden /> Reincidente
                        </span>
                      )}
                    </div>
                    <Progresso valor={progressoAt(c.status)} />
                  </Link>
                </ItemSelecionavel>
              );
            })}
          </ul>
        </AreaSelecao>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={
            excluir.length === 1 ? "Excluir este chamado?" : `Excluir ${excluir.length} chamados?`
          }
          texto="Fotos, histórico, custos e cobranças do chamado são apagados junto."
          quantidade={excluir.length}
          excluir={() => apagarChamados(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setMensagem(m);
            selecao.sair();
            onExcluidos();
          }}
        />
      )}
    </>
  );
}

// ───────────── agenda de visitas ─────────────

function Agenda({ chamados, pessoas }: { chamados: ChamadoComLocal[]; pessoas: Pessoa[] }) {
  const hoje = hojeLocal();
  const [visao, setVisao] = useState<"dia" | "semana">("semana");
  const [dia, setDia] = useState(hoje);
  const [tecnico, setTecnico] = useState("");
  const inicio = visao === "semana" ? inicioDaSemana(dia) : dia;
  const dias = visao === "semana" ? 7 : 1;
  const nome = (id: string | null, texto: string) =>
    pessoas.find((p) => p.id === id)?.nome ?? (texto || "Sem responsável");
  const grupos = visitasDaSemana(chamados, inicio, dias, tecnico || null);
  const tecnicos = [
    ...new Map(
      chamados
        .filter((c) => c.visita_agendada_para)
        .map((c) => [c.responsavel_id ?? "", nome(c.responsavel_id, c.responsavel_nome)]),
    ).entries(),
  ];
  const rotuloDia = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
    });

  return (
    <section className="mt-4 space-y-3" aria-label="Agenda de visitas">
      <div className="obra-card space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="obra-icone-btn"
            aria-label={visao === "semana" ? "Semana anterior" : "Dia anterior"}
            onClick={() => setDia(somarDias(dia, -dias))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <p className="text-center font-extrabold text-obra-grafite">
            {visao === "semana"
              ? `${dataBr(inicio)} a ${dataBr(somarDias(inicio, 6))}`
              : rotuloDia(dia)}
          </p>
          <button
            type="button"
            className="obra-icone-btn"
            aria-label={visao === "semana" ? "Próxima semana" : "Próximo dia"}
            onClick={() => setDia(somarDias(dia, dias))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pilulas
            label="Ver por"
            opcoes={[
              { v: "dia" as const, l: "Dia" },
              { v: "semana" as const, l: "Semana" },
            ]}
            valor={visao}
            onChange={setVisao}
          />
          {dia !== hoje && (
            <button type="button" className="obra-btn-claro text-sm" onClick={() => setDia(hoje)}>
              Hoje
            </button>
          )}
        </div>
        {tecnicos.length > 1 && (
          <label className="block">
            <span className="sr-only">Técnico</span>
            <select
              className="field w-full text-sm font-semibold"
              value={tecnico}
              onChange={(e) => setTecnico(e.target.value)}
              aria-label="Técnico"
            >
              <option value="">Todos os técnicos</option>
              {tecnicos.map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {grupos.every((g) => !g.visitas.length) ? (
        <div className="obra-card space-y-2 p-6 text-center">
          <CalendarClock className="mx-auto h-8 w-8 text-obra-dourado-texto" aria-hidden />
          <p className="font-extrabold text-obra-grafite">
            Nenhuma visita agendada {visao === "semana" ? "nesta semana" : "neste dia"}
          </p>
          <p className="text-sm text-obra-suave">
            As visitas aparecem aqui quando o chamado passa por “Agendar visita”.
          </p>
        </div>
      ) : (
        <ol className="space-y-3">
          {grupos
            .filter((g) => g.visitas.length || visao === "dia")
            .map((g) => (
              <li key={g.dia} className="space-y-2">
                <h3
                  className={`text-sm font-extrabold capitalize ${g.dia === hoje ? "text-obra-laranja-texto" : "text-obra-grafite"}`}
                >
                  {rotuloDia(g.dia)}
                  {g.dia === hoje ? " · hoje" : ""}
                </h3>
                <ul className="space-y-2">
                  {g.visitas.map((c) => (
                    <li key={c.id}>
                      <Link
                        to="/at/$id"
                        params={{ id: c.id }}
                        className="obra-card flex items-center gap-3 p-3"
                      >
                        <span className="w-14 shrink-0 text-center text-lg font-extrabold tabular-nums text-obra-grafite">
                          {new Date(c.visita_agendada_para!).toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-extrabold text-obra-grafite">
                            {c.local_nome}
                          </span>
                          <span className="block truncate text-sm text-obra-suave">
                            {numeroAt(c.numero)} · {c.sistema_nome || "sem sistema"}
                          </span>
                          <span className="flex items-center gap-1 text-xs text-obra-grafite">
                            <User className="h-3.5 w-3.5" aria-hidden />{" "}
                            {nome(c.responsavel_id, c.responsavel_nome)}
                          </span>
                        </span>
                        <Headset className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ol>
      )}
    </section>
  );
}
