// Ocorrências de SST: acidente com/sem afastamento, incidente, quase acidente e desvio/condição
// insegura. Quem é da obra registra (quem, onde, quando, descrição, fotos, testemunhas, parte do
// corpo, gravidade, CAT, dias perdidos); a gestão SST e o engenheiro investigam (5 porquês ou
// árvore de causas), abrem ações e registram as lições; só a SST encerra. Aparece no RDO do dia.
// eSocial fica fora: exporta os dados em CSV.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, Plus, Trash2, X } from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { CampoFotos } from "@/components/CampoFotos";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { baixarArquivo } from "@/lib/pdf";
import {
  csvOcorrencias,
  ehAcidente,
  gestorSst,
  GRAVIDADES_OCORRENCIA,
  lerInvestigacao,
  ROTULO_ACAO,
  TIPOS_OCORRENCIA,
  trataSst,
  type Investigacao,
  type StatusAcao,
  type TipoOcorrencia,
} from "@/lib/sst";
import {
  acoesDaOcorrencia,
  apagarOcorrencias,
  criarAcao,
  enviarArquivoSst,
  investigarOcorrencia,
  listarOcorrencias,
  listarTrabalhadores,
  salvarOcorrencia,
  urlsArquivosSst,
  type AcaoRow,
  type OcorrenciaRow,
  type Trabalhador,
} from "@/lib/sst-store";
import { SemObra } from "./comum";

const TOM_TIPO: Record<TipoOcorrencia, "nc" | "andamento" | "aberta"> = {
  acidente_com_afastamento: "nc",
  acidente_sem_afastamento: "nc",
  incidente: "andamento",
  quase_acidente: "andamento",
  desvio: "aberta",
};
const ROTULO_STATUS: Record<string, string> = {
  aberta: "Aberta",
  em_investigacao: "Em investigação",
  encerrada: "Encerrada",
};
type Filtro = "abertas" | "acidentes" | "todas";

