// Painel master › Assinante: plano e situação (trocar, prorrogar teste, suspender, reativar,
// cancelar — com confirmação e motivo), grade de módulos (do plano / extra até data / bloqueado),
// limites com exceções, uso atual, usuários (nome, e-mail, papel, último acesso) e auditoria.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Confirmar, Secao } from "@/components/admin/comum";
import { dataHora } from "@/components/admin/formato";
import { ListaAuditoria } from "@/components/admin/ListaAuditoria";
import { Etiqueta } from "@/components/modulos";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { formatarTamanho } from "@/lib/bim";
import {
  GB,
  origemModulo,
  ROTULO_STATUS_ASSINATURA,
  TOM_STATUS_ASSINATURA,
  usoLimite,
  type StatusAssinatura,
} from "@/lib/assinatura";
import {
  atualizarAssinatura,
  definirExcecao,
  excecoesDaEmpresa,
  lerAssinatura,
  limitesDaEmpresa,
  listarAssinantes,
  listarAuditoria,
  listarModulosCatalogo,
  listarPlanoModulos,
  listarPlanos,
  salvarLimites,
  usoDaEmpresa,
  usuariosDaEmpresa,
  type AssinaturaRow,
  type AuditoriaRow,
  type EmpresaLimitesRow,
  type EmpresaModuloRow,
  type ModuloRow,
  type PlanoRow,
  type Uso,
  type Limites,
  type UsuarioEmpresa,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/assinantes/$empresaId")({
  head: () => ({ meta: [{ title: "Assinante — Painel master" }] }),
  component: Detalhe,
});

type Acao = null | {
  tipo: "suspender" | "reativar" | "cancelar" | "prorrogar" | "plano";
  extra?: string;
};

