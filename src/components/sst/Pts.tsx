// Permissão de trabalho (PT) com análise de risco (APR): tipo (altura, espaço confinado, a quente,
// eletricidade, içamento), serviço, local, turno (até 24 h), etapas com riscos e medidas,
// pré-requisitos marcados, equipe (só aptos com o treinamento do tipo válido até o fim da PT),
// assinaturas no celular do emitente, do executante e do responsável; emitir, encerrar e cancelar.
// Só a Segurança do Trabalho emite; os demais da obra consultam.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Plus, Trash2, X } from "lucide-react";
import { baixarArquivo } from "@/lib/pdf";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { SignaturePad } from "@/components/SignaturePad";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import {
  APR_PT,
  CHECKLIST_PT,
  gestorSst,
  situacaoPt,
  TIPOS_PT,
  tipoPt,
  validarEquipePt,
  type EtapaApr,
  type TipoPt,
} from "@/lib/sst";
import {
  definirEquipePt,
  listarPts,
  listarTrabalhadores,
  mudarPt,
  salvarPt,
  type Pt,
  type Trabalhador,
} from "@/lib/sst-store";
import { SemObra, SeloSituacao } from "./comum";

const ROTULO_PT: Record<string, { l: string; tom: "ok" | "nc" | "andamento" | "aberta" }> = {
  rascunho: { l: "Rascunho", tom: "aberta" },
  agendada: { l: "Emitida (agendada)", tom: "andamento" },
  vigente: { l: "Vigente", tom: "ok" },
  vencida: { l: "Vencida (encerrar)", tom: "nc" },
  encerrada: { l: "Encerrada", tom: "aberta" },
  cancelada: { l: "Cancelada", tom: "aberta" },
};
// datetime-local ↔ ISO (no fuso do aparelho)
const paraInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const deInput = (v: string) => new Date(v).toISOString();
const hora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

type Assinatura = { nome: string; imagem: string; em: string };
type Assinaturas = Partial<Record<"emitente" | "executante" | "responsavel", Assinatura>>;
const PAPEIS_ASS = [
  ["emitente", "Emitente (Segurança do Trabalho)"],
  ["executante", "Executante (pela equipe)"],
  ["responsavel", "Responsável pela área/serviço"],
] as const;

