import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Link2, Pencil, RefreshCw, Trash2, Unlink } from "lucide-react";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import type { Empreendimento } from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { dataBr } from "@/lib/last-planner";
import { ATIVIDADES, FRENTES } from "@/lib/sequenciamento";
import { sugerirAtividade } from "@/lib/importar-cronograma";
import {
  chavePavimento,
  chaveTorre,
  atividadesSemSequencia,
  classificarVinculos,
  lotesNaoReconhecidos,
  itemDoCronograma,
  nomeSemLocal,
  normalizarTexto,
  rotuloDaAtividade,
  rotuloPavimento,
  rotuloTorre,
} from "@/lib/vinculo-cronograma";
import {
  apagarRegra,
  chaveAutomatica,
  corrigirChaves,
  desvincular,
  lembrarRegras,
  linhasDaObra,
  listarRegras,
  revincular,
  vincular,
  vincularAtividade,
  type LinhaVinculo,
  type RegraVinculo,
} from "@/lib/vinculo-store";

export const Route = createFileRoute("/planejamento/vinculos")({
  head: () => ({ meta: [{ title: "Vínculos do cronograma — Prazo — CheckObra" }] }),
  component: Page,
});

function Page() {
  const perfil = usePerfil();
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        {gerencia(perfil.papel) ? (
          <ComEmpreendimento>{(emp) => <Vinculos key={emp.id} emp={emp} />}</ComEmpreendimento>
        ) : (
          <p className="obra-card p-4 text-sm text-obra-suave">
            Só admin e engenheiro mexem nos vínculos.
          </p>
        )}
        <Link to="/planejamento" search={{ aba: "cronograma" }} className="obra-link">
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Voltar ao Cronograma
        </Link>
      </div>
    </Pagina>
  );
}

type Aba = "atividades" | "vinculados" | "semChave" | "foraDoCronograma" | "lotes" | "regras";
const POR_PAGINA = 60;

