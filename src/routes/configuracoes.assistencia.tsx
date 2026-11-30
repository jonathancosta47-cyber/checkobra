import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { usePerfil } from "@/components/PerfilContext";
import {
  apagarSistema,
  lerSla,
  listarSistemas,
  salvarSistema,
  salvarSla,
  usarSistemasSugeridos,
  apagarFeriado,
  lerEntregaAreasComuns,
  listarFeriadosDaEmpresa,
  listarPrazosDoEmpreendimento,
  salvarEntregaAreasComuns,
  salvarFeriado,
  salvarPrazoDoEmpreendimento,
  type Feriado,
  type SistemaAt,
} from "@/lib/assistencia-store";
import {
  feriadosNacionais,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  rotuloPrazo,
  type Prioridade,
  type RegraSla,
  type UnidadeSla,
} from "@/lib/assistencia";
import { ATIVIDADES, nomeFrente, rotuloAtividade } from "@/lib/sequenciamento-padrao";
import { lerNumero } from "@/lib/importar-cronograma";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";

export const Route = createFileRoute("/configuracoes/assistencia")({
  head: () => ({ meta: [{ title: "Assistência técnica — Configurações — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro configuram a assistência técnica.">
          <Sistemas />
          <Sla />
          <Feriados />
          <DoEmpreendimento />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

const anos = (n: number) => `${String(n).replace(".", ",")} ${n === 1 ? "ano" : "anos"}`;

function Sistemas() {
  const [lista, setLista] = useState<SistemaAt[] | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState<SistemaAt | "novo" | null>(null);
  const carregar = useCallback(
    () =>
      listarSistemas()
        .then(setLista)
        .catch(() => setErro("Não foi possível carregar os sistemas.")),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const pendentes = (lista ?? []).filter((s) => !s.revisado).length;

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-sistemas">
      <div>
        <h2 id="t-sistemas" className="text-lg font-extrabold text-obra-grafite">
          Sistemas e prazos de garantia
        </h2>
        <p className="text-sm text-obra-suave">
          A garantia do chamado é a data de entrega da unidade mais o prazo do sistema. As
          atividades ligadas servem para a rastreabilidade (FVS e tarefas do Last Planner).
        </p>
      </div>
      <p
        className="flex items-start gap-2 rounded-2xl bg-obra-bege p-3 text-sm text-obra-grafite"
        role="note"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-obra-laranja-texto" aria-hidden />
        <span>
          Os prazos sugeridos são <strong>valores de partida</strong>, inspirados na ABNT NBR 17170
          e no Anexo D da NBR 15575. Não são prazos legais: revise cada um conforme seus contratos,
          o manual do proprietário e a orientação jurídica da empresa.
        </span>
      </p>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && <p className="obra-aviso">{aviso}</p>}
      {lista === null ? (
        <p role="status" className="text-sm text-obra-suave">
          Carregando…
        </p>
      ) : (
        <>
          {lista.length === 0 && (
            <p className="text-sm text-obra-grafite">Nenhum sistema cadastrado ainda.</p>
          )}
          {pendentes > 0 && (
            <p className="text-sm font-bold text-obra-laranja-texto">
              {pendentes}{" "}
              {pendentes === 1 ? "sistema ainda é sugestão" : "sistemas ainda são sugestão"}: abra e
              salve para marcar como revisado.
            </p>
          )}
          <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
            {lista.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setEditando(s)}
                  className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-obra-fundo"
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block font-bold ${s.ativo ? "text-obra-grafite" : "text-obra-suave line-through"}`}
                    >
                      {s.nome}
                    </span>
                    <span className="block text-xs text-obra-suave">
                      {s.codigos_sequencia.length}{" "}
                      {s.codigos_sequencia.length === 1 ? "atividade ligada" : "atividades ligadas"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-extrabold tabular-nums text-obra-grafite">
                      {anos(Number(s.prazo_anos))}
                    </span>
                    {!s.revisado && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-obra-laranja-texto">
                        <Sparkles className="h-3 w-3" aria-hidden /> Sugestão: revisar
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {editando ? (
            <EditarSistema
              inicial={editando === "novo" ? null : editando}
              onFechar={() => setEditando(null)}
              onSalvo={async (msg) => {
                setEditando(null);
                setAviso(msg);
                await carregar();
              }}
              onErro={setErro}
              ordem={lista.length}
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className="obra-btn-claro" onClick={() => setEditando("novo")}>
                <Plus className="h-5 w-5" aria-hidden /> Novo sistema
              </button>
              {lista.length < 16 && (
                <button
                  type="button"
                  className="obra-btn-claro"
                  onClick={async () => {
                    setErro("");
                    try {
                      const n = await usarSistemasSugeridos(lista);
                      setAviso(
                        n
                          ? `${n} sistemas sugeridos carregados. Revise os prazos.`
                          : "Todas as sugestões já estão na lista.",
                      );
                      await carregar();
                    } catch {
                      setErro("Não foi possível carregar as sugestões.");
                    }
                  }}
                >
                  <Sparkles className="h-5 w-5" aria-hidden /> Carregar sugestões
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function EditarSistema({
  inicial,
  ordem,
  onFechar,
  onSalvo,
  onErro,
}: {
  inicial: SistemaAt | null;
  ordem: number;
  onFechar: () => void;
  onSalvo: (msg: string) => Promise<void>;
  onErro: (e: string) => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [prazo, setPrazo] = useState(inicial ? String(inicial.prazo_anos).replace(".", ",") : "");
  const [codigos, setCodigos] = useState<string[]>(inicial?.codigos_sequencia ?? []);
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const n = lerNumero(prazo);
  const valido = nome.trim().length > 0 && n !== null && !Number.isNaN(n) && n > 0 && n <= 30;
  const opcoes = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (q.length < 2) return [];
    return ATIVIDADES.filter(
      (a) =>
        !codigos.includes(a.codigo) &&
        `${a.nome} ${nomeFrente(a.frente)} ${a.codigo}`.toLowerCase().includes(q),
    ).slice(0, 8);
  }, [busca, codigos]);

  return (
    <div className="space-y-3 rounded-2xl bg-obra-fundo p-3">
      <p className="font-extrabold text-obra-grafite">
        {inicial ? "Editar sistema" : "Novo sistema"}
      </p>
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <label className="block">
          <span className="obra-label">Nome</span>
          <input className="obra-input" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="block">
          <span className="obra-label">Prazo (anos)</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="decimal"
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
          />
        </label>
      </div>
      <div className="space-y-2">
        <span className="obra-label">Atividades do sequenciamento ligadas</span>
        {codigos.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {codigos.map((c) => (
              <li key={c}>
                <button
                  type="button"
                  onClick={() => setCodigos(codigos.filter((x) => x !== c))}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full bg-obra-card px-3 py-1 text-left text-sm text-obra-grafite"
                  aria-label={`Desligar ${rotuloAtividade(c)}`}
                >
                  {rotuloAtividade(c)} <X className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          className="obra-input"
          placeholder="Buscar atividade para ligar (ex.: rejunte, telhado)"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar atividade do sequenciamento"
        />
        {opcoes.length > 0 && (
          <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda bg-obra-card">
            {opcoes.map((a) => (
              <li key={a.codigo}>
                <button
                  type="button"
                  className="flex min-h-11 w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-obra-fundo"
                  onClick={() => {
                    setCodigos([...codigos, a.codigo]);
                    setBusca("");
                  }}
                >
                  <span className="font-bold text-obra-grafite">{a.nome}</span>
                  <span className="text-xs text-obra-suave">{nomeFrente(a.frente)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={ativo}
          onChange={(e) => setAtivo(e.target.checked)}
        />
        Ativo (aparece ao abrir chamados)
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={!valido || ocupado}
          onClick={async () => {
            setOcupado(true);
            onErro("");
            try {
              await salvarSistema({
                ...(inicial ? { id: inicial.id } : { ordem }),
                nome,
                prazo_anos: Math.round(n! * 10) / 10,
                codigos_sequencia: codigos,
                ativo,
              });
              await onSalvo("Sistema salvo.");
            } catch (e) {
              onErro(
                e instanceof Error && /duplicate|unique/i.test(e.message)
                  ? "Já existe um sistema com esse nome."
                  : "Não foi possível salvar.",
              );
            } finally {
              setOcupado(false);
            }
          }}
        >
          Salvar
        </button>
      </div>
      {inicial && (
        <button
          type="button"
          className="obra-btn-claro w-full text-obra-nc"
          onClick={async () => {
            if (
              !window.confirm(
                `Apagar o sistema "${inicial.nome}"? Os chamados já abertos guardam o nome.`,
              )
            )
              return;
            try {
              await apagarSistema(inicial.id);
              await onSalvo("Sistema apagado.");
            } catch {
              onErro("Não foi possível apagar.");
            }
          }}
        >
          <Trash2 className="h-5 w-5" aria-hidden /> Apagar sistema
        </button>
      )}
    </div>
  );
}

function Sla() {
  const perfil = usePerfil();
  const [regras, setRegras] = useState<RegraSla[] | null>(null);
  const [salvas, setSalvas] = useState<Prioridade[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    lerSla()
      .then((r) => {
        setRegras(r.regras);
        setSalvas(r.salvas);
      })
      .catch(() => setErro("Não foi possível carregar o SLA."));
  }, []);
  const mudar = (p: Prioridade, campo: keyof RegraSla, v: string | number) =>
    setRegras((rs) => rs!.map((r) => (r.prioridade === p ? { ...r, [campo]: v } : r)));

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-sla">
      <div>
        <h2 id="t-sla" className="text-lg font-extrabold text-obra-grafite">
          SLA por prioridade
        </h2>
        <p className="text-sm text-obra-suave">
          Prazos contados da abertura do chamado: o 1º atendimento termina na triagem; a solução, na
          conclusão. Dias úteis contam de segunda a sexta (sem feriados).
        </p>
      </div>
      {salvas.length < 4 && regras && (
        <p className="text-sm font-bold text-obra-laranja-texto">
          Valores sugeridos: salve para adotar os prazos da sua empresa.
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && <p className="obra-aviso">{aviso}</p>}
      {regras && (
        <ul className="space-y-3">
          {PRIORIDADES.map((p) => {
            const r = regras.find((x) => x.prioridade === p)!;
            return (
              <li key={p} className="space-y-2 rounded-2xl border border-obra-borda p-3">
                <p className="font-extrabold text-obra-grafite">{ROTULO_PRIORIDADE[p]}</p>
                {(
                  [
                    ["atendimento", "1º atendimento"],
                    ["solucao", "Solução"],
                  ] as const
                ).map(([k, rotulo]) => (
                  <div key={k} className="grid grid-cols-[5rem_1fr] items-end gap-2">
                    <span className="col-span-2 text-sm font-bold text-obra-grafite">{rotulo}</span>
                    <label className="block">
                      <span className="sr-only">{`${rotulo} — ${ROTULO_PRIORIDADE[p]}: quantidade`}</span>
                      <input
                        className="obra-input text-right tabular-nums"
                        inputMode="numeric"
                        value={r[`${k}_valor`]}
                        onChange={(e) =>
                          mudar(p, `${k}_valor`, Number(e.target.value.replace(/\D/g, "")) || 0)
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">{`${rotulo} — ${ROTULO_PRIORIDADE[p]}: unidade`}</span>
                      <select
                        className="field w-full"
                        value={r[`${k}_unidade`]}
                        onChange={(e) => mudar(p, `${k}_unidade`, e.target.value as UnidadeSla)}
                      >
                        <option value="horas">horas</option>
                        <option value="dias_uteis">dias úteis</option>
                      </select>
                    </label>
                  </div>
                ))}
                <p className="text-xs text-obra-suave">
                  Atender em {rotuloPrazo(r.atendimento_valor, r.atendimento_unidade)}; resolver em{" "}
                  {rotuloPrazo(r.solucao_valor, r.solucao_unidade)}.
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={
          !regras || ocupado || regras.some((r) => r.atendimento_valor < 1 || r.solucao_valor < 1)
        }
        onClick={async () => {
          setOcupado(true);
          setErro("");
          try {
            await salvarSla(regras!, perfil.empresaId);
            setSalvas(PRIORIDADES);
            setAviso("SLA salvo.");
          } catch {
            setErro("Não foi possível salvar o SLA.");
          } finally {
            setOcupado(false);
          }
        }}
      >
        Salvar SLA
      </button>
    </section>
  );
}

// ───────────── feriados (SLA em dias úteis) ─────────────

function Feriados() {
  const perfil = usePerfil();
  const ano = new Date().getFullYear();
  const [lista, setLista] = useState<Feriado[] | null>(null);
  const [novo, setNovo] = useState({ data: "", nome: "" });
  const [msg, setMsg] = useState("");
  const carregar = useCallback(
    () =>
      listarFeriadosDaEmpresa()
        .then(setLista)
        .catch(() => setMsg("Não foi possível carregar os feriados.")),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const nacionais = feriadosNacionais(ano);
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-feriados">
      <div>
        <h2 id="t-feriados" className="text-lg font-extrabold text-obra-grafite">
          Feriados
        </h2>
        <p className="text-sm text-obra-suave">
          Não contam como dia útil no SLA. Os nacionais já entram sozinhos; cadastre os municipais,
          os estaduais e os da empresa (e, se quiser, Carnaval e Corpus Christi).
        </p>
      </div>
      <details className="rounded-2xl bg-obra-fundo p-3 text-sm">
        <summary className="min-h-11 cursor-pointer font-bold text-obra-grafite">
          Nacionais de {ano} ({nacionais.length})
        </summary>
        <ul className="mt-2 space-y-1 text-obra-grafite">
          {nacionais.map((f) => (
            <li key={f.data}>
              {dataBr(f.data)} · {f.nome}
            </li>
          ))}
        </ul>
      </details>
      {lista && lista.length > 0 && (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
          {lista.map((f) => (
            <li key={f.data} className="flex min-h-12 items-center gap-2 px-3 py-1 text-sm">
              <span className="w-24 shrink-0 font-bold tabular-nums text-obra-grafite">
                {dataBr(f.data)}
              </span>
              <span className="min-w-0 flex-1 text-obra-grafite">{f.nome}</span>
              <button
                type="button"
                className="obra-icone-btn"
                aria-label={`Apagar o feriado ${f.nome}`}
                onClick={async () => {
                  try {
                    await apagarFeriado(f.data);
                    await carregar();
                  } catch {
                    setMsg("Não foi possível apagar.");
                  }
                }}
              >
                <Trash2 className="h-5 w-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[9.5rem_1fr] gap-2">
        <label className="block">
          <span className="obra-label">Data</span>
          <input
            type="date"
            className="obra-input"
            value={novo.data}
            onChange={(e) => setNovo({ ...novo, data: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Nome</span>
          <input
            className="obra-input"
            value={novo.nome}
            placeholder="Ex.: aniversário da cidade"
            onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
          />
        </label>
      </div>
      <button
        type="button"
        className="obra-btn-claro w-full"
        disabled={!novo.data || !novo.nome.trim()}
        onClick={async () => {
          setMsg("");
          try {
            await salvarFeriado(novo, perfil.empresaId);
            setNovo({ data: "", nome: "" });
            await carregar();
          } catch {
            setMsg("Não foi possível salvar o feriado.");
          }
        }}
      >
        <Plus className="h-5 w-5" aria-hidden /> Adicionar feriado
      </button>
      {msg && <p className="obra-aviso">{msg}</p>}
    </section>
  );
}

// ───────────── empreendimento atual: entrega das áreas comuns e prazos próprios ─────────────

function DoEmpreendimento() {
  const { atual } = useEmpreendimentos();
  const [entrega, setEntrega] = useState("");
  const [sistemas, setSistemas] = useState<SistemaAt[]>([]);
  const [ajustes, setAjustes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!atual) return;
    setMsg("");
    Promise.all([
      lerEntregaAreasComuns(atual.id),
      listarSistemas(),
      listarPrazosDoEmpreendimento(atual.id),
    ])
      .then(([e, s, a]) => {
        setEntrega(e ?? "");
        setSistemas(s.filter((x) => x.ativo));
        setAjustes(
          Object.fromEntries(a.map((x) => [x.sistema_id, String(x.prazo_anos).replace(".", ",")])),
        );
      })
      .catch(() => setMsg("Não foi possível carregar os dados do empreendimento."));
  }, [atual]);
  if (!atual) return null;
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-emp">
      <div>
        <h2 id="t-emp" className="text-lg font-extrabold text-obra-grafite">
          {atual.nome}
        </h2>
        <p className="text-sm text-obra-suave">
          Vale só para este empreendimento (troque no topo da tela).
        </p>
      </div>
      <label className="block">
        <span className="obra-label">Entrega das áreas comuns</span>
        <input
          type="date"
          className="obra-input"
          value={entrega}
          max={hojeLocal()}
          onChange={(e) => setEntrega(e.target.value)}
        />
        <span className="mt-1 block text-xs text-obra-suave">
          Usada na garantia dos chamados de áreas comuns. O aceite desses chamados é do síndico ou
          da administradora.
        </span>
      </label>
      {sistemas.length > 0 && (
        <div className="space-y-2">
          <p className="obra-label">
            Prazo de garantia próprio deste empreendimento (em branco = o da empresa)
          </p>
          <ul className="space-y-2">
            {sistemas.map((s) => (
              <li key={s.id} className="grid grid-cols-[1fr_6rem] items-center gap-2">
                <span className="text-sm text-obra-grafite">
                  {s.nome}
                  <span className="block text-xs text-obra-suave">
                    Empresa: {String(s.prazo_anos).replace(".", ",")}{" "}
                    {Number(s.prazo_anos) === 1 ? "ano" : "anos"}
                  </span>
                </span>
                <label className="block">
                  <span className="sr-only">{`Prazo de ${s.nome} neste empreendimento (anos)`}</span>
                  <input
                    className="obra-input text-right tabular-nums"
                    inputMode="decimal"
                    placeholder="—"
                    value={ajustes[s.id] ?? ""}
                    onChange={(e) => setAjustes({ ...ajustes, [s.id]: e.target.value })}
                  />
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setMsg("");
          try {
            await salvarEntregaAreasComuns(atual.id, entrega || null);
            for (const s of sistemas) {
              const txt = (ajustes[s.id] ?? "").trim();
              const n = txt ? lerNumero(txt) : null;
              if (txt && (n === null || Number.isNaN(n) || n <= 0 || n > 30))
                throw new Error(`Prazo inválido em ${s.nome}`);
              await salvarPrazoDoEmpreendimento(
                atual.id,
                s.id,
                n === null ? null : Math.round(n * 10) / 10,
              );
            }
            setMsg("Salvo.");
          } catch (e) {
            setMsg(
              e instanceof Error && e.message.startsWith("Prazo inválido")
                ? `${e.message} (de 0,1 a 30 anos).`
                : "Não foi possível salvar.",
            );
          } finally {
            setOcupado(false);
          }
        }}
      >
        Salvar dados do empreendimento
      </button>
      {msg && <p className="obra-aviso">{msg}</p>}
    </section>
  );
}
