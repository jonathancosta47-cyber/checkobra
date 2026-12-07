// Quadro de projetos: Kanban (arrastar e soltar), Lista (tabela) e Por disciplina, com filtros e o
// detalhe do cartão (?cartao=<id>).
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, FileStack, Users } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { QuadroKanban, type AcoesKanban } from "@/components/kanban/QuadroKanban";
import { DetalheCartao } from "@/components/projetos/DetalheCartao";
import { FiltrosCartoes } from "@/components/projetos/FiltrosCartoes";
import { CartaoFace, SeloPrazo, type Contexto } from "@/components/projetos/comum";
import { gerencia } from "@/lib/fvs-db";
import { listarPessoas } from "@/lib/assistencia-store";
import { hojeLocal } from "@/lib/last-planner";
import {
  agruparPorDisciplina,
  conclusaoAoMover,
  etiquetasEmUso,
  filtrarCartoes,
  ordemNaPosicao,
  porOrdem,
  PASSO_ORDEM,
  rotuloPrioridade,
  rotuloTipo,
  type FiltroCartoes,
  type Pessoa,
} from "@/lib/projetos";
import {
  apagarLista,
  atualizarLista,
  carregarQuadro,
  criarCartao,
  criarLista,
  listarDisciplinas,
  moverCartao,
  rebalancearLista,
  type Cartao,
  type DadosQuadro,
  type DisciplinaRow,
  type Lista,
} from "@/lib/projetos-store";

type Visao = "kanban" | "lista" | "disciplina";