export function Ocorrencias({
  abrir,
  onAbrir,
}: {
  abrir: string | null;
  onAbrir: (id: string | null) => void;
}) {
  const { atual } = useEmpreendimentos();
  const perfil = usePerfil();
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [lista, setLista] = useState<OcorrenciaRow[] | null>(null);
  const [trabs, setTrabs] = useState<Trabalhador[]>([]);
  const [emps, setEmps] = useState<{ id: string; nome: string; ativo: boolean }[]>([]);
  const [filtro, setFiltro] = useState<Filtro>("abertas");
  const [novo, setNovo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  const carregar = useCallback(async () => {
    if (!obra) return;
    try {
      const [l, t] = await Promise.all([listarOcorrencias(obra), listarTrabalhadores()]);
      setLista(l);
      setTrabs(t.filter((x) => x.obras.includes(obra)));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra]);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then(setEmps)
      .catch(() => undefined);
  }, [carregar]);
  const nomeTrab = useMemo(() => new Map(trabs.map((t) => [t.id, t.nome])), [trabs]);
  const nomeEmp = useMemo(() => new Map(emps.map((e) => [e.id, e.nome])), [emps]);
  if (!obra) return <SemObra />;
  const visiveis = (lista ?? []).filter((o) =>
    filtro === "todas"
      ? true
      : filtro === "acidentes"
        ? ehAcidente(o.tipo)
        : o.status !== "encerrada",
  );
  const exportar = () => {
    const csv = csvOcorrencias(
      (lista ?? []).map((o) => ({
        ...o,
        obra: atual?.nome ?? "",
        trabalhador: (o.trabalhador_id && nomeTrab.get(o.trabalhador_id)) || "",
        empresa: o.empreiteiro_id ? (nomeEmp.get(o.empreiteiro_id) ?? "") : "Própria",
        local: o.local_texto,
      })),
    );
    baixarArquivo(
      new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }),
      `ocorrencias-${hojeLocal()}.csv`,
    );
  };
  const aberta = abrir ? (lista ?? []).find((o) => o.id === abrir) : null;
  // só a Segurança do Trabalho exclui ocorrências (regra do banco)
  const pode = gestorSst(perfil.papel);
  const selecionaveis = pode ? visiveis.map((o) => o.id) : [];
  return (
    <div className="space-y-2">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <div className="min-w-0 flex-1">
          <Pilulas
            label="Ocorrências"
            opcoes={[
              { v: "abertas" as const, l: "Em aberto" },
              { v: "acidentes" as const, l: "Acidentes" },
              { v: "todas" as const, l: "Todas" },
            ]}
            valor={filtro}
            onChange={setFiltro}
          />
        </div>
        <button type="button" className="obra-btn min-h-12 px-4" onClick={() => setNovo(true)}>
          <Plus className="h-5 w-5" aria-hidden /> Registrar
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-12 px-3"
          disabled={!lista?.length}
          onClick={exportar}
          title="Dados para a CAT/eSocial (CSV)"
        >
          <Download className="h-5 w-5" aria-hidden /> CSV
        </button>
        {selecionaveis.length > 0 && <BotaoSelecionar selecao={selecao} className="min-h-12" />}
      </div>
      <BarraSelecao
        selecao={selecao}
        selecionaveis={selecionaveis}
        onExcluir={() => setExcluir([...selecao.ids])}
      />
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhuma ocorrência.</p>
      ) : (
        <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
          <ul className="space-y-2">
            {visiveis.map((o) => (
              <ItemSelecionavel
                key={o.id}
                selecao={selecao}
                id={o.id}
                rotulo={`OC-${String(o.numero).padStart(4, "0")} · ${dataBr(o.data)}`}
                podeExcluir={pode}
                onExcluir={() => setExcluir([o.id])}
              >
                <button
                  type="button"
                  className="obra-card block w-full space-y-1 p-3 text-left hover:border-obra-laranja"
                  onClick={() => onAbrir(o.id)}
                >
                  <span
                    className={`flex flex-wrap items-center gap-2 text-[11px] font-bold text-obra-suave ${pode && !selecao.ativo ? "pr-12" : ""}`}
                  >
                    <span>OC-{String(o.numero).padStart(4, "0")}</span>
                    <span>· {dataBr(o.data)}</span>
                    <span className="ml-auto flex gap-1">
                      <Etiqueta tom={TOM_TIPO[o.tipo as TipoOcorrencia] ?? "aberta"}>
                        {TIPOS_OCORRENCIA.find((t) => t.v === o.tipo)?.l ?? o.tipo}
                      </Etiqueta>
                      <Etiqueta tom={o.status === "encerrada" ? "ok" : "andamento"}>
                        {ROTULO_STATUS[o.status] ?? o.status}
                      </Etiqueta>
                    </span>
                  </span>
                  <span className="block break-words text-sm font-bold text-obra-grafite [overflow-wrap:anywhere]">
                    {o.descricao}
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {[
                      o.trabalhador_id && nomeTrab.get(o.trabalhador_id),
                      o.local_texto,
                      o.dias_perdidos ? `${o.dias_perdidos} dia(s) perdido(s)` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              </ItemSelecionavel>
            ))}
          </ul>
        </AreaSelecao>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={
            excluir.length === 1
              ? "Excluir esta ocorrência?"
              : `Excluir ${excluir.length} ocorrências?`
          }
          texto="Investigação, fotos e as ações ligadas a ela são apagadas junto. Acidentes informados na CAT/eSocial devem continuar registrados."
          quantidade={excluir.length}
          excluir={() => apagarOcorrencias(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setAviso(m);
            selecao.sair();
            void carregar();
          }}
        />
      )}
      {(novo || aberta) && (
        <FichaOcorrencia
          key={aberta?.id ?? "nova"}
          o={aberta ?? null}
          obra={obra}
          trabs={trabs}
          emps={emps.filter((e) => e.ativo || e.id === aberta?.empreiteiro_id)}
          onFechar={() => {
            setNovo(false);
            onAbrir(null);
          }}
          onMudou={async (msg, id) => {
            setAviso(msg);
            setNovo(false);
            await carregar();
            if (id) onAbrir(id);
          }}
        />
      )}
    </div>
  );
}

