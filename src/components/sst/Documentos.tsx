// Documentos de SST: da obra (PGR, área de vivência, elétrico temporário, proteção coletiva, PCMSO,
// emergência, comunicação prévia, CIPA, OS), cada envio uma versão nova com responsável, ART/RRT e
// validade; PGR do canteiro (inventário de riscos com matriz 5×5 e sugestão de revisão quando a obra
// muda de fase); documentos das empreiteiras com validade.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, History, Plus, Trash2 } from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import {
  DOCS_EMPREITEIRA,
  DOCS_OBRA,
  faseAtual,
  gestorSst,
  nivelRisco,
  revisarPgr,
  ROTULO_FASE,
  ROTULO_NIVEL,
  situacaoDocsObra,
  TIPOS_RISCO,
  TOM_NIVEL,
  vencimento,
  type Fase,
} from "@/lib/sst";
import {
  abrirArquivoSst,
  apagarDocEmpreiteira,
  apagarDocObra,
  apagarRisco,
  listarDocsEmpreiteira,
  listarDocsObra,
  listarRiscos,
  novaVersaoDocObra,
  salvarDocEmpreiteira,
  salvarRisco,
  tarefasParaFase,
  type DadosRisco,
  type DocEmpreiteiraRow,
  type DocObraRow,
  type RiscoRow,
} from "@/lib/sst-store";
import { AvisoModelo, SeloValidade, SemObra } from "./comum";

type Secao = "obra" | "pgr" | "empreiteiras";

export function DocumentosSst() {
  const [secao, setSecao] = useState<Secao>("obra");
  const { atual } = useEmpreendimentos();
  return (
    <div className="space-y-3">
      <div className="obra-card p-3">
        <Pilulas
          label="Documentos"
          opcoes={[
            { v: "obra" as const, l: "Da obra" },
            { v: "pgr" as const, l: "PGR (riscos)" },
            { v: "empreiteiras" as const, l: "Empreiteiras" },
          ]}
          valor={secao}
          onChange={setSecao}
        />
      </div>
      {secao === "empreiteiras" ? (
        <DocsEmpreiteiras />
      ) : !atual ? (
        <SemObra />
      ) : secao === "obra" ? (
        <DocsObra obra={atual.id} />
      ) : (
        <Pgr obra={atual.id} />
      )}
    </div>
  );
}

// ───────────── documentos da obra ─────────────

