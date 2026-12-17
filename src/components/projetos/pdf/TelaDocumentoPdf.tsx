// Tela de um documento em PDF (/projetos/documentos/$id): visualizador com as marcações da
// revisão, lista numerada de marcações e apontamentos, "Criar apontamento" a partir de uma
// marcação, revisões do mesmo documento (abrir, comparar) e exportações.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Columns2, FileDown, ListChecks, Trash2 } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { CriarApontamento } from "@/components/projetos/CriarApontamento";
import { Etiqueta } from "@/components/modulos";
import { gerencia } from "@/lib/fvs-db";
import { baixarArquivo } from "@/lib/pdf";
import { dataBr } from "@/lib/last-planner";
import { rotuloStatusRevisao } from "@/lib/projetos";
import {
  corDaMarcacao,
  listaDoDocumento,
  marcacaoValida,
  ordenarRevisoes,
  rotuloMarcacao,
  situacaoApontamento,
  tituloApontamento,
  type Ponto,
} from "@/lib/pdf-projetos";
import {
  abrirDocumento,
  apagarMarcacao,
  apontamentosDoDocumento,
  atualizarMarcacao,
  baixarOriginal,
  bytesDoArquivo,
  criarMarcacao,
  listarMarcacoes,
  nomesDosPerfis,
  type DocumentoAberto,
  type Marcacao,
} from "@/lib/pdf-projetos-store";
import { MARCA, STATUS } from "@/lib/cores";
import { VisualizadorPdf, type ControleVisualizador } from "./VisualizadorPdf";
import { CompararRevisoes } from "./CompararRevisoes";
import { ExcluirDocumentos } from "../ExcluirDocumentos";

type Apontamento = Awaited<ReturnType<typeof apontamentosDoDocumento>>[number];
type Lista = ReturnType<typeof listaDoDocumento<Marcacao, Apontamento>>;

export const ALTURA_VISUALIZADOR =
  "calc(100dvh - var(--obra-nav-altura) - env(safe-area-inset-bottom) - 7.5rem)";

