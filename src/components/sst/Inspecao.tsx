// Inspeção de segurança no celular: cada item do modelo com a referência da NR, resposta
// Conforme / Não conforme / Não se aplica; a não conformidade pede gravidade, empreiteiro, observação
// e foto. Ao concluir: nota (% de conformidade), uma ação por NC com prazo pela gravidade, e-mail ao
// empreiteiro e, se houver "grave e iminente", o registro da paralisação da frente (restrição
// "Segurança" no Prazo). A Segurança do Trabalho aprova ou reabre.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertOctagon, Check, FileText, Minus, ShieldCheck, Trash2, X } from "lucide-react";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { baixarArquivo } from "@/lib/pdf";
import { listarPessoasSup } from "@/lib/suprimentos-store";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { CampoFotos } from "@/components/CampoFotos";
import { SignaturePad } from "@/components/SignaturePad";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import {
  gestorSst,
  notaInspecao,
  PRAZO_GRAVIDADE,
  ROTULO_GRAVIDADE,
  TOM_GRAVIDADE,
  trataSst,
  validarConclusao,
  type Gravidade,
  type Resultado,
} from "@/lib/sst";
import {
  acoesDasNaoConformidades,
  apagarInspecao,
  atualizarInspecao,
  avisarEmpreiteiros,
  enviarArquivoSst,
  lerInspecao,
  registrarParalisacao,
  salvarResposta,
  tarefasEmAndamento,
  urlsArquivosSst,
  type InspecaoRow,
  type RespostaRow,
} from "@/lib/sst-store";
import { AvisoModelo } from "./comum";
import { TarefasDoItem } from "@/components/tarefas/TarefasDoItem";

const STATUS: Record<string, { l: string; tom: "aberta" | "andamento" | "ok" }> = {
  rascunho: { l: "Em andamento", tom: "aberta" },
  concluida: { l: "Concluída", tom: "andamento" },
  aprovada: { l: "Aprovada", tom: "ok" },
};