export const Route = createFileRoute("/projetos/$quadroId")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { cartao?: string | undefined; visao?: Visao | undefined } => ({
    ...(typeof s["cartao"] === "string" ? { cartao: s["cartao"] } : {}),
    ...(s["visao"] === "lista" || s["visao"] === "disciplina" ? { visao: s["visao"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Quadro de projetos — CheckObra" }] }),
  component: TelaQuadro,
});

function TelaQuadro() {
  const { quadroId } = Route.useParams();
  const { cartao: cartaoAberto, visao = "kanban" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const perfil = usePerfil();
  const podeGerenciar = gerencia(perfil.papel);
  const [dados, setDados] = useState<DadosQuadro | null | undefined>(undefined);
  const [disciplinas, setDisciplinas] = useState<DisciplinaRow[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [filtro, setFiltro] = useState<FiltroCartoes>({});
  const [erro, setErro] = useState("");

  const recarregar = useCallback(async () => {
    try {
      const d = await carregarQuadro(quadroId);
      setDados(d);
      if (d) setDisciplinas(await listarDisciplinas(d.quadro.empreendimento_id));
    } catch {
      setErro("Não foi possível carregar o quadro. Verifique a internet.");
      setDados((x) => x ?? null);
    }
  }, [quadroId]);

  useEffect(() => {
    void recarregar();
    listarPessoas()
      .then(setPessoas)
      .catch(() => undefined);
  }, [recarregar]);

  const hoje = hojeLocal();
  const ctx: Contexto = useMemo(
    () => ({
      disciplinas: new Map(disciplinas.map((d) => [d.id, { nome: d.nome, cor: d.cor }])),
      pessoas: new Map(pessoas.map((p) => [p.id, p.nome])),
      hoje,
    }),
    [disciplinas, pessoas, hoje],
  );
  const visiveis = useMemo(
    () => (dados ? filtrarCartoes(dados.cartoes, filtro, hoje) : []),
    [dados, filtro, hoje],
  );
  const totalPorLista = useMemo(() => {
    const t: Record<string, number> = {};
    for (const c of dados?.cartoes ?? []) t[c.lista_id] = (t[c.lista_id] ?? 0) + 1;
    return t;
  }, [dados]);

  if (dados === undefined)
    return (
      <Moldura>
        <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
          Carregando…
        </p>
      </Moldura>
    );
  if (!dados)
    return (
      <Moldura>
        <div className="obra-card relative z-10 -mt-7 space-y-3 p-5 text-center">
          <p className="font-bold text-obra-grafite">{erro || "Quadro não encontrado."}</p>
          <Link to="/projetos" className="obra-btn-claro w-full">
            Voltar aos quadros
          </Link>
        </div>
      </Moldura>
    );

  const { quadro, listas, cartoes } = dados;
  const listaPorId = new Map(listas.map((l) => [l.id, l]));
  const atualizarLocal = (id: string, campos: Partial<Cartao>) =>
    setDados((d) =>
      d ? { ...d, cartoes: d.cartoes.map((c) => (c.id === id ? { ...c, ...campos } : c)) } : d,
    );

  // grava a nova posição: média entre os vizinhos visíveis na lista de destino
  const mover = async (cartaoId: string, listaId: string, ids: string[]) => {
    const c = cartoes.find((x) => x.id === cartaoId);
    if (!c) return;
    const ordens = ids
      .filter((x) => x !== cartaoId)
      .map((x) => cartoes.find((y) => y.id === x)?.ordem ?? 0);
    const { ordem, rebalancear } = ordemNaPosicao(ordens, ids.indexOf(cartaoId));
    atualizarLocal(cartaoId, {
      lista_id: listaId,
      ordem,
      concluido_em: conclusaoAoMover(c.concluido_em, !!listaPorId.get(listaId)?.conclusao),
    });
    try {
      const r = await moverCartao(cartaoId, listaId, ordem);
      atualizarLocal(cartaoId, { concluido_em: r.concluido_em, ordem: r.ordem });
      if (rebalancear) {
        await rebalancearLista(listaId);
        await recarregar();
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover o cartão.");
      await recarregar();
    }
  };

  const reordenarListas = async (ids: string[], movida: string) => {
    const ordens = ids.filter((x) => x !== movida).map((x) => listaPorId.get(x)?.ordem ?? 0);
    const { ordem, rebalancear } = ordemNaPosicao(ordens, ids.indexOf(movida));
    setDados((d) =>
      d ? { ...d, listas: d.listas.map((l) => (l.id === movida ? { ...l, ordem } : l)) } : d,
    );
    try {
      if (rebalancear)
        await Promise.all(ids.map((id, i) => atualizarLista(id, { ordem: (i + 1) * PASSO_ORDEM })));
      else await atualizarLista(movida, { ordem });
      if (rebalancear) await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mover a lista.");
      await recarregar();
    }
  };

  const acoes: AcoesKanban<Cartao, Lista> = {
    onMover: (id, lista, ids) => void mover(id, lista, ids),
    onReordenarListas: (ids, movida) => void reordenarListas(ids, movida),
    onAbrir: (c) => void navigate({ search: (s) => ({ ...s, cartao: c.id }) }),
    onAdicionar: async (listaId, titulo) => {
      const naLista = cartoes.filter((c) => c.lista_id === listaId);
      const ordem = naLista.length
        ? Math.max(...naLista.map((c) => c.ordem)) + PASSO_ORDEM
        : PASSO_ORDEM;
      const novo = await criarCartao({
        empreendimento_id: quadro.empreendimento_id,
        quadro_id: quadro.id,
        lista_id: listaId,
        titulo,
        ordem,
        tipo: quadro.modelo === "compatibilizacao" ? "apontamento" : "tarefa",
        criado_por: perfil.id,
      });
      setDados((d) => (d ? { ...d, cartoes: [...d.cartoes, novo] } : d));
    },
    onSalvarLista: async (l, campos) => {
      await atualizarLista(l.id, campos);
      await recarregar();
    },
    onApagarLista: async (l) => {
      await apagarLista(l.id);
      await recarregar();
    },
    onNovaLista: async (nome) => {
      const ordem = listas.length
        ? Math.max(...listas.map((l) => l.ordem)) + PASSO_ORDEM
        : PASSO_ORDEM;
      const l = await criarLista({
        empreendimento_id: quadro.empreendimento_id,
        quadro_id: quadro.id,
        nome,
        ordem,
      });
      setDados((d) => (d ? { ...d, listas: [...d.listas, l] } : d));
    },
  };

  const selecionado = cartaoAberto ? cartoes.find((c) => c.id === cartaoAberto) : undefined;
  const fechar = () => void navigate({ search: (s) => ({ ...s, cartao: undefined }) });
  const abrir = (c: Cartao) => acoes.onAbrir(c);

  return (
    <Moldura>
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/projetos" className="obra-icone-btn" aria-label="Voltar aos quadros">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-extrabold text-obra-grafite">{quadro.nome}</h2>
            {quadro.descricao && (
              <p className="truncate text-sm text-obra-suave">{quadro.descricao}</p>
            )}
          </div>
          <Link
            to="/projetos"
            search={{ aba: "disciplinas" }}
            className="obra-btn-claro min-h-11 px-3 text-sm"
          >
            <Users className="h-4 w-4" aria-hidden /> Disciplinas
          </Link>
          <Link
            to="/projetos"
            search={{ aba: "revisoes" }}
            className="obra-btn-claro min-h-11 px-3 text-sm"
          >
            <FileStack className="h-4 w-4" aria-hidden /> Revisões
          </Link>
        </div>
        <Pilulas
          label="Visualização"
          opcoes={[
            { v: "kanban" as const, l: "Kanban" },
            { v: "lista" as const, l: "Lista" },
            { v: "disciplina" as const, l: "Por disciplina" },
          ]}
          valor={visao}
          onChange={(v) =>
            void navigate({ search: (s) => ({ ...s, visao: v === "kanban" ? undefined : v }) })
          }
        />
        <FiltrosCartoes
          valor={filtro}
          onChange={setFiltro}
          disciplinas={disciplinas}
          pessoas={pessoas}
          etiquetas={etiquetasEmUso(cartoes)}
        />
        {visiveis.length !== cartoes.length && (
          <p className="text-xs text-obra-suave" role="status">
            Mostrando {visiveis.length} de {cartoes.length} cartões.
          </p>
        )}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro mt-3">
          {erro}{" "}
          <button type="button" className="underline" onClick={() => setErro("")}>
            Fechar
          </button>
        </p>
      )}
      <div className="mt-4">
        {visao === "kanban" && (
          <QuadroKanban
            listas={listas}
            cartoes={visiveis}
            totalPorLista={totalPorLista}
            renderCartao={(c) => <CartaoFace c={c} ctx={ctx} />}
            podeGerenciar={podeGerenciar}
            acoes={acoes}
          />
        )}
        {visao === "lista" && <Tabela cartoes={visiveis} listas={listas} ctx={ctx} abrir={abrir} />}
        {visao === "disciplina" && (
          <PorDisciplina
            cartoes={visiveis}
            disciplinas={disciplinas}
            listas={listas}
            ctx={ctx}
            abrir={abrir}
          />
        )}
      </div>
      {selecionado && (
        <DetalheCartao
          key={selecionado.id}
          cartao={selecionado}
          listas={listas}
          disciplinas={disciplinas}
          pessoas={pessoas}
          podeGerenciar={podeGerenciar}
          onFechar={fechar}
          onMudou={(c) => atualizarLocal(c.id, c)}
          onMover={(id, listaId) => {
            const ids = [
              ...cartoes
                .filter((x) => x.lista_id === listaId && x.id !== id)
                .sort(porOrdem)
                .map((x) => x.id),
              id,
            ];
            void mover(id, listaId, ids);
          }}
          onApagado={(id) => {
            setDados((d) => (d ? { ...d, cartoes: d.cartoes.filter((c) => c.id !== id) } : d));
            fechar();
          }}
        />
      )}
    </Moldura>
  );
}

const Moldura = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto w-full max-w-[100rem] px-4 pb-6">{children}</main>
);

function Tabela({
  cartoes,
  listas,
  ctx,
  abrir,
}: {
  cartoes: Cartao[];
  listas: Lista[];
  ctx: Contexto;
  abrir: (c: Cartao) => void;
}) {
  const ordemLista = new Map([...listas].sort(porOrdem).map((l, i) => [l.id, i]));
  const linhas = [...cartoes].sort(
    (a, b) =>
      (ordemLista.get(a.lista_id) ?? 0) - (ordemLista.get(b.lista_id) ?? 0) || a.ordem - b.ordem,
  );
  if (!linhas.length)
    return <p className="obra-card p-5 text-center text-obra-suave">Nenhum cartão.</p>;
  return (
    <div className="obra-card overflow-x-auto">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead className="border-b border-obra-borda text-xs uppercase text-obra-suave">
          <tr>
            <th className="p-3">Cartão</th>
            <th className="p-3">Lista</th>
            <th className="p-3">Tipo</th>
            <th className="p-3">Prioridade</th>
            <th className="p-3">Disciplina</th>
            <th className="p-3">Responsável</th>
            <th className="p-3">Prazo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((c) => (
            <tr key={c.id} className="border-b border-obra-borda last:border-0">
              <td className="p-0">
                <button
                  type="button"
                  className="block min-h-11 w-full p-3 text-left font-bold text-obra-grafite hover:text-obra-laranja-texto"
                  onClick={() => abrir(c)}
                >
                  {c.titulo}
                </button>
              </td>
              <td className="p-3 text-obra-suave">
                {listas.find((l) => l.id === c.lista_id)?.nome}
              </td>
              <td className="p-3">{rotuloTipo(c.tipo)}</td>
              <td className="p-3">{rotuloPrioridade(c.prioridade)}</td>
              <td className="p-3">
                {c.disciplina_id ? (ctx.disciplinas.get(c.disciplina_id)?.nome ?? "—") : "—"}
              </td>
              <td className="p-3">
                {c.responsavel_id ? (ctx.pessoas.get(c.responsavel_id) ?? "—") : "—"}
              </td>
              <td className="p-3">{c.prazo ? <SeloPrazo c={c} hoje={ctx.hoje} /> : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PorDisciplina({
  cartoes,
  disciplinas,
  listas,
  ctx,
  abrir,
}: {
  cartoes: Cartao[];
  disciplinas: DisciplinaRow[];
  listas: Lista[];
  ctx: Contexto;
  abrir: (c: Cartao) => void;
}) {
  const grupos = agruparPorDisciplina(cartoes, disciplinas);
  if (!grupos.length)
    return <p className="obra-card p-5 text-center text-obra-suave">Nenhum cartão.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {grupos.map((g) => (
        <section key={g.disciplina?.id ?? "sem"} className="rounded-2xl bg-obra-fundo p-3">
          <h3 className="mb-2 flex items-center gap-2 font-extrabold text-obra-grafite">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: g.disciplina?.cor ?? "#94a3b8" }}
              aria-hidden
            />
            {g.disciplina?.nome ?? "Sem disciplina"}
            <span className="text-sm font-bold text-obra-suave">{g.cartoes.length}</span>
          </h3>
          <ul className="space-y-2">
            {g.cartoes.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="block w-full rounded-xl border border-obra-borda bg-obra-card p-3 text-left hover:border-obra-laranja"
                  onClick={() => abrir(c)}
                >
                  <p className="mb-1 text-[11px] font-bold uppercase text-obra-suave">
                    {listas.find((l) => l.id === c.lista_id)?.nome}
                  </p>
                  <CartaoFace c={c} ctx={ctx} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
