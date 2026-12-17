// EPI (NR-06): catálogo com CA, validade do CA, troca periódica e item do estoque; ficha por
// trabalhador com entregas, trocas e devoluções (assinatura no celular ou foto); baixa automática no
// Estoque quando o módulo está liberado; alertas de CA vencido e de troca vencida.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, FileText, Plus, X } from "lucide-react";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { baixarArquivo } from "@/lib/pdf";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { SignaturePad } from "@/components/SignaturePad";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { gestorSst, saldoEpi, situacaoEpi, trataSst } from "@/lib/sst";
import {
  itensDoEstoque,
  listarEpis,
  listarMovsEpi,
  listarTrabalhadores,
  registrarEpi,
  salvarEpi,
  type EpiMovRow,
  type EpiRow,
  type Trabalhador,
} from "@/lib/sst-store";
import { SemObra } from "./comum";

type Secao = "fichas" | "catalogo";

export function Epi() {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const podeCatalogo = gestorSst(perfil.papel) || perfil.papel === "almoxarife";
  const [secao, setSecao] = useState<Secao>("fichas");
  const [epis, setEpis] = useState<EpiRow[]>([]);
  const carregarEpis = useCallback(
    () =>
      listarEpis()
        .then(setEpis)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    void carregarEpis();
  }, [carregarEpis]);
  return (
    <div className="space-y-3">
      <div className="obra-card p-3">
        <Pilulas
          label="EPI"
          opcoes={[
            { v: "fichas" as const, l: "Fichas e entregas" },
            { v: "catalogo" as const, l: "Catálogo de EPI" },
          ]}
          valor={secao}
          onChange={setSecao}
        />
      </div>
      {secao === "catalogo" ? (
        <Catalogo epis={epis} pode={podeCatalogo} onMudou={() => void carregarEpis()} />
      ) : !atual ? (
        <SemObra />
      ) : (
        <Fichas obra={atual.id} epis={epis.filter((e) => e.ativo)} />
      )}
    </div>
  );
}

