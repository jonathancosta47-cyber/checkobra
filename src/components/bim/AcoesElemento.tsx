// Ações do elemento selecionado no visualizador: ver tarefas (Last Planner do pavimento +
// atividade), programar (sequenciamento com local e atividade), abrir FVS, abrir chamado de AT
// (com o elemento e o GlobalId anotados), ver item do orçamento e "Vincular a…" (tarefa, FVS,
// chamado ou item do orçamento) e "Criar apontamento" (cartão na Gestão de Projetos).
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarPlus,
  ClipboardCheck,
  Headset,
  Link2,
  ListChecks,
  MessageSquareWarning,
  Receipt,
  Trash2,
} from "lucide-react";
import { CriarApontamento } from "@/components/projetos/CriarApontamento";
import { rotuloCategoria } from "@/lib/bim";
import { usePerfil } from "@/components/PerfilContext";
import {
  apagarVinculo,
  criarVinculo,
  listarMapaBim,
  listarPavimentosBim,
  vinculosDosModelos,
  type TipoVinculo,
  type VinculoBim,
} from "@/lib/bim-store";
import { atividadeDoElemento, mapaEmUso } from "@/lib/bim-estrutura";
import { descricaoDoElemento } from "@/lib/bim-acoes";
import { pavimentoDoLocal } from "@/lib/bim-4d";
import { carregarPlanejamento } from "@/lib/last-planner-store";
import { listarLocais } from "@/lib/empreendimentos-store";
import { listarInspecoes } from "@/lib/fvs-store";
import { listarChamados } from "@/lib/assistencia-store";
import { listarOrcamentos, lerOrcamento } from "@/lib/orcamento-store";
import { calcularOrcamento, orcamentoVigente } from "@/lib/orcamento";
import {
  dataBr,
  pct0,
  ROTULO_STATUS,
  statusDaTarefa,
  hojeLocal,
  type Tarefa,
} from "@/lib/last-planner";
import { rotuloAtividade } from "@/lib/sequenciamento";
import { reais } from "@/lib/moeda";

export interface ElementoSelecionado {
  modeloId: string;
  empreendimentoId: string;
  localId: number;
  globalId: string;
  categoria: string;
  nome: string;
  tipo: string;
  storeyLocalId: number | null;
  pavimentoNome: string | null;
}

interface Contexto {
  pavimento: string | null; // local_id do pavimento na estrutura
  atividade: string | null;
  tarefas: Tarefa[];
  pavimentoDe: (id: string | null | undefined) => string | null;
}

type Painel = null | "tarefas" | "orcamento" | "vincular" | "apontamento";
const ROTULO_TIPO: Record<TipoVinculo, string> = {
  tarefa: "Tarefa",
  fvs: "FVS",
  at: "Chamado de AT",
  orcamento_item: "Item do orçamento",
};

