// Barra de filtros do quadro: busca sempre visível; os demais filtros abrem num painel (no celular)
// ou ficam em linha (no computador).
import { useState } from "react";
import { Filter, Search, X } from "lucide-react";
import { filtroAtivo, PRIORIDADES, TIPOS, type FiltroCartoes, type Pessoa } from "@/lib/projetos";

const PRAZOS = [
  { v: "atrasado", l: "Atrasados" },
  { v: "hoje", l: "Vencem hoje" },
  { v: "semana", l: "Próximos 7 dias" },
  { v: "sem_prazo", l: "Sem prazo" },
] as const;

export function FiltrosCartoes({
  valor,
  onChange,
  disciplinas,
  pessoas,
  etiquetas,
}: {
  valor: FiltroCartoes;
  onChange: (f: FiltroCartoes) => void;
  disciplinas: { id: string; nome: string }[];
  pessoas: Pessoa[];
  etiquetas: string[];
}) {
  const [aberto, setAberto] = useState(false);
  const set = (k: keyof FiltroCartoes, v: string) => onChange({ ...valor, [k]: v || undefined });
  const ativos = [
    valor.disciplina,
    valor.responsavel,
    valor.etiqueta,
    valor.prioridade,
    valor.tipo,
    valor.prazo,
  ].filter(Boolean).length;
  const sel = (
    k: keyof FiltroCartoes,
    rotulo: string,
    opcoes: { v: string; l: string }[],
    todos: string,
  ) => (
    <label className="block min-w-0">
      <span className="sr-only">{rotulo}</span>
      <select
        aria-label={rotulo}
        className="field w-full text-sm font-semibold"
        value={(valor[k] as string | undefined) ?? ""}
        onChange={(e) => set(k, e.target.value)}
      >
        <option value="">{todos}</option>
        {opcoes.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Buscar cartão</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
            aria-hidden
          />
          <input
            className="field w-full pl-9 text-sm"
            placeholder="Buscar no título, descrição ou etiqueta"
            value={valor.q ?? ""}
            onChange={(e) => set("q", e.target.value)}
          />
        </label>
        <button
          type="button"
          className={`flex min-h-12 shrink-0 items-center gap-1 rounded-xl border px-3 text-sm font-bold lg:hidden ${
            ativos
              ? "border-obra-laranja bg-obra-bege text-obra-grafite"
              : "border-obra-borda bg-obra-card text-obra-suave"
          }`}
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        >
          <Filter className="h-4 w-4" aria-hidden /> Filtros{ativos ? ` (${ativos})` : ""}
        </button>
        {filtroAtivo(valor) && (
          <button
            type="button"
            className="flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-bold text-obra-suave"
            onClick={() => onChange({})}
          >
            <X className="h-4 w-4" aria-hidden /> Limpar
          </button>
        )}
      </div>
      <div className={`${aberto ? "grid" : "hidden"} grid-cols-2 gap-2 lg:grid lg:grid-cols-6`}>
        {sel(
          "disciplina",
          "Disciplina",
          [...disciplinas.map((d) => ({ v: d.id, l: d.nome })), { v: "sem", l: "Sem disciplina" }],
          "Todas as disciplinas",
        )}
        {sel(
          "responsavel",
          "Responsável",
          [...pessoas.map((p) => ({ v: p.id, l: p.nome })), { v: "sem", l: "Sem responsável" }],
          "Todos os responsáveis",
        )}
        {sel(
          "etiqueta",
          "Etiqueta",
          etiquetas.map((e) => ({ v: e, l: e })),
          "Todas as etiquetas",
        )}
        {sel("prioridade", "Prioridade", PRIORIDADES, "Todas as prioridades")}
        {sel("tipo", "Tipo", TIPOS, "Todos os tipos")}
        {sel("prazo", "Prazo", [...PRAZOS], "Qualquer prazo")}
      </div>
    </div>
  );
}