export default function TelaDocumentoPdf({
  id,
  pagina,
  marcacao,
  comparar,
}: {
  id: string;
  pagina?: number | undefined;
  marcacao?: string | undefined;
  comparar?: string | undefined;
}) {
  const perfil = usePerfil();
  const pode = gerencia(perfil.papel);
  const [excluindo, setExcluindo] = useState(false);
  const { lista: emps } = useEmpreendimentos();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<DocumentoAberto | null | undefined>(undefined);
  const [marcacoes, setMarcacoes] = useState<Marcacao[]>([]);
  const [cartoes, setCartoes] = useState<Apontamento[]>([]);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [selecionada, setSelecionada] = useState<string | null>(marcacao ?? null);
  const [erro, setErro] = useState("");
  const [exportando, setExportando] = useState("");
  const controle = useRef<ControleVisualizador | null>(null);

  const recarregarApontamentos = useCallback(
    () =>
      apontamentosDoDocumento(id)
        .then(setCartoes)
        .catch(() => {}),
    [id],
  );
  useEffect(() => {
    let vivo = true;
    setDoc(undefined);
    Promise.all([abrirDocumento(id), listarMarcacoes(id), apontamentosDoDocumento(id)])
      .then(async ([d, ms, cs]) => {
        if (!vivo) return;
        setDoc(d);
        setMarcacoes(ms);
        setCartoes(cs);
        setNomes(await nomesDosPerfis(ms.map((m) => m.autor_id ?? "")));
      })
      .catch(() => vivo && setDoc(null));
    return () => {
      vivo = false;
    };
  }, [id]);

  const { linhas, soltos } = useMemo(
    () => listaDoDocumento(marcacoes, cartoes, nomes),
    [marcacoes, cartoes, nomes],
  );
  const numeros = useMemo(
    () => Object.fromEntries(linhas.map((l) => [l.marcacao.id, l.numero])),
    [linhas],
  );
  const inicial = useMemo(() => {
    const m = marcacao ? marcacoes.find((x) => x.id === marcacao) : null;
    if (m) return { pagina: m.pagina, ponto: m.pontos[0] as Ponto };
    return pagina ? { pagina } : null;
    // só na abertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  if (doc === undefined)
    return (
      <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        Carregando o documento…
      </p>
    );
  if (doc === null)
    return (
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-5 text-center">
        <p className="font-bold text-obra-texto">Documento não encontrado ou sem PDF.</p>
        <Link to="/projetos" search={{ aba: "documentos" }} className="obra-btn-claro">
          Voltar aos documentos
        </Link>
      </div>
    );

  const r = doc.revisao;
  const revisoes = ordenarRevisoes(doc.irmas);
  const nomeEmp = emps?.find((e) => e.id === r.empreendimento_id)?.nome ?? "";
  const cores = [
    corDaMarcacao(doc.disciplina?.cor),
    MARCA.bordo,
    STATUS.info,
    STATUS.ok,
    MARCA.texto,
  ];
  const outra = revisoes.filter((x) => x.id !== r.id).at(-1);

  if (comparar) {
    const b = doc.irmas.find((x) => x.id === comparar);
    return (
      <CompararRevisoes
        a={r}
        b={b ?? null}
        revisoes={revisoes}
        onTrocar={(novo) =>
          void navigate({
            to: "/projetos/documentos/$id",
            params: { id },
            search: novo ? { comparar: novo } : {},
          })
        }
      />
    );
  }

  const criar = async (m: {
    pagina: number;
    tipo: string;
    pontos: Ponto[];
    texto: string;
    cor: string;
  }) => {
    if (!marcacaoValida(m)) return;
    const nova = await criarMarcacao(
      { ...m, empreendimento_id: r.empreendimento_id, revisao_id: r.id },
      perfil.id,
    );
    setMarcacoes((xs) => [...xs, nova]);
    setNomes((n) => ({ ...n, [perfil.id]: perfil.nome }));
    setSelecionada(nova.id);
  };

  const exportar = async (tipo: "marcado" | "lista") => {
    setExportando(tipo);
    setErro("");
    try {
      const { pdfComMarcacoes, pdfListaApontamentos } = await import("@/lib/pdf-projetos-exportar");
      const base = `${r.codigo}_${r.revisao}`.replace(/[^\w.-]+/g, "_");
      if (tipo === "marcado") {
        const blob = await pdfComMarcacoes(
          await bytesDoArquivo(r.arquivo_path!),
          marcacoes,
          cartoes,
          `${r.codigo} ${r.revisao}`,
        );
        baixarArquivo(blob, `${base}_marcado.pdf`);
      } else {
        const blob = await pdfListaApontamentos({
          empresa: perfil.empresaNome,
          empreendimento: nomeEmp,
          codigo: r.codigo,
          revisao: r.revisao,
          titulo: r.titulo,
          marcacoes,
          cartoes,
          nomes,
        });
        baixarArquivo(blob, `${base}_apontamentos.pdf`);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível exportar.");
    } finally {
      setExportando("");
    }
  };

  const painel = (
    <Painel
      doc={doc}
      revisoes={revisoes}
      linhas={linhas}
      soltos={soltos}
      selecionada={selecionada}
      podeGerenciar={pode}
      perfilId={perfil.id}
      onSelecionar={(mid) => {
        setSelecionada(mid);
        const m = marcacoes.find((x) => x.id === mid);
        if (m) controle.current?.irPara(m.pagina, m.pontos[0]);
      }}
      onTexto={async (mid, texto) => {
        await atualizarMarcacao(mid, { texto });
        setMarcacoes((xs) => xs.map((x) => (x.id === mid ? { ...x, texto } : x)));
      }}
      onApagar={async (mid) => {
        await apagarMarcacao(mid);
        setMarcacoes((xs) => xs.filter((x) => x.id !== mid));
        setSelecionada(null);
        void recarregarApontamentos();
      }}
      onApontamento={() => void recarregarApontamentos()}
    />
  );

  const botaoExtra =
    "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-bold text-obra-sobre-verde transition hover:bg-obra-verde-claro disabled:opacity-40";
  return (
    <div className="relative z-10 -mt-7 space-y-3">
      <div style={{ height: ALTURA_VISUALIZADOR, minHeight: 420 }}>
        <VisualizadorPdf
          key={r.id}
          url={doc.url}
          arquivo={r.arquivo_path}
          chaveEscala={r.id}
          titulo={`${r.codigo} · ${r.revisao}`}
          subtitulo={[doc.disciplina?.nome, r.titulo, rotuloStatusRevisao(r.status)]
            .filter(Boolean)
            .join(" · ")}
          voltar={
            <Link
              to="/projetos"
              search={{ aba: "documentos" }}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-obra-sobre-verde hover:bg-obra-verde-claro"
              aria-label="Voltar aos documentos"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </Link>
          }
          marcacoes={marcacoes}
          numeros={numeros}
          podeMarcar={pode}
          cores={cores}
          selecionada={selecionada}
          onSelecionar={setSelecionada}
          onCriar={criar}
          onBaixar={() =>
            void baixarOriginal(r.arquivo_path!, r.arquivo_nome).then((u) => {
              window.location.href = u;
            })
          }
          controle={controle}
          paginaInicial={inicial}
          lateral={painel}
          extras={
            <>
              {outra && (
                <Link
                  to="/projetos/documentos/$id"
                  params={{ id }}
                  search={{ comparar: outra.id }}
                  className={botaoExtra}
                  title="Comparar revisões"
                >
                  <Columns2 className="h-5 w-5" aria-hidden />
                  <span className="hidden xl:inline">Comparar</span>
                </Link>
              )}
              <button
                type="button"
                className={botaoExtra}
                disabled={!!exportando}
                title="Exportar PDF com as marcações"
                onClick={() => void exportar("marcado")}
              >
                <FileDown className="h-5 w-5" aria-hidden />
                <span className="hidden xl:inline">
                  {exportando === "marcado" ? "Gerando…" : "PDF marcado"}
                </span>
              </button>
              <button
                type="button"
                className={botaoExtra}
                disabled={!!exportando}
                title="Lista de marcações e apontamentos (PDF)"
                onClick={() => void exportar("lista")}
              >
                <ListChecks className="h-5 w-5" aria-hidden />
                <span className="hidden xl:inline">
                  {exportando === "lista" ? "Gerando…" : "Lista"}
                </span>
              </button>
              {pode && (
                <button
                  type="button"
                  className={botaoExtra}
                  title="Excluir este arquivo"
                  aria-label={`Excluir ${r.codigo} ${r.revisao}`}
                  onClick={() => setExcluindo(true)}
                >
                  <Trash2 className="h-5 w-5" aria-hidden />
                  <span className="hidden xl:inline">Excluir</span>
                </button>
              )}
            </>
          }
        />
      </div>
      {excluindo && (
        <ExcluirDocumentos
          titulo={`Excluir ${r.codigo} ${r.revisao}?`}
          opcoes={[
            {
              rotulo: "Excluir",
              detalhe: [r.titulo, r.arquivo_nome].filter(Boolean).join(" · "),
              revisoes: [r],
            },
          ]}
          onCancelar={() => setExcluindo(false)}
          onFeito={() => void navigate({ to: "/projetos", search: { aba: "documentos" } })}
        />
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {/* no celular a lista vem abaixo do visualizador */}
      <div className="obra-card md:hidden">{painel}</div>
    </div>
  );
}

function Painel({
  doc,
  revisoes,
  linhas,
  soltos,
  selecionada,
  podeGerenciar,
  perfilId,
  onSelecionar,
  onTexto,
  onApagar,
  onApontamento,
}: {
  doc: DocumentoAberto;
  revisoes: ReturnType<typeof ordenarRevisoes<DocumentoAberto["revisao"]>>;
  linhas: Lista["linhas"];
  soltos: Lista["soltos"];
  selecionada: string | null;
  podeGerenciar: boolean;
  perfilId: string;
  onSelecionar: (id: string) => void;
  onTexto: (id: string, texto: string) => Promise<void>;
  onApagar: (id: string) => Promise<void>;
  onApontamento: () => void;
}) {
  const r = doc.revisao;
  const sel = linhas.find((l) => l.marcacao.id === selecionada) ?? null;
  return (
    <div className="space-y-4 p-3">
      <section className="space-y-1.5">
        <h3 className="text-sm font-extrabold text-obra-texto">Revisões do documento</h3>
        <ul className="space-y-1">
          {[...revisoes].reverse().map((x) => (
            <li key={x.id}>
              <Link
                to="/projetos/documentos/$id"
                params={{ id: x.id }}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm ${
                  x.id === r.id ? "bg-obra-destaque-fundo font-extrabold" : "hover:bg-obra-fundo"
                } ${x.status === "substituido" ? "opacity-60" : ""}`}
                aria-current={x.id === r.id ? "page" : undefined}
              >
                <span className="w-12 font-bold text-obra-acao">{x.revisao}</span>
                <span className="min-w-0 flex-1 truncate text-obra-texto-suave">
                  {dataBr(x.data)}
                </span>
                {x.vigente ? (
                  <Etiqueta tom="ok">Vigente</Etiqueta>
                ) : (
                  <span className="text-xs text-obra-texto-suave">
                    {rotuloStatusRevisao(x.status)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {sel && (
        <DetalheMarcacao
          key={sel.marcacao.id}
          doc={doc}
          linha={sel}
          podeEditar={podeGerenciar || sel.marcacao.autor_id === perfilId}
          podeApontar={podeGerenciar}
          onTexto={onTexto}
          onApagar={onApagar}
          onApontamento={onApontamento}
        />
      )}

      <section className="space-y-1.5">
        <h3 className="text-sm font-extrabold text-obra-texto">Marcações ({linhas.length})</h3>
        {!linhas.length && (
          <p className="text-xs text-obra-texto-suave">
            {podeGerenciar
              ? "Escolha uma ferramenta na barra (no tablet ou no computador) e marque a prancha."
              : "Nenhuma marcação neste documento."}
          </p>
        )}
        <ol className="space-y-1">
          {linhas.map((l) => (
            <li key={l.marcacao.id}>
              <button
                type="button"
                onClick={() => onSelecionar(l.marcacao.id)}
                className={`flex min-h-11 w-full items-start gap-2 rounded-xl p-2 text-left text-sm ${
                  selecionada === l.marcacao.id
                    ? "bg-obra-destaque-fundo ring-2 ring-obra-destaque"
                    : "hover:bg-obra-fundo"
                }`}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                  style={{ backgroundColor: l.marcacao.cor }}
                  aria-hidden
                >
                  {l.numero}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-obra-texto">
                    p. {l.pagina} · {l.tipo}
                  </span>
                  {l.texto && (
                    <span className="block whitespace-pre-line break-words text-obra-texto [overflow-wrap:anywhere]">
                      {l.texto}
                    </span>
                  )}
                  <span className="block text-xs text-obra-texto-suave">
                    {l.autor || "—"} · {dataBr(l.data)} · {situacaoApontamento(l.cartao)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {soltos.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-sm font-extrabold text-obra-texto">Apontamentos sem marcação</h3>
          <ul className="space-y-1">
            {soltos.map((c) => (
              <li key={c.id}>
                <Link
                  to="/projetos/$quadroId"
                  params={{ quadroId: c.quadro_id }}
                  search={{ cartao: c.id }}
                  className="block min-h-11 rounded-xl p-2 text-sm hover:bg-obra-fundo"
                >
                  <span className="block font-bold text-obra-acao">{c.titulo}</span>
                  <span className="text-xs text-obra-texto-suave">
                    p. {c.pdf_pagina ?? "—"} · {situacaoApontamento(c)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function DetalheMarcacao({
  doc,
  linha,
  podeEditar,
  podeApontar,
  onTexto,
  onApagar,
  onApontamento,
}: {
  doc: DocumentoAberto;
  linha: Lista["linhas"][number];
  podeEditar: boolean;
  podeApontar: boolean;
  onTexto: (id: string, texto: string) => Promise<void>;
  onApagar: (id: string) => Promise<void>;
  onApontamento: () => void;
}) {
  const m = linha.marcacao;
  const r = doc.revisao;
  const [texto, setTexto] = useState(m.texto);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [apontar, setApontar] = useState(false);
  const agir = async (f: () => Promise<void>) => {
    setOcupado(true);
    setErro("");
    try {
      await f();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section
      className="space-y-2 rounded-2xl border-2 border-obra-destaque bg-obra-destaque-fundo p-3"
      aria-label={`Marcação ${linha.numero}`}
    >
      <p className="text-sm font-extrabold text-obra-texto">
        {linha.numero}. {rotuloMarcacao(m.tipo)} · página {m.pagina}
      </p>
      <p className="text-xs text-obra-texto-suave">
        {linha.autor || "—"} · {dataBr(linha.data)}
      </p>
      {podeEditar ? (
        <label className="obra-label text-xs">
          Comentário
          <textarea
            className="obra-input mt-1 min-h-20 py-2 text-sm"
            maxLength={2000}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
      ) : (
        m.texto && <p className="text-sm text-obra-texto">{m.texto}</p>
      )}
      {podeEditar && (
        <div className="flex gap-2">
          <button
            type="button"
            className="obra-btn min-h-11 flex-1 text-sm"
            disabled={ocupado || texto === m.texto || (m.tipo === "texto" && !texto.trim())}
            onClick={() => void agir(() => onTexto(m.id, texto.trim()))}
          >
            Salvar comentário
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
            disabled={ocupado}
            aria-label="Apagar a marcação"
            onClick={() => {
              if (
                window.confirm(
                  "Apagar esta marcação? O apontamento ligado a ela continua no quadro.",
                )
              )
                void agir(() => onApagar(m.id));
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
      {linha.cartao ? (
        <Link
          to="/projetos/$quadroId"
          params={{ quadroId: linha.cartao.quadro_id }}
          search={{ cartao: linha.cartao.id }}
          className="obra-btn-claro min-h-11 w-full text-sm"
        >
          Abrir o apontamento ({situacaoApontamento(linha.cartao)})
        </Link>
      ) : podeApontar ? (
        apontar ? (
          <CriarApontamento
            empreendimentoId={r.empreendimento_id}
            tituloSugerido={tituloApontamento(r.codigo, r.revisao, m.pagina, m.texto)}
            descricao={[
              `Documento ${r.codigo} ${r.revisao}${r.titulo ? ` — ${r.titulo}` : ""}, página ${m.pagina}.`,
              m.texto ? `Marcação: ${m.texto}` : "",
            ]
              .filter(Boolean)
              .join("\n")}
            vinculo={{
              disciplina_id: r.disciplina_id,
              pdf_revisao_id: r.id,
              pdf_pagina: m.pagina,
              pdf_marcacao_id: m.id,
            }}
            onCriado={onApontamento}
          />
        ) : (
          <button
            type="button"
            className="obra-btn min-h-11 w-full text-sm"
            onClick={() => setApontar(true)}
          >
            Criar apontamento
          </button>
        )
      ) : null}
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}
