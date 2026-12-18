// Agenda e Tarefas (/tarefas): abas Hoje | Kanban | Agenda | Pendências | Reuniões e atas | Equipes
// (lembra a última). ?tarefa=<id> abre a tarefa; ?evento=<id> abre o compromisso (Agenda) ou a ata
// (Reuniões) — links das notificações e dos e-mails.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagina, Pilulas } from "@/components/modulos";
import { ComEmpreendimento, useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { TelaHoje } from "@/components/tarefas/TelaHoje";
import { TelaKanban } from "@/components/tarefas/TelaKanban";
import { TelaPendencias } from "@/components/tarefas/TelaPendencias";
import { TelaEquipes } from "@/components/tarefas/TelaEquipes";
import { TelaAgenda } from "@/components/tarefas/TelaAgenda";
import { TelaReunioes } from "@/components/tarefas/TelaReunioes";
import { PdfSemana } from "@/components/tarefas/PdfSemana";
import { PreferenciasTarefas } from "@/components/tarefas/Preferencias";
import { NovaTarefa, type OrigemNovaTarefa } from "@/components/tarefas/NovaTarefa";
import { NovoCompromisso } from "@/components/tarefas/NovoCompromisso";
import type { CtxTarefas } from "@/components/tarefas/comum";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gravarUltimaAba, lerUltimaAba } from "@/lib/abas";
import { agoraLocal } from "@/lib/tarefas";
import {
  listarEquipes,
  listarPessoas,
  listarQuadros,
  meuQuadro,
  nomeDoQuadro,
  triarPendencia,
  type Equipe,
  type PendenciaRow,
  type Pessoa,
  type QuadroRow,
} from "@/lib/tarefas-store";

type AbaT = "hoje" | "kanban" | "agenda" | "pendencias" | "reunioes" | "equipes";
const ABAS: { v: AbaT; l: string }[] = [
  { v: "hoje", l: "Hoje" },
  { v: "kanban", l: "Kanban" },
  { v: "agenda", l: "Agenda" },
  { v: "pendencias", l: "Pendências" },
  { v: "reunioes", l: "Reuniões e atas" },
  { v: "equipes", l: "Equipes" },
];
const VALIDAS = ABAS.map((a) => a.v);

