import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Percent,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { usePerfil } from "@/components/PerfilContext";
import { ExcluirOrcamento } from "@/components/ExcluirOrcamento";
import {
  custosDasComposicoes,
  listarInsumos,
  listarItensDasComposicoes,
} from "@/lib/insumos-store";
import { ROTULO_CATEGORIA_INSUMO } from "@/lib/composicoes";
import {
  aplicarPosicoes,
  comFilhos,
  descendentesDe,
  empilhar,
  mover,
  paisPrimeiro,
  posicoesAntes,
  trocarDeEtapa,
  type Desfazer,
  type Posicao,
} from "@/lib/orcamento-edicao";
import { ArrowDown, ArrowUp, ListChecks, ListOrdered, Undo2 } from "lucide-react";
import { MontarPorSequencia, OrcamentoPorSequencia } from "@/components/OrcamentoPorSequencia";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { PlanilhaOrcamento } from "@/components/PlanilhaOrcamento";
import { IndiceCorrecao } from "@/components/IndiceCorrecao";
import {
  aplicarPendentes,
  limparPendentes,
  paraGravar,
  registrarEdicao,
  type Alteracao,
} from "@/lib/orcamento-planilha";
import { ResumoOrcamento } from "@/components/ResumoOrcamento";
import { FisicoFinanceiro } from "@/components/FisicoFinanceiro";
import {
  calcularOrcamento,
  diferencaDeReferencia,
  proximaOrdem,
  renumerar,
  rotuloVersao,
  todasAsLinhas,
  type Fonte,
  type ItemOrcamento,
  type Orcamento,
  ROTULO_SITUACAO,
  situacaoDo,
} from "@/lib/orcamento";
import {
  apagarItem,
  apagarItens,
  criarItens,
  gravarPosicoes,
  aprovarOrcamento,
  atualizarOrcamento,
  custosNaReferencia,
  gravarNumeracao,
  lerOrcamento,
  novaVersao,
  salvarAlteracoes,
  salvarItem,
  trocarReferencia,
  vigenteDoEmpreendimento,
} from "@/lib/orcamento-store";
import {
  buscarSinapi,
  listarReferencias,
  type ItemBusca,
  type Referencia,
  analiticoDaComposicao,
  type LinhaAnalitico,
} from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { lerNumero } from "@/lib/importar-cronograma";
import { sugerirAtividade } from "@/lib/importar-cronograma";
import { ATIVIDADES, FRENTES } from "@/lib/sequenciamento";
import { centavos, multiplicar, percentual, qtd7, quantidade, reais } from "@/lib/moeda";
import { baixarArquivo, compartilharArquivo } from "@/lib/pdf";
import { hojeLocal } from "@/lib/last-planner";

