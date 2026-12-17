// Aba Inspeções: lista da obra e nova inspeção (modelo por tema, local e empreiteiro); Ações das não
// conformidades (correção com foto, verificação pela SST), frentes paralisadas (liberar) e
// reincidência por empreiteiro × tema; Modelos (a gestão SST edita os itens e as referências).
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertOctagon, Plus, Trash2 } from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { CampoFotos } from "@/components/CampoFotos";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarLocais } from "@/lib/empreendimentos-store";
import { caminhoDoLocal, nomeDoCaminho } from "@/lib/empreendimentos";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import {
  acaoAtrasada,
  conformidadePor,
  gestorSst,
  reincidencias,
  ROTULO_ACAO,
  ROTULO_GRAVIDADE,
  TOM_GRAVIDADE,
  trataSst,
  type Gravidade,
  type StatusAcao,
} from "@/lib/sst";
import {
  apagarItemModelo,
  apagarModelo,
  atualizarAcao,
  criarInspecao,
  enviarArquivoSst,
  liberarParalisacao,
  listarAcoes,
  apagarInspecoes,
  listarInspecoes,
  listarModelos,
  listarParalisacoes,
  respostasDaObra,
  salvarItemModelo,
  salvarModelo,
  urlsArquivosSst,
  type AcaoRow,
  type InspecaoResumo,
  type Modelo,
  type ParalisacaoRow,
} from "@/lib/sst-store";
import { AvisoModelo, SemObra } from "./comum";
import { Inspecao } from "./Inspecao";

type Secao = "inspecoes" | "acoes" | "modelos";
type Emp = { id: string; nome: string; ativo: boolean };

