import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Link2, Plus, Sparkles } from "lucide-react";
import type { No } from "@/lib/orcamento";
import {
  agruparPorSequencia,
  ATIVIDADES,
  FRENTES,
  linhasPeloSequenciamento,
  ordenarSugestoes,
  palavrasChave,
  rotuloAtividade,
  type ComposicaoEscolhida,
  type LinhaNova,
} from "@/lib/sequenciamento";
import { sugerirAtividade } from "@/lib/importar-cronograma";
import { buscarSinapi } from "@/lib/sinapi-store";
import {
  custosDasComposicoes,
  listarInsumos,
  listarItensDasComposicoes,
} from "@/lib/insumos-store";
import { reais } from "@/lib/moeda";

// Planilha agrupada por frente › atividade (ordem do sequenciamento), com "Sem atividade" e a
// sugestão para ligar cada item.
export function OrcamentoPorSequencia({
  linhas,
  editavel,
  onLigar,
}: {
  linhas: No[]; // todas as linhas da árvore
  editavel: boolean;
  onLigar: (id: string, codigo: string) => void;
}) {
  const itens = linhas.filter((n) => n.item.tipo === "item");
  const { grupos, semAtividade } = useMemo(
    () => agruparPorSequencia(itens, (n) => n.item.codigo_sequencia),
    [itens],
  );
  const [fechadas, setFechadas] = useState<Set<string>>(new Set());
  const total = (ns: No[]) => ns.reduce((s, n) => s + n.precoTotal, 0n);
  const alternar = (f: string) =>
    setFechadas((x) => {
      const n = new Set(x);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });

  return (
    <div className="space-y-3">
      {grupos.map((g) => {
        const todos = g.atividades.flatMap((a) => a.itens);
        const aberta = !fechadas.has(g.frente);
        return (
          <section key={g.frente} className="obra-card space-y-2 p-3" aria-label={g.nome}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 text-left"
              aria-expanded={aberta}
              onClick={() => alternar(g.frente)}
            >
              {aberta ? (
                <ChevronDown className="h-5 w-5 shrink-0" aria-hidden />
              ) : (
                <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
              )}
              <span className="min-w-0 flex-1 font-extrabold text-obra-grafite">{g.nome}</span>
              <span className="shrink-0 font-extrabold tabular-nums">{reais(total(todos))}</span>
            </button>
            {aberta &&
              g.atividades.map((a) => (
                <div key={a.codigo} className="space-y-1 rounded-2xl bg-obra-fundo p-2">
                  <p className="flex items-baseline justify-between gap-2 text-sm">
                    <Link
                      to="/sequenciamento/$codigo"
                      params={{ codigo: a.codigo }}
                      className="obra-link min-w-0 truncate font-bold"
                    >
                      {a.nome}
                    </Link>
                    <span className="shrink-0 font-bold tabular-nums">{reais(total(a.itens))}</span>
                  </p>
                  <ul className="space-y-0.5 text-xs text-obra-grafite">
                    {a.itens.map((n) => (
                      <li key={n.item.id} className="flex justify-between gap-2">
                        <span className="min-w-0 truncate">
                          {n.numero} {n.item.descricao}
                        </span>
                        <span className="shrink-0 tabular-nums">{reais(n.precoTotal)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </section>
        );
      })}
      {semAtividade.length > 0 && (
        <section
          className="obra-card space-y-2 border-2 border-obra-laranja p-3"
          aria-label="Sem atividade"
        >
          <p className="flex items-baseline justify-between gap-2">
            <span className="font-extrabold text-obra-grafite">
              Sem atividade ({semAtividade.length})
            </span>
            <span className="font-extrabold tabular-nums">{reais(total(semAtividade))}</span>
          </p>
          <p className="text-xs text-obra-suave">
            Ligue cada item a uma atividade para ele entrar no sequenciamento, no Planejar e na
            visão por atividade.
          </p>
          <ul className="divide-y divide-obra-borda">
            {semAtividade.map((n) => (
              <ItemSemAtividade key={n.item.id} n={n} editavel={editavel} onLigar={onLigar} />
            ))}
          </ul>
        </section>
      )}
      {grupos.length === 0 && semAtividade.length === 0 && (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">Planilha vazia.</p>
      )}
    </div>
  );
}

function ItemSemAtividade({
  n,
  editavel,
  onLigar,
}: {
  n: No;
  editavel: boolean;
  onLigar: (id: string, c: string) => void;
}) {
  const sugestao = sugerirAtividade(n.item.descricao, n.item.agrupador);
  const [escolha, setEscolha] = useState(sugestao);
  return (
    <li className="space-y-1 py-2 text-sm">
      <p className="flex justify-between gap-2">
        <span className="min-w-0">
          {n.numero} {n.item.descricao}
        </span>
        <span className="shrink-0 tabular-nums">{reais(n.precoTotal)}</span>
      </p>
      {editavel && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="field min-w-0 flex-1 text-sm"
            value={escolha}
            onChange={(e) => setEscolha(e.target.value)}
            aria-label={`Atividade de ${n.item.descricao}`}
          >
            <option value="">Escolha a atividade…</option>
            {FRENTES.map((f) => (
              <optgroup key={f.id} label={f.nome}>
                {ATIVIDADES.filter((a) => a.frente === f.id).map((a) => (
                  <option key={a.codigo} value={a.codigo}>
                    {a.codigo === sugestao ? "★ " : ""}
                    {a.nome}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={!escolha}
            onClick={() => onLigar(n.item.id, escolha)}
          >
            <Link2 className="h-4 w-4" aria-hidden /> Ligar
          </button>
        </div>
      )}
      {sugestao && <p className="text-xs text-obra-suave">Sugestão: {rotuloAtividade(sugestao)}</p>}
    </li>
  );
}

// Montar a planilha pelo sequenciamento: escolher frentes e atividades; para cada atividade, uma
// composição sugerida pela descrição (SINAPI da referência do orçamento ou própria), à escolha.
export function MontarPorSequencia({
  referenciaId,
  onFechar,
  onCriar,
}: {
  referenciaId: string | null;
  onFechar: () => void;
  onCriar: (linhas: LinhaNova[]) => Promise<void>;
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [frenteAberta, setFrenteAberta] = useState<string | null>(FRENTES[0]?.id ?? null);
  const [sugestoes, setSugestoes] = useState<Map<string, ComposicaoEscolhida[]>>(new Map());
  const [escolhas, setEscolhas] = useState<Map<string, ComposicaoEscolhida>>(new Map());
  const [buscando, setBuscando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const alternar = (c: string) =>
    setMarcadas((x) => {
      const n = new Set(x);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  const sugerir = async (codigo: string, nome: string) => {
    setBuscando(codigo);
    try {
      const termo = palavrasChave(nome).slice(0, 2).join(" ");
      const [sinapi, insumos, itens] = await Promise.all([
        referenciaId && termo
          ? buscarSinapi(referenciaId, termo, "composicao", 25)
          : Promise.resolve([]),
        listarInsumos(),
        listarItensDasComposicoes(),
      ]);
      const comps = insumos.filter((i) => i.tipo === "composicao" && i.ativo);
      const custos = comps.length ? await custosDasComposicoes(insumos, itens) : new Map();
      const candidatos: ComposicaoEscolhida[] = [
        ...sinapi.map((s) => ({
          fonte: "SINAPI" as const,
          codigo: s.codigo,
          descricao: s.descricao,
          unidade: s.unidade,
          custo: s.custo,
        })),
        ...comps.map((c) => ({
          fonte: "PROPRIO" as const,
          codigo: c.codigo,
          descricao: c.descricao,
          unidade: c.unidade,
          custo: custos.has(c.id) ? Number(custos.get(c.id)!.custo.total) / 100 : null,
        })),
      ];
      setSugestoes((m) => new Map(m).set(codigo, ordenarSugestoes(nome, candidatos, 5)));
    } catch {
      setErro("Não foi possível buscar sugestões.");
    } finally {
      setBuscando(null);
    }
  };
  const linhas = linhasPeloSequenciamento(marcadas, escolhas);
  const etapas = linhas.filter((l) => l.tipo === "etapa").length;

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Montar pelo sequenciamento"
    >
      <div>
        <h2 className="font-extrabold text-obra-grafite">Montar pelo sequenciamento</h2>
        <p className="text-sm text-obra-suave">
          As etapas viram as frentes e os itens viram as atividades, na ordem do sequenciamento. As
          quantidades ficam para preencher.
        </p>
      </div>
      <ul className="space-y-2">
        {FRENTES.map((f) => {
          const ats = ATIVIDADES.filter((a) => a.frente === f.id);
          const n = ats.filter((a) => marcadas.has(a.codigo)).length;
          const aberta = frenteAberta === f.id;
          return (
            <li key={f.id} className="rounded-2xl border border-obra-borda">
              <div className="flex items-center gap-2 p-2">
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left"
                  aria-expanded={aberta}
                  onClick={() => setFrenteAberta(aberta ? null : f.id)}
                >
                  {aberta ? (
                    <ChevronDown className="h-5 w-5 shrink-0" aria-hidden />
                  ) : (
                    <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0 truncate font-bold text-obra-grafite">{f.nome}</span>
                  <span className="shrink-0 text-xs text-obra-suave">
                    {n}/{ats.length}
                  </span>
                </button>
                <button
                  type="button"
                  className="obra-btn-claro shrink-0 text-xs"
                  onClick={() =>
                    setMarcadas((x) => {
                      const novo = new Set(x);
                      const todas = n === ats.length;
                      for (const a of ats) {
                        if (todas) novo.delete(a.codigo);
                        else novo.add(a.codigo);
                      }
                      return novo;
                    })
                  }
                >
                  {n === ats.length ? "Nenhuma" : "Todas"}
                </button>
              </div>
              {aberta && (
                <ul className="space-y-1 border-t border-obra-borda p-2">
                  {ats.map((a) => {
                    const sel = marcadas.has(a.codigo);
                    const sug = sugestoes.get(a.codigo);
                    return (
                      <li key={a.codigo} className="space-y-1">
                        <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0"
                            checked={sel}
                            onChange={() => alternar(a.codigo)}
                          />
                          {a.nome}
                        </label>
                        {sel && (
                          <div className="ml-7 space-y-1">
                            {!sug ? (
                              <button
                                type="button"
                                className="obra-link text-xs"
                                disabled={buscando === a.codigo}
                                onClick={() => void sugerir(a.codigo, a.nome)}
                              >
                                <Sparkles className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                                {buscando === a.codigo ? "Buscando…" : "Sugerir composição"}
                              </button>
                            ) : sug.length === 0 ? (
                              <p className="text-xs text-obra-suave">
                                Nenhuma composição parecida.
                              </p>
                            ) : (
                              <select
                                className="field w-full text-xs"
                                aria-label={`Composição de ${a.nome}`}
                                value={
                                  escolhas.get(a.codigo)
                                    ? `${escolhas.get(a.codigo)!.fonte}:${escolhas.get(a.codigo)!.codigo}`
                                    : ""
                                }
                                onChange={(e) =>
                                  setEscolhas((m) => {
                                    const n2 = new Map(m);
                                    const c = sug.find(
                                      (x) => `${x.fonte}:${x.codigo}` === e.target.value,
                                    );
                                    if (c) n2.set(a.codigo, c);
                                    else n2.delete(a.codigo);
                                    return n2;
                                  })
                                }
                              >
                                <option value="">Sem composição (só a atividade)</option>
                                {sug.map((c) => (
                                  <option
                                    key={`${c.fonte}:${c.codigo}`}
                                    value={`${c.fonte}:${c.codigo}`}
                                  >
                                    {c.fonte === "SINAPI" ? "SINAPI" : "Própria"} {c.codigo} ·{" "}
                                    {c.descricao.slice(0, 60)}
                                    {c.custo !== null ? ` · ${reais(c.custo)}` : ""}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {!referenciaId && (
        <p className="text-xs text-obra-suave">
          Sem referência SINAPI no orçamento: as sugestões trazem só as composições próprias.
        </p>
      )}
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
          disabled={!marcadas.size || ocupado}
          onClick={async () => {
            setOcupado(true);
            setErro("");
            try {
              await onCriar(linhas);
            } catch {
              setErro("Não foi possível criar as linhas.");
              setOcupado(false);
            }
          }}
        >
          <Plus className="h-4 w-4" aria-hidden /> Criar {etapas}{" "}
          {etapas === 1 ? "etapa" : "etapas"} e {marcadas.size} itens
        </button>
      </div>
    </section>
  );
}