export const Route = createFileRoute("/orcamento/$id")({
  head: () => ({ meta: [{ title: "Orçamento — CheckObra" }] }),
  // ?etapa=<id>: abre a planilha já filtrada naquela etapa (vem do total por etapa do módulo)
  validateSearch: (s: Record<string, unknown>): { etapa?: string } =>
    typeof s["etapa"] === "string" ? { etapa: s["etapa"] } : {},
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  const { etapa } = Route.useSearch();
  return (
    <Pagina className="max-w-6xl">
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="O orçamento é acessado pelo admin da empresa ou por um engenheiro.">
          <Editor key={id} id={id} etapaInicial={etapa} />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

type Aba = "planilha" | "resumo" | "fisico";
type Painel =
  null | "adicionar-etapa" | "adicionar-item" | "referencia" | "sequenciamento" | "indice";
const numeroBr = (v: string) => {
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? null : n;
};

function Editor({ id, etapaInicial }: { id: string; etapaInicial?: string | undefined }) {
  const navigate = useNavigate();
  const perfil = usePerfil();
  const { lista: empreendimentos } = useEmpreendimentos();
  const [orc, setOrc] = useState<Orcamento | null>(null);
  const [itens, setItens] = useState<ItemOrcamento[]>([]);
  const [referencia, setReferencia] = useState<Referencia | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [carregado, setCarregado] = useState(false);
  const [aba, setAba] = useState<Aba>("planilha");
  const [painel, setPainel] = useState<Painel>(null);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [vigenteId, setVigenteId] = useState<string | null>(null);
  const [confirmarAprovacao, setConfirmarAprovacao] = useState(false);
  const [marcados, setMarcados] = useState<Set<string> | null>(null); // null = fora do modo seleção
  const [pilha, setPilha] = useState<Desfazer<ItemOrcamento>[]>([]);
  const [visao, setVisao] = useState<"numeracao" | "sequencia">("numeracao");
  // edição direta na planilha: alterações que ainda não foram gravadas
  const [pendentes, setPendentes] = useState<Map<string, Alteracao>>(new Map());
  const [notasIndice, setNotasIndice] = useState<string[]>([]);
  const qtdPendentes = pendentes.size;
  useEffect(() => {
    if (!qtdPendentes) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [qtdPendentes]);

  const recarregar = useCallback(async () => {
    try {
      const r = await lerOrcamento(id);
      if (!r) {
        setErro("Orçamento não encontrado.");
      } else {
        setOrc(r.orcamento);
        setItens(r.itens);
        setReferencia(r.referencia);
        setVigenteId((await vigenteDoEmpreendimento(r.orcamento.empreendimento_id))?.id ?? null);
      }
    } catch {
      setErro("Não foi possível carregar o orçamento. Verifique a internet.");
    } finally {
      setCarregado(true);
    }
  }, [id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const bdi = Number(orc?.bdi_percentual ?? 0);
  const naTela = useMemo(() => aplicarPendentes(itens, pendentes), [itens, pendentes]);
  const calc = useMemo(() => calcularOrcamento(naTela, bdi), [naTela, bdi]);
  const editavel = orc?.status === "rascunho";
  const emp = empreendimentos?.find((e) => e.id === orc?.empreendimento_id);

  // mantém número e nível gravados iguais à posição na árvore (para exportar e importar)
  const numerar = useCallback(async (lista: ItemOrcamento[]) => {
    const m = renumerar(lista);
    if (!m.length) return;
    setItens((l) => l.map((i) => ({ ...i, ...(m.find((x) => x.id === i.id) ?? {}) })));
    await gravarNumeracao(m).catch(() => undefined);
  }, []);

  const executar = async (rotulo: string, fn: () => Promise<void>, falha: string) => {
    setOcupado(rotulo);
    setErro("");
    setAviso("");
    try {
      await fn();
    } catch (e) {
      setErro(
        e instanceof Error && /só leitura|aprovado|contrato/i.test(e.message)
          ? e.message.replace(/^.*?(Item em contrato)/, "$1")
          : falha,
      );
    } finally {
      setOcupado("");
    }
  };

  const adicionar = async (d: Partial<ItemOrcamento>, paiId: string | null) =>
    executar(
      "Adicionando…",
      async () => {
        const novo = await salvarItem(null, id, {
          ...d,
          pai_id: paiId,
          ordem: proximaOrdem(itens, paiId),
          nivel: paiId ? (calc.porId.get(paiId)?.nivel ?? 1) + 1 : 1,
        });
        const lista = [...itens, novo];
        setItens(lista);
        setSelecionado(novo.id);
        setPainel(null);
        setPilha((p) =>
          empilhar(p, { tipo: "incluido", rotulo: `incluir ${novo.descricao}`, id: novo.id }),
        );
        await numerar(lista);
      },
      "Não foi possível adicionar.",
    );

  const atualizarItem = async (itemId: string, d: Partial<ItemOrcamento>) =>
    executar(
      "Salvando…",
      async () => {
        const atual = itens.find((i) => i.id === itemId);
        const salvo = await salvarItem(itemId, id, d);
        setItens((l) => l.map((i) => (i.id === itemId ? salvo : i)));
        setPendentes((p) =>
          limparPendentes(
            p,
            itens.map((i) => i.id),
            { id: itemId, campos: Object.keys(d) },
          ),
        );
        if (atual) {
          const antes = Object.fromEntries(
            Object.keys(d).map((k) => [k, atual[k as keyof ItemOrcamento]]),
          ) as Partial<ItemOrcamento>;
          setPilha((p) =>
            empilhar(p, { tipo: "campos", rotulo: `editar ${atual.descricao}`, id: itemId, antes }),
          );
        }
      },
      "Não foi possível salvar.",
    );

  const reposicionar = (mudancas: Posicao[], rotulo: string) =>
    executar(
      "Movendo…",
      async () => {
        if (!mudancas.length) return;
        const antes = posicoesAntes(itens, mudancas);
        await gravarPosicoes(mudancas);
        const lista = aplicarPosicoes(itens, mudancas);
        setItens(lista);
        setPilha((p) => empilhar(p, { tipo: "posicoes", rotulo, antes }));
        await numerar(lista);
      },
      "Não foi possível mover.",
    );

  // exclui as linhas (com o que está dentro delas); dá para desfazer nesta sessão
  const excluirLinhas = (ids: string[], rotulo: string) =>
    executar(
      "Excluindo…",
      async () => {
        const fora = comFilhos(itens, ids);
        const removidos = itens.filter((i) => fora.has(i.id));
        // só as de cima: as de dentro vão em cascata
        const topo = removidos.filter((i) => !i.pai_id || !fora.has(i.pai_id)).map((i) => i.id);
        await apagarItens(topo);
        const lista = itens.filter((i) => !fora.has(i.id));
        setItens(lista);
        setPendentes((p) =>
          limparPendentes(
            p,
            lista.map((i) => i.id),
          ),
        );
        setSelecionado(null);
        setMarcados(null);
        setPilha((p) => empilhar(p, { tipo: "excluidos", rotulo, itens: removidos }));
        await numerar(lista);
      },
      "Não foi possível excluir.",
    );

  const desfazer = () => {
    const ultimo = pilha.at(-1);
    if (!ultimo) return;
    void executar(
      "Desfazendo…",
      async () => {
        if (ultimo.tipo === "campos") {
          const salvo = await salvarItem(ultimo.id, id, ultimo.antes);
          setItens((l) => l.map((i) => (i.id === ultimo.id ? salvo : i)));
        } else if (ultimo.tipo === "lote") {
          const salvos = await salvarAlteracoes(
            ultimo.antes.map((x) => ({ id: x.id, d: x.antes })),
          );
          const porId = new Map(salvos.map((x) => [x.id, x]));
          setItens((l) => l.map((i) => porId.get(i.id) ?? i));
        } else if (ultimo.tipo === "posicoes") {
          await gravarPosicoes(ultimo.antes);
          const lista = aplicarPosicoes(itens, ultimo.antes);
          setItens(lista);
          await numerar(lista);
        } else if (ultimo.tipo === "excluidos") {
          const volta = paisPrimeiro(ultimo.itens);
          await criarItens(
            id,
            volta.map((i) => ({ ...i })),
          );
          const lista = [...itens, ...volta];
          setItens(lista);
          await numerar(lista);
        } else {
          const fora = comFilhos(itens, [ultimo.id]);
          await apagarItem(ultimo.id);
          const lista = itens.filter((i) => !fora.has(i.id));
          setItens(lista);
          setSelecionado(null);
          await numerar(lista);
        }
        setPilha((p) => p.slice(0, -1));
        setAviso(`Desfeito: ${ultimo.rotulo}.`);
      },
      "Não foi possível desfazer.",
    );
  };

  // edição na célula: só marca como pendente (os totais já mudam na tela)
  const editarCelula = (itemId: string, campos: Alteracao) => {
    const original = itens.find((i) => i.id === itemId);
    if (!original) return;
    setAviso("");
    setPendentes((p) => registrarEdicao(p, original, campos));
  };

  const salvarPlanilha = () =>
    executar(
      "Salvando a planilha…",
      async () => {
        const lista = paraGravar(itens, pendentes);
        if (!lista.length) return;
        const salvos = await salvarAlteracoes(lista.map(({ id: i, d }) => ({ id: i, d })));
        const porId = new Map(salvos.map((x) => [x.id, x]));
        setItens((l) => l.map((i) => porId.get(i.id) ?? i));
        setPendentes(new Map());
        if (notasIndice.length && orc) {
          const obs = [orc.observacoes.trim(), ...notasIndice].filter(Boolean).join("\n");
          setOrc(await atualizarOrcamento(orc.id, { observacoes: obs }).catch(() => orc));
          setNotasIndice([]);
        }
        setPilha((p) =>
          empilhar<ItemOrcamento>(p, {
            tipo: "lote",
            rotulo: `salvar ${lista.length} ${lista.length === 1 ? "linha" : "linhas"}`,
            antes: lista.map(({ id: i, antes }) => ({ id: i, antes })),
          }),
        );
        setAviso(
          `Planilha salva: ${lista.length} ${lista.length === 1 ? "linha alterada" : "linhas alteradas"}.`,
        );
      },
      "Não foi possível salvar a planilha. Suas alterações continuam na tela; tente de novo.",
    );

  const descartar = () => {
    if (
      !window.confirm(
        `Descartar ${qtdPendentes} ${qtdPendentes === 1 ? "alteração" : "alterações"} não salvas?`,
      )
    )
      return;
    setPendentes(new Map());
    setNotasIndice([]);
    setAviso("Alterações descartadas.");
  };

  if (!carregado) return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  if (!orc)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro || "Orçamento não encontrado."}
      </p>
    );

  const situacao = situacaoDo(orc, vigenteId);
  const sel = selecionado ? calc.porId.get(selecionado) : undefined;
  const etapas = todasAsLinhas(calc.raiz).filter((n) => n.item.tipo === "etapa");
  const paiPadrao = sel
    ? sel.item.tipo === "etapa"
      ? sel.item.id
      : (sel.item.pai_id ?? null)
    : (etapas[etapas.length - 1]?.item.id ?? null);

  const exportar = async (tipo: "pdf" | "xlsx", compartilhar = false) =>
    executar(
      "Gerando arquivo…",
      async () => {
        const exp = await import("@/lib/orcamento-exportar");
        const nome = exp.nomeDoArquivo(orc, tipo);
        const blob =
          tipo === "pdf"
            ? await exp.gerarPdfOrcamento(orc, calc.raiz, calc.totais, {
                empresa: perfil.empresaNome,
                empreendimento: emp?.nome ?? "",
                referencia: referencia ? rotuloReferencia(referencia) : "",
                emissao: hojeLocal(),
              })
            : await exp.gerarExcel(calc.raiz, calc.totais);
        if (compartilhar) await compartilharArquivo(blob, nome, rotuloVersao(orc));
        else baixarArquivo(blob, nome);
      },
      "Não foi possível gerar o arquivo.",
    );

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold text-obra-grafite">{orc.nome}</span>
              <span className="text-sm font-bold text-obra-suave">v{orc.versao}</span>
              <Etiqueta
                tom={
                  situacao === "vigente" ? "ok" : situacao === "rascunho" ? "aberta" : "andamento"
                }
              >
                {ROTULO_SITUACAO[situacao]}
              </Etiqueta>
            </p>
            <p className="text-sm text-obra-suave">
              {emp?.nome ?? ""} · SINAPI{" "}
              {referencia ? rotuloReferencia(referencia) : "sem referência"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-obra-suave">Preço total (com BDI)</p>
            <p className="text-xl font-extrabold break-all text-obra-grafite tabular-nums sm:text-2xl">
              {reais(calc.totais.preco)}
            </p>
            <p className="text-xs text-obra-suave">custo {reais(calc.totais.custo)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block w-32">
            <span className="obra-label">BDI (%)</span>
            <CampoTexto
              valor={String(bdi).replace(".", ",")}
              desabilitado={!editavel}
              onSalvar={(v) => {
                const n = numeroBr(v);
                if (n === null || n < 0) return setErro("BDI inválido.");
                void executar(
                  "Salvando…",
                  async () => setOrc(await atualizarOrcamento(orc.id, { bdi_percentual: n })),
                  "Não foi possível salvar o BDI.",
                );
              }}
            />
          </label>
          <div className="flex flex-1 flex-wrap justify-end gap-2">
            {editavel && (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() =>
                  qtdPendentes
                    ? setErro(
                        "Salve (ou descarte) as alterações da planilha antes de trocar a referência.",
                      )
                    : setPainel("referencia")
                }
              >
                <RefreshCw className="h-4 w-4" aria-hidden /> Referência SINAPI
              </button>
            )}
            <button
              type="button"
              className="obra-btn-claro text-sm"
              disabled={!!ocupado}
              onClick={() => void exportar("pdf")}
            >
              <FileText className="h-4 w-4" aria-hidden /> PDF
            </button>
            <button
              type="button"
              className="obra-btn-claro text-sm"
              disabled={!!ocupado}
              onClick={() => void exportar("xlsx")}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden /> Excel
            </button>
            <button
              type="button"
              className={editavel ? "obra-btn-claro text-sm" : "obra-btn text-sm"}
              disabled={!!ocupado}
              onClick={() =>
                qtdPendentes
                  ? setErro("Salve (ou descarte) as alterações da planilha antes de duplicar.")
                  : void executar(
                      "Criando nova versão…",
                      async () => {
                        const novo = await novaVersao(orc.id);
                        void navigate({ to: "/orcamento/$id", params: { id: novo } });
                      },
                      "Não foi possível criar a nova versão.",
                    )
              }
            >
              <Copy className="h-4 w-4" aria-hidden /> Duplicar como nova versão
            </button>
            {editavel && (
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!!ocupado}
                aria-expanded={confirmarAprovacao}
                title={qtdPendentes ? "Salve a planilha antes de aprovar" : undefined}
                onClick={() =>
                  qtdPendentes
                    ? setErro("Salve (ou descarte) as alterações da planilha antes de aprovar.")
                    : setConfirmarAprovacao(true)
                }
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Marcar como aprovado
              </button>
            )}
          </div>
        </div>
        {confirmarAprovacao && editavel && (
          <div
            role="alertdialog"
            aria-labelledby="titulo-aprovar"
            className="space-y-2 rounded-2xl border-2 border-obra-laranja bg-obra-bege p-3 text-sm"
          >
            <p id="titulo-aprovar" className="font-extrabold text-obra-grafite">
              Marcar {orc.nome} v{orc.versao} como aprovado?
            </p>
            <ul className="list-disc space-y-0.5 pl-5 text-obra-grafite">
              <li>
                Ele passa a ser o orçamento vigente de {emp?.nome ?? "o empreendimento"}: a base das
                medições.
              </li>
              {vigenteId && vigenteId !== orc.id && (
                <li>
                  O aprovado que era o vigente fica como “substituído” (continua guardado, só
                  leitura).
                </li>
              )}
              <li>Fica só leitura. Para mudar depois, use “Duplicar como nova versão”.</li>
            </ul>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setConfirmarAprovacao(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!!ocupado}
                onClick={() =>
                  void executar(
                    "Aprovando…",
                    async () => {
                      const aprovado = await aprovarOrcamento(orc.id);
                      setOrc(aprovado);
                      setVigenteId(aprovado.id);
                      setConfirmarAprovacao(false);
                      setAviso("Orçamento aprovado: agora é o vigente deste empreendimento.");
                    },
                    "Não foi possível aprovar.",
                  )
                }
              >
                Aprovar
              </button>
            </div>
          </div>
        )}
        {ocupado && (
          <p role="status" className="obra-aviso">
            {ocupado}
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {aviso && <p className="obra-aviso">{aviso}</p>}
      </section>

      {painel === "referencia" && (
        <TrocarReferencia
          orc={orc}
          atual={referencia}
          nos={todasAsLinhas(calc.raiz)}
          onFechar={() => setPainel(null)}
          onTrocou={async (msg) => {
            setPainel(null);
            setAviso(msg);
            await recarregar();
          }}
        />
      )}

      <div className="obra-card p-2">
        <Pilulas
          label="Seção do orçamento"
          opcoes={[
            { v: "planilha" as const, l: "Planilha" },
            { v: "resumo" as const, l: "Resumo e curva ABC" },
            { v: "fisico" as const, l: "Físico-financeiro" },
          ]}
          valor={aba}
          onChange={setAba}
        />
      </div>

      {aba === "planilha" && (
        <>
          {editavel && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setPainel("adicionar-etapa")}
              >
                <FolderPlus className="h-4 w-4" aria-hidden /> Etapa
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                onClick={() => setPainel("adicionar-item")}
              >
                <Plus className="h-4 w-4" aria-hidden /> Item
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setPainel("sequenciamento")}
              >
                <ListOrdered className="h-4 w-4" aria-hidden /> Montar pelo sequenciamento
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                aria-expanded={painel === "indice"}
                onClick={() => setPainel(painel === "indice" ? null : "indice")}
              >
                <Percent className="h-4 w-4" aria-hidden /> Índice de correção
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                aria-pressed={marcados !== null}
                onClick={() => {
                  setSelecionado(null);
                  setMarcados((m) => (m ? null : new Set()));
                }}
              >
                <ListChecks className="h-4 w-4" aria-hidden />{" "}
                {marcados ? "Sair da seleção" : "Selecionar"}
              </button>
              {pilha.length > 0 && (
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  disabled={!!ocupado}
                  onClick={desfazer}
                  title={`Desfazer: ${pilha.at(-1)!.rotulo}`}
                >
                  <Undo2 className="h-4 w-4" aria-hidden /> Desfazer
                </button>
              )}
            </div>
          )}
          {editavel && qtdPendentes > 0 && (
            <div
              className="obra-card sticky top-2 z-30 flex flex-wrap items-center justify-between gap-2 border-2 border-obra-laranja p-3"
              role="region"
              aria-label="Alterações não salvas"
            >
              <p className="text-sm font-bold text-obra-grafite">
                {qtdPendentes} {qtdPendentes === 1 ? "linha alterada" : "linhas alteradas"} sem
                salvar · total {reais(calc.totais.preco)}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  disabled={!!ocupado}
                  onClick={descartar}
                >
                  Descartar
                </button>
                <button
                  type="button"
                  className="obra-btn text-sm"
                  disabled={!!ocupado}
                  onClick={() => void salvarPlanilha()}
                >
                  <Save className="h-4 w-4" aria-hidden /> Salvar planilha
                </button>
              </div>
            </div>
          )}
          {painel === "indice" && editavel && (
            <IndiceCorrecao
              itens={naTela}
              bdi={bdi}
              etapas={etapas.map((e) => ({
                id: e.item.id,
                rotulo: `${e.numero} ${e.item.descricao}`,
              }))}
              onFechar={() => setPainel(null)}
              onAplicar={(mudancas, nota) => {
                setPendentes((p) => {
                  let n = p;
                  for (const m of mudancas) {
                    const original = itens.find((i) => i.id === m.id);
                    if (original) n = registrarEdicao(n, original, { custo_unitario: m.depois });
                  }
                  return new Map(n);
                });
                setNotasIndice((l) => [...l, nota]);
                setPainel(null);
                setAviso(
                  `Índice aplicado em ${mudancas.length} ${mudancas.length === 1 ? "item" : "itens"}. Confira e toque em “Salvar planilha”.`,
                );
              }}
            />
          )}
          {editavel && marcados && (
            <div
              className="obra-card flex flex-wrap items-center justify-between gap-2 border-2 border-obra-laranja p-3"
              role="region"
              aria-label="Linhas selecionadas"
            >
              <p className="text-sm font-bold text-obra-grafite">
                {marcados.size} {marcados.size === 1 ? "linha marcada" : "linhas marcadas"}
                {marcados.size > 0 &&
                  comFilhos(itens, marcados).size > marcados.size &&
                  ` (${comFilhos(itens, marcados).size} com o que está dentro das etapas)`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  onClick={() => setMarcados(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="obra-btn text-sm"
                  disabled={!marcados.size || !!ocupado}
                  onClick={() => {
                    const total = comFilhos(itens, marcados).size;
                    if (
                      !window.confirm(
                        `Excluir ${total} ${total === 1 ? "linha" : "linhas"} (etapas levam os itens de dentro)? Dá para desfazer enquanto você estiver nesta tela. Itens que estão em contrato não são excluídos.`,
                      )
                    )
                      return;
                    void excluirLinhas([...marcados], `excluir ${total} linhas`);
                  }}
                >
                  Excluir
                </button>
              </div>
            </div>
          )}
          {painel === "adicionar-etapa" && (
            <NovaEtapa
              etapas={etapas.map((e) => ({
                id: e.item.id,
                rotulo: `${e.numero} ${e.item.descricao}`,
              }))}
              onFechar={() => setPainel(null)}
              onCriar={(descricao, paiId) => void adicionar({ tipo: "etapa", descricao }, paiId)}
            />
          )}
          {painel === "adicionar-item" && (
            <AdicionarItem
              referenciaId={orc.referencia_sinapi_id}
              etapas={etapas.map((e) => ({
                id: e.item.id,
                rotulo: `${e.numero} ${e.item.descricao}`,
              }))}
              paiPadrao={paiPadrao}
              onFechar={() => setPainel(null)}
              onAdicionar={(d, paiId) => void adicionar(d, paiId)}
            />
          )}
          {sel && editavel && !marcados && (
            <MoverLinha
              key={`mover-${sel.item.id}`}
              numero={sel.numero}
              etapas={etapas
                .filter(
                  (e) =>
                    e.item.id !== sel.item.id && !descendentesDe(itens, sel.item.id).has(e.item.id),
                )
                .map((e) => ({ id: e.item.id, rotulo: `${e.numero} ${e.item.descricao}` }))}
              paiAtual={sel.item.pai_id ?? null}
              onMover={(d) =>
                void reposicionar(mover(itens, sel.item.id, d), `mover ${sel.numero}`)
              }
              onTrocar={(pai) => {
                const r = trocarDeEtapa(itens, sel.item.id, pai);
                if (r.erro) return setErro(r.erro);
                void reposicionar(r.mudancas, `mover ${sel.numero} de etapa`);
              }}
            />
          )}
          {sel && !marcados && (
            <EditarItem
              key={sel.item.id}
              item={sel.item}
              numero={sel.numero}
              editavel={editavel}
              bdiOrcamento={bdi}
              referenciaId={orc.referencia_sinapi_id}
              onFechar={() => setSelecionado(null)}
              onSalvar={(d) => void atualizarItem(sel.item.id, d)}
              onApagar={() => {
                const filhos = todasAsLinhas(sel.filhos).length;
                if (
                  !window.confirm(
                    filhos
                      ? `Excluir ${sel.numero} e os ${filhos} itens dentro dela? Dá para desfazer enquanto você estiver nesta tela.`
                      : `Excluir o item ${sel.numero}? Dá para desfazer enquanto você estiver nesta tela.`,
                  )
                )
                  return;
                void excluirLinhas([sel.item.id], `excluir ${sel.numero}`);
              }}
            />
          )}
          {painel === "sequenciamento" && editavel && (
            <MontarPorSequencia
              referenciaId={orc.referencia_sinapi_id}
              onFechar={() => setPainel(null)}
              onCriar={async (novas) => {
                const ids = new Map(novas.map((l) => [l.chave, crypto.randomUUID()]));
                const contagem = new Map<string | null, number>();
                const base = proximaOrdem(itens, null);
                const linhas = novas.map((l) => {
                  const pai = l.pai ? ids.get(l.pai)! : null;
                  const ordem = (contagem.get(pai) ?? (pai ? 0 : base - 1)) + 1;
                  contagem.set(pai, ordem);
                  return {
                    id: ids.get(l.chave)!,
                    pai_id: pai,
                    ordem,
                    nivel: pai ? 2 : 1,
                    tipo: l.tipo,
                    descricao: l.descricao,
                    codigo_sequencia: l.codigo_sequencia,
                    fonte: l.fonte,
                    codigo: l.codigo,
                    unidade: l.unidade,
                    custo_unitario: l.custo_unitario,
                    quantidade: 0,
                  };
                });
                await criarItens(id, linhas);
                // grava a numeração (1, 1.1...) das linhas novas junto com as que já havia
                await numerar([...itens, ...(linhas as unknown as ItemOrcamento[])]);
                setPainel(null);
                setAviso(
                  `${linhas.length} linhas criadas pelo sequenciamento. Preencha as quantidades.`,
                );
                await recarregar();
              }}
            />
          )}
          <div className="obra-card p-2">
            <Pilulas
              label="Visão da planilha"
              opcoes={[
                { v: "numeracao" as const, l: "Por numeração" },
                { v: "sequencia" as const, l: "Por sequenciamento" },
              ]}
              valor={visao}
              onChange={setVisao}
            />
          </div>
          {visao === "sequencia" ? (
            <OrcamentoPorSequencia
              linhas={todasAsLinhas(calc.raiz)}
              editavel={editavel}
              onLigar={(itemId, codigo) => void atualizarItem(itemId, { codigo_sequencia: codigo })}
            />
          ) : (
            <PlanilhaOrcamento
              etapaInicial={etapaInicial}
              raiz={calc.raiz}
              totais={calc.totais}
              editavel={editavel}
              selecionado={selecionado}
              marcados={marcados ?? undefined}
              onSelecionar={(sid) => {
                if (!marcados) return setSelecionado(sid);
                if (!sid) return;
                setMarcados((m) => {
                  const n = new Set(m);
                  if (n.has(sid)) n.delete(sid);
                  else n.add(sid);
                  return n;
                });
              }}
              onEditar={editarCelula}
              pendentes={pendentes}
            />
          )}
          {!editavel && (
            <p className="text-sm text-obra-suave">
              Orçamento aprovado: para mudar, toque em <strong>Duplicar como nova versão</strong>{" "}
              (os itens são copiados).
            </p>
          )}
          <ExcluirOrcamento
            orc={orc}
            vigente={orc.id === vigenteId}
            qtdItens={itens.length}
            onExcluido={(r) =>
              void navigate({
                to: "/orcamento",
                search: {
                  aviso: r.era_vigente
                    ? `Orçamento ${rotuloVersao(orc)} excluído. Não há orçamento vigente agora: aprove outro quando quiser.`
                    : `Orçamento ${rotuloVersao(orc)} excluído.`,
                },
              })
            }
          />
        </>
      )}

      {aba === "resumo" && (
        <ResumoOrcamento
          raiz={calc.raiz}
          totais={calc.totais}
          referenciaId={orc.referencia_sinapi_id}
        />
      )}
      {aba === "fisico" && <FisicoFinanceiro orcamento={orc} raiz={calc.raiz} />}

      <p className="text-center text-xs text-obra-suave">
        <Link to="/orcamento" className="obra-link">
          Voltar para os orçamentos
        </Link>
      </p>
    </div>
  );
}

function CampoTexto({
  valor,
  onSalvar,
  desabilitado,
}: {
  valor: string;
  onSalvar: (v: string) => void;
  desabilitado?: boolean;
}) {
  const [t, setT] = useState(valor);
  useEffect(() => setT(valor), [valor]);
  return (
    <input
      className="obra-input"
      inputMode="decimal"
      value={t}
      disabled={desabilitado}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => t !== valor && onSalvar(t)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function SeletorEtapa({
  etapas,
  valor,
  onChange,
}: {
  etapas: { id: string; rotulo: string }[];
  valor: string | null;
  onChange: (v: string | null) => void;
}) {
  return (
    <label className="block">
      <span className="obra-label">Dentro de</span>
      <select
        className="field w-full"
        value={valor ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Primeiro nível (sem etapa)</option>
        {etapas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

function NovaEtapa({
  etapas,
  onFechar,
  onCriar,
}: {
  etapas: { id: string; rotulo: string }[];
  onFechar: () => void;
  onCriar: (descricao: string, paiId: string | null) => void;
}) {
  const [descricao, setDescricao] = useState("");
  const [pai, setPai] = useState<string | null>(null);
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Nova etapa">
      <Cabecalho titulo="Nova etapa" onFechar={onFechar} />
      <label className="block">
        <span className="obra-label">Descrição *</span>
        <input
          className="obra-input"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex.: Alvenaria"
        />
      </label>
      <SeletorEtapa etapas={etapas} valor={pai} onChange={setPai} />
      <button
        type="button"
        className="obra-btn w-full"
        disabled={!descricao.trim()}
        onClick={() => onCriar(descricao.trim(), pai)}
      >
        Adicionar etapa
      </button>
    </section>
  );
}

const Cabecalho = ({ titulo, onFechar }: { titulo: string; onFechar: () => void }) => (
  <div className="flex items-center justify-between">
    <h2 className="font-extrabold text-obra-grafite">{titulo}</h2>
    <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
      <X className="h-5 w-5" aria-hidden />
    </button>
  </div>
);

type Origem = "sinapi" | "empresa" | "manual";

function AdicionarItem({
  referenciaId,
  etapas,
  paiPadrao,
  onFechar,
  onAdicionar,
}: {
  referenciaId: string | null;
  etapas: { id: string; rotulo: string }[];
  paiPadrao: string | null;
  onFechar: () => void;
  onAdicionar: (d: Partial<ItemOrcamento>, paiId: string | null) => void;
}) {
  const [origem, setOrigem] = useState<Origem>(referenciaId ? "sinapi" : "empresa");
  const [pai, setPai] = useState<string | null>(paiPadrao);
  const [termo, setTermo] = useState("");
  const [res, setRes] = useState<ItemBusca[] | null>(null);
  const [escolhido, setEscolhido] = useState<Partial<ItemOrcamento> | null>(null);
  const [qtd, setQtd] = useState("1");
  const [erro, setErro] = useState("");
  const [manual, setManual] = useState({ codigo: "", descricao: "", unidade: "", custo: "" });

  const buscar = async () => {
    setErro("");
    try {
      if (origem === "sinapi" && referenciaId) setRes(await buscarSinapi(referenciaId, termo));
      else if (origem === "empresa") {
        // insumos e composições próprias ativos; composição com o custo calculado pelos itens
        const [lista, itens] = await Promise.all([listarInsumos(), listarItensDasComposicoes()]);
        const t = termo.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        const achados = lista
          .filter((i) => i.ativo)
          .filter(
            (i) =>
              !t ||
              `${i.codigo} ${i.descricao}`
                .normalize("NFD")
                .replace(/[̀-ͯ]/g, "")
                .toLowerCase()
                .includes(t),
          )
          .slice(0, 30);
        const custos = achados.some((i) => i.tipo === "composicao")
          ? await custosDasComposicoes(lista, itens)
          : new Map();
        setRes(
          achados.map((i) => ({
            tipo: i.tipo,
            codigo: i.codigo,
            descricao: i.descricao,
            unidade: i.unidade,
            classe:
              i.tipo === "composicao"
                ? `Composição própria${i.grupo ? ` · ${i.grupo}` : ""}`
                : `Insumo próprio · ${ROTULO_CATEGORIA_INSUMO[i.categoria]}`,
            custo:
              i.tipo === "composicao"
                ? custos.has(i.id)
                  ? Number(custos.get(i.id)!.custo.total) / 100
                  : null
                : i.preco === null
                  ? null
                  : Number(i.preco),
          })),
        );
      }
    } catch {
      setErro("Não foi possível buscar.");
    }
  };

  const confirmar = () => {
    const q = numeroBr(qtd);
    if (q === null || q < 0) return setErro("Quantidade inválida.");
    let d: Partial<ItemOrcamento> | null = escolhido;
    if (origem === "manual") {
      if (!manual.descricao.trim()) return setErro("Informe a descrição.");
      const c = numeroBr(manual.custo) ?? 0;
      d = {
        fonte: "PROPRIO",
        codigo: manual.codigo.trim(),
        descricao: manual.descricao.trim(),
        unidade: manual.unidade.trim(),
        custo_unitario: Number(centavos(c)) / 100,
      };
    }
    if (!d) return setErro("Escolha um item da busca.");
    onAdicionar(
      {
        tipo: "item",
        ...d,
        quantidade: Math.round(q * 1e7) / 1e7,
        codigo_sequencia: sugerirAtividade(d.descricao ?? ""),
      },
      pai,
    );
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Adicionar item">
      <Cabecalho titulo="Adicionar item" onFechar={onFechar} />
      <SeletorEtapa etapas={etapas} valor={pai} onChange={setPai} />
      <Pilulas
        label="Origem do item"
        opcoes={[
          ...(referenciaId ? [{ v: "sinapi" as const, l: "SINAPI" }] : []),
          { v: "empresa" as const, l: "Insumos da empresa" },
          { v: "manual" as const, l: "Digitar" },
        ]}
        valor={origem}
        onChange={(v) => {
          setOrigem(v);
          setRes(null);
          setEscolhido(null);
        }}
      />
      {!referenciaId && origem !== "manual" && (
        <p className="text-xs text-obra-suave">
          Escolha uma referência SINAPI no orçamento para buscar itens do SINAPI.
        </p>
      )}
      {origem !== "manual" ? (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void buscar();
            }}
          >
            <input
              className="obra-input flex-1"
              placeholder="Código ou descrição"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              aria-label="Código ou descrição"
            />
            <button type="submit" className="obra-btn shrink-0" aria-label="Buscar">
              <Search className="h-5 w-5" aria-hidden />
            </button>
          </form>
          {res && (
            <ul className="max-h-72 divide-y divide-obra-borda overflow-y-auto rounded-2xl border border-obra-borda">
              {res.length === 0 && (
                <li className="p-3 text-center text-sm text-obra-suave">Nada encontrado.</li>
              )}
              {res.map((i) => {
                const ativo =
                  escolhido?.codigo === i.codigo && escolhido?.descricao === i.descricao;
                return (
                  <li key={`${i.tipo}-${i.codigo}`}>
                    <button
                      type="button"
                      aria-pressed={ativo}
                      className={`flex min-h-12 w-full items-start gap-2 p-2 text-left text-sm ${ativo ? "bg-obra-bege" : ""}`}
                      onClick={() =>
                        setEscolhido({
                          fonte: (origem === "sinapi"
                            ? "SINAPI"
                            : i.classe === "COTACAO"
                              ? "COTACAO"
                              : "PROPRIO") as Fonte,
                          codigo: i.codigo,
                          descricao: i.descricao,
                          unidade: i.unidade,
                          custo_unitario: i.custo ?? 0,
                        })
                      }
                    >
                      <span className="w-16 shrink-0 font-mono text-xs text-obra-suave">
                        {i.codigo}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-obra-grafite">{i.descricao}</span>
                        <span className="text-xs text-obra-suave">
                          {i.tipo === "composicao" ? "Composição" : "Insumo"} · {i.unidade}
                        </span>
                      </span>
                      <span className="shrink-0 font-extrabold">{reais(i.custo)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="obra-label">Código</span>
            <input
              className="obra-input"
              value={manual.codigo}
              onChange={(e) => setManual({ ...manual, codigo: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">Unidade</span>
            <input
              className="obra-input"
              value={manual.unidade}
              onChange={(e) => setManual({ ...manual, unidade: e.target.value })}
            />
          </label>
          <label className="col-span-2 block">
            <span className="obra-label">Descrição *</span>
            <input
              className="obra-input"
              value={manual.descricao}
              onChange={(e) => setManual({ ...manual, descricao: e.target.value })}
            />
          </label>
          <label className="col-span-2 block">
            <span className="obra-label">Custo unitário (R$)</span>
            <input
              className="obra-input"
              inputMode="decimal"
              value={manual.custo}
              onChange={(e) => setManual({ ...manual, custo: e.target.value })}
            />
          </label>
        </div>
      )}
      <label className="block">
        <span className="obra-label">Quantidade</span>
        <input
          className="obra-input"
          inputMode="decimal"
          value={qtd}
          onChange={(e) => setQtd(e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button type="button" className="obra-btn w-full" onClick={confirmar}>
        <Plus className="h-5 w-5" aria-hidden /> Adicionar
      </button>
    </section>
  );
}

function EditarItem({
  referenciaId,
  item,
  numero,
  editavel,
  bdiOrcamento,
  onFechar,
  onSalvar,
  onApagar,
}: {
  referenciaId: string | null;
  item: ItemOrcamento;
  numero: string;
  editavel: boolean;
  bdiOrcamento: number;
  onFechar: () => void;
  onSalvar: (d: Partial<ItemOrcamento>) => void;
  onApagar: () => void;
}) {
  const etapa = item.tipo === "etapa";
  const [d, setD] = useState({
    descricao: item.descricao,
    unidade: item.unidade,
    codigo: item.codigo,
    fonte: item.fonte as Fonte,
    custo: String(item.custo_unitario).replace(".", ","),
    bdi: item.bdi_percentual === null ? "" : String(item.bdi_percentual).replace(".", ","),
    observacao: item.observacao,
    atividade: item.codigo_sequencia,
  });
  const sugestao = useMemo(() => sugerirAtividade(d.descricao), [d.descricao]);
  const ref = useRef<HTMLElement>(null);
  // no celular o detalhe abre acima da lista: rola até ele
  useEffect(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), []);
  const salvar = () => {
    const custo = numeroBr(d.custo);
    const bdi = d.bdi.trim() ? numeroBr(d.bdi) : null;
    onSalvar({
      descricao: d.descricao.trim() || item.descricao,
      unidade: d.unidade.trim(),
      codigo: d.codigo.trim(),
      fonte: d.fonte,
      observacao: d.observacao,
      codigo_sequencia: d.atividade,
      ...(etapa
        ? {}
        : {
            custo_unitario: custo === null ? item.custo_unitario : Number(centavos(custo)) / 100,
            bdi_percentual: bdi,
          }),
    });
  };
  return (
    <section
      ref={ref}
      className="obra-card scroll-mt-24 space-y-3 border-2 border-obra-laranja p-4"
      aria-label={`Item ${numero}`}
    >
      <Cabecalho titulo={`${etapa ? "Etapa" : "Item"} ${numero}`} onFechar={onFechar} />
      <fieldset disabled={!editavel} className="space-y-3">
        <label className="block">
          <span className="obra-label">Descrição</span>
          <input
            className="obra-input"
            value={d.descricao}
            onChange={(e) => setD({ ...d, descricao: e.target.value })}
          />
        </label>
        {!etapa && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="block">
              <span className="obra-label">Fonte</span>
              <select
                className="field w-full"
                value={d.fonte}
                onChange={(e) => setD({ ...d, fonte: e.target.value as Fonte })}
              >
                <option value="SINAPI">SINAPI</option>
                <option value="PROPRIO">Próprio</option>
                <option value="COTACAO">Cotação</option>
              </select>
            </label>
            <label className="block">
              <span className="obra-label">Código</span>
              <input
                className="obra-input"
                value={d.codigo}
                onChange={(e) => setD({ ...d, codigo: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="obra-label">Unidade</span>
              <input
                className="obra-input"
                value={d.unidade}
                onChange={(e) => setD({ ...d, unidade: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="obra-label">Custo unit. (R$)</span>
              <input
                className="obra-input"
                inputMode="decimal"
                value={d.custo}
                onChange={(e) => setD({ ...d, custo: e.target.value })}
              />
            </label>
            <label className="col-span-2 block">
              <span className="obra-label">BDI do item (%)</span>
              <input
                className="obra-input"
                inputMode="decimal"
                placeholder={`do orçamento (${percentual(bdiOrcamento)})`}
                value={d.bdi}
                onChange={(e) => setD({ ...d, bdi: e.target.value })}
              />
            </label>
          </div>
        )}
        <label className="block">
          <span className="obra-label">Atividade do sequenciamento</span>
          <select
            className="field w-full"
            value={d.atividade}
            onChange={(e) => setD({ ...d, atividade: e.target.value })}
          >
            <option value="">Nenhuma</option>
            {FRENTES.map((f) => (
              <optgroup key={f.id} label={f.nome}>
                {ATIVIDADES.filter((a) => a.frente === f.id).map((a) => (
                  <option key={a.codigo} value={a.codigo}>
                    {a.nome}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {sugestao && sugestao !== d.atividade && (
            <button
              type="button"
              className="obra-link mt-1 text-sm"
              onClick={() => setD({ ...d, atividade: sugestao })}
            >
              Sugestão: {ATIVIDADES.find((a) => a.codigo === sugestao)?.nome}
            </button>
          )}
        </label>
        <label className="block">
          <span className="obra-label">Observação</span>
          <input
            className="obra-input"
            value={d.observacao}
            onChange={(e) => setD({ ...d, observacao: e.target.value })}
          />
        </label>
      </fieldset>
      {!etapa && item.fonte === "SINAPI" && item.codigo && referenciaId && (
        <AnaliticoDoItem
          referenciaId={referenciaId}
          codigo={item.codigo}
          quantidade={Number(item.quantidade)}
        />
      )}
      {editavel && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="obra-btn-claro text-sm text-obra-nc" onClick={onApagar}>
            <Trash2 className="h-4 w-4" aria-hidden /> Apagar
          </button>
          <button type="button" className="obra-btn text-sm" onClick={salvar}>
            Salvar
          </button>
        </div>
      )}
    </section>
  );
}

function TrocarReferencia({
  orc,
  atual,
  nos,
  onFechar,
  onTrocou,
}: {
  orc: Orcamento;
  atual: Referencia | null;
  nos: ReturnType<typeof todasAsLinhas>;
  onFechar: () => void;
  onTrocou: (msg: string) => void;
}) {
  const [refs, setRefs] = useState<Referencia[]>([]);
  const [nova, setNova] = useState("");
  const [previa, setPrevia] = useState<ReturnType<typeof diferencaDeReferencia> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    listarReferencias()
      .then((l) => setRefs(l.filter((r) => r.id !== atual?.id)))
      .catch(() => setErro("Não foi possível carregar as referências."));
  }, [atual?.id]);

  const verPrevia = async (id: string) => {
    setNova(id);
    setPrevia(null);
    if (!id) return;
    setOcupado(true);
    setErro("");
    try {
      const codigos = nos
        .filter((n) => n.item.fonte === "SINAPI" && n.item.codigo)
        .map((n) => n.item.codigo);
      setPrevia(diferencaDeReferencia(nos, await custosNaReferencia(id, codigos)));
    } catch {
      setErro("Não foi possível calcular a diferença.");
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async () => {
    if (!previa || !nova) return;
    setOcupado(true);
    try {
      await trocarReferencia(
        orc.id,
        nova,
        previa.itens
          .filter((i) => i.novo !== null)
          .map((i) => ({ id: i.id, custo: Number(i.novo) / 100 })),
      );
      const faltando = previa.itens.filter((i) => i.novo === null).length;
      onTrocou(
        `Referência atualizada.${faltando ? ` ${faltando} ${faltando === 1 ? "código não existe" : "códigos não existem"} na nova referência e ${faltando === 1 ? "manteve" : "mantiveram"} o custo anterior.` : ""}`,
      );
    } catch {
      setErro("Não foi possível trocar a referência.");
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Trocar referência SINAPI">
      <Cabecalho titulo="Trocar a referência SINAPI" onFechar={onFechar} />
      <p className="text-sm text-obra-suave">
        Atual: {atual ? rotuloReferencia(atual) : "nenhuma"}. Veja a diferença de custo por item
        antes de confirmar.
      </p>
      <select
        className="field w-full"
        value={nova}
        onChange={(e) => void verPrevia(e.target.value)}
        aria-label="Nova referência"
      >
        <option value="">Escolha a nova referência</option>
        {refs.map((r) => (
          <option key={r.id} value={r.id}>
            {rotuloReferencia(r)}
          </option>
        ))}
      </select>
      {ocupado && <p className="obra-aviso">Calculando…</p>}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {previa && (
        <>
          <p className="text-sm font-bold text-obra-grafite">
            Custo dos itens SINAPI: {reais(previa.totalAntigo)} → {reais(previa.totalNovo)} (
            {previa.totalNovo >= previa.totalAntigo ? "+" : ""}
            {reais(previa.totalNovo - previa.totalAntigo)})
          </p>
          {previa.itens.length === 0 ? (
            <p className="text-sm text-obra-suave">Nenhum custo muda.</p>
          ) : (
            <div className="max-h-72 overflow-auto rounded-xl border border-obra-borda">
              <table className="w-full min-w-[560px] text-xs">
                <thead className="sticky top-0 bg-obra-bege text-left">
                  <tr>
                    <th className="px-2 py-1.5">Item</th>
                    <th className="px-2 py-1.5">Código</th>
                    <th className="px-2 py-1.5">Descrição</th>
                    <th className="px-2 py-1.5 text-right">Atual</th>
                    <th className="px-2 py-1.5 text-right">Novo</th>
                    <th className="px-2 py-1.5 text-right">Dif. no total</th>
                  </tr>
                </thead>
                <tbody>
                  {previa.itens.map((i) => (
                    <tr key={i.id} className="border-t border-obra-borda">
                      <td className="px-2 py-1">{i.numero}</td>
                      <td className="px-2 py-1 font-mono">{i.codigo}</td>
                      <td className="px-2 py-1">{i.descricao}</td>
                      <td className="px-2 py-1 text-right">{reais(i.antigo)}</td>
                      <td
                        className={`px-2 py-1 text-right ${i.novo === null ? "font-bold text-obra-nc" : ""}`}
                      >
                        {i.novo === null ? "não existe" : reais(i.novo)}
                      </td>
                      <td className="px-2 py-1 text-right">{reais(i.diferencaTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button
            type="button"
            className="obra-btn w-full"
            disabled={ocupado}
            onClick={() => void confirmar()}
          >
            <Download className="h-4 w-4" aria-hidden /> Atualizar para a nova referência
          </button>
        </>
      )}
    </section>
  );
}

// Composição analítica do SINAPI (insumos, coeficientes e custos), quando o item é uma composição.
function AnaliticoDoItem({
  referenciaId,
  codigo,
  quantidade: qtd,
}: {
  referenciaId: string;
  codigo: string;
  quantidade: number;
}) {
  const [linhas, setLinhas] = useState<LinhaAnalitico[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    analiticoDaComposicao(referenciaId, codigo)
      .then(setLinhas)
      .catch(() => setErro(true));
  }, [referenciaId, codigo]);
  if (erro) return <p className="text-sm text-obra-nc">Não foi possível carregar a composição.</p>;
  if (!linhas) return <p className="text-sm text-obra-suave">Carregando a composição…</p>;
  if (!linhas.length)
    return <p className="text-xs text-obra-suave">Insumo do SINAPI (sem composição analítica).</p>;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-extrabold text-obra-grafite">
        Composição analítica (SINAPI {codigo})
      </h3>
      <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
        {linhas.map((l, k) => (
          <li key={k} className="space-y-0.5 p-2 text-xs">
            <p className="flex justify-between gap-2">
              <span className="font-bold text-obra-grafite">
                {l.tipo === "composicao" ? "Composição" : "Insumo"} {l.codigo}
              </span>
              <span className="font-extrabold tabular-nums">
                {l.custoUnitario === null
                  ? "—"
                  : reais(multiplicar(qtd7(l.coeficiente), centavos(l.custoUnitario)))}
              </span>
            </p>
            <p className="text-obra-grafite">{l.descricao}</p>
            <p className="text-obra-suave">
              {quantidade(l.coeficiente)} {l.unidade} × {reais(l.custoUnitario)}
              {qtd > 0 && ` · no item: ${quantidade(l.coeficiente * qtd, 4)} ${l.unidade}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Subir, descer e trocar de etapa (a numeração se refaz sozinha).
function MoverLinha({
  numero,
  etapas,
  paiAtual,
  onMover,
  onTrocar,
}: {
  numero: string;
  etapas: { id: string; rotulo: string }[];
  paiAtual: string | null;
  onMover: (d: -1 | 1) => void;
  onTrocar: (pai: string | null) => void;
}) {
  return (
    <div
      className="obra-card grid gap-2 p-3 sm:grid-cols-[auto_1fr] sm:items-end"
      aria-label={`Mover ${numero}`}
    >
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn-claro text-sm"
          onClick={() => onMover(-1)}
          aria-label={`Subir ${numero}`}
        >
          <ArrowUp className="h-4 w-4" aria-hidden /> Subir
        </button>
        <button
          type="button"
          className="obra-btn-claro text-sm"
          onClick={() => onMover(1)}
          aria-label={`Descer ${numero}`}
        >
          <ArrowDown className="h-4 w-4" aria-hidden /> Descer
        </button>
      </div>
      <label className="block min-w-0">
        <span className="obra-label">Mover para a etapa</span>
        <select
          className="field w-full"
          value={paiAtual ?? ""}
          onChange={(e) => onTrocar(e.target.value || null)}
        >
          <option value="">Sem etapa (primeiro nível)</option>
          {etapas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.rotulo}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
