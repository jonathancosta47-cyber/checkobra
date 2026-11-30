import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { HistoricoImportacoes } from "@/components/HistoricoImportacoes";
import {
  apagarInsumo,
  atualizarPrecosImportados,
  custosDasComposicoes,
  definirAtivo,
  inserirInsumosImportados,
  listarInsumos,
  listarItensDasComposicoes,
  salvarInsumo,
  salvarItensDaComposicao,
  usosDoInsumo,
  type Insumo,
  type ItemSalvo,
} from "@/lib/insumos-store";
import {
  CATEGORIAS,
  criaCiclo,
  itensDeSinapi,
  ROTULO_CATEGORIA_INSUMO,
  type Categoria,
  type ItemComposicao,
  type NoAnalitico,
  type ResultadoComposicao,
} from "@/lib/composicoes";
import {
  CAMPOS_INS,
  encontrarCabecalhoIns,
  faltandoIns,
  lerLinhasIns,
  MODELO_INSUMOS_CSV,
  planoIns,
  sugerirMapaIns,
  type MapaIns,
  type ModoIns,
} from "@/lib/importar-insumos";
import {
  decodificarTexto,
  lerCsv,
  lerNumero,
  tipoDoArquivo,
  type Celula,
} from "@/lib/importar-cronograma";
import { registrarImportacao } from "@/lib/importacao-store";
import {
  analiticoDaComposicao,
  buscarSinapi,
  listarReferencias,
  type ItemBusca,
  type Referencia,
} from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { baixarArquivo } from "@/lib/pdf";
import { quantidade, reais } from "@/lib/moeda";
import { dataBr } from "@/lib/last-planner";

export const Route = createFileRoute("/configuracoes/insumos")({
  head: () => ({ meta: [{ title: "Insumos e composições — CheckObra" }] }),
  component: Page,
});

type Aba = "insumos" | "composicoes" | "importar";