export function AcoesElemento({ el }: { el: ElementoSelecionado }) {
  const perfil = usePerfil();
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [painel, setPainel] = useState<Painel>(null);
  const [vinculos, setVinculos] = useState<VinculoBim[]>([]);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    setCtx(null);
    setPainel(null);
    Promise.all([
      listarPavimentosBim(el.modeloId),
      listarMapaBim().catch(() => []),
      carregarPlanejamento(el.empreendimentoId),
      listarLocais([el.empreendimentoId]),
      vinculosDosModelos([el.modeloId]),
    ])
      .then(([pavs, mapa, plano, locais, vs]) => {
        if (!vivo) return;
        const regras = mapaEmUso(
          mapa.map((r) => ({
            categoria: r.categoria_ifc,
            palavras: r.palavras,
            atividade: r.atividade_codigo,
          })),
        );
        setCtx({
          pavimento: pavs.find((p) => p.storey_local_id === el.storeyLocalId)?.local_id ?? null,
          atividade: atividadeDoElemento(el.categoria, `${el.nome} ${el.tipo}`, regras),
          tarefas: plano.tarefas,
          pavimentoDe: pavimentoDoLocal(locais),
        });
        setVinculos(vs.filter((v) => v.global_id === el.globalId));
      })
      .catch(() => vivo && setErro("Não foi possível carregar o planejamento do elemento."));
    return () => {
      vivo = false;
    };
  }, [
    el.modeloId,
    el.empreendimentoId,
    el.globalId,
    el.storeyLocalId,
    el.categoria,
    el.nome,
    el.tipo,
  ]);

  const tarefas = useMemo(() => {
    if (!ctx) return [];
    const manuais = vinculos.filter((v) => v.tipo === "tarefa").map((v) => v.ref_id);
    return ctx.tarefas.filter(
      (t) =>
        manuais.includes(t.id) ||
        (!!ctx.atividade &&
          !!ctx.pavimento &&
          t.codigo_sequencia === ctx.atividade &&
          ctx.pavimentoDe(t.local_id) === ctx.pavimento),
    );
  }, [ctx, vinculos]);

  if (!ctx) return <p className="text-xs text-obra-suave">{erro || "Carregando ações…"}</p>;
  const busca = {
    ...(ctx.pavimento ? { local: ctx.pavimento } : {}),
    ...(ctx.atividade ? { atividade: ctx.atividade } : {}),
  };
  const elemento = descricaoDoElemento({
    categoria: el.categoria,
    nome: el.nome,
    globalId: el.globalId,
    pavimento: el.pavimentoNome,
  });
  const hoje = hojeLocal();

  return (
    <section className="space-y-2 border-t border-obra-borda pt-3" aria-label="Ações do elemento">
      <p className="text-xs text-obra-suave">
        {ctx.atividade ? (
          <>
            Atividade: <b className="text-obra-grafite">{rotuloAtividade(ctx.atividade)}</b>
          </>
        ) : (
          "Sem atividade para esta categoria (Configurações › BIM)."
        )}
        {" · "}
        {ctx.pavimento
          ? "pavimento ligado à estrutura"
          : "pavimento sem ligação (Modelos BIM › Pavimentos)"}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <Botao
          ativo={painel === "tarefas"}
          onClick={() => setPainel(painel === "tarefas" ? null : "tarefas")}
        >
          <ListChecks className="h-4 w-4" aria-hidden /> Ver tarefas ({tarefas.length})
        </Botao>
        <Link
          to="/planejamento/sequencia"
          search={busca}
          className="obra-btn-claro min-h-11 px-2 text-xs"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden /> Programar
        </Link>
        <Link to="/fvs/nova" search={busca} className="obra-btn-claro min-h-11 px-2 text-xs">
          <ClipboardCheck className="h-4 w-4" aria-hidden /> Abrir FVS
        </Link>
        <Link
          to="/at/novo"
          search={{ ...busca, elemento }}
          className="obra-btn-claro min-h-11 px-2 text-xs"
        >
          <Headset className="h-4 w-4" aria-hidden /> Abrir chamado
        </Link>
        <Botao
          ativo={painel === "orcamento"}
          onClick={() => setPainel(painel === "orcamento" ? null : "orcamento")}
        >
          <Receipt className="h-4 w-4" aria-hidden /> Item do orçamento
        </Botao>
        <Botao
          ativo={painel === "vincular"}
          onClick={() => setPainel(painel === "vincular" ? null : "vincular")}
        >
          <Link2 className="h-4 w-4" aria-hidden /> Vincular a…{" "}
          {vinculos.length ? `(${vinculos.length})` : ""}
        </Botao>
        <span className="col-span-2 grid">
          <Botao
            ativo={painel === "apontamento"}
            onClick={() => setPainel(painel === "apontamento" ? null : "apontamento")}
          >
            <MessageSquareWarning className="h-4 w-4" aria-hidden /> Criar apontamento
          </Botao>
        </span>
      </div>

      {painel === "apontamento" && (
        <CriarApontamento
          empreendimentoId={el.empreendimentoId}
          tituloSugerido={`${rotuloCategoria(el.categoria)}${el.nome.trim() ? ` "${el.nome.trim()}"` : ""}${el.pavimentoNome ? ` · ${el.pavimentoNome}` : ""}`}
          descricao={elemento}
          vinculo={{
            modelo_bim_id: el.modeloId,
            ifc_guid: el.globalId,
            local_id: ctx.pavimento,
            tarefa_id: tarefas.length === 1 ? tarefas[0]!.id : null,
            codigo_sequencia: ctx.atividade ?? "",
          }}
        />
      )}

      {painel === "tarefas" &&
        (tarefas.length ? (
          <ul className="divide-y divide-obra-borda rounded-xl bg-obra-fundo text-sm">
            {tarefas.map((t) => (
              <li key={t.id}>
                <Link to="/planejamento/$id" params={{ id: t.id }} className="block px-3 py-2">
                  <span className="block font-bold text-obra-grafite">{t.nome}</span>
                  <span className="text-xs text-obra-suave">
                    {dataBr(t.inicio)} a {dataBr(t.termino)} · {pct0(t.executado)} ·{" "}
                    {ROTULO_STATUS[statusDaTarefa(t, hoje)]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-obra-fundo p-3 text-xs text-obra-suave">
            Nenhuma tarefa deste pavimento e atividade. Use “Programar”.
          </p>
        ))}
      {painel === "orcamento" && (
        <ItensOrcamento
          empreendimentoId={el.empreendimentoId}
          atividade={ctx.atividade}
          vinculados={vinculos}
        />
      )}
      {painel === "vincular" && (
        <Vincular
          el={el}
          tarefas={ctx.tarefas}
          vinculos={vinculos}
          onMudou={(vs) => setVinculos(vs)}
          criadoPor={perfil.id}
        />
      )}
    </section>
  );
}

function Botao({
  ativo,
  onClick,
  children,
}: {
  ativo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold ${ativo ? "border-obra-laranja bg-obra-acao text-white" : "border-obra-borda bg-obra-card text-obra-grafite"}`}
    >
      {children}
    </button>
  );
}

function ItensOrcamento({
  empreendimentoId,
  atividade,
  vinculados,
}: {
  empreendimentoId: string;
  atividade: string | null;
  vinculados: VinculoBim[];
}) {
  const [itens, setItens] = useState<
    { id: string; numero: string; descricao: string; preco: bigint }[] | null
  >(null);
  const [orcId, setOrcId] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const vig = orcamentoVigente(await listarOrcamentos(empreendimentoId));
      if (!vig) return setItens([]);
      setOrcId(vig.id);
      const d = await lerOrcamento(vig.id);
      if (!d) return setItens([]);
      const { porId } = calcularOrcamento(d.itens, Number(d.orcamento.bdi_percentual));
      const ids = new Set(
        vinculados.filter((v) => v.tipo === "orcamento_item").map((v) => v.ref_id),
      );
      setItens(
        [...porId.values()]
          .filter(
            (n) =>
              !n.filhos.length &&
              (ids.has(n.item.id) || (!!atividade && n.item.codigo_sequencia === atividade)),
          )
          .map((n) => ({
            id: n.item.id,
            numero: n.numero,
            descricao: n.item.descricao,
            preco: n.precoTotal,
          })),
      );
    })().catch(() => setItens([]));
  }, [empreendimentoId, atividade, vinculados]);
  if (!itens) return <p className="text-xs text-obra-suave">Carregando o orçamento…</p>;
  if (!itens.length)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-xs text-obra-suave">
        Nenhum item do orçamento vigente nesta atividade.
      </p>
    );
  return (
    <div className="space-y-1">
      <ul className="divide-y divide-obra-borda rounded-xl bg-obra-fundo text-sm">
        {itens.map((i) => (
          <li key={i.id} className="flex gap-2 px-3 py-2">
            <span className="text-xs text-obra-suave">{i.numero}</span>
            <span className="min-w-0 flex-1 text-obra-grafite">{i.descricao}</span>
            <span className="text-xs font-bold tabular-nums text-obra-grafite">
              {reais(i.preco)}
            </span>
          </li>
        ))}
      </ul>
      {orcId && (
        <Link to="/orcamento/$id" params={{ id: orcId }} className="obra-link text-xs">
          Abrir o orçamento
        </Link>
      )}
    </div>
  );
}

function Vincular({
  el,
  tarefas,
  vinculos,
  onMudou,
  criadoPor,
}: {
  el: ElementoSelecionado;
  tarefas: Tarefa[];
  vinculos: VinculoBim[];
  onMudou: (v: VinculoBim[]) => void;
  criadoPor: string;
}) {
  const [tipo, setTipo] = useState<TipoVinculo>("tarefa");
  const [opcoes, setOpcoes] = useState<{ id: string; rotulo: string }[] | null>(null);
  const [escolha, setEscolha] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    setOpcoes(null);
    setEscolha("");
    void (async () => {
      if (tipo === "tarefa")
        return setOpcoes(
          tarefas.map((t) => ({ id: t.id, rotulo: `${t.nome} · ${dataBr(t.termino)}` })),
        );
      if (tipo === "fvs")
        return setOpcoes(
          (await listarInspecoes(el.empreendimentoId)).map((f) => ({
            id: f.id,
            rotulo: `FVS nº ${f.numero} · ${f.modelo} · ${f.local}`,
          })),
        );
      if (tipo === "at")
        return setOpcoes(
          (await listarChamados(el.empreendimentoId)).map((c) => ({
            id: c.id,
            rotulo: `Chamado nº ${c.numero} · ${c.descricao.slice(0, 60)}`,
          })),
        );
      const vig = orcamentoVigente(await listarOrcamentos(el.empreendimentoId));
      const d = vig ? await lerOrcamento(vig.id) : null;
      if (!d) return setOpcoes([]);
      const { porId } = calcularOrcamento(d.itens, Number(d.orcamento.bdi_percentual));
      setOpcoes(
        [...porId.values()]
          .filter((n) => !n.filhos.length)
          .map((n) => ({ id: n.item.id, rotulo: `${n.numero} ${n.item.descricao}` })),
      );
    })().catch(() => setOpcoes([]));
  }, [tipo, el.empreendimentoId, tarefas]);

  const filtradas = (opcoes ?? [])
    .filter((o) => o.rotulo.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 80);
  const rotuloDe = (v: VinculoBim) => `${ROTULO_TIPO[v.tipo as TipoVinculo] ?? v.tipo}`;
  const recarregar = async () =>
    onMudou((await vinculosDosModelos([el.modeloId])).filter((v) => v.global_id === el.globalId));

  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      {vinculos.length > 0 && (
        <ul className="space-y-1 text-xs">
          {vinculos.map((v) => (
            <li key={v.id} className="flex items-center gap-2">
              <span className="flex-1 text-obra-grafite">
                {rotuloDe(v)} · {v.ref_id.slice(0, 8)}
              </span>
              <button
                type="button"
                className="obra-icone-btn text-obra-nc"
                aria-label="Desfazer vínculo"
                onClick={async () => {
                  try {
                    await apagarVinculo(v.id);
                    await recarregar();
                  } catch {
                    setMsg("Não foi possível desfazer o vínculo.");
                  }
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <select
        className="obra-input"
        aria-label="Vincular a"
        value={tipo}
        onChange={(e) => setTipo(e.target.value as TipoVinculo)}
      >
        {(Object.keys(ROTULO_TIPO) as TipoVinculo[]).map((k) => (
          <option key={k} value={k}>
            {ROTULO_TIPO[k]}
          </option>
        ))}
      </select>
      <input
        className="obra-input"
        placeholder="Buscar…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <select
        className="obra-input"
        aria-label="Registro"
        value={escolha}
        onChange={(e) => setEscolha(e.target.value)}
        disabled={!opcoes}
      >
        <option value="">{opcoes ? `Escolha (${filtradas.length})` : "Carregando…"}</option>
        {filtradas.map((o) => (
          <option key={o.id} value={o.id}>
            {o.rotulo}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="obra-btn w-full text-sm"
        disabled={!escolha}
        onClick={async () => {
          try {
            await criarVinculo({
              modeloId: el.modeloId,
              globalId: el.globalId,
              tipo,
              refId: escolha,
              criadoPor,
            });
            setMsg("Vínculo criado.");
            setEscolha("");
            await recarregar();
          } catch {
            setMsg("Não foi possível vincular.");
          }
        }}
      >
        Vincular
      </button>
      {msg && <p className="text-xs text-obra-suave">{msg}</p>}
    </div>
  );
}
