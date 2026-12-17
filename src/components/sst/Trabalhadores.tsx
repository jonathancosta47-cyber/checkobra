// Trabalhadores da obra (próprios e de empreiteiros) com a situação calculada pelos documentos e
// pela função: apto, pendente ou bloqueado. A gestão SST vê CPF e ASO; o engenheiro cadastra e vê
// os treinamentos; os demais veem só a situação dos trabalhadores das suas obras.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import {
  cpfOculto,
  cpfValido,
  DOCS_TRABALHADOR,
  ehAso,
  gestorSst,
  mascararCpf,
  qrDoTrabalhador,
  ROTULO_SITUACAO,
  soDigitos,
  tipoDoc,
  trataSst,
  validadeSugerida,
  type Situacao,
} from "@/lib/sst";
import {
  abrirArquivoSst,
  apagarDocTrabalhador,
  apagarTrabalhador,
  enviarArquivoSst,
  lerCpf,
  listarRequisitos,
  listarTrabalhadores,
  salvarCpf,
  salvarDocTrabalhador,
  salvarTrabalhador,
  urlsArquivosSst,
  type Trabalhador,
} from "@/lib/sst-store";
import { SeloSituacao, SeloValidade } from "./comum";

type Empreiteiro = Awaited<ReturnType<typeof listarEmpreiteiros>>[number];

