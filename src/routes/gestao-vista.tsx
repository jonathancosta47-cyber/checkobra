import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarRange,
  Copy,
  FileDown,
  FileSpreadsheet,
  Link2,
  Maximize,
  Minimize,
  Tv,
  X,
} from "lucide-react";
import { ComEmpreendimento, useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { LegendaGV, MatrizGestaoVista } from "@/components/gestao-vista/MatrizGestaoVista";
import { ESTILO_STATUS } from "@/components/gestao-vista/estilo-status";
import { useAtualizacao, useAutoRolagem } from "@/components/gestao-vista/useModoTv";
import { OrdemColunas } from "@/components/gestao-vista/OrdemColunas";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import {
  contarStatusGV,
  FRENTE_PADRAO,
  FRENTE_SEM,
  dataGV,
  montarMatriz,
  pctGV,
  ROTULO_STATUS_GV,
  statusGV,
  type CelulaGV,
  type ItemGV,
  type OpcoesGV,
} from "@/lib/gestao-vista";
import {
  carregarGestaoVista,
  lerOrdemColunas,
  salvarOrdemColunas,
  criarLinkTv,
  listarLinksTv,
  revogarLinkTv,
  urlDaTv,
  type LinkTv,
} from "@/lib/gestao-vista-store";
import { hojeLocal } from "@/lib/last-planner";
import { ATIVIDADES, nomeFrente } from "@/lib/sequenciamento";
import { rotuloTorre } from "@/lib/vinculo-cronograma";

export const Route = createFileRoute("/gestao-vista")({
  head: () => ({ meta: [{ title: "Gestão à Vista — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-6">
      <div className="relative z-10 -mt-7 space-y-4">
        <ComEmpreendimento>{(emp) => <GestaoVista key={emp.id} emp={emp} />}</ComEmpreendimento>
      </div>
    </main>
  );
}

const PADRAO = "_padrao"; // valor do filtro: Apartamento + fora da sequência
const SEQ = () => ATIVIDADES.map((a) => ({ codigo: a.codigo, nome: a.nome, frente: a.frente }));

function GestaoVista({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const { lista, escolher } = useEmpreendimentos();
  const [itens, setItens] = useState<ItemGV[] | null>(null);
  const [erro, setErro] = useState("");
  const [torre, setTorre] = useState("*");
  // padrão: frente Apartamento (por pavimento) + atividades fora da sequência
  const [frente, setFrente] = useState(PADRAO);
  const [ordemObra, setOrdemObra] = useState<string[]>([]);
  const [opcoes, setOpcoes] = useState<OpcoesGV>({
    termino: false,
    inicioReal: false,
    base: false,
  });
  const [celula, setCelula] = useState<CelulaGV | null>(null);
  const [tv, setTv] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState("");
  const [ocupado, setOcupado] = useState("");
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLDivElement>(null);
  const hoje = hojeLocal();
  const seq = useMemo(SEQ, []);

  const carregar = useCallback(() => {
    carregarGestaoVista(emp.id, seq)
      .then((i) => {
        setItens(i);
        setErro("");
        setAtualizadoEm(
          new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        );
      })
      .catch(() => setErro("Não foi possível carregar. Verifique a internet."));
  }, [emp.id, seq]);
  useEffect(carregar, [carregar]);
  useEffect(() => {
    lerOrdemColunas(emp.id)
      .then(setOrdemObra)
      .catch(() => setOrdemObra([]));
  }, [emp.id]);
  useAtualizacao(tv, carregar);
  useAutoRolagem(caixa, tv);

  // tela cheia junto com o modo TV
  useEffect(() => {
    const sair = () => {
      if (!document.fullscreenElement) setTv(false);
    };
    document.addEventListener("fullscreenchange", sair);
    return () => document.removeEventListener("fullscreenchange", sair);
  }, []);
  const alternarTv = async () => {
    if (tv) {
      setTv(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    } else {
      setTv(true);
      await tela.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const matriz = useMemo(
    () =>
      montarMatriz(itens ?? [], {
        hoje,
        sequencia: seq,
        torre,
        ordem: ordemObra,
        todasDaFrente: true, // a primeira linha mostra a sequência executiva da frente
        ...(frente === PADRAO
          ? { frente: FRENTE_PADRAO, incluirSemFrente: true }
          : frente
            ? { frente }
            : {}),
      }),
    [itens, hoje, seq, torre, frente, ordemObra],
  );
  const contagem = useMemo(() => contarStatusGV(matriz), [matriz]);
  // todas as colunas da obra (sem filtro de frente/torre), para reordenar
  const todasColunas = useMemo(
    () => montarMatriz(itens ?? [], { hoje, sequencia: seq, torre: "*", ordem: ordemObra }).colunas,
    [itens, hoje, seq, ordemObra],
  );
  const semChave = (itens ?? []).filter((i) => !i.pavimento || !i.atividade).length;
  const nomeTorre = torre === "*" ? "" : torre ? rotuloTorre(torre) : "Sem torre";

  const exportar = async (tipo: "pdf" | "xlsx") => {
    setOcupado(tipo === "pdf" ? "Gerando PDF…" : "Gerando Excel…");
    try {
      const ex = await import("@/lib/gestao-vista-exportar");
      const { baixarArquivo } = await import("@/lib/pdf");
      const nome = `gestao-a-vista-${emp.nome}-${hoje}`;
      if (tipo === "pdf")
        baixarArquivo(
          await ex.gerarPdfGestaoVista(matriz, {
            ...opcoes,
            empresa: perfil.empresaNome,
            empreendimento: emp.nome,
            torre: nomeTorre,
            hoje,
          }),
          `${nome}.pdf`,
        );
      else baixarArquivo(await ex.gerarExcelGestaoVista(matriz, opcoes), `${nome}.xlsx`);
    } catch {
      setErro("Não foi possível gerar o arquivo.");
    } finally {
      setOcupado("");
    }
  };

  return (
    <div ref={tela} className={tv ? "h-dvh overflow-hidden bg-obra-fundo p-4" : "space-y-4"}>
      {tv ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border-b-4 border-obra-destaque bg-obra-marca px-4 py-2 text-obra-sobre-verde">
          <h1 className="text-2xl font-extrabold">
            Gestão à Vista · {emp.nome}
            {nomeTorre ? ` · ${nomeTorre}` : ""}
          </h1>
          <span className="text-sm text-obra-dourado-claro">
            Atualizado às {atualizadoEm} · atualiza a cada 5 min
          </span>
          <button
            type="button"
            className="obra-btn-claro ml-auto min-h-11 text-sm"
            onClick={() => void alternarTv()}
          >
            <Minimize className="h-5 w-5" aria-hidden /> Sair do modo TV
          </button>
        </div>
      ) : (
        <section className="obra-card space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="obra-label">Obra</span>
              <select
                className="obra-input w-full"
                value={emp.id}
                onChange={(e) => escolher(e.target.value)}
              >
                {(lista ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
            {matriz.torres.length > 1 && (
              <label className="block">
                <span className="obra-label">Torre</span>
                <select
                  className="obra-input w-full"
                  value={torre}
                  onChange={(e) => setTorre(e.target.value)}
                >
                  <option value="*">Todas</option>
                  {matriz.torres.map((t) => (
                    <option key={t} value={t}>
                      {t ? rotuloTorre(t) : "Sem torre"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {matriz.frentes.length > 0 && (
              <label className="block">
                <span className="obra-label">Frente</span>
                <select
                  className="obra-input w-full"
                  value={frente}
                  onChange={(e) => setFrente(e.target.value)}
                >
                  <option value={PADRAO}>Apartamento + fora da sequência</option>
                  <option value="">Todas as frentes</option>
                  {matriz.frentes.map((f) => (
                    <option key={f} value={f}>
                      {nomeFrente(f)}
                    </option>
                  ))}
                  <option value={FRENTE_SEM}>Fora da sequência</option>
                </select>
              </label>
            )}
          </div>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
            <legend className="obra-label">Mostrar também</legend>
            {(
              [
                ["termino", "Término previsto"],
                ["inicioReal", "Início real"],
                ["base", "Linha de base"],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--obra-bordo)]"
                  checked={opcoes[k]}
                  onChange={(e) => setOpcoes({ ...opcoes, [k]: e.target.checked })}
                />
                {l}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 text-sm"
              onClick={() => void alternarTv()}
            >
              <Maximize className="h-5 w-5" aria-hidden /> Modo TV
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 text-sm"
              disabled={!!ocupado || !matriz.celulas.size}
              onClick={() => void exportar("pdf")}
            >
              <FileDown className="h-5 w-5" aria-hidden /> PDF (A3)
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 text-sm"
              disabled={!!ocupado || !matriz.celulas.size}
              onClick={() => void exportar("xlsx")}
            >
              <FileSpreadsheet className="h-5 w-5" aria-hidden /> Excel
            </button>
            <Link
              to="/planejamento"
              search={{ aba: "cronograma" }}
              className="obra-btn-claro min-h-11 text-sm"
            >
              <CalendarRange className="h-5 w-5" aria-hidden /> Cronograma
            </Link>
          </div>
          {ocupado && <p className="text-sm text-obra-suave">{ocupado}</p>}
        </section>
      )}

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {!itens ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !matriz.celulas.size ? (
        <div className="obra-card space-y-2 p-4 text-sm text-obra-suave">
          <p>
            Nenhum item do cronograma com pavimento e atividade
            {torre !== "*" || frente !== PADRAO ? " neste filtro" : " na frente Apartamento"}.
          </p>
          {gerencia(perfil.papel) && (
            <p className="flex flex-wrap gap-3">
              <Link to="/configuracoes/importacoes/cronograma" className="obra-link">
                Importar o cronograma do MS Project
              </Link>
              <Link to="/planejamento/vinculos" className="obra-link">
                Ver vínculos
              </Link>
            </p>
          )}
        </div>
      ) : (
        <div className={tv ? "space-y-2" : "space-y-2"}>
          <LegendaGV contagem={contagem} tv={tv} />
          <MatrizGestaoVista
            ref={caixa}
            matriz={matriz}
            opcoes={opcoes}
            tv={tv}
            altura={tv ? "max-h-[calc(100dvh-7rem)]" : "max-h-[70vh]"}
            {...(tv ? {} : { onCelula: setCelula })}
          />
          {!tv && gerencia(perfil.papel) && matriz.colunas.some((c) => !c.frente) && (
            <p className="text-xs text-obra-suave">
              {matriz.colunas.filter((c) => !c.frente).length} atividades do cronograma ainda sem
              vínculo com o sequenciamento executivo (no fim da tabela).{" "}
              <Link to="/planejamento/vinculos" className="obra-link">
                Vincular atividades à sequência
              </Link>
            </p>
          )}
          {!tv && semChave > 0 && gerencia(perfil.papel) && (
            <p className="text-xs text-obra-suave">
              {semChave} {semChave === 1 ? "item ficou" : "itens ficaram"} fora da matriz (sem
              pavimento ou atividade).{" "}
              <Link to="/planejamento/vinculos" className="obra-link">
                Corrigir nos vínculos
              </Link>
            </p>
          )}
        </div>
      )}

      {!tv && gerencia(perfil.papel) && itens && (
        <OrdemColunas
          colunas={todasColunas}
          personalizada={ordemObra.length > 0}
          onSalvar={async (ordem) => {
            await salvarOrdemColunas(emp.id, ordem);
            setOrdemObra(ordem);
          }}
        />
      )}
      {!tv && gerencia(perfil.papel) && <LinksTv emp={emp} torres={matriz.torres} />}

      {celula && <ResumoCelula celula={celula} hoje={hoje} onFechar={() => setCelula(null)} />}
    </div>
  );
}

function ResumoCelula({
  celula,
  hoje,
  onFechar,
}: {
  celula: CelulaGV;
  hoje: string;
  onFechar: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-2 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Resumo da célula"
      onClick={(e) => e.target === e.currentTarget && onFechar()}
    >
      <div className="obra-card max-h-[90vh] w-full max-w-lg space-y-3 overflow-auto p-4">
        <div className="flex items-start gap-2">
          <h2 className="flex-1 text-lg font-bold">
            {ROTULO_STATUS_GV[celula.status]} · {pctGV(celula.executado)}
          </h2>
          <button
            type="button"
            className="obra-btn-claro min-h-11 min-w-11 p-0"
            aria-label="Fechar"
            onClick={onFechar}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <ul className="space-y-2">
          {celula.itens.map((i) => {
            const s = statusGV(i, hoje);
            const { classe, Icone } = ESTILO_STATUS[s];
            return (
              <li key={i.id} className="rounded-2xl border border-obra-borda p-3">
                <p className="font-bold text-obra-grafite">{i.nome}</p>
                <p className="text-sm text-obra-suave">
                  Previsto {dataGV(i.inicio)} a {dataGV(i.termino)} · {pctGV(i.executado)}
                  {i.inicioReal ? ` · início real ${dataGV(i.inicioReal)}` : ""}
                  {i.baseInicio ? ` · base ${dataGV(i.baseInicio)}` : ""}
                </p>
                <span
                  className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${classe}`}
                >
                  <Icone className="h-3.5 w-3.5" aria-hidden /> {ROTULO_STATUS_GV[s]}
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link
                    to="/planejamento/$id"
                    params={{ id: i.id }}
                    className="obra-btn min-h-11 text-sm"
                  >
                    Abrir no Prazo
                  </Link>
                  <Link
                    to="/planejamento"
                    search={{ aba: "cronograma" }}
                    className="obra-btn-claro min-h-11 text-sm"
                  >
                    Abrir no Cronograma
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// Links de TV só leitura (só gerência): criar com prazo, copiar e revogar.
function LinksTv({ emp, torres }: { emp: Empreendimento; torres: string[] }) {
  const [links, setLinks] = useState<LinkTv[] | null>(null);
  const [nome, setNome] = useState("");
  const [torre, setTorre] = useState("");
  const [dias, setDias] = useState("30");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => {
    listarLinksTv(emp.id)
      .then(setLinks)
      .catch(() => setLinks([]));
  }, [emp.id]);
  useEffect(carregar, [carregar]);
  const agora = new Date().toISOString();
  const ativos = (links ?? []).filter(
    (l) => !l.revogado_em && (!l.expira_em || l.expira_em > agora),
  );
  const copiar = async (token: string) => {
    try {
      await navigator.clipboard.writeText(urlDaTv(token));
      setMsg("Link copiado.");
    } catch {
      setMsg(urlDaTv(token));
    }
  };
  const criar = async () => {
    setOcupado(true);
    setMsg("");
    try {
      const l = await criarLinkTv(emp.id, {
        nome: nome || "TV",
        torre,
        dias: dias ? Number(dias) : null,
      });
      setNome("");
      carregar();
      await copiar(l.token);
    } catch {
      setMsg("Não foi possível criar o link.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section className="obra-card space-y-3 p-4">
      <div>
        <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
          <Tv className="h-5 w-5" aria-hidden /> Link de TV (só leitura)
        </h2>
        <p className="text-sm text-obra-suave">
          Abre a matriz em tela cheia sem login, com atualização a cada 5 min. Quem tiver o link vê
          esta obra; revogue quando não precisar mais.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block sm:col-span-2">
          <span className="obra-label">Nome</span>
          <input
            className="obra-input w-full"
            value={nome}
            maxLength={80}
            placeholder="Ex.: TV do canteiro"
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        {torres.length > 1 && (
          <label className="block">
            <span className="obra-label">Torre</span>
            <select
              className="obra-input w-full"
              value={torre}
              onChange={(e) => setTorre(e.target.value)}
            >
              <option value="">Todas</option>
              {torres.filter(Boolean).map((t) => (
                <option key={t} value={t}>
                  {rotuloTorre(t)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="obra-label">Expira em</span>
          <select
            className="obra-input w-full"
            value={dias}
            onChange={(e) => setDias(e.target.value)}
          >
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
            <option value="90">90 dias</option>
            <option value="365">1 ano</option>
            <option value="">Sem prazo</option>
          </select>
        </label>
      </div>
      <button
        type="button"
        className="obra-btn min-h-11 text-sm"
        disabled={ocupado}
        onClick={() => void criar()}
      >
        <Link2 className="h-5 w-5" aria-hidden /> Criar link e copiar
      </button>
      {msg && (
        <p role="status" className="break-all text-sm font-semibold text-obra-ok">
          {msg}
        </p>
      )}
      {ativos.length > 0 && (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
          {ativos.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 p-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold text-obra-grafite">
                  {l.nome || "TV"}
                  {l.torre ? ` · ${rotuloTorre(l.torre)}` : ""}
                </p>
                <p className="text-xs text-obra-suave">
                  {l.expira_em
                    ? `Expira em ${new Date(l.expira_em).toLocaleDateString("pt-BR")}`
                    : "Sem prazo"}
                </p>
              </div>
              <button
                type="button"
                className="obra-btn-claro min-h-11 text-sm"
                onClick={() => void copiar(l.token)}
              >
                <Copy className="h-4 w-4" aria-hidden /> Copiar
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 text-sm text-obra-nc"
                onClick={() =>
                  window.confirm("Revogar este link? A TV que estiver usando para de atualizar.") &&
                  void revogarLinkTv(l.id).then(carregar)
                }
              >
                Revogar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