function Page() {
  const [aba, setAba] = useState<Aba>("insumos");
  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [itens, setItens] = useState<ItemSalvo[]>([]);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    try {
      const [i, it] = await Promise.all([listarInsumos(), listarItensDasComposicoes()]);
      setInsumos(i);
      setItens(it);
    } catch {
      setErro("Não foi possível carregar os insumos. Verifique a internet.");
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro cadastram insumos e composições.">
          <div className="obra-card p-2">
            <Pilulas
              label="Seção"
              opcoes={[
                { v: "insumos" as const, l: "Insumos" },
                { v: "composicoes" as const, l: "Composições" },
                { v: "importar" as const, l: "Importar" },
              ]}
              valor={aba}
              onChange={setAba}
            />
          </div>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          {!insumos ? (
            !erro && (
              <p role="status" className="obra-card p-4 text-center text-obra-suave">
                Carregando…
              </p>
            )
          ) : aba === "insumos" ? (
            <AbaInsumos insumos={insumos.filter((i) => i.tipo === "insumo")} onMudou={carregar} />
          ) : aba === "composicoes" ? (
            <AbaComposicoes insumos={insumos} itens={itens} onMudou={carregar} />
          ) : (
            <AbaImportar insumos={insumos} onMudou={carregar} />
          )}
        </SoGerencia>
      </div>
    </Pagina>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ───────────── insumos ─────────────

type Edicao = {
  id: string | null;
  codigo: string;
  descricao: string;
  unidade: string;
  categoria: Categoria;
  preco: string;
  data_preco: string;
  observacao: string;
  ativo: boolean;
};
const vazio = (): Edicao => ({
  id: null,
  codigo: "",
  descricao: "",
  unidade: "",
  categoria: "material",
  preco: "",
  data_preco: "",
  observacao: "",
  ativo: true,
});

function AbaInsumos({ insumos, onMudou }: { insumos: Insumo[]; onMudou: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Categoria | "todas">("todas");
  const [situacao, setSituacao] = useState<"ativos" | "inativos" | "todos">("ativos");
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [excluindo, setExcluindo] = useState<Insumo | null>(null);
  const [msg, setMsg] = useState("");
  const lista = insumos.filter(
    (i) =>
      (cat === "todas" || i.categoria === cat) &&
      (situacao === "todos" || (situacao === "ativos") === i.ativo) &&
      (!q.trim() ||
        semAcento(`${i.codigo} ${i.descricao} ${i.observacao}`).includes(semAcento(q.trim()))),
  );
  return (
    <section className="space-y-3" aria-label="Insumos próprios">
      <div className="obra-card space-y-2 p-3">
        <label className="flex items-center gap-2">
          <Search className="h-5 w-5 text-obra-suave" aria-hidden />
          <span className="sr-only">Buscar insumo</span>
          <input
            className="obra-input flex-1"
            placeholder="Código, descrição ou fornecedor"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <select
            className="field w-full text-sm font-semibold"
            value={cat}
            onChange={(e) => setCat(e.target.value as Categoria | "todas")}
            aria-label="Tipo"
          >
            <option value="todas">Todos os tipos</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {ROTULO_CATEGORIA_INSUMO[c]}
              </option>
            ))}
          </select>
          <select
            className="field w-full text-sm font-semibold"
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as typeof situacao)}
            aria-label="Situação"
          >
            <option value="ativos">Ativos</option>
            <option value="inativos">Desativados</option>
            <option value="todos">Todos</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="obra-btn text-sm" onClick={() => setEdicao(vazio())}>
            <Plus className="h-4 w-4" aria-hidden /> Novo insumo
          </button>
          <Link to="/configuracoes/importacoes/orcamento" className="obra-btn-claro text-sm">
            <FileUp className="h-4 w-4" aria-hidden /> Importar orçamento
          </Link>
        </div>
      </div>
      {msg && (
        <p role="status" className="obra-aviso">
          {msg}
        </p>
      )}
      {edicao && (
        <EditorInsumo
          e={edicao}
          onFechar={() => setEdicao(null)}
          onSalvo={async (m) => {
            setEdicao(null);
            setMsg(m);
            await onMudou();
          }}
        />
      )}
      {excluindo && (
        <ExcluirInsumo
          i={excluindo}
          onFechar={() => setExcluindo(null)}
          onFeito={async (m) => {
            setExcluindo(null);
            setMsg(m);
            await onMudou();
          }}
        />
      )}
      <p className="text-sm font-bold text-obra-suave">
        {lista.length} de {insumos.length} insumos
      </p>
      {lista.length === 0 ? (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">
          Nenhum insumo com esses filtros.
        </p>
      ) : (
        <>
          <div className="obra-card hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-obra-bege text-left text-xs text-obra-grafite">
                <tr>
                  <th className="p-2">Código</th>
                  <th className="p-2">Descrição</th>
                  <th className="p-2">Un.</th>
                  <th className="p-2">Tipo</th>
                  <th className="p-2 text-right">Preço</th>
                  <th className="p-2">Data</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {lista.slice(0, 500).map((i) => (
                  <tr
                    key={i.id}
                    className={`border-t border-obra-borda ${i.ativo ? "" : "text-obra-suave"}`}
                  >
                    <td className="p-2 font-mono text-xs">{i.codigo}</td>
                    <td className="p-2">
                      {i.descricao}
                      {i.observacao && (
                        <span className="block text-xs text-obra-suave">{i.observacao}</span>
                      )}
                      {!i.ativo && <span className="block text-xs font-bold">Desativado</span>}
                    </td>
                    <td className="p-2">{i.unidade}</td>
                    <td className="p-2">{ROTULO_CATEGORIA_INSUMO[i.categoria]}</td>
                    <td className="p-2 text-right tabular-nums">
                      {i.preco === null ? "—" : reais(Math.round(Number(i.preco) * 100) / 100)}
                    </td>
                    <td className="p-2 text-xs">{i.data_preco ? dataBr(i.data_preco) : "—"}</td>
                    <td className="p-2">
                      <AcoesInsumo
                        i={i}
                        onEditar={() => setEdicao(paraEdicao(i))}
                        onExcluir={() => setExcluindo(i)}
                        onMudou={onMudou}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {lista.slice(0, 300).map((i) => (
              <li key={i.id} className={`obra-card space-y-2 p-3 ${i.ativo ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-obra-suave">{i.codigo}</p>
                    <p className="font-bold text-obra-grafite">{i.descricao}</p>
                    <p className="text-xs text-obra-suave">
                      {ROTULO_CATEGORIA_INSUMO[i.categoria]} · {i.unidade || "sem unidade"}
                      {i.data_preco ? ` · ${dataBr(i.data_preco)}` : ""}
                      {!i.ativo ? " · desativado" : ""}
                    </p>
                  </div>
                  <p className="shrink-0 font-extrabold tabular-nums text-obra-grafite">
                    {i.preco === null ? "—" : reais(Number(i.preco))}
                  </p>
                </div>
                <AcoesInsumo
                  i={i}
                  onEditar={() => setEdicao(paraEdicao(i))}
                  onExcluir={() => setExcluindo(i)}
                  onMudou={onMudou}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const paraEdicao = (i: Insumo): Edicao => ({
  id: i.id,
  codigo: i.codigo,
  descricao: i.descricao,
  unidade: i.unidade,
  categoria: i.categoria,
  preco: i.preco === null ? "" : String(i.preco).replace(".", ","),
  data_preco: i.data_preco ?? "",
  observacao: i.observacao,
  ativo: i.ativo,
});

function AcoesInsumo({
  i,
  onEditar,
  onExcluir,
  onMudou,
}: {
  i: Insumo;
  onEditar: () => void;
  onExcluir: () => void;
  onMudou: () => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="obra-btn-claro text-sm" onClick={onEditar}>
        Editar
      </button>
      <button
        type="button"
        className="obra-btn-claro text-sm"
        onClick={async () => {
          await definirAtivo(i.id, !i.ativo).catch(() => undefined);
          await onMudou();
        }}
      >
        {i.ativo ? "Desativar" : "Reativar"}
      </button>
      <button
        type="button"
        className="obra-btn-claro text-sm text-obra-nc"
        onClick={onExcluir}
        aria-label={`Excluir ${i.codigo}`}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

function EditorInsumo({
  e,
  onFechar,
  onSalvo,
}: {
  e: Edicao;
  onFechar: () => void;
  onSalvo: (m: string) => Promise<void>;
}) {
  const [v, setV] = useState(e);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const preco = v.preco.trim() ? lerNumero(v.preco) : null;
  const precoOk = !v.preco.trim() || (preco !== null && !Number.isNaN(preco) && preco >= 0);
  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label={v.id ? "Editar insumo" : "Novo insumo"}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-obra-grafite">
          {v.id ? "Editar insumo" : "Novo insumo"}
        </h2>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        <label className="block">
          <span className="obra-label">Código *</span>
          <input
            className="obra-input"
            value={v.codigo}
            onChange={(x) => setV({ ...v, codigo: x.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Descrição *</span>
          <input
            className="obra-input"
            value={v.descricao}
            onChange={(x) => setV({ ...v, descricao: x.target.value })}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="block">
          <span className="obra-label">Unidade</span>
          <input
            className="obra-input"
            value={v.unidade}
            onChange={(x) => setV({ ...v, unidade: x.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Tipo</span>
          <select
            className="field w-full"
            value={v.categoria}
            onChange={(x) => setV({ ...v, categoria: x.target.value as Categoria })}
          >
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {ROTULO_CATEGORIA_INSUMO[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="obra-label">Preço (R$)</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="decimal"
            value={v.preco}
            onChange={(x) => setV({ ...v, preco: x.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Data do preço</span>
          <input
            type="date"
            className="obra-input"
            value={v.data_preco}
            onChange={(x) => setV({ ...v, data_preco: x.target.value })}
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Fornecedor / observação</span>
        <input
          className="obra-input"
          value={v.observacao}
          onChange={(x) => setV({ ...v, observacao: x.target.value })}
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={v.ativo}
          onChange={(x) => setV({ ...v, ativo: x.target.checked })}
        />
        Ativo (aparece na busca do orçamento)
      </label>
      {!precoOk && <p className="text-sm text-obra-nc">Preço inválido.</p>}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado || !v.codigo.trim() || !v.descricao.trim() || !precoOk}
          onClick={async () => {
            setOcupado(true);
            setErro("");
            try {
              await salvarInsumo(v.id, {
                tipo: "insumo",
                codigo: v.codigo,
                descricao: v.descricao,
                unidade: v.unidade.trim(),
                categoria: v.categoria,
                preco: preco === null ? null : Math.round(preco * 100) / 100,
                data_preco: v.data_preco || null,
                observacao: v.observacao.trim(),
                ativo: v.ativo,
                grupo: "",
                referencia_sinapi_id: null,
              });
              await onSalvo("Insumo salvo.");
            } catch (x) {
              setErro(
                x instanceof Error && /duplicate|unique/i.test(x.message)
                  ? "Já existe um insumo com esse código."
                  : "Não foi possível salvar.",
              );
              setOcupado(false);
            }
          }}
        >
          Salvar
        </button>
      </div>
    </section>
  );
}

// Excluir: em uso não apaga (oferece desativar e diz onde está); senão, confirma e apaga.
function ExcluirInsumo({
  i,
  onFechar,
  onFeito,
}: {
  i: Insumo;
  onFechar: () => void;
  onFeito: (m: string) => Promise<void>;
}) {
  const [usos, setUsos] = useState<{ orcamentos: string[]; composicoes: string[] } | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    usosDoInsumo(i.id)
      .then(setUsos)
      .catch(() => setErro("Não foi possível verificar onde o insumo é usado."));
  }, [i.id]);
  const emUso = !!usos && (usos.orcamentos.length > 0 || usos.composicoes.length > 0);
  const nome = `${i.codigo} · ${i.descricao}`;
  return (
    <section
      className="obra-card space-y-2 border-2 border-obra-nc p-4 text-sm text-obra-grafite"
      role="alertdialog"
      aria-label={`Excluir ${nome}`}
    >
      <p className="flex items-center gap-2 font-extrabold text-obra-nc">
        <AlertTriangle className="h-5 w-5" aria-hidden /> Excluir {nome}?
      </p>
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      {!usos && !erro && <p className="text-obra-suave">Verificando onde é usado…</p>}
      {usos && emUso && (
        <>
          <p>Não dá para excluir: este insumo está em uso.</p>
          {usos.orcamentos.length > 0 && <p>Orçamentos: {usos.orcamentos.join(", ")}</p>}
          {usos.composicoes.length > 0 && <p>Composições: {usos.composicoes.join(", ")}</p>}
          <p className="text-xs text-obra-suave">
            Desative para que não apareça mais nas buscas; os orçamentos e composições continuam
            como estão.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={onFechar}>
              Voltar
            </button>
            <button
              type="button"
              className="obra-btn"
              disabled={!i.ativo}
              onClick={async () => {
                await definirAtivo(i.id, false);
                await onFeito(`${i.codigo} desativado.`);
              }}
            >
              {i.ativo ? "Desativar" : "Já desativado"}
            </button>
          </div>
        </>
      )}
      {usos && !emUso && (
        <>
          <p>Não está em nenhum orçamento nem composição. A exclusão é definitiva.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={onFechar}>
              Cancelar
            </button>
            <button
              type="button"
              className="obra-btn bg-obra-nc text-white"
              onClick={async () => {
                try {
                  await apagarInsumo(i.id);
                  await onFeito(`${i.codigo} excluído.`);
                } catch {
                  setErro("Não foi possível excluir (ele pode ter passado a ser usado agora).");
                }
              }}
            >
              Excluir definitivamente
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// ───────────── composições ─────────────

function AbaComposicoes({
  insumos,
  itens,
  onMudou,
}: {
  insumos: Insumo[];
  itens: ItemSalvo[];
  onMudou: () => Promise<void>;
}) {
  const [custos, setCustos] = useState<Map<string, ResultadoComposicao>>(new Map());
  const [refs, setRefs] = useState<Referencia[]>([]);
  const [q, setQ] = useState("");
  const [editando, setEditando] = useState<Insumo | "nova" | null>(null);
  const [excluindo, setExcluindo] = useState<Insumo | null>(null);
  const [msg, setMsg] = useState("");
  const comps = insumos.filter((i) => i.tipo === "composicao");
  useEffect(() => {
    custosDasComposicoes(insumos, itens)
      .then(setCustos)
      .catch(() => setMsg("Não foi possível calcular os custos (verifique a internet)."));
  }, [insumos, itens]);
  useEffect(() => {
    listarReferencias()
      .then(setRefs)
      .catch(() => undefined);
  }, []);
  const lista = comps.filter(
    (c) =>
      !q.trim() || semAcento(`${c.codigo} ${c.descricao} ${c.grupo}`).includes(semAcento(q.trim())),
  );
  return (
    <section className="space-y-3" aria-label="Composições próprias">
      <div className="obra-card space-y-2 p-3">
        <label className="flex items-center gap-2">
          <Search className="h-5 w-5 text-obra-suave" aria-hidden />
          <span className="sr-only">Buscar composição</span>
          <input
            className="obra-input flex-1"
            placeholder="Código, descrição ou grupo"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button type="button" className="obra-btn text-sm" onClick={() => setEditando("nova")}>
          <Plus className="h-4 w-4" aria-hidden /> Nova composição
        </button>
      </div>
      {msg && <p className="obra-aviso">{msg}</p>}
      {editando && (
        <EditorComposicao
          key={editando === "nova" ? "nova" : editando.id}
          comp={editando === "nova" ? null : editando}
          insumos={insumos}
          itens={itens}
          refs={refs}
          resultado={editando === "nova" ? undefined : custos.get(editando.id)}
          onFechar={() => setEditando(null)}
          onSalvo={async (m) => {
            setEditando(null);
            setMsg(m);
            await onMudou();
          }}
        />
      )}
      {excluindo && (
        <ExcluirInsumo
          i={excluindo}
          onFechar={() => setExcluindo(null)}
          onFeito={async (m) => {
            setExcluindo(null);
            setMsg(m);
            await onMudou();
          }}
        />
      )}
      {lista.length === 0 ? (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">
          {comps.length
            ? "Nenhuma composição com essa busca."
            : "Nenhuma composição própria ainda. Crie uma ou duplique uma composição SINAPI para ajustar os coeficientes."}
        </p>
      ) : (
        <ul className="space-y-2">
          {lista.map((c) => {
            const r = custos.get(c.id);
            return (
              <li key={c.id} className={`obra-card space-y-2 p-3 ${c.ativo ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-obra-suave">
                      {c.codigo}
                      {c.grupo ? ` · ${c.grupo}` : ""}
                    </p>
                    <p className="font-bold text-obra-grafite">{c.descricao}</p>
                    <p className="text-xs text-obra-suave">
                      {itens.filter((x) => x.composicao_id === c.id).length} itens ·{" "}
                      {c.unidade || "sem unidade"}
                      {!c.ativo ? " · desativada" : ""}
                    </p>
                    {r && r.faltando.length > 0 && (
                      <p className="text-xs font-bold text-obra-nc">
                        Sem preço: {r.faltando.slice(0, 4).join(", ")}
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-right font-extrabold tabular-nums text-obra-grafite">
                    {r ? reais(r.custo.total) : "…"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="obra-btn-claro text-sm"
                    onClick={() => setEditando(c)}
                  >
                    Abrir
                  </button>
                  <button
                    type="button"
                    className="obra-btn-claro text-sm text-obra-nc"
                    onClick={() => setExcluindo(c)}
                    aria-label={`Excluir ${c.codigo}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface LinhaEdicao extends ItemComposicao {
  rotulo: string;
  coefTexto: string;
}

function EditorComposicao({
  comp,
  insumos,
  itens,
  refs,
  resultado,
  onFechar,
  onSalvo,
}: {
  comp: Insumo | null;
  insumos: Insumo[];
  itens: ItemSalvo[];
  refs: Referencia[];
  resultado: ResultadoComposicao | undefined;
  onFechar: () => void;
  onSalvo: (m: string) => Promise<void>;
}) {
  const porId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const [v, setV] = useState({
    codigo: comp?.codigo ?? "",
    descricao: comp?.descricao ?? "",
    unidade: comp?.unidade ?? "",
    grupo: comp?.grupo ?? "",
    ref: comp?.referencia_sinapi_id ?? refs[0]?.id ?? "",
    ativo: comp?.ativo ?? true,
  });
  const [linhas, setLinhas] = useState<LinhaEdicao[]>(() =>
    itens
      .filter((x) => x.composicao_id === comp?.id)
      .map((x) => ({
        ...x,
        coefTexto: String(x.coeficiente).replace(".", ","),
        rotulo:
          x.origem === "proprio"
            ? `${porId.get(x.proprio_id!)?.codigo ?? "?"} · ${porId.get(x.proprio_id!)?.descricao ?? "(apagado)"}`
            : `SINAPI ${x.sinapi_codigo}`,
      })),
  );
  const [busca, setBusca] = useState("");
  const [fonte, setFonte] = useState<"sinapi" | "proprio">("sinapi");
  const [achados, setAchados] = useState<ItemBusca[]>([]);
  const [dup, setDup] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aberta, setAberta] = useState(true);

  useEffect(() => {
    if (fonte !== "sinapi" || !v.ref || busca.trim().length < 2) return setAchados([]);
    const t = setTimeout(() => {
      buscarSinapi(v.ref, busca, "todos", 15)
        .then(setAchados)
        .catch(() => setAchados([]));
    }, 300);
    return () => clearTimeout(t);
  }, [busca, fonte, v.ref]);

  const itensDe = useMemo(() => {
    const m = new Map<string, ItemComposicao[]>();
    for (const it of itens)
      if (it.composicao_id !== comp?.id)
        m.set(it.composicao_id, [...(m.get(it.composicao_id) ?? []), it]);
    if (comp) m.set(comp.id, linhas);
    return m;
  }, [itens, comp, linhas]);

  const proprios =
    busca.trim().length >= 2 && fonte === "proprio"
      ? insumos
          .filter(
            (i) =>
              i.ativo &&
              i.id !== comp?.id &&
              semAcento(`${i.codigo} ${i.descricao}`).includes(semAcento(busca.trim())),
          )
          .slice(0, 15)
      : [];
  const adicionar = (l: LinhaEdicao) => {
    setLinhas((x) => [...x, l]);
    setBusca("");
  };
  const coefOk = linhas.every((l) => {
    const n = lerNumero(l.coefTexto);
    return n !== null && !Number.isNaN(n) && n > 0;
  });

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label={comp ? `Composição ${comp.codigo}` : "Nova composição"}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-obra-grafite">
          {comp ? `Composição ${comp.codigo}` : "Nova composição"}
        </h2>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        <label className="block">
          <span className="obra-label">Código *</span>
          <input
            className="obra-input"
            value={v.codigo}
            onChange={(e) => setV({ ...v, codigo: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Descrição *</span>
          <input
            className="obra-input"
            value={v.descricao}
            onChange={(e) => setV({ ...v, descricao: e.target.value })}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Unidade</span>
          <input
            className="obra-input"
            value={v.unidade}
            onChange={(e) => setV({ ...v, unidade: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Grupo</span>
          <input
            className="obra-input"
            value={v.grupo}
            onChange={(e) => setV({ ...v, grupo: e.target.value })}
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Referência SINAPI dos itens SINAPI</span>
        <select
          className="field w-full"
          value={v.ref}
          onChange={(e) => setV({ ...v, ref: e.target.value })}
        >
          <option value="">Sem referência (só itens próprios)</option>
          {refs.map((r) => (
            <option key={r.id} value={r.id}>
              {rotuloReferencia(r)}
            </option>
          ))}
        </select>
      </label>

      {v.ref && (
        <div className="flex items-end gap-2 rounded-2xl bg-obra-fundo p-3">
          <label className="block min-w-0 flex-1">
            <span className="obra-label">Duplicar a partir de uma composição SINAPI (código)</span>
            <input
              className="obra-input"
              inputMode="numeric"
              value={dup}
              onChange={(e) => setDup(e.target.value)}
              placeholder="Ex.: 87503"
            />
          </label>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={!dup.trim()}
            onClick={async () => {
              setErro("");
              try {
                const a = await analiticoDaComposicao(v.ref, dup.trim());
                if (!a.length) return setErro("Composição não encontrada nesta referência.");
                const base = (await buscarSinapi(v.ref, dup.trim(), "composicao", 1))[0];
                setLinhas(
                  itensDeSinapi(a).map((it, k) => ({
                    ...it,
                    coefTexto: String(a[k]!.coeficiente).replace(".", ","),
                    rotulo: `SINAPI ${a[k]!.codigo} · ${a[k]!.descricao}`,
                  })),
                );
                if (base)
                  setV((x) => ({
                    ...x,
                    descricao: x.descricao || `${base.descricao} (ajustada)`,
                    unidade: x.unidade || base.unidade,
                    grupo: x.grupo || base.classe,
                  }));
              } catch {
                setErro("Não foi possível ler a composição SINAPI.");
              }
            }}
          >
            <Copy className="h-4 w-4" aria-hidden /> Duplicar
          </button>
        </div>
      )}

      <div className="space-y-2">
        <p className="obra-label">Itens ({linhas.length})</p>
        {linhas.length === 0 && (
          <p className="text-sm text-obra-suave">Adicione insumos ou composições abaixo.</p>
        )}
        <ul className="space-y-2">
          {linhas.map((l, k) => (
            <li
              key={k}
              className="grid grid-cols-[1fr_5.5rem_auto] items-center gap-2 rounded-2xl border border-obra-borda p-2"
            >
              <span className="min-w-0 text-sm text-obra-grafite">
                <span className="line-clamp-2 block break-words">{l.rotulo}</span>
                <span className="text-xs text-obra-suave">
                  {l.origem === "proprio"
                    ? "Próprio"
                    : l.origem === "sinapi_insumo"
                      ? "Insumo SINAPI"
                      : "Composição SINAPI"}
                </span>
              </span>
              <label className="block">
                <span className="sr-only">Coeficiente de {l.rotulo}</span>
                <input
                  className="obra-input text-right tabular-nums"
                  inputMode="decimal"
                  value={l.coefTexto}
                  onChange={(e) =>
                    setLinhas((x) =>
                      x.map((y, i) =>
                        i === k
                          ? {
                              ...y,
                              coefTexto: e.target.value,
                              coeficiente: lerNumero(e.target.value) ?? 0,
                            }
                          : y,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="obra-icone-btn"
                aria-label={`Remover ${l.rotulo}`}
                onClick={() => setLinhas((x) => x.filter((_, i) => i !== k))}
              >
                <Trash2 className="h-5 w-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <Pilulas
            label="Adicionar de"
            opcoes={[
              { v: "sinapi" as const, l: "SINAPI" },
              { v: "proprio" as const, l: "Próprios" },
            ]}
            valor={fonte}
            onChange={setFonte}
          />
          <input
            className="obra-input"
            placeholder={
              fonte === "sinapi"
                ? v.ref
                  ? "Buscar insumo ou composição SINAPI"
                  : "Escolha a referência SINAPI acima"
                : "Buscar insumo ou composição própria"
            }
            disabled={fonte === "sinapi" && !v.ref}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            aria-label="Buscar item para adicionar"
          />
          {(achados.length > 0 || proprios.length > 0) && (
            <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda bg-obra-card">
              {achados.map((a) => (
                <li key={`${a.tipo}-${a.codigo}`}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-obra-fundo"
                    onClick={() =>
                      adicionar({
                        origem: a.tipo === "insumo" ? "sinapi_insumo" : "sinapi_composicao",
                        sinapi_codigo: a.codigo,
                        proprio_id: null,
                        coeficiente: 1,
                        coefTexto: "1",
                        rotulo: `SINAPI ${a.codigo} · ${a.descricao}`,
                      })
                    }
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-obra-grafite">
                        {a.codigo} · {a.descricao}
                      </span>
                      <span className="text-xs text-obra-suave">
                        {a.tipo === "insumo" ? "Insumo" : "Composição"} SINAPI · {a.unidade}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-bold tabular-nums">
                      {a.custo === null ? "—" : reais(a.custo)}
                    </span>
                  </button>
                </li>
              ))}
              {proprios.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-obra-fundo"
                    onClick={() => {
                      if (comp && p.tipo === "composicao" && criaCiclo(comp.id, p.id, itensDe))
                        return setErro(
                          `${p.codigo} já usa esta composição: adicioná-la criaria um ciclo.`,
                        );
                      setErro("");
                      adicionar({
                        origem: "proprio",
                        sinapi_codigo: "",
                        proprio_id: p.id,
                        coeficiente: 1,
                        coefTexto: "1",
                        rotulo: `${p.codigo} · ${p.descricao}`,
                      });
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-obra-grafite">
                        {p.codigo} · {p.descricao}
                      </span>
                      <span className="text-xs text-obra-suave">
                        {p.tipo === "composicao"
                          ? "Composição própria"
                          : `Insumo próprio · ${ROTULO_CATEGORIA_INSUMO[p.categoria]}`}{" "}
                        · {p.unidade}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-bold tabular-nums">
                      {p.preco === null ? "" : reais(Number(p.preco))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {resultado && comp && (
        <div className="space-y-2 rounded-2xl border border-obra-borda p-3">
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2 text-left font-extrabold text-obra-grafite"
            aria-expanded={aberta}
            onClick={() => setAberta(!aberta)}
          >
            {aberta ? (
              <ChevronDown className="h-5 w-5" aria-hidden />
            ) : (
              <ChevronRight className="h-5 w-5" aria-hidden />
            )}
            <Calculator className="h-5 w-5" aria-hidden /> Custo (salvo):{" "}
            {reais(resultado.custo.total)}
          </button>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {(["material", "mao_de_obra", "equipamento", "servico"] as const).map((k) => (
              <div key={k} className="rounded-xl bg-obra-fundo p-2">
                <dt className="text-xs font-bold text-obra-suave">{ROTULO_CATEGORIA_INSUMO[k]}</dt>
                <dd className="font-extrabold tabular-nums">{reais(resultado.custo[k])}</dd>
              </div>
            ))}
          </dl>
          {resultado.ciclo && (
            <p className="text-sm font-bold text-obra-nc">
              Há um ciclo entre composições: revise os itens.
            </p>
          )}
          {aberta && <Arvore nos={resultado.arvore} nivel={0} />}
        </div>
      )}

      <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={v.ativo}
          onChange={(e) => setV({ ...v, ativo: e.target.checked })}
        />
        Ativa (aparece na busca do orçamento)
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado || !v.codigo.trim() || !v.descricao.trim() || !coefOk}
          onClick={async () => {
            setOcupado(true);
            setErro("");
            try {
              const salvo = await salvarInsumo(comp?.id ?? null, {
                tipo: "composicao",
                codigo: v.codigo,
                descricao: v.descricao,
                unidade: v.unidade.trim(),
                categoria: "servico",
                preco: null,
                data_preco: null,
                observacao: comp?.observacao ?? "",
                ativo: v.ativo,
                grupo: v.grupo.trim(),
                referencia_sinapi_id: v.ref || null,
              });
              await salvarItensDaComposicao(
                salvo.id,
                linhas.map((l) => ({ ...l, coeficiente: lerNumero(l.coefTexto) ?? 0 })),
              );
              await onSalvo(
                `Composição ${salvo.codigo} salva. O custo é recalculado sempre que um preço muda.`,
              );
            } catch (x) {
              setErro(
                x instanceof Error && /Ciclo|si mesma/i.test(x.message)
                  ? "Há um ciclo entre composições: uma das composições escolhidas já usa esta."
                  : x instanceof Error && /duplicate|unique/i.test(x.message)
                    ? "Já existe um insumo ou composição com esse código."
                    : "Não foi possível salvar.",
              );
              setOcupado(false);
            }
          }}
        >
          Salvar composição
        </button>
      </div>
    </section>
  );
}

function Arvore({ nos, nivel }: { nos: NoAnalitico[]; nivel: number }) {
  return (
    <ul className={`space-y-1 ${nivel ? "border-l-2 border-obra-borda pl-3" : ""}`}>
      {nos.map((n, k) => (
        <li key={k} className="text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 text-obra-grafite">
              <span className="font-mono">{n.codigo}</span> {n.descricao}
              <span className="text-obra-suave">
                {" "}
                · {quantidade(n.coeficiente)} {n.unidade} ×{" "}
                {n.custoUnitario === null ? "sem preço" : reais(n.custoUnitario)}
              </span>
            </span>
            <span className="shrink-0 font-bold tabular-nums">{reais(n.custoTotal)}</span>
          </div>
          {n.filhos.length > 0 && <Arvore nos={n.filhos} nivel={nivel + 1} />}
        </li>
      ))}
    </ul>
  );
}

// ───────────── importar lista de insumos ─────────────

const respirar = () => new Promise<void>((r) => setTimeout(r, 0));

function AbaImportar({ insumos, onMudou }: { insumos: Insumo[]; onMudou: () => Promise<void> }) {
  const [arquivo, setArquivo] = useState<{
    nome: string;
    formato: "xlsx" | "csv";
    abas: { nome: string; dados: Celula[][] }[];
  } | null>(null);
  const [abaIdx, setAbaIdx] = useState(0);
  const [cabecalho, setCabecalho] = useState(-1);
  const [mapa, setMapa] = useState<MapaIns | null>(null);
  const [modo, setModo] = useState<ModoIns>("adicionar");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [resultado, setResultado] = useState("");

  const dados = useMemo(() => arquivo?.abas[abaIdx]?.dados ?? [], [arquivo, abaIdx]);
  const linhas = useMemo(
    () =>
      mapa && cabecalho >= 0 && !faltandoIns(mapa).length
        ? lerLinhasIns(dados, cabecalho, mapa)
        : [],
    [dados, cabecalho, mapa],
  );
  const plano = useMemo(() => planoIns(linhas, insumos, modo), [linhas, insumos, modo]);

  const escolherAba = (i: number, abas = arquivo?.abas) => {
    setAbaIdx(i);
    const d = abas?.[i]?.dados ?? [];
    const h = encontrarCabecalhoIns(d);
    setCabecalho(h);
    setMapa(sugerirMapaIns((d[Math.max(0, h)] ?? []).map((c) => String(c ?? ""))));
  };

  return (
    <section className="space-y-3" aria-label="Importar lista de insumos">
      <div className="obra-card space-y-3 p-4">
        <p className="text-sm text-obra-grafite">
          Planilha (.xlsx ou .csv) com código, descrição, unidade, tipo, preço, data do preço e
          fornecedor. O cabeçalho é achado pelos nomes das colunas.
        </p>
        <label className="obra-btn w-full cursor-pointer">
          <FileUp className="h-5 w-5" aria-hidden /> {arquivo ? arquivo.nome : "Escolher arquivo"}
          <input
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setErro("");
              setResultado("");
              const tipo = tipoDoArquivo(f.name);
              if (tipo !== "xlsx" && tipo !== "csv")
                return setErro("Escolha um arquivo .xlsx ou .csv.");
              setOcupado("Lendo o arquivo…");
              await respirar();
              try {
                let abas: { nome: string; dados: Celula[][] }[];
                if (tipo === "xlsx") {
                  const { default: lerXlsx } = await import("read-excel-file/browser");
                  abas = (await lerXlsx(f)).map((s) => ({
                    nome: s.sheet,
                    dados: s.data as Celula[][],
                  }));
                } else {
                  const t = lerCsv(decodificarTexto(new Uint8Array(await f.arrayBuffer())));
                  abas = [{ nome: f.name, dados: [t.cabecalho, ...t.linhas] }];
                }
                setArquivo({ nome: f.name, formato: tipo, abas });
                escolherAba(
                  Math.max(
                    0,
                    abas.findIndex((a) => encontrarCabecalhoIns(a.dados) >= 0),
                  ),
                  abas,
                );
              } catch {
                setArquivo(null);
                setErro(
                  "Não foi possível ler o arquivo. Confira se ele não está aberto em outro programa.",
                );
              } finally {
                setOcupado("");
              }
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="obra-btn-claro text-sm"
            onClick={() =>
              baixarArquivo(
                new Blob([String.fromCharCode(0xfeff) + MODELO_INSUMOS_CSV], {
                  type: "text/csv;charset=utf-8",
                }),
                "modelo-insumos-checkobra.csv",
              )
            }
          >
            <Download className="h-4 w-4" aria-hidden /> Baixar modelo
          </button>
          <Link to="/configuracoes/importacoes/orcamento" className="obra-btn-claro text-sm">
            <FileUp className="h-4 w-4" aria-hidden /> Importar orçamento
          </Link>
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
      {resultado && (
        <p role="status" className="obra-aviso">
          {resultado}
        </p>
      )}

      {arquivo && mapa && (
        <div className="obra-card space-y-3 p-4">
          {arquivo.abas.length > 1 && (
            <label className="block">
              <span className="obra-label">Aba</span>
              <select
                className="field w-full"
                value={abaIdx}
                onChange={(e) => escolherAba(Number(e.target.value))}
              >
                {arquivo.abas.map((a, k) => (
                  <option key={k} value={k}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="obra-label">Linha do cabeçalho</span>
            <select
              className="field w-full"
              value={cabecalho}
              onChange={(e) => {
                const h = Number(e.target.value);
                setCabecalho(h);
                setMapa(sugerirMapaIns((dados[h] ?? []).map((c) => String(c ?? ""))));
              }}
            >
              {cabecalho < 0 && <option value={-1}>Não encontrado: escolha</option>}
              {dados.slice(0, 30).map((l, k) => (
                <option key={k} value={k}>
                  Linha {k + 1}:{" "}
                  {l
                    .map((c) => String(c ?? ""))
                    .filter(Boolean)
                    .slice(0, 4)
                    .join(" · ")
                    .slice(0, 60)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            {CAMPOS_INS.map((c) => (
              <label key={c.campo} className="block">
                <span className="obra-label">
                  {c.rotulo}
                  {c.obrigatorio ? " *" : ""}
                </span>
                <select
                  className="field w-full"
                  value={mapa[c.campo] ?? ""}
                  onChange={(e) =>
                    setMapa({
                      ...mapa,
                      [c.campo]: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="">—</option>
                  {(dados[Math.max(0, cabecalho)] ?? []).map((h, k) => (
                    <option key={k} value={k}>
                      {String(h ?? "") || `Coluna ${k + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {faltandoIns(mapa).length > 0 && (
            <p className="text-sm font-bold text-obra-nc">
              Escolha as colunas: {faltandoIns(mapa).join(", ")}.
            </p>
          )}
          <fieldset className="space-y-1">
            <legend className="obra-label">Modo</legend>
            {(
              [
                [
                  "adicionar",
                  "Adicionar: só os códigos novos entram (os existentes ficam como estão)",
                ],
                [
                  "atualizar",
                  "Atualizar preços pelo código: existentes recebem o preço e a data; os novos também entram",
                ],
              ] as const
            ).map(([m, t]) => (
              <label key={m} className="flex min-h-11 items-start gap-2 text-sm text-obra-grafite">
                <input
                  type="radio"
                  name="modo"
                  className="mt-1 h-5 w-5"
                  checked={modo === m}
                  onChange={() => setModo(m)}
                />
                {t}
              </label>
            ))}
          </fieldset>
        </div>
      )}

      {linhas.length > 0 && (
        <div className="obra-card space-y-3 p-4">
          <h2 className="font-extrabold text-obra-grafite">Prévia</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <Etiqueta tom="ok">{plano.inserir.length} novos</Etiqueta>
            {modo === "atualizar" && (
              <Etiqueta tom="aberta">{plano.atualizar.length} preços atualizados</Etiqueta>
            )}
            {plano.ignoradas.length > 0 && (
              <Etiqueta tom="andamento">{plano.ignoradas.length} ignorados</Etiqueta>
            )}
            {plano.comErro.length > 0 && (
              <Etiqueta tom="nc">{plano.comErro.length} com erro</Etiqueta>
            )}
          </div>
          {plano.comErro.length > 0 && (
            <ul className="space-y-1 text-sm text-obra-nc">
              {plano.comErro.slice(0, 15).map((l) => (
                <li key={l.linha}>
                  Linha {l.linha}: {l.erros.join(", ")}
                </li>
              ))}
            </ul>
          )}
          <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda text-sm">
            {linhas.slice(0, 20).map((l) => (
              <li
                key={l.linha}
                className={`flex justify-between gap-2 p-2 ${l.erros.length ? "text-obra-nc" : ""}`}
              >
                <span className="min-w-0 truncate">
                  {l.codigo} · {l.descricao} · {ROTULO_CATEGORIA_INSUMO[l.categoria]}
                </span>
                <span className="shrink-0 tabular-nums">
                  {l.preco === null ? "—" : reais(l.preco)}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="obra-btn w-full"
            disabled={!!ocupado || (plano.inserir.length === 0 && plano.atualizar.length === 0)}
            onClick={async () => {
              setOcupado("Importando…");
              setErro("");
              try {
                const id = await registrarImportacao({
                  tipo: "insumos",
                  arquivo: arquivo!.nome,
                  formato: arquivo!.formato,
                  totais: {
                    novos: plano.inserir.length,
                    atualizados: plano.atualizar.length,
                    "com erro": plano.comErro.length,
                  },
                });
                await inserirInsumosImportados(plano.inserir, id);
                await atualizarPrecosImportados(plano.atualizar);
                setResultado(
                  `${plano.inserir.length} insumos novos e ${plano.atualizar.length} preços atualizados. A importação está no histórico abaixo.`,
                );
                setArquivo(null);
                setMapa(null);
                await onMudou();
              } catch {
                setErro("Não foi possível importar. Verifique a internet e tente de novo.");
              } finally {
                setOcupado("");
              }
            }}
          >
            Importar
          </button>
        </div>
      )}
      <HistoricoImportacoes so={["insumos"]} />
    </section>
  );
}