export function Trabalhadores() {
  const perfil = usePerfil();
  const { lista: obrasLista, atual } = useEmpreendimentos();
  const gestor = gestorSst(perfil.papel);
  const trata = trataSst(perfil.papel);
  const [lista, setLista] = useState<Trabalhador[] | null>(null);
  const [empreiteiros, setEmpreiteiros] = useState<Empreiteiro[]>([]);
  const [funcoes, setFuncoes] = useState<string[]>([]);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState("");
  const [fSit, setFSit] = useState<Situacao | "">("");
  const [fEmp, setFEmp] = useState<string>("");
  const [soObra, setSoObra] = useState(true);
  const [aberto, setAberto] = useState<string | "novo" | null>(null);
  const [erro, setErro] = useState("");
  const hoje = hojeLocal();
  const obras = useMemo(
    () => (obrasLista ?? []).map((o) => ({ id: o.id, nome: o.nome })),
    [obrasLista],
  );

  const carregar = useCallback(async () => {
    try {
      const l = await listarTrabalhadores();
      setLista(l);
      const caminhos = l.map((t) => t.foto_path).filter((x): x is string => !!x);
      urlsArquivosSst(caminhos)
        .then(setFotos)
        .catch(() => undefined);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os trabalhadores.");
    }
  }, []);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then(setEmpreiteiros)
      .catch(() => undefined);
    listarRequisitos()
      .then((r) => setFuncoes([...new Set(r.map((x) => x.funcao))].sort()))
      .catch(() => undefined);
  }, [carregar]);

  const nomeEmp = useMemo(() => new Map(empreiteiros.map((e) => [e.id, e.nome])), [empreiteiros]);
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (lista ?? []).filter(
      (t) =>
        (!soObra || !atual || t.obras.includes(atual.id)) &&
        (!fSit || t.situacao === fSit) &&
        (!fEmp || (fEmp === "proprio" ? !t.empreiteiro_id : t.empreiteiro_id === fEmp)) &&
        (!q || `${t.nome} ${t.funcao}`.toLowerCase().includes(q)),
    );
  }, [lista, busca, fSit, fEmp, soObra, atual]);
  const conta = useMemo(() => {
    const c: Record<Situacao, number> = { apto: 0, pendente: 0, bloqueado: 0 };
    for (const t of lista ?? [])
      if (!soObra || !atual || t.obras.includes(atual.id)) c[t.situacao]++;
    return c;
  }, [lista, soObra, atual]);
  const selecionado = aberto && aberto !== "novo" ? lista?.find((t) => t.id === aberto) : null;

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 flex-wrap gap-2 text-sm font-bold">
            {(["apto", "pendente", "bloqueado"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={fSit === s}
                onClick={() => setFSit(fSit === s ? "" : s)}
                className={`min-h-11 rounded-full border px-3 ${
                  fSit === s ? "border-obra-acao bg-obra-acao text-white" : "border-obra-borda"
                }`}
              >
                {ROTULO_SITUACAO[s]} ({conta[s]})
              </button>
            ))}
          </div>
          {trata && (
            <button
              type="button"
              className="obra-btn min-h-12 px-4"
              onClick={() => setAberto("novo")}
            >
              <Plus className="h-5 w-5" aria-hidden /> Trabalhador
            </button>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="relative block">
            <span className="sr-only">Buscar</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="field w-full pl-9 text-sm"
              placeholder="Nome ou função"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <select
            aria-label="Empresa"
            className="field w-full text-sm font-semibold"
            value={fEmp}
            onChange={(e) => setFEmp(e.target.value)}
          >
            <option value="">Todas as empresas</option>
            <option value="proprio">Próprios</option>
            {empreiteiros.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
          {atual && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={soObra}
                onChange={(e) => setSoObra(e.target.checked)}
              />
              Só de {atual.nome}
            </label>
          )}
        </div>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Nenhum trabalhador com estes filtros.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {visiveis.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="obra-card flex w-full items-start gap-3 p-3 text-left hover:border-obra-laranja"
                onClick={() => setAberto(t.id)}
              >
                {t.foto_path && fotos[t.foto_path] ? (
                  <img
                    src={fotos[t.foto_path]}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-obra-fundo">
                    <UserRound className="h-6 w-6 text-obra-suave" aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 font-bold text-obra-grafite">{t.nome}</span>
                    <SeloSituacao s={t.situacao} />
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {t.funcao || "Sem função"} ·{" "}
                    {t.empreiteiro_id
                      ? (nomeEmp.get(t.empreiteiro_id) ?? "Empreiteiro")
                      : "Próprio"}
                    {!t.ativo && " · inativo"}
                  </span>
                  {t.motivos.length > 0 && (
                    <span
                      className={`block text-xs font-bold ${t.situacao === "bloqueado" ? "text-obra-nc" : "text-obra-alerta"}`}
                    >
                      {t.motivos.join(" · ")}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {aberto && (
        <FichaTrabalhador
          key={aberto}
          t={selecionado ?? null}
          obras={obras}
          obraInicial={atual?.id ?? null}
          empreiteiros={empreiteiros}
          funcoes={funcoes}
          foto={selecionado?.foto_path ? (fotos[selecionado.foto_path] ?? null) : null}
          gestor={gestor}
          trata={trata}
          hoje={hoje}
          onFechar={() => setAberto(null)}
          onMudou={async (id) => {
            await carregar();
            if (id) setAberto(id);
          }}
        />
      )}
    </div>
  );
}

function FichaTrabalhador({
  t,
  obras,
  obraInicial,
  empreiteiros,
  funcoes,
  foto,
  gestor,
  trata,
  hoje,
  onFechar,
  onMudou,
}: {
  t: Trabalhador | null;
  obras: { id: string; nome: string }[];
  obraInicial: string | null;
  empreiteiros: Empreiteiro[];
  funcoes: string[];
  foto: string | null;
  gestor: boolean;
  trata: boolean;
  hoje: string;
  onFechar: () => void;
  onMudou: (id: string | null) => Promise<void>;
}) {
  const perfil = usePerfil();
  const [nome, setNome] = useState(t?.nome ?? "");
  const [funcao, setFuncao] = useState(t?.funcao ?? "");
  const [emp, setEmp] = useState(t?.empreiteiro_id ?? "");
  const [ativo, setAtivo] = useState(t?.ativo ?? true);
  const [obs, setObs] = useState(t?.observacao ?? "");
  const [obrasSel, setObrasSel] = useState<string[]>(
    t?.obras ?? (obraInicial ? [obraInicial] : []),
  );
  const [cpf, setCpf] = useState("");
  const [cpfOriginal, setCpfOriginal] = useState("");
  const [novaFoto, setNovaFoto] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const editar = trata;
  useEffect(() => {
    if (t && gestor)
      lerCpf(t.id)
        .then((c) => {
          setCpf(c ? mascararCpf(c) : "");
          setCpfOriginal(c);
        })
        .catch(() => undefined);
  }, [t, gestor]);

  const salvar = async () => {
    setErro("");
    if (!nome.trim()) return setErro("Informe o nome.");
    const d = soDigitos(cpf);
    if (gestor && d && !cpfValido(d)) return setErro("CPF inválido.");
    setOcupado(true);
    try {
      const foto_path = novaFoto
        ? await enviarArquivoSst({
            empresaId: perfil.empresaId,
            obraId: null,
            pasta: "fotos-trabalhadores",
            arquivo: novaFoto,
          })
        : undefined;
      const id = await salvarTrabalhador(
        t?.id ?? null,
        {
          nome,
          funcao,
          empreiteiro_id: emp || null,
          ativo,
          observacao: obs,
          ...(foto_path ? { foto_path } : {}),
        },
        obrasSel,
      );
      if (gestor && d !== cpfOriginal) await salvarCpf(id, d);
      await onMudou(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={t?.nome ?? "Novo trabalhador"}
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
            {t?.nome ?? "Novo trabalhador"}
          </h2>
          {t && <SeloSituacao s={t.situacao} />}
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-16">
          {t && t.motivos.length > 0 && (
            <p
              className={`rounded-xl p-3 text-sm font-bold ${t.situacao === "bloqueado" ? "bg-obra-nc-fundo text-obra-nc" : "bg-obra-alerta-fundo text-obra-alerta"}`}
            >
              {t.situacao === "bloqueado" ? "Bloqueado: " : "Pendente: "}
              {t.motivos.join(" · ")}
            </p>
          )}
          <section className="space-y-3" aria-label="Cadastro">
            {foto && (
              <img
                src={foto}
                alt={`Foto de ${t?.nome ?? ""}`}
                className="h-24 w-24 rounded-full object-cover"
              />
            )}
            <label className="obra-label">
              Nome
              <input
                className="obra-input mt-1"
                value={nome}
                disabled={!editar}
                onChange={(e) => setNome(e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="obra-label">
                Função
                <input
                  className="obra-input mt-1"
                  list="sst-funcoes"
                  value={funcao}
                  disabled={!editar}
                  onChange={(e) => setFuncao(e.target.value)}
                />
                <datalist id="sst-funcoes">
                  {funcoes.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </label>
              <label className="obra-label">
                Empresa
                <select
                  className="obra-input mt-1"
                  value={emp}
                  disabled={!editar}
                  onChange={(e) => setEmp(e.target.value)}
                >
                  <option value="">Próprio</option>
                  {empreiteiros
                    .filter((e) => e.ativo || e.id === emp)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {gestor ? (
              <label className="obra-label">
                CPF (só a Segurança do Trabalho vê)
                <input
                  className="obra-input mt-1"
                  inputMode="numeric"
                  autoComplete="off"
                  value={cpf}
                  placeholder="000.000.000-00"
                  onChange={(e) => setCpf(mascararCpf(soDigitos(e.target.value).slice(0, 11)))}
                />
              </label>
            ) : (
              cpfOriginal && <p className="text-sm text-obra-suave">CPF {cpfOculto(cpfOriginal)}</p>
            )}
            {obras.length > 0 && (
              <fieldset className="space-y-1">
                <legend className="obra-label">Obras</legend>
                {obras.map((o) => (
                  <label key={o.id} className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      disabled={!editar}
                      checked={obrasSel.includes(o.id)}
                      onChange={(e) =>
                        setObrasSel((s) =>
                          e.target.checked ? [...s, o.id] : s.filter((x) => x !== o.id),
                        )
                      }
                    />
                    {o.nome}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                disabled={!editar}
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
              />
              Ativo na obra
            </label>
            <label className="obra-label">
              Observação
              <textarea
                className="obra-input mt-1 min-h-16"
                value={obs}
                disabled={!editar}
                onChange={(e) => setObs(e.target.value)}
              />
            </label>
            {editar && (
              <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
                {novaFoto
                  ? `Foto: ${novaFoto.name}`
                  : t?.foto_path
                    ? "Trocar a foto"
                    : "Foto do trabalhador"}
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  onChange={(e) => setNovaFoto(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
            {erro && (
              <p role="alert" className="obra-alerta-erro">
                {erro}
              </p>
            )}
            {editar && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="obra-btn min-h-12 flex-1"
                  disabled={ocupado}
                  onClick={() => void salvar()}
                >
                  {ocupado ? "Salvando…" : t ? "Salvar" : "Cadastrar"}
                </button>
                {t && gestor && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                    aria-label={`Apagar ${t.nome}`}
                    onClick={() => {
                      if (!window.confirm(`Apagar ${t.nome} e os documentos dele?`)) return;
                      void apagarTrabalhador(t.id)
                        .then(async () => {
                          onFechar();
                          await onMudou(null);
                        })
                        .catch((e: unknown) =>
                          setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                        );
                    }}
                  >
                    <Trash2 className="h-5 w-5" aria-hidden />
                  </button>
                )}
              </div>
            )}
          </section>
          {t && <Cracha t={t} empresa={perfil.empresaNome} />}
          {t && <Documentos t={t} gestor={gestor} hoje={hoje} onMudou={() => void onMudou(t.id)} />}
        </div>
      </div>
    </div>
  );
}

function Documentos({
  t,
  gestor,
  hoje,
  onMudou,
}: {
  t: Trabalhador;
  gestor: boolean;
  hoje: string;
  onMudou: () => void;
}) {
  const perfil = usePerfil();
  const [novo, setNovo] = useState(false);
  const [tipo, setTipo] = useState(gestor ? "aso_periodico" : "nr18_admissional");
  const [emissao, setEmissao] = useState(hoje);
  const [validade, setValidade] = useState(validadeSugerida(tipo, hoje) ?? "");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const docs = [...t.docs].sort(
    (a, b) => (b.emissao ?? "").localeCompare(a.emissao ?? "") || a.tipo.localeCompare(b.tipo),
  );
  const mudarBase = (tp: string, em: string) => {
    setTipo(tp);
    setEmissao(em);
    setValidade(validadeSugerida(tp, em) ?? "");
  };
  const salvar = async () => {
    setErro("");
    if (validade && emissao && validade < emissao)
      return setErro("A validade vem antes da emissão.");
    setOcupado(true);
    try {
      await salvarDocTrabalhador(
        t.id,
        { tipo, emissao: emissao || null, validade: validade || null, observacao: obs.trim() },
        arquivo ? { empresaId: perfil.empresaId, arquivo } : null,
      );
      setNovo(false);
      setArquivo(null);
      setObs("");
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar o documento.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section className="space-y-2" aria-label="Documentos">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <FileText className="h-5 w-5" aria-hidden /> Documentos
      </h3>
      {!gestor && (
        <p className="text-xs text-obra-suave">
          O ASO é dado de saúde: só a Segurança do Trabalho vê. A situação acima já considera o ASO.
        </p>
      )}
      {docs.length === 0 ? (
        <p className="text-sm text-obra-suave">Nenhum documento.</p>
      ) : (
        <ul className="divide-y divide-obra-borda text-sm">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-obra-grafite">
                  {tipoDoc(d.tipo)?.l ?? d.tipo}
                </span>
                <span className="text-xs text-obra-suave">
                  {d.emissao ? `emitido ${dataBr(d.emissao)}` : ""}
                  {d.validade ? ` · vale até ${dataBr(d.validade)}` : ""}
                  {d.observacao ? ` · ${d.observacao}` : ""}
                </span>
              </span>
              <SeloValidade validade={d.validade} hoje={hoje} />
              {d.arquivo_path && (
                <button
                  type="button"
                  className="obra-link min-h-11 text-sm"
                  onClick={() => void abrirArquivoSst(d.arquivo_path!)}
                >
                  Abrir
                </button>
              )}
              {gestor && (
                <button
                  type="button"
                  className="obra-icone-btn"
                  aria-label={`Apagar ${tipoDoc(d.tipo)?.l ?? d.tipo}`}
                  onClick={() => {
                    if (window.confirm("Apagar este documento?"))
                      void apagarDocTrabalhador(d).then(onMudou);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {gestor && !novo && (
        <button
          type="button"
          className="obra-btn-claro min-h-11 w-full text-sm"
          onClick={() => setNovo(true)}
        >
          <Plus className="h-4 w-4" aria-hidden /> Documento (ASO, treinamento, OS)
        </button>
      )}
      {gestor && novo && (
        <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
          <label className="obra-label">
            Tipo
            <select
              className="obra-input mt-1"
              value={tipo}
              onChange={(e) => mudarBase(e.target.value, emissao)}
            >
              {(["aso", "treinamento", "os"] as const).map((g) => (
                <optgroup
                  key={g}
                  label={
                    g === "aso"
                      ? "ASO (NR-07)"
                      : g === "treinamento"
                        ? "Treinamentos"
                        : "Ordem de serviço"
                  }
                >
                  {DOCS_TRABALHADOR.filter((x) => x.grupo === g).map((x) => (
                    <option key={x.v} value={x.v}>
                      {x.l}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Emissão
              <input
                type="date"
                className="obra-input mt-1"
                value={emissao}
                onChange={(e) => mudarBase(tipo, e.target.value)}
              />
            </label>
            <label className="obra-label">
              Validade
              <input
                type="date"
                className="obra-input mt-1"
                value={validade}
                onChange={(e) => setValidade(e.target.value)}
              />
            </label>
          </div>
          {tipoDoc(tipo)?.meses && (
            <p className="text-xs text-obra-suave">
              Validade sugerida: {tipoDoc(tipo)!.meses} meses (modelo). Confira no documento.
            </p>
          )}
          <label className="obra-label">
            Observação
            <input
              className="obra-input mt-1"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
            />
          </label>
          <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
            {arquivo
              ? arquivo.name
              : ehAso(tipo)
                ? "Arquivo do ASO (fica sigiloso)"
                : "Arquivo (foto ou PDF)"}
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            />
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
              disabled={ocupado}
              onClick={() => void salvar()}
            >
              Salvar documento
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setNovo(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// Crachá com QR (presença no DDS pela câmera). Só identifica o trabalhador; não leva CPF.
function Cracha({ t, empresa }: { t: Trabalhador; empresa: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    void import("qrcode")
      .then((Q) => Q.toDataURL(qrDoTrabalhador(t.id), { margin: 1, width: 240 }))
      .then(setQr)
      .catch(() => setQr(""));
  }, [t.id]);
  if (!qr) return null;
  return (
    <section
      className="flex items-center gap-3 rounded-2xl border border-obra-borda p-3"
      aria-label="Crachá"
    >
      <img src={qr} alt={`QR do crachá de ${t.nome}`} className="h-28 w-28" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-extrabold text-obra-grafite">{t.nome}</p>
        <p className="text-obra-suave">{t.funcao}</p>
        <p className="text-xs text-obra-suave">{empresa}</p>
        <p className="mt-1 text-xs text-obra-suave">
          Imprima ou mostre na tela: o QR marca presença no DDS.
        </p>
      </div>
    </section>
  );
}
