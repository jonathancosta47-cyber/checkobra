// Revisões de arquivos de projeto por disciplina: a revisão vigente de cada documento em destaque,
// as anteriores (e substituídas) esmaecidas. Envia e altera admin/engenheiro.
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Download, FileText, FileUp, Plus, Trash2 } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { formatarTamanho } from "@/lib/bim";
import { ehPdf } from "@/lib/pdf-projetos";
import { ExcluirDocumentos } from "./ExcluirDocumentos";
import {
  proximaRevisaoDoc,
  revisoesPorDocumento,
  rotuloStatusRevisao,
  STATUS_REVISAO,
  type StatusRevisao,
} from "@/lib/projetos";
import {
  atualizarRevisao,
  criarRevisao,
  listarDisciplinas,
  listarRevisoes,
  urlParaBaixar,
  type DisciplinaRow,
  type RevisaoRow,
} from "@/lib/projetos-store";

const TOM: Record<StatusRevisao, "ok" | "nc" | "andamento" | "aberta"> = {
  aprovado: "ok",
  para_aprovacao: "andamento",
  em_elaboracao: "aberta",
  substituido: "aberta",
};

export function TelaRevisoes({
  emp,
  embutido = false,
}: {
  emp: Empreendimento;
  embutido?: boolean;
}) {
  const perfil = usePerfil();
  const pode = gerencia(perfil.papel);
  const [revs, setRevs] = useState<RevisaoRow[] | null>(null);
  const [disciplinas, setDisciplinas] = useState<DisciplinaRow[]>([]);
  const [filtroDisc, setFiltroDisc] = useState("");
  const [nova, setNova] = useState<{ codigo?: string; disciplina?: string } | null>(null);
  const [erro, setErro] = useState("");
  const [apagando, setApagando] = useState<RevisaoRow | null>(null);
  const carregar = () =>
    Promise.all([listarRevisoes(emp.id), listarDisciplinas(emp.id)])
      .then(([r, d]) => {
        setRevs(r);
        setDisciplinas(d);
      })
      .catch(() => setErro("Não foi possível carregar as revisões."));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);

  const docs = useMemo(() => revisoesPorDocumento(revs ?? []), [revs]);
  const grupos = useMemo(() => {
    const ordem = [...disciplinas.map((d) => d.id), null];
    return ordem
      .map((id) => ({
        disciplina: disciplinas.find((d) => d.id === id) ?? null,
        docs: docs.filter((d) => (d.disciplina_id ?? null) === id),
      }))
      .filter((g) => g.docs.length && (!filtroDisc || (g.disciplina?.id ?? "sem") === filtroDisc));
  }, [docs, disciplinas, filtroDisc]);

  const mudarStatus = async (r: RevisaoRow, status: string) => {
    try {
      await atualizarRevisao(r.id, { status });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível alterar.");
    }
  };

  return (
    <div className={`relative z-10 space-y-3 ${embutido ? "" : "-mt-7"}`}>
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        {!embutido && (
          <Link to="/projetos" className="obra-icone-btn" aria-label="Voltar a Projetos">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Link>
        )}
        <label className="min-w-0 flex-1">
          <span className="sr-only">Disciplina</span>
          <select
            className="field w-full text-sm font-semibold"
            value={filtroDisc}
            onChange={(e) => setFiltroDisc(e.target.value)}
          >
            <option value="">Todas as disciplinas</option>
            {disciplinas.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
            <option value="sem">Sem disciplina</option>
          </select>
        </label>
        {pode && !nova && (
          <button type="button" className="obra-btn min-h-12 px-4" onClick={() => setNova({})}>
            <Plus className="h-5 w-5" aria-hidden /> Nova revisão
          </button>
        )}
      </div>
      {nova && (
        <FormRevisao
          emp={emp}
          disciplinas={disciplinas}
          revs={revs ?? []}
          inicial={nova}
          usuario={perfil.id}
          onFim={() => {
            setNova(null);
            void carregar();
          }}
          onCancelar={() => setNova(null)}
        />
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {revs === null && !erro && (
        <p role="status" className="obra-card p-5 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {revs?.length === 0 && (
        <p className="obra-card p-5 text-center text-obra-suave">
          Nenhuma revisão registrada ainda.
        </p>
      )}
      {grupos.map((g) => (
        <section key={g.disciplina?.id ?? "sem"} className="obra-card overflow-hidden">
          <h2 className="flex items-center gap-2 border-b border-obra-borda px-4 py-3 font-extrabold text-obra-grafite">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: g.disciplina?.cor ?? "#94a3b8" }}
              aria-hidden
            />
            {g.disciplina?.nome ?? "Sem disciplina"}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase text-obra-suave">
                <tr>
                  <th className="px-4 py-2">Documento</th>
                  <th className="px-2 py-2">Revisão</th>
                  <th className="px-2 py-2">Data</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Arquivo</th>
                  {pode && (
                    <th className="px-2 py-2">
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {g.docs.flatMap((d) =>
                  [d.vigente, ...d.anteriores].map((r, i) => (
                    <tr
                      key={r.id}
                      className={`border-t border-obra-borda ${
                        i === 0 ? "bg-obra-bege/40" : "opacity-55"
                      }`}
                    >
                      <td className="px-4 py-2">
                        {i === 0 ? (
                          <>
                            <span className="block font-extrabold text-obra-grafite">
                              {d.codigo}
                            </span>
                            {d.titulo && (
                              <span className="block break-words text-xs text-obra-suave [overflow-wrap:anywhere]">
                                {d.titulo}
                              </span>
                            )}
                            <span className="text-[11px] font-bold uppercase text-obra-laranja-texto">
                              Vigente
                            </span>
                          </>
                        ) : (
                          <span className="pl-3 text-xs text-obra-suave">↳ anterior</span>
                        )}
                      </td>
                      <td className="px-2 py-2 font-bold">{r.revisao}</td>
                      <td className="px-2 py-2">{dataBr(r.data)}</td>
                      <td className="px-2 py-2">
                        {pode ? (
                          <select
                            aria-label={`Status da ${d.codigo} ${r.revisao}`}
                            className="field text-xs"
                            value={r.status}
                            onChange={(e) => void mudarStatus(r, e.target.value)}
                          >
                            {STATUS_REVISAO.map((s) => (
                              <option key={s.v} value={s.v}>
                                {s.l}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Etiqueta tom={TOM[r.status as StatusRevisao] ?? "aberta"}>
                            {rotuloStatusRevisao(r.status)}
                          </Etiqueta>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        {r.arquivo_path && ehPdf(r.arquivo_nome) ? (
                          <div className="flex items-center gap-1">
                            <Link
                              to="/projetos/documentos/$id"
                              params={{ id: r.id }}
                              className="flex min-h-11 items-center gap-1 text-xs font-bold text-obra-acao underline"
                            >
                              <FileText className="h-4 w-4" aria-hidden />
                              <span className="max-w-48 break-words [overflow-wrap:anywhere]">
                                Abrir {r.arquivo_nome}
                              </span>
                            </Link>
                            <button
                              type="button"
                              className="obra-icone-btn h-10 w-10"
                              aria-label={`Baixar ${r.arquivo_nome}`}
                              onClick={() =>
                                void urlParaBaixar(r.arquivo_path!, r.arquivo_nome).then(
                                  (u) => (window.location.href = u),
                                )
                              }
                            >
                              <Download className="h-4 w-4" aria-hidden />
                            </button>
                          </div>
                        ) : r.arquivo_path ? (
                          <button
                            type="button"
                            className="flex min-h-11 items-center gap-1 text-xs font-bold text-obra-info"
                            onClick={() =>
                              void urlParaBaixar(r.arquivo_path!, r.arquivo_nome || "arquivo").then(
                                (u) => (window.location.href = u),
                              )
                            }
                          >
                            <Download className="h-4 w-4" aria-hidden />
                            <span className="max-w-48 break-words [overflow-wrap:anywhere]">
                              {r.arquivo_nome}
                            </span>
                            <span className="text-obra-suave">{formatarTamanho(r.tamanho)}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-obra-suave">—</span>
                        )}
                      </td>
                      {pode && (
                        <td className="px-2 py-2">
                          <div className="flex gap-1">
                            {i === 0 && (
                              <button
                                type="button"
                                className="obra-btn-claro min-h-11 px-2 text-xs"
                                onClick={() =>
                                  setNova({ codigo: d.codigo, disciplina: d.disciplina_id ?? "" })
                                }
                              >
                                Nova revisão
                              </button>
                            )}
                            <button
                              type="button"
                              className="obra-icone-btn"
                              aria-label={`Apagar ${d.codigo} ${r.revisao}`}
                              onClick={() => setApagando(r)}
                            >
                              <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {apagando && (
        <ExcluirDocumentos
          titulo={`Excluir ${apagando.codigo} ${apagando.revisao}?`}
          opcoes={[
            {
              rotulo: "Excluir",
              detalhe: [apagando.titulo, apagando.arquivo_nome].filter(Boolean).join(" · "),
              revisoes: [apagando],
            },
          ]}
          onCancelar={() => setApagando(null)}
          onFeito={() => {
            setApagando(null);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function FormRevisao({
  emp,
  disciplinas,
  revs,
  inicial,
  usuario,
  onFim,
  onCancelar,
}: {
  emp: Empreendimento;
  disciplinas: DisciplinaRow[];
  revs: RevisaoRow[];
  inicial: { codigo?: string; disciplina?: string };
  usuario: string;
  onFim: () => void;
  onCancelar: () => void;
}) {
  const perfil = usePerfil();
  const entrada = useRef<HTMLInputElement>(null);
  const [codigo, setCodigo] = useState(inicial.codigo ?? "");
  const [titulo, setTitulo] = useState(
    revs.find((r) => r.codigo === inicial.codigo && r.titulo)?.titulo ?? "",
  );
  const [disciplina, setDisciplina] = useState(inicial.disciplina ?? "");
  const doMesmo = (c: string) =>
    revs
      .filter((r) => r.codigo.trim().toLowerCase() === c.trim().toLowerCase())
      .map((r) => r.revisao);
  const [revisao, setRevisao] = useState(proximaRevisaoDoc(doMesmo(inicial.codigo ?? "")));
  const [data, setData] = useState(hojeLocal());
  const [status, setStatus] = useState<StatusRevisao>("em_elaboracao");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const salvar = async () => {
    if (!codigo.trim()) return setErro("Informe o código do documento.");
    if (!revisao.trim()) return setErro("Informe a revisão.");
    setSalvando(true);
    setErro("");
    try {
      await criarRevisao(
        perfil.empresaId,
        emp.id,
        {
          codigo,
          titulo: titulo.trim(),
          disciplina_id: disciplina || null,
          revisao,
          data,
          status,
          observacao: "",
        },
        arquivo,
        usuario,
      );
      onFim();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
      setSalvando(false);
    }
  };
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Nova revisão">
      <h2 className="font-extrabold text-obra-grafite">Nova revisão</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="obra-label">
          Código do documento
          <input
            className="obra-input mt-1"
            value={codigo}
            placeholder="Ex.: ARQ-EX-001"
            onChange={(e) => {
              setCodigo(e.target.value);
              setRevisao(proximaRevisaoDoc(doMesmo(e.target.value)));
            }}
          />
        </label>
        <label className="obra-label">
          Disciplina
          <select
            className="obra-input mt-1"
            value={disciplina}
            onChange={(e) => setDisciplina(e.target.value)}
          >
            <option value="">—</option>
            {disciplinas.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="obra-label">
        Título (opcional)
        <input
          className="obra-input mt-1"
          value={titulo}
          placeholder="Ex.: Planta do pavimento tipo"
          onChange={(e) => setTitulo(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className="obra-label">
          Revisão
          <input
            className="obra-input mt-1"
            value={revisao}
            maxLength={20}
            onChange={(e) => setRevisao(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Data
          <input
            type="date"
            className="obra-input mt-1"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Status
          <select
            className="obra-input mt-1"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusRevisao)}
          >
            {STATUS_REVISAO.filter((s) => s.v !== "substituido").map((s) => (
              <option key={s.v} value={s.v}>
                {s.l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <input
        ref={entrada}
        type="file"
        className="hidden"
        onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
      />
      <button
        type="button"
        className="obra-btn-claro w-full"
        onClick={() => entrada.current?.click()}
      >
        <FileUp className="h-5 w-5" aria-hidden />
        {arquivo
          ? `${arquivo.name} · ${formatarTamanho(arquivo.size)}`
          : "Anexar arquivo (PDF, DWG…)"}
      </button>
      {status === "aprovado" && (
        <p className="text-xs text-obra-suave">
          Ao aprovar, a revisão aprovada anterior deste documento passa a “Substituído”.
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn flex-1"
          disabled={salvando}
          onClick={() => void salvar()}
        >
          {salvando ? "Salvando…" : "Salvar revisão"}
        </button>
        <button type="button" className="obra-btn-claro px-4" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}