export function Inspecao({
  id,
  empreiteiros,
  onFechar,
  onMudou,
}: {
  id: string;
  empreiteiros: { id: string; nome: string }[];
  onFechar: () => void;
  onMudou: (msg?: string) => void;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const obraNome = atual?.nome ?? "";
  const gestor = gestorSst(perfil.papel);
  const [ins, setIns] = useState<InspecaoRow | null>(null);
  const [resp, setResp] = useState<RespostaRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [obs, setObs] = useState("");
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [paralisar, setParalisar] = useState<RespostaRow[] | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const hoje = hojeLocal();

  const carregar = useCallback(async () => {
    const d = await lerInspecao(id);
    if (!d) return setErro("Inspeção não encontrada.");
    setIns(d.inspecao);
    setResp(d.respostas);
    setObs(d.inspecao.observacoes);
    setAssinatura(d.inspecao.assinatura);
    const fotos = d.respostas.flatMap((r) => r.fotos);
    setUrls(await urlsArquivosSst(fotos).catch(() => ({})));
  }, [id]);
  useEffect(() => {
    void carregar().catch((e: unknown) =>
      setErro(e instanceof Error ? e.message : "Não foi possível abrir a inspeção."),
    );
  }, [carregar]);

  const editavel =
    !!ins &&
    ins.status === "rascunho" &&
    (gestor || (trataSst(perfil.papel) && ins.inspetor_id === perfil.id));
  const nota = useMemo(
    () => notaInspecao(resp.map((r) => ({ resultado: r.resultado as Resultado | null }))),
    [resp],
  );
  const respondidas = resp.filter((r) => r.resultado).length;

  const mudar = async (r: RespostaRow, campos: Partial<RespostaRow>) => {
    const novo = { ...r, ...campos };
    setResp((xs) => xs.map((x) => (x.id === r.id ? novo : x)));
    try {
      await salvarResposta(r.id, campos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a resposta.");
    }
  };
  const responder = (r: RespostaRow, resultado: Resultado) => {
    if (resultado === "NC")
      void mudar(r, {
        resultado,
        gravidade: (r.gravidade ?? "media") as Gravidade,
      });
    else void mudar(r, { resultado, gravidade: null });
  };
  const addFotos = async (r: RespostaRow, arquivos: File[]) => {
    if (!ins) return;
    const caminhos: string[] = [];
    for (const a of arquivos)
      caminhos.push(
        await enviarArquivoSst({
          empresaId: perfil.empresaId,
          obraId: ins.empreendimento_id,
          pasta: `inspecoes/${ins.id}`,
          arquivo: a,
        }),
      );
    const novas = await urlsArquivosSst(caminhos);
    setUrls((u) => ({ ...u, ...novas }));
    await mudar(r, { fotos: [...r.fotos, ...caminhos] });
  };

  const concluir = async () => {
    if (!ins) return;
    const erros = validarConclusao(
      resp.map((r) => ({
        resultado: r.resultado as Resultado | null,
        gravidade: r.gravidade as Gravidade | null,
        texto: r.texto,
      })),
    );
    if (erros.length) return setErro(erros.join(" "));
    setOcupado(true);
    setErro("");
    try {
      await atualizarInspecao(ins.id, { observacoes: obs.trim(), assinatura });
      await atualizarInspecao(ins.id, { status: "concluida" });
      const n = await acoesDasNaoConformidades(ins, resp, (g) =>
        somarDias(hoje, PRAZO_GRAVIDADE[g as Gravidade] ?? 7),
      );
      const partes = [`Inspeção concluída${n ? `: ${n} ação(ões) aberta(s)` : ""}.`];
      if (n)
        await avisarEmpreiteiros(ins.id)
          .then((r) => r.enviados && partes.push(`E-mail enviado a ${r.enviados} empreiteiro(s).`))
          .catch((e: unknown) =>
            partes.push(`E-mail ao empreiteiro não enviado: ${e instanceof Error ? e.message : e}`),
          );
      setAviso(partes.join(" "));
      await carregar();
      onMudou();
      const graves = resp.filter((r) => r.resultado === "NC" && r.gravidade === "grave_iminente");
      if (graves.length) setParalisar(graves);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };

  const status = async (s: "aprovada" | "rascunho") => {
    if (!ins) return;
    try {
      await atualizarInspecao(ins.id, { status: s });
      await carregar();
      onMudou(s === "aprovada" ? "Inspeção aprovada." : "Inspeção reaberta.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mudar a situação.");
    }
  };

  const nomeEmp = (eid: string | null) => empreiteiros.find((e) => e.id === eid)?.nome ?? "";
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label="Inspeção"
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[40rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 space-y-1 border-b border-obra-borda bg-obra-card px-4 py-2">
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
              {ins ? `INS-${String(ins.numero).padStart(4, "0")} · ${ins.modelo_nome}` : "Inspeção"}
            </p>
            {ins && <Etiqueta tom={STATUS[ins.status]!.tom}>{STATUS[ins.status]!.l}</Etiqueta>}
            <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          {ins && (
            <p className="text-xs text-obra-suave">
              {dataBr(ins.data)}
              {ins.local_texto ? ` · ${ins.local_texto}` : ""}
              {ins.empreiteiro_id ? ` · ${nomeEmp(ins.empreiteiro_id)}` : ""} · {respondidas}/
              {resp.length} respondidos · nota{" "}
              <b className="text-obra-grafite">
                {nota === null ? "—" : `${nota.toLocaleString("pt-BR")}%`}
              </b>
            </p>
          )}
        </div>
        <div className="space-y-4 p-4 pb-16">
          <AvisoModelo />
          {ins && ins.status !== "rascunho" && (
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() =>
                void (async () => {
                  const [{ pdfInspecao }, pessoas] = await Promise.all([
                    import("@/lib/sst-pdf"),
                    listarPessoasSup().catch(() => []),
                  ]);
                  const blob = await pdfInspecao({
                    empresa: perfil.empresaNome,
                    obra: obraNome,
                    ins,
                    empreiteiro: nomeEmp(ins.empreiteiro_id),
                    inspetor: pessoas.find((p) => p.id === ins.inspetor_id)?.nome ?? "",
                    respostas: resp.map((r) => ({
                      ...r,
                      empreiteiro: nomeEmp(r.empreiteiro_id),
                      fotos: r.fotos.map((f) => urls[f]).filter((x): x is string => !!x),
                    })),
                  });
                  baixarArquivo(blob, `INS-${String(ins.numero).padStart(4, "0")}.pdf`);
                })().catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."),
                )
              }
            >
              <FileText className="h-4 w-4" aria-hidden /> PDF da inspeção
            </button>
          )}
          {aviso && (
            <p role="status" className="obra-aviso">
              {aviso}
            </p>
          )}
          {!ins ? (
            <p className="text-sm text-obra-suave">{erro || "Carregando…"}</p>
          ) : (
            <>
              <ol className="space-y-3">
                {resp.map((r) => (
                  <li
                    key={r.id}
                    className={`space-y-2 rounded-2xl border p-3 ${r.resultado === "NC" ? "border-obra-nc" : "border-obra-borda"}`}
                  >
                    <p className="text-sm font-bold text-obra-grafite">{r.texto}</p>
                    {r.referencia_nr && (
                      <p className="text-[11px] text-obra-suave">{r.referencia_nr}</p>
                    )}
                    <div
                      role="group"
                      aria-label={`Resposta: ${r.texto}`}
                      className="grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          ["C", "Conforme", Check, "bg-obra-ok text-white"],
                          ["NC", "Não conforme", X, "bg-obra-nc text-white"],
                          ["NA", "Não se aplica", Minus, "bg-obra-suave text-white"],
                        ] as const
                      ).map(([v, l, Icone, cor]) => (
                        <button
                          key={v}
                          type="button"
                          disabled={!editavel}
                          aria-pressed={r.resultado === v}
                          onClick={() => responder(r, v)}
                          className={`flex min-h-12 items-center justify-center gap-1 rounded-xl border text-xs font-bold ${
                            r.resultado === v
                              ? `border-transparent ${cor}`
                              : "border-obra-borda bg-obra-card"
                          }`}
                        >
                          <Icone className="h-4 w-4" aria-hidden /> {l}
                        </button>
                      ))}
                    </div>
                    {r.resultado === "NC" && (
                      <div className="space-y-2">
                        <div
                          role="group"
                          aria-label="Gravidade"
                          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                        >
                          {(Object.keys(ROTULO_GRAVIDADE) as Gravidade[]).map((g) => (
                            <button
                              key={g}
                              type="button"
                              disabled={!editavel}
                              aria-pressed={r.gravidade === g}
                              onClick={() => void mudar(r, { gravidade: g })}
                              className={`min-h-11 rounded-xl border px-2 text-xs font-bold ${
                                r.gravidade === g
                                  ? g === "grave_iminente"
                                    ? "border-transparent bg-obra-nc text-white"
                                    : "border-obra-acao bg-obra-acao text-white"
                                  : "border-obra-borda"
                              }`}
                            >
                              {g === "grave_iminente" && (
                                <AlertOctagon className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                              )}
                              {ROTULO_GRAVIDADE[g]}
                            </button>
                          ))}
                        </div>
                        <select
                          className="field w-full text-sm"
                          aria-label="Empreiteiro responsável"
                          disabled={!editavel}
                          value={r.empreiteiro_id ?? ""}
                          onChange={(e) =>
                            void mudar(r, { empreiteiro_id: e.target.value || null })
                          }
                        >
                          <option value="">Responsável: obra (sem empreiteiro)</option>
                          {empreiteiros.map((e) => (
                            <option key={e.id} value={e.id}>
                              Responsável: {e.nome}
                            </option>
                          ))}
                        </select>
                        <textarea
                          className="obra-input min-h-14 text-sm"
                          aria-label="O que foi encontrado"
                          placeholder="O que foi encontrado"
                          disabled={!editavel}
                          defaultValue={r.observacao}
                          onBlur={(e) =>
                            e.target.value !== r.observacao &&
                            void mudar(r, { observacao: e.target.value })
                          }
                        />
                        <CampoFotos
                          fotos={r.fotos.map((f) => ({ id: f, src: urls[f] ?? "" }))}
                          onAdicionar={(a) => addFotos(r, a)}
                          onRemover={(f) =>
                            void mudar(r, { fotos: r.fotos.filter((x) => x !== f) })
                          }
                          desabilitado={!editavel}
                          destaque
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <label className="obra-label">
                Observações gerais
                <textarea
                  className="obra-input mt-1 min-h-16"
                  value={obs}
                  disabled={!editavel}
                  onChange={(e) => setObs(e.target.value)}
                />
              </label>
              {editavel && (
                <div className="space-y-1">
                  <p className="obra-label">Assinatura de quem inspecionou</p>
                  <SignaturePad value={assinatura} onChange={setAssinatura} />
                </div>
              )}
              {!editavel && ins.assinatura && (
                <img
                  src={ins.assinatura}
                  alt="Assinatura de quem inspecionou"
                  className="h-20 rounded-xl bg-white"
                />
              )}
              {erro && (
                <p role="alert" className="obra-alerta-erro">
                  {erro}
                </p>
              )}
              <TarefasDoItem
                tipo="sst_inspecao"
                id={ins.id}
                rotulo={`INS-${String(ins.numero).padStart(4, "0")} · ${ins.modelo_nome}`}
                titulo={`Tratar não conformidades da INS-${String(ins.numero).padStart(4, "0")} (${ins.modelo_nome})`}
                empreendimentoId={ins.empreendimento_id}
              />
              <div className="flex flex-wrap gap-2">
                {editavel && (
                  <button
                    type="button"
                    className="obra-btn min-h-12 flex-1"
                    disabled={ocupado}
                    onClick={() => void concluir()}
                  >
                    {ocupado ? "Concluindo…" : "Concluir inspeção"}
                  </button>
                )}
                {gestor && ins.status === "concluida" && (
                  <button
                    type="button"
                    className="obra-btn min-h-12 flex-1"
                    onClick={() => void status("aprovada")}
                  >
                    <ShieldCheck className="h-5 w-5" aria-hidden /> Aprovar
                  </button>
                )}
                {gestor && ins.status !== "rascunho" && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-12 px-3"
                    onClick={() => void status("rascunho")}
                  >
                    Reabrir
                  </button>
                )}
                {gestor &&
                  ins.status === "concluida" &&
                  resp.some((r) => r.resultado === "NC" && r.gravidade === "grave_iminente") && (
                    <button
                      type="button"
                      className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                      onClick={() =>
                        setParalisar(
                          resp.filter(
                            (r) => r.resultado === "NC" && r.gravidade === "grave_iminente",
                          ),
                        )
                      }
                    >
                      Paralisar frente
                    </button>
                  )}
                {ins.status === "rascunho" && editavel && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                    aria-label="Apagar a inspeção"
                    onClick={() => {
                      if (window.confirm("Apagar esta inspeção em andamento?"))
                        void apagarInspecao(ins.id).then(() => {
                          onMudou("Inspeção apagada.");
                          onFechar();
                        });
                    }}
                  >
                    <Trash2 className="h-5 w-5" aria-hidden />
                  </button>
                )}
              </div>
              {paralisar && (
                <Paralisar
                  ins={ins}
                  graves={paralisar}
                  hoje={hoje}
                  onFeito={(msg) => {
                    setParalisar(null);
                    setAviso(msg);
                    onMudou(msg);
                  }}
                  onCancelar={() => setParalisar(null)}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// "Grave e iminente": registra a paralisação da frente; abre restrição "Segurança" na tarefa
// escolhida do Prazo (ou nas tarefas do local em andamento hoje) até a liberação.
function Paralisar({
  ins,
  graves,
  hoje,
  onFeito,
  onCancelar,
}: {
  ins: InspecaoRow;
  graves: RespostaRow[];
  hoje: string;
  onFeito: (msg: string) => void;
  onCancelar: () => void;
}) {
  const [tarefas, setTarefas] = useState<Awaited<ReturnType<typeof tarefasEmAndamento>>>([]);
  const [tarefa, setTarefa] = useState("");
  const [descricao, setDescricao] = useState(
    graves
      .map((g) => `${g.texto}${g.observacao ? ` (${g.observacao})` : ""}`)
      .join("; ")
      .slice(0, 900),
  );
  const [erro, setErro] = useState("");
  useEffect(() => {
    tarefasEmAndamento(ins.empreendimento_id, hoje)
      .then(setTarefas)
      .catch(() => setTarefas([]));
  }, [ins.empreendimento_id, hoje]);
  const doLocal = tarefas.filter((t) => !ins.local_id || t.local_id === ins.local_id);
  const registrar = async () => {
    try {
      const n = await registrarParalisacao({
        empreendimento_id: ins.empreendimento_id,
        inspecao_id: ins.id,
        resposta_id: graves[0]?.id ?? null,
        local_id: ins.local_id,
        tarefa_id: tarefa || null,
        descricao: descricao.trim(),
      });
      onFeito(
        `Frente paralisada. ${n ? `Restrição "Segurança" aberta em ${n} tarefa(s) do Prazo.` : "Nenhuma tarefa do Prazo em andamento neste local: escolha a tarefa se quiser a restrição."}`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar.");
    }
  };
  return (
    <section className="space-y-2 rounded-2xl border-2 border-obra-nc p-3" aria-label="Paralisação">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-nc">
        <AlertOctagon className="h-5 w-5" aria-hidden /> Risco grave e iminente: paralisar a frente?
      </h3>
      <p className="text-sm">
        A frente fica parada até a Segurança do Trabalho liberar. Enquanto isso, a tarefa do Prazo
        fica com a restrição “Segurança”.
      </p>
      <label className="obra-label">
        Tarefa do Prazo
        <select
          className="obra-input mt-1"
          value={tarefa}
          onChange={(e) => setTarefa(e.target.value)}
        >
          <option value="">
            {ins.local_id
              ? `Todas em andamento neste local (${doLocal.length})`
              : "Escolha a tarefa"}
          </option>
          {tarefas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="obra-label">
        Motivo
        <textarea
          className="obra-input mt-1 min-h-14"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-1">
        {graves.map((g) => (
          <Etiqueta key={g.id} tom={TOM_GRAVIDADE.grave_iminente}>
            {g.referencia_nr || "Grave"}
          </Etiqueta>
        ))}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn min-h-12 flex-1 bg-obra-nc text-white"
          disabled={!descricao.trim() || (!tarefa && !ins.local_id)}
          onClick={() => void registrar()}
        >
          Registrar paralisação
        </button>
        <button type="button" className="obra-btn-claro min-h-12 px-3" onClick={onCancelar}>
          Agora não
        </button>
      </div>
    </section>
  );
}
