// Gestão de Projetos: quadros do empreendimento e indicadores (abertos, atrasados, lead/cycle time,
// abertos por disciplina e apontamentos abertos × resolvidos por semana).
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Archive, ChevronRight, FileStack, Plus, SquareKanban, Users } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import { dataCurta, hojeLocal } from "@/lib/last-planner";
import {
  abertosPorDisciplina,
  apontamentosPorSemana,
  MODELOS_QUADRO,
  resumo,
  temposDeResolucao,
  type ModeloQuadro,
} from "@/lib/projetos";
import {
  atualizarQuadro,
  criarQuadro,
  historicoDoEmpreendimento,
  listarCartoesDoEmpreendimento,
  listarDisciplinas,
  listarQuadros,
  type DisciplinaRow,
  type Quadro,
} from "@/lib/projetos-store";

export const Route = createFileRoute("/projetos/")({
  head: () => ({
    meta: [
      { title: "Gestão de Projetos — CheckObra" },
      {
        name: "description",
        content: "Quadros Kanban de projetos, apontamentos de compatibilização e revisões.",
      },
    ],
  }),
  component: () => (
    <Pagina>
      <ComEmpreendimento>{(emp) => <TelaProjetos key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  ),
});

type Cartoes = Awaited<ReturnType<typeof listarCartoesDoEmpreendimento>>;

function TelaProjetos({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const podeGerenciar = gerencia(perfil.papel);
  const [quadros, setQuadros] = useState<Quadro[] | null>(null);
  const [cartoes, setCartoes] = useState<Cartoes>([]);
  const [disciplinas, setDisciplinas] = useState<DisciplinaRow[]>([]);
  const [tempos, setTempos] = useState<ReturnType<typeof temposDeResolucao> | null>(null);
  const [erro, setErro] = useState("");
  const [verArquivados, setVerArquivados] = useState(false);

  const carregar = () =>
    Promise.all([
      listarQuadros(emp.id),
      listarCartoesDoEmpreendimento(emp.id),
      listarDisciplinas(emp.id),
      historicoDoEmpreendimento(emp.id),
    ])
      .then(([q, c, d, h]) => {
        setQuadros(q);
        setCartoes(c);
        setDisciplinas(d);
        setTempos(temposDeResolucao(c, h));
      })
      .catch(() => setErro("Não foi possível carregar os projetos. Verifique a internet."));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);

  const hoje = hojeLocal();
  const r = resumo(cartoes, hoje);
  const porDisciplina = abertosPorDisciplina(cartoes, disciplinas);
  const semanas = apontamentosPorSemana(cartoes, hoje, 8);
  const ativos = (quadros ?? []).filter((q) => !q.arquivado);
  const arquivados = (quadros ?? []).filter((q) => q.arquivado);
  const porQuadro = (id: string) =>
    resumo(
      cartoes.filter((c) => c.quadro_id === id),
      hoje,
    );

  return (
    <div className="relative z-10 -mt-7 space-y-4">
      {podeGerenciar && <NovoQuadro empreendimentoId={emp.id} />}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      <section className="obra-card space-y-4 p-4" aria-label="Indicadores">
        <h2 className="font-extrabold text-obra-grafite">Resumo · {emp.nome}</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Numero rotulo="Abertos" valor={String(r.abertos)} />
          <Numero rotulo="Atrasados" valor={String(r.atrasados)} alerta={r.atrasados > 0} />
          <Numero
            rotulo="Lead time médio"
            valor={tempos?.leadTimeDias != null ? `${fmt(tempos.leadTimeDias)} d` : "—"}
            dica="Da criação à conclusão"
          />
          <Numero
            rotulo="Cycle time médio"
            valor={tempos?.cycleTimeDias != null ? `${fmt(tempos.cycleTimeDias)} d` : "—"}
            dica="Do início do trabalho (1ª movimentação) à conclusão"
          />
        </dl>
        <GraficoDisciplinas linhas={porDisciplina} />
        <GraficoSemanas semanas={semanas} />
        <div className="flex flex-wrap gap-2">
          <Link to="/projetos/disciplinas" className="obra-btn-claro min-h-11 px-3 text-sm">
            <Users className="h-4 w-4" aria-hidden /> Disciplinas e projetistas
          </Link>
          <Link to="/projetos/revisoes" className="obra-btn-claro min-h-11 px-3 text-sm">
            <FileStack className="h-4 w-4" aria-hidden /> Revisões de projeto
          </Link>
        </div>
      </section>

      <section className="space-y-2" aria-label="Quadros">
        <h2 className="px-1 font-extrabold text-obra-grafite">Quadros</h2>
        {quadros === null && !erro && (
          <p role="status" className="obra-card p-5 text-center text-obra-suave">
            Carregando…
          </p>
        )}
        {quadros && ativos.length === 0 && (
          <div className="obra-card px-6 py-8 text-center">
            <SquareKanban className="mx-auto mb-2 h-8 w-8 text-obra-laranja-texto" aria-hidden />
            <p className="font-extrabold text-obra-grafite">Nenhum quadro ainda</p>
            <p className="mt-1 text-sm text-obra-suave">
              {podeGerenciar
                ? "Crie o primeiro quadro: as listas e as disciplinas padrão são criadas junto."
                : "Peça ao engenheiro ou ao admin para criar um quadro."}
            </p>
          </div>
        )}
        <ul className="grid gap-3 sm:grid-cols-2">
          {ativos.map((q) => (
            <CardQuadro key={q.id} q={q} r={porQuadro(q.id)} />
          ))}
        </ul>
        {arquivados.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 px-1 text-sm font-bold text-obra-suave"
              aria-expanded={verArquivados}
              onClick={() => setVerArquivados(!verArquivados)}
            >
              <Archive className="h-4 w-4" aria-hidden /> Arquivados ({arquivados.length})
            </button>
            {verArquivados && (
              <ul className="grid gap-3 opacity-70 sm:grid-cols-2">
                {arquivados.map((q) => (
                  <CardQuadro
                    key={q.id}
                    q={q}
                    r={porQuadro(q.id)}
                    onDesarquivar={
                      podeGerenciar
                        ? () => void atualizarQuadro(q.id, { arquivado: false }).then(carregar)
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        )}
        {podeGerenciar && ativos.length > 0 && (
          <ArquivarQuadro quadros={ativos} onArquivado={() => void carregar()} />
        )}
      </section>
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function Numero({
  rotulo,
  valor,
  alerta,
  dica,
}: {
  rotulo: string;
  valor: string;
  alerta?: boolean;
  dica?: string;
}) {
  return (
    <div className="rounded-xl bg-obra-fundo p-3" title={dica}>
      <dt className="text-xs font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-2xl font-extrabold tabular-nums ${alerta ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function CardQuadro({
  q,
  r,
  onDesarquivar,
}: {
  q: Quadro;
  r: ReturnType<typeof resumo>;
  onDesarquivar?: (() => void) | undefined;
}) {
  return (
    <li className="obra-card">
      <Link
        to="/projetos/$quadroId"
        params={{ quadroId: q.id }}
        className="flex min-h-20 items-center gap-3 p-4"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
          <SquareKanban className="h-6 w-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-extrabold text-obra-grafite">{q.nome}</span>
          <span className="block truncate text-sm text-obra-suave">
            {r.abertos} abertos
            {r.atrasados > 0 && (
              <span className="font-bold text-obra-nc"> · {r.atrasados} atrasados</span>
            )}
            {" · "}
            {MODELOS_QUADRO.find((m) => m.v === q.modelo)?.l}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
      </Link>
      {onDesarquivar && (
        <button
          type="button"
          className="mx-4 mb-3 min-h-11 text-sm font-bold text-obra-laranja-texto"
          onClick={onDesarquivar}
        >
          Desarquivar
        </button>
      )}
    </li>
  );
}

function NovoQuadro({ empreendimentoId }: { empreendimentoId: string }) {
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [modelo, setModelo] = useState<ModeloQuadro>("padrao");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const criar = async () => {
    if (!nome.trim()) return setErro("Dê um nome ao quadro.");
    setSalvando(true);
    setErro("");
    try {
      const id = await criarQuadro(empreendimentoId, nome, descricao, modelo);
      void navigate({ to: "/projetos/$quadroId", params: { quadroId: id } });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o quadro.");
      setSalvando(false);
    }
  };
  if (!aberto)
    return (
      <button type="button" className="obra-btn w-full shadow-obra" onClick={() => setAberto(true)}>
        <Plus className="h-5 w-5" aria-hidden /> Novo quadro
      </button>
    );
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Novo quadro">
      <h2 className="font-extrabold text-obra-grafite">Novo quadro</h2>
      <label className="obra-label">
        Nome
        <input
          className="obra-input mt-1"
          value={nome}
          maxLength={120}
          placeholder="Ex.: Projetos executivos"
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <label className="obra-label">
        Descrição (opcional)
        <input
          className="obra-input mt-1"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </label>
      <fieldset className="space-y-2">
        <legend className="obra-label">Modelo</legend>
        {MODELOS_QUADRO.map((m) => (
          <label
            key={m.v}
            className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${
              modelo === m.v ? "border-obra-laranja bg-obra-bege" : "border-obra-borda"
            }`}
          >
            <input
              type="radio"
              name="modelo"
              className="mt-1 h-5 w-5"
              checked={modelo === m.v}
              onChange={() => setModelo(m.v)}
            />
            <span>
              <span className="block font-bold text-obra-grafite">{m.l}</span>
              <span className="block text-xs text-obra-suave">{m.listas.join(" → ")}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn flex-1"
          disabled={salvando}
          onClick={() => void criar()}
        >
          {salvando ? "Criando…" : "Criar quadro"}
        </button>
        <button type="button" className="obra-btn-claro px-4" onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

function ArquivarQuadro({ quadros, onArquivado }: { quadros: Quadro[]; onArquivado: () => void }) {
  const [id, setId] = useState("");
  return (
    <div className="flex gap-2 pt-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Quadro para arquivar</span>
        <select className="field w-full text-sm" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Arquivar um quadro…</option>
          {quadros.map((q) => (
            <option key={q.id} value={q.id}>
              {q.nome}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="obra-btn-claro min-h-11 px-3 text-sm"
        disabled={!id}
        onClick={() =>
          void atualizarQuadro(id, { arquivado: true }).then(() => {
            setId("");
            onArquivado();
          })
        }
      >
        <Archive className="h-4 w-4" aria-hidden /> Arquivar
      </button>
    </div>
  );
}

// Abertos por disciplina: barras horizontais na cor da disciplina, valor ao lado.
function GraficoDisciplinas({ linhas }: { linhas: ReturnType<typeof abertosPorDisciplina> }) {
  if (!linhas.length) return null;
  const max = Math.max(...linhas.map((l) => l.abertos));
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-bold text-obra-grafite">
        Cartões abertos por disciplina
      </figcaption>
      <ul className="space-y-1.5">
        {linhas.map((l) => (
          <li key={l.id ?? "sem"} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2">
            <span className="truncate text-xs text-obra-suave">{l.nome}</span>
            <span className="h-3 rounded bg-obra-fundo" title={`${l.nome}: ${l.abertos} abertos`}>
              <span
                className="block h-full rounded"
                style={{ width: `${(l.abertos / max) * 100}%`, backgroundColor: l.cor }}
              />
            </span>
            <span className="text-right text-xs font-bold tabular-nums text-obra-grafite">
              {l.abertos}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

// Apontamentos abertos × resolvidos por semana (8 semanas): barras pareadas com legenda.
function GraficoSemanas({ semanas }: { semanas: ReturnType<typeof apontamentosPorSemana> }) {
  if (!semanas.some((s) => s.abertos || s.resolvidos)) return null;
  const max = Math.max(1, ...semanas.flatMap((s) => [s.abertos, s.resolvidos]));
  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-center gap-3 text-sm font-bold text-obra-grafite">
        Apontamentos por semana
        <span className="flex items-center gap-1 text-xs font-semibold text-obra-suave">
          <span className="h-2.5 w-2.5 rounded-sm bg-obra-laranja" aria-hidden /> Abertos
        </span>
        <span className="flex items-center gap-1 text-xs font-semibold text-obra-suave">
          <span className="h-2.5 w-2.5 rounded-sm bg-obra-grafite" aria-hidden /> Resolvidos
        </span>
      </figcaption>
      <div
        className="flex h-28 items-end gap-2"
        role="img"
        aria-label="Apontamentos abertos e resolvidos nas últimas 8 semanas"
      >
        {semanas.map((s) => (
          <div
            key={s.semana}
            className="flex h-full flex-1 flex-col justify-end"
            title={`Semana de ${dataCurta(s.semana)}: ${s.abertos} abertos, ${s.resolvidos} resolvidos`}
          >
            <div className="flex flex-1 items-end justify-center gap-0.5">
              <span
                className="w-1/2 max-w-3 rounded-t bg-obra-laranja"
                style={{ height: `${(s.abertos / max) * 100}%` }}
              />
              <span
                className="w-1/2 max-w-3 rounded-t bg-obra-grafite"
                style={{ height: `${(s.resolvidos / max) * 100}%` }}
              />
            </div>
            <span className="mt-1 text-center text-[10px] text-obra-suave">
              {dataCurta(s.semana)}
            </span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Apontamentos por semana</caption>
        <thead>
          <tr>
            <th>Semana</th>
            <th>Abertos</th>
            <th>Resolvidos</th>
          </tr>
        </thead>
        <tbody>
          {semanas.map((s) => (
            <tr key={s.semana}>
              <td>{dataCurta(s.semana)}</td>
              <td>{s.abertos}</td>
              <td>{s.resolvidos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
