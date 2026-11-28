import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { PlanilhaOrcamento } from "@/components/PlanilhaOrcamento";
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
} from "@/lib/orcamento";
import {
  apagarItem,
  apagarOrcamento,
  aprovarOrcamento,
  atualizarOrcamento,
  custosNaReferencia,
  gravarNumeracao,
  lerOrcamento,
  novaVersao,
  salvarItem,
  trocarReferencia,
} from "@/lib/orcamento-store";
import {
  buscarSinapi,
  listarInsumosEmpresa,
  listarReferencias,
  type ItemBusca,
  type Referencia,
} from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { lerNumero } from "@/lib/importar-cronograma";
import { sugerirAtividade } from "@/lib/importar-cronograma";
import { ATIVIDADES, FRENTES } from "@/lib/sequenciamento-padrao";
import { centavos, percentual, reais } from "@/lib/moeda";
import { baixarArquivo, compartilharArquivo } from "@/lib/pdf";
import { hojeLocal } from "@/lib/last-planner";

export const Route = createFileRoute("/orcamento/$id")({
  head: () => ({ meta: [{ title: "Orçamento — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return (
    <Pagina className="max-w-6xl">
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="O orçamento é acessado pelo admin da empresa ou por um engenheiro.">
          <Editor key={id} id={id} />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

type Aba = "planilha" | "resumo" | "fisico";
type Painel = null | "adicionar-etapa" | "adicionar-item" | "referencia";
const numeroBr = (v: string) => {
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? null : n;
};

function Editor({ id }: { id: string }) {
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

  const recarregar = useCallback(async () => {
    try {
      const r = await lerOrcamento(id);
      if (!r) {
        setErro("Orçamento não encontrado.");
      } else {
        setOrc(r.orcamento);
        setItens(r.itens);
        setReferencia(r.referencia);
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
  const calc = useMemo(() => calcularOrcamento(itens, bdi), [itens, bdi]);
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
      setErro(e instanceof Error && /só leitura|aprovado/i.test(e.message) ? e.message : falha);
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
        await numerar(lista);
      },
      "Não foi possível adicionar.",
    );

  const atualizarItem = async (itemId: string, d: Partial<ItemOrcamento>) =>
    executar(
      "Salvando…",
      async () => {
        const salvo = await salvarItem(itemId, id, d);
        setItens((l) => l.map((i) => (i.id === itemId ? salvo : i)));
      },
      "Não foi possível salvar.",
    );

  if (!carregado) return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  if (!orc)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro || "Orçamento não encontrado."}
      </p>
    );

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
              <Etiqueta tom={orc.status === "aprovado" ? "ok" : "aberta"}>
                {orc.status === "aprovado" ? "Aprovado (só leitura)" : "Rascunho"}
              </Etiqueta>
            </p>
            <p className="text-sm text-obra-suave">
              {emp?.nome ?? ""} · SINAPI{" "}
              {referencia ? rotuloReferencia(referencia) : "sem referência"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-obra-suave">Preço total (com BDI)</p>
            <p className="text-2xl font-extrabold text-obra-grafite">{reais(calc.totais.preco)}</p>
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
                onClick={() => setPainel("referencia")}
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
            {editavel ? (
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!!ocupado}
                onClick={() => {
                  if (
                    !window.confirm(
                      "Aprovar este orçamento? Depois de aprovado ele fica só leitura; para mudar, cria-se uma nova versão.",
                    )
                  )
                    return;
                  void executar(
                    "Aprovando…",
                    async () => setOrc(await aprovarOrcamento(orc.id)),
                    "Não foi possível aprovar.",
                  );
                }}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Aprovar
              </button>
            ) : null}
            <button
              type="button"
              className={editavel ? "obra-btn-claro text-sm" : "obra-btn text-sm"}
              disabled={!!ocupado}
              onClick={() =>
                void executar(
                  "Criando nova versão…",
                  async () => {
                    const novo = await novaVersao(orc.id);
                    void navigate({ to: "/orcamento/$id", params: { id: novo } });
                  },
                  "Não foi possível criar a nova versão.",
                )
              }
            >
              <Copy className="h-4 w-4" aria-hidden /> Nova versão
            </button>
          </div>
        </div>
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
          {sel && (
            <EditarItem
              key={sel.item.id}
              item={sel.item}
              numero={sel.numero}
              editavel={editavel}
              bdiOrcamento={bdi}
              onFechar={() => setSelecionado(null)}
              onSalvar={(d) => void atualizarItem(sel.item.id, d)}
              onApagar={() => {
                const filhos = todasAsLinhas(sel.filhos).length;
                if (
                  !window.confirm(
                    filhos
                      ? `Apagar ${sel.numero} e os ${filhos} itens dentro dela?`
                      : `Apagar o item ${sel.numero}?`,
                  )
                )
                  return;
                void executar(
                  "Apagando…",
                  async () => {
                    await apagarItem(sel.item.id);
                    const fora = new Set([
                      sel.item.id,
                      ...todasAsLinhas(sel.filhos).map((f) => f.item.id),
                    ]);
                    const lista = itens.filter((i) => !fora.has(i.id));
                    setItens(lista);
                    setSelecionado(null);
                    await numerar(lista);
                  },
                  "Não foi possível apagar.",
                );
              }}
            />
          )}
          <PlanilhaOrcamento
            raiz={calc.raiz}
            totais={calc.totais}
            editavel={editavel}
            selecionado={selecionado}
            onSelecionar={setSelecionado}
            onQuantidade={(itemId, q) => void atualizarItem(itemId, { quantidade: q })}
          />
          {!editavel && (
            <p className="text-sm text-obra-suave">
              Orçamento aprovado: para mudar, toque em <strong>Nova versão</strong> (os itens são
              copiados).
            </p>
          )}
          {editavel && (
            <button
              type="button"
              className="obra-link flex items-center gap-1 text-sm text-obra-nc"
              onClick={() => {
                if (!window.confirm(`Apagar o orçamento ${rotuloVersao(orc)} inteiro?`)) return;
                void executar(
                  "Apagando…",
                  async () => {
                    await apagarOrcamento(orc.id);
                    void navigate({ to: "/orcamento" });
                  },
                  "Não foi possível apagar o orçamento.",
                );
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Apagar este orçamento
            </button>
          )}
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
      else if (origem === "empresa")
        setRes(
          (await listarInsumosEmpresa(termo, 30)).map((i) => ({
            tipo: i.tipo,
            codigo: i.codigo,
            descricao: i.descricao,
            unidade: i.unidade,
            classe: i.fonte,
            custo: i.preco,
          })),
        );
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
  item,
  numero,
  editavel,
  bdiOrcamento,
  onFechar,
  onSalvar,
  onApagar,
}: {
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
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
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