export function Pts({
  abrir,
  onAbrir,
}: {
  abrir: string | null;
  onAbrir: (id: string | null) => void;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const gestor = gestorSst(perfil.papel);
  const [lista, setLista] = useState<Pt[] | null>(null);
  const [trabs, setTrabs] = useState<Trabalhador[]>([]);
  const [emps, setEmps] = useState<{ id: string; nome: string; ativo: boolean }[]>([]);
  const [novo, setNovo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  const carregar = useCallback(async () => {
    if (!obra) return;
    try {
      const [p, t] = await Promise.all([listarPts(obra), listarTrabalhadores()]);
      setLista(p);
      setTrabs(t);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra]);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then(setEmps)
      .catch(() => undefined);
  }, [carregar]);
  if (!obra) return <SemObra />;
  const agora = new Date().toISOString();
  const aberta = abrir ? lista?.find((p) => p.id === abrir) : null;
  return (
    <div className="space-y-2">
      {gestor && (
        <button
          type="button"
          className="obra-btn min-h-12 w-full sm:w-auto"
          onClick={() => setNovo(true)}
        >
          <Plus className="h-5 w-5" aria-hidden /> Nova PT
        </button>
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
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhuma permissão de trabalho nesta obra.
        </p>
      ) : (
        <ul className="space-y-2">
          {lista.map((p) => {
            const s = ROTULO_PT[situacaoPt(p, agora)] ?? ROTULO_PT["rascunho"]!;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className="obra-card block w-full space-y-1 p-3 text-left hover:border-obra-laranja"
                  onClick={() => onAbrir(p.id)}
                >
                  <span className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-obra-suave">
                    <span>PT-{String(p.numero).padStart(4, "0")}</span>
                    <span>· {tipoPt(p.tipo)?.l ?? p.tipo}</span>
                    <span className="ml-auto">
                      <Etiqueta tom={s.tom}>{s.l}</Etiqueta>
                    </span>
                  </span>
                  <span className="block font-bold text-obra-grafite">{p.servico}</span>
                  <span className="block text-xs text-obra-suave">
                    {hora(p.inicio)} até {hora(p.fim)}
                    {p.local_texto ? ` · ${p.local_texto}` : ""} · {p.equipe.length}{" "}
                    {p.equipe.length === 1 ? "pessoa" : "pessoas"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {(novo || aberta) && (
        <EditorPt
          key={aberta?.id ?? "nova"}
          pt={aberta ?? null}
          obra={obra}
          trabs={trabs.filter((t) => t.obras.includes(obra) && t.ativo)}
          emps={emps.filter((e) => e.ativo)}
          gestor={gestor}
          onFechar={() => {
            setNovo(false);
            onAbrir(null);
          }}
          onMudou={async (msg, id) => {
            if (msg) setAviso(msg);
            await carregar();
            setNovo(false);
            if (id) onAbrir(id);
          }}
        />
      )}
    </div>
  );
}

function EditorPt({
  pt,
  obra,
  trabs,
  emps,
  gestor,
  onFechar,
  onMudou,
}: {
  pt: Pt | null;
  obra: string;
  trabs: Trabalhador[];
  emps: { id: string; nome: string }[];
  gestor: boolean;
  onFechar: () => void;
  onMudou: (msg: string, id?: string) => Promise<void>;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const obraNome = atual?.nome ?? "";
  const rascunho = !pt || pt.status === "rascunho";
  const pode = gestor && rascunho;
  const agora = new Date();
  const fimTurno = new Date(agora.getTime() + 8 * 3600 * 1000);
  const [tipo, setTipo] = useState<TipoPt>((pt?.tipo as TipoPt) ?? "altura");
  const [servico, setServico] = useState(pt?.servico ?? "");
  const [local, setLocal] = useState(pt?.local_texto ?? "");
  const [emp, setEmp] = useState(pt?.empreiteiro_id ?? "");
  const [inicio, setInicio] = useState(paraInput(pt?.inicio ?? agora.toISOString()));
  const [fim, setFim] = useState(paraInput(pt?.fim ?? fimTurno.toISOString()));
  const [apr, setApr] = useState<EtapaApr[]>((pt?.apr as unknown as EtapaApr[]) ?? APR_PT.altura);
  const [check, setCheck] = useState<{ texto: string; ok: boolean }[]>(
    (pt?.checklist as unknown as { texto: string; ok: boolean }[]) ??
      CHECKLIST_PT.altura.map((texto) => ({ texto, ok: false })),
  );
  const [equipe, setEquipe] = useState<string[]>(pt?.equipe.map((e) => e.trabalhador_id) ?? []);
  const [ass, setAss] = useState<Assinaturas>(
    (pt?.assinaturas as unknown as Assinaturas) ?? {
      emitente: { nome: perfil.nome, imagem: "", em: "" },
    },
  );
  const [encerrar, setEncerrar] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const hoje = hojeLocal();

  const trocarTipo = (t: TipoPt) => {
    setTipo(t);
    if (!pt) {
      setApr(APR_PT[t]);
      setCheck(CHECKLIST_PT[t].map((texto) => ({ texto, ok: false })));
    }
  };
  const fimData = fim.slice(0, 10) || hoje;
  const problemas = useMemo(
    () =>
      new Map(
        validarEquipePt(
          tipo,
          fimData,
          trabs.map((t) => ({ id: t.id, nome: t.nome, situacao: t.situacao, docs: t.docs })),
        ).map((p) => [p.id, p.problemas]),
      ),
    [tipo, fimData, trabs],
  );
  const reqs = tipoPt(tipo)?.requisitos ?? [];

  const salvar = async (): Promise<string | null> => {
    setErro("");
    if (!servico.trim()) {
      setErro("Descreva o serviço.");
      return null;
    }
    const ruins = equipe.filter((id) => problemas.has(id));
    if (ruins.length) {
      setErro(
        `Tire da equipe: ${ruins.map((id) => `${trabs.find((t) => t.id === id)?.nome} (${problemas.get(id)!.join(", ")})`).join("; ")}.`,
      );
      return null;
    }
    const id = await salvarPt(pt?.id ?? null, obra, {
      tipo,
      servico: servico.trim(),
      local_texto: local.trim(),
      empreiteiro_id: emp || null,
      inicio: deInput(inicio),
      fim: deInput(fim),
      apr: apr.filter((a) => a.etapa.trim()) as never,
      checklist: check.filter((c) => c.texto.trim()) as never,
    });
    await definirEquipePt(id, equipe);
    return id;
  };
  const fazer = async (f: () => Promise<void>) => {
    setOcupado(true);
    try {
      await f();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };
  const emitir = () =>
    fazer(async () => {
      if (!equipe.length) return setErro("Inclua a equipe.");
      if (check.some((c) => !c.ok)) return setErro("Marque todos os pré-requisitos.");
      if (PAPEIS_ASS.some(([k]) => !ass[k]?.imagem || !ass[k]?.nome.trim()))
        return setErro(
          "Faltam assinaturas (nome e assinatura de emitente, executante e responsável).",
        );
      const id = await salvar();
      if (!id) return;
      await mudarPt(id, { status: "emitida", assinaturas: ass as never });
      await onMudou("PT emitida.", id);
    });

  const lerOnly = !pode;
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label="Permissão de trabalho"
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[40rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
            {pt ? `PT-${String(pt.numero).padStart(4, "0")}` : "Nova permissão de trabalho"}
          </h2>
          {pt && (
            <Etiqueta tom={ROTULO_PT[situacaoPt(pt, new Date().toISOString())]?.tom ?? "aberta"}>
              {ROTULO_PT[situacaoPt(pt, new Date().toISOString())]?.l ?? pt.status}
            </Etiqueta>
          )}
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-16">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="obra-label">
              Tipo
              <select
                className="obra-input mt-1"
                value={tipo}
                disabled={lerOnly || !!pt}
                onChange={(e) => trocarTipo(e.target.value as TipoPt)}
              >
                {TIPOS_PT.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.l} ({t.nr})
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Empreiteiro
              <select
                className="obra-input mt-1"
                value={emp}
                disabled={lerOnly}
                onChange={(e) => setEmp(e.target.value)}
              >
                <option value="">Equipe própria</option>
                {emps.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label sm:col-span-2">
              Serviço
              <input
                className="obra-input mt-1"
                value={servico}
                disabled={lerOnly}
                placeholder="Ex.: montagem de andaime na fachada leste"
                onChange={(e) => setServico(e.target.value)}
              />
            </label>
            <label className="obra-label sm:col-span-2">
              Local
              <input
                className="obra-input mt-1"
                value={local}
                disabled={lerOnly}
                onChange={(e) => setLocal(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Início
              <input
                type="datetime-local"
                className="obra-input mt-1"
                value={inicio}
                disabled={lerOnly}
                onChange={(e) => setInicio(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Fim (validade, até 24 h)
              <input
                type="datetime-local"
                className="obra-input mt-1"
                value={fim}
                disabled={lerOnly}
                onChange={(e) => setFim(e.target.value)}
              />
            </label>
          </div>

          <section className="space-y-2" aria-label="Análise de risco">
            <h3 className="font-extrabold text-obra-grafite">Análise de risco (APR)</h3>
            {apr.map((a, k) => (
              <div key={k} className="space-y-1 rounded-xl bg-obra-fundo p-2">
                <div className="flex gap-2">
                  <input
                    className="obra-input text-sm font-bold"
                    aria-label="Etapa"
                    placeholder="Etapa"
                    value={a.etapa}
                    disabled={lerOnly}
                    onChange={(e) =>
                      setApr((xs) =>
                        xs.map((x, j) => (j === k ? { ...x, etapa: e.target.value } : x)),
                      )
                    }
                  />
                  {!lerOnly && (
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label="Tirar etapa"
                      onClick={() => setApr((xs) => xs.filter((_, j) => j !== k))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <input
                  className="obra-input text-sm"
                  aria-label="Riscos"
                  placeholder="Riscos"
                  value={a.riscos}
                  disabled={lerOnly}
                  onChange={(e) =>
                    setApr((xs) =>
                      xs.map((x, j) => (j === k ? { ...x, riscos: e.target.value } : x)),
                    )
                  }
                />
                <textarea
                  className="obra-input min-h-12 text-sm"
                  aria-label="Medidas de controle"
                  placeholder="Medidas de controle"
                  value={a.medidas}
                  disabled={lerOnly}
                  onChange={(e) =>
                    setApr((xs) =>
                      xs.map((x, j) => (j === k ? { ...x, medidas: e.target.value } : x)),
                    )
                  }
                />
              </div>
            ))}
            {!lerOnly && (
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm"
                onClick={() => setApr((xs) => [...xs, { etapa: "", riscos: "", medidas: "" }])}
              >
                <Plus className="h-4 w-4" aria-hidden /> Etapa
              </button>
            )}
          </section>

          <section className="space-y-1" aria-label="Pré-requisitos">
            <h3 className="font-extrabold text-obra-grafite">Pré-requisitos</h3>
            {check.map((c, k) => (
              <label key={k} className="flex min-h-11 items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5"
                  checked={c.ok}
                  disabled={lerOnly}
                  onChange={(e) =>
                    setCheck((xs) =>
                      xs.map((x, j) => (j === k ? { ...x, ok: e.target.checked } : x)),
                    )
                  }
                />
                <span>{c.texto}</span>
              </label>
            ))}
            {!lerOnly && (
              <button
                type="button"
                className="obra-link min-h-11 text-sm"
                onClick={() => {
                  const t = window.prompt("Novo pré-requisito");
                  if (t?.trim()) setCheck((xs) => [...xs, { texto: t.trim(), ok: false }]);
                }}
              >
                + Pré-requisito
              </button>
            )}
          </section>

          <section className="space-y-2" aria-label="Equipe">
            <h3 className="font-extrabold text-obra-grafite">Equipe</h3>
            <p className="text-xs text-obra-suave">
              Só entra quem está apto
              {reqs.length
                ? ` e com ${reqs.map((r) => r.toUpperCase().replace("NR", "NR-")).join(", ")} válido até o fim da PT`
                : ""}
              .
            </p>
            {!trabs.length ? (
              <p className="text-sm text-obra-suave">
                Nenhum trabalhador ativo cadastrado nesta obra.
              </p>
            ) : (
              <ul className="space-y-1">
                {trabs.map((t) => {
                  const p = problemas.get(t.id);
                  const sel = equipe.includes(t.id);
                  if (lerOnly && !sel) return null;
                  return (
                    <li key={t.id}>
                      <label
                        className={`flex min-h-12 items-start gap-2 rounded-xl p-2 text-sm ${p ? "bg-obra-nc-fundo" : "bg-obra-fundo"}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-5 w-5"
                          checked={sel}
                          disabled={lerOnly || (!!p && !sel)}
                          onChange={(e) =>
                            setEquipe((xs) =>
                              e.target.checked ? [...xs, t.id] : xs.filter((x) => x !== t.id),
                            )
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-obra-grafite">
                            {t.nome}{" "}
                            <span className="font-normal text-obra-suave">· {t.funcao}</span>
                          </span>
                          {p && (
                            <span className="block text-xs font-bold text-obra-nc">
                              Bloqueado para esta PT: {p.join(", ")}
                            </span>
                          )}
                        </span>
                        <SeloSituacao s={t.situacao} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-3" aria-label="Assinaturas">
            <h3 className="font-extrabold text-obra-grafite">Assinaturas</h3>
            {PAPEIS_ASS.map(([k, l]) => (
              <div key={k} className="space-y-1">
                <p className="obra-label">{l}</p>
                {lerOnly ? (
                  ass[k] ? (
                    <div className="flex items-center gap-2 text-sm">
                      <img
                        src={ass[k]!.imagem}
                        alt={`Assinatura de ${ass[k]!.nome}`}
                        className="h-14 rounded-lg bg-white"
                      />
                      <span>
                        {ass[k]!.nome} · {hora(ass[k]!.em)}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-obra-suave">—</p>
                  )
                ) : (
                  <>
                    <input
                      className="obra-input text-sm"
                      aria-label={`Nome: ${l}`}
                      placeholder="Nome"
                      value={ass[k]?.nome ?? ""}
                      onChange={(e) =>
                        setAss((a) => ({
                          ...a,
                          [k]: {
                            nome: e.target.value,
                            imagem: a[k]?.imagem ?? "",
                            em: new Date().toISOString(),
                          },
                        }))
                      }
                    />
                    <SignaturePad
                      value={ass[k]?.imagem || null}
                      onChange={(v) =>
                        setAss((a) => ({
                          ...a,
                          [k]: {
                            nome: a[k]?.nome ?? "",
                            imagem: v ?? "",
                            em: new Date().toISOString(),
                          },
                        }))
                      }
                    />
                  </>
                )}
              </div>
            ))}
          </section>

          {pt && pt.status !== "rascunho" && (
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() =>
                void (async () => {
                  const { pdfPt } = await import("@/lib/sst-pdf");
                  const blob = await pdfPt({
                    empresa: perfil.empresaNome,
                    obra: obraNome,
                    pt,
                    empreiteiro: emps.find((e) => e.id === pt.empreiteiro_id)?.nome ?? "",
                    equipe: pt.equipe.map((e) => {
                      const t = trabs.find((x) => x.id === e.trabalhador_id);
                      return { nome: t?.nome ?? "—", funcao: t?.funcao ?? "" };
                    }),
                  });
                  baixarArquivo(blob, `PT-${String(pt.numero).padStart(4, "0")}.pdf`);
                })().catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."),
                )
              }
            >
              <FileText className="h-4 w-4" aria-hidden /> PDF da PT
            </button>
          )}
          {pt?.status === "encerrada" && (
            <p className="text-sm">
              Encerrada em {pt.encerrada_em ? dataBr(pt.encerrada_em.slice(0, 10)) : ""}:{" "}
              {pt.encerramento}
            </p>
          )}
          {pt?.status === "cancelada" && (
            <p className="text-sm text-obra-nc">Cancelada: {pt.motivo_cancelamento}</p>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          {pode && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="obra-btn min-h-12 flex-1"
                disabled={ocupado}
                onClick={() => void emitir()}
              >
                Emitir PT
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-12 px-3"
                disabled={ocupado}
                onClick={() =>
                  void fazer(async () => {
                    const id = await salvar();
                    if (id) await onMudou("Rascunho da PT salvo.", id);
                  })
                }
              >
                Salvar rascunho
              </button>
            </div>
          )}
          {gestor && pt?.status === "emitida" && (
            <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
              <label className="obra-label">
                Encerramento (como ficou o local, ocorrências)
                <textarea
                  className="obra-input mt-1 min-h-14"
                  value={encerrar}
                  onChange={(e) => setEncerrar(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="obra-btn min-h-12 flex-1"
                  disabled={ocupado || !encerrar.trim()}
                  onClick={() =>
                    void fazer(async () => {
                      await mudarPt(pt.id, { status: "encerrada", encerramento: encerrar.trim() });
                      await onMudou("PT encerrada.", pt.id);
                    })
                  }
                >
                  Encerrar PT
                </button>
                <button
                  type="button"
                  className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                  onClick={() => {
                    const m = window.prompt("Motivo do cancelamento");
                    if (m?.trim())
                      void fazer(async () => {
                        await mudarPt(pt.id, {
                          status: "cancelada",
                          motivo_cancelamento: m.trim(),
                        });
                        await onMudou("PT cancelada.", pt.id);
                      });
                  }}
                >
                  Cancelar PT
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
