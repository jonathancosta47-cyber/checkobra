// Nova requisição de compra (formulário rápido, pensado para o celular: o almoxarife ou a
// engenharia pede da obra). Itens do cadastro de insumos (empresa + SINAPI) ou texto livre, cada um
// material ou mão de obra, com o lead time e a data limite calculados na hora; atalhos "Da tarefa do
// Prazo", "Do orçamento" e "Do estoque abaixo do mínimo"; anexos. Salva como rascunho ou envia.
import { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, CalendarRange, Calculator, Paperclip, Plus, Search, Trash2, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import {
  categoriaSugerida,
  dataLimitePedido,
  leadTimeDaDemanda,
  necessidadeDaTarefa,
  PRIORIDADES_SUP,
  type CalendarioCompras,
  type LeadTime,
  type PrioridadeSup,
} from "@/lib/suprimentos";
import { itensParaRepor } from "@/lib/estoque-store";
import { enviarRequisicao } from "@/lib/requisicoes-store";
import { ROTULO_STATUS_REQ } from "@/lib/suprimentos-fluxo";
import {
  anexarSup,
  buscarInsumosSup,
  criarDemanda,
  itensDoOrcamentoVigente,
  type ConfigSup,
  type Demanda,
  type InsumoBusca,
  type NovoItem,
} from "@/lib/suprimentos-store";
import { opcoesDeVinculo, type OpcoesVinculo } from "@/lib/projetos-store";

interface ItemForm extends NovoItem {
  chave: string;
  tipo_linha: "material" | "mao_de_obra";
}
type Origem = "manual" | "tarefa" | "orcamento" | "estoque";

export function NovaDemanda({
  obras,
  obraInicial,
  quadroId,
  listaInicial,
  leadTimes,
  config,
  feriados,
  tarefaInicial,
  onCriada,
  onCancelar,
}: {
  obras: { id: string; nome: string }[];
  obraInicial: string;
  quadroId: string;
  listaInicial: string;
  leadTimes: LeadTime[];
  config: ConfigSup;
  feriados: ReadonlySet<string>;
  tarefaInicial?: string | undefined;
  onCriada: (d: Demanda, aviso: string) => void;
  onCancelar: () => void;
}) {
  const perfil = usePerfil();
  const [obra, setObra] = useState(obraInicial);
  const [titulo, setTitulo] = useState("");
  const [categoria, setCategoria] = useState("");
  const [prioridade, setPrioridade] = useState<PrioridadeSup>("media");
  const [dataNecessaria, setDataNecessaria] = useState("");
  const [leadManual, setLeadManual] = useState<string>("");
  const [itens, setItens] = useState<ItemForm[]>([]);
  const [observacoes, setObservacoes] = useState("");
  const [localEntrega, setLocalEntrega] = useState("");
  const [tarefaId, setTarefaId] = useState<string | null>(null);
  const [codigoSeq, setCodigoSeq] = useState("");
  const [orcItem, setOrcItem] = useState<string | null>(null);
  const [valorEstimado, setValorEstimado] = useState<number | null>(null);
  const [painel, setPainel] = useState<null | "tarefa" | "orcamento" | "estoque">(null);
  const [origem, setOrigem] = useState<Origem>("manual");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const [vinculos, setVinculos] = useState<OpcoesVinculo | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const cal: CalendarioCompras = useMemo(
    () => ({ diasUteis: config.dias_uteis, feriados }),
    [config.dias_uteis, feriados],
  );
  const categorias = useMemo(
    () => [...new Set(leadTimes.filter((l) => !l.insumo_codigo).map((l) => l.categoria))],
    [leadTimes],
  );
  const sugerido = leadTimeDaDemanda(
    itens.map((i) => ({ insumoCodigo: i.insumo_codigo, descricao: i.descricao })),
    categoria || null,
    leadTimes,
    config.lead_time_padrao,
  );
  const lead =
    leadManual.trim() !== "" ? Math.max(0, Math.round(Number(leadManual))) : sugerido.dias;
  const limite = dataLimitePedido(dataNecessaria || null, lead, cal);
  const hoje = hojeLocal();

  useEffect(() => {
    setVinculos(null);
    opcoesDeVinculo(obra)
      .then(setVinculos)
      .catch(() => setVinculos({ tarefas: [], modelos: [], locais: [] }));
  }, [obra]);

  const usarTarefa = (id: string) => {
    const t = vinculos?.tarefas.find((x) => x.id === id);
    if (!t) return;
    setTarefaId(t.id);
    setCodigoSeq(t.codigo_sequencia);
    setDataNecessaria(necessidadeDaTarefa(t.inicio, config.folga_dias, cal));
    if (!titulo.trim()) setTitulo(`Material para ${t.nome}`.slice(0, 200));
    setOrigem((o) => (o === "manual" ? "tarefa" : o));
    setPainel(null);
  };
  useEffect(() => {
    if (tarefaInicial && vinculos) usarTarefa(tarefaInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefaInicial, vinculos]);

  const adicionarItem = (i: Partial<NovoItem>) => {
    setItens((xs) => [
      ...xs,
      {
        chave: crypto.randomUUID(),
        insumo_codigo: i.insumo_codigo ?? "",
        descricao: i.descricao ?? "",
        unidade: i.unidade ?? "",
        quantidade: i.quantidade ?? 1,
        especificacao: i.especificacao ?? "",
        tipo_linha: i.tipo_linha ?? "material",
        est_item_id: i.est_item_id ?? null,
      },
    ]);
    if (!categoria && i.descricao) {
      const c = categoriaSugerida(i.descricao, leadTimes);
      if (c) setCategoria(c);
    }
    if (!titulo.trim() && i.descricao) setTitulo(i.descricao.slice(0, 200));
  };
  const mudarItem = (chave: string, campos: Partial<ItemForm>) =>
    setItens((xs) => xs.map((x) => (x.chave === chave ? { ...x, ...campos } : x)));

  const criar = async (enviar: boolean) => {
    if (!titulo.trim()) return setErro("Dê um título à requisição (o que precisa comprar).");
    if (!dataNecessaria) return setErro("Informe a data em que o material precisa estar na obra.");
    if (enviar && !itens.length) return setErro("Inclua pelo menos um item antes de enviar.");
    const invalidos = itens.filter((i) => !i.descricao.trim() || !(Number(i.quantidade) > 0));
    if (invalidos.length)
      return setErro("Confira os itens: descrição e quantidade maior que zero.");
    setSalvando(true);
    setErro("");
    try {
      const criada = await criarDemanda(
        {
          empreendimento_id: obra,
          quadro_id: quadroId,
          lista_id: listaInicial,
          titulo,
          categoria: categoria || sugerido.categoria || "",
          prioridade,
          data_necessaria: dataNecessaria,
          lead_time_dias: lead,
          data_limite_pedido: limite,
          observacoes: observacoes.trim(),
          local_entrega: localEntrega.trim(),
          tarefa_id: tarefaId,
          codigo_sequencia: codigoSeq,
          orcamento_item_id: orcItem,
          valor_estimado: valorEstimado,
          solicitante_id: perfil.id,
          status: "rascunho",
          origem,
        },
        itens.map(({ chave: _c, ...i }) => ({ ...i, quantidade: Number(i.quantidade) })),
      );
      const falhas: string[] = [];
      for (const a of arquivos)
        await anexarSup(criada, a, "outro", perfil.id).catch(() => falhas.push(a.name));
      let d = criada;
      let aviso = `Requisição salva como rascunho.`;
      if (enviar) {
        const st = await enviarRequisicao(criada.id);
        d = { ...criada, status: st };
        aviso =
          st === "aguardando_obra"
            ? "Requisição enviada: aguarda a aprovação do engenheiro da obra."
            : `Requisição enviada a suprimentos (${ROTULO_STATUS_REQ[st].toLowerCase()}).`;
      }
      d = { ...d, anexos: arquivos.length - falhas.length };
      if (falhas.length) aviso += ` Não foi possível anexar: ${falhas.join(", ")}.`;
      onCriada(d, aviso);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a requisição.");
      setSalvando(false);
    }
  };

  const tarefa = vinculos?.tarefas.find((t) => t.id === tarefaId);
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label="Nova requisição"
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onCancelar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[32rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Nova requisição de compra</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onCancelar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-28">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-2 text-sm"
              aria-expanded={painel === "tarefa"}
              onClick={() => setPainel(painel === "tarefa" ? null : "tarefa")}
            >
              <CalendarRange className="h-4 w-4" aria-hidden /> Da tarefa do Prazo
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-2 text-sm"
              aria-expanded={painel === "estoque"}
              onClick={() => setPainel(painel === "estoque" ? null : "estoque")}
            >
              <Boxes className="h-4 w-4" aria-hidden /> Do estoque abaixo do mínimo
            </button>
            {gerencia(perfil.papel) && (
              <button
                type="button"
                className="obra-btn-claro min-h-12 px-2 text-sm"
                aria-expanded={painel === "orcamento"}
                onClick={() => setPainel(painel === "orcamento" ? null : "orcamento")}
              >
                <Calculator className="h-4 w-4" aria-hidden /> Do orçamento
              </button>
            )}
          </div>
          {painel === "tarefa" && (
            <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
              {!vinculos ? (
                <p className="text-sm text-obra-suave">Carregando tarefas…</p>
              ) : vinculos.tarefas.length === 0 ? (
                <p className="text-sm text-obra-suave">
                  Nenhuma tarefa no planejamento desta obra.
                </p>
              ) : (
                <label className="obra-label">
                  Tarefa
                  <select
                    className="obra-input mt-1"
                    value=""
                    onChange={(e) => usarTarefa(e.target.value)}
                  >
                    <option value="">Escolha a tarefa…</option>
                    {vinculos.tarefas
                      .filter((t) => t.inicio >= hoje)
                      .concat(vinculos.tarefas.filter((t) => t.inicio < hoje))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {dataBr(t.inicio)} · {t.nome}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <p className="text-xs text-obra-suave">
                A data necessária vira o início previsto da tarefa menos {config.folga_dias}{" "}
                {config.folga_dias === 1 ? "dia" : "dias"} de folga.
              </p>
            </div>
          )}
          {painel === "estoque" && (
            <DoEstoque
              obra={obra}
              onEscolher={(sel) => {
                for (const i of sel)
                  adicionarItem({
                    insumo_codigo: i.codigo,
                    descricao: i.nome,
                    unidade: i.unidade,
                    quantidade: i.quantidade,
                    est_item_id: i.id,
                  });
                if (!categoria && sel[0]?.categoria) setCategoria(sel[0].categoria);
                if (sel.some((i) => i.abaixoMinimo)) setPrioridade("alta");
                if (!titulo.trim())
                  setTitulo(
                    (sel.length === 1
                      ? `Reposição de estoque: ${sel[0]!.nome}`
                      : `Reposição de estoque (${sel.length} itens)`
                    ).slice(0, 200),
                  );
                setOrigem("estoque");
                setPainel(null);
              }}
            />
          )}
          {painel === "orcamento" && (
            <DoOrcamento
              obra={obra}
              onEscolher={(sel) => {
                for (const i of sel)
                  adicionarItem({
                    insumo_codigo: i.codigo,
                    descricao: i.descricao,
                    unidade: i.unidade,
                    quantidade: i.quantidade,
                  });
                setOrcItem(sel[0]?.id ?? null);
                if (sel.some((i) => i.codigo_sequencia) && !codigoSeq)
                  setCodigoSeq(sel.find((i) => i.codigo_sequencia)!.codigo_sequencia);
                setValorEstimado(
                  Math.round(sel.reduce((s, i) => s + i.quantidade * i.custo_unitario, 0) * 100) /
                    100,
                );
                setOrigem("orcamento");
                setPainel(null);
              }}
            />
          )}

          {obras.length > 1 && (
            <label className="obra-label">
              Obra
              <select
                className="obra-input mt-1"
                value={obra}
                onChange={(e) => setObra(e.target.value)}
              >
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="obra-label">
            O que precisa comprar?
            <input
              className="obra-input mt-1"
              value={titulo}
              maxLength={200}
              placeholder="Ex.: Aço para a laje do 3º pavimento"
              onChange={(e) => setTitulo(e.target.value)}
            />
          </label>

          <section className="space-y-2" aria-label="Itens">
            <h3 className="font-extrabold text-obra-grafite">Itens</h3>
            {itens.map((i) => (
              <div key={i.chave} className="space-y-2 rounded-xl border border-obra-borda p-3">
                <div className="flex gap-2">
                  <input
                    className="obra-input"
                    aria-label="Descrição do item"
                    value={i.descricao}
                    placeholder="Descrição"
                    onChange={(e) =>
                      mudarItem(i.chave, { descricao: e.target.value, insumo_codigo: "" })
                    }
                  />
                  <button
                    type="button"
                    className="obra-icone-btn"
                    aria-label={`Remover ${i.descricao || "item"}`}
                    onClick={() => setItens((xs) => xs.filter((x) => x.chave !== i.chave))}
                  >
                    <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-[1fr_6rem] gap-2">
                  <input
                    className="obra-input"
                    inputMode="decimal"
                    aria-label="Quantidade"
                    value={String(i.quantidade)}
                    onChange={(e) =>
                      mudarItem(i.chave, {
                        quantidade: Number(e.target.value.replace(",", ".")) || 0,
                      })
                    }
                  />
                  <input
                    className="obra-input"
                    aria-label="Unidade"
                    placeholder="un"
                    value={i.unidade}
                    onChange={(e) => mudarItem(i.chave, { unidade: e.target.value })}
                  />
                </div>
                <div role="group" aria-label="Tipo do item" className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ["material", "Material"],
                      ["mao_de_obra", "Mão de obra"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={i.tipo_linha === v}
                      onClick={() => mudarItem(i.chave, { tipo_linha: v })}
                      className={`min-h-11 rounded-lg border text-sm font-bold ${
                        i.tipo_linha === v
                          ? "border-obra-laranja bg-obra-laranja text-obra-grafite"
                          : "border-obra-borda bg-obra-card text-obra-suave"
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <input
                  className="obra-input text-sm"
                  aria-label="Especificação"
                  placeholder="Especificação (opcional)"
                  value={i.especificacao}
                  onChange={(e) => mudarItem(i.chave, { especificacao: e.target.value })}
                />
                {i.insumo_codigo && (
                  <p className="text-[11px] text-obra-suave">Código {i.insumo_codigo}</p>
                )}
              </div>
            ))}
            <BuscaInsumo
              onEscolher={(x) => adicionarItem(x)}
              onLivre={(t) => adicionarItem({ descricao: t })}
            />
          </section>

          <div className="grid grid-cols-2 gap-3">
            <label className="obra-label">
              Categoria
              <select
                className="obra-input mt-1"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                <option value="">—</option>
                {categorias.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Prioridade
              <select
                className="obra-input mt-1"
                value={prioridade}
                onChange={(e) => setPrioridade(e.target.value as PrioridadeSup)}
              >
                {PRIORIDADES_SUP.map((p) => (
                  <option key={p.v} value={p.v}>
                    {p.l}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Necessário na obra em
              <input
                type="date"
                className="obra-input mt-1"
                value={dataNecessaria}
                onChange={(e) => setDataNecessaria(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Lead time (dias)
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                value={leadManual}
                placeholder={String(sugerido.dias)}
                onChange={(e) => setLeadManual(e.target.value.replace(/\D/g, ""))}
              />
            </label>
          </div>
          <div
            className={`rounded-xl p-3 text-sm ${
              limite && limite <= hoje
                ? "bg-obra-nc-fundo text-obra-nc"
                : "bg-obra-bege text-obra-grafite"
            }`}
            role="status"
          >
            <p>
              Lead time {leadManual.trim() ? "informado" : "sugerido"}: <b>{lead} dias</b>
              {!leadManual.trim() &&
                (sugerido.origem === "padrao"
                  ? " (padrão da empresa)"
                  : ` (${sugerido.categoria}${sugerido.origem === "insumo" ? ", insumo específico" : ""})`)}
              {config.dias_uteis ? " úteis" : " corridos"}
            </p>
            <p className="text-base font-extrabold">
              Pedir até: {limite ? dataBr(limite) : "informe a data necessária"}
              {limite && limite < hoje && " — já passou"}
              {limite === hoje && " — hoje"}
            </p>
          </div>
          {tarefa && (
            <p className="flex items-center gap-2 rounded-xl bg-obra-info-fundo p-3 text-sm text-obra-info">
              <CalendarRange className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">Ligada à tarefa: {tarefa.nome}</span>
              <button
                type="button"
                className="font-bold underline"
                onClick={() => setTarefaId(null)}
              >
                Desligar
              </button>
            </p>
          )}
          {valorEstimado != null && (
            <p className="text-sm text-obra-suave">
              Valor estimado pelo orçamento: {reais(valorEstimado)}
            </p>
          )}
          <label className="obra-label">
            Local de entrega (opcional)
            <input
              className="obra-input mt-1"
              value={localEntrega}
              placeholder="Ex.: portão 2, almoxarifado"
              onChange={(e) => setLocalEntrega(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Observações (opcional)
            <textarea
              className="obra-input mt-1 min-h-20"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </label>
          <section className="space-y-2" aria-label="Anexos">
            <input
              ref={entradaArquivo}
              type="file"
              multiple
              className="hidden"
              accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.dwg"
              onChange={(e) => {
                const fs = [...(e.target.files ?? [])];
                setArquivos((a) => [...a, ...fs]);
                e.target.value = "";
              }}
            />
            {arquivos.map((a, k) => (
              <p key={`${a.name}-${k}`} className="flex items-center gap-2 text-sm">
                <Paperclip className="h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <button
                  type="button"
                  className="obra-icone-btn"
                  aria-label={`Tirar ${a.name}`}
                  onClick={() => setArquivos((xs) => xs.filter((_, j) => j !== k))}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </p>
            ))}
            <button
              type="button"
              className="obra-btn-claro min-h-11 w-full text-sm"
              onClick={() => entradaArquivo.current?.click()}
            >
              <Paperclip className="h-4 w-4" aria-hidden /> Anexar foto ou arquivo
            </button>
          </section>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
        </div>
        <div className="fixed inset-x-0 bottom-0 grid grid-cols-[auto_1fr] gap-2 border-t border-obra-borda bg-obra-card p-3 sm:left-auto sm:w-[32rem]">
          <button
            type="button"
            className="obra-btn-claro min-h-12 px-3 text-sm"
            disabled={salvando}
            onClick={() => void criar(false)}
          >
            Salvar rascunho
          </button>
          <button
            type="button"
            className="obra-btn min-h-12"
            disabled={salvando}
            onClick={() => void criar(true)}
          >
            {salvando ? "Salvando…" : "Enviar requisição"}
          </button>
        </div>
      </div>
    </div>
  );
}

function BuscaInsumo({
  onEscolher,
  onLivre,
}: {
  onEscolher: (i: { insumo_codigo: string; descricao: string; unidade: string }) => void;
  onLivre: (texto: string) => void;
}) {
  const [termo, setTermo] = useState("");
  const [res, setRes] = useState<InsumoBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    if (termo.trim().length < 2) {
      setRes([]);
      return;
    }
    setBuscando(true);
    const t = setTimeout(() => {
      buscarInsumosSup(termo)
        .then(setRes)
        .catch(() => setRes([]))
        .finally(() => setBuscando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [termo]);
  return (
    <div className="space-y-2">
      <label className="relative block">
        <span className="sr-only">Buscar insumo</span>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
          aria-hidden
        />
        <input
          className="obra-input pl-9"
          placeholder="Buscar insumo no cadastro (ex.: vergalhão)"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
      </label>
      {buscando && <p className="text-xs text-obra-suave">Buscando…</p>}
      {res.length > 0 && (
        <ul className="max-h-60 overflow-y-auto rounded-xl border border-obra-borda">
          {res.map((r) => (
            <li key={`${r.fonte}-${r.codigo}`}>
              <button
                type="button"
                className="block min-h-11 w-full border-b border-obra-borda px-3 py-2 text-left text-sm last:border-0 hover:bg-obra-fundo"
                onClick={() => {
                  onEscolher({
                    insumo_codigo: r.codigo,
                    descricao: r.descricao,
                    unidade: r.unidade,
                  });
                  setTermo("");
                  setRes([]);
                }}
              >
                <span className="block text-obra-grafite">{r.descricao}</span>
                <span className="text-[11px] text-obra-suave">
                  {r.fonte === "sinapi" ? "SINAPI" : "Empresa"} {r.codigo} · {r.unidade}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="flex min-h-11 items-center gap-1 text-sm font-bold text-obra-laranja-texto"
        onClick={() => {
          onLivre(termo.trim());
          setTermo("");
          setRes([]);
        }}
      >
        <Plus className="h-4 w-4" aria-hidden />{" "}
        {termo.trim() ? `Adicionar "${termo.trim()}" como item livre` : "Adicionar item livre"}
      </button>
    </div>
  );
}

type ItemOrc = Awaited<ReturnType<typeof itensDoOrcamentoVigente>>["itens"][number];

function DoOrcamento({ obra, onEscolher }: { obra: string; onEscolher: (i: ItemOrc[]) => void }) {
  const [dados, setDados] = useState<Awaited<ReturnType<typeof itensDoOrcamentoVigente>> | null>(
    null,
  );
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  useEffect(() => {
    itensDoOrcamentoVigente(obra)
      .then(setDados)
      .catch(() => setDados({ orcamento: null, itens: [] }));
  }, [obra]);
  if (!dados)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-sm text-obra-suave">Carregando orçamento…</p>
    );
  if (!dados.orcamento)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-sm text-obra-suave">
        Esta obra não tem orçamento.
      </p>
    );
  const filtro = q.trim().toLowerCase();
  const visiveis = dados.itens.filter(
    (i) => !filtro || `${i.numero} ${i.descricao}`.toLowerCase().includes(filtro),
  );
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <p className="text-xs text-obra-suave">Orçamento: {dados.orcamento.nome}</p>
      <input
        className="obra-input"
        placeholder="Filtrar itens"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {visiveis.slice(0, 200).map((i) => (
          <li key={i.id}>
            <label className="flex min-h-11 items-start gap-2 rounded-lg bg-obra-card p-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5"
                checked={sel.has(i.id)}
                onChange={(e) =>
                  setSel((s) => {
                    const n = new Set(s);
                    if (e.target.checked) n.add(i.id);
                    else n.delete(i.id);
                    return n;
                  })
                }
              />
              <span className="min-w-0">
                <span className="block text-obra-grafite">
                  {i.numero} · {i.descricao}
                </span>
                <span className="text-[11px] text-obra-suave">
                  {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="obra-btn min-h-11 w-full text-sm"
        disabled={!sel.size}
        onClick={() => onEscolher(dados.itens.filter((i) => sel.has(i.id)))}
      >
        Usar {sel.size} {sel.size === 1 ? "item" : "itens"}
      </button>
    </div>
  );
}

type ItemRepor = Awaited<ReturnType<typeof itensParaRepor>>[number];

function DoEstoque({ obra, onEscolher }: { obra: string; onEscolher: (i: ItemRepor[]) => void }) {
  const [itens, setItens] = useState<ItemRepor[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => {
    setItens(null);
    itensParaRepor(obra)
      .then((xs) => {
        setItens(xs);
        setSel(new Set(xs.filter((x) => !x.jaPedido).map((x) => x.id)));
      })
      .catch(() => setItens([]));
  }, [obra]);
  if (!itens)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-sm text-obra-suave">Carregando estoque…</p>
    );
  if (!itens.length)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-sm text-obra-suave">
        Nenhum item do estoque desta obra está no ponto de pedido.
      </p>
    );
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {itens.map((i) => (
          <li key={i.id}>
            <label className="flex min-h-11 items-start gap-2 rounded-lg bg-obra-card p-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5"
                checked={sel.has(i.id)}
                onChange={(e) =>
                  setSel((s) => {
                    const n = new Set(s);
                    if (e.target.checked) n.add(i.id);
                    else n.delete(i.id);
                    return n;
                  })
                }
              />
              <span className="min-w-0">
                <span className="block text-obra-grafite">{i.nome}</span>
                <span
                  className={`text-[11px] ${i.abaixoMinimo ? "text-obra-nc" : "text-obra-suave"}`}
                >
                  Saldo {i.saldo.toLocaleString("pt-BR")} {i.unidade} · mínimo{" "}
                  {i.minimo.toLocaleString("pt-BR")} · repor {i.quantidade.toLocaleString("pt-BR")}
                  {i.jaPedido && " · já tem requisição aberta"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="obra-btn min-h-11 w-full text-sm"
        disabled={!sel.size}
        onClick={() => onEscolher(itens.filter((i) => sel.has(i.id)))}
      >
        Usar {sel.size} {sel.size === 1 ? "item" : "itens"}
      </button>
    </div>
  );
}