function DocsObra({ obra }: { obra: string }) {
  const perfil = usePerfil();
  const gestor = gestorSst(perfil.papel);
  const [docs, setDocs] = useState<DocObraRow[] | null>(null);
  const [novo, setNovo] = useState<string | null>(null);
  const [historico, setHistorico] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(
    () =>
      listarDocsObra(obra)
        .then(setDocs)
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")),
    [obra],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const sit = useMemo(
    () =>
      situacaoDocsObra(
        (docs ?? []).map((d) => ({ tipo: d.tipo, versao: d.versao, validade: d.validade })),
        hoje,
      ),
    [docs, hoje],
  );
  // o vigente de cada tipo (o mais novo), para mostrar os dados
  const vigente = (tipo: string) =>
    (docs ?? []).filter((d) => d.tipo === tipo).sort((a, b) => b.versao - a.versao)[0];
  if (!docs) return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;
  return (
    <div className="space-y-3">
      {(sit.faltando.length > 0 || sit.vencidos.length > 0 || sit.vencendo.length > 0) && (
        <div className="obra-card space-y-1 border-obra-nc p-3 text-sm">
          <p className="flex items-center gap-2 font-bold text-obra-nc">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Atenção nos documentos
          </p>
          {sit.faltando.length > 0 && (
            <p>
              Faltando:{" "}
              {sit.faltando.map((t) => DOCS_OBRA.find((x) => x.v === t)?.l ?? t).join(", ")}
            </p>
          )}
          {sit.vencidos.length > 0 && (
            <p className="text-obra-nc">
              Vencidos:{" "}
              {sit.vencidos.map((t) => DOCS_OBRA.find((x) => x.v === t)?.l ?? t).join(", ")}
            </p>
          )}
          {sit.vencendo.length > 0 && (
            <p>
              Vencem em 30 dias:{" "}
              {sit.vencendo.map((t) => DOCS_OBRA.find((x) => x.v === t)?.l ?? t).join(", ")}
            </p>
          )}
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <ul className="space-y-2">
        {DOCS_OBRA.map((t) => {
          const d = vigente(t.v);
          const versoes = (docs ?? []).filter((x) => x.tipo === t.v);
          return (
            <li key={t.v} className="obra-card space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-obra-grafite">{t.l}</span>
                  <span className="text-xs text-obra-suave">{t.nr}</span>
                </span>
                {d ? (
                  <SeloValidade validade={d.validade} hoje={hoje} />
                ) : t.obrigatorio ? (
                  <Etiqueta tom="nc">Faltando</Etiqueta>
                ) : null}
              </div>
              {d && (
                <p className="text-sm text-obra-suave">
                  {d.titulo ? `${d.titulo} · ` : ""}versão {d.versao}
                  {d.responsavel ? ` · ${d.responsavel}` : ""}
                  {d.art_rrt ? ` · ART/RRT ${d.art_rrt}` : ""}
                  {d.emissao ? ` · emitido ${dataBr(d.emissao)}` : ""}
                  {d.validade ? ` · vale até ${dataBr(d.validade)}` : ""}
                  {d.fase ? ` · fase ${ROTULO_FASE[d.fase as Fase]}` : ""}
                  {d.arquivo_path && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className="obra-link"
                        onClick={() => void abrirArquivoSst(d.arquivo_path!)}
                      >
                        abrir
                      </button>
                    </>
                  )}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {gestor && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    onClick={() => setNovo(novo === t.v ? null : t.v)}
                  >
                    <Plus className="h-4 w-4" aria-hidden /> {d ? "Nova versão" : "Enviar"}
                  </button>
                )}
                {versoes.length > 1 && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    aria-expanded={historico === t.v}
                    onClick={() => setHistorico(historico === t.v ? null : t.v)}
                  >
                    <History className="h-4 w-4" aria-hidden /> {versoes.length} versões
                  </button>
                )}
              </div>
              {historico === t.v && (
                <ul className="divide-y divide-obra-borda rounded-xl bg-obra-fundo px-3 text-sm">
                  {versoes.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        v{v.versao} {v.titulo} · {dataBr(v.created_at.slice(0, 10))}
                        {v.validade ? ` · até ${dataBr(v.validade)}` : ""}
                      </span>
                      {v.arquivo_path && (
                        <button
                          type="button"
                          className="obra-link min-h-11"
                          onClick={() => void abrirArquivoSst(v.arquivo_path!)}
                        >
                          Abrir
                        </button>
                      )}
                      {gestor && (
                        <button
                          type="button"
                          className="obra-icone-btn"
                          aria-label={`Apagar versão ${v.versao}`}
                          onClick={() => {
                            if (window.confirm(`Apagar a versão ${v.versao}?`))
                              void apagarDocObra(v).then(carregar);
                          }}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {novo === t.v && (
                <NovaVersao
                  obra={obra}
                  tipo={t.v}
                  anterior={d}
                  onSalvo={() => {
                    setNovo(null);
                    void carregar();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NovaVersao({
  obra,
  tipo,
  anterior,
  onSalvo,
}: {
  obra: string;
  tipo: string;
  anterior: DocObraRow | undefined;
  onSalvo: () => void;
}) {
  const perfil = usePerfil();
  const [titulo, setTitulo] = useState(anterior?.titulo ?? "");
  const [responsavel, setResponsavel] = useState(anterior?.responsavel ?? "");
  const [art, setArt] = useState(anterior?.art_rrt ?? "");
  const [emissao, setEmissao] = useState(hojeLocal());
  const [validade, setValidade] = useState("");
  const [fase, setFase] = useState<string>(anterior?.fase ?? "");
  const [obs, setObs] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const salvar = async () => {
    setErro("");
    if (validade && validade < emissao) return setErro("A validade vem antes da emissão.");
    setOcupado(true);
    try {
      await novaVersaoDocObra(
        {
          empreendimento_id: obra,
          tipo,
          titulo: titulo.trim(),
          responsavel: responsavel.trim(),
          art_rrt: art.trim(),
          emissao: emissao || null,
          validade: validade || null,
          observacao: obs.trim(),
          fase: tipo === "pgr" && fase ? fase : null,
        },
        arquivo ? { empresaId: perfil.empresaId, arquivo } : null,
      );
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="obra-label">
          Título (opcional)
          <input
            className="obra-input mt-1"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Responsável técnico
          <input
            className="obra-input mt-1"
            value={responsavel}
            onChange={(e) => setResponsavel(e.target.value)}
          />
        </label>
        <label className="obra-label">
          ART/RRT
          <input className="obra-input mt-1" value={art} onChange={(e) => setArt(e.target.value)} />
        </label>
        {tipo === "pgr" && (
          <label className="obra-label">
            Fase da obra nesta revisão
            <select
              className="obra-input mt-1"
              value={fase}
              onChange={(e) => setFase(e.target.value)}
            >
              <option value="">—</option>
              {(Object.keys(ROTULO_FASE) as Fase[]).map((f) => (
                <option key={f} value={f}>
                  {ROTULO_FASE[f]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="obra-label">
          Emissão
          <input
            type="date"
            className="obra-input mt-1"
            value={emissao}
            onChange={(e) => setEmissao(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Validade / próxima revisão
          <input
            type="date"
            className="obra-input mt-1"
            value={validade}
            onChange={(e) => setValidade(e.target.value)}
          />
        </label>
      </div>
      <label className="obra-label">
        Observação
        <input className="obra-input mt-1" value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
        {arquivo ? arquivo.name : "Arquivo (PDF ou foto)"}
        <input
          type="file"
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn min-h-11 w-full"
        disabled={ocupado}
        onClick={() => void salvar()}
      >
        {ocupado ? "Enviando…" : "Salvar versão"}
      </button>
    </div>
  );
}

// ───────────── PGR: inventário de riscos ─────────────

const riscoVazio = (): DadosRisco => ({
  etapa: "",
  perigo: "",
  fonte: "",
  risco: "",
  tipo: "acidente",
  severidade: 3,
  probabilidade: 3,
  medidas: "",
});

function Pgr({ obra }: { obra: string }) {
  const perfil = usePerfil();
  const gestor = gestorSst(perfil.papel);
  const [riscos, setRiscos] = useState<RiscoRow[] | null>(null);
  const [fase, setFase] = useState<Fase | null>(null);
  const [fasePgr, setFasePgr] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ id: string | null; d: DadosRisco } | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(async () => {
    try {
      const [r, t, docs] = await Promise.all([
        listarRiscos(obra),
        tarefasParaFase(obra),
        listarDocsObra(obra),
      ]);
      setRiscos(r);
      setFase(faseAtual(t, hoje));
      setFasePgr(
        docs.filter((d) => d.tipo === "pgr").sort((a, b) => b.versao - a.versao)[0]?.fase ?? null,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar o PGR.");
    }
  }, [obra, hoje]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const salvar = async () => {
    if (!editando) return;
    if (!editando.d.perigo.trim()) return setErro("Descreva o perigo.");
    try {
      await salvarRisco(editando.id, obra, editando.d, (riscos?.length ?? 0) + 1);
      setEditando(null);
      setErro("");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  const muda = (c: Partial<DadosRisco>) =>
    setEditando((e) => (e ? { ...e, d: { ...e.d, ...c } } : e));
  if (!riscos) return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;
  const ordenados = [...riscos].sort(
    (a, b) =>
      nivelRisco(b.severidade, b.probabilidade).pontos -
      nivelRisco(a.severidade, a.probabilidade).pontos,
  );
  return (
    <div className="space-y-3">
      <AvisoModelo />
      {revisarPgr(fasePgr, fase) && (
        <p className="obra-card flex items-start gap-2 border-obra-laranja p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-obra-laranja-texto" aria-hidden />
          <span>
            O Prazo indica a fase <b>{ROTULO_FASE[fase!]}</b>
            {fasePgr
              ? ` e o PGR vigente é da fase ${ROTULO_FASE[fasePgr as Fase]}`
              : " e o PGR não tem fase"}
            . Sugestão: revisar o inventário de riscos e enviar uma nova versão do PGR em Documentos
            da obra.
          </span>
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {gestor && !editando && (
        <button
          type="button"
          className="obra-btn min-h-12 w-full sm:w-auto"
          onClick={() =>
            setEditando({ id: null, d: { ...riscoVazio(), etapa: fase ? ROTULO_FASE[fase] : "" } })
          }
        >
          <Plus className="h-5 w-5" aria-hidden /> Risco
        </button>
      )}
      {editando && (
        <div className="obra-card space-y-2 border-obra-laranja p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="obra-label">
              Etapa / atividade
              <input
                className="obra-input mt-1"
                value={editando.d.etapa}
                onChange={(e) => muda({ etapa: e.target.value })}
              />
            </label>
            <label className="obra-label">
              Tipo de risco
              <select
                className="obra-input mt-1"
                value={editando.d.tipo}
                onChange={(e) => muda({ tipo: e.target.value })}
              >
                {TIPOS_RISCO.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.l}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Perigo
              <input
                className="obra-input mt-1"
                value={editando.d.perigo}
                placeholder="Ex.: trabalho na borda da laje"
                onChange={(e) => muda({ perigo: e.target.value })}
              />
            </label>
            <label className="obra-label">
              Fonte / circunstância
              <input
                className="obra-input mt-1"
                value={editando.d.fonte}
                onChange={(e) => muda({ fonte: e.target.value })}
              />
            </label>
            <label className="obra-label sm:col-span-2">
              Risco (possível lesão ou agravo)
              <input
                className="obra-input mt-1"
                value={editando.d.risco}
                placeholder="Ex.: queda de altura"
                onChange={(e) => muda({ risco: e.target.value })}
              />
            </label>
            {(["severidade", "probabilidade"] as const).map((k) => (
              <label key={k} className="obra-label">
                {k === "severidade" ? "Severidade (1–5)" : "Probabilidade (1–5)"}
                <select
                  className="obra-input mt-1"
                  value={editando.d[k]}
                  onChange={(e) => muda({ [k]: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="text-sm">
            Nível:{" "}
            <Etiqueta
              tom={TOM_NIVEL[nivelRisco(editando.d.severidade, editando.d.probabilidade).nivel]}
            >
              {ROTULO_NIVEL[nivelRisco(editando.d.severidade, editando.d.probabilidade).nivel]} (
              {nivelRisco(editando.d.severidade, editando.d.probabilidade).pontos})
            </Etiqueta>
          </p>
          <label className="obra-label">
            Medidas de prevenção e controle
            <textarea
              className="obra-input mt-1 min-h-16"
              value={editando.d.medidas}
              onChange={(e) => muda({ medidas: e.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1"
              onClick={() => void salvar()}
            >
              Salvar risco
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setEditando(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {!ordenados.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhum risco no inventário desta obra. Inclua também os riscos ergonômicos e
          psicossociais.
        </p>
      ) : (
        <ul className="space-y-2">
          {ordenados.map((r) => {
            const n = nivelRisco(r.severidade, r.probabilidade);
            return (
              <li key={r.id} className="obra-card space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-bold text-obra-grafite">{r.perigo}</span>
                  <Etiqueta tom={TOM_NIVEL[n.nivel]}>
                    {ROTULO_NIVEL[n.nivel]} ({n.pontos})
                  </Etiqueta>
                </div>
                <p className="text-xs text-obra-suave">
                  {[r.etapa, TIPOS_RISCO.find((t) => t.v === r.tipo)?.l, r.fonte, r.risco]
                    .filter(Boolean)
                    .join(" · ")}
                  {` · S${r.severidade} × P${r.probabilidade}`}
                </p>
                {r.medidas && <p>{r.medidas}</p>}
                {gestor && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="obra-link min-h-11"
                      onClick={() =>
                        setEditando({
                          id: r.id,
                          d: {
                            etapa: r.etapa,
                            perigo: r.perigo,
                            fonte: r.fonte,
                            risco: r.risco,
                            tipo: r.tipo,
                            severidade: r.severidade,
                            probabilidade: r.probabilidade,
                            medidas: r.medidas,
                          },
                        })
                      }
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="obra-link min-h-11 text-obra-nc"
                      onClick={() => {
                        if (window.confirm("Tirar este risco do inventário?"))
                          void apagarRisco(r.id).then(carregar);
                      }}
                    >
                      Apagar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ───────────── empreiteiras ─────────────

function DocsEmpreiteiras() {
  const perfil = usePerfil();
  const gestor = gestorSst(perfil.papel);
  const [docs, setDocs] = useState<DocEmpreiteiraRow[] | null>(null);
  const [emps, setEmps] = useState<Awaited<ReturnType<typeof listarEmpreiteiros>>>([]);
  const [novo, setNovo] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(
    () =>
      listarDocsEmpreiteira()
        .then(setDocs)
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")),
    [],
  );
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then((l) => setEmps(l.filter((e) => e.ativo)))
      .catch(() => undefined);
  }, [carregar]);
  if (!docs) return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;
  if (!emps.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Nenhum empreiteiro cadastrado. Cadastre em Configurações › Empreiteiros.
      </p>
    );
  return (
    <div className="space-y-2">
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {emps.map((e) => {
        const ds = docs.filter((d) => d.empreiteiro_id === e.id);
        const faltam = DOCS_EMPREITEIRA.filter(
          (t) => t.v !== "outro" && t.v !== "cat" && !ds.some((d) => d.tipo === t.v),
        );
        const vencidos = ds.filter((d) => vencimento(d.validade, hoje) === "vencido");
        return (
          <section key={e.id} className="obra-card space-y-2 p-3" aria-label={e.nome}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 flex-1 font-extrabold text-obra-grafite">{e.nome}</h3>
              {faltam.length || vencidos.length ? (
                <Etiqueta tom="nc">
                  {faltam.length ? `${faltam.length} faltando` : ""}
                  {faltam.length && vencidos.length ? " · " : ""}
                  {vencidos.length ? `${vencidos.length} vencido(s)` : ""}
                </Etiqueta>
              ) : (
                <Etiqueta tom="ok">Em dia</Etiqueta>
              )}
            </div>
            {faltam.length > 0 && (
              <p className="text-xs text-obra-suave">
                Faltando: {faltam.map((t) => t.l).join(", ")}
              </p>
            )}
            {ds.length > 0 && (
              <ul className="divide-y divide-obra-borda text-sm">
                {ds.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      {DOCS_EMPREITEIRA.find((t) => t.v === d.tipo)?.l ?? d.tipo}
                      {d.numero ? ` nº ${d.numero}` : ""}
                      {d.validade ? ` · até ${dataBr(d.validade)}` : ""}
                    </span>
                    <SeloValidade validade={d.validade} hoje={hoje} />
                    {d.arquivo_path && (
                      <button
                        type="button"
                        className="obra-link min-h-11"
                        onClick={() => void abrirArquivoSst(d.arquivo_path!)}
                      >
                        Abrir
                      </button>
                    )}
                    {gestor && (
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label="Apagar documento"
                        onClick={() => {
                          if (window.confirm("Apagar este documento?"))
                            void apagarDocEmpreiteira(d).then(carregar);
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {gestor &&
              (novo === e.id ? (
                <NovoDocEmpreiteira
                  empreiteiroId={e.id}
                  onSalvo={() => {
                    setNovo(null);
                    void carregar();
                  }}
                  onCancelar={() => setNovo(null)}
                />
              ) : (
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                  onClick={() => setNovo(e.id)}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Documento
                </button>
              ))}
          </section>
        );
      })}
    </div>
  );
}

function NovoDocEmpreiteira({
  empreiteiroId,
  onSalvo,
  onCancelar,
}: {
  empreiteiroId: string;
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  const perfil = usePerfil();
  const [tipo, setTipo] = useState("pgr");
  const [numero, setNumero] = useState("");
  const [emissao, setEmissao] = useState(hojeLocal());
  const [validade, setValidade] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const salvar = async () => {
    try {
      await salvarDocEmpreiteira(
        {
          empreiteiro_id: empreiteiroId,
          tipo,
          numero: numero.trim(),
          emissao: emissao || null,
          validade: validade || null,
          observacao: "",
        },
        arquivo ? { empresaId: perfil.empresaId, arquivo } : null,
      );
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="obra-label col-span-2">
          Tipo
          <select
            className="obra-input mt-1"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
          >
            {DOCS_EMPREITEIRA.map((t) => (
              <option key={t.v} value={t.v}>
                {t.l}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Número
          <input
            className="obra-input mt-1"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Emissão
          <input
            type="date"
            className="obra-input mt-1"
            value={emissao}
            onChange={(e) => setEmissao(e.target.value)}
          />
        </label>
        <label className="obra-label col-span-2">
          Validade
          <input
            type="date"
            className="obra-input mt-1"
            value={validade}
            onChange={(e) => setValidade(e.target.value)}
          />
        </label>
      </div>
      <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
        {arquivo ? arquivo.name : "Arquivo (PDF ou foto)"}
        <input
          type="file"
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="obra-btn min-h-11 flex-1" onClick={() => void salvar()}>
          Salvar
        </button>
        <button type="button" className="obra-btn-claro min-h-11 px-3" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
