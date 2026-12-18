// Detalhe da tarefa: painel lateral no computador, tela cheia no celular. Campos (responsável,
// equipe, seguidores, prioridade, etiquetas, início, prazo e hora, estimativa, recorrência,
// privada), mover de lista, checklist, anexos, comentários com @menção e histórico.
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, History, Lock, Repeat, Trash2, X } from "lucide-react";
import { Anexos, Checklist, Comentarios } from "@/components/cartao/SecoesCartao";
import { EtiquetaCor } from "@/components/projetos/comum";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { porOrdem } from "@/lib/projetos";
import {
  destinoDoVinculo,
  lerRecorrencia,
  normalizarEtiquetasTarefa,
  PRIORIDADES,
  proximasOcorrencias,
  rotuloRecorrencia,
  ROTULO_ORIGEM,
  ROTULO_VINCULO,
  type Origem,
  type Recorrencia,
  type TipoVinculo,
} from "@/lib/tarefas";
import {
  anexar,
  apagarAnexo,
  apagarComentario,
  apagarItemChecklist,
  apagarTarefa,
  atualizarTarefa,
  carregarDetalhe,
  comentar,
  criarItemChecklist,
  marcarItemChecklist,
  quadroDoCartaoProjeto,
  urlParaBaixar,
  urlsDosArquivos,
  type CamposTarefa,
  type DetalheTarefa as Detalhe,
  type Equipe,
  type Lista,
  type Pessoa,
  type Tarefa,
  type TarefaRow,
} from "@/lib/tarefas-store";
import type { Json } from "@/integrations/supabase/types";
import { SeloPrazoTarefa, type CtxTarefas } from "./comum";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export function DetalheTarefa({
  tarefa,
  listas,
  pessoas,
  equipes,
  ctx,
  podeApagar,
  onFechar,
  onMudou,
  onMover,
  onApagada,
}: {
  tarefa: Tarefa;
  listas: Lista[] | null; // null: a tarefa é de outro quadro (Minhas tarefas)
  pessoas: Pessoa[];
  equipes: Equipe[];
  ctx: CtxTarefas;
  podeApagar: boolean;
  onFechar: () => void;
  onMudou: (t: Partial<Tarefa> & { id: string }) => void;
  onMover?: (tarefaId: string, listaId: string) => void;
  onApagada: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [f, setF] = useState(() => paraForm(tarefa));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p.nome])), [pessoas]);
  const pessoasMencao = useMemo(() => pessoas.map((p) => ({ id: p.id, nome: p.nome })), [pessoas]);
  const mudou = JSON.stringify(f) !== JSON.stringify(paraForm(tarefa));

  useEffect(() => {
    carregarDetalhe(tarefa.id)
      .then(setDetalhe)
      .catch(() => setErro("Não foi possível carregar o detalhe."));
  }, [tarefa.id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  const navigate = useNavigate();
  const abrirOrigem = async () => {
    const quadroId =
      tarefa.vinculo_tipo === "projeto" && tarefa.vinculo_id
        ? await quadroDoCartaoProjeto(tarefa.vinculo_id).catch(() => null)
        : null;
    const destino = destinoDoVinculo(tarefa.vinculo_tipo, tarefa.vinculo_id, { quadroId });
    if (!destino) return;
    const u = new URL(destino, window.location.origin);
    void navigate({ to: u.pathname, search: Object.fromEntries(u.searchParams) as never });
  };

  const salvar = async () => {
    if (!f.titulo.trim()) return setErro("Dê um título à tarefa.");
    if (f.inicio && f.prazo && f.prazo < f.inicio) return setErro("O prazo é antes do início.");
    setSalvando(true);
    setErro("");
    try {
      const campos = doForm(f);
      const r = await atualizarTarefa(tarefa.id, campos);
      onMudou({ ...r, id: tarefa.id });
      setAviso("Salvo.");
      setTimeout(() => setAviso(""), 2000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };

  const rec = f.repete ? recorrenciaDoForm(f) : null;
  const previa = rec && f.prazo ? proximasOcorrencias(rec, f.prazo, 4).slice(1) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-obra-grafite/40"
      role="dialog"
      aria-modal="true"
      aria-label={`Tarefa: ${tarefa.titulo}`}
      onClick={(e) => e.target === e.currentTarget && onFechar()}
    >
      <div className="flex h-full w-full max-w-xl flex-col bg-obra-card shadow-obra">
        <div className="flex items-start gap-2 border-b border-obra-borda p-3">
          <div className="min-w-0 flex-1">
            <SeloPrazoTarefa t={tarefa} agora={ctx.agora} />
            <p className="mt-1 text-xs text-obra-suave">
              {ROTULO_ORIGEM[tarefa.origem as Origem] ?? tarefa.origem}
              {tarefa.vinculo_tipo &&
                ` · ${ROTULO_VINCULO[tarefa.vinculo_tipo as TipoVinculo]}${
                  tarefa.vinculo_rotulo ? `: ${tarefa.vinculo_rotulo}` : ""
                }`}
            </p>
            {tarefa.vinculo_tipo && tarefa.vinculo_id && (
              <button
                type="button"
                className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm font-bold text-obra-acao"
                onClick={() => void abrirOrigem()}
              >
                <ExternalLink className="h-4 w-4" aria-hidden /> Abrir{" "}
                {ROTULO_VINCULO[tarefa.vinculo_tipo as TipoVinculo]?.toLowerCase() ?? "a origem"}
              </button>
            )}
            {tarefa.origem === "ata" && (
              <p className="text-xs text-obra-suave">
                Veio de um item de ação de ata (aba Reuniões e atas).
              </p>
            )}
          </div>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          <section className="space-y-3">
            <label className="obra-label">
              Título
              <input
                className="obra-input mt-1 font-bold"
                value={f.titulo}
                maxLength={200}
                onChange={(e) => setF({ ...f, titulo: e.target.value })}
              />
            </label>
            <label className="obra-label">
              Descrição
              <textarea
                className="obra-input mt-1 min-h-24"
                value={f.descricao}
                maxLength={10000}
                onChange={(e) => setF({ ...f, descricao: e.target.value })}
              />
            </label>

            {listas && onMover && (
              <label className="obra-label">
                Lista
                <select
                  className="obra-input mt-1"
                  value={tarefa.lista_id}
                  onChange={(e) => onMover(tarefa.id, e.target.value)}
                >
                  {[...listas].sort(porOrdem).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                      {l.conclusao ? " (concluída)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="obra-label">
                Responsável
                <select
                  className="obra-input mt-1"
                  value={f.responsavel_id}
                  onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}
                >
                  <option value="">Ninguém (ou a equipe)</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="obra-label">
                Equipe
                <select
                  className="obra-input mt-1"
                  value={f.equipe_id}
                  onChange={(e) => setF({ ...f, equipe_id: e.target.value })}
                >
                  <option value="">Sem equipe</option>
                  {equipes
                    .filter((e) => e.ativo || e.id === f.equipe_id)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                </select>
              </label>
              <label className="obra-label">
                Prioridade
                <select
                  className="obra-input mt-1"
                  value={f.prioridade}
                  onChange={(e) => setF({ ...f, prioridade: e.target.value })}
                >
                  {PRIORIDADES.map((p) => (
                    <option key={p.v} value={p.v}>
                      {p.l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="obra-label">
                Solicitante
                <select
                  className="obra-input mt-1"
                  value={f.solicitante_id}
                  onChange={(e) => setF({ ...f, solicitante_id: e.target.value })}
                >
                  <option value="">—</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="obra-label">
                Início
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={f.inicio}
                  onChange={(e) => setF({ ...f, inicio: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                <label className="obra-label">
                  Prazo
                  <input
                    type="date"
                    className="obra-input mt-1"
                    value={f.prazo}
                    onChange={(e) => setF({ ...f, prazo: e.target.value })}
                  />
                </label>
                <label className="obra-label">
                  Hora
                  <input
                    type="time"
                    className="obra-input mt-1"
                    value={f.prazo_hora}
                    disabled={!f.prazo}
                    onChange={(e) => setF({ ...f, prazo_hora: e.target.value })}
                  />
                </label>
              </div>
              <label className="obra-label">
                Estimativa (horas)
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  inputMode="decimal"
                  className="obra-input mt-1"
                  value={f.estimativa}
                  onChange={(e) => setF({ ...f, estimativa: e.target.value })}
                />
              </label>
              <label className="obra-label">
                Etiquetas (separe por vírgula)
                <input
                  className="obra-input mt-1"
                  value={f.etiquetas}
                  placeholder="Ex.: Banco, Contrato"
                  onChange={(e) => setF({ ...f, etiquetas: e.target.value })}
                />
              </label>
            </div>
            {normalizarEtiquetasTarefa(f.etiquetas).length > 0 && (
              <div className="flex flex-wrap gap-1">
                {normalizarEtiquetasTarefa(f.etiquetas).map((e) => (
                  <EtiquetaCor key={e} nome={e} />
                ))}
              </div>
            )}

            <fieldset className="space-y-2">
              <legend className="obra-label">Seguidores (recebem os avisos)</legend>
              <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                {pessoas.map((p) => {
                  const marcado = f.seguidores.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={marcado}
                      className={`min-h-9 rounded-full border px-3 text-xs font-bold ${
                        marcado
                          ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                          : "border-obra-borda text-obra-suave"
                      }`}
                      onClick={() =>
                        setF({
                          ...f,
                          seguidores: marcado
                            ? f.seguidores.filter((x) => x !== p.id)
                            : [...f.seguidores, p.id],
                        })
                      }
                    >
                      {p.nome}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="space-y-2 rounded-2xl bg-obra-fundo p-3">
              <label className="flex min-h-11 items-center gap-2 font-bold text-obra-grafite">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={f.repete}
                  onChange={(e) => setF({ ...f, repete: e.target.checked })}
                />
                <Repeat className="h-4 w-4" aria-hidden /> Repetir
              </label>
              {f.repete && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="obra-label text-xs">
                      Frequência
                      <select
                        className="obra-input mt-1"
                        value={f.freq}
                        onChange={(e) =>
                          setF({ ...f, freq: e.target.value as Recorrencia["freq"] })
                        }
                      >
                        <option value="diaria">Diária</option>
                        <option value="semanal">Semanal</option>
                        <option value="mensal">Mensal</option>
                      </select>
                    </label>
                    <label className="obra-label text-xs">
                      A cada
                      <input
                        type="number"
                        min={1}
                        max={99}
                        className="obra-input mt-1"
                        value={f.intervalo}
                        onChange={(e) => setF({ ...f, intervalo: Number(e.target.value) || 1 })}
                      />
                    </label>
                  </div>
                  {f.freq === "semanal" && (
                    <div className="flex flex-wrap gap-1" role="group" aria-label="Dias da semana">
                      {DIAS.map((d, i) => {
                        const on = f.dias.includes(i);
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={on}
                            className={`min-h-9 min-w-11 rounded-full border px-2 text-xs font-bold ${
                              on
                                ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                                : "border-obra-borda"
                            }`}
                            onClick={() =>
                              setF({
                                ...f,
                                dias: on ? f.dias.filter((x) => x !== i) : [...f.dias, i].sort(),
                              })
                            }
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {f.freq === "mensal" && (
                    <label className="obra-label text-xs">
                      Dia do mês
                      <input
                        type="number"
                        min={1}
                        max={31}
                        className="obra-input mt-1"
                        value={f.diaMes}
                        onChange={(e) => setF({ ...f, diaMes: e.target.value })}
                      />
                    </label>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="obra-label text-xs">
                      Até (opcional)
                      <input
                        type="date"
                        className="obra-input mt-1"
                        value={f.ate}
                        onChange={(e) => setF({ ...f, ate: e.target.value })}
                      />
                    </label>
                    <label className="mt-5 flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={f.pularFeriados}
                        onChange={(e) => setF({ ...f, pularFeriados: e.target.checked })}
                      />
                      Só dias úteis
                    </label>
                  </div>
                  <p className="text-xs text-obra-suave">
                    {rotuloRecorrencia(rec)}.{" "}
                    {f.prazo
                      ? previa.length
                        ? `Próximas: ${previa.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`).join(", ")}.`
                        : ""
                      : "Defina o prazo: ao concluir, a próxima é criada com o novo prazo."}
                  </p>
                </div>
              )}
            </fieldset>

            <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-obra-grafite">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={f.privada}
                onChange={(e) => setF({ ...f, privada: e.target.checked })}
              />
              <Lock className="h-4 w-4" aria-hidden /> Privada (só eu, o responsável e os
              seguidores)
            </label>

            {erro && (
              <p role="alert" className="obra-alerta-erro">
                {erro}
              </p>
            )}
            <div className="sticky bottom-0 flex gap-2 bg-obra-card py-2">
              <button
                type="button"
                className="obra-btn min-h-12 flex-1"
                disabled={!mudou || salvando}
                onClick={() => void salvar()}
              >
                {salvando ? "Salvando…" : aviso || (mudou ? "Salvar alterações" : "Sem alterações")}
              </button>
              {podeApagar && (
                <button
                  type="button"
                  className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                  aria-label="Excluir tarefa"
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Excluir esta tarefa? Checklist, comentários e anexos vão junto.",
                      )
                    )
                      return;
                    void apagarTarefa(tarefa.id)
                      .then(() => onApagada(tarefa.id))
                      .catch((e: unknown) =>
                        setErro(e instanceof Error ? e.message : "Não foi possível excluir."),
                      );
                  }}
                >
                  <Trash2 className="h-5 w-5" aria-hidden />
                </button>
              )}
            </div>
          </section>

          <Checklist
            itens={detalhe?.checklist ?? null}
            adaptador={{
              criar: (texto, ordem) => criarItemChecklist(tarefa.id, texto, ordem, perfil.id),
              marcar: marcarItemChecklist,
              apagar: apagarItemChecklist,
            }}
            onMudou={(itens) => {
              setDetalhe((d) => (d ? { ...d, checklist: itens } : d));
              onMudou({
                id: tarefa.id,
                checklist: { feitos: itens.filter((i) => i.feito).length, total: itens.length },
              });
            }}
          />
          <Anexos
            anexos={detalhe?.anexos ?? null}
            adaptador={{
              enviar: (f) => anexar(tarefa, f, perfil.id),
              apagar: apagarAnexo,
              urls: urlsDosArquivos,
              abrir: (a) =>
                void urlParaBaixar(a.caminho, a.nome).then((u) => window.open(u, "_blank")),
            }}
            onMudou={(anexos) => {
              setDetalhe((d) => (d ? { ...d, anexos } : d));
              onMudou({ id: tarefa.id, anexos: anexos.length });
            }}
          />
          <Comentarios
            comentarios={detalhe?.comentarios ?? null}
            pessoas={pessoasMencao}
            nomes={nomes}
            usuario={perfil.id}
            podeGerenciar={gerencia(perfil.papel)}
            adaptador={{
              comentar: (texto, mencoes) => comentar(tarefa.id, texto, mencoes, perfil.id),
              apagar: apagarComentario,
            }}
            onMudou={(comentarios) => {
              setDetalhe((d) => (d ? { ...d, comentarios } : d));
              onMudou({ id: tarefa.id, comentarios: comentarios.length });
            }}
          />
          {!!detalhe?.historico.length && (
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
                <History className="h-5 w-5" aria-hidden /> Histórico
              </h3>
              <ol className="space-y-1 text-xs text-obra-suave">
                {detalhe.historico.map((h) => (
                  <li key={h.id}>
                    <span className="font-bold text-obra-grafite">
                      {(h.usuario_id && nomes.get(h.usuario_id)) || "Alguém"}
                    </span>{" "}
                    {textoHistorico(h)} · {dataHora(h.em)}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function textoHistorico(h: { tipo: string; de: string; para: string }) {
  const data = (d: string) =>
    d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "sem prazo";
  switch (h.tipo) {
    case "criada":
      return `criou em ${h.para}`;
    case "lista":
      return `moveu de ${h.de} para ${h.para}`;
    case "responsavel":
      return h.para ? `passou para ${h.para}` : "tirou o responsável";
    case "prazo":
      return `mudou o prazo de ${data(h.de)} para ${data(h.para)}`;
    case "equipe":
      return h.para ? `passou para a equipe ${h.para}` : "tirou a equipe";
    default:
      return h.tipo;
  }
}

// ───────────── formulário ─────────────

function paraForm(t: TarefaRow) {
  const r = lerRecorrencia(t.recorrencia);
  return {
    titulo: t.titulo,
    descricao: t.descricao,
    responsavel_id: t.responsavel_id ?? "",
    equipe_id: t.equipe_id ?? "",
    solicitante_id: t.solicitante_id ?? "",
    seguidores: [...t.seguidores],
    prioridade: t.prioridade,
    etiquetas: t.etiquetas.join(", "),
    inicio: t.inicio ?? "",
    prazo: t.prazo ?? "",
    prazo_hora: t.prazo_hora?.slice(0, 5) ?? "",
    estimativa: t.estimativa_horas === null ? "" : String(t.estimativa_horas),
    privada: t.privada,
    repete: !!r,
    freq: r?.freq ?? ("semanal" as Recorrencia["freq"]),
    intervalo: r?.intervalo ?? 1,
    dias: r?.dias_semana ?? [],
    diaMes: r?.dia_mes ? String(r.dia_mes) : "",
    ate: r?.ate ?? "",
    pularFeriados: r?.pular_feriados ?? false,
  };
}
type Form = ReturnType<typeof paraForm>;

function recorrenciaDoForm(f: Form): Recorrencia {
  return lerRecorrencia({
    freq: f.freq,
    intervalo: f.intervalo,
    dias_semana: f.dias,
    dia_mes: f.diaMes,
    ate: f.ate || null,
    pular_feriados: f.pularFeriados,
  })!;
}

function doForm(f: Form): CamposTarefa {
  const est = f.estimativa.trim() === "" ? null : Number(f.estimativa.replace(",", "."));
  return {
    titulo: f.titulo.trim(),
    descricao: f.descricao,
    responsavel_id: f.responsavel_id || null,
    equipe_id: f.equipe_id || null,
    solicitante_id: f.solicitante_id || null,
    seguidores: f.seguidores,
    prioridade: f.prioridade,
    etiquetas: normalizarEtiquetasTarefa(f.etiquetas),
    inicio: f.inicio || null,
    prazo: f.prazo || null,
    prazo_hora: f.prazo && f.prazo_hora ? f.prazo_hora : null,
    estimativa_horas: est !== null && Number.isFinite(est) && est >= 0 ? est : null,
    privada: f.privada,
    recorrencia: f.repete ? (recorrenciaDoForm(f) as unknown as Json) : null,
  };
}