function FichaOcorrencia({
  o,
  obra,
  trabs,
  emps,
  onFechar,
  onMudou,
}: {
  o: OcorrenciaRow | null;
  obra: string;
  trabs: Trabalhador[];
  emps: { id: string; nome: string }[];
  onFechar: () => void;
  onMudou: (msg: string, id?: string) => Promise<void>;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const gestor = gestorSst(perfil.papel);
  const trata = trataSst(perfil.papel);
  const editavel =
    !o ||
    (o.status !== "encerrada" &&
      (trata || (o.registrado_por === perfil.id && o.status === "aberta")));
  const [tipo, setTipo] = useState<TipoOcorrencia>((o?.tipo as TipoOcorrencia) ?? "quase_acidente");
  const [data, setData] = useState(o?.data ?? hojeLocal());
  const [hora, setHora] = useState(o?.hora?.slice(0, 5) ?? "");
  const [local, setLocal] = useState(o?.local_texto ?? "");
  const [trab, setTrab] = useState(o?.trabalhador_id ?? "");
  const [emp, setEmp] = useState(o?.empreiteiro_id ?? "");
  const [descricao, setDescricao] = useState(o?.descricao ?? "");
  const [parte, setParte] = useState(o?.parte_corpo ?? "");
  const [gravidade, setGravidade] = useState(o?.gravidade ?? "leve");
  const [cat, setCat] = useState(o?.cat_emitida ?? false);
  const [catNum, setCatNum] = useState(o?.cat_numero ?? "");
  const [dias, setDias] = useState(String(o?.dias_perdidos ?? 0));
  const [debitados, setDebitados] = useState(String(o?.dias_debitados ?? 0));
  const [testemunhas, setTestemunhas] = useState(o?.testemunhas ?? "");
  const [fotos, setFotos] = useState<string[]>(o?.fotos ?? []);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (o?.fotos.length)
      urlsArquivosSst(o.fotos)
        .then(setUrls)
        .catch(() => undefined);
  }, [o]);
  const acidente = ehAcidente(tipo);
  const addFotos = async (arqs: File[]) => {
    const novos: string[] = [];
    for (const a of arqs)
      novos.push(
        await enviarArquivoSst({
          empresaId: perfil.empresaId,
          obraId: obra,
          pasta: "ocorrencias",
          arquivo: a,
        }),
      );
    setUrls({ ...urls, ...(await urlsArquivosSst(novos)) });
    setFotos((f) => [...f, ...novos]);
  };
  const salvar = async () => {
    if (!descricao.trim()) return setErro("Descreva o que aconteceu.");
    if (cat && !catNum.trim()) return setErro("Informe o número da CAT.");
    setOcupado(true);
    setErro("");
    try {
      const id = await salvarOcorrencia(o?.id ?? null, obra, perfil.id, {
        tipo,
        data,
        hora: hora || null,
        local_texto: local.trim(),
        trabalhador_id: trab || null,
        empreiteiro_id: emp || null,
        descricao: descricao.trim(),
        parte_corpo: parte.trim(),
        gravidade,
        cat_emitida: cat,
        cat_numero: catNum.trim(),
        dias_perdidos: Math.max(0, Number(dias) || 0),
        dias_debitados: Math.max(0, Number(debitados) || 0),
        testemunhas: testemunhas.trim(),
        fotos,
      });
      await onMudou(
        o ? "Ocorrência salva." : "Ocorrência registrada. Ela aparece no RDO do dia.",
        id,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  const t = trabs.find((x) => x.id === trab);
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label="Ocorrência"
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[38rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
            {o ? `OC-${String(o.numero).padStart(4, "0")}` : "Registrar ocorrência"}
          </h2>
          {o && (
            <Etiqueta tom={o.status === "encerrada" ? "ok" : "andamento"}>
              {ROTULO_STATUS[o.status] ?? o.status}
            </Etiqueta>
          )}
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-16">
          <section className="space-y-3" aria-label="O que aconteceu">
            <div role="group" aria-label="Tipo" className="grid grid-cols-2 gap-2">
              {TIPOS_OCORRENCIA.map((x) => (
                <button
                  key={x.v}
                  type="button"
                  disabled={!editavel}
                  aria-pressed={tipo === x.v}
                  onClick={() => setTipo(x.v)}
                  className={`min-h-12 rounded-xl border px-2 text-sm font-bold ${tipo === x.v ? "border-obra-acao bg-obra-acao text-white" : "border-obra-borda"}`}
                >
                  {x.l}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Data
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={data}
                  disabled={!editavel}
                  onChange={(e) => setData(e.target.value)}
                />
              </label>
              <label className="obra-label">
                Hora
                <input
                  type="time"
                  className="obra-input mt-1"
                  value={hora}
                  disabled={!editavel}
                  onChange={(e) => setHora(e.target.value)}
                />
              </label>
            </div>
            <label className="obra-label">
              Onde
              <input
                className="obra-input mt-1"
                value={local}
                disabled={!editavel}
                placeholder="Ex.: 3º pavimento, fachada leste"
                onChange={(e) => setLocal(e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Quem (trabalhador)
                <select
                  className="obra-input mt-1"
                  value={trab}
                  disabled={!editavel}
                  onChange={(e) => {
                    setTrab(e.target.value);
                    const x = trabs.find((y) => y.id === e.target.value);
                    if (x) setEmp(x.empreiteiro_id ?? "");
                  }}
                >
                  <option value="">—</option>
                  {trabs.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="obra-label">
                Empresa
                <select
                  className="obra-input mt-1"
                  value={emp}
                  disabled={!editavel}
                  onChange={(e) => setEmp(e.target.value)}
                >
                  <option value="">Própria</option>
                  {emps.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {t && t.situacao === "bloqueado" && (
              <p className="rounded-xl bg-obra-nc-fundo p-2 text-xs font-bold text-obra-nc">
                Atenção: {t.nome} estava bloqueado ({t.motivos.join(", ")}).
              </p>
            )}
            <label className="obra-label">
              O que aconteceu
              <textarea
                className="obra-input mt-1 min-h-20"
                value={descricao}
                disabled={!editavel}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </label>
            {acidente && (
              <div className="grid grid-cols-2 gap-2">
                <label className="obra-label">
                  Parte do corpo atingida
                  <input
                    className="obra-input mt-1"
                    value={parte}
                    disabled={!editavel}
                    onChange={(e) => setParte(e.target.value)}
                  />
                </label>
                <label className="obra-label">
                  Gravidade
                  <select
                    className="obra-input mt-1"
                    value={gravidade}
                    disabled={!editavel}
                    onChange={(e) => setGravidade(e.target.value)}
                  >
                    {GRAVIDADES_OCORRENCIA.map((g) => (
                      <option key={g.v} value={g.v}>
                        {g.l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="obra-label">
                  Dias perdidos
                  <input
                    className="obra-input mt-1"
                    inputMode="numeric"
                    value={dias}
                    disabled={!editavel}
                    onChange={(e) => setDias(e.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <label className="obra-label">
                  Dias debitados (NBR 14280)
                  <input
                    className="obra-input mt-1"
                    inputMode="numeric"
                    value={debitados}
                    disabled={!editavel}
                    onChange={(e) => setDebitados(e.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={cat}
                    disabled={!editavel}
                    onChange={(e) => setCat(e.target.checked)}
                  />
                  CAT emitida
                </label>
                {cat && (
                  <label className="obra-label col-span-2">
                    Nº da CAT
                    <input
                      className="obra-input mt-1"
                      value={catNum}
                      disabled={!editavel}
                      onChange={(e) => setCatNum(e.target.value)}
                    />
                  </label>
                )}
              </div>
            )}
            <label className="obra-label">
              Testemunhas
              <input
                className="obra-input mt-1"
                value={testemunhas}
                disabled={!editavel}
                onChange={(e) => setTestemunhas(e.target.value)}
              />
            </label>
            <CampoFotos
              fotos={fotos.map((f) => ({ id: f, src: urls[f] ?? "" }))}
              onAdicionar={addFotos}
              onRemover={(f) => setFotos((x) => x.filter((y) => y !== f))}
              desabilitado={!editavel}
            />
            {erro && (
              <p role="alert" className="obra-alerta-erro">
                {erro}
              </p>
            )}
            {editavel && (
              <button
                type="button"
                className="obra-btn min-h-12 w-full"
                disabled={ocupado}
                onClick={() => void salvar()}
              >
                {ocupado ? "Salvando…" : o ? "Salvar" : "Registrar ocorrência"}
              </button>
            )}
          </section>
          {o && (
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() =>
                void (async () => {
                  const [{ pdfOcorrencia }, acoes] = await Promise.all([
                    import("@/lib/sst-pdf"),
                    acoesDaOcorrencia(o.id),
                  ]);
                  const blob = await pdfOcorrencia({
                    empresa: perfil.empresaNome,
                    obra: atual?.nome ?? "",
                    o,
                    trabalhador: trabs.find((x) => x.id === o.trabalhador_id)?.nome ?? "",
                    empresaTrab: o.empreiteiro_id
                      ? (emps.find((e) => e.id === o.empreiteiro_id)?.nome ?? "")
                      : "Própria",
                    acoes,
                    fotos: o.fotos.map((f) => urls[f]).filter((x): x is string => !!x),
                  });
                  baixarArquivo(blob, `OC-${String(o.numero).padStart(4, "0")}.pdf`);
                })().catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."),
                )
              }
            >
              <FileText className="h-4 w-4" aria-hidden /> PDF da ocorrência
            </button>
          )}
          {o && trata && (
            <InvestigacaoOcorrencia o={o} gestor={gestor} emps={emps} onMudou={onMudou} />
          )}
          {o && !trata && o.licoes && (
            <section className="space-y-1">
              <h3 className="font-extrabold text-obra-grafite">Lições aprendidas</h3>
              <p className="text-sm">{o.licoes}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function InvestigacaoOcorrencia({
  o,
  gestor,
  emps,
  onMudou,
}: {
  o: OcorrenciaRow;
  gestor: boolean;
  emps: { id: string; nome: string }[];
  onMudou: (msg: string, id?: string) => Promise<void>;
}) {
  const [inv, setInv] = useState<Investigacao>(lerInvestigacao(o.investigacao));
  const [licoes, setLicoes] = useState(o.licoes);
  const [acoes, setAcoes] = useState<AcaoRow[]>([]);
  const [novaAcao, setNovaAcao] = useState("");
  const [prazo, setPrazo] = useState(somarDias(hojeLocal(), 15));
  const [empAcao, setEmpAcao] = useState(o.empreiteiro_id ?? "");
  const [erro, setErro] = useState("");
  const fechada = o.status === "encerrada";
  const carregarAcoes = useCallback(
    () =>
      acoesDaOcorrencia(o.id)
        .then(setAcoes)
        .catch(() => undefined),
    [o.id],
  );
  useEffect(() => {
    void carregarAcoes();
  }, [carregarAcoes]);
  const salvar = async (status?: "em_investigacao" | "encerrada") => {
    setErro("");
    try {
      await investigarOcorrencia(o.id, {
        investigacao: {
          ...inv,
          porques: inv.porques.map((p) => p.trim()),
          causas: inv.causas.filter((c) => c.trim()),
        } as never,
        licoes: licoes.trim(),
        ...(status
          ? { status }
          : o.status === "aberta"
            ? { status: "em_investigacao" as const }
            : {}),
      });
      await onMudou(status === "encerrada" ? "Ocorrência encerrada." : "Investigação salva.", o.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <section
      className="space-y-3 rounded-2xl border border-obra-borda p-3"
      aria-label="Investigação"
    >
      <h3 className="font-extrabold text-obra-grafite">Investigação</h3>
      <Pilulas
        label="Método"
        opcoes={[
          { v: "5porques" as const, l: "5 porquês" },
          { v: "arvore" as const, l: "Árvore de causas" },
        ]}
        valor={inv.metodo}
        onChange={(m) => !fechada && setInv({ ...inv, metodo: m })}
      />
      {inv.metodo === "5porques" ? (
        <ol className="space-y-2">
          {inv.porques.map((p, k) => (
            <li key={k}>
              <label className="obra-label">
                {k + 1}º por quê?
                <input
                  className="obra-input mt-1"
                  value={p}
                  disabled={fechada}
                  onChange={(e) =>
                    setInv({
                      ...inv,
                      porques: inv.porques.map((x, j) => (j === k ? e.target.value : x)),
                    })
                  }
                />
              </label>
            </li>
          ))}
        </ol>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-obra-suave">
            Liste os fatos e antecedentes, do acidente para trás (o que precisou acontecer antes).
          </p>
          {inv.causas.map((c, k) => (
            <div key={k} className="flex gap-2">
              <input
                className="obra-input"
                aria-label={`Fato ${k + 1}`}
                value={c}
                disabled={fechada}
                onChange={(e) =>
                  setInv({
                    ...inv,
                    causas: inv.causas.map((x, j) => (j === k ? e.target.value : x)),
                  })
                }
              />
              {!fechada && (
                <button
                  type="button"
                  className="obra-icone-btn"
                  aria-label="Tirar fato"
                  onClick={() => setInv({ ...inv, causas: inv.causas.filter((_, j) => j !== k) })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          ))}
          {!fechada && (
            <button
              type="button"
              className="obra-link min-h-11 text-sm"
              onClick={() => setInv({ ...inv, causas: [...inv.causas, ""] })}
            >
              + Fato
            </button>
          )}
        </div>
      )}
      <label className="obra-label">
        Causa raiz
        <textarea
          className="obra-input mt-1 min-h-14"
          value={inv.causa_raiz}
          disabled={fechada}
          onChange={(e) => setInv({ ...inv, causa_raiz: e.target.value })}
        />
      </label>
      <label className="obra-label">
        Lições aprendidas
        <textarea
          className="obra-input mt-1 min-h-14"
          value={licoes}
          disabled={fechada}
          onChange={(e) => setLicoes(e.target.value)}
        />
      </label>
      <div className="space-y-2">
        <h4 className="text-sm font-extrabold text-obra-grafite">Ações</h4>
        {acoes.map((a) => (
          <p key={a.id} className="text-sm">
            AC-{String(a.numero).padStart(4, "0")} · {a.descricao}
            {a.prazo ? ` · ${dataBr(a.prazo)}` : ""} · {ROTULO_ACAO[a.status as StatusAcao]}
          </p>
        ))}
        {!fechada && (
          <div className="grid gap-2 sm:grid-cols-[1fr_9rem]">
            <input
              className="obra-input"
              aria-label="Nova ação"
              placeholder="Nova ação"
              value={novaAcao}
              onChange={(e) => setNovaAcao(e.target.value)}
            />
            <input
              type="date"
              className="obra-input"
              aria-label="Prazo"
              value={prazo}
              onChange={(e) => setPrazo(e.target.value)}
            />
            <select
              className="obra-input sm:col-span-2"
              aria-label="Empreiteiro"
              value={empAcao}
              onChange={(e) => setEmpAcao(e.target.value)}
            >
              <option value="">Responsável: obra</option>
              {emps.map((e) => (
                <option key={e.id} value={e.id}>
                  Responsável: {e.nome}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 sm:col-span-2"
              disabled={!novaAcao.trim()}
              onClick={() =>
                void criarAcao({
                  empreendimento_id: o.empreendimento_id,
                  origem: "ocorrencia",
                  ocorrencia_id: o.id,
                  descricao: novaAcao.trim(),
                  prazo: prazo || null,
                  responsavel_texto: "",
                  empreiteiro_id: empAcao || null,
                })
                  .then(() => {
                    setNovaAcao("");
                    return carregarAcoes();
                  })
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível criar a ação."),
                  )
              }
            >
              <Plus className="h-4 w-4" aria-hidden /> Ação
            </button>
          </div>
        )}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {!fechada && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="obra-btn-claro min-h-12 flex-1"
            onClick={() => void salvar()}
          >
            Salvar investigação
          </button>
          {gestor && (
            <button
              type="button"
              className="obra-btn min-h-12 flex-1"
              onClick={() => void salvar("encerrada")}
            >
              Encerrar ocorrência
            </button>
          )}
        </div>
      )}
      {fechada && gestor && (
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3"
          onClick={() =>
            void investigarOcorrencia(o.id, { status: "em_investigacao" }).then(() =>
              onMudou("Ocorrência reaberta.", o.id),
            )
          }
        >
          Reabrir
        </button>
      )}
    </section>
  );
}