function Fichas({ obra, epis }: { obra: string; epis: EpiRow[] }) {
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const pode = trataSst(perfil.papel) || perfil.papel === "almoxarife";
  const [trabs, setTrabs] = useState<Trabalhador[]>([]);
  const [movs, setMovs] = useState<EpiMovRow[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const carregar = useCallback(async () => {
    try {
      const [t, m] = await Promise.all([listarTrabalhadores(), listarMovsEpi(obra)]);
      setTrabs(t.filter((x) => x.obras.includes(obra) && x.ativo));
      setMovs(m);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const epiPorId = useMemo(() => new Map(epis.map((e) => [e.id, e])), [epis]);
  // por trabalhador × EPI: saldo, última entrega e alertas
  const fichas = useMemo(() => {
    const m = new Map<string, Map<string, EpiMovRow[]>>();
    for (const x of movs ?? []) {
      const t = m.get(x.trabalhador_id) ?? new Map<string, EpiMovRow[]>();
      t.set(x.epi_id, [...(t.get(x.epi_id) ?? []), x]);
      m.set(x.trabalhador_id, t);
    }
    return m;
  }, [movs]);
  const alertas = (tid: string) => {
    const r: string[] = [];
    for (const [eid, ms] of fichas.get(tid) ?? []) {
      const e = epiPorId.get(eid);
      if (!e || saldoEpi(ms as never) <= 0) continue;
      const ultima =
        ms
          .filter((x) => x.tipo !== "devolucao")
          .map((x) => x.data)
          .sort()
          .pop() ?? null;
      const s = situacaoEpi(
        { ca_validade: e.ca_validade, troca_dias: e.troca_dias, ultima_entrega: ultima },
        hoje,
      );
      if (s.caVencido) r.push(`${e.nome}: CA vencido`);
      if (s.trocaVencida) r.push(`${e.nome}: trocar (desde ${dataBr(s.proximaTroca)})`);
    }
    return r;
  };
  const trab = aberto ? trabs.find((t) => t.id === aberto) : null;
  return (
    <div className="space-y-2">
      {epis.some((e) => e.ca_validade && e.ca_validade < hoje) && (
        <p className="obra-card flex items-center gap-2 border-obra-nc p-3 text-sm font-bold text-obra-nc">
          <AlertTriangle className="h-4 w-4" aria-hidden /> EPI com CA vencido no catálogo:{" "}
          {epis
            .filter((e) => e.ca_validade && e.ca_validade < hoje)
            .map((e) => e.nome)
            .join(", ")}
        </p>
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
      {movs === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !trabs.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhum trabalhador ativo nesta obra.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {trabs.map((t) => {
            const a = alertas(t.id);
            const n = [...(fichas.get(t.id)?.values() ?? [])].filter(
              (ms) => saldoEpi(ms as never) > 0,
            ).length;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  className="obra-card block w-full space-y-1 p-3 text-left hover:border-obra-laranja"
                  onClick={() => setAberto(t.id)}
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 font-bold text-obra-grafite">{t.nome}</span>
                    {a.length > 0 && <Etiqueta tom="nc">{a.length} alerta(s)</Etiqueta>}
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {t.funcao || "Sem função"} · {n} EPI com o trabalhador
                  </span>
                  {a.length > 0 && (
                    <span className="block text-xs font-bold text-obra-nc">{a.join(" · ")}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {trab && (
        <FichaEpi
          trab={trab}
          obra={obra}
          epis={epis}
          movs={[...(fichas.get(trab.id)?.values() ?? [])].flat()}
          pode={pode}
          baixar={liberado("estoque")}
          onFechar={() => setAberto(null)}
          onMudou={async (msg) => {
            setAviso(msg);
            await carregar();
          }}
        />
      )}
    </div>
  );
}

function FichaEpi({
  trab,
  obra,
  epis,
  movs,
  pode,
  baixar,
  onFechar,
  onMudou,
}: {
  trab: Trabalhador;
  obra: string;
  epis: EpiRow[];
  movs: EpiMovRow[];
  pode: boolean;
  baixar: boolean;
  onFechar: () => void;
  onMudou: (msg: string) => Promise<void>;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const [epi, setEpi] = useState(epis[0]?.id ?? "");
  const [tipo, setTipo] = useState<"entrega" | "troca" | "devolucao">("entrega");
  const [qtd, setQtd] = useState("1");
  const [data, setData] = useState(hojeLocal());
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const nomeEpi = (id: string) => epis.find((e) => e.id === id)?.nome ?? "EPI";
  const registrar = async () => {
    const e = epis.find((x) => x.id === epi);
    const q = Number(qtd.replace(",", "."));
    if (!e) return setErro("Escolha o EPI.");
    if (!(q > 0)) return setErro("Quantidade?");
    if (!assinatura && !foto) return setErro("Colha a assinatura do trabalhador ou tire uma foto.");
    if (e.ca_validade && e.ca_validade < data && tipo !== "devolucao")
      return setErro(`O CA de ${e.nome} está vencido: atualize no catálogo antes de entregar.`);
    setOcupado(true);
    setErro("");
    try {
      const r = await registrarEpi({
        empresaId: perfil.empresaId,
        empreendimentoId: obra,
        trabalhador: { id: trab.id, nome: trab.nome },
        epi: e,
        tipo,
        quantidade: q,
        data,
        assinatura,
        foto,
        observacao: obs.trim(),
        baixarEstoque: baixar,
      });
      const est =
        r.estoque === "feito"
          ? " Baixa feita no estoque."
          : r.estoque === "sem_item"
            ? " (EPI sem item do estoque: sem baixa.)"
            : r.estoque === "desligado"
              ? ""
              : ` Baixa no estoque não feita: ${r.estoque}`;
      setAssinatura(null);
      setFoto(null);
      setObs("");
      await onMudou(
        `${tipo === "devolucao" ? "Devolução" : tipo === "troca" ? "Troca" : "Entrega"} de ${e.nome} registrada.${est}`,
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível registrar.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha de EPI de ${trab.nome}`}
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[34rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
            EPI · {trab.nome}
          </h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-16">
          <section aria-label="Histórico">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 font-extrabold text-obra-grafite">Ficha</h3>
              {movs.length > 0 && (
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                  onClick={() =>
                    void (async () => {
                      const [{ pdfFichaEpi }, emps] = await Promise.all([
                        import("@/lib/sst-pdf"),
                        listarEmpreiteiros().catch(() => []),
                      ]);
                      const blob = await pdfFichaEpi({
                        empresa: perfil.empresaNome,
                        obra: atual?.nome ?? "",
                        trabalhador: {
                          nome: trab.nome,
                          funcao: trab.funcao,
                          empresa: trab.empreiteiro_id
                            ? (emps.find((e) => e.id === trab.empreiteiro_id)?.nome ?? "")
                            : "Própria",
                        },
                        movs: movs.map((m) => ({
                          ...m,
                          quantidade: Number(m.quantidade),
                          epi: nomeEpi(m.epi_id),
                        })),
                      });
                      baixarArquivo(
                        blob,
                        `ficha-epi-${trab.nome.replace(/\W+/g, "-").toLowerCase()}.pdf`,
                      );
                    })().catch((e: unknown) =>
                      setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."),
                    )
                  }
                >
                  <FileText className="h-4 w-4" aria-hidden /> Ficha (PDF)
                </button>
              )}
            </div>
            {!movs.length ? (
              <p className="text-sm text-obra-suave">Nenhuma entrega registrada.</p>
            ) : (
              <ul className="divide-y divide-obra-borda text-sm">
                {[...movs]
                  .sort((a, b) => b.data.localeCompare(a.data))
                  .map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <b>{dataBr(m.data)}</b> ·{" "}
                        {m.tipo === "devolucao"
                          ? "Devolução"
                          : m.tipo === "troca"
                            ? "Troca"
                            : "Entrega"}{" "}
                        de {Number(m.quantidade).toLocaleString("pt-BR")} {nomeEpi(m.epi_id)}
                        {m.ca ? ` · CA ${m.ca}` : ""}
                        {m.est_movimento_id ? " · baixa no estoque" : ""}
                      </span>
                      {m.assinatura && (
                        <img src={m.assinatura} alt="Assinatura" className="h-8 rounded bg-white" />
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </section>
          {pode && (
            <section
              className="space-y-2 rounded-2xl border border-obra-borda p-3"
              aria-label="Registrar"
            >
              <h3 className="font-extrabold text-obra-grafite">Registrar</h3>
              {!epis.length ? (
                <p className="text-sm text-obra-suave">Cadastre os EPIs no Catálogo de EPI.</p>
              ) : (
                <>
                  <div role="group" aria-label="Tipo" className="grid grid-cols-3 gap-2">
                    {(["entrega", "troca", "devolucao"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={tipo === t}
                        onClick={() => setTipo(t)}
                        className={`min-h-11 rounded-xl border text-sm font-bold ${tipo === t ? "border-obra-acao bg-obra-acao text-white" : "border-obra-borda"}`}
                      >
                        {t === "devolucao" ? "Devolução" : t === "troca" ? "Troca" : "Entrega"}
                      </button>
                    ))}
                  </div>
                  <label className="obra-label">
                    EPI
                    <select
                      className="obra-input mt-1"
                      value={epi}
                      onChange={(e) => setEpi(e.target.value)}
                    >
                      {epis.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.nome}
                          {e.ca ? ` (CA ${e.ca})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="obra-label">
                      Quantidade
                      <input
                        className="obra-input mt-1"
                        inputMode="decimal"
                        value={qtd}
                        onChange={(e) => setQtd(e.target.value)}
                      />
                    </label>
                    <label className="obra-label">
                      Data
                      <input
                        type="date"
                        className="obra-input mt-1"
                        value={data}
                        onChange={(e) => setData(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="obra-label">
                    Observação
                    <input
                      className="obra-input mt-1"
                      value={obs}
                      onChange={(e) => setObs(e.target.value)}
                    />
                  </label>
                  <p className="obra-label">Assinatura do trabalhador</p>
                  <SignaturePad value={assinatura} onChange={setAssinatura} />
                  <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
                    {foto ? `Foto: ${foto.name}` : "Ou tire uma foto da entrega"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {baixar && tipo !== "devolucao" && (
                    <p className="text-xs text-obra-suave">
                      Se o EPI estiver ligado a um item do estoque, a saída é lançada no
                      almoxarifado da obra.
                    </p>
                  )}
                  {erro && (
                    <p role="alert" className="obra-alerta-erro">
                      {erro}
                    </p>
                  )}
                  <button
                    type="button"
                    className="obra-btn min-h-12 w-full"
                    disabled={ocupado}
                    onClick={() => void registrar()}
                  >
                    {ocupado ? "Registrando…" : "Registrar"}
                  </button>
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Catalogo({ epis, pode, onMudou }: { epis: EpiRow[]; pode: boolean; onMudou: () => void }) {
  const { liberado } = useAssinatura();
  const [itens, setItens] = useState<Awaited<ReturnType<typeof itensDoEstoque>>>([]);
  const [editando, setEditando] = useState<
    (Omit<Partial<EpiRow>, "id"> & { id: string | null }) | null
  >(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  useEffect(() => {
    if (liberado("estoque"))
      itensDoEstoque()
        .then(setItens)
        .catch(() => undefined);
  }, [liberado]);
  const salvar = async () => {
    if (!editando?.nome?.trim()) return setErro("Nome do EPI?");
    try {
      await salvarEpi(editando.id, {
        nome: editando.nome.trim(),
        ca: (editando.ca ?? "").trim(),
        ca_validade: editando.ca_validade || null,
        troca_dias: editando.troca_dias || null,
        est_item_id: editando.est_item_id || null,
        ativo: editando.ativo ?? true,
      });
      setEditando(null);
      setErro("");
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <div className="space-y-2">
      {pode && !editando && (
        <button
          type="button"
          className="obra-btn min-h-12 w-full sm:w-auto"
          onClick={() => setEditando({ id: null, ativo: true })}
        >
          <Plus className="h-5 w-5" aria-hidden /> EPI
        </button>
      )}
      {editando && (
        <div className="obra-card space-y-2 border-obra-laranja p-3">
          <label className="obra-label">
            Nome
            <input
              className="obra-input mt-1"
              value={editando.nome ?? ""}
              onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Nº do CA
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                value={editando.ca ?? ""}
                onChange={(e) => setEditando({ ...editando, ca: e.target.value })}
              />
            </label>
            <label className="obra-label">
              Validade do CA
              <input
                type="date"
                className="obra-input mt-1"
                value={editando.ca_validade ?? ""}
                onChange={(e) => setEditando({ ...editando, ca_validade: e.target.value })}
              />
            </label>
            <label className="obra-label">
              Trocar a cada (dias)
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                value={editando.troca_dias ?? ""}
                onChange={(e) =>
                  setEditando({
                    ...editando,
                    troca_dias: Number(e.target.value.replace(/\D/g, "")) || null,
                  })
                }
              />
            </label>
            {itens.length > 0 && (
              <label className="obra-label">
                Item do estoque
                <select
                  className="obra-input mt-1"
                  value={editando.est_item_id ?? ""}
                  onChange={(e) =>
                    setEditando({ ...editando, est_item_id: e.target.value || null })
                  }
                >
                  <option value="">Sem baixa no estoque</option>
                  {itens.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nome} ({i.unidade})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={editando.ativo ?? true}
              onChange={(e) => setEditando({ ...editando, ativo: e.target.checked })}
            />
            Ativo
          </label>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1"
              onClick={() => void salvar()}
            >
              Salvar
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setEditando(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {!epis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhum EPI cadastrado.</p>
      ) : (
        <ul className="space-y-2">
          {epis.map((e) => (
            <li key={e.id} className="obra-card flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-obra-grafite">{e.nome}</span>
                <span className="text-xs text-obra-suave">
                  {e.ca ? `CA ${e.ca}` : "Sem CA"}
                  {e.ca_validade ? ` · até ${dataBr(e.ca_validade)}` : ""}
                  {e.troca_dias ? ` · troca a cada ${e.troca_dias} dias` : ""}
                  {e.est_item_id ? " · ligado ao estoque" : ""}
                  {!e.ativo ? " · inativo" : ""}
                </span>
              </span>
              {e.ca_validade && e.ca_validade < hoje && <Etiqueta tom="nc">CA vencido</Etiqueta>}
              {pode && (
                <button
                  type="button"
                  className="obra-link min-h-11"
                  onClick={() => setEditando({ ...e })}
                >
                  Editar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
