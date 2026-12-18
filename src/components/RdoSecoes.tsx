// Seções do RDO (tela /diario/$data): clima, efetivo, atividades, equipamentos, ocorrências,
// materiais, fotos e assinaturas. Cada uma salva na hora (os campos de texto do RDO têm autosave
// na tela). Com o RDO fechado, tudo fica só leitura.
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { IconeClima } from "@/components/IconeClima";
import { CampoFotos } from "@/components/CampoFotos";
import { SignaturePad } from "@/components/SignaturePad";
import { obterDiaObservado } from "@/lib/clima-store";
import {
  ATRIBUICAO_CLIMA,
  tempoDoCodigo,
  TURNOS,
  type RegraPraticavel,
  type Turno,
} from "@/lib/clima";
import {
  aplicarAutomatico,
  editarTurno,
  FUNCOES,
  ROTULO_OCORRENCIA,
  ROTULO_PAPEL_ASSINATURA,
  ROTULO_SITUACAO_EQUIP,
  sugerirPraticavel,
  totaisEfetivo,
  type ClimaRdo,
  type TarefaDoDia,
} from "@/lib/diario";
import {
  apagarAssinatura,
  apagarFilho,
  apagarFotoDiario,
  atualizarFilho,
  efetivoDoDiaAnterior,
  enviarFotoDiario,
  inserirFilhos,
  salvarAssinatura,
  type DiarioCompleto,
  lerConfigRdo,
} from "@/lib/diario-store";
import { lerNumero } from "@/lib/importar-cronograma";
import { useAssinatura } from "@/components/assinatura-contexto";
import { estoqueDoDiaDaObra } from "@/lib/estoque-store";
import { segurancaDoDia } from "@/lib/sst-store";
import { efetivoAgregado } from "@/lib/gp-store";
import { TIPOS_OCORRENCIA } from "@/lib/sst";

const ROTULO_OCORRENCIA_SST: Record<string, string> = Object.fromEntries(
  TIPOS_OCORRENCIA.map((t) => [t.v, t.l]),
);
import type { LinhaEstoqueDia } from "@/lib/estoque";
import { dataBr } from "@/lib/last-planner";
import { agendaParaRdo } from "@/lib/tarefas";
import { agendaDoDiaDaObra, listarPessoas as listarPessoasTarefas } from "@/lib/tarefas-store";

export type Atualizar = (f: (d: DiarioCompleto) => DiarioCompleto) => void;
type Erro = (msg: string) => void;

const br = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const numOuNulo = (s: string) => {
  const n = lerNumero(s);
  return n === null || Number.isNaN(n) ? null : n;
};

// Seção recolhível (cabeçalho com resumo; aberta por padrão nas mais usadas).
export function Secao({
  titulo,
  resumo,
  aberta = false,
  alerta = false,
  children,
}: {
  titulo: string;
  resumo?: string;
  aberta?: boolean;
  alerta?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={aberta} className="obra-card group overflow-hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold text-obra-grafite">{titulo}</span>
          {resumo && (
            <span
              className={`block truncate text-xs ${alerta ? "font-bold text-obra-nc" : "text-obra-suave"}`}
            >
              {resumo}
            </span>
          )}
        </span>
        <ChevronDown
          className="h-5 w-5 shrink-0 text-obra-suave transition group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-3 border-t border-obra-borda p-4">{children}</div>
    </details>
  );
}

// ───────────── clima ─────────────

const CONDICOES = [0, 1, 2, 3, 45, 51, 61, 63, 65, 80, 82, 95];

