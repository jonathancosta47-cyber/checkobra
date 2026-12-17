// Pessoas (RH): o mesmo cadastro dos trabalhadores do SST, com o que o ponto precisa — vínculo
// (próprio bate ponto; terceiro só tem acesso ao canteiro), matrícula, CBO, admissão, escala, CNO
// padrão, situação, login para bater ponto no celular e PIN do totem. CPF só o RH vê.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { cpfValido, mascararCpf, soDigitos } from "@/lib/sst";
import { mascararCno } from "@/lib/ponto";
import {
  lerCpf,
  listarTrabalhadores,
  salvarCpf,
  salvarTrabalhador,
  type Trabalhador,
} from "@/lib/sst-store";
import {
  definirPin,
  listarCnos,
  listarEscalas,
  listarPessoasGp,
  perfisTrabalhador,
  salvarPessoaGp,
  type CnoRow,
  type PessoaGpRow,
} from "@/lib/gp-store";

type Linha = Trabalhador & { gp: PessoaGpRow | null };
const SITUACOES = [
  { v: "ativo", l: "Ativo" },
  { v: "afastado", l: "Afastado" },
  { v: "desligado", l: "Desligado" },
] as const;

export function Pessoas() {
  const { atual } = useEmpreendimentos();
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [emps, setEmps] = useState<{ id: string; nome: string; ativo: boolean }[]>([]);
  const [escalas, setEscalas] = useState<{ id: string; nome: string }[]>([]);
  const [cnos, setCnos] = useState<CnoRow[]>([]);
  const [logins, setLogins] = useState<{ id: string; nome: string }[]>([]);
  const [busca, setBusca] = useState("");
  const [fVinc, setFVinc] = useState<"" | "proprio" | "terceiro">("");
  const [soObra, setSoObra] = useState(true);
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    try {
      const [t, g] = await Promise.all([listarTrabalhadores(), listarPessoasGp()]);
      const porId = new Map(g.map((x) => [x.trabalhador_id, x]));
      setLista(t.map((x) => ({ ...x, gp: porId.get(x.id) ?? null })));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, []);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then(setEmps)
      .catch(() => undefined);
    listarEscalas()
      .then((e) => setEscalas(e.filter((x) => x.ativa)))
      .catch(() => undefined);
    listarCnos()
      .then(setCnos)
      .catch(() => undefined);
    perfisTrabalhador()
      .then(setLogins)
      .catch(() => undefined);
  }, [carregar]);
  const nomeEmp = useMemo(() => new Map(emps.map((e) => [e.id, e.nome])), [emps]);
  const vinc = (l: Linha) => l.gp?.vinculo ?? (l.empreiteiro_id ? "terceiro" : "proprio");
  const visiveis = (lista ?? []).filter((l) => {
    const q = busca.trim().toLowerCase();
    return (
      (!soObra || !atual || l.obras.includes(atual.id)) &&
      (!fVinc || vinc(l) === fVinc) &&
      (!q || `${l.nome} ${l.funcao} ${l.gp?.matricula ?? ""}`.toLowerCase().includes(q))
    );
  });
  const sel = aberto && aberto !== "novo" ? (lista ?? []).find((l) => l.id === aberto) : null;
  return (
    <div className="space-y-3">
      <div className="obra-card space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="field w-full pl-9 text-sm"
              placeholder="Nome, função ou matrícula"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="obra-btn min-h-12 px-4"
            onClick={() => setAberto("novo")}
          >
            <Plus className="h-5 w-5" aria-hidden /> Pessoa
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Vínculo"
            className="field text-sm font-semibold"
            value={fVinc}
            onChange={(e) => setFVinc(e.target.value as typeof fVinc)}
          >
            <option value="">Próprios e terceiros</option>
            <option value="proprio">Próprios (ponto)</option>
            <option value="terceiro">Terceiros (acesso)</option>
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
      ) : !visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Ninguém com estes filtros.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {visiveis.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className="obra-card block w-full space-y-1 p-3 text-left hover:border-obra-laranja"
                onClick={() => setAberto(l.id)}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-bold text-obra-grafite">{l.nome}</span>
                  <Etiqueta tom={vinc(l) === "proprio" ? "andamento" : "aberta"}>
                    {vinc(l) === "proprio" ? "Próprio" : "Terceiro"}
                  </Etiqueta>
                  {l.gp && l.gp.situacao !== "ativo" && (
                    <Etiqueta tom="nc">
                      {l.gp.situacao === "afastado" ? "Afastado" : "Desligado"}
                    </Etiqueta>
                  )}
                </span>
                <span className="block text-xs text-obra-suave">
                  {[
                    l.funcao,
                    l.empreiteiro_id ? nomeEmp.get(l.empreiteiro_id) : "Própria",
                    l.gp?.matricula && `mat. ${l.gp.matricula}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {!l.gp && (
                  <span className="block text-xs font-bold text-obra-laranja-texto">
                    Completar dados do ponto
                  </span>
                )}
                {l.gp?.vinculo === "proprio" && !l.gp.escala_id && (
                  <span className="block text-xs font-bold text-obra-nc">Sem escala</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {aberto && (
        <Ficha
          key={aberto}
          l={sel ?? null}
          obraInicial={atual?.id ?? null}
          emps={emps.filter((e) => e.ativo || e.id === sel?.empreiteiro_id)}
          escalas={escalas}
          cnos={cnos}
          logins={logins.filter(
            (x) => !(lista ?? []).some((l) => l.gp?.perfil_id === x.id && l.id !== sel?.id),
          )}
          onFechar={() => setAberto(null)}
          onSalvo={async (msg) => {
            setAviso(msg);
            setAberto(null);
            await carregar();
          }}
        />
      )}
    </div>
  );
}

function Ficha({
  l,
  obraInicial,
  emps,
  escalas,
  cnos,
  logins,
  onFechar,
  onSalvo,
}: {
  l: Linha | null;
  obraInicial: string | null;
  emps: { id: string; nome: string }[];
  escalas: { id: string; nome: string }[];
  cnos: CnoRow[];
  logins: { id: string; nome: string }[];
  onFechar: () => void;
  onSalvo: (msg: string) => Promise<void>;
}) {
  const { lista: obrasLista } = useEmpreendimentos();
  const perfil = usePerfil();
  const [nome, setNome] = useState(l?.nome ?? "");
  const [funcao, setFuncao] = useState(l?.funcao ?? "");
  const [emp, setEmp] = useState(l?.empreiteiro_id ?? "");
  const [vinculo, setVinculo] = useState<"proprio" | "terceiro">(
    (l?.gp?.vinculo as "proprio" | "terceiro") ?? (l?.empreiteiro_id ? "terceiro" : "proprio"),
  );
  const [cpf, setCpf] = useState("");
  const [cpfOrig, setCpfOrig] = useState("");
  const [matricula, setMatricula] = useState(l?.gp?.matricula ?? "");
  const [cbo, setCbo] = useState(l?.gp?.cbo ?? "");
  const [admissao, setAdmissao] = useState(l?.gp?.admissao ?? "");
  const [deslig, setDeslig] = useState(l?.gp?.desligamento ?? "");
  const [situacao, setSituacao] = useState(l?.gp?.situacao ?? "ativo");
  const [escala, setEscala] = useState(l?.gp?.escala_id ?? "");
  const [cno, setCno] = useState(l?.gp?.cno_padrao_id ?? "");
  const [login, setLogin] = useState(l?.gp?.perfil_id ?? "");
  const [obras, setObras] = useState<string[]>(l?.obras ?? (obraInicial ? [obraInicial] : []));
  const [pin, setPin] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (l)
      lerCpf(l.id)
        .then((c) => {
          setCpf(c ? mascararCpf(c) : "");
          setCpfOrig(c);
        })
        .catch(() => undefined);
  }, [l]);
  const proprio = vinculo === "proprio";
  const salvar = async () => {
    setErro("");
    if (!nome.trim()) return setErro("Nome?");
    const d = soDigitos(cpf);
    if (d && !cpfValido(d)) return setErro("CPF inválido.");
    if (proprio && !matricula.trim())
      return setErro(
        "Funcionário próprio precisa de matrícula (usada no totem e nos arquivos do ponto).",
      );
    if (cbo && !/^\d{4}-?\d{2}$/.test(cbo.trim())) return setErro("CBO no formato 0000-00.");
    if (pin && !/^\d{4,8}$/.test(pin)) return setErro("O PIN tem de 4 a 8 números.");
    if (situacao === "desligado" && !deslig) return setErro("Informe a data do desligamento.");
    setOcupado(true);
    try {
      const id = await salvarTrabalhador(
        l?.id ?? null,
        {
          nome,
          funcao,
          empreiteiro_id: emp || null,
          ativo: situacao !== "desligado",
          observacao: l?.observacao ?? "",
        },
        obras,
      );
      if (d !== cpfOrig) await salvarCpf(id, d);
      await salvarPessoaGp(id, {
        vinculo,
        matricula: matricula.trim() || null,
        cbo: cbo.trim(),
        admissao: admissao || null,
        desligamento: deslig || null,
        situacao,
        escala_id: escala || null,
        cno_padrao_id: cno || null,
        perfil_id: login || null,
      });
      if (proprio && pin) await definirPin(id, pin);
      await onSalvo(`${nome.trim()} salvo.${pin ? " PIN do totem definido." : ""}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  const cnosDasObras = cnos.filter((c) => obras.includes(c.empreendimento_id) && c.ativo);
  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={l?.nome ?? "Nova pessoa"}
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[36rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
            {l?.nome ?? "Nova pessoa"}
          </h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-3 p-4 pb-28">
          <div role="group" aria-label="Vínculo" className="grid grid-cols-2 gap-2">
            {(["proprio", "terceiro"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vinculo === v}
                onClick={() => setVinculo(v)}
                className={`min-h-12 rounded-xl border text-sm font-bold ${vinculo === v ? "border-obra-acao bg-obra-acao text-white" : "border-obra-borda"}`}
              >
                {v === "proprio" ? "Próprio (bate ponto)" : "Terceiro (acesso ao canteiro)"}
              </button>
            ))}
          </div>
          <label className="obra-label">
            Nome
            <input
              className="obra-input mt-1"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Função
              <input
                className="obra-input mt-1"
                value={funcao}
                onChange={(e) => setFuncao(e.target.value)}
              />
            </label>
            <label className="obra-label">
              CBO
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                placeholder="7152-10"
                value={cbo}
                onChange={(e) => setCbo(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Empresa
              <select
                className="obra-input mt-1"
                value={emp}
                onChange={(e) => {
                  setEmp(e.target.value);
                  if (e.target.value) setVinculo("terceiro");
                }}
              >
                <option value="">Própria</option>
                {emps.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              CPF (só o RH vê)
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                autoComplete="off"
                value={cpf}
                onChange={(e) => setCpf(mascararCpf(soDigitos(e.target.value).slice(0, 11)))}
              />
            </label>
          </div>
          {proprio && (
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Matrícula
                <input
                  className="obra-input mt-1"
                  value={matricula}
                  onChange={(e) => setMatricula(e.target.value)}
                />
              </label>
              <label className="obra-label">
                Admissão
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={admissao ?? ""}
                  onChange={(e) => setAdmissao(e.target.value)}
                />
              </label>
              <label className="obra-label col-span-2">
                Escala
                <select
                  className="obra-input mt-1"
                  value={escala}
                  onChange={(e) => setEscala(e.target.value)}
                >
                  <option value="">—</option>
                  {escalas.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Situação
              <select
                className="obra-input mt-1"
                value={situacao}
                onChange={(e) => setSituacao(e.target.value)}
              >
                {SITUACOES.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.l}
                  </option>
                ))}
              </select>
            </label>
            {situacao === "desligado" && (
              <label className="obra-label">
                Desligamento
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={deslig ?? ""}
                  onChange={(e) => setDeslig(e.target.value)}
                />
              </label>
            )}
          </div>
          <fieldset className="space-y-1">
            <legend className="obra-label">Obras</legend>
            {(obrasLista ?? []).map((o) => (
              <label key={o.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={obras.includes(o.id)}
                  onChange={(e) =>
                    setObras((s) => (e.target.checked ? [...s, o.id] : s.filter((x) => x !== o.id)))
                  }
                />
                {o.nome}
              </label>
            ))}
          </fieldset>
          {cnosDasObras.length > 0 && (
            <label className="obra-label">
              CNO padrão
              <select
                className="obra-input mt-1"
                value={cno}
                onChange={(e) => setCno(e.target.value)}
              >
                <option value="">Pelo local da marcação</option>
                {cnosDasObras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {mascararCno(c.cno)} {c.descricao}
                  </option>
                ))}
              </select>
            </label>
          )}
          {proprio && (
            <section
              className="space-y-2 rounded-xl bg-obra-fundo p-3"
              aria-label="Como bate o ponto"
            >
              <p className="text-sm font-bold text-obra-grafite">Como bate o ponto</p>
              <label className="obra-label">
                Login no celular (papel Trabalhador)
                <select
                  className="obra-input mt-1"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                >
                  <option value="">Sem login (só no totem)</option>
                  {logins.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
              </label>
              {perfil.papel === "admin_empresa" && (
                <p className="text-xs text-obra-suave">
                  Para criar o login, convide a pessoa em Empresa › Equipe com o papel Trabalhador e
                  depois ligue aqui.
                </p>
              )}
              <label className="obra-label">
                {l?.gp?.pin_hash ? "Trocar o PIN do totem" : "PIN do totem (4 a 8 números)"}
                <input
                  className="obra-input mt-1"
                  inputMode="numeric"
                  autoComplete="new-password"
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(soDigitos(e.target.value).slice(0, 8))}
                />
              </label>
            </section>
          )}
          {!proprio && (
            <p className="rounded-xl bg-obra-fundo p-3 text-xs text-obra-suave">
              Terceiro não bate ponto: a portaria registra entrada e saída no canteiro, e o acesso
              depende da situação no SST (ASO, treinamentos e integração).
            </p>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
        </div>
        <div className="fixed inset-x-0 bottom-0 border-t border-obra-borda bg-obra-card p-3 sm:left-auto sm:w-[36rem]">
          <button
            type="button"
            className="obra-btn min-h-12 w-full"
            disabled={ocupado}
            onClick={() => void salvar()}
          >
            {ocupado ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
