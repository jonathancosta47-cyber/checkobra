// Aba Cronograma (Prazo): Gantt com EAP, dependências, caminho crítico, linha de base e
// reprogramação. No celular mostra só a grade (compacta, com rolagem lateral); no computador,
// grade + barras (SVAR, carregado sob demanda). Gerência edita; os demais só consultam.
import { revincular } from "@/lib/vinculo-store";
import { ATIVIDADES } from "@/lib/sequenciamento";
import { alturaPavimento, pavimentoDaTarefa, rotuloPavimento } from "@/lib/vinculo-cronograma";
import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePerfil } from "@/components/PerfilContext";
import { dadosDaTarefa, FormTarefa } from "@/components/FormTarefa";
import { Pilulas, SeletorFiltro } from "@/components/modulos";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, ROTULO_STATUS, type Tarefa } from "@/lib/last-planner";
import { lerTarefa, registrarAvanco, salvarTarefa } from "@/lib/last-planner-store";
import type { Empreendimento, Local } from "@/lib/empreendimentos";
import {
  analisar,
  diaUtil,
  duracaoUtil,
  ordenar,
  reprogramar,
  reprogramarAPartirDeHoje,
  terminoPorDuracao,
  type Mudanca,
} from "@/lib/cronograma";
import {
  filtroCronoAtivo,
  montarLinhas,
  temEap,
  responsavelDe,
  type FiltroCrono,
} from "@/lib/cronograma-gantt";
import {
  apagarVinculo,
  calendarioDaObra,
  carregarCronograma,
  criarVinculo,
  itensDaLinhaBase,
  salvarDatas,
  salvarLinhaBase,
  type DadosCronograma,
} from "@/lib/cronograma-store";
import type { Escala, GestosGantt } from "./GanttSvar";
import { STATUS } from "@/lib/cores";

const GanttSvar = lazy(() => import("./GanttSvar"));

const ESCALAS: { v: Escala; l: string }[] = [
  { v: "dia", l: "Dia" },
  { v: "semana", l: "Semana" },
  { v: "mes", l: "Mês" },
  { v: "trimestre", l: "Trimestre" },
];

type Proposta = { titulo: string; mudancas: Mudanca[]; nomes: Map<string, string> };
type Pergunta = { texto: string; ok: string; acao: () => Promise<void> };