function Detalhe() {
  const { empresaId } = Route.useParams();
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [assinatura, setAssinatura] = useState<AssinaturaRow | null>(null);
  const [planos, setPlanos] = useState<PlanoRow[]>([]);
  const [planoModulos, setPlanoModulos] = useState<{ plano_id: string; modulo_chave: string }[]>(
    [],
  );
  const [catalogo, setCatalogo] = useState<ModuloRow[]>([]);
  const [excecoes, setExcecoes] = useState<EmpresaModuloRow[]>([]);
  const [limites, setLimites] = useState<EmpresaLimitesRow | null>(null);
  const [uso, setUso] = useState<(Uso & { limites: Limites }) | null>(null);
  const [usuarios, setUsuarios] = useState<UsuarioEmpresa[]>([]);
  const [auditoria, setAuditoria] = useState<AuditoriaRow[]>([]);
  const [acao, setAcao] = useState<Acao>(null);
  const [erro, setErro] = useState("");
  const [novoPlano, setNovoPlano] = useState("");
  const [dias, setDias] = useState("7");

  const carregar = useCallback(async () => {
    try {
      const [lista, a, p, pm, c, ex, li, u, us, au] = await Promise.all([
        listarAssinantes(),
        lerAssinatura(empresaId),
        listarPlanos(),
        listarPlanoModulos(),
        listarModulosCatalogo(),
        excecoesDaEmpresa(empresaId),
        limitesDaEmpresa(empresaId),
        usoDaEmpresa(empresaId),
        usuariosDaEmpresa(empresaId),
        listarAuditoria({ empresaId, limite: 100 }),
      ]);
      const e = lista.find((x) => x.id === empresaId);
      setNome(e?.nome ?? "");
      setCnpj(e?.cnpj ?? "");
      setAssinatura(a);
      setPlanos(p);
      setPlanoModulos(pm);
      setCatalogo(c);
      setExcecoes(ex);
      setLimites(li);
      setUso(u);
      setUsuarios(us);
      setAuditoria(au);
      setNovoPlano(a?.plano_id ?? "");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  }, [empresaId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const hoje = hojeLocal();
  const anotar = (texto: string) =>
    `${assinatura?.observacoes ? `${assinatura.observacoes}\n` : ""}${dataBr(hoje)}: ${texto}`.slice(
      -4000,
    );

  const executar = async (motivo: string) => {
    if (!assinatura || !acao) return;
    if (acao.tipo === "suspender")
      await atualizarAssinatura(empresaId, {
        status: "suspensa",
        observacoes: anotar(`suspensa — ${motivo}`),
      });
    if (acao.tipo === "cancelar")
      await atualizarAssinatura(empresaId, {
        status: "cancelada",
        observacoes: anotar(`cancelada — ${motivo}`),
      });
    if (acao.tipo === "reativar")
      await atualizarAssinatura(empresaId, {
        status: "ativa",
        observacoes: anotar(`reativada — ${motivo}`),
      });
    if (acao.tipo === "prorrogar") {
      const base =
        assinatura.fim_teste && assinatura.fim_teste > hoje ? assinatura.fim_teste : hoje;
      const fim = somarDias(base, Math.max(1, Number(dias) || 7));
      await atualizarAssinatura(empresaId, {
        status: "teste",
        fim_teste: fim,
        observacoes: anotar(`teste prorrogado até ${dataBr(fim)} — ${motivo}`),
      });
    }
    if (acao.tipo === "plano") {
      const p = planos.find((x) => x.id === novoPlano);
      await atualizarAssinatura(empresaId, {
        plano_id: novoPlano,
        observacoes: anotar(`plano trocado para ${p?.nome ?? ""} — ${motivo}`),
      });
    }
    setAcao(null);
    await carregar();
  };

  if (erro) return <p className="obra-alerta-erro">{erro}</p>;
  if (!assinatura || !uso)
    return (
      <p role="status" className="text-center text-obra-suave">
        Carregando…
      </p>
    );
  const status = assinatura.status as StatusAssinatura;
  const plano = planos.find((p) => p.id === assinatura.plano_id);
  const doPlano = planoModulos
    .filter((x) => x.plano_id === assinatura.plano_id)
    .map((x) => x.modulo_chave);
  const regras = { catalogo, planoModulos: doPlano, excecoes, hoje };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/admin/assinantes" className="obra-icone-btn" aria-label="Voltar aos assinantes">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold text-obra-grafite">{nome}</h1>
          {cnpj && <p className="text-sm text-obra-suave">CNPJ {cnpj}</p>}
        </div>
        <Etiqueta tom={TOM_STATUS_ASSINATURA[status] ?? "aberta"}>
          {ROTULO_STATUS_ASSINATURA[status] ?? status}
        </Etiqueta>
      </div>

      <Secao titulo="Plano e situação">
        <div className="grid gap-3 md:grid-cols-4">
          <label className="obra-label md:col-span-2">
            Plano
            <div className="mt-1 flex gap-2">
              <select
                className="obra-input"
                value={novoPlano}
                onChange={(e) => setNovoPlano(e.target.value)}
              >
                {planos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {!p.ativo ? " (inativo)" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm"
                disabled={novoPlano === assinatura.plano_id}
                onClick={() => setAcao({ tipo: "plano" })}
              >
                Trocar
              </button>
            </div>
          </label>
          <label className="obra-label">
            Ciclo
            <select
              className="obra-input mt-1"
              value={assinatura.ciclo}
              onChange={(e) =>
                void atualizarAssinatura(empresaId, { ciclo: e.target.value }).then(carregar)
              }
            >
              <option value="mensal">Mensal</option>
              <option value="anual">Anual</option>
            </select>
          </label>
          <label className="obra-label">
            Vence em
            <input
              type="date"
              className="obra-input mt-1"
              defaultValue={assinatura.vence_em ?? ""}
              onBlur={(e) =>
                e.target.value !== (assinatura.vence_em ?? "") &&
                void atualizarAssinatura(empresaId, { vence_em: e.target.value || null }).then(
                  carregar,
                )
              }
            />
          </label>
        </div>
        <p className="text-sm text-obra-suave">
          Início {dataBr(assinatura.inicio)}
          {assinatura.status === "teste" && ` · teste até ${dataBr(assinatura.fim_teste)}`}
          {plano?.preco_mensal != null &&
            ` · ${plano.preco_mensal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}/mês`}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="obra-label w-28">
            Dias
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              value={dias}
              onChange={(e) => setDias(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button
            type="button"
            className="obra-btn-claro min-h-12 px-3 text-sm"
            onClick={() => setAcao({ tipo: "prorrogar" })}
          >
            Prorrogar teste
          </button>
          {status !== "ativa" && (
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3 text-sm"
              onClick={() => setAcao({ tipo: "reativar" })}
            >
              Reativar
            </button>
          )}
          {status !== "suspensa" && status !== "cancelada" && (
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3 text-sm text-obra-nc"
              onClick={() => setAcao({ tipo: "suspender" })}
            >
              Suspender
            </button>
          )}
          {status !== "cancelada" && (
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3 text-sm text-obra-nc"
              onClick={() => setAcao({ tipo: "cancelar" })}
            >
              Cancelar
            </button>
          )}
          {status !== "inadimplente" && status !== "cancelada" && (
            <button
              type="button"
              className="min-h-12 px-3 text-sm font-bold text-obra-suave"
              onClick={() =>
                void atualizarAssinatura(empresaId, {
                  status: "inadimplente",
                  observacoes: anotar("marcada como inadimplente"),
                }).then(carregar)
              }
            >
              Marcar inadimplente
            </button>
          )}
        </div>
        {assinatura.observacoes && (
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-obra-fundo p-3 text-xs text-obra-suave">
            {assinatura.observacoes}
          </pre>
        )}
      </Secao>

      <Secao titulo="Módulos">
        <GradeModulos
          empresaId={empresaId}
          catalogo={catalogo}
          regras={regras}
          excecoes={excecoes}
          onMudou={carregar}
        />
      </Secao>

      <Secao titulo="Limites e uso">
        <Limites_
          empresaId={empresaId}
          plano={plano}
          excecao={limites}
          uso={uso}
          onMudou={carregar}
        />
      </Secao>

      <Secao titulo={`Usuários (${usuarios.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="text-xs text-obra-suave">
              <tr>
                <th className="py-1">Nome</th>
                <th className="py-1">E-mail</th>
                <th className="py-1">Papel</th>
                <th className="py-1">Último acesso</th>
              </tr>
            </thead>
            <tbody>
              {usuarios.map((u) => (
                <tr
                  key={u.email}
                  className={`border-t border-obra-borda ${u.ativo ? "" : "opacity-50"}`}
                >
                  <td className="py-2">{u.nome || "—"}</td>
                  <td className="py-2">{u.email}</td>
                  <td className="py-2">{u.papel}</td>
                  <td className="py-2">{u.ultimo_acesso ? dataHora(u.ultimo_acesso) : "nunca"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {uso.convites_pendentes > 0 && (
          <p className="text-xs text-obra-suave">
            {uso.convites_pendentes} convite(s) pendente(s).
          </p>
        )}
      </Secao>

      <Secao titulo="Histórico (auditoria)">
        <ListaAuditoria itens={auditoria} />
      </Secao>

      {acao && (
        <Confirmar
          titulo={
            acao.tipo === "plano"
              ? "Trocar o plano"
              : acao.tipo === "prorrogar"
                ? `Prorrogar o teste em ${dias || 7} dias`
                : acao.tipo === "suspender"
                  ? "Suspender a assinatura"
                  : acao.tipo === "cancelar"
                    ? "Cancelar a assinatura"
                    : "Reativar a assinatura"
          }
          texto={
            acao.tipo === "suspender" || acao.tipo === "cancelar"
              ? "A empresa passa a ver o app em modo somente leitura (consulta e exporta, não grava)."
              : acao.tipo === "plano"
                ? `Os módulos passam a ser os do plano ${planos.find((p) => p.id === novoPlano)?.nome ?? ""} (as exceções continuam valendo).`
                : "A alteração vale na hora para todos os usuários da empresa."
          }
          rotulo="Confirmar"
          perigo={acao.tipo === "suspender" || acao.tipo === "cancelar"}
          onConfirmar={executar}
          onCancelar={() => setAcao(null)}
        />
      )}
    </div>
  );
}

function GradeModulos({
  empresaId,
  catalogo,
  regras,
  excecoes,
  onMudou,
}: {
  empresaId: string;
  catalogo: ModuloRow[];
  regras: Parameters<typeof origemModulo>[1];
  excecoes: EmpresaModuloRow[];
  onMudou: () => Promise<void>;
}) {
  const [edit, setEdit] = useState<null | {
    chave: string;
    estado: "plano" | "extra" | "bloqueado";
    ate: string;
    motivo: string;
  }>(null);
  const [erro, setErro] = useState("");
  const ROTULO = {
    essencial: "Essencial",
    plano: "Do plano",
    extra: "Extra",
    bloqueado: "Bloqueado",
    fora: "Fora do plano",
    desligado: "Desligado na plataforma",
  };
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-obra-borda">
        {catalogo
          .filter((m) => !m.essencial)
          .map((m) => {
            const o = origemModulo(m.chave, regras);
            const ex = excecoes.find((x) => x.modulo_chave === m.chave);
            return (
              <li key={m.chave} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-obra-grafite">{m.nome}</span>
                  <span className="block text-xs text-obra-suave">
                    {ROTULO[o]}
                    {ex?.valido_ate ? ` até ${dataBr(ex.valido_ate)}` : ""}
                    {ex?.motivo ? ` · ${ex.motivo}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-xs"
                  onClick={() =>
                    setEdit({
                      chave: m.chave,
                      estado: ex ? (ex.liberado ? "extra" : "bloqueado") : "plano",
                      ate: ex?.valido_ate ?? "",
                      motivo: ex?.motivo ?? "",
                    })
                  }
                >
                  Alterar
                </button>
              </li>
            );
          })}
      </ul>
      {edit && (
        <div className="space-y-3 rounded-xl bg-obra-fundo p-3">
          <p className="font-bold text-obra-grafite">
            {catalogo.find((m) => m.chave === edit.chave)?.nome}
          </p>
          <fieldset className="flex flex-wrap gap-3 text-sm">
            {(
              [
                ["plano", "Como no plano"],
                ["extra", "Liberado extra"],
                ["bloqueado", "Bloqueado"],
              ] as const
            ).map(([v, l]) => (
              <label key={v} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  className="h-5 w-5"
                  checked={edit.estado === v}
                  onChange={() => setEdit({ ...edit, estado: v })}
                />
                {l}
              </label>
            ))}
          </fieldset>
          {edit.estado !== "plano" && (
            <div className="grid gap-3 md:grid-cols-2">
              <label className="obra-label">
                Válido até (vazio = sem prazo)
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={edit.ate}
                  onChange={(e) => setEdit({ ...edit, ate: e.target.value })}
                />
              </label>
              <label className="obra-label">
                Motivo
                <input
                  className="obra-input mt-1"
                  value={edit.motivo}
                  placeholder="add-on, cortesia, teste…"
                  onChange={(e) => setEdit({ ...edit, motivo: e.target.value })}
                />
              </label>
            </div>
          )}
          {erro && <p className="text-xs text-obra-nc">{erro}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1"
              onClick={() =>
                void definirExcecao(
                  empresaId,
                  edit.chave,
                  edit.estado,
                  edit.ate || null,
                  edit.motivo,
                )
                  .then(onMudou)
                  .then(() => setEdit(null))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível salvar."),
                  )
              }
            >
              Salvar
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setEdit(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const CHAVES = [
  ["max_usuarios", "usuarios", "Usuários"],
  ["max_empreendimentos", "empreendimentos", "Empreendimentos"],
  ["max_modelos_bim", "modelos_bim", "Modelos BIM"],
  ["armazenamento_gb", "armazenamento_gb", "Armazenamento (GB)"],
] as const;

function Limites_({
  empresaId,
  plano,
  excecao,
  uso,
  onMudou,
}: {
  empresaId: string;
  plano: PlanoRow | undefined;
  excecao: EmpresaLimitesRow | null;
  uso: Uso & { limites: Limites };
  onMudou: () => Promise<void>;
}) {
  const inicial = () =>
    Object.fromEntries(
      CHAVES.map(([k]) => [k, excecao?.[k] == null ? "" : String(excecao[k])]),
    ) as Record<(typeof CHAVES)[number][0], string>;
  const [f, setF] = useState(inicial);
  const [motivo, setMotivo] = useState(excecao?.motivo ?? "");
  const [ok, setOk] = useState(false);
  const usoDe = (k: (typeof CHAVES)[number][1]) =>
    k === "usuarios"
      ? uso.usuarios + uso.convites_pendentes
      : k === "armazenamento_gb"
        ? uso.armazenamento_bytes / GB
        : uso[k];
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-xs text-obra-suave">
            <tr>
              <th className="py-1">Limite</th>
              <th className="py-1">Plano</th>
              <th className="py-1">Exceção (vazio = do plano; −1 = ilimitado)</th>
              <th className="py-1">Uso</th>
            </tr>
          </thead>
          <tbody>
            {CHAVES.map(([k, chaveUso, rotulo]) => {
              const u = usoLimite(
                usoDe(chaveUso),
                uso.limites[chaveUso] == null ? null : Number(uso.limites[chaveUso]),
              );
              const doPlano = plano?.[k];
              return (
                <tr key={k} className="border-t border-obra-borda">
                  <td className="py-2 font-bold text-obra-grafite">{rotulo}</td>
                  <td className="py-2">{doPlano == null ? "ilimitado" : String(doPlano)}</td>
                  <td className="py-2">
                    <input
                      className="field w-28 text-sm"
                      inputMode="decimal"
                      aria-label={`Exceção de ${rotulo}`}
                      value={f[k]}
                      onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^\d.-]/g, "") })}
                    />
                  </td>
                  <td className={`py-2 tabular-nums ${u.excedido ? "font-bold text-obra-nc" : ""}`}>
                    {chaveUso === "armazenamento_gb"
                      ? formatarTamanho(uso.armazenamento_bytes)
                      : u.uso}
                    {u.limite != null &&
                      ` de ${chaveUso === "armazenamento_gb" ? `${u.limite} GB` : u.limite}`}
                    {u.pct != null && ` (${u.pct}%)`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <label className="obra-label">
        Motivo da exceção
        <input
          className="obra-input mt-1"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="obra-btn-claro w-full"
        onClick={() =>
          void salvarLimites(empresaId, {
            max_usuarios: f.max_usuarios === "" ? null : Number(f.max_usuarios),
            max_empreendimentos:
              f.max_empreendimentos === "" ? null : Number(f.max_empreendimentos),
            max_modelos_bim: f.max_modelos_bim === "" ? null : Number(f.max_modelos_bim),
            armazenamento_gb: f.armazenamento_gb === "" ? null : Number(f.armazenamento_gb),
            motivo: motivo.trim(),
          })
            .then(onMudou)
            .then(() => {
              setOk(true);
              setTimeout(() => setOk(false), 2000);
            })
        }
      >
        {ok ? "Salvo ✓" : "Salvar exceções de limite"}
      </button>
    </div>
  );
}
