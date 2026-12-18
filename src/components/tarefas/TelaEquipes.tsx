// Aba Equipes: cadastro de equipes (nome, cor, líder, membros), carga de trabalho por pessoa
// (tarefas abertas, atrasadas e da semana) e redistribuição (passar tarefas para outra pessoa).
import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { cargaPorPessoa, porUrgencia, textoPrazo } from "@/lib/tarefas";
import {
  apagarEquipe,
  atualizarEquipe,
  criarEquipe,
  definirMembros,
  reatribuir,
  tarefasAbertasEmpresa,
  type Equipe,
  type Pessoa,
  type TarefaRow,
} from "@/lib/tarefas-store";
import type { CtxTarefas } from "./comum";

const SUGESTOES = [
  "Engenharia",
  "Administrativo",
  "Suprimentos",
  "Segurança",
  "Qualidade",
  "Diretoria",
];
const CORES = [
  "#173D32",
  "#702B32",
  "#B69A58",
  "#2563eb",
  "#0891b2",
  "#7c3aed",
  "#ea580c",
  "#475569",
];

export function TelaEquipes({
  equipes,
  pessoas,
  ctx,
  onMudou,
}: {
  equipes: Equipe[];
  pessoas: Pessoa[];
  ctx: CtxTarefas;
  onMudou: () => Promise<void>;
}) {
  const perfil = usePerfil();
  const gestor = gerencia(perfil.papel);
  const [editando, setEditando] = useState<Equipe | "nova" | null>(null);
  const [abertas, setAbertas] = useState<TarefaRow[] | null>(null);
  const [filtroEquipe, setFiltroEquipe] = useState("");
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    tarefasAbertasEmpresa()
      .then(setAbertas)
      .catch(() => setAbertas([]));
  }, [versao]);

  const membrosDoFiltro = useMemo(
    () =>
      filtroEquipe
        ? (equipes.find((e) => e.id === filtroEquipe)?.membros ?? [])
        : pessoas.map((p) => p.id),
    [filtroEquipe, equipes, pessoas],
  );
  const carga = useMemo(
    () =>
      cargaPorPessoa(
        (abertas ?? []).map((t) => ({ ...t, etiquetas: t.etiquetas ?? [] })),
        membrosDoFiltro,
        ctx.agora,
      ).filter((c) => c.abertas > 0 || filtroEquipe),
    [abertas, membrosDoFiltro, ctx.agora, filtroEquipe],
  );

  return (
    <div className="space-y-4">
      <section className="space-y-2" aria-label="Equipes">
        <div className="flex items-center gap-2 px-1">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Equipes</h2>
          {gestor && (
            <button
              type="button"
              className="obra-btn min-h-11 px-3 text-sm"
              onClick={() => setEditando("nova")}
            >
              <Plus className="h-4 w-4" aria-hidden /> Equipe
            </button>
          )}
        </div>
        {editando && (
          <FormEquipe
            equipe={editando === "nova" ? null : editando}
            pessoas={pessoas}
            gestor={gestor}
            onCancelar={() => setEditando(null)}
            onSalvo={async () => {
              setEditando(null);
              await onMudou();
            }}
          />
        )}
        {!equipes.length && !editando && (
          <p className="obra-card p-4 text-center text-sm text-obra-suave">
            Nenhuma equipe ainda.{" "}
            {gestor
              ? "Crie as equipes (ex.: Engenharia, Suprimentos) para dividir as tarefas."
              : ""}
          </p>
        )}
        <ul className="grid gap-2 sm:grid-cols-2">
          {equipes.map((e) => {
            const lider = pessoas.find((p) => p.id === e.lider_id)?.nome;
            const pode = gestor || e.lider_id === perfil.id;
            return (
              <li key={e.id} className={`obra-card space-y-1 p-3 ${e.ativo ? "" : "opacity-60"}`}>
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 shrink-0" style={{ color: e.cor }} aria-hidden />
                  <span className="min-w-0 flex-1 break-words font-extrabold text-obra-grafite">
                    {e.nome}
                    {!e.ativo && " (inativa)"}
                  </span>
                  {pode && (
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label={`Editar ${e.nome}`}
                      onClick={() => setEditando(e)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <p className="text-xs text-obra-suave">
                  {lider ? `Líder: ${lider} · ` : ""}
                  {e.membros.length} {e.membros.length === 1 ? "membro" : "membros"}
                </p>
                <p className="break-words text-xs text-obra-grafite">
                  {e.membros
                    .map((m) => pessoas.find((p) => p.id === m)?.nome)
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="obra-card space-y-3 p-3" aria-label="Carga de trabalho">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Carga de trabalho</h2>
          <select
            className="obra-input w-auto"
            aria-label="Equipe"
            value={filtroEquipe}
            onChange={(e) => setFiltroEquipe(e.target.value)}
          >
            <option value="">Todas as pessoas</option>
            {equipes.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </div>
        {abertas === null ? (
          <p className="text-sm text-obra-suave">Carregando…</p>
        ) : !carga.length ? (
          <p className="text-sm text-obra-suave">Ninguém com tarefa aberta.</p>
        ) : (
          <ul className="divide-y divide-obra-borda">
            {carga.map((c) => {
              const nome = pessoas.find((p) => p.id === c.pessoa)?.nome ?? "—";
              const max = Math.max(...carga.map((x) => x.abertas), 1);
              return (
                <li key={c.pessoa} className="space-y-1 py-2">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-bold text-obra-grafite">
                      {nome}
                    </span>
                    <span className="text-obra-suave">{c.abertas} abertas</span>
                    {c.atrasadas > 0 && (
                      <span className="rounded-md bg-obra-nc-fundo px-1.5 text-xs font-bold text-obra-nc">
                        {c.atrasadas} atrasadas
                      </span>
                    )}
                    {c.semana > 0 && (
                      <span className="rounded-md bg-obra-alerta-fundo px-1.5 text-xs font-bold text-obra-alerta">
                        {c.semana} na semana
                      </span>
                    )}
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
                    <div
                      className="h-full bg-obra-marca"
                      style={{ width: `${(c.abertas / max) * 100}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {gestor && abertas && (
        <Redistribuir
          abertas={abertas}
          pessoas={pessoas}
          ctx={ctx}
          onFeito={(m) => {
            setErro(m);
            setVersao((v) => v + 1);
          }}
        />
      )}
      {erro && (
        <p role="status" className="obra-aviso">
          {erro}
        </p>
      )}
    </div>
  );
}

function FormEquipe({
  equipe,
  pessoas,
  gestor,
  onCancelar,
  onSalvo,
}: {
  equipe: Equipe | null;
  pessoas: Pessoa[];
  gestor: boolean;
  onCancelar: () => void;
  onSalvo: () => Promise<void>;
}) {
  const [nome, setNome] = useState(equipe?.nome ?? "");
  const [cor, setCor] = useState(equipe?.cor ?? CORES[0]!);
  const [lider, setLider] = useState(equipe?.lider_id ?? "");
  const [membros, setMembros] = useState<string[]>(equipe?.membros ?? []);
  const [ativo, setAtivo] = useState(equipe?.ativo ?? true);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const salvar = async () => {
    if (!nome.trim()) return setErro("Dê um nome à equipe.");
    setOcupado(true);
    setErro("");
    try {
      let id = equipe?.id;
      if (gestor) {
        if (id)
          await atualizarEquipe(id, { nome: nome.trim(), cor, lider_id: lider || null, ativo });
        else
          id = (await criarEquipe({ nome, cor, lider_id: lider || null, empreendimento_id: null }))
            .id;
      }
      if (id) await definirMembros(id, equipe?.membros ?? [], membros);
      await onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
      setOcupado(false);
    }
  };

  return (
    <div className="obra-card space-y-3 p-3">
      <h3 className="font-extrabold text-obra-grafite">
        {equipe ? `Editar ${equipe.nome}` : "Nova equipe"}
      </h3>
      {gestor && (
        <>
          <label className="obra-label">
            Nome
            <input
              className="obra-input mt-1"
              value={nome}
              maxLength={80}
              list="sugestoes-equipe"
              onChange={(e) => setNome(e.target.value)}
            />
            <datalist id="sugestoes-equipe">
              {SUGESTOES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={cor === c}
                aria-label={`Cor ${c}`}
                className={`h-9 w-9 rounded-full ${cor === c ? "ring-4 ring-obra-acao ring-offset-2" : ""}`}
                style={{ backgroundColor: c }}
                onClick={() => setCor(c)}
              />
            ))}
          </div>
          <label className="obra-label">
            Líder
            <select
              className="obra-input mt-1"
              value={lider}
              onChange={(e) => setLider(e.target.value)}
            >
              <option value="">Sem líder</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <fieldset>
        <legend className="obra-label">Membros</legend>
        <div className="mt-1 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
          {pessoas.map((p) => {
            const on = membros.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                className={`min-h-9 rounded-full border px-3 text-xs font-bold ${
                  on
                    ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                    : "border-obra-borda text-obra-suave"
                }`}
                onClick={() =>
                  setMembros(on ? membros.filter((x) => x !== p.id) : [...membros, p.id])
                }
              >
                {p.nome}
              </button>
            );
          })}
        </div>
      </fieldset>
      {gestor && equipe && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={ativo}
            onChange={(e) => setAtivo(e.target.checked)}
          />
          Equipe ativa
        </label>
      )}
      {erro && <p className="text-sm font-bold text-obra-nc">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn min-h-11 px-4"
          disabled={ocupado}
          onClick={() => void salvar()}
        >
          {ocupado ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" className="obra-btn-claro min-h-11 px-4" onClick={onCancelar}>
          Cancelar
        </button>
        {gestor && equipe && (
          <button
            type="button"
            className="obra-btn-claro ml-auto min-h-11 px-3 text-obra-nc"
            onClick={() => {
              if (
                !window.confirm(`Excluir a equipe ${equipe.nome}? O quadro dela é apagado junto.`)
              )
                return;
              void apagarEquipe(equipe.id)
                .then(onSalvo)
                .catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível excluir."),
                );
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Excluir
          </button>
        )}
      </div>
    </div>
  );
}

function Redistribuir({
  abertas,
  pessoas,
  ctx,
  onFeito,
}: {
  abertas: TarefaRow[];
  pessoas: Pessoa[];
  ctx: CtxTarefas;
  onFeito: (mensagem: string) => void;
}) {
  const [de, setDe] = useState("");
  const [para, setPara] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const daPessoa = abertas
    .filter((t) => t.responsavel_id === de)
    .map((t) => ({ ...t, etiquetas: t.etiquetas ?? [] }))
    .sort(porUrgencia);
  const passar = async () => {
    try {
      const n = await reatribuir([...marcadas], para || null);
      setMarcadas(new Set());
      onFeito(
        `${n} ${n === 1 ? "tarefa passada" : "tarefas passadas"} para ${
          pessoas.find((p) => p.id === para)?.nome ?? "ninguém"
        }.`,
      );
    } catch (e) {
      onFeito(e instanceof Error ? e.message : "Não foi possível passar as tarefas.");
    }
  };
  return (
    <section className="obra-card space-y-3 p-3" aria-label="Redistribuir tarefas">
      <h2 className="font-extrabold text-obra-grafite">Redistribuir</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="obra-label">
          Tarefas de
          <select
            className="obra-input mt-1"
            value={de}
            onChange={(e) => {
              setDe(e.target.value);
              setMarcadas(new Set());
            }}
          >
            <option value="">Escolha a pessoa</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Passar para
          <select
            className="obra-input mt-1"
            value={para}
            onChange={(e) => setPara(e.target.value)}
          >
            <option value="">Ninguém (fica sem responsável)</option>
            {pessoas
              .filter((p) => p.id !== de)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
          </select>
        </label>
      </div>
      {de && (
        <>
          {!daPessoa.length ? (
            <p className="text-sm text-obra-suave">Sem tarefas abertas.</p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {daPessoa.map((t) => (
                <li key={t.id}>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={marcadas.has(t.id)}
                      onChange={(e) => {
                        const n = new Set(marcadas);
                        if (e.target.checked) n.add(t.id);
                        else n.delete(t.id);
                        setMarcadas(n);
                      }}
                    />
                    <span className="min-w-0 flex-1 break-words text-obra-grafite">{t.titulo}</span>
                    <span className="text-xs text-obra-suave">{textoPrazo(t, ctx.agora)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="obra-btn min-h-11 px-4"
            disabled={!marcadas.size}
            onClick={() => void passar()}
          >
            Passar {marcadas.size || ""} {marcadas.size === 1 ? "tarefa" : "tarefas"}
          </button>
        </>
      )}
    </section>
  );
}