function useDesktop() {
  const [d, setD] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches,
  );
  useEffect(() => {
    const m = window.matchMedia("(min-width: 768px)");
    const f = () => setD(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return d;
}

export default function AbaCronograma({
  emp,
  locais,
  hoje,
  onMudou,
}: {
  emp: Empreendimento;
  locais: Local[];
  hoje: string;
  onMudou: () => void; // recarrega o Painel/Tarefas depois de gravar
}) {
  const perfil = usePerfil();
  const pode = gerencia(perfil.papel);
  const desktop = useDesktop();
  const [dados, setDados] = useState<DadosCronograma | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [escala, setEscala] = useState<Escala>("semana");
  const [criticas, setCriticas] = useState(true);
  // coluna Pavimento (lote): ligada por padrão; a escolha fica guardada no navegador
  const [mostrarPav, setMostrarPav] = useState(
    () => typeof window === "undefined" || localStorage.getItem("crono:pavimento") !== "0",
  );
  const alternarPav = () =>
    setMostrarPav((v) => {
      localStorage.setItem("crono:pavimento", v ? "0" : "1");
      return !v;
    });
  const [filtro, setFiltro] = useState<FiltroCrono>({});
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [baseId, setBaseId] = useState("");
  const [base, setBase] = useState<Map<string, { inicio: string; fim: string }> | null>(null);
  const [versao, setVersao] = useState(0);
  const [proposta, setProposta] = useState<Proposta | null>(null);
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const [editando, setEditando] = useState<Tarefa | null>(null);
  const [nomeBase, setNomeBase] = useState<string | null>(null);
  const [telaCheia, setTelaCheia] = useState(false);

  const recarregar = useCallback(
    () =>
      carregarCronograma(emp.id)
        .then((d) => {
          setDados(d);
          setVersao((v) => v + 1);
        })
        .catch(() => setErro("Não foi possível carregar o cronograma. Verifique a internet.")),
    [emp.id],
  );
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  useEffect(() => {
    if (!baseId) return setBase(null);
    itensDaLinhaBase(baseId)
      .then((xs) =>
        setBase(new Map(xs.map((x) => [x.tarefa_id, { inicio: x.inicio, fim: x.fim }]))),
      )
      .catch(() => setErro("Não foi possível ler a linha de base."));
  }, [baseId]);

  const cal = useMemo(() => (dados ? calendarioDaObra(dados) : null), [dados]);
  const analise = useMemo(
    () => (dados && cal ? analisar(dados.tarefas, dados.dependencias, cal) : null),
    [dados, cal],
  );
  // pavimento de cada tarefa: o do vínculo; se ainda não foi calculado, pelo local e pelo nome
  const tarefas = useMemo(() => {
    if (!dados) return [];
    return dados.tarefas.map((t) => {
      if (t.pavimento || t.tipo === "resumo") return t;
      return { ...t, pavimento: pavimentoDaTarefa(t, locais) };
    });
  }, [dados, locais]);
  // ordem da grade: a da EAP quando a obra tem (MS Project); senão a da sequência executiva
  const comEap = useMemo(() => temEap(tarefas), [tarefas]);
  const [pelaSequencia, setPelaSequencia] = useState(false);
  const ordem: "eap" | "sequencia" = comEap && !pelaSequencia ? "eap" : "sequencia";
  const linhas = useMemo(
    () =>
      dados && cal
        ? montarLinhas(tarefas, dados.dependencias, cal, {
            ordem,
            hoje,
            analise,
            base,
            filtro,
            reais: dados.inicioReal,
          })
        : [],
    [dados, tarefas, cal, hoje, analise, base, filtro, ordem],
  );
  const visiveis = useMemo(() => {
    // esconde os filhos dos resumos/grupos recolhidos
    const ocultos = new Set<string>();
    return linhas.filter((l) => {
      if (l.pai && (fechados.has(l.pai) || ocultos.has(l.pai))) {
        ocultos.add(l.id);
        return false;
      }
      return true;
    });
  }, [linhas, fechados]);
  const nomeDe = useMemo(() => new Map(dados?.tarefas.map((t) => [t.id, t.nome]) ?? []), [dados]);
  const opcoes = useMemo(() => {
    const ts = dados?.tarefas.filter((t) => t.tipo !== "resumo") ?? [];
    const uniq = (xs: string[]) =>
      [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const comTarefa = new Set(ts.map((t) => t.local_id));
    return {
      frentes: uniq(ts.map((t) => t.agrupador.trim())),
      responsaveis: uniq(ts.map((t) => responsavelDe(t))),
      locais: locais.filter((l) => comTarefa.has(l.id)),
      pavimentos: [...new Set(tarefas.map((t) => t.pavimento ?? "").filter(Boolean))].sort(
        (a, b) => alturaPavimento(b) - alturaPavimento(a),
      ),
    };
  }, [dados, locais, tarefas]);

  const executar = async (rotulo: string, f: () => Promise<void>, ok = "") => {
    setOcupado(rotulo);
    setErro("");
    setAviso("");
    try {
      await f();
      if (ok) setAviso(ok);
    } catch (e) {
      setErro(
        e instanceof Error && e.message
          ? e.message
          : "Não foi possível gravar. Verifique a internet.",
      );
      setVersao((v) => v + 1);
    } finally {
      setOcupado("");
    }
  };
  const gravarMudancas = (ms: Mudanca[]) =>
    executar(
      "Gravando datas…",
      async () => {
        await salvarDatas(ms);
        await recarregar();
        onMudou();
      },
      ms.length === 1 ? "Data atualizada." : `${ms.length} tarefas reprogramadas.`,
    );
  const propor = (titulo: string, ms: Mudanca[]) => {
    if (!ms.length) {
      setAviso("Nada a reprogramar: as datas já respeitam as dependências.");
      setVersao((v) => v + 1);
      return;
    }
    if (ms.length === 1) return void gravarMudancas(ms);
    setProposta({ titulo, mudancas: ms, nomes: nomeDe });
  };

  const gestos: GestosGantt = {
    onMover: (id, inicio, termino) => {
      if (!dados || !cal) return;
      const t = dados.tarefas.find((x) => x.id === id);
      if (!t) return;
      // arrastar mantém a duração em dias úteis; esticar muda o término
      const moveu =
        inicio !== t.inicio &&
        duracaoCorrida(inicio, termino) === duracaoCorrida(t.inicio, t.termino);
      const ini = diaUtil(inicio, cal);
      const fim =
        t.tipo === "marco"
          ? ini
          : moveu
            ? terminoPorDuracao(ini, duracaoUtil(t.inicio, t.termino, cal), cal)
            : diaUtil(termino < ini ? ini : termino, cal, -1) < ini
              ? ini
              : diaUtil(termino, cal, -1);
      const r = reprogramar(dados.tarefas, dados.dependencias, cal, {
        [id]: { inicio: ini, termino: fim },
      });
      if (r.ciclo)
        return setErro("Há um ciclo nas dependências; corrija os vínculos antes de reprogramar.");
      propor(`Mover "${t.nome}" muda outras tarefas ligadas a ela`, r.mudancas);
    },
    onProgresso: (id, pct) => {
      const t = dados?.tarefas.find((x) => x.id === id);
      if (!t) return;
      void executar(
        "Gravando avanço…",
        async () => {
          await registrarAvanco(t as unknown as Tarefa, pct, hoje);
          await recarregar();
          onMudou();
        },
        `Avanço de "${t.nome}": ${Math.round(pct)}%.`,
      );
    },
    onVincular: (a, s, tipo) => {
      if (!dados) return;
      const novo = { antecessora_id: a, sucessora_id: s, tipo, defasagem_dias: 0 };
      const { ciclo } = ordenar(
        dados.tarefas.map((t) => t.id),
        [...dados.dependencias, novo],
      );
      if (ciclo) {
        setErro("Esse vínculo criaria um ciclo (uma tarefa dependendo dela mesma).");
        return setVersao((v) => v + 1);
      }
      void executar("Ligando tarefas…", async () => {
        await criarVinculo({ empreendimento_id: emp.id, ...novo });
        await recarregar();
      });
    },
    onDesvincular: (depId) => {
      const d = dados?.dependencias.find((x) => x.id === depId);
      if (!d) return;
      setPergunta({
        texto: `Apagar o vínculo "${nomeDe.get(d.antecessora_id) ?? "?"}" → "${nomeDe.get(d.sucessora_id) ?? "?"}"?`,
        ok: "Apagar vínculo",
        acao: async () => {
          await apagarVinculo(depId);
          await recarregar();
        },
      });
    },
    onEditar: (id) => {
      if (!pode) return;
      void executar("Abrindo tarefa…", async () => {
        const r = await lerTarefa(id);
        if (r) setEditando(r.tarefa);
      });
    },
    onAbrir: (id, aberto) =>
      setFechados((f) => {
        const n = new Set(f);
        if (aberto) n.delete(id);
        else n.add(id);
        return n;
      }),
  };

  const resumosIds = linhas
    .filter((l) => l.tipo === "grupo" || l.tipo === "resumo")
    .map((l) => l.id);
  const linhaBase = dados?.linhasBase.find((b) => b.id === baseId);

  const baixarPdf = () =>
    executar("Gerando PDF…", async () => {
      const { gerarPdfCronograma } = await import("@/lib/cronograma-pdf");
      const { baixarArquivo } = await import("@/lib/pdf");
      const blob = await gerarPdfCronograma(linhas, {
        empresa: perfil.empresaNome,
        empreendimento: emp.nome,
        hoje,
        criticas,
        pavimento: mostrarPav,
        base: linhaBase ? linhaBase.nome : null,
      });
      baixarArquivo(blob, `cronograma-${emp.nome}-${hoje}.pdf`);
    });
  const baixarXml = () =>
    executar("Gerando XML…", async () => {
      if (!dados || !cal) return;
      const { gerarXmlMsProject } = await import("@/lib/cronograma-msp");
      const { baixarArquivo } = await import("@/lib/pdf");
      const todas = montarLinhas(tarefas, dados.dependencias, cal, { hoje });
      const xml = gerarXmlMsProject(todas, dados.dependencias, emp.nome);
      baixarArquivo(
        new Blob([xml], { type: "application/xml" }),
        `cronograma-${emp.nome}-${hoje}.xml`,
      );
    });

  if (erro && !dados)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!dados || !cal)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando cronograma…
      </p>
    );
  if (!dados.tarefas.length)
    return (
      <div className="obra-card space-y-3 p-4 text-center text-obra-suave">
        <p>
          Nenhuma tarefa ainda. Importe o cronograma do MS Project (XML), Excel ou CSV, ou cadastre
          na aba Tarefas.
        </p>
        {pode && (
          <Link to="/configuracoes/importacoes/cronograma" className="obra-btn mx-auto text-sm">
            Importar do MS Project
          </Link>
        )}
      </div>
    );

  return (
    <div className="space-y-3">
      {/* indicadores */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <Indicador
          rotulo="Término previsto"
          valor={analise?.termino ? dataBr(analise.termino) : "—"}
        />
        <Indicador
          rotulo="Tarefas críticas"
          valor={String([...(analise?.tarefas.values() ?? [])].filter((a) => a.critica).length)}
        />
        <Indicador rotulo="Vínculos" valor={String(dados.dependencias.length)} />
      </div>
      {analise?.ciclo && (
        <p role="alert" className="obra-alerta-erro">
          Ciclo nas dependências entre:{" "}
          {analise.ciclo.map((id) => nomeDe.get(id) ?? "?").join(" → ")}. O caminho crítico fica
          desligado até corrigir.
        </p>
      )}

      {/* barra de ferramentas */}
      <div className="obra-card space-y-2 p-2">
        {desktop && <Pilulas label="Escala" opcoes={ESCALAS} valor={escala} onChange={setEscala} />}
        <div className="flex flex-wrap gap-2">
          <Botao onClick={() => setFechados(new Set())}>Expandir</Botao>
          <Botao onClick={() => setFechados(new Set(resumosIds))}>Recolher</Botao>
          <Botao ativo={criticas} onClick={() => setCriticas((c) => !c)}>
            Caminho crítico
          </Botao>
          <Botao ativo={mostrarPav} onClick={alternarPav}>
            Coluna Pavimento
          </Botao>
          {comEap && (
            <Botao ativo={pelaSequencia} onClick={() => setPelaSequencia((v) => !v)}>
              Ordenar pela sequência executiva
            </Botao>
          )}
          {dados.linhasBase.length > 0 && (
            <label className="min-w-0">
              <span className="sr-only">Linha de base</span>
              <select
                className="field min-h-11 text-sm font-semibold"
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
              >
                <option value="">Sem linha de base</option>
                {dados.linhasBase.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nome} ({dataBr(b.criada_em.slice(0, 10))})
                  </option>
                ))}
              </select>
            </label>
          )}
          {pode && (
            <>
              <Botao onClick={() => setNomeBase(`Linha de base ${dataBr(hoje)}`)}>
                Salvar linha de base
              </Botao>
              <Botao
                onClick={() => {
                  const r = reprogramarAPartirDeHoje(dados.tarefas, dados.dependencias, cal, hoje);
                  if (r.ciclo)
                    return setErro(
                      "Há um ciclo nas dependências; corrija os vínculos antes de reprogramar.",
                    );
                  propor("Reprogramar a partir de hoje", r.mudancas);
                }}
              >
                Reprogramar a partir de hoje
              </Botao>
            </>
          )}
          <Botao onClick={() => void baixarPdf()}>PDF (A3)</Botao>
          <Botao onClick={() => void baixarXml()}>XML do MS Project</Botao>
          {pode && (
            <Link
              to="/configuracoes/importacoes/cronograma"
              className="inline-flex min-h-11 items-center rounded-lg border border-obra-borda bg-white px-3 text-sm font-semibold"
            >
              Importar do MS Project
            </Link>
          )}
          {desktop && <Botao onClick={() => setTelaCheia(true)}>Tela cheia</Botao>}
        </div>
        {/* filtros */}
        <div className="flex flex-wrap gap-2">
          <input
            className="field min-h-11 min-w-0 flex-1 text-sm"
            placeholder="Buscar tarefa"
            aria-label="Buscar tarefa"
            value={filtro.q ?? ""}
            onChange={(e) => setFiltro({ ...filtro, q: e.target.value })}
          />
          <SeletorFiltro
            label="Frente de serviço"
            todos="Todas as frentes"
            opcoes={opcoes.frentes}
            valor={filtro.frente ?? ""}
            onChange={(v) => setFiltro({ ...filtro, frente: v })}
          />
          {opcoes.locais.length > 0 && (
            <label className="block min-w-0 flex-1">
              <span className="sr-only">Pavimento / local</span>
              <select
                className="field w-full text-sm font-semibold"
                aria-label="Pavimento / local"
                value={filtro.local ?? ""}
                onChange={(e) => setFiltro({ ...filtro, local: e.target.value })}
              >
                <option value="">Todos os locais</option>
                {opcoes.locais.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {opcoes.pavimentos.length > 0 && (
            <label className="block min-w-0 flex-1">
              <span className="sr-only">Pavimento (lote)</span>
              <select
                className="field w-full text-sm font-semibold"
                aria-label="Pavimento (lote)"
                value={filtro.pavimento ?? ""}
                onChange={(e) => setFiltro({ ...filtro, pavimento: e.target.value })}
              >
                <option value="">Todos os pavimentos</option>
                {opcoes.pavimentos.map((p) => (
                  <option key={p} value={p}>
                    {rotuloPavimento(p)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <SeletorFiltro
            label="Responsável"
            todos="Todos os responsáveis"
            opcoes={opcoes.responsaveis}
            valor={filtro.responsavel ?? ""}
            onChange={(v) => setFiltro({ ...filtro, responsavel: v })}
          />
          <Botao
            ativo={!!filtro.soCriticas}
            onClick={() => setFiltro({ ...filtro, soCriticas: !filtro.soCriticas })}
          >
            Só críticas
          </Botao>
          <Botao
            ativo={!!filtro.soAtrasadas}
            onClick={() => setFiltro({ ...filtro, soAtrasadas: !filtro.soAtrasadas })}
          >
            Só atrasadas
          </Botao>
          {filtroCronoAtivo(filtro) && <Botao onClick={() => setFiltro({})}>Limpar filtros</Botao>}
        </div>
      </div>

      {ocupado && (
        <p role="status" className="obra-card p-2 text-center text-sm text-obra-suave">
          {ocupado}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="obra-card p-2 text-center text-sm font-semibold">
          {aviso}
        </p>
      )}
      {!pode && (
        <p className="text-xs text-obra-suave">
          Somente consulta: a edição do cronograma é da engenharia.
        </p>
      )}

      {linhas.length === 0 ? (
        <p className="obra-card p-4 text-center text-obra-suave">
          Nenhuma tarefa com esses filtros.
        </p>
      ) : desktop ? (
        <div
          className={
            telaCheia
              ? "fixed inset-0 z-50 flex flex-col bg-white p-2"
              : "obra-card overflow-hidden p-0"
          }
        >
          {telaCheia && (
            <div className="flex items-center justify-between gap-2 pb-2">
              <Pilulas label="Escala" opcoes={ESCALAS} valor={escala} onChange={setEscala} />
              <Botao onClick={() => setTelaCheia(false)}>Fechar tela cheia</Botao>
            </div>
          )}
          <div
            style={{ height: telaCheia ? "100%" : "min(70vh, 640px)" }}
            className="min-h-0 flex-1"
          >
            <Suspense
              fallback={<p className="p-4 text-center text-obra-suave">Preparando o Gantt…</p>}
            >
              <GanttSvar
                linhas={linhas}
                deps={dados.dependencias}
                cal={cal}
                hoje={hoje}
                escala={escala}
                criticas={criticas && !analise?.ciclo}
                pavimento={mostrarPav}
                readonly={!pode || !!ocupado}
                fechados={fechados}
                versao={versao}
                gestos={gestos}
              />
            </Suspense>
          </div>
        </div>
      ) : (
        <GradeCompacta
          linhas={visiveis}
          fechados={fechados}
          criticas={criticas}
          pavimento={mostrarPav}
          onAbrir={gestos.onAbrir}
          {...(pode ? { onEditar: gestos.onEditar } : {})}
        />
      )}
      <Legenda criticas={criticas} base={!!base} />

      {/* reprogramação: confirmar antes de gravar */}
      {proposta && (
        <Dialogo titulo={proposta.titulo}>
          <p className="text-sm">
            {proposta.mudancas.length} tarefa(s) mudam de data para respeitar as dependências e o
            calendário da obra:
          </p>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {proposta.mudancas.map((m) => (
              <li key={m.id} className="rounded bg-obra-bege px-2 py-1">
                <b>{proposta.nomes.get(m.id) ?? "Tarefa"}</b>
                <br />
                <span className="text-obra-suave">
                  {dataBr(m.antes.inicio)}–{dataBr(m.antes.termino)}
                </span>{" "}
                → {dataBr(m.inicio)}–{dataBr(m.termino)}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Botao
              onClick={() => {
                setProposta(null);
                setVersao((v) => v + 1);
              }}
            >
              Cancelar
            </Botao>
            <button
              type="button"
              className="obra-botao min-h-11 px-4"
              onClick={() => {
                const ms = proposta.mudancas;
                setProposta(null);
                void gravarMudancas(ms);
              }}
            >
              Reprogramar {proposta.mudancas.length}
            </button>
          </div>
        </Dialogo>
      )}
      {pergunta && (
        <Dialogo titulo="Confirmar">
          <p className="text-sm">{pergunta.texto}</p>
          <div className="flex justify-end gap-2">
            <Botao onClick={() => setPergunta(null)}>Cancelar</Botao>
            <button
              type="button"
              className="obra-botao min-h-11 px-4"
              onClick={() => {
                const p = pergunta;
                setPergunta(null);
                void executar("Gravando…", p.acao);
              }}
            >
              {pergunta.ok}
            </button>
          </div>
        </Dialogo>
      )}
      {nomeBase !== null && (
        <Dialogo titulo="Salvar linha de base">
          <p className="text-sm text-obra-suave">
            Guarda as datas atuais de todas as tarefas para comparar o realizado com o planejado.
          </p>
          <input
            className="field min-h-11 w-full"
            aria-label="Nome da linha de base"
            value={nomeBase}
            onChange={(e) => setNomeBase(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Botao onClick={() => setNomeBase(null)}>Cancelar</Botao>
            <button
              type="button"
              className="obra-botao min-h-11 px-4"
              disabled={!nomeBase.trim()}
              onClick={() => {
                const nome = nomeBase.trim();
                setNomeBase(null);
                void executar(
                  "Salvando linha de base…",
                  async () => {
                    const id = await salvarLinhaBase(emp.id, nome);
                    await recarregar();
                    setBaseId(id);
                  },
                  `Linha de base "${nome}" salva.`,
                );
              }}
            >
              Salvar
            </button>
          </div>
        </Dialogo>
      )}
      {editando && (
        <Dialogo titulo="Editar tarefa">
          <FormTarefa
            empreendimentoId={emp.id}
            inicial={dadosDaTarefa(editando)}
            sugestoes={{ agrupadores: opcoes.frentes, pacotes: [] }}
            rotuloSalvar="Salvar"
            onCancelar={() => setEditando(null)}
            onSalvar={async (d) => {
              await salvarTarefa(editando.id, emp.id, d);
              setEditando(null);
              // vínculo automático: recalcula pavimento/atividade e funde tarefas repetidas
              await revincular(emp.id, ATIVIDADES).catch(() => null);
              await recarregar();
              onMudou();
            }}
          />
        </Dialogo>
      )}
    </div>
  );
}

const duracaoCorrida = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="obra-card p-2">
      <p className="text-[11px] font-semibold uppercase text-obra-suave">{rotulo}</p>
      <p className="text-base font-bold">{valor}</p>
    </div>
  );
}

function Botao({
  onClick,
  ativo,
  children,
}: {
  onClick: () => void;
  ativo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${
        ativo ? "border-obra-acao bg-obra-acao text-white" : "border-obra-borda bg-white"
      }`}
    >
      {children}
    </button>
  );
}

function Dialogo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-2 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div className="obra-card max-h-[90vh] w-full max-w-lg space-y-3 overflow-auto p-4">
        <h2 className="text-lg font-bold">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

const COR_STATUS: Record<string, string> = {
  em_dia: STATUS.info,
  alerta: STATUS.alerta,
  atrasado: STATUS.erro,
  concluido: STATUS.ok,
};

function Legenda({ criticas, base }: { criticas: boolean; base: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-obra-suave">
      {Object.entries(COR_STATUS).map(([s, c]) => (
        <span key={s} className="inline-flex items-center gap-1">
          <i className="inline-block h-3 w-5 rounded-sm" style={{ background: c }} />
          {ROTULO_STATUS[s as keyof typeof ROTULO_STATUS]}
        </span>
      ))}
      {criticas && (
        <span className="inline-flex items-center gap-1">
          <i
            className="inline-block h-3 w-5 rounded-sm border-2"
            style={{ borderColor: STATUS.erro }}
          />
          Caminho crítico
        </span>
      )}
      {base && (
        <span className="inline-flex items-center gap-1">
          <i className="inline-block h-1.5 w-5 rounded-sm" style={{ background: STATUS.neutro }} />
          Linha de base
        </span>
      )}
      <span className="inline-flex items-center gap-1">
        <i className="inline-block h-3 w-0.5" style={{ background: "var(--obra-laranja)" }} />
        Hoje
      </span>
    </div>
  );
}

// Celular: só a grade, compacta, com rolagem lateral.
function GradeCompacta({
  linhas,
  fechados,
  criticas,
  pavimento,
  onAbrir,
  onEditar,
}: {
  linhas: ReturnType<typeof montarLinhas>;
  fechados: Set<string>;
  criticas: boolean;
  pavimento: boolean;
  onAbrir: (id: string, aberto: boolean) => void;
  onEditar?: (id: string) => void;
}) {
  return (
    <div className="obra-card overflow-x-auto p-0">
      <table className="w-max min-w-full text-xs">
        <thead className="bg-obra-bege text-left">
          <tr>
            <th className="px-2 py-2 text-right">Nº</th>
            <th className="px-2 py-2">Tarefa</th>
            {pavimento && <th className="px-2 py-2">Pavimento</th>}
            <th className="px-2 py-2 text-right">Dur.</th>
            <th className="px-2 py-2">Início</th>
            <th className="px-2 py-2">Fim</th>
            <th className="px-2 py-2 text-right">%</th>
            <th className="px-2 py-2">Início real</th>
            <th className="px-2 py-2">Antec.</th>
            <th className="px-2 py-2 text-right">Folga</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const resumo = l.tipo === "grupo" || l.tipo === "resumo";
            return (
              <tr key={l.id} className="border-t border-obra-borda">
                <td className="px-2 py-1 text-right text-obra-suave">{l.numero}</td>
                <td className="max-w-[220px] px-2 py-1" style={{ paddingLeft: 8 + l.nivel * 12 }}>
                  {resumo ? (
                    <button
                      type="button"
                      className="flex min-h-11 items-center gap-1 text-left font-bold"
                      aria-expanded={!fechados.has(l.id)}
                      onClick={() => onAbrir(l.id, fechados.has(l.id))}
                    >
                      <span aria-hidden>{fechados.has(l.id) ? "▸" : "▾"}</span>
                      <span className="truncate">{l.nome}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!onEditar}
                      className="flex min-h-11 w-full items-center gap-1.5 text-left disabled:cursor-default"
                      onClick={() => onEditar?.(l.id)}
                    >
                      <i
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          background: COR_STATUS[l.status],
                          outline: criticas && l.critica ? `2px solid ${STATUS.erro}` : undefined,
                          outlineOffset: 1,
                        }}
                        title={ROTULO_STATUS[l.status]}
                      />
                      <span className="truncate">
                        {l.tipo === "marco" ? "◆ " : ""}
                        {l.nome}
                      </span>
                    </button>
                  )}
                </td>
                {pavimento && (
                  <td className="whitespace-nowrap px-2 py-1">
                    {l.pavimento ? rotuloPavimento(l.pavimento) : ""}
                  </td>
                )}
                <td className="px-2 py-1 text-right">{l.duracao}d</td>
                <td className="px-2 py-1">{dataBr(l.inicio)}</td>
                <td className="px-2 py-1">{dataBr(l.termino)}</td>
                <td className="px-2 py-1 text-right">{Math.round(l.executado)}%</td>
                <td className="px-2 py-1">{l.inicioReal ? dataBr(l.inicioReal) : ""}</td>
                <td className="px-2 py-1">{l.antecessoras}</td>
                <td className="px-2 py-1 text-right">{l.folga === null ? "" : `${l.folga}d`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