export function SecaoClima({
  rdo,
  clima,
  regra,
  empreendimentoId,
  somenteLeitura,
  onClima,
}: {
  rdo: DiarioCompleto;
  clima: ClimaRdo;
  regra: RegraPraticavel;
  empreendimentoId: string;
  somenteLeitura: boolean;
  onClima: (c: ClimaRdo, temps?: { temp_min: number | null; temp_max: number | null }) => void;
}) {
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");

  const buscar = async () => {
    setBuscando(true);
    setAviso("");
    const r = await obterDiaObservado(empreendimentoId, rdo.diario.data);
    setBuscando(false);
    if (!r.ok) {
      setAviso(`${r.erro} Preencha à mão.`);
      return;
    }
    const novo = aplicarAutomatico(clima, r.valor.dados, r.valor.obtido_em, regra);
    onClima(novo, {
      temp_min: rdo.diario.temp_min ?? r.valor.dados.tmin,
      temp_max: rdo.diario.temp_max ?? r.valor.dados.tmax,
    });
    if (r.valor.desatualizado) setAviso("Provedor indisponível: usado o último dado guardado.");
  };

  const turno = (t: Turno, campos: Parameters<typeof editarTurno>[2]) =>
    onClima(editarTurno(clima, t, campos, regra));
  const impraticaveis = clima.turnos.filter((t) => !t.praticavel).length;
  const auto = clima.automatico;

  return (
    <Secao
      titulo="Clima"
      aberta={!clima.confirmado && !somenteLeitura}
      alerta={impraticaveis > 0 || !clima.confirmado}
      resumo={
        (clima.confirmado ? "Confirmado" : "A confirmar") +
        (impraticaveis ? ` · ${impraticaveis} turno(s) impraticável(is)` : "") +
        (auto ? ` · ${auto.chuva.toLocaleString("pt-BR")} mm no dia` : "")
      }
    >
      {!somenteLeitura && (
        <button
          type="button"
          className="obra-btn-claro w-full text-sm"
          disabled={buscando}
          onClick={buscar}
        >
          <RefreshCw className={`h-5 w-5 ${buscando ? "animate-spin" : ""}`} aria-hidden />
          {buscando
            ? "Buscando o clima…"
            : auto
              ? "Atualizar clima automático"
              : "Buscar clima automático"}
        </button>
      )}
      {aviso && <p className="obra-aviso text-sm">{aviso}</p>}
      {auto ? (
        <p className="text-xs text-obra-suave">
          Automático obtido em {new Date(clima.obtido_em ?? "").toLocaleString("pt-BR")}: mín{" "}
          {br(auto.tmin)}° / máx {br(auto.tmax)}°, vento até {br(auto.ventoMax)} km/h, umidade{" "}
          {br(auto.umidade)}%.
        </p>
      ) : (
        <p className="text-xs text-obra-suave">
          Clima não obtido automaticamente: informe por turno.
        </p>
      )}

      <ul className="space-y-3">
        {clima.turnos.map((t) => {
          const def = TURNOS.find((x) => x.turno === t.turno)!;
          return (
            <li
              key={t.turno}
              className={`space-y-2 rounded-2xl p-3 ${t.praticavel ? "bg-obra-fundo" : "bg-obra-nc-fundo"}`}
            >
              <div className="flex items-center gap-2">
                <IconeClima codigo={t.condicao} className="h-6 w-6 text-obra-grafite" />
                <span className="flex-1 font-bold text-obra-grafite">
                  {def.rotulo}{" "}
                  <span className="text-xs font-normal text-obra-suave">
                    ({def.de}h–{def.ate}h)
                  </span>
                </span>
                <span
                  className={`text-xs font-bold ${t.alterado ? "text-obra-laranja-texto" : "text-obra-suave"}`}
                >
                  {t.alterado || !auto ? "Informado" : "Automático"}
                </span>
              </div>
              {somenteLeitura ? (
                <p className="text-sm text-obra-grafite">
                  {tempoDoCodigo(t.condicao).texto} · {t.chuva ?? "—"} mm ·{" "}
                  {t.praticavel ? "Praticável" : "Impraticável"}
                </p>
              ) : (
                <div className="grid grid-cols-[1fr_6rem] gap-2">
                  <label className="text-xs font-bold text-obra-grafite">
                    Condição
                    <select
                      className="obra-input mt-1"
                      value={t.condicao ?? ""}
                      onChange={(e) => {
                        const c = e.target.value === "" ? null : Number(e.target.value);
                        turno(t.turno, {
                          condicao: c,
                          praticavel: sugerirPraticavel(t.chuva, c, regra),
                        });
                      }}
                    >
                      <option value="">—</option>
                      {CONDICOES.map((c) => (
                        <option key={c} value={c}>
                          {tempoDoCodigo(c).texto}
                        </option>
                      ))}
                      {t.condicao !== null && !CONDICOES.includes(t.condicao) && (
                        <option value={t.condicao}>{tempoDoCodigo(t.condicao).texto}</option>
                      )}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-obra-grafite">
                    Chuva (mm)
                    <input
                      className="obra-input mt-1"
                      inputMode="decimal"
                      defaultValue={t.chuva === null ? "" : String(t.chuva).replace(".", ",")}
                      key={`${t.turno}-${t.chuva}`}
                      onBlur={(e) => {
                        const v = numOuNulo(e.target.value);
                        if (v !== t.chuva)
                          turno(t.turno, {
                            chuva: v,
                            praticavel: sugerirPraticavel(v, t.condicao, regra),
                          });
                      }}
                    />
                  </label>
                  <div
                    className="col-span-2 grid grid-cols-2 gap-2"
                    role="group"
                    aria-label={`${def.rotulo}: praticável?`}
                  >
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        type="button"
                        aria-pressed={t.praticavel === v}
                        onClick={() => turno(t.turno, { praticavel: v })}
                        className={`min-h-11 rounded-xl border text-sm font-bold ${
                          t.praticavel === v
                            ? v
                              ? "border-obra-ok bg-obra-ok-fundo text-obra-ok"
                              : "border-obra-nc bg-obra-card text-obra-nc"
                            : "border-obra-borda bg-obra-card text-obra-suave"
                        }`}
                      >
                        {v ? "Praticável" : "Impraticável"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-obra-suave">
        Sugestão de impraticável: chuva de {regra.chuvaMm.toLocaleString("pt-BR")} mm ou mais no
        turno{regra.tempestade ? ", ou tempestade" : ""}. Você decide.
      </p>
      {!somenteLeitura && (
        <label className="flex min-h-11 items-center gap-3 font-bold text-obra-grafite">
          <input
            type="checkbox"
            className="h-6 w-6 accent-obra-laranja"
            checked={clima.confirmado}
            onChange={(e) => onClima({ ...clima, confirmado: e.target.checked })}
          />
          Confirmo o clima dos turnos
        </label>
      )}
      <p className="text-[11px] text-obra-suave">{ATRIBUICAO_CLIMA}</p>
    </Secao>
  );
}

// ───────────── efetivo ─────────────

export function SecaoEfetivo({
  rdo,
  empreiteiros,
  somenteLeitura,
  atualizar,
  onErro,
  justificativa,
  onJustificativa,
}: {
  rdo: DiarioCompleto;
  empreiteiros: { id: string; nome: string }[];
  somenteLeitura: boolean;
  atualizar: Atualizar;
  onErro: Erro;
  justificativa: string;
  onJustificativa: (v: string) => void;
}) {
  const [origem, setOrigem] = useState<string>("propria");
  const [funcao, setFuncao] = useState("");
  const [qtd, setQtd] = useState("");
  const [horas, setHoras] = useState("8");
  const [copiando, setCopiando] = useState(false);
  const nome = (id: string) => empreiteiros.find((e) => e.id === id)?.nome ?? "Empreiteiro";
  const tot = totaisEfetivo(rdo.efetivo, nome);
  const diarioId = rdo.diario.id;

  const adicionar = async () => {
    const q = Number(qtd);
    if (!funcao.trim() || !Number.isInteger(q) || q <= 0)
      return onErro("Informe a função e a quantidade.");
    try {
      const novos = await inserirFilhos("rdo_efetivo", [
        {
          diario_id: diarioId,
          origem: origem === "propria" ? "propria" : "empreiteiro",
          empreiteiro_id: origem === "propria" ? null : origem,
          funcao: funcao.trim(),
          quantidade: q,
          horas: numOuNulo(horas),
        },
      ]);
      atualizar((d) => ({ ...d, efetivo: [...d.efetivo, ...novos] }));
      setFuncao("");
      setQtd("");
    } catch {
      onErro("Não foi possível salvar o efetivo.");
    }
  };

  const copiar = async () => {
    setCopiando(true);
    try {
      const ant = await efetivoDoDiaAnterior(rdo.diario.empreendimento_id, rdo.diario.data);
      if (!ant) return onErro("Nenhum RDO anterior com efetivo.");
      const novos = await inserirFilhos(
        "rdo_efetivo",
        ant.efetivo.map(({ origem: o, empreiteiro_id, funcao: f, quantidade, horas: h }) => ({
          diario_id: diarioId,
          origem: o,
          empreiteiro_id,
          funcao: f,
          quantidade,
          horas: h,
        })),
      );
      atualizar((d) => ({ ...d, efetivo: [...d.efetivo, ...novos] }));
    } catch {
      onErro("Não foi possível copiar o efetivo.");
    } finally {
      setCopiando(false);
    }
  };

  return (
    <Secao
      titulo="Efetivo"
      aberta={!somenteLeitura}
      resumo={
        tot.total
          ? `${tot.total} pessoas · própria ${tot.propria}, terceiros ${tot.terceiros}`
          : justificativa
            ? "Sem efetivo (justificado)"
            : "Nenhum lançado"
      }
    >
      <EfetivoDoPonto empreendimentoId={rdo.diario.empreendimento_id} data={rdo.diario.data} />
      {rdo.efetivo.length > 0 && (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
          {rdo.efetivo.map((e) => (
            <li key={e.id} className="flex items-center gap-2 p-2 pl-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-obra-grafite">
                  {e.quantidade} × {e.funcao}
                </span>
                <span className="block truncate text-xs text-obra-suave">
                  {e.origem === "propria" ? "Própria" : nome(e.empreiteiro_id ?? "")}
                  {e.horas !== null && ` · ${String(e.horas).replace(".", ",")} h`}
                </span>
              </span>
              {!somenteLeitura && (
                <>
                  <input
                    className="obra-input w-16 text-center"
                    inputMode="numeric"
                    aria-label={`Quantidade de ${e.funcao}`}
                    defaultValue={e.quantidade}
                    onBlur={async (ev) => {
                      const q = Number(ev.target.value);
                      if (!Number.isInteger(q) || q <= 0 || q === e.quantidade) return;
                      try {
                        const n = await atualizarFilho("rdo_efetivo", e.id, { quantidade: q });
                        atualizar((d) => ({
                          ...d,
                          efetivo: d.efetivo.map((x) => (x.id === e.id ? n : x)),
                        }));
                      } catch {
                        onErro("Não foi possível alterar a quantidade.");
                      }
                    }}
                  />
                  <BotaoApagar
                    rotulo={`Remover ${e.funcao}`}
                    onApagar={async () => {
                      await apagarFilho("rdo_efetivo", e.id);
                      atualizar((d) => ({ ...d, efetivo: d.efetivo.filter((x) => x.id !== e.id) }));
                    }}
                    onErro={onErro}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {tot.porEmpreiteiro.length > 0 && (
        <p className="text-xs text-obra-suave">
          {tot.porEmpreiteiro.map(([n, q]) => `${n}: ${q}`).join(" · ")}
          {tot.homensHora > 0 && ` · ${tot.homensHora.toLocaleString("pt-BR")} homens-hora`}
        </p>
      )}
      {!somenteLeitura && (
        <>
          {rdo.efetivo.length === 0 && (
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              disabled={copiando}
              onClick={copiar}
            >
              <Copy className="h-5 w-5" aria-hidden />{" "}
              {copiando ? "Copiando…" : "Copiar do último RDO"}
            </button>
          )}
          <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
            <label className="obra-label">
              De quem
              <select
                className="obra-input mt-1"
                value={origem}
                onChange={(e) => setOrigem(e.target.value)}
              >
                <option value="propria">Própria (construtora)</option>
                {empreiteiros.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Função
              <input
                className="obra-input mt-1"
                list="rdo-funcoes"
                value={funcao}
                onChange={(e) => setFuncao(e.target.value)}
              />
              <datalist id="rdo-funcoes">
                {FUNCOES.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Quantidade
                <input
                  className="obra-input mt-1"
                  inputMode="numeric"
                  value={qtd}
                  onChange={(e) => setQtd(e.target.value)}
                />
              </label>
              <label className="obra-label">
                Horas
                <input
                  className="obra-input mt-1"
                  inputMode="decimal"
                  value={horas}
                  onChange={(e) => setHoras(e.target.value)}
                />
              </label>
            </div>
            <button type="button" className="obra-btn w-full text-sm" onClick={adicionar}>
              <Plus className="h-5 w-5" aria-hidden /> Adicionar ao efetivo
            </button>
          </div>
        </>
      )}
      {(rdo.efetivo.length === 0 || justificativa) && (
        <label className="obra-label">
          Dia sem efetivo? Justifique
          <textarea
            className="obra-input mt-1 min-h-20"
            value={justificativa}
            disabled={somenteLeitura}
            placeholder="Ex.: chuva forte, canteiro parado"
            onChange={(e) => onJustificativa(e.target.value)}
          />
        </label>
      )}
    </Secao>
  );
}

function BotaoApagar({
  rotulo,
  onApagar,
  onErro,
}: {
  rotulo: string;
  onApagar: () => Promise<void>;
  onErro: Erro;
}) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className="obra-icone-btn text-obra-nc"
      aria-label={rotulo}
      disabled={ocupado}
      onClick={async () => {
        setOcupado(true);
        try {
          await onApagar();
        } catch {
          onErro("Não foi possível remover.");
        } finally {
          setOcupado(false);
        }
      }}
    >
      <Trash2 className="h-5 w-5" aria-hidden />
    </button>
  );
}

// ───────────── atividades ─────────────

export function SecaoAtividades({
  rdo,
  previstas,
  nomeLocal,
  somenteLeitura,
  atualizar,
  onErro,
}: {
  rdo: DiarioCompleto;
  previstas: TarefaDoDia[];
  nomeLocal: (id: string) => string;
  somenteLeitura: boolean;
  atualizar: Atualizar;
  onErro: Erro;
}) {
  const [texto, setTexto] = useState("");
  const diarioId = rdo.diario.id;
  const jaLigadas = new Set(rdo.atividades.map((a) => a.tarefa_id).filter(Boolean));
  const faltando = previstas.filter((t) => !jaLigadas.has(t.id));
  const proximaOrdem = () => Math.max(0, ...rdo.atividades.map((a) => a.ordem)) + 1;

  const incluir = async (ts: TarefaDoDia[]) => {
    try {
      const base = proximaOrdem();
      const novos = await inserirFilhos(
        "rdo_atividades",
        ts.map((t, k) => ({
          diario_id: diarioId,
          tarefa_id: t.id,
          codigo_sequencia: t.codigo_sequencia,
          local_id: t.local_id,
          empreiteiro_id: t.empreiteiro_id,
          descricao: t.nome,
          executou: true,
          ordem: base + k,
        })),
      );
      atualizar((d) => ({ ...d, atividades: [...d.atividades, ...novos] }));
    } catch {
      onErro("Não foi possível incluir as atividades.");
    }
  };
  const avulsa = async () => {
    if (!texto.trim()) return;
    try {
      const novos = await inserirFilhos("rdo_atividades", [
        { diario_id: diarioId, descricao: texto.trim(), executou: true, ordem: proximaOrdem() },
      ]);
      atualizar((d) => ({ ...d, atividades: [...d.atividades, ...novos] }));
      setTexto("");
    } catch {
      onErro("Não foi possível incluir a atividade.");
    }
  };
  const alterar = async (
    id: string,
    campos: { executou?: boolean; avanco_no_dia?: number | null; observacao?: string },
  ) => {
    try {
      const n = await atualizarFilho("rdo_atividades", id, campos);
      atualizar((d) => ({ ...d, atividades: d.atividades.map((x) => (x.id === id ? n : x)) }));
    } catch {
      onErro("Não foi possível salvar a atividade.");
    }
  };

  const executadas = rdo.atividades.filter((a) => a.executou).length;
  return (
    <Secao
      titulo="Atividades"
      aberta={!somenteLeitura}
      resumo={`${rdo.atividades.length} registrada(s), ${executadas} executada(s)${faltando.length && !somenteLeitura ? ` · ${faltando.length} prevista(s) no Planejar` : ""}`}
    >
      <AgendaDoDia empreendimentoId={rdo.diario.empreendimento_id} data={rdo.diario.data} />
      {!somenteLeitura && faltando.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-obra-bege p-3">
          <p className="text-sm font-bold text-obra-grafite">
            Previstas para {dataBr(rdo.diario.data)} no Planejar (na ordem do sequenciamento)
          </p>
          <ul className="space-y-1">
            {faltando.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-sm text-obra-grafite">
                  {t.nome}
                  <span className="block text-xs text-obra-suave">
                    {t.local_id ? nomeLocal(t.local_id) : "Sem local"} · {t.executado}% executado
                  </span>
                </span>
                <button
                  type="button"
                  className="obra-icone-btn"
                  aria-label={`Incluir ${t.nome}`}
                  onClick={() => incluir([t])}
                >
                  <Plus className="h-5 w-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {faltando.length > 1 && (
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              onClick={() => incluir(faltando)}
            >
              Incluir todas ({faltando.length})
            </button>
          )}
        </div>
      )}
      {rdo.atividades.length > 0 && (
        <ul className="space-y-2">
          {rdo.atividades.map((a) => (
            <li key={a.id} className="space-y-2 rounded-2xl border border-obra-borda p-3">
              <div className="flex items-start gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-obra-grafite">{a.descricao}</span>
                  <span className="block text-xs text-obra-suave">
                    {a.local_id ? nomeLocal(a.local_id) : "Sem local"}
                    {a.tarefa_id ? " · ligada ao Planejar" : " · avulsa"}
                  </span>
                </span>
                {!somenteLeitura && (
                  <BotaoApagar
                    rotulo={`Remover ${a.descricao}`}
                    onApagar={async () => {
                      await apagarFilho("rdo_atividades", a.id);
                      atualizar((d) => ({
                        ...d,
                        atividades: d.atividades.filter((x) => x.id !== a.id),
                      }));
                    }}
                    onErro={onErro}
                  />
                )}
              </div>
              {somenteLeitura ? (
                <p className="text-sm text-obra-grafite">
                  {a.executou ? "Executou" : "Não executou"}
                  {a.avanco_no_dia ? ` · +${a.avanco_no_dia}% no dia` : ""}
                  {a.observacao && ` · ${a.observacao}`}
                </p>
              ) : (
                <div className="grid grid-cols-[1fr_6.5rem] items-end gap-2">
                  <div className="grid grid-cols-2 gap-1" role="group" aria-label="Executou?">
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        type="button"
                        aria-pressed={a.executou === v}
                        onClick={() =>
                          alterar(a.id, { executou: v, ...(v ? {} : { avanco_no_dia: null }) })
                        }
                        className={`min-h-11 rounded-xl border text-sm font-bold ${
                          a.executou === v
                            ? "border-obra-laranja bg-obra-acao text-white"
                            : "border-obra-borda bg-obra-card text-obra-suave"
                        }`}
                      >
                        {v ? "Executou" : "Não"}
                      </button>
                    ))}
                  </div>
                  <label className="text-xs font-bold text-obra-grafite">
                    Avanço no dia (%)
                    <input
                      className="obra-input mt-1"
                      inputMode="decimal"
                      disabled={!a.executou}
                      defaultValue={a.avanco_no_dia ?? ""}
                      key={`${a.id}-${a.avanco_no_dia}`}
                      onBlur={(e) => {
                        const v = numOuNulo(e.target.value);
                        const ok = v === null || (v >= 0 && v <= 100);
                        if (ok && v !== a.avanco_no_dia) alterar(a.id, { avanco_no_dia: v });
                      }}
                    />
                  </label>
                  <input
                    className="obra-input col-span-2"
                    placeholder="Observação (opcional)"
                    defaultValue={a.observacao}
                    onBlur={(e) =>
                      e.target.value !== a.observacao &&
                      alterar(a.id, { observacao: e.target.value })
                    }
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!somenteLeitura && (
        <div className="flex gap-2">
          <input
            className="obra-input flex-1"
            placeholder="Outra atividade (fora do Planejar)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && avulsa()}
          />
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Adicionar atividade"
            onClick={avulsa}
          >
            <Plus className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}
    </Secao>
  );
}

// Do módulo Gestão de Pessoas: quem esteve na obra pelo ponto (próprios) e pelo acesso (terceiros),
// por empresa e função (automático, só leitura; substitui a digitação quando o ponto está em uso).
function EfetivoDoPonto({ empreendimentoId, data }: { empreendimentoId: string; data: string }) {
  const { liberado } = useAssinatura();
  const [l, setL] = useState<Awaited<ReturnType<typeof efetivoAgregado>>>(null);
  const ativo = liberado("gestao_pessoas");
  useEffect(() => {
    if (!ativo) return;
    efetivoAgregado(empreendimentoId, data)
      .then(setL)
      .catch(() => setL(null));
  }, [ativo, empreendimentoId, data]);
  if (!l?.length) return null;
  const total = l.reduce((s, x) => s + x.quantidade, 0);
  return (
    <div className="space-y-1 rounded-2xl border border-obra-borda p-3">
      <p className="text-xs font-bold text-obra-suave">
        Do ponto e da portaria (automático) · {total} pessoa(s)
      </p>
      <ul className="divide-y divide-obra-borda text-sm">
        {l.map((x) => (
          <li
            key={`${x.vinculo}${x.empresa}${x.funcao}`}
            className="flex justify-between gap-2 py-1"
          >
            <span className="min-w-0">
              {x.empresa} · {x.funcao}
            </span>
            <span className="shrink-0 font-bold tabular-nums">{x.quantidade}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Da Agenda e Tarefas: compromissos da obra no dia e tarefas da obra concluídas (automático, só
// leitura; opção em Configurações › Diário de obra).
function AgendaDoDia({ empreendimentoId, data }: { empreendimentoId: string; data: string }) {
  const { liberado } = useAssinatura();
  const ativo = liberado("tarefas");
  const [linhas, setLinhas] = useState<ReturnType<typeof agendaParaRdo> | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    void (async () => {
      const cfg = await lerConfigRdo().catch(() => null);
      if (cfg && !cfg.agendaTarefas) return;
      const [d, ps] = await Promise.all([
        agendaDoDiaDaObra(empreendimentoId, data),
        listarPessoasTarefas().catch(() => []),
      ]);
      const nome = (id: string | null) => ps.find((p) => p.id === id)?.nome ?? "";
      if (vivo) setLinhas(agendaParaRdo(d.eventos, d.concluidas, nome));
    })().catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [ativo, empreendimentoId, data]);
  if (!linhas || (!linhas.compromissos.length && !linhas.concluidas.length)) return null;
  return (
    <div className="space-y-1 rounded-2xl border border-obra-borda p-3">
      <p className="text-xs font-bold text-obra-suave">Da Agenda e Tarefas (automático)</p>
      <ul className="divide-y divide-obra-borda text-sm">
        {linhas.compromissos.map((l) => (
          <li key={l} className="py-1">
            {l}
          </li>
        ))}
        {linhas.concluidas.map((l) => (
          <li key={l} className="py-1">
            Tarefa concluída: {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Do módulo Segurança do Trabalho: DDS e ocorrências de SST do dia (automático, só leitura).
function SegurancaDoDia({ empreendimentoId, data }: { empreendimentoId: string; data: string }) {
  const { liberado } = useAssinatura();
  const [d, setD] = useState<Awaited<ReturnType<typeof segurancaDoDia>> | null>(null);
  const ativo = liberado("sst");
  useEffect(() => {
    if (!ativo) return;
    segurancaDoDia(empreendimentoId, data)
      .then(setD)
      .catch(() => setD(null));
  }, [ativo, empreendimentoId, data]);
  if (!d || (!d.dds.length && !d.ocorrencias.length)) return null;
  return (
    <div className="space-y-1 rounded-2xl border border-obra-borda p-3">
      <p className="text-xs font-bold text-obra-suave">Da Segurança do Trabalho (automático)</p>
      <ul className="divide-y divide-obra-borda text-sm">
        {d.dds.map((x) => (
          <li key={x.id} className="py-1">
            DDS: {x.tema} · {x.duracao} min · {x.presentes} presente(s)
          </li>
        ))}
        {d.ocorrencias.map((o) => (
          <li key={o.id} className="py-1">
            {ROTULO_OCORRENCIA_SST[o.tipo] ?? o.tipo} (OC-{String(o.numero).padStart(4, "0")}):{" "}
            {o.descricao}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Do módulo Estoque: recebido e consumido no dia (automático, só leitura).
function EstoqueDoDia({ empreendimentoId, data }: { empreendimentoId: string; data: string }) {
  const { liberado } = useAssinatura();
  const [linhas, setLinhas] = useState<LinhaEstoqueDia[]>([]);
  const ativo = liberado("estoque");
  useEffect(() => {
    if (!ativo) return;
    estoqueDoDiaDaObra(empreendimentoId, data)
      .then(setLinhas)
      .catch(() => setLinhas([]));
  }, [ativo, empreendimentoId, data]);
  if (!linhas.length) return null;
  return (
    <div className="space-y-1 rounded-2xl border border-obra-borda p-3">
      <p className="text-xs font-bold text-obra-suave">Do estoque (automático)</p>
      <ul className="divide-y divide-obra-borda text-sm">
        {linhas.map((l) => (
          <li key={`${l.grupo}|${l.itemId}`} className="flex justify-between gap-2 py-1">
            <span className="min-w-0">
              <span className="text-obra-grafite">
                {l.grupo}: {l.descricao}
              </span>
              {l.detalhe && <span className="block text-xs text-obra-suave">{l.detalhe}</span>}
            </span>
            <span className="shrink-0 tabular-nums">
              {l.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {l.unidade}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────── listas simples: equipamentos, ocorrências, materiais ─────────────

export function SecaoEquipamentos({ rdo, somenteLeitura, atualizar, onErro }: Comum) {
  const [desc, setDesc] = useState("");
  const [qtd, setQtd] = useState("1");
  const [sit, setSit] = useState("operando");
  const add = async () => {
    const q = Number(qtd);
    if (!desc.trim() || !Number.isInteger(q) || q <= 0)
      return onErro("Informe o equipamento e a quantidade.");
    try {
      const n = await inserirFilhos("rdo_equipamentos", [
        { diario_id: rdo.diario.id, descricao: desc.trim(), quantidade: q, situacao: sit },
      ]);
      atualizar((d) => ({ ...d, equipamentos: [...d.equipamentos, ...n] }));
      setDesc("");
      setQtd("1");
    } catch {
      onErro("Não foi possível salvar o equipamento.");
    }
  };
  return (
    <Secao
      titulo="Equipamentos"
      resumo={rdo.equipamentos.length ? `${rdo.equipamentos.length} item(ns)` : "Nenhum"}
    >
      <Lista
        itens={rdo.equipamentos.map((e) => ({
          id: e.id,
          titulo: `${e.quantidade} × ${e.descricao}`,
          sub: ROTULO_SITUACAO_EQUIP[e.situacao] ?? e.situacao,
        }))}
        somenteLeitura={somenteLeitura}
        onApagar={async (id) => {
          await apagarFilho("rdo_equipamentos", id);
          atualizar((d) => ({ ...d, equipamentos: d.equipamentos.filter((x) => x.id !== id) }));
        }}
        onErro={onErro}
      />
      {!somenteLeitura && (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <input
            className="obra-input"
            placeholder="Equipamento (ex.: betoneira)"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
          <div className="grid grid-cols-[5rem_1fr] gap-2">
            <input
              className="obra-input"
              inputMode="numeric"
              aria-label="Quantidade"
              value={qtd}
              onChange={(e) => setQtd(e.target.value)}
            />
            <select
              className="obra-input"
              aria-label="Situação"
              value={sit}
              onChange={(e) => setSit(e.target.value)}
            >
              {Object.entries(ROTULO_SITUACAO_EQUIP).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="obra-btn w-full text-sm" onClick={add}>
            <Plus className="h-5 w-5" aria-hidden /> Adicionar equipamento
          </button>
        </div>
      )}
    </Secao>
  );
}

export function SecaoOcorrencias({ rdo, somenteLeitura, atualizar, onErro }: Comum) {
  const [tipo, setTipo] = useState("visita");
  const [desc, setDesc] = useState("");
  const [hora, setHora] = useState("");
  const [impacto, setImpacto] = useState("");
  const add = async () => {
    if (!desc.trim()) return onErro("Descreva a ocorrência.");
    try {
      const n = await inserirFilhos("rdo_ocorrencias", [
        {
          diario_id: rdo.diario.id,
          tipo,
          descricao: desc.trim(),
          horario: hora || null,
          impacto: impacto.trim(),
        },
      ]);
      atualizar((d) => ({ ...d, ocorrencias: [...d.ocorrencias, ...n] }));
      setDesc("");
      setHora("");
      setImpacto("");
    } catch {
      onErro("Não foi possível salvar a ocorrência.");
    }
  };
  const acidente = rdo.ocorrencias.some((o) => o.tipo === "acidente");
  return (
    <Secao
      titulo="Ocorrências"
      alerta={acidente}
      resumo={
        rdo.ocorrencias.length
          ? `${rdo.ocorrencias.length} registrada(s)${acidente ? " · com acidente" : ""}`
          : "Nenhuma"
      }
    >
      <SegurancaDoDia empreendimentoId={rdo.diario.empreendimento_id} data={rdo.diario.data} />
      <Lista
        itens={rdo.ocorrencias.map((o) => ({
          id: o.id,
          titulo: `${ROTULO_OCORRENCIA[o.tipo] ?? o.tipo}${o.horario ? ` · ${o.horario.slice(0, 5)}` : ""}`,
          sub: o.descricao + (o.impacto ? ` — Impacto: ${o.impacto}` : ""),
        }))}
        somenteLeitura={somenteLeitura}
        onApagar={async (id) => {
          await apagarFilho("rdo_ocorrencias", id);
          atualizar((d) => ({ ...d, ocorrencias: d.ocorrencias.filter((x) => x.id !== id) }));
        }}
        onErro={onErro}
      />
      {!somenteLeitura && (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <select
              className="obra-input"
              aria-label="Tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
            >
              {Object.entries(ROTULO_OCORRENCIA).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <input
              className="obra-input"
              type="time"
              aria-label="Horário"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
            />
          </div>
          <textarea
            className="obra-input min-h-20"
            placeholder="O que aconteceu"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
          <input
            className="obra-input"
            placeholder="Impacto na obra (opcional)"
            value={impacto}
            onChange={(e) => setImpacto(e.target.value)}
          />
          <button type="button" className="obra-btn w-full text-sm" onClick={add}>
            <Plus className="h-5 w-5" aria-hidden /> Adicionar ocorrência
          </button>
        </div>
      )}
    </Secao>
  );
}

export function SecaoMateriais({ rdo, somenteLeitura, atualizar, onErro }: Comum) {
  const [desc, setDesc] = useState("");
  const [qtd, setQtd] = useState("");
  const [un, setUn] = useState("");
  const [forn, setForn] = useState("");
  const [nf, setNf] = useState("");
  const add = async () => {
    if (!desc.trim()) return onErro("Informe o material.");
    try {
      const n = await inserirFilhos("rdo_materiais", [
        {
          diario_id: rdo.diario.id,
          descricao: desc.trim(),
          quantidade: numOuNulo(qtd),
          unidade: un.trim(),
          fornecedor: forn.trim(),
          nota_fiscal: nf.trim(),
        },
      ]);
      atualizar((d) => ({ ...d, materiais: [...d.materiais, ...n] }));
      setDesc("");
      setQtd("");
      setUn("");
      setForn("");
      setNf("");
    } catch {
      onErro("Não foi possível salvar o material.");
    }
  };
  return (
    <Secao
      titulo="Materiais recebidos"
      resumo={rdo.materiais.length ? `${rdo.materiais.length} entrega(s)` : "Nenhum"}
    >
      <EstoqueDoDia empreendimentoId={rdo.diario.empreendimento_id} data={rdo.diario.data} />
      <Lista
        itens={rdo.materiais.map((m) => ({
          id: m.id,
          titulo: `${m.quantidade !== null ? `${String(m.quantidade).replace(".", ",")} ${m.unidade} ` : ""}${m.descricao}`,
          sub: [m.fornecedor, m.nota_fiscal && `NF ${m.nota_fiscal}`].filter(Boolean).join(" · "),
        }))}
        somenteLeitura={somenteLeitura}
        onApagar={async (id) => {
          await apagarFilho("rdo_materiais", id);
          atualizar((d) => ({ ...d, materiais: d.materiais.filter((x) => x.id !== id) }));
        }}
        onErro={onErro}
      />
      {!somenteLeitura && (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <input
            className="obra-input"
            placeholder="Material (ex.: cimento CP-II)"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              className="obra-input"
              inputMode="decimal"
              placeholder="Quantidade"
              value={qtd}
              onChange={(e) => setQtd(e.target.value)}
            />
            <input
              className="obra-input"
              placeholder="Unidade (sc, m³…)"
              value={un}
              onChange={(e) => setUn(e.target.value)}
            />
            <input
              className="obra-input"
              placeholder="Fornecedor"
              value={forn}
              onChange={(e) => setForn(e.target.value)}
            />
            <input
              className="obra-input"
              placeholder="Nota fiscal"
              value={nf}
              onChange={(e) => setNf(e.target.value)}
            />
          </div>
          <button type="button" className="obra-btn w-full text-sm" onClick={add}>
            <Plus className="h-5 w-5" aria-hidden /> Adicionar material
          </button>
        </div>
      )}
    </Secao>
  );
}

interface Comum {
  rdo: DiarioCompleto;
  somenteLeitura: boolean;
  atualizar: Atualizar;
  onErro: Erro;
}

function Lista({
  itens,
  somenteLeitura,
  onApagar,
  onErro,
}: {
  itens: { id: string; titulo: string; sub: string }[];
  somenteLeitura: boolean;
  onApagar: (id: string) => Promise<void>;
  onErro: Erro;
}) {
  if (!itens.length) return null;
  return (
    <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
      {itens.map((i) => (
        <li key={i.id} className="flex items-center gap-2 p-2 pl-3">
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-obra-grafite">{i.titulo}</span>
            {i.sub && <span className="block text-xs text-obra-suave">{i.sub}</span>}
          </span>
          {!somenteLeitura && (
            <BotaoApagar
              rotulo={`Remover ${i.titulo}`}
              onApagar={() => onApagar(i.id)}
              onErro={onErro}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

// ───────────── fotos e assinaturas ─────────────

export function SecaoFotos({
  rdo,
  empresaId,
  somenteLeitura,
  recarregar,
  onErro,
}: {
  rdo: DiarioCompleto;
  empresaId: string;
  somenteLeitura: boolean;
  recarregar: () => Promise<void>;
  onErro: Erro;
}) {
  return (
    <Secao titulo="Fotos" resumo={rdo.fotos.length ? `${rdo.fotos.length} foto(s)` : "Nenhuma"}>
      <CampoFotos
        fotos={rdo.fotos.map((f) => ({ id: f.id, src: f.url }))}
        desabilitado={somenteLeitura}
        onAdicionar={async (arquivos) => {
          for (const arquivo of arquivos)
            await enviarFotoDiario({ empresaId, diario: rdo.diario, arquivo, legenda: "" });
          await recarregar();
        }}
        onRemover={async (id) => {
          const f = rdo.fotos.find((x) => x.id === id);
          if (!f) return;
          try {
            await apagarFotoDiario(f);
            await recarregar();
          } catch {
            onErro("Não foi possível remover a foto.");
          }
        }}
      />
    </Secao>
  );
}

export function SecaoAssinaturas({
  rdo,
  somenteLeitura,
  atualizar,
  recarregar,
  onErro,
}: Comum & { recarregar: () => Promise<void> }) {
  const [papel, setPapel] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [cargo, setCargo] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const salvar = async () => {
    if (!papel || !nome.trim() || !img) return onErro("Escreva o nome e assine.");
    try {
      await salvarAssinatura(rdo.diario.id, {
        papel,
        nome: nome.trim(),
        cargo: cargo.trim(),
        assinatura: img,
      });
      setPapel(null);
      setNome("");
      setCargo("");
      setImg(null);
      await recarregar();
    } catch {
      onErro("Não foi possível salvar a assinatura.");
    }
  };
  return (
    <Secao
      titulo="Assinaturas"
      resumo={rdo.assinaturas.length ? `${rdo.assinaturas.length} de 3` : "Nenhuma"}
    >
      <ul className="space-y-2">
        {Object.entries(ROTULO_PAPEL_ASSINATURA).map(([p, rotulo]) => {
          const a = rdo.assinaturas.find((x) => x.papel === p);
          return (
            <li
              key={p}
              className="flex items-center gap-2 rounded-2xl border border-obra-borda p-2 pl-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-obra-suave">{rotulo}</span>
                {a ? (
                  <>
                    <img
                      src={a.assinatura}
                      alt={`Assinatura de ${a.nome}`}
                      className="h-12 max-w-full"
                    />
                    <span className="block text-sm font-bold text-obra-grafite">
                      {a.nome}
                      {a.cargo && <span className="font-normal text-obra-suave"> · {a.cargo}</span>}
                    </span>
                  </>
                ) : (
                  <span className="block text-sm text-obra-suave">Não assinado</span>
                )}
              </span>
              {!somenteLeitura &&
                (a ? (
                  <BotaoApagar
                    rotulo={`Remover assinatura de ${a.nome}`}
                    onApagar={async () => {
                      await apagarAssinatura(rdo.diario.id, p);
                      atualizar((d) => ({
                        ...d,
                        assinaturas: d.assinaturas.filter((x) => x.papel !== p),
                      }));
                    }}
                    onErro={onErro}
                  />
                ) : (
                  <button
                    type="button"
                    className="obra-btn-claro text-sm"
                    onClick={() => setPapel(p)}
                  >
                    Assinar
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      {papel && !somenteLeitura && (
        <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
          <p className="font-bold text-obra-grafite">{ROTULO_PAPEL_ASSINATURA[papel]}</p>
          <input
            className="obra-input"
            placeholder="Nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <input
            className="obra-input"
            placeholder="Cargo (opcional)"
            value={cargo}
            onChange={(e) => setCargo(e.target.value)}
          />
          <SignaturePad value={img} onChange={setImg} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro text-sm" onClick={() => setPapel(null)}>
              Cancelar
            </button>
            <button type="button" className="obra-btn text-sm" onClick={salvar}>
              Salvar assinatura
            </button>
          </div>
        </div>
      )}
    </Secao>
  );
}
