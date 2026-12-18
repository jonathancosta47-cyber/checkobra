// Aba Reuniões e atas: lista das reuniões (passadas e próximas) com a situação da ata, "Nova
// reunião" por modelo e a tela da ata (pauta puxada sozinha, presença, anotações e decisões por
// assunto, itens de ação que viram tarefas ao salvar, revisão, aprovação e PDF).
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ClipboardList, FileDown, Plus, Trash2, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import type { Json } from "@/integrations/supabase/types";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { dataBr } from "@/lib/last-planner";
import { horaEmBrasilia, instante } from "@/lib/agenda";
import {
  assuntosAutomaticos,
  faltasParaRevisao,
  itemValido,
  lerAssuntos,
  lerPresencas,
  modelo,
  presencasDosConvidados,
  proximoStatus,
  ROTULO_STATUS_ATA,
  tarefasDosItens,
  type Assunto,
  type DefModelo,
  type ItemAcao,
  type Presenca,
  type StatusAta,
} from "@/lib/atas";
import { baixarArquivo } from "@/lib/pdf";
import { dataEmBrasilia } from "@/lib/tarefas";
import {
  criarAta,
  criarTarefa,
  lerAta,
  lerEvento,
  listarQuadros,
  listarReunioes,
  meuQuadro,
  pendenciasParaReuniao,
  primeiraLista,
  salvarAta,
  salvarItensAta,
  tarefasDaObra,
  triarPendencia,
  avisoDoEnvio,
  enviarAtaAprovada,
  paraBase64,
  type AtaRow,
  type Equipe,
  type EventoComParticipantes,
  type ItemAtaRow,
  type Pessoa,
  type ReuniaoComAta,
} from "@/lib/tarefas-store";
import type { CtxTarefas } from "./comum";
import { FormEvento } from "./FormEvento";

const SEM_MODELO: DefModelo = {
  v: "obra_semanal",
  l: "",
  titulo: "",
  pauta: [],
  puxa: { tarefas: false, prazo: false, pendencias: true },
};

const TOM_ATA: Record<string, "ok" | "andamento" | "aberta" | "nc"> = {
  rascunho: "aberta",
  revisao: "andamento",
  aprovada: "ok",
};