export function Inspecoes({
  abrir,
  onAbrir,
}: {
  abrir: string | null;
  onAbrir: (id: string | null) => void;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const [secao, setSecao] = useState<Secao>("inspecoes");
  const [emps, setEmps] = useState<Emp[]>([]);
  useEffect(() => {
    listarEmpreiteiros()
      .then(setEmps)
      .catch(() => undefined);
  }, []);
  return (
    <div className="space-y-3">
      <div className="obra-card p-3">
        <Pilulas
          label="Inspeções"
          opcoes={[
            { v: "inspecoes" as const, l: "Inspeções" },
            { v: "acoes" as const, l: "Ações e paralisações" },
            ...(gestorSst(perfil.papel) ? [{ v: "modelos" as const, l: "Modelos" }] : []),
          ]}
          valor={secao}
          onChange={setSecao}
        />
      </div>
      {secao === "modelos" ? (
        <Modelos />
      ) : !atual ? (
        <SemObra />
      ) : secao === "inspecoes" ? (
        <ListaInspecoes obra={atual.id} emps={emps} abrir={abrir} onAbrir={onAbrir} />
      ) : (
        <Acoes obra={atual.id} emps={emps} />
      )}
    </div>
  );
}

function ListaInspecoes({
  obra,
  emps,
  abrir,
  onAbrir,
}: {
  obra: string;
  emps: Emp[];
  abrir: string | null;
  onAbrir: (id: string | null) => void;
}) {
  const perfil = usePerfil();
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [lista, setLista] = useState<InspecaoResumo[] | null>(null);
  const [nova, setNova] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const carregar = useCallback(
    () =>
      listarInspecoes(obra)
        .then(setLista)
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")),
    [obra],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const nomeEmp = (id: string | null) => emps.find((e) => e.id === id)?.nome ?? "";
  // só em andamento; Segurança do Trabalho ou quem inspecionou (regra do banco)
  const pode = (i: InspecaoResumo) =>
    i.status === "rascunho" && (gestorSst(perfil.papel) || i.inspetor_id === perfil.id);
  const selecionaveis = (lista ?? []).filter(pode).map((i) => i.id);
  return (
    <div className="space-y-2">
      {!nova && (trataSst(perfil.papel) || selecionaveis.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {trataSst(perfil.papel) && (
            <button
              type="button"
              className="obra-btn min-h-12 w-full sm:w-auto"
              onClick={() => setNova(true)}
            >
              <Plus className="h-5 w-5" aria-hidden /> Nova inspeção
            </button>
          )}
          {selecionaveis.length > 0 && <BotaoSelecionar selecao={selecao} className="min-h-12" />}
        </div>
      )}
      <BarraSelecao
        selecao={selecao}
        selecionaveis={selecionaveis}
        onExcluir={() => setExcluir([...selecao.ids])}
        aviso="Só inspeções em andamento podem ser excluídas."
      />
      {nova && (
        <NovaInspecao
          obra={obra}
          emps={emps}
          onCancelar={() => setNova(false)}
          onCriada={(id) => {
            setNova(false);
            void carregar();
            onAbrir(id);
          }}
        />
      )}
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !lista.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhuma inspeção nesta obra.</p>
      ) : (
        <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
          <ul className="space-y-2">
            {lista.map((i) => (
              <ItemSelecionavel
                key={i.id}
                selecao={selecao}
                id={i.id}
                rotulo={`INS-${String(i.numero).padStart(4, "0")} · ${i.modelo_nome}`}
                podeExcluir={pode(i)}
                onExcluir={() => setExcluir([i.id])}
              >
                <button
                  type="button"
                  className="obra-card block w-full space-y-1 p-3 text-left hover:border-obra-laranja"
                  onClick={() => onAbrir(i.id)}
                >
                  <span
                    className={`flex flex-wrap items-center gap-2 text-[11px] font-bold text-obra-suave ${pode(i) && !selecao.ativo ? "pr-12" : ""}`}
                  >
                    <span>INS-{String(i.numero).padStart(4, "0")}</span>
                    <span>· {dataBr(i.data)}</span>
                    <span className="ml-auto flex gap-1">
                      {i.graves > 0 && <Etiqueta tom="nc">{i.graves} grave(s)</Etiqueta>}
                      <Etiqueta
                        tom={
                          i.status === "aprovada"
                            ? "ok"
                            : i.status === "concluida"
                              ? "andamento"
                              : "aberta"
                        }
                      >
                        {i.status === "aprovada"
                          ? "Aprovada"
                          : i.status === "concluida"
                            ? "Concluída"
                            : "Em andamento"}
                      </Etiqueta>
                    </span>
                  </span>
                  <span className="block font-bold text-obra-grafite">{i.modelo_nome}</span>
                  <span className="block text-xs text-obra-suave">
                    {[i.local_texto, nomeEmp(i.empreiteiro_id)].filter(Boolean).join(" · ")}
                    {i.nota !== null ? ` · nota ${i.nota.toLocaleString("pt-BR")}%` : ""}
                    {i.nc ? ` · ${i.nc} não conforme(s)` : ""}
                  </span>
                </button>
              </ItemSelecionavel>
            ))}
          </ul>
        </AreaSelecao>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={
            excluir.length === 1 ? "Excluir esta inspeção?" : `Excluir ${excluir.length} inspeções?`
          }
          texto="Respostas, fotos e as ações abertas a partir dela são apagadas junto."
          quantidade={excluir.length}
          excluir={() => apagarInspecoes(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setAviso(m);
            selecao.sair();
            void carregar();
          }}
        />
      )}
      {abrir && (
        <Inspecao
          key={abrir}
          id={abrir}
          empreiteiros={emps.filter((e) => e.ativo)}
          onFechar={() => onAbrir(null)}
          onMudou={(msg) => {
            if (msg) setAviso(msg);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function NovaInspecao({
  obra,
  emps,
  onCancelar,
  onCriada,
}: {
  obra: string;
  emps: Emp[];
  onCancelar: () => void;
  onCriada: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [locais, setLocais] = useState<Awaited<ReturnType<typeof listarLocais>>>([]);
  const [modelo, setModelo] = useState("");
  const [local, setLocal] = useState("");
  const [emp, setEmp] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    listarModelos()
      .then((m) => setModelos(m.filter((x) => x.ativo && x.itens.length)))
      .catch(() => undefined);
    listarLocais([obra])
      .then(setLocais)
      .catch(() => undefined);
  }, [obra]);
  const opcoesLocal = useMemo(
    () =>
      locais
        .filter((l) => l.tipo !== "unidade")
        .map((l) => ({ id: l.id, nome: nomeDoCaminho(caminhoDoLocal(locais, l.id)) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })),
    [locais],
  );
  const criar = async () => {
    const m = modelos.find((x) => x.id === modelo);
    if (!m) return setErro("Escolha o tema da inspeção.");
    setOcupado(true);
    try {
      const id = await criarInspecao({
        empreendimentoId: obra,
        modelo: m,
        localId: local || null,
        localTexto: opcoesLocal.find((l) => l.id === local)?.nome ?? "",
        empreiteiroId: emp || null,
        inspetorId: perfil.id,
      });
      onCriada(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar.");
      setOcupado(false);
    }
  };
  return (
    <section className="obra-card space-y-2 border-obra-laranja p-3" aria-label="Nova inspeção">
      <label className="obra-label">
        Tema
        <select
          className="obra-input mt-1"
          value={modelo}
          onChange={(e) => setModelo(e.target.value)}
        >
          <option value="">Escolha…</option>
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome} ({m.itens.length} itens)
            </option>
          ))}
        </select>
      </label>
      <label className="obra-label">
        Local (pavimento ou área)
        <select
          className="obra-input mt-1"
          value={local}
          onChange={(e) => setLocal(e.target.value)}
        >
          <option value="">Obra toda / canteiro</option>
          {opcoesLocal.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="obra-label">
        Empreiteiro da frente (opcional)
        <select className="obra-input mt-1" value={emp} onChange={(e) => setEmp(e.target.value)}>
          <option value="">—</option>
          {emps
            .filter((e) => e.ativo)
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
        </select>
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn min-h-12 flex-1"
          disabled={ocupado}
          onClick={() => void criar()}
        >
          Começar inspeção
        </button>
        <button type="button" className="obra-btn-claro min-h-12 px-3" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

// ───────────── ações, paralisações e reincidência ─────────────

type FiltroAcao = "abertas" | "atrasadas" | "aguardando" | "todas";

function Acoes({ obra, emps }: { obra: string; emps: Emp[] }) {
  const perfil = usePerfil();
  const gestor = gestorSst(perfil.papel);
  const [acoes, setAcoes] = useState<AcaoRow[] | null>(null);
  const [paral, setParal] = useState<ParalisacaoRow[]>([]);
  const [ncs, setNcs] = useState<Awaited<ReturnType<typeof respostasDaObra>>>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState<FiltroAcao>("abertas");
  const [tratando, setTratando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(async () => {
    try {
      const [a, p, r] = await Promise.all([
        listarAcoes(obra),
        listarParalisacoes(obra),
        respostasDaObra(obra),
      ]);
      setAcoes(a);
      setParal(p);
      setNcs(r);
      setUrls(await urlsArquivosSst(a.flatMap((x) => x.correcao_fotos)).catch(() => ({})));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const nomeEmp = (id: string | null) => emps.find((e) => e.id === id)?.nome ?? null;
  const visiveis = (acoes ?? []).filter((a) =>
    filtro === "todas"
      ? true
      : filtro === "atrasadas"
        ? acaoAtrasada(a, hoje)
        : filtro === "aguardando"
          ? a.status === "aguardando_verificacao"
          : a.status === "aberta" || a.status === "aguardando_verificacao",
  );
  const rein = useMemo(
    () =>
      reincidencias(
        ncs
          .filter((n) => n.resultado === "NC")
          .map((n) => ({
            inspecao_id: n.inspecao_id,
            empreiteiro: nomeEmp(n.empreiteiro_id),
            tema: n.tema,
          })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ncs, emps],
  );
  const porEmp = useMemo(
    () =>
      conformidadePor(
        ncs.map((n) => ({
          chave: nomeEmp(n.empreiteiro_id) ?? "Obra (própria)",
          resultado: n.resultado,
        })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ncs, emps],
  );
  const fazer = (p: Promise<unknown>) =>
    p
      .then(carregar)
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível."));
  const ativas = paral.filter((p) => !p.liberada_em);
  return (
    <div className="space-y-3">
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {ativas.length > 0 && (
        <section
          className="obra-card space-y-2 border-obra-nc p-3"
          aria-label="Frentes paralisadas"
        >
          <h3 className="flex items-center gap-2 font-extrabold text-obra-nc">
            <AlertOctagon className="h-5 w-5" aria-hidden /> Frentes paralisadas ({ativas.length})
          </h3>
          {ativas.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1">
                {p.descricao} · desde {dataBr(p.inicio.slice(0, 10))}
              </span>
              {gestor && (
                <button
                  type="button"
                  className="obra-btn min-h-11 px-3 text-sm"
                  onClick={() => {
                    const obs = window.prompt("Liberar a frente: o que foi corrigido?");
                    if (obs?.trim()) void fazer(liberarParalisacao(p.id, obs.trim()));
                  }}
                >
                  Liberar
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <div className="obra-card p-3">
        <Pilulas
          label="Situação das ações"
          opcoes={[
            { v: "abertas" as const, l: "Em aberto" },
            { v: "atrasadas" as const, l: "Atrasadas" },
            { v: "aguardando" as const, l: "A verificar" },
            { v: "todas" as const, l: "Todas" },
          ]}
          valor={filtro}
          onChange={setFiltro}
        />
      </div>
      {acoes === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhuma ação.</p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map((a) => {
            const atrasada = acaoAtrasada(a, hoje);
            return (
              <li key={a.id} className="obra-card space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-obra-suave">
                  <span>AC-{String(a.numero).padStart(4, "0")}</span>
                  {a.gravidade && (
                    <Etiqueta tom={TOM_GRAVIDADE[a.gravidade as Gravidade]}>
                      {ROTULO_GRAVIDADE[a.gravidade as Gravidade]}
                    </Etiqueta>
                  )}
                  {atrasada && <Etiqueta tom="nc">Atrasada</Etiqueta>}
                  <span className="ml-auto">
                    <Etiqueta
                      tom={
                        a.status === "concluida"
                          ? "ok"
                          : a.status === "cancelada"
                            ? "aberta"
                            : "andamento"
                      }
                    >
                      {ROTULO_ACAO[a.status as StatusAcao]}
                    </Etiqueta>
                  </span>
                </div>
                <p className="font-bold text-obra-grafite">{a.descricao}</p>
                <p className="text-xs text-obra-suave">
                  {nomeEmp(a.empreiteiro_id) ?? "Obra"}
                  {a.prazo ? ` · prazo ${dataBr(a.prazo)}` : ""}
                  {a.responsavel_texto ? ` · ${a.responsavel_texto}` : ""}
                  {a.notificada_em ? " · empreiteiro avisado por e-mail" : ""}
                </p>
                {a.correcao && <p>Correção: {a.correcao}</p>}
                {a.correcao_fotos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {a.correcao_fotos.map((f) =>
                      urls[f] ? (
                        <img
                          key={f}
                          src={urls[f]}
                          alt="Foto da correção"
                          className="h-20 w-20 rounded-lg object-cover"
                        />
                      ) : null,
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {a.status === "aberta" && trataSst(perfil.papel) && tratando !== a.id && (
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3"
                      onClick={() => setTratando(a.id)}
                    >
                      Registrar correção
                    </button>
                  )}
                  {gestor && a.status === "aguardando_verificacao" && (
                    <>
                      <button
                        type="button"
                        className="obra-btn min-h-11 px-3"
                        onClick={() => void fazer(atualizarAcao(a.id, { status: "concluida" }))}
                      >
                        Verificada: concluir
                      </button>
                      <button
                        type="button"
                        className="obra-btn-claro min-h-11 px-3"
                        onClick={() => void fazer(atualizarAcao(a.id, { status: "aberta" }))}
                      >
                        Devolver
                      </button>
                    </>
                  )}
                  {gestor && (a.status === "aberta" || a.status === "aguardando_verificacao") && (
                    <button
                      type="button"
                      className="obra-link min-h-11 text-obra-nc"
                      onClick={() => {
                        if (window.confirm("Cancelar esta ação?"))
                          void fazer(atualizarAcao(a.id, { status: "cancelada" }));
                      }}
                    >
                      Cancelar
                    </button>
                  )}
                </div>
                {tratando === a.id && (
                  <Correcao
                    acao={a}
                    onFeito={() => {
                      setTratando(null);
                      void carregar();
                    }}
                    onCancelar={() => setTratando(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(rein.length > 0 || porEmp.length > 0) && (
        <section
          className="obra-card space-y-2 p-3 text-sm"
          aria-label="Reincidência e conformidade"
        >
          <h3 className="font-extrabold text-obra-grafite">Conformidade por empreiteiro</h3>
          <ul className="space-y-1">
            {porEmp.map((c) => (
              <li key={c.chave} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{c.chave}</span>
                <span
                  className={`font-bold tabular-nums ${c.pct < 80 ? "text-obra-nc" : "text-obra-ok"}`}
                >
                  {c.pct.toLocaleString("pt-BR")}%
                </span>
                <span className="text-xs text-obra-suave">({c.respondidos} itens)</span>
              </li>
            ))}
          </ul>
          {rein.length > 0 && (
            <>
              <h3 className="font-extrabold text-obra-nc">Reincidência</h3>
              <ul className="space-y-1">
                {rein.map((r) => (
                  <li key={`${r.empreiteiro}-${r.tema}`}>
                    {r.empreiteiro ?? "Obra (própria)"} · {r.tema}: não conformidade em{" "}
                    {r.inspecoes} inspeções
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Correcao({
  acao,
  onFeito,
  onCancelar,
}: {
  acao: AcaoRow;
  onFeito: () => void;
  onCancelar: () => void;
}) {
  const perfil = usePerfil();
  const [texto, setTexto] = useState("");
  const [fotos, setFotos] = useState<{ id: string; src: string }[]>([]);
  const [erro, setErro] = useState("");
  const enviar = async (arquivos: File[]) => {
    for (const a of arquivos) {
      const caminho = await enviarArquivoSst({
        empresaId: perfil.empresaId,
        obraId: acao.empreendimento_id,
        pasta: `acoes/${acao.id}`,
        arquivo: a,
      });
      const u = await urlsArquivosSst([caminho]);
      setFotos((f) => [...f, { id: caminho, src: u[caminho] ?? "" }]);
    }
  };
  const salvar = async () => {
    if (!fotos.length) return setErro("Anexe a foto da correção.");
    try {
      await atualizarAcao(acao.id, {
        status: "aguardando_verificacao",
        correcao: texto.trim(),
        correcao_fotos: fotos.map((f) => f.id),
      });
      onFeito();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <label className="obra-label">
        O que foi feito
        <textarea
          className="obra-input mt-1 min-h-14"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      <CampoFotos
        fotos={fotos}
        onAdicionar={enviar}
        onRemover={(id) => setFotos((f) => f.filter((x) => x.id !== id))}
        exigida
        rotulo="Foto da correção"
      />
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="obra-btn min-h-11 flex-1" onClick={() => void salvar()}>
          Enviar para verificação
        </button>
        <button type="button" className="obra-btn-claro min-h-11 px-3" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ───────────── modelos (gestão SST) ─────────────

function Modelos() {
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(
    () =>
      listarModelos()
        .then(setModelos)
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const fazer = (p: Promise<unknown>) =>
    p
      .then(carregar)
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível salvar."));
  if (!modelos) return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;
  return (
    <div className="space-y-2">
      <AvisoModelo />
      <p className="text-sm text-obra-suave">
        Os modelos base trazem a NR e o assunto de cada item. Confira com o SESMT/responsável
        técnico e detalhe o subitem na referência, se quiser. Mudanças valem para as próximas
        inspeções.
      </p>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn-claro min-h-11 px-3"
        onClick={() => {
          const nome = window.prompt("Nome do novo modelo");
          if (nome?.trim())
            void fazer(
              salvarModelo(null, { tema: "outro", nome: nome.trim(), descricao: "", ativo: true }),
            );
        }}
      >
        <Plus className="h-4 w-4" aria-hidden /> Novo modelo
      </button>
      <ul className="space-y-2">
        {modelos.map((m) => (
          <li key={m.id} className="obra-card space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="min-w-0 flex-1 text-left font-bold text-obra-grafite"
                aria-expanded={aberto === m.id}
                onClick={() => setAberto(aberto === m.id ? null : m.id)}
              >
                {m.nome}{" "}
                <span className="text-xs font-normal text-obra-suave">
                  ({m.itens.length} itens)
                </span>
              </button>
              {m.semeado && <Etiqueta tom="aberta">Modelo base</Etiqueta>}
              <label className="flex min-h-11 items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={m.ativo}
                  onChange={(e) =>
                    void fazer(
                      salvarModelo(m.id, {
                        tema: m.tema,
                        nome: m.nome,
                        descricao: m.descricao,
                        ativo: e.target.checked,
                      }),
                    )
                  }
                />
                Ativo
              </label>
            </div>
            {aberto === m.id && (
              <div className="space-y-2">
                {m.itens.map((i) => (
                  <ItemModelo
                    key={i.id}
                    item={i}
                    onSalvar={(c) => void fazer(salvarItemModelo(i.id, { ...i, ...c }))}
                    onApagar={() => void fazer(apagarItemModelo(i.id))}
                  />
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    onClick={() =>
                      void fazer(
                        salvarItemModelo(null, {
                          modelo_id: m.id,
                          ordem: (m.itens.at(-1)?.ordem ?? 0) + 1,
                          texto: "Novo item",
                          referencia_nr: "",
                          gravidade_padrao: "media",
                        }),
                      )
                    }
                  >
                    <Plus className="h-4 w-4" aria-hidden /> Item
                  </button>
                  <button
                    type="button"
                    className="obra-link min-h-11 text-obra-nc"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Apagar o modelo "${m.nome}"? As inspeções feitas continuam.`,
                        )
                      )
                        void fazer(apagarModelo(m.id));
                    }}
                  >
                    Apagar modelo
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemModelo({
  item,
  onSalvar,
  onApagar,
}: {
  item: Modelo["itens"][number];
  onSalvar: (c: { texto: string; referencia_nr: string; gravidade_padrao: string }) => void;
  onApagar: () => void;
}) {
  const [texto, setTexto] = useState(item.texto);
  const [ref, setRef] = useState(item.referencia_nr);
  const [g, setG] = useState(item.gravidade_padrao);
  const mudou = texto !== item.texto || ref !== item.referencia_nr || g !== item.gravidade_padrao;
  return (
    <div className="space-y-1 rounded-xl bg-obra-fundo p-2">
      <textarea
        className="obra-input min-h-12 text-sm"
        aria-label="Texto do item"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <div className="grid grid-cols-[1fr_9rem_auto] gap-2">
        <input
          className="obra-input text-sm"
          aria-label="Referência da NR"
          placeholder="NR e item"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
        <select
          className="obra-input text-sm"
          aria-label="Gravidade padrão"
          value={g}
          onChange={(e) => setG(e.target.value)}
        >
          {(Object.keys(ROTULO_GRAVIDADE) as Gravidade[]).map((x) => (
            <option key={x} value={x}>
              {ROTULO_GRAVIDADE[x]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Apagar item"
          onClick={onApagar}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {mudou && (
        <button
          type="button"
          className="obra-btn min-h-11 w-full text-sm"
          disabled={!texto.trim()}
          onClick={() =>
            onSalvar({ texto: texto.trim(), referencia_nr: ref.trim(), gravidade_padrao: g })
          }
        >
          Salvar item
        </button>
      )}
    </div>
  );
}