export const Route = createFileRoute("/tarefas/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    aba?: AbaT | undefined;
    tarefa?: string | undefined;
    evento?: string | undefined;
    pdf?: boolean | undefined;
  } => ({
    ...(s["pdf"] === 1 || s["pdf"] === "1" || s["pdf"] === true ? { pdf: true } : {}),
    ...(VALIDAS.includes(s["aba"] as AbaT) ? { aba: s["aba"] as AbaT } : {}),
    ...(typeof s["tarefa"] === "string" ? { tarefa: s["tarefa"] } : {}),
    ...(typeof s["evento"] === "string" ? { evento: s["evento"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Agenda e Tarefas — CheckObra" },
      {
        name: "description",
        content: "Tarefas da equipe da obra em Kanban, agenda, pendências, reuniões e atas.",
      },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <ComEmpreendimento>{(emp) => <Tarefas key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  );
}

function Tarefas({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const navigate = useNavigate({ from: "/tarefas/" });
  const { aba: pedida, tarefa, evento, pdf } = Route.useSearch();
  const listaObras = useEmpreendimentos().lista;
  const obras = useMemo(() => listaObras ?? [], [listaObras]);
  const aba: AbaT =
    pedida ??
    (tarefa ? "kanban" : evento ? "agenda" : ((lerUltimaAba("tarefas") as AbaT | null) ?? "hoje"));
  const abaValida = VALIDAS.includes(aba) ? aba : "hoje";
  useEffect(() => gravarUltimaAba("tarefas", abaValida), [abaValida]);

  const [quadros, setQuadros] = useState<QuadroRow[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const [novaTarefa, setNovaTarefa] = useState<{
    titulo?: string;
    descricao?: string;
    origem?: OrigemNovaTarefa;
    pendencia?: PendenciaRow;
  } | null>(null);
  const [novoCompromisso, setNovoCompromisso] = useState<{
    titulo?: string;
    pendencia?: PendenciaRow;
  } | null>(null);
  const [focarPendencia, setFocarPendencia] = useState(false);
  const [pdfSemana, setPdfSemana] = useState(!!pdf);
  const [preferencias, setPreferencias] = useState(false);
  const [avisoGeral, setAvisoGeral] = useState("");

  const carregarBase = useCallback(async () => {
    try {
      await meuQuadro(); // garante o quadro pessoal
      const [q, e, p] = await Promise.all([listarQuadros(), listarEquipes(), listarPessoas()]);
      setQuadros(q);
      setEquipes(e);
      setPessoas(p);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível carregar Agenda e Tarefas.");
    }
  }, []);
  useEffect(() => {
    void carregarBase();
  }, [carregarBase]);

  const ctx: CtxTarefas = useMemo(
    () => ({
      pessoas: new Map(pessoas.map((p) => [p.id, p.nome])),
      equipes: new Map(equipes.map((e) => [e.id, { nome: e.nome, cor: e.cor }])),
      agora: agoraLocal(),
    }),
    // a hora é a da abertura da tela (recalcula quando algo muda)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pessoas, equipes, versao],
  );
  const nomeQuadro = useCallback(
    (q: QuadroRow) =>
      nomeDoQuadro(
        q,
        new Map(equipes.map((e) => [e.id, e.nome])),
        new Map(obras.map((o) => [o.id, o.nome])),
      ),
    [equipes, obras],
  );

  const irPara = (a: AbaT, extra: { tarefa?: string; evento?: string } = {}) =>
    void navigate({ search: { aba: a, ...extra } });
  const abrirEvento = (aba: "agenda" | "reunioes", id: string | null) =>
    void navigate({ search: { aba, evento: id ?? undefined } });
  const abrirTarefa = (id: string | null) =>
    void navigate({ search: (s) => ({ ...s, aba: "kanban" as const, tarefa: id ?? undefined }) });

  return (
    <div className="relative z-10 -mt-7 space-y-3">
      <div className="obra-card p-2">
        <Pilulas
          label="Agenda e Tarefas"
          opcoes={ABAS}
          valor={abaValida}
          onChange={(v) => irPara(v)}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {avisoGeral && (
        <p role="status" className="obra-aviso">
          {avisoGeral}
        </p>
      )}

      {abaValida === "hoje" && (
        <TelaHoje
          emp={emp}
          ctx={ctx}
          versao={versao}
          onNovaTarefa={() => setNovaTarefa({})}
          onNovaPendencia={() => {
            setFocarPendencia(true);
            irPara("pendencias");
          }}
          onNovoCompromisso={() => setNovoCompromisso({})}
          onAbrirTarefa={(id) => abrirTarefa(id)}
          onIrPara={(a) => irPara(a)}
          onPdfSemana={() => setPdfSemana(true)}
          onPreferencias={() => setPreferencias(true)}
        />
      )}
      {abaValida === "agenda" && (
        <TelaAgenda
          emp={emp}
          pessoas={pessoas}
          equipes={equipes}
          ctx={ctx}
          eventoAberto={evento ?? null}
          onAbrirEvento={(id) => abrirEvento("agenda", id)}
          onAbrirTarefa={(id) => abrirTarefa(id)}
          onAta={(id) => abrirEvento("reunioes", id)}
        />
      )}
      {abaValida === "reunioes" && (
        <TelaReunioes
          emp={emp}
          pessoas={pessoas}
          equipes={equipes}
          ctx={ctx}
          eventoAberto={evento ?? null}
          onAbrir={(id) => abrirEvento("reunioes", id)}
          onAbrirTarefa={(id) => abrirTarefa(id)}
        />
      )}
      {abaValida === "kanban" && (
        <TelaKanban
          key={versao}
          emp={emp}
          quadros={quadros}
          equipes={equipes}
          pessoas={pessoas}
          nomeQuadro={nomeQuadro}
          ctx={ctx}
          tarefaAberta={tarefa ?? null}
          onAbrirTarefa={abrirTarefa}
          onQuadrosMudaram={carregarBase}
        />
      )}
      {abaValida === "pendencias" && (
        <TelaPendencias
          emp={emp}
          versao={versao}
          focar={focarPendencia}
          onVirarTarefa={(p) =>
            setNovaTarefa({
              titulo: p.texto.split("\n")[0]?.slice(0, 200) ?? "",
              descricao: p.texto,
              origem: {
                origem: "pendencia",
                origem_id: p.id,
                empreendimento_id: p.empreendimento_id,
              },
              pendencia: p,
            })
          }
          onVirarCompromisso={(p) =>
            setNovoCompromisso({
              titulo: p.texto.split("\n")[0]?.slice(0, 200) ?? "",
              pendencia: p,
            })
          }
        />
      )}
      {abaValida === "equipes" && (
        <TelaEquipes equipes={equipes} pessoas={pessoas} ctx={ctx} onMudou={carregarBase} />
      )}

      {novaTarefa && (
        <NovaTarefa
          quadros={quadros}
          nomeQuadro={nomeQuadro}
          pessoas={pessoas}
          eu={perfil.id}
          inicial={{
            ...(novaTarefa.titulo ? { titulo: novaTarefa.titulo } : {}),
            ...(novaTarefa.descricao ? { descricao: novaTarefa.descricao } : {}),
          }}
          {...(novaTarefa.origem ? { origem: novaTarefa.origem } : {})}
          onCancelar={() => setNovaTarefa(null)}
          onCriada={(t) => {
            const p = novaTarefa.pendencia;
            setNovaTarefa(null);
            void (p ? triarPendencia(p.id, "tarefa", t.id) : Promise.resolve()).finally(() =>
              setVersao((v) => v + 1),
            );
          }}
        />
      )}
      {preferencias && <PreferenciasTarefas onFechar={() => setPreferencias(false)} />}
      {pdfSemana && (
        <PdfSemana
          emp={emp}
          pessoas={pessoas}
          equipes={equipes}
          onFechar={() => setPdfSemana(false)}
        />
      )}
      {novoCompromisso && (
        <NovoCompromisso
          emp={emp}
          pessoas={pessoas}
          eu={perfil.id}
          hoje={ctx.agora.data}
          inicial={novoCompromisso.titulo ? { titulo: novoCompromisso.titulo } : {}}
          onCancelar={() => setNovoCompromisso(null)}
          onCriado={(e, msg) => {
            const p = novoCompromisso.pendencia;
            setNovoCompromisso(null);
            setAvisoGeral(msg ?? "");
            void (p ? triarPendencia(p.id, "compromisso", e.id) : Promise.resolve()).finally(() =>
              setVersao((v) => v + 1),
            );
          }}
        />
      )}
    </div>
  );
}