export function TelaReunioes({
  emp,
  pessoas,
  equipes,
  ctx,
  eventoAberto,
  onAbrir,
  onAbrirTarefa,
}: {
  emp: Empreendimento;
  pessoas: Pessoa[];
  equipes: Equipe[];
  ctx: CtxTarefas;
  eventoAberto: string | null;
  onAbrir: (eventoId: string | null) => void;
  onAbrirTarefa: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [lista, setLista] = useState<ReuniaoComAta[] | null>(null);
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState(false);
  const [avisoLista, setAvisoLista] = useState("");
  const [soObra, setSoObra] = useState(true);

  const carregar = useCallback(async () => {
    const de = instante(new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10), "00:00");
    const ate = instante(
      new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10),
      "23:59",
    );
    try {
      setLista(await listarReunioes(de, ate));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as reuniões.");
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (eventoAberto)
    return (
      <TelaAta
        key={eventoAberto}
        emp={emp}
        eventoId={eventoAberto}
        pessoas={pessoas}
        ctx={ctx}
        onVoltar={() => {
          onAbrir(null);
          void carregar();
        }}
        onAbrirTarefa={onAbrirTarefa}
      />
    );

  const visiveis = (lista ?? []).filter((r) => !soObra || r.empreendimento_id === emp.id);
  const agora = new Date().toISOString();
  const proximas = visiveis
    .filter((r) => r.inicio >= agora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const passadas = visiveis.filter((r) => r.inicio < agora);

  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <label className="flex min-h-11 flex-1 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={soObra}
            onChange={(e) => setSoObra(e.target.checked)}
          />
          Só as reuniões da obra {emp.nome}
        </label>
        <button
          type="button"
          className="obra-btn min-h-11 px-3 text-sm"
          onClick={() => setNova(true)}
        >
          <Plus className="h-4 w-4" aria-hidden /> Nova reunião
        </button>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {avisoLista && (
        <p role="status" className="obra-aviso">
          {avisoLista}
        </p>
      )}
      {lista === null && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {lista && (
        <>
          <ListaReunioes
            titulo="Próximas"
            lista={proximas}
            onAbrir={onAbrir}
            vazio="Nenhuma reunião marcada."
          />
          <ListaReunioes
            titulo="Últimos 60 dias"
            lista={passadas}
            onAbrir={onAbrir}
            vazio="Nenhuma reunião nos últimos 60 dias."
          />
        </>
      )}
      {nova && (
        <FormEvento
          emp={emp}
          evento={null}
          pessoas={pessoas}
          equipes={equipes}
          eu={perfil.id}
          hoje={ctx.agora.data}
          reuniao
          onCancelar={() => setNova(false)}
          onSalvo={(_e, msg) => {
            setNova(false);
            setAvisoLista(msg ?? "");
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function ListaReunioes({
  titulo,
  lista,
  vazio,
  onAbrir,
}: {
  titulo: string;
  lista: ReuniaoComAta[];
  vazio: string;
  onAbrir: (id: string) => void;
}) {
  return (
    <section className="space-y-2" aria-label={titulo}>
      <h2 className="px-1 font-extrabold text-obra-grafite">
        {titulo} <span className="text-sm font-semibold text-obra-suave">({lista.length})</span>
      </h2>
      {!lista.length && (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">{vazio}</p>
      )}
      <ul className="space-y-2">
        {lista.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className="obra-card flex w-full items-center gap-3 p-3 text-left"
              onClick={() => onAbrir(r.id)}
            >
              <ClipboardList className="h-6 w-6 shrink-0 text-obra-dourado-texto" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold text-obra-grafite">
                  {r.titulo}
                  {r.cancelado && " (cancelada)"}
                </span>
                <span className="block text-xs text-obra-suave">
                  {dataBr(dataEmBrasilia(r.inicio))} · {horaEmBrasilia(r.inicio)}
                  {r.local ? ` · ${r.local}` : ""}
                </span>
              </span>
              <Etiqueta tom={r.ata ? (TOM_ATA[r.ata.status] ?? "aberta") : "aberta"}>
                {r.ata ? ROTULO_STATUS_ATA[r.ata.status as StatusAta] : "Sem ata"}
              </Etiqueta>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ───────────── ata ─────────────

function TelaAta({
  emp,
  eventoId,
  pessoas,
  ctx,
  onVoltar,
  onAbrirTarefa,
}: {
  emp: Empreendimento;
  eventoId: string;
  pessoas: Pessoa[];
  ctx: CtxTarefas;
  onVoltar: () => void;
  onAbrirTarefa: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [evento, setEvento] = useState<EventoComParticipantes | null>(null);
  const [ata, setAta] = useState<AtaRow | null | undefined>(undefined);
  const [itensSalvos, setItensSalvos] = useState<ItemAtaRow[]>([]);
  const [presencas, setPresencas] = useState<Presenca[]>([]);
  const [assuntos, setAssuntos] = useState<Assunto[]>([]);
  const [itens, setItens] = useState<ItemAcao[]>([]);
  const [avulso, setAvulso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const nome = useCallback(
    (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "",
    [pessoas],
  );

  const convidados = useMemo(
    () =>
      evento
        ? [
            ...(evento.organizador_id
              ? [{ perfil_id: evento.organizador_id, nome: nome(evento.organizador_id) }]
              : []),
            ...evento.participantes
              .filter((p) => !p.equipe_id)
              .map((p) => ({
                perfil_id: p.perfil_id,
                participante_id: p.perfil_id ? null : p.id,
                nome: p.perfil_id ? nome(p.perfil_id) : p.nome,
              })),
          ]
        : [],
    [evento, nome],
  );

  const carregar = useCallback(async () => {
    try {
      const [e, a] = await Promise.all([lerEvento(eventoId), lerAta(eventoId)]);
      setEvento(e);
      setAta(a?.ata ?? null);
      setItensSalvos(a?.itens ?? []);
      if (a) {
        setPresencas(lerPresencas(a.ata.presencas));
        setAssuntos(lerAssuntos(a.ata.assuntos));
        setItens(
          a.itens.map((i) => ({
            id: i.id,
            descricao: i.descricao,
            responsavel_id: i.responsavel_id,
            prazo: i.prazo,
            tarefa_id: i.tarefa_id,
          })),
        );
      }
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível carregar a ata.");
    }
  }, [eventoId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEffect(() => {
    if (evento && ata) setPresencas((p) => presencasDosConvidados(convidados, p));
  }, [evento, ata, convidados]);

  if (!evento || ata === undefined)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        {erro || "Carregando…"}
      </p>
    );

  const podeGerir = evento.organizador_id === perfil.id || gerencia(perfil.papel);
  const status = (ata?.status ?? "rascunho") as StatusAta;
  const editavel = podeGerir && status !== "aprovada";
  const dia = dataEmBrasilia(evento.inicio);

  const comecar = async () => {
    setOcupado("comecar");
    setErro("");
    try {
      const m = modelo(evento.modelo_reuniao);
      const obra = evento.empreendimento_id;
      const [tarefas, pend, plan] = await Promise.all([
        obra ? tarefasDaObra(obra).catch(() => []) : Promise.resolve([]),
        obra ? pendenciasParaReuniao(obra).catch(() => []) : Promise.resolve([]),
        obra && (m?.puxa.prazo ?? true)
          ? import("@/lib/last-planner-store")
              .then((x) => x.carregarPlanejamento(obra))
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      const nomeTarefa = new Map((plan?.tarefas ?? []).map((t) => [t.id, t.nome]));
      const pautaPropria = evento.pauta
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      // a pauta escrita na reunião vale mais que a do modelo; sem modelo, só as pendências
      const def: DefModelo | null = m
        ? { ...m, pauta: pautaPropria.length ? pautaPropria : m.pauta }
        : pautaPropria.length
          ? { ...SEM_MODELO, pauta: pautaPropria }
          : null;
      const auto = assuntosAutomaticos(
        def,
        {
          tarefas: tarefas.map((t) => ({ ...t, responsavel: nome(t.responsavel_id) })),
          restricoes: (plan?.restricoes ?? []).map((r) => ({
            descricao: r.descricao,
            responsavel: r.responsavel,
            data_limite: r.data_limite,
            concluida_em: r.concluida_em,
            tarefa: r.tarefa_id ? (nomeTarefa.get(r.tarefa_id) ?? "") : "",
          })),
          atrasosPrazo: (plan?.tarefas ?? [])
            .filter((t) => t.termino < ctx.agora.data && t.executado < 100)
            .slice(0, 30)
            .map((t) => ({ tarefa: t.nome, termino: t.termino, responsavel: "" })),
          pendencias: pend,
        },
        ctx.agora,
      );
      const pres = presencasDosConvidados(convidados, []);
      const nova = await criarAta(evento.id, {
        modelo: evento.modelo_reuniao,
        presencas: pres as unknown as Json & object,
        assuntos: auto as unknown as Json & object,
      });
      setAta(nova);
      setPresencas(pres);
      setAssuntos(auto);
      setItens([]);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível começar a ata.");
    } finally {
      setOcupado("");
    }
  };

  // Salva a ata e os itens; itens novos viram tarefas no quadro da obra (ou no meu, sem obra).
  const salvar = async (novoStatus?: StatusAta) => {
    if (!ata) return;
    setOcupado(novoStatus ?? "salvar");
    setErro("");
    try {
      const validos = itens.filter(itemValido);
      let salvos = await salvarItensAta(
        ata.id,
        validos,
        itensSalvos.map((i) => i.id),
      );
      const novos = tarefasDosItens(
        salvos.map((s) => ({
          id: s.id,
          descricao: s.descricao,
          responsavel_id: s.responsavel_id,
          prazo: s.prazo,
          tarefa_id: s.tarefa_id,
        })),
        { titulo: evento.titulo, dia },
      );
      if (novos.length) {
        const quadros = await listarQuadros();
        const quadroObra = quadros.find(
          (q) => q.tipo === "obra" && q.empreendimento_id === evento.empreendimento_id,
        );
        const quadroId = quadroObra?.id ?? (await meuQuadro());
        const lista = await primeiraLista(quadroId);
        if (!lista) throw new Error("O quadro de tarefas não tem lista aberta.");
        for (const n of novos) {
          const t = await criarTarefa({
            quadro_id: quadroId,
            lista_id: lista,
            titulo: n.titulo,
            descricao: n.descricao,
            ordem: 0,
            responsavel_id: n.responsavel_id,
            prazo: n.prazo,
            empreendimento_id: evento.empreendimento_id,
            origem: "ata",
            origem_id: n.item.id ?? null,
            criado_por: perfil.id,
          });
          n.item.tarefa_id = t.id;
        }
        salvos = await salvarItensAta(
          ata.id,
          salvos.map((s) => ({
            id: s.id,
            descricao: s.descricao,
            responsavel_id: s.responsavel_id,
            prazo: s.prazo,
            tarefa_id: novos.find((n) => n.item.id === s.id)?.item.tarefa_id ?? s.tarefa_id,
          })),
          salvos.map((s) => s.id),
        );
      }
      const campos: Parameters<typeof salvarAta>[1] = {
        presencas: presencas as unknown as Json & object,
        assuntos: assuntos as unknown as Json & object,
      };
      if (novoStatus === "revisao") {
        campos.status = "revisao";
        campos.enviada_revisao_em = new Date().toISOString();
      } else if (novoStatus === "aprovada") {
        campos.status = "aprovada";
        campos.aprovada_por = perfil.id;
        campos.aprovada_em = new Date().toISOString();
      } else if (novoStatus === "rascunho") campos.status = "rascunho";
      await salvarAta(ata.id, campos);
      // as pendências trazidas para a reunião saem da fila quando a ata é aprovada
      if (novoStatus === "aprovada" && evento.empreendimento_id) {
        const pend = await pendenciasParaReuniao(evento.empreendimento_id).catch(() => []);
        await Promise.all(
          pend
            .filter((p) => p.dono_id === perfil.id && p.created_at <= evento.inicio)
            .map((p) => triarPendencia(p.id, "arquivada", ata.id)),
        ).catch(() => undefined);
      }
      setItensSalvos(salvos);
      setItens(
        salvos.map((i) => ({
          id: i.id,
          descricao: i.descricao,
          responsavel_id: i.responsavel_id,
          prazo: i.prazo,
          tarefa_id: i.tarefa_id,
        })),
      );
      setAta({ ...ata, ...campos } as AtaRow);
      // aprovada: o PDF vai por e-mail aos convidados (internos e de fora)
      let envio = "";
      if (novoStatus === "aprovada") {
        try {
          const blob = await blobDaAta("aprovada", perfil.id, campos.aprovada_em ?? null);
          envio = avisoDoEnvio(
            await enviarAtaAprovada(evento.id, await paraBase64(blob)),
            " PDF enviado",
          );
        } catch (x) {
          envio = ` O envio por e-mail falhou: ${x instanceof Error ? x.message : ""}`;
        }
      }
      setAviso(
        novoStatus === "revisao"
          ? "Ata enviada para revisão (os convidados são avisados)."
          : novoStatus === "aprovada"
            ? `Ata aprovada.${envio ? ` ${envio.trim()}` : ""}`
            : `Ata salva${novos.length ? `; ${novos.length} ${novos.length === 1 ? "item virou tarefa" : "itens viraram tarefas"}` : ""}.`,
      );
      setTimeout(() => setAviso(""), 8000);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível salvar a ata.");
    } finally {
      setOcupado("");
    }
  };

  const blobDaAta = async (
    st: StatusAta,
    aprovadaPor: string | null,
    aprovadaEm: string | null,
  ) => {
    const { gerarPdfAta } = await import("@/lib/tarefas-pdf");
    return gerarPdfAta({
      empresa: perfil.empresaNome,
      empreendimento: evento.empreendimento_id === emp.id ? emp.nome : "",
      titulo: evento.titulo,
      inicio: evento.inicio,
      fim: evento.fim,
      dia_inteiro: evento.dia_inteiro,
      local: evento.local,
      organizador: nome(evento.organizador_id),
      status: st,
      aprovadaPor: nome(aprovadaPor),
      aprovadaEm,
      presencas,
      assuntos,
      itens: itens.filter(itemValido).map((i) => ({ ...i, responsavel: nome(i.responsavel_id) })),
    });
  };

  const mudarStatus = (acao: "enviar" | "aprovar" | "voltar") => {
    const destino = proximoStatus(status, acao);
    if (acao === "enviar") {
      const f = faltasParaRevisao({ presencas, assuntos, itens });
      if (f.length) return setErro(`Antes de enviar: ${f.join("; ")}.`);
    }
    void salvar(destino);
  };

  const pdf = async () => {
    setOcupado("pdf");
    try {
      const blob = await blobDaAta(status, ata?.aprovada_por ?? null, ata?.aprovada_em ?? null);
      baixarArquivo(
        blob,
        `ata-${dia}-${evento.titulo
          .normalize("NFD")
          .replace(/[^\w]+/g, "-")
          .toLowerCase()}.pdf`,
      );
    } catch {
      setErro("Não foi possível gerar o PDF.");
    } finally {
      setOcupado("");
    }
  };

  const mudarAssunto = (k: number, campos: Partial<Assunto>) =>
    setAssuntos((xs) => xs.map((x, i) => (i === k ? { ...x, ...campos } : x)));

  return (
    <div className="space-y-3">
      <div className="obra-card flex items-start gap-2 p-3">
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Voltar às reuniões"
          onClick={onVoltar}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-lg font-extrabold text-obra-grafite">{evento.titulo}</h2>
          <p className="text-sm text-obra-suave">
            {dataBr(dia)} · {horaEmBrasilia(evento.inicio)}–{horaEmBrasilia(evento.fim)}
            {evento.local ? ` · ${evento.local}` : ""}
          </p>
        </div>
        {ata && <Etiqueta tom={TOM_ATA[status] ?? "aberta"}>{ROTULO_STATUS_ATA[status]}</Etiqueta>}
      </div>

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

      {!ata ? (
        <div className="obra-card space-y-2 p-4 text-center">
          <p className="text-obra-grafite">Esta reunião ainda não tem ata.</p>
          {podeGerir ? (
            <>
              <p className="text-sm text-obra-suave">
                A pauta vem do modelo e já traz as tarefas atrasadas, as restrições do Prazo e as
                pendências marcadas para a reunião.
              </p>
              <button
                type="button"
                className="obra-btn min-h-12 px-5"
                disabled={!!ocupado}
                onClick={() => void comecar()}
              >
                {ocupado ? "Preparando…" : "Começar a ata"}
              </button>
            </>
          ) : (
            <p className="text-sm text-obra-suave">Quem organizou a reunião escreve a ata.</p>
          )}
        </div>
      ) : (
        <>
          <section className="obra-card space-y-2 p-3" aria-label="Presença">
            <h3 className="font-extrabold text-obra-grafite">
              Presença ({presencas.filter((p) => p.presente).length}/{presencas.length})
            </h3>
            <ul className="grid gap-1 sm:grid-cols-2">
              {presencas.map((p, k) => (
                <li key={`${p.perfil_id ?? p.participante_id ?? p.nome}-${k}`}>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={p.presente}
                      disabled={!editavel}
                      onChange={(e) =>
                        setPresencas((xs) =>
                          xs.map((x, i) => (i === k ? { ...x, presente: e.target.checked } : x)),
                        )
                      }
                    />
                    {p.nome}
                  </label>
                </li>
              ))}
            </ul>
            {editavel && (
              <div className="flex gap-2">
                <input
                  className="obra-input"
                  placeholder="Outra pessoa presente"
                  aria-label="Outra pessoa presente"
                  value={avulso}
                  onChange={(e) => setAvulso(e.target.value)}
                />
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                  disabled={!avulso.trim()}
                  onClick={() => {
                    setPresencas((xs) => [...xs, { nome: avulso.trim(), presente: true }]);
                    setAvulso("");
                  }}
                >
                  Incluir
                </button>
              </div>
            )}
          </section>

          <section className="space-y-2" aria-label="Assuntos">
            <h3 className="px-1 font-extrabold text-obra-grafite">Assuntos</h3>
            {assuntos.map((a, k) => (
              <div key={k} className="obra-card space-y-2 p-3">
                <div className="flex items-start gap-2">
                  <input
                    className="obra-input font-bold"
                    aria-label="Assunto"
                    value={a.titulo}
                    disabled={!editavel}
                    onChange={(e) => mudarAssunto(k, { titulo: e.target.value })}
                  />
                  {editavel && (
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label={`Tirar o assunto ${a.titulo}`}
                      onClick={() => setAssuntos((xs) => xs.filter((_, i) => i !== k))}
                    >
                      <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                    </button>
                  )}
                </div>
                <textarea
                  className="obra-input min-h-20 text-sm"
                  aria-label={`Anotações: ${a.titulo}`}
                  placeholder="O que foi discutido"
                  value={a.anotacoes}
                  disabled={!editavel}
                  onChange={(e) => mudarAssunto(k, { anotacoes: e.target.value })}
                />
                <ul className="space-y-1">
                  {a.decisoes.map((d, j) => (
                    <li key={j} className="flex items-center gap-2 text-sm">
                      <span className="rounded-md bg-obra-marca px-1.5 text-[11px] font-extrabold text-obra-dourado-claro">
                        DECISÃO
                      </span>
                      <span className="min-w-0 flex-1 break-words">{d}</span>
                      {editavel && (
                        <button
                          type="button"
                          className="obra-icone-btn"
                          aria-label="Tirar decisão"
                          onClick={() =>
                            mudarAssunto(k, { decisoes: a.decisoes.filter((_, i) => i !== j) })
                          }
                        >
                          <X className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {editavel && (
                  <NovaDecisao
                    onAdicionar={(d) => mudarAssunto(k, { decisoes: [...a.decisoes, d] })}
                  />
                )}
              </div>
            ))}
            {editavel && (
              <button
                type="button"
                className="obra-btn-claro min-h-11 w-full text-sm"
                onClick={() =>
                  setAssuntos((xs) => [
                    ...xs,
                    { titulo: "Novo assunto", anotacoes: "", decisoes: [], origem: "avulso" },
                  ])
                }
              >
                <Plus className="h-4 w-4" aria-hidden /> Assunto
              </button>
            )}
          </section>

          <section className="obra-card space-y-2 p-3" aria-label="Itens de ação">
            <h3 className="font-extrabold text-obra-grafite">
              Itens de ação (viram tarefas ao salvar)
            </h3>
            <ul className="space-y-2">
              {itens.map((it, k) => (
                <li
                  key={it.id ?? `novo-${k}`}
                  className="space-y-1 rounded-xl border border-obra-borda p-2"
                >
                  <input
                    className="obra-input"
                    aria-label="O que fazer"
                    placeholder="O que fazer"
                    value={it.descricao}
                    disabled={!editavel}
                    onChange={(e) =>
                      setItens((xs) =>
                        xs.map((x, i) => (i === k ? { ...x, descricao: e.target.value } : x)),
                      )
                    }
                  />
                  <div className="grid grid-cols-[1fr_9rem_auto] gap-1">
                    <select
                      className="obra-input"
                      aria-label="Responsável"
                      value={it.responsavel_id ?? ""}
                      disabled={!editavel}
                      onChange={(e) =>
                        setItens((xs) =>
                          xs.map((x, i) =>
                            i === k ? { ...x, responsavel_id: e.target.value || null } : x,
                          ),
                        )
                      }
                    >
                      <option value="">Responsável</option>
                      {pessoas.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      className="obra-input"
                      aria-label="Prazo"
                      value={it.prazo ?? ""}
                      disabled={!editavel}
                      onChange={(e) =>
                        setItens((xs) =>
                          xs.map((x, i) => (i === k ? { ...x, prazo: e.target.value || null } : x)),
                        )
                      }
                    />
                    {editavel && !it.tarefa_id ? (
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label="Tirar item"
                        onClick={() => setItens((xs) => xs.filter((_, i) => i !== k))}
                      >
                        <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                  {it.tarefa_id && (
                    <button
                      type="button"
                      className="text-xs font-bold text-obra-acao"
                      onClick={() => onAbrirTarefa(it.tarefa_id!)}
                    >
                      Ver a tarefa criada
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {editavel && (
              <button
                type="button"
                className="obra-btn-claro min-h-11 w-full text-sm"
                onClick={() =>
                  setItens((xs) => [...xs, { descricao: "", responsavel_id: null, prazo: null }])
                }
              >
                <Plus className="h-4 w-4" aria-hidden /> Item de ação
              </button>
            )}
          </section>

          <div className="sticky bottom-2 z-10 flex flex-wrap gap-2 rounded-2xl bg-obra-card p-2 shadow-obra">
            {editavel && (
              <button
                type="button"
                className="obra-btn min-h-12 flex-1 px-4"
                disabled={!!ocupado}
                onClick={() => void salvar()}
              >
                {ocupado === "salvar" ? "Salvando…" : "Salvar"}
              </button>
            )}
            {editavel && status === "rascunho" && (
              <button
                type="button"
                className="obra-btn-claro min-h-12 px-3"
                disabled={!!ocupado}
                onClick={() => mudarStatus("enviar")}
              >
                Enviar para revisão
              </button>
            )}
            {editavel && status === "revisao" && (
              <>
                <button
                  type="button"
                  className="obra-btn min-h-12 px-3"
                  disabled={!!ocupado}
                  onClick={() => mudarStatus("aprovar")}
                >
                  Aprovar
                </button>
                <button
                  type="button"
                  className="obra-btn-claro min-h-12 px-3"
                  disabled={!!ocupado}
                  onClick={() => mudarStatus("voltar")}
                >
                  Voltar para rascunho
                </button>
              </>
            )}
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3"
              disabled={!!ocupado}
              onClick={() => void pdf()}
            >
              <FileDown className="h-4 w-4" aria-hidden />{" "}
              {ocupado === "pdf" ? "Gerando…" : "PDF da ata"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function NovaDecisao({ onAdicionar }: { onAdicionar: (d: string) => void }) {
  const [t, setT] = useState("");
  const ok = () => {
    if (!t.trim()) return;
    onAdicionar(t.trim());
    setT("");
  };
  return (
    <div className="flex gap-2">
      <input
        className="obra-input text-sm"
        placeholder="Decisão tomada"
        aria-label="Nova decisão"
        value={t}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && ok()}
      />
      <button
        type="button"
        className="obra-btn-claro min-h-11 px-3 text-sm"
        disabled={!t.trim()}
        onClick={ok}
      >
        Decisão
      </button>
    </div>
  );
}
