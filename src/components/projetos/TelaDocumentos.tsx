// Aba Documentos (/projetos?aba=documentos): PDFs de projeto por disciplina e revisão, com miniatura
// da 1ª página, revisão vigente em destaque e as anteriores esmaecidas; filtros, busca e envio de
// vários PDFs de uma vez (retomável), cada um com disciplina, código, revisão e status.
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { CheckSquare, FileText, FileUp, Search, Square, Trash2, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import { formatarTamanho } from "@/lib/bim";
import { hojeLocal } from "@/lib/last-planner";
import {
  proximaRevisaoDoc,
  revisoesPorDocumento,
  rotuloStatusRevisao,
  semAcento,
  STATUS_REVISAO,
  type StatusRevisao,
} from "@/lib/projetos";
import {
  arquivoRepetido,
  compararRevisoes,
  ehPdf,
  formatarBytes,
  lerNomeArquivo,
  mesmaRevisao,
} from "@/lib/pdf-projetos";
import {
  impressaoDigital,
  listarDisciplinas,
  type DisciplinaRow,
  type RevisaoRow,
} from "@/lib/projetos-store";
import { ExcluirDocumentos, type OpcaoExclusao } from "./ExcluirDocumentos";
import {
  enviarPdf,
  LIMITE_PDF_MB,
  listarDocumentosPdf,
  urlsDasMiniaturas,
} from "@/lib/pdf-projetos-store";

const TOM: Record<StatusRevisao, "ok" | "nc" | "andamento" | "aberta"> = {
  aprovado: "ok",
  para_aprovacao: "andamento",
  em_elaboracao: "aberta",
  substituido: "aberta",
};

export function TelaDocumentos({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const pode = gerencia(perfil.papel);
  const [revs, setRevs] = useState<RevisaoRow[] | null>(null);
  const [disciplinas, setDisciplinas] = useState<DisciplinaRow[]>([]);
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({});
  const [filtroDisc, setFiltroDisc] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [selecionando, setSelecionando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [excluir, setExcluir] = useState<{ titulo: string; opcoes: OpcaoExclusao[] } | null>(null);

  const carregar = () =>
    Promise.all([listarDocumentosPdf(emp.id), listarDisciplinas(emp.id)])
      .then(async ([r, d]) => {
        setRevs(r);
        setDisciplinas(d);
        setMiniaturas(await urlsDasMiniaturas(r.map((x) => x.miniatura_path ?? "")));
      })
      .catch(() => setErro("Não foi possível carregar os documentos."));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);

  const docs = useMemo(() => {
    const t = semAcento(busca.trim());
    return revisoesPorDocumento(revs ?? []).filter(
      (d) =>
        (!filtroStatus || d.vigente.status === filtroStatus) &&
        (!t || semAcento(`${d.codigo} ${d.titulo}`).includes(t)),
    );
  }, [revs, busca, filtroStatus]);
  type Doc = (typeof docs)[number];
  const todas = (d: Doc) => [d.vigente, ...d.anteriores];
  const pedirExclusao = (lista: Doc[]) => {
    if (!lista.length) return;
    const vigentes = lista.map((d) => d.vigente);
    const inteiros = lista.flatMap(todas);
    const umSo = lista.length === 1 ? lista[0]! : null;
    const nome = umSo ? `${umSo.codigo}${umSo.titulo ? ` · ${umSo.titulo}` : ""}` : "";
    const comAnteriores = inteiros.length > vigentes.length;
    const opcoes: OpcaoExclusao[] = comAnteriores
      ? [
          {
            rotulo: umSo
              ? `Só a revisão ${umSo.vigente.revisao} (vigente)`
              : `Só as revisões vigentes (${vigentes.length})`,
            detalhe: "As revisões anteriores continuam; a mais recente delas passa a aparecer.",
            revisoes: vigentes,
          },
          {
            rotulo: umSo ? "O documento inteiro" : "Os documentos inteiros",
            detalhe: `Todas as revisões: ${inteiros.length} arquivos.`,
            revisoes: inteiros,
          },
        ]
      : [{ rotulo: "Excluir", detalhe: nome || undefined, revisoes: vigentes }];
    setExcluir({
      titulo: umSo ? `Excluir ${nome}?` : `Excluir ${lista.length} documentos?`,
      opcoes,
    });
  };
  const alternar = (id: string) =>
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const sairDaSelecao = () => {
    setSelecionando(false);
    setSelecionados(new Set());
  };

  const grupos = useMemo(() => {
    const ordem = [...disciplinas.map((d) => d.id), null];
    return ordem
      .map((id) => ({
        disciplina: disciplinas.find((d) => d.id === id) ?? null,
        docs: docs.filter((d) => (d.disciplina_id ?? null) === id),
      }))
      .filter((g) => g.docs.length && (!filtroDisc || (g.disciplina?.id ?? "sem") === filtroDisc));
  }, [docs, disciplinas, filtroDisc]);

  const visiveis = grupos.flatMap((g) => g.docs.map((d) => d.vigente.id));
  const todosMarcados = visiveis.length > 0 && visiveis.every((id) => selecionados.has(id));

  return (
    <div className="relative z-10 space-y-3">
      <div className="obra-card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-2xl border border-obra-borda-campo px-3">
            <Search className="h-5 w-5 shrink-0 text-obra-texto-suave" aria-hidden />
            <span className="sr-only">Buscar documento</span>
            <input
              type="search"
              className="min-h-12 w-full bg-transparent text-base outline-none"
              placeholder="Buscar por código ou título"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          {pode && !enviando && !selecionando && (
            <button
              type="button"
              className="obra-btn min-h-12 px-4"
              onClick={() => setEnviando(true)}
            >
              <FileUp className="h-5 w-5" aria-hidden /> Enviar PDFs
            </button>
          )}
          {pode && !enviando && !selecionando && !!revs?.length && (
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-4"
              onClick={() => setSelecionando(true)}
            >
              <CheckSquare className="h-5 w-5" aria-hidden /> Selecionar
            </button>
          )}
        </div>
        {selecionando && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-obra-destaque-fundo p-2">
            <span className="flex-1 px-1 text-sm font-bold text-obra-texto" aria-live="polite">
              {selecionados.size
                ? `${selecionados.size} selecionado${selecionados.size === 1 ? "" : "s"}`
                : "Toque nos documentos para selecionar"}
            </span>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => setSelecionados(todosMarcados ? new Set() : new Set(visiveis))}
            >
              {todosMarcados ? "Limpar" : "Todos"}
            </button>
            <button
              type="button"
              className="obra-btn min-h-11 bg-obra-nc px-3 text-sm text-white"
              disabled={!selecionados.size}
              onClick={() => pedirExclusao(docs.filter((d) => selecionados.has(d.vigente.id)))}
              aria-label={`Excluir ${selecionados.size} selecionados`}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Excluir
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={sairDaSelecao}
            >
              Cancelar
            </button>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            className="field w-full text-sm font-semibold"
            aria-label="Disciplina"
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
          <select
            className="field w-full text-sm font-semibold"
            aria-label="Status da revisão vigente"
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
          >
            <option value="">Todos os status</option>
            {STATUS_REVISAO.filter((s) => s.v !== "substituido").map((s) => (
              <option key={s.v} value={s.v}>
                {s.l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {enviando && (
        <EnvioPdfs
          emp={emp}
          disciplinas={disciplinas}
          revs={revs ?? []}
          usuario={perfil.id}
          empresaId={perfil.empresaId}
          onFim={() => {
            setEnviando(false);
            void carregar();
          }}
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
        <div className="obra-card space-y-2 p-6 text-center">
          <FileText className="mx-auto h-8 w-8 text-obra-dourado-texto" aria-hidden />
          <p className="font-bold text-obra-texto">Nenhum PDF de projeto ainda.</p>
          <p className="text-sm text-obra-texto-suave">
            Envie as pranchas e documentos em PDF para abrir, marcar e comparar revisões aqui.
          </p>
        </div>
      )}
      {revs && revs.length > 0 && !grupos.length && (
        <p className="obra-card p-5 text-center text-obra-suave">
          Nada encontrado com esses filtros.
        </p>
      )}
      {grupos.map((g) => (
        <section key={g.disciplina?.id ?? "sem"} className="space-y-2">
          <h3 className="flex items-center gap-2 px-1 font-extrabold text-obra-texto">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: g.disciplina?.cor ?? "var(--obra-neutro)" }}
              aria-hidden
            />
            {g.disciplina?.nome ?? "Sem disciplina"}
            <span className="text-sm font-semibold text-obra-texto-suave">({g.docs.length})</span>
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.docs.map((d) => {
              const marcado = selecionados.has(d.vigente.id);
              const conteudo = (
                <>
                  <div className="flex h-36 items-center justify-center overflow-hidden border-b border-obra-borda bg-obra-coluna">
                    {d.vigente.miniatura_path && miniaturas[d.vigente.miniatura_path] ? (
                      <img
                        src={miniaturas[d.vigente.miniatura_path]}
                        alt=""
                        className="h-full w-full object-contain"
                        loading="lazy"
                      />
                    ) : (
                      <FileText className="h-10 w-10 text-obra-dourado-texto" aria-hidden />
                    )}
                  </div>
                  <div className="space-y-1 p-3">
                    <p className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 break-words font-extrabold text-obra-texto [overflow-wrap:anywhere]">
                        {d.codigo}
                      </span>
                      <span className="shrink-0 rounded-full bg-obra-marca px-2.5 py-0.5 text-xs font-extrabold text-obra-dourado-claro">
                        {d.vigente.revisao} · vigente
                      </span>
                    </p>
                    {d.titulo && (
                      <p className="whitespace-pre-line break-words text-sm leading-snug text-obra-texto [overflow-wrap:anywhere]">
                        {d.titulo}
                      </p>
                    )}
                    <p className="flex flex-wrap items-center gap-2 text-xs text-obra-texto-suave">
                      <Etiqueta tom={TOM[d.vigente.status as StatusRevisao] ?? "aberta"}>
                        {rotuloStatusRevisao(d.vigente.status)}
                      </Etiqueta>
                      {d.vigente.paginas ? `${d.vigente.paginas} p.` : ""}
                      <span>{formatarTamanho(d.vigente.tamanho)}</span>
                    </p>
                  </div>
                </>
              );
              return (
                <li
                  key={d.vigente.id}
                  className={`obra-card relative overflow-hidden ${
                    marcado ? "ring-4 ring-obra-nc" : ""
                  }`}
                >
                  {selecionando ? (
                    <button
                      type="button"
                      className="block w-full text-left transition hover:bg-obra-fundo"
                      aria-pressed={marcado}
                      aria-label={`Selecionar ${d.codigo}${d.titulo ? ` · ${d.titulo}` : ""}`}
                      onClick={() => alternar(d.vigente.id)}
                    >
                      <span className="absolute left-2 top-2 z-10 rounded-lg bg-obra-card p-1 shadow-obra">
                        {marcado ? (
                          <CheckSquare className="h-6 w-6 text-obra-nc" aria-hidden />
                        ) : (
                          <Square className="h-6 w-6 text-obra-texto-suave" aria-hidden />
                        )}
                      </span>
                      {conteudo}
                    </button>
                  ) : (
                    <Link
                      to="/projetos/documentos/$id"
                      params={{ id: d.vigente.id }}
                      className="block transition hover:bg-obra-fundo"
                      title={d.titulo ? `${d.codigo} · ${d.titulo}` : d.codigo}
                    >
                      {conteudo}
                    </Link>
                  )}
                  {pode && !selecionando && (
                    <button
                      type="button"
                      className="obra-icone-btn absolute right-2 top-2 z-10 bg-obra-card shadow-obra"
                      aria-label={`Excluir ${d.codigo}`}
                      title="Excluir"
                      onClick={() => pedirExclusao([d])}
                    >
                      <Trash2 className="h-5 w-5 text-obra-nc" aria-hidden />
                    </button>
                  )}
                  {d.anteriores.length > 0 && !selecionando && (
                    <div className="flex flex-wrap gap-1 border-t border-obra-borda px-3 py-2">
                      <span className="text-xs text-obra-texto-suave">Anteriores:</span>
                      {[...d.anteriores]
                        .sort((x, y) => compararRevisoes(y.revisao, x.revisao))
                        .map((r) => (
                          <Link
                            key={r.id}
                            to="/projetos/documentos/$id"
                            params={{ id: r.id }}
                            className="rounded-full border border-obra-borda px-2 text-xs font-bold text-obra-texto-suave opacity-70 hover:opacity-100"
                            title={`${r.revisao} · ${rotuloStatusRevisao(r.status)}`}
                          >
                            {r.revisao}
                          </Link>
                        ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {excluir && (
        <ExcluirDocumentos
          titulo={excluir.titulo}
          opcoes={excluir.opcoes}
          onCancelar={() => setExcluir(null)}
          onFeito={() => {
            setExcluir(null);
            sairDaSelecao();
            void carregar();
          }}
        />
      )}
    </div>
  );
}

interface ItemEnvio {
  arquivo: File;
  codigo: string;
  revisao: string;
  titulo: string;
  disciplina: string;
  status: StatusRevisao;
  hash: string | null; // impressão digital do conteúdo (SHA-256)
  progresso: number;
  atual?: boolean; // é o que está subindo agora
  erro: string;
  feito: boolean;
}

function EnvioPdfs({
  emp,
  disciplinas,
  revs,
  usuario,
  empresaId,
  onFim,
}: {
  emp: Empreendimento;
  disciplinas: DisciplinaRow[];
  revs: RevisaoRow[];
  usuario: string;
  empresaId: string;
  onFim: () => void;
}) {
  const [itens, setItens] = useState<ItemEnvio[]>([]);
  const [discPadrao, setDiscPadrao] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const proxima = (codigo: string, jaNaFila: string[]) =>
    proximaRevisaoDoc([
      ...revs
        .filter((r) => semAcento(r.codigo.trim()) === semAcento(codigo.trim()))
        .map((r) => r.revisao),
      ...jaNaFila,
    ]);

  const comoConhecido = (x: ItemEnvio) => ({
    codigo: x.codigo,
    revisao: x.revisao,
    arquivo_nome: x.arquivo.name,
    tamanho: x.arquivo.size,
    arquivo_sha256: x.hash,
  });

  const adicionar = async (lista: FileList | File[] | null) => {
    if (!lista || conferindo) return;
    const arquivos = [...lista];
    const limite = LIMITE_PDF_MB * 1024 * 1024;
    const recusados = arquivos.filter((f) => !ehPdf(f.name, f.type));
    const grandes = arquivos.filter((f) => ehPdf(f.name, f.type) && f.size > limite);
    const validos = arquivos.filter((f) => ehPdf(f.name, f.type) && f.size <= limite);
    setConferindo(true);
    const hashes: (string | null)[] = [];
    for (const f of validos) hashes.push(await impressaoDigital(f)); // um por vez: poupa memória
    setConferindo(false);

    const novos = [...itens];
    const repetidos: string[] = [];
    validos.forEach((f, k) => {
      const novo = { nome: f.name, tamanho: f.size, hash: hashes[k] ?? null };
      const jaEnviado = arquivoRepetido(novo, revs);
      if (jaEnviado) {
        repetidos.push(`${f.name} já foi enviado como ${jaEnviado.codigo} ${jaEnviado.revisao}`);
        return;
      }
      if (arquivoRepetido(novo, novos.map(comoConhecido))) {
        repetidos.push(`${f.name} já está na lista`);
        return;
      }
      const lido = lerNomeArquivo(f.name);
      const naFila = novos
        .filter((x) => semAcento(x.codigo) === semAcento(lido.codigo))
        .map((x) => x.revisao);
      novos.push({
        arquivo: f,
        codigo: lido.codigo.slice(0, 80),
        revisao: lido.revisao ?? proxima(lido.codigo, naFila),
        titulo: "",
        disciplina: discPadrao,
        status: "em_elaboracao",
        hash: novo.hash,
        progresso: 0,
        erro: "",
        feito: false,
      });
    });
    setItens(novos);
    setAviso(
      [
        recusados.length ? `${recusados.length} arquivo(s) não são PDF e ficaram de fora.` : "",
        grandes.length
          ? `${grandes.map((f) => f.name).join(", ")}: acima de ${LIMITE_PDF_MB} MB.`
          : "",
        repetidos.length ? `Arquivo repetido, ficou de fora: ${repetidos.join("; ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };
  // código + revisão que já existe no empreendimento ou em outro arquivo da lista
  const conflito = (i: number) => {
    const it = itens[i]!;
    if (it.feito || !it.codigo.trim() || !it.revisao.trim()) return "";
    if (revs.some((r) => mesmaRevisao(r, it)))
      return `${it.codigo.trim()} ${it.revisao.trim()} já existe: mude a revisão.`;
    if (itens.some((x, k) => k < i && mesmaRevisao(x, it)))
      return "Mesmo código e revisão de outro arquivo da lista: mude a revisão.";
    return "";
  };
  const mudar = (i: number, campos: Partial<ItemEnvio>) =>
    setItens((xs) => xs.map((x, k) => (k === i ? { ...x, ...campos } : x)));

  const enviar = async () => {
    setEnviando(true);
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]!;
      if (it.feito || conflito(i)) continue;
      mudar(i, { erro: "", progresso: 0, atual: true });
      try {
        await enviarPdf(
          empresaId,
          emp.id,
          {
            disciplina_id: it.disciplina || null,
            codigo: it.codigo,
            titulo: it.titulo.trim(),
            revisao: it.revisao,
            data: hojeLocal(),
            status: it.status,
            observacao: "",
          },
          it.arquivo,
          usuario,
          (f) => mudar(i, { progresso: f }),
          it.hash,
        );
        mudar(i, { feito: true, progresso: 1, atual: false });
      } catch (e) {
        mudar(i, { erro: e instanceof Error ? e.message : "Falhou o envio.", atual: false });
      }
    }
    setEnviando(false);
  };
  const pendentes = itens.filter((x) => !x.feito);
  const tudoFeito = itens.length > 0 && !pendentes.length;

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void adicionar(e.dataTransfer.files);
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Enviar PDFs">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-extrabold text-obra-texto">Enviar PDFs</h3>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Fechar"
          disabled={enviando}
          onClick={onFim}
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <label className="obra-label">
        Disciplina para os próximos arquivos
        <select
          className="obra-input mt-1"
          value={discPadrao}
          onChange={(e) => setDiscPadrao(e.target.value)}
        >
          <option value="">Sem disciplina</option>
          {disciplinas.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nome}
            </option>
          ))}
        </select>
      </label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={soltar}
        className={`flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center ${
          arrastando ? "border-obra-acao bg-obra-destaque-fundo" : "border-obra-borda-campo"
        }`}
      >
        <FileUp className="h-8 w-8 text-obra-dourado-texto" aria-hidden />
        <p className="text-sm text-obra-texto">Arraste os PDFs para cá ou</p>
        <button
          type="button"
          className="obra-btn-claro min-h-11 text-sm"
          disabled={conferindo || enviando}
          onClick={() => entrada.current?.click()}
        >
          {conferindo ? "Conferindo arquivos…" : "Escolher arquivos"}
        </button>
        <p className="text-xs text-obra-texto-suave">
          Vários de uma vez · até {LIMITE_PDF_MB} MB cada · o código e a revisão vêm do nome do
          arquivo (ex.: ARQ-001_R02.pdf) e podem ser ajustados.
        </p>
        <input
          ref={entrada}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const fs = e.target.files ? [...e.target.files] : null;
            e.target.value = "";
            void adicionar(fs);
          }}
        />
      </div>
      {conferindo && (
        <p role="status" className="text-sm font-bold text-obra-texto-suave">
          Conferindo se algum arquivo já foi enviado…
        </p>
      )}
      {aviso && (
        <p className="obra-aviso break-words" role="alert">
          {aviso}
        </p>
      )}
      {itens.length > 0 && (
        <ul className="space-y-2">
          {itens.map((it, i) => (
            <li
              key={`${it.arquivo.name}-${i}`}
              className="space-y-2 rounded-2xl border border-obra-borda p-3"
            >
              <p className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 shrink-0 text-obra-dourado-texto" aria-hidden />
                <span className="min-w-0 flex-1 break-words font-bold text-obra-texto [overflow-wrap:anywhere]">
                  {it.arquivo.name}
                </span>
                <span className="shrink-0 text-xs text-obra-texto-suave">
                  {formatarTamanho(it.arquivo.size)}
                </span>
                {!enviando && !it.feito && (
                  <button
                    type="button"
                    className="obra-icone-btn h-9 w-9"
                    aria-label={`Tirar ${it.arquivo.name} da lista`}
                    onClick={() => setItens((xs) => xs.filter((_, k) => k !== i))}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </p>
              {!it.feito && (
                <div className="grid gap-2 sm:grid-cols-5">
                  <label className="obra-label text-xs sm:col-span-2">
                    Código
                    <input
                      className="obra-input mt-1 min-h-11 text-sm"
                      value={it.codigo}
                      maxLength={80}
                      disabled={enviando}
                      onChange={(e) => mudar(i, { codigo: e.target.value })}
                    />
                  </label>
                  <label className="obra-label text-xs">
                    Revisão
                    <input
                      className="obra-input mt-1 min-h-11 text-sm"
                      value={it.revisao}
                      maxLength={20}
                      disabled={enviando}
                      onChange={(e) => mudar(i, { revisao: e.target.value })}
                    />
                  </label>
                  <label className="obra-label text-xs">
                    Disciplina
                    <select
                      className="obra-input mt-1 min-h-11 text-sm"
                      value={it.disciplina}
                      disabled={enviando}
                      onChange={(e) => mudar(i, { disciplina: e.target.value })}
                    >
                      <option value="">Sem disciplina</option>
                      {disciplinas.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="obra-label text-xs">
                    Status
                    <select
                      className="obra-input mt-1 min-h-11 text-sm"
                      value={it.status}
                      disabled={enviando}
                      onChange={(e) => mudar(i, { status: e.target.value as StatusRevisao })}
                    >
                      {STATUS_REVISAO.filter((s) => s.v !== "substituido").map((s) => (
                        <option key={s.v} value={s.v}>
                          {s.l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="obra-label text-xs sm:col-span-5">
                    Título (opcional)
                    <input
                      className="obra-input mt-1 min-h-11 text-sm"
                      value={it.titulo}
                      maxLength={200}
                      disabled={enviando}
                      placeholder="Ex.: Planta baixa do pavimento tipo"
                      onChange={(e) => mudar(i, { titulo: e.target.value })}
                    />
                  </label>
                </div>
              )}
              {enviando && !it.feito && !it.erro && (
                <p className="text-xs font-bold text-obra-texto-suave" aria-live="polite">
                  {!it.atual
                    ? "Na fila"
                    : it.progresso < 0.01
                      ? "Conferindo o PDF…"
                      : `Enviando… ${Math.round(it.progresso * 100)}% de ${formatarBytes(it.arquivo.size)}`}
                </p>
              )}
              {(enviando || it.progresso > 0) && (
                <div
                  className="h-2 overflow-hidden rounded-full bg-obra-destaque-fundo"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(it.progresso * 100)}
                  aria-label={`Envio de ${it.arquivo.name}`}
                >
                  <div
                    className={`h-full rounded-full ${it.erro ? "bg-obra-nc" : "bg-obra-destaque-forte"}`}
                    style={{ width: `${Math.round(it.progresso * 100)}%` }}
                  />
                </div>
              )}
              {conflito(i) && !enviando && (
                <p className="text-xs font-bold text-obra-nc">{conflito(i)}</p>
              )}
              {it.feito && <p className="text-xs font-bold text-obra-ok">Enviado ✓</p>}
              {it.erro && <p className="text-xs font-bold text-obra-nc">{it.erro}</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        {tudoFeito ? (
          <button type="button" className="obra-btn min-h-12 flex-1" onClick={onFim}>
            Concluir
          </button>
        ) : (
          <button
            type="button"
            className="obra-btn min-h-12 flex-1"
            disabled={
              enviando ||
              conferindo ||
              !pendentes.length ||
              itens.some((_, i) => !!conflito(i)) ||
              pendentes.some((x) => !x.codigo.trim() || !x.revisao.trim())
            }
            onClick={() => void enviar()}
          >
            {enviando
              ? "Enviando…"
              : `Enviar ${pendentes.length} ${pendentes.length === 1 ? "arquivo" : "arquivos"}`}
          </button>
        )}
      </div>
    </section>
  );
}