function Vinculos({ emp }: { emp: Empreendimento }) {
  const [linhas, setLinhas] = useState<LinhaVinculo[] | null>(null);
  const [regras, setRegras] = useState<RegraVinculo[]>([]);
  const [aba, setAba] = useState<Aba>("atividades");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [ocupado, setOcupado] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [l, r] = await Promise.all([linhasDaObra(emp.id), listarRegras(emp.id)]);
    setLinhas(l);
    setRegras(r);
  }, [emp.id]);
  useEffect(() => {
    carregar().catch(() => setErro("Não foi possível carregar. Verifique a internet."));
  }, [carregar]);

  const grupos = useMemo(() => classificarVinculos(linhas ?? []), [linhas]);
  const lotes = useMemo(() => lotesNaoReconhecidos(linhas ?? []), [linhas]);
  const semSequencia = useMemo(
    () => atividadesSemSequencia(linhas ?? [], new Set(ATIVIDADES.map((a) => a.codigo))),
    [linhas],
  );
  const itensCronograma = useMemo(
    () =>
      (linhas ?? []).filter(
        (l) => l.tipo !== "resumo" && l.uid_externo && !l.fora_do_cronograma_em,
      ),
    [linhas],
  );
  const atividadesDaObra = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of ATIVIDADES) m.set(a.codigo, a.nome);
    for (const l of linhas ?? [])
      if (l.atividade_chave && !m.has(l.atividade_chave))
        m.set(l.atividade_chave, rotuloDaAtividade(l.atividade_chave, ATIVIDADES, l.nome));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [linhas]);

  const agir = async (rotulo: string, fn: () => Promise<unknown>, ok?: string) => {
    setOcupado(rotulo);
    setErro("");
    setMsg("");
    try {
      await fn();
      await carregar();
      if (ok) setMsg(ok);
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
      return false;
    } finally {
      setOcupado("");
    }
  };

  if (!linhas) return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;

  const lista = aba === "regras" || aba === "lotes" || aba === "atividades" ? [] : grupos[aba];
  const q = normalizarTexto(busca);
  const filtrada = q
    ? lista.filter((l) => normalizarTexto(`${l.nome} ${l.local_texto}`).includes(q))
    : lista;

  return (
    <>
      <section className="obra-card space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Contador valor={grupos.vinculados.length} rotulo="vinculados" tom="ok" />
          <Contador valor={grupos.semChave.length} rotulo="sem pavimento/atividade" />
          <Contador valor={grupos.foraDoCronograma.length} rotulo="fora do cronograma" />
        </div>
        <p className="text-sm text-obra-suave">
          O cronograma (Gantt/MS Project) traz as datas; a tarefa do Prazo traz a execução. Cada
          item precisa de pavimento e atividade para entrar na Gestão à Vista.
        </p>
        <button
          type="button"
          className="obra-btn w-full text-sm sm:w-auto"
          disabled={!!ocupado}
          onClick={() =>
            void agir("Revinculando…", async () => {
              const r = await revincular(emp.id, ATIVIDADES);
              setMsg(
                `${r.atualizadas} chaves atualizadas · ${r.fundidas} tarefas vinculadas · ${r.semChave} sem pavimento ou atividade.`,
              );
            })
          }
        >
          <RefreshCw className={`h-5 w-5 ${ocupado ? "animate-spin" : ""}`} aria-hidden />
          {ocupado || "Revincular"}
        </button>
        {msg && (
          <p role="status" className="text-sm font-semibold text-obra-ok">
            {msg}
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
      </section>

      <Pilulas
        label="Lista"
        valor={aba}
        onChange={(v) => {
          setAba(v);
          setLimite(POR_PAGINA);
          setEditando(null);
        }}
        opcoes={[
          { v: "atividades", l: `Atividades × sequência (${semSequencia.length})` },
          { v: "semChave", l: `Sem pavimento/atividade (${grupos.semChave.length})` },
          { v: "foraDoCronograma", l: `Fora do cronograma (${grupos.foraDoCronograma.length})` },
          { v: "vinculados", l: `Vinculados (${grupos.vinculados.length})` },
          { v: "lotes", l: `Lote não reconhecido (${lotes.length})` },
          { v: "regras", l: `Regras (${regras.length})` },
        ]}
      />

      {aba === "atividades" ? (
        <ListaAtividades
          atividades={semSequencia}
          linhas={linhas}
          ocupado={!!ocupado}
          onVincular={(pares) =>
            void agir(
              "Vinculando…",
              async () => {
                for (const p of pares) await vincularAtividade(emp.id, p.chave, p.codigo);
              },
              pares.length === 1
                ? `Vinculada a ${rotuloDaAtividade(pares[0]!.codigo, ATIVIDADES)}.`
                : `${pares.length} atividades vinculadas ao sequenciamento.`,
            )
          }
        />
      ) : aba === "lotes" ? (
        <ListaLotes
          lotes={lotes}
          ocupado={!!ocupado}
          onDefinir={(texto, pavimento) =>
            void agir(
              "Aplicando…",
              async () => {
                await lembrarRegras(emp.id, [
                  { tipo: "pavimento", de: normalizarTexto(texto), para: pavimento },
                ]);
                await revincular(emp.id, ATIVIDADES, { fundir: false });
              },
              `"${texto}" agora é ${rotuloPavimento(pavimento)} (regra lembrada nesta obra).`,
            )
          }
        />
      ) : aba === "regras" ? (
        <ListaRegras
          regras={regras}
          ocupado={!!ocupado}
          onApagar={(id) => void agir("Apagando…", () => apagarRegra(id))}
        />
      ) : (
        <section className="space-y-3">
          <input
            type="search"
            className="obra-input w-full"
            placeholder="Buscar pelo nome ou lote"
            aria-label="Buscar pelo nome ou lote"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          {!filtrada.length && (
            <p className="obra-card p-4 text-sm text-obra-suave">
              {aba === "semChave"
                ? "Todos os itens têm pavimento e atividade."
                : aba === "foraDoCronograma"
                  ? "Nenhuma tarefa fora do cronograma."
                  : "Nenhum item vinculado ainda."}
            </p>
          )}
          <ul className="space-y-2">
            {filtrada.slice(0, limite).map((l) => (
              <li key={l.id} className="obra-card space-y-2 p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-obra-grafite">{l.nome}</p>
                    <p className="text-xs text-obra-suave">
                      {dataBr(l.inicio)} a {dataBr(l.termino)} · {Math.round(l.executado)}%
                      {l.uid_externo ? ` · Id ${l.uid_externo}` : ""}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {l.local_texto && <Etiqueta tom="aberta">Lote: {l.local_texto}</Etiqueta>}
                      {l.torre && <Etiqueta tom="aberta">{rotuloTorre(l.torre)}</Etiqueta>}
                      <Etiqueta tom={l.pavimento ? "andamento" : "nc"}>
                        {l.pavimento ? rotuloPavimento(l.pavimento) : "Sem pavimento"}
                      </Etiqueta>
                      <Etiqueta tom={l.atividade_chave ? "andamento" : "nc"}>
                        {l.atividade_chave
                          ? rotuloDaAtividade(l.atividade_chave, ATIVIDADES, l.nome)
                          : "Sem atividade"}
                      </Etiqueta>
                      {l.chave_manual && <Etiqueta tom="aberta">Corrigido à mão</Etiqueta>}
                      {l.fora_do_cronograma_em && <Etiqueta tom="nc">Sem vínculo</Etiqueta>}
                    </div>
                    <Sugerida linha={l} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 text-sm"
                    onClick={() => setEditando(editando === l.id ? null : l.id)}
                  >
                    <Pencil className="h-4 w-4" aria-hidden /> Corrigir
                  </button>
                  {aba === "vinculados" && itemDoCronograma(l) && l.origem !== "importacao" && (
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 text-sm"
                      disabled={!!ocupado}
                      onClick={() =>
                        window.confirm(
                          "Tirar esta tarefa do cronograma? Os avanços ficam; numa próxima importação o item volta como linha nova.",
                        ) && void agir("Desvinculando…", () => desvincular(l.id), "Desvinculada.")
                      }
                    >
                      <Unlink className="h-4 w-4" aria-hidden /> Desvincular
                    </button>
                  )}
                </div>
                {editando === l.id && (
                  <Corrigir
                    linha={l}
                    atividades={atividadesDaObra}
                    ocupado={!!ocupado}
                    onSalvar={async (c, lembrar) => {
                      const ok = await agir(
                        "Salvando…",
                        () => corrigirChaves(emp.id, l.id, c, lembrar),
                        lembrar.length ? "Corrigido e regra lembrada." : "Corrigido.",
                      );
                      if (ok) setEditando(null);
                    }}
                    onAutomatico={async () => {
                      await agir("Recalculando…", async () => {
                        await chaveAutomatica(l.id);
                        await revincular(emp.id, ATIVIDADES, { fundir: false });
                      });
                      setEditando(null);
                    }}
                  />
                )}
                {aba === "foraDoCronograma" && (
                  <VincularItem
                    tarefa={l}
                    itens={itensCronograma}
                    ocupado={!!ocupado}
                    onVincular={(item) =>
                      void agir(
                        "Vinculando…",
                        () => vincular(item, l.id),
                        "Vinculada: a tarefa agora segue as datas do cronograma.",
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
          {filtrada.length > limite && (
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              onClick={() => setLimite((n) => n + POR_PAGINA)}
            >
              Mostrar mais ({filtrada.length - limite})
            </button>
          )}
        </section>
      )}
    </>
  );
}

function Contador({ valor, rotulo, tom }: { valor: number; rotulo: string; tom?: "ok" }) {
  return (
    <div>
      <p
        className={`text-2xl font-extrabold ${tom === "ok" ? "text-obra-ok" : valor ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </p>
      <p className="text-xs text-obra-suave">{rotulo}</p>
    </div>
  );
}

// Correção de torre/pavimento/atividade com a opção "lembrar esta regra" (de/para da obra).
function Corrigir({
  linha,
  atividades,
  ocupado,
  onSalvar,
  onAutomatico,
}: {
  linha: LinhaVinculo;
  atividades: [string, string][];
  ocupado: boolean;
  onSalvar: (
    c: { torre: string; pavimento: string; atividade: string },
    lembrar: { tipo: "atividade" | "pavimento"; de: string; para: string }[],
  ) => Promise<void>;
  onAutomatico: () => Promise<void>;
}) {
  const [torre, setTorre] = useState(linha.torre ? rotuloTorre(linha.torre) : "");
  const [pav, setPav] = useState(
    linha.pavimento ? rotuloPavimento(linha.pavimento) : (linha.local_texto ?? ""),
  );
  const [atv, setAtv] = useState(linha.atividade_chave);
  const [lembrar, setLembrar] = useState(true);
  const chavePav = chavePavimento(pav);
  const chaveT = torre.trim() ? (chaveTorre(torre) ?? normalizarTexto(torre)) : "";
  const deAtividade = normalizarTexto(nomeSemLocal(linha.nome));
  const salvar = () => {
    if (!atv || (pav.trim() && !chavePav)) return;
    const regras: { tipo: "atividade" | "pavimento"; de: string; para: string }[] = [];
    if (lembrar) {
      if (deAtividade && atv !== linha.atividade_chave)
        regras.push({ tipo: "atividade", de: deAtividade, para: atv });
      // o texto do lote é o que melhor identifica o pavimento; sem ele, o nome da tarefa
      if (chavePav && chavePav !== linha.pavimento) {
        if (linha.local_texto)
          regras.push({
            tipo: "pavimento",
            de: normalizarTexto(linha.local_texto),
            para: chavePav,
          });
        else if (!chavePavimento(linha.nome))
          regras.push({ tipo: "pavimento", de: normalizarTexto(linha.nome), para: chavePav });
      }
    }
    void onSalvar({ torre: chaveT, pavimento: chavePav ?? "", atividade: atv }, regras);
  };
  return (
    <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      <label className="block">
        <span className="obra-label">Pavimento</span>
        <input
          className="obra-input w-full"
          value={pav}
          onChange={(e) => setPav(e.target.value)}
          placeholder="Ex.: 12, Térreo, Subsolo 1, Cobertura"
        />
        <span className={`text-xs ${chavePav || !pav.trim() ? "text-obra-ok" : "text-obra-nc"}`}>
          {chavePav
            ? `Entendido: ${rotuloPavimento(chavePav)}`
            : pav.trim()
              ? "Pavimento não reconhecido"
              : "Sem pavimento (pode trocar só a atividade)"}
        </span>
      </label>
      <label className="block">
        <span className="obra-label">Atividade</span>
        <select className="obra-input w-full" value={atv} onChange={(e) => setAtv(e.target.value)}>
          <option value="">Escolha…</option>
          {deAtividade && !atividades.some(([k]) => k === deAtividade) && (
            <option value={deAtividade}>{nomeSemLocal(linha.nome)} (nome do item)</option>
          )}
          {atividades.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="obra-label">Torre/bloco (opcional)</span>
        <input
          className="obra-input w-full"
          value={torre}
          onChange={(e) => setTorre(e.target.value)}
          placeholder="Ex.: Torre A"
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[var(--obra-laranja-forte)]"
          checked={lembrar}
          onChange={(e) => setLembrar(e.target.checked)}
        />
        Lembrar esta regra para os próximos casamentos
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn text-sm"
          disabled={ocupado || !atv || (!!pav.trim() && !chavePav)}
          onClick={salvar}
        >
          Salvar
        </button>
        {linha.chave_manual && (
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={ocupado}
            onClick={() => void onAutomatico()}
          >
            Voltar ao automático
          </button>
        )}
      </div>
    </div>
  );
}

// Tarefa sem item do cronograma: escolher o item (os de mesma chave aparecem primeiro).
function VincularItem({
  tarefa,
  itens,
  ocupado,
  onVincular,
}: {
  tarefa: LinhaVinculo;
  itens: LinhaVinculo[];
  ocupado: boolean;
  onVincular: (itemId: string) => void;
}) {
  const [escolha, setEscolha] = useState("");
  const ordenados = useMemo(() => {
    const mesma = (i: LinhaVinculo) =>
      i.pavimento === tarefa.pavimento && i.atividade_chave === tarefa.atividade_chave ? 0 : 1;
    return [...itens].sort((a, b) => mesma(a) - mesma(b) || a.inicio.localeCompare(b.inicio));
  }, [itens, tarefa]);
  if (!itens.length)
    return <p className="text-xs text-obra-suave">Não há itens do cronograma para vincular.</p>;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1">
        <span className="obra-label">Vincular ao item do cronograma</span>
        <select
          className="obra-input w-full"
          value={escolha}
          onChange={(e) => setEscolha(e.target.value)}
        >
          <option value="">Escolha…</option>
          {ordenados.slice(0, 300).map((i) => (
            <option key={i.id} value={i.id}>
              {i.nome} · {dataBr(i.inicio)}
              {i.pavimento === tarefa.pavimento && i.atividade_chave === tarefa.atividade_chave
                ? " (mesma chave)"
                : ""}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="obra-btn min-h-12 text-sm"
        disabled={ocupado || !escolha}
        onClick={() => onVincular(escolha)}
      >
        <Link2 className="h-4 w-4" aria-hidden /> Vincular
      </button>
    </div>
  );
}

function ListaRegras({
  regras,
  ocupado,
  onApagar,
}: {
  regras: RegraVinculo[];
  ocupado: boolean;
  onApagar: (id: string) => void;
}) {
  if (!regras.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Nenhuma regra ainda. Ao corrigir um item com &quot;Lembrar esta regra&quot;, ela aparece
        aqui e vale nos próximos casamentos desta obra.
      </p>
    );
  return (
    <ul className="obra-card divide-y divide-obra-borda">
      {regras.map((r) => (
        <li key={r.id} className="flex items-center gap-2 p-3">
          <div className="min-w-0 flex-1 text-sm">
            <span className="font-bold text-obra-grafite">&quot;{r.de}&quot;</span> →{" "}
            {r.tipo === "pavimento"
              ? rotuloPavimento(r.para)
              : rotuloDaAtividade(r.para, ATIVIDADES)}
            <span className="ml-2 text-xs text-obra-suave">({r.tipo})</span>
          </div>
          <button
            type="button"
            className="obra-btn-claro min-h-11 text-sm"
            aria-label={`Apagar a regra ${r.de}`}
            disabled={ocupado}
            onClick={() => onApagar(r.id)}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

// Atividade que o casamento de nomes sugere (para conferir com a gravada).
function Sugerida({ linha }: { linha: LinhaVinculo }) {
  const s = sugerirAtividade(linha.nome, linha.agrupador);
  const gravada = linha.atividade_chave;
  return (
    <p className="mt-1 text-xs text-obra-suave">
      Sugerida pelo nome:{" "}
      <strong className="text-obra-grafite">
        {s ? `${rotuloDaAtividade(s, ATIVIDADES)} (${s})` : "nenhuma (fica pelo nome)"}
      </strong>
      {s && gravada && s !== gravada ? " · diferente da gravada" : ""}
    </p>
  );
}

// Textos de lote que não viraram pavimento: dizer qual pavimento é (vale para todas as tarefas com
// esse lote, e para as próximas importações desta obra).
function ListaLotes({
  lotes,
  ocupado,
  onDefinir,
}: {
  lotes: { texto: string; qtd: number }[];
  ocupado: boolean;
  onDefinir: (texto: string, pavimento: string) => void;
}) {
  if (!lotes.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Todos os lotes do cronograma foram reconhecidos como pavimento (ou a importação não trouxe a
        coluna Lote).
      </p>
    );
  return (
    <section className="space-y-2">
      <p className="text-sm text-obra-suave">
        Textos da coluna Lote que não viraram pavimento. Os que não são pavimento (Geral, Canteiro,
        fachadas…) podem ficar assim.
      </p>
      <ul className="space-y-2">
        {lotes.map((l) => (
          <LoteItem key={l.texto} lote={l} ocupado={ocupado} onDefinir={onDefinir} />
        ))}
      </ul>
    </section>
  );
}

function LoteItem({
  lote,
  ocupado,
  onDefinir,
}: {
  lote: { texto: string; qtd: number };
  ocupado: boolean;
  onDefinir: (texto: string, pavimento: string) => void;
}) {
  const [pav, setPav] = useState("");
  const chave = chavePavimento(pav);
  return (
    <li className="obra-card space-y-2 p-3">
      <p className="font-bold text-obra-grafite">
        {lote.texto}{" "}
        <span className="text-xs font-semibold text-obra-suave">
          ({lote.qtd} {lote.qtd === 1 ? "tarefa" : "tarefas"})
        </span>
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="obra-label">É o pavimento</span>
          <input
            className="obra-input w-full"
            value={pav}
            onChange={(e) => setPav(e.target.value)}
            placeholder="Ex.: 10, Térreo, Subsolo 1, Cobertura"
          />
          {pav.trim() && (
            <span className={`text-xs ${chave ? "text-obra-ok" : "text-obra-nc"}`}>
              {chave ? `Entendido: ${rotuloPavimento(chave)}` : "Pavimento não reconhecido"}
            </span>
          )}
        </label>
        <button
          type="button"
          className="obra-btn min-h-12 text-sm"
          disabled={ocupado || !chave}
          onClick={() => chave && onDefinir(lote.texto, chave)}
        >
          Aplicar
        </button>
      </div>
    </li>
  );
}

// Atividades do cronograma ainda sem atividade do sequenciamento executivo: escolher (a sugestão já
// vem marcada) e vincular — vale para todas as tarefas com esse nome e para as próximas importações.
function ListaAtividades({
  atividades,
  linhas,
  ocupado,
  onVincular,
}: {
  atividades: { chave: string; exemplo: string; qtd: number }[];
  linhas: LinhaVinculo[];
  ocupado: boolean;
  onVincular: (pares: { chave: string; codigo: string }[]) => void;
}) {
  const sugestoes = useMemo(() => {
    const agrupadorDe = new Map(linhas.map((l) => [l.atividade_chave, l.agrupador]));
    return new Map(
      atividades.map((a) => [a.chave, sugerirAtividade(a.exemplo, agrupadorDe.get(a.chave) ?? "")]),
    );
  }, [atividades, linhas]);
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const escolha = (chave: string) => escolhas[chave] ?? sugestoes.get(chave) ?? "";
  const comEscolha = atividades.filter((a) => escolha(a.chave));
  if (!atividades.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Todas as atividades do cronograma estão vinculadas ao sequenciamento executivo.
      </p>
    );
  return (
    <section className="space-y-3">
      <p className="text-sm text-obra-suave">
        Cada atividade do cronograma precisa de uma atividade do sequenciamento executivo para
        aparecer na coluna certa da Gestão à Vista. A sugestão pelo nome já vem escolhida; confira
        antes de vincular.
      </p>
      {comEscolha.length > 0 && (
        <button
          type="button"
          className="obra-btn min-h-11 text-sm"
          disabled={ocupado}
          onClick={() =>
            window.confirm(
              `Vincular ${comEscolha.length} atividades às escolhidas na lista? Vale para todas as tarefas com esses nomes.`,
            ) && onVincular(comEscolha.map((a) => ({ chave: a.chave, codigo: escolha(a.chave) })))
          }
        >
          <Link2 className="h-4 w-4" aria-hidden /> Vincular todas as escolhidas (
          {comEscolha.length})
        </button>
      )}
      <ul className="space-y-2">
        {atividades.map((a) => (
          <li key={a.chave} className="obra-card flex flex-wrap items-end gap-2 p-3">
            <div className="min-w-[10rem] flex-1">
              <p className="font-bold text-obra-grafite">{a.exemplo}</p>
              <p className="text-xs text-obra-suave">
                {a.qtd} {a.qtd === 1 ? "tarefa" : "tarefas"}
                {sugestoes.get(a.chave) ? " · com sugestão" : " · sem sugestão"}
              </p>
            </div>
            <label className="min-w-0 flex-[2]">
              <span className="sr-only">Atividade do sequenciamento para {a.exemplo}</span>
              <select
                className="obra-input w-full"
                value={escolha(a.chave)}
                onChange={(e) => setEscolhas({ ...escolhas, [a.chave]: e.target.value })}
              >
                <option value="">Escolha a atividade do sequenciamento…</option>
                {FRENTES.map((f) => (
                  <optgroup key={f.id} label={f.nome}>
                    {ATIVIDADES.filter((x) => x.frente === f.id).map((x) => (
                      <option key={x.codigo} value={x.codigo}>
                        {x.nome}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="obra-btn min-h-12 text-sm"
              disabled={ocupado || !escolha(a.chave)}
              onClick={() => onVincular([{ chave: a.chave, codigo: escolha(a.chave) }])}
            >
              Vincular
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
