// Espelho de ponto do período (só funcionários próprios): marcações, normais, extras 50%/100%,
// noturnas, atrasos, saídas antecipadas, faltas, abonos e inconsistências. A gestão ajusta SEM
// alterar a marcação original (incluir marcação esquecida, desconsiderar, abonar, anular um ajuste),
// sempre com motivo; o trabalhador vê os ajustes e dá ciência (ou recusa com comentário).
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { baixarArquivo } from "@/lib/pdf";
import {
  saldoBanco,
  aplicarTratamentos,
  espelho,
  fmtMin,
  local,
  periodoDe,
  ROTULO_INCONSISTENCIA,
  type Dia,
  type Escala,
  type RegrasPonto,
  type Totais,
  type Tratamento,
} from "@/lib/ponto";
import {
  bancoDaPessoa,
  feriadosDaObra,
  fechamentosDoPeriodo,
  listarEscalas,
  marcacoesDaPessoa,
  minhaPessoa,
  mudarFechamento,
  propriosComEscala,
  tratamentosDaPessoa,
  tratar,
  type ConfigGp,
  type FechamentoRow,
  type MarcacaoRow,
  type TratamentoRow,
} from "@/lib/gp-store";
import { ehGestorGp } from "./comum";

export const regrasDa = (c: ConfigGp): RegrasPonto => ({
  tolerancia_marcacao_min: c.tolerancia_marcacao_min,
  tolerancia_diaria_min: c.tolerancia_diaria_min,
  noturno_inicio: c.noturno_inicio.slice(0, 5),
  noturno_fim: c.noturno_fim.slice(0, 5),
  hora_noturna_reduzida: c.hora_noturna_reduzida,
  intervalo_minimo_min: c.intervalo_minimo_min,
  interjornada_min_h: c.interjornada_min_h,
});
const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const DIA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export interface EspelhoPessoa {
  dias: Dia[];
  totais: Totais;
  marcacoes: MarcacaoRow[];
  tratamentos: TratamentoRow[];
}
export const tratamentoDe = (t: TratamentoRow): Tratamento => ({
  id: t.id,
  tipo: t.tipo as Tratamento["tipo"],
  data: t.data,
  marcacao_id: t.marcacao_id,
  data_hora: t.data_hora,
  minutos: t.minutos,
  tratamento_id: t.tratamento_id,
  motivo: t.motivo,
});
// Calcula o espelho de uma pessoa no período (também usado no fechamento e na folha).
export async function calcularEspelho(p: {
  pessoaId: string;
  escala: Escala | null;
  obraId: string | null;
  inicio: string;
  fim: string;
  cfg: ConfigGp;
}): Promise<EspelhoPessoa> {
  const desde = `${somar(p.inicio, -1)}T00:00:00-03:00`;
  const ate = `${somar(p.fim, 2)}T00:00:00-03:00`;
  const [ms, ts, fer] = await Promise.all([
    marcacoesDaPessoa(p.pessoaId, new Date(desde).toISOString(), new Date(ate).toISOString()),
    tratamentosDaPessoa(p.pessoaId, somar(p.inicio, -1), somar(p.fim, 1)),
    feriadosDaObra(p.obraId, [...new Set([p.inicio.slice(0, 4), p.fim.slice(0, 4)].map(Number))]),
  ]);
  const trat = ts.map(tratamentoDe);
  const ef = aplicarTratamentos(
    ms.map((m) => ({
      id: m.id,
      nsr: m.nsr,
      data_hora: m.data_hora,
      dentro_cerca: m.dentro_cerca,
      offline: m.offline,
    })),
    trat,
  );
  const e = espelho({
    inicio: p.inicio,
    fim: p.fim,
    marcacoes: ef,
    tratamentos: trat,
    escala: p.escala,
    feriados: fer,
    regras: regrasDa(p.cfg),
  });
  return { ...e, marcacoes: ms, tratamentos: ts };
}

type PessoaLista = Awaited<ReturnType<typeof propriosComEscala>>[number];

export function Espelhos({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const gestor = ehGestorGp(perfil.papel);
  const [pessoas, setPessoas] = useState<PessoaLista[]>([]);
  const [escalas, setEscalas] = useState<Map<string, Escala>>(new Map());
  const [pessoaId, setPessoaId] = useState<string>("");
  const [ref, setRef] = useState(new Date().toISOString().slice(0, 10));
  const [erro, setErro] = useState("");
  const per = periodoDe(ref, cfg.dia_fechamento);
  useEffect(() => {
    listarEscalas()
      .then((e) => setEscalas(new Map(e.map((x) => [x.id, x.regra]))))
      .catch(() => undefined);
    if (gestor)
      propriosComEscala()
        .then((l) => setPessoas(l.sort((a, b) => a.nome.localeCompare(b.nome))))
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro."));
    else
      minhaPessoa(perfil.id)
        .then((p) => {
          if (!p) return setErro("Seu login não está ligado a um cadastro de funcionário.");
          setPessoas([
            {
              id: p.trabalhador_id,
              nome: p.nome,
              funcao: p.funcao,
              matricula: p.matricula,
              escala_id: p.escala_id,
              situacao: p.situacao,
              cno_padrao_id: p.cno_padrao_id,
              obras: [],
            },
          ]);
          setPessoaId(p.trabalhador_id);
        })
        .catch(() => undefined);
  }, [gestor, perfil.id]);
  const pessoa = pessoas.find((x) => x.id === pessoaId) ?? null;
  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        {gestor && (
          <select
            className="field min-w-0 flex-1 text-sm font-semibold"
            aria-label="Pessoa"
            value={pessoaId}
            onChange={(e) => setPessoaId(e.target.value)}
          >
            <option value="">Escolha a pessoa…</option>
            {pessoas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
                {x.matricula ? ` (${x.matricula})` : ""}
                {x.situacao !== "ativo" ? ` · ${x.situacao}` : ""}
              </option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Período anterior"
            onClick={() => setRef(somar(per.inicio, -1))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <span className="text-sm font-bold tabular-nums">
            {dataBr(per.inicio)} a {dataBr(per.fim)}/{per.fim.slice(0, 4)}
          </span>
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Próximo período"
            onClick={() => setRef(somar(per.fim, 1))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {pessoa && (
        <EspelhoDaPessoa
          key={`${pessoa.id}-${per.inicio}`}
          pessoa={pessoa}
          escala={pessoa.escala_id ? (escalas.get(pessoa.escala_id) ?? null) : null}
          inicio={per.inicio}
          fim={per.fim}
          cfg={cfg}
          gestor={gestor}
        />
      )}
    </div>
  );
}

function EspelhoDaPessoa({
  pessoa,
  escala,
  inicio,
  fim,
  cfg,
  gestor,
}: {
  pessoa: PessoaLista;
  escala: Escala | null;
  inicio: string;
  fim: string;
  cfg: ConfigGp;
  gestor: boolean;
}) {
  const perfil = usePerfil();
  const [e, setE] = useState<EspelhoPessoa | null>(null);
  const [fech, setFech] = useState<FechamentoRow | null>(null);
  const [ajustar, setAjustar] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    try {
      const [x, f] = await Promise.all([
        calcularEspelho({
          pessoaId: pessoa.id,
          escala,
          obraId: pessoa.obras[0] ?? null,
          inicio,
          fim,
          cfg,
        }),
        fechamentosDoPeriodo(inicio),
      ]);
      setE(x);
      setFech(f.find((y) => y.pessoa_id === pessoa.id) ?? null);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao calcular o espelho.");
    }
  }, [pessoa, escala, inicio, fim, cfg]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const fechado = fech?.status === "fechado";
  const desconsideradas = useMemo(() => {
    const anulados = new Set(
      (e?.tratamentos ?? []).filter((t) => t.tipo === "anular").map((t) => t.tratamento_id),
    );
    return new Set(
      (e?.tratamentos ?? [])
        .filter((t) => t.tipo === "desconsiderar" && !anulados.has(t.id))
        .map((t) => t.marcacao_id),
    );
  }, [e]);
  if (!e) return <p className="obra-card p-4 text-sm text-obra-suave">{erro || "Calculando…"}</p>;
  const marcDoDia = (d: string) =>
    e.marcacoes.filter(
      (m) =>
        local(m.data_hora).data === d ||
        (local(m.data_hora).data === somar(d, 1) && local(m.data_hora).min < 360),
    );
  const tratDoDia = (d: string) => e.tratamentos.filter((t) => t.data === d);
  const t = e.totais;
  return (
    <div className="space-y-3">
      {!escala && (
        <p className="obra-card p-3 text-sm font-bold text-obra-nc">
          Sem escala no cadastro: o espelho não calcula jornada prevista.
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {(
          [
            ["Previsto", t.previsto],
            ["Normais", t.normais],
            ["Extras 50%", t.extras50],
            ["Extras 100%", t.extras100],
            ["Noturnas", t.noturnas],
            ["Atrasos e saídas", t.atraso + t.saidaAntecipada],
            ["Faltas", t.falta],
            ["Abonos", t.abono],
          ] as const
        ).map(([r, v]) => (
          <div key={r} className="rounded-xl bg-obra-fundo p-2">
            <dt className="text-[11px] font-bold text-obra-suave">{r}</dt>
            <dd className="text-lg font-extrabold tabular-nums">{fmtMin(v)}</dd>
          </div>
        ))}
        <div className="rounded-xl bg-obra-fundo p-2">
          <dt className="text-[11px] font-bold text-obra-suave">Inconsistências</dt>
          <dd
            className={`text-lg font-extrabold tabular-nums ${t.inconsistencias ? "text-obra-nc" : ""}`}
          >
            {t.inconsistencias}
          </dd>
        </div>
      </dl>
      {cfg.banco_horas && <BancoHoras pessoaId={pessoa.id} />}
      <Fechamento
        f={fech}
        gestor={gestor}
        perfilId={perfil.id}
        onMudou={async (m) => {
          setAviso(m);
          await carregar();
        }}
        totais={t}
      />
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      <div className="obra-card overflow-x-auto">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <thead className="border-b border-obra-borda text-xs text-obra-suave">
            <tr>
              <th className="p-2">Dia</th>
              <th className="p-2">Marcações</th>
              <th className="p-2 text-right">Normais</th>
              <th className="p-2 text-right">Extras</th>
              <th className="p-2 text-right">Noturnas</th>
              <th className="p-2 text-right">Faltas/atrasos</th>
              <th className="p-2">Ocorrências</th>
            </tr>
          </thead>
          <tbody>
            {e.dias.map((d) => {
              const ms = marcDoDia(d.data);
              const ts = tratDoDia(d.data);
              const incl = ts.filter((x) => x.tipo === "inclusao");
              return (
                <tr
                  key={d.data}
                  className={`border-b border-obra-borda align-top last:border-0 ${d.previsto === 0 ? "bg-obra-fundo/60" : ""}`}
                >
                  <td className="p-2 whitespace-nowrap">
                    <b>{dataBr(d.data)}</b>{" "}
                    <span className="text-xs text-obra-suave">
                      {DIA_SEMANA[new Date(`${d.data}T12:00:00Z`).getUTCDay()]}
                    </span>
                  </td>
                  <td className="p-2">
                    <span className="flex flex-wrap gap-1">
                      {ms.map((m) => (
                        <span
                          key={m.id}
                          title={`NSR ${m.nsr}${m.dentro_cerca === false ? " · fora da área" : ""}${m.offline ? " · offline" : ""}${m.justificativa ? ` · ${m.justificativa}` : ""}`}
                          className={`rounded px-1 tabular-nums ${desconsideradas.has(m.id) ? "text-obra-suave line-through" : m.dentro_cerca === false || m.offline ? "bg-obra-bege" : "bg-obra-fundo"}`}
                        >
                          {new Date(m.data_hora).toLocaleTimeString("pt-BR", {
                            timeZone: "America/Sao_Paulo",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      ))}
                      {incl.map((x) => (
                        <span
                          key={x.id}
                          title={`Incluída: ${x.motivo}`}
                          className="rounded bg-obra-info-fundo px-1 tabular-nums text-obra-info"
                        >
                          {new Date(x.data_hora!).toLocaleTimeString("pt-BR", {
                            timeZone: "America/Sao_Paulo",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          *
                        </span>
                      ))}
                    </span>
                    {ts
                      .filter((x) => x.tipo !== "inclusao")
                      .map((x) => (
                        <span key={x.id} className="block text-[11px] text-obra-info">
                          {x.tipo === "abono"
                            ? `Abono ${x.minutos ? fmtMin(x.minutos) : "do dia"}`
                            : x.tipo === "desconsiderar"
                              ? "Marcação desconsiderada"
                              : "Ajuste anulado"}
                          : {x.motivo}
                        </span>
                      ))}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {d.previsto ? fmtMin(d.normais) : "—"}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {d.extras50 ? `${fmtMin(d.extras50)} (50%)` : ""}
                    {d.extras100 ? ` ${fmtMin(d.extras100)} (100%)` : ""}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {d.noturnas ? fmtMin(d.noturnas) : ""}
                  </td>
                  <td className="p-2 text-right tabular-nums text-obra-nc">
                    {d.falta ? `falta ${fmtMin(d.falta)}` : ""}
                    {d.atraso ? ` atraso ${fmtMin(d.atraso)}` : ""}
                    {d.saidaAntecipada ? ` saída ${fmtMin(d.saidaAntecipada)}` : ""}
                  </td>
                  <td className="p-2">
                    <span className="flex flex-wrap gap-1">
                      {d.inconsistencias.map((i) => (
                        <Etiqueta
                          key={i}
                          tom={i === "falta" || i === "marcacao_impar" ? "nc" : "andamento"}
                        >
                          {ROTULO_INCONSISTENCIA[i]}
                        </Etiqueta>
                      ))}
                    </span>
                    {gestor && !fechado && (
                      <button
                        type="button"
                        className="obra-link mt-1 min-h-9 text-xs"
                        onClick={() => setAjustar(ajustar === d.data ? null : d.data)}
                      >
                        Ajustar
                      </button>
                    )}
                    {ajustar === d.data && (
                      <Ajuste
                        pessoaId={pessoa.id}
                        data={d.data}
                        marcacoes={ms.filter((m) => !desconsideradas.has(m.id))}
                        ajustes={ts.filter((x) => x.tipo !== "anular")}
                        onFeito={async (msg) => {
                          setAjustar(null);
                          setAviso(msg);
                          await carregar();
                        }}
                        onErro={setErro}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-obra-suave">
        * marcação incluída por ajuste. Riscada: desconsiderada. As marcações originais nunca mudam.
      </p>
      <button
        type="button"
        className="obra-btn-claro min-h-11 px-3 text-sm"
        onClick={() =>
          void import("@/lib/gp-pdf")
            .then((m) =>
              m.pdfEspelho({
                empresa: perfil.empresaNome,
                pessoa: {
                  nome: pessoa.nome,
                  matricula: pessoa.matricula ?? "",
                  funcao: pessoa.funcao,
                },
                inicio,
                fim,
                espelho: e,
                status: fech?.status ?? "aberto",
              }),
            )
            .then((b) =>
              baixarArquivo(
                b,
                `espelho-${pessoa.nome.replace(/\W+/g, "-").toLowerCase()}-${inicio}.pdf`,
              ),
            )
        }
      >
        <FileText className="h-4 w-4" aria-hidden /> Espelho (PDF)
      </button>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </div>
  );
}

function Fechamento({
  f,
  gestor,
  perfilId,
  totais,
  onMudou,
}: {
  f: FechamentoRow | null;
  gestor: boolean;
  perfilId: string;
  totais: Totais;
  onMudou: (msg: string) => Promise<void>;
}) {
  const [coment, setComent] = useState("");
  const [erro, setErro] = useState("");
  if (!f)
    return gestor ? null : (
      <p className="text-xs text-obra-suave">Período ainda não aberto para fechamento.</p>
    );
  const ROT: Record<string, string> = {
    aberto: "Em aberto",
    aprovado: "Aprovado pelo gestor",
    ciente: "Ciente",
    recusado: "Recusado pelo trabalhador",
    fechado: "Fechado",
  };
  const fazer = (s: string, motivo = "", msg = "") =>
    void mudarFechamento(f.id, s, motivo, s === "aprovado" ? totais : null)
      .then(() => onMudou(msg))
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível."));
  return (
    <section className="obra-card space-y-2 p-3" aria-label="Fechamento">
      <p className="text-sm">
        Fechamento: <b>{ROT[f.status] ?? f.status}</b>
        {f.comentario_trabalhador ? ` · comentário: “${f.comentario_trabalhador}”` : ""}
      </p>
      {!gestor && f.status === "aprovado" && (
        <div className="space-y-2">
          <p className="text-sm">
            Confira o espelho. Se estiver de acordo, dê ciência; se não, recuse e diga o motivo.
          </p>
          <textarea
            className="obra-input min-h-14 text-sm"
            placeholder="Comentário (obrigatório para recusar)"
            value={coment}
            onChange={(e) => setComent(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-12 flex-1"
              onClick={() => fazer("ciente", coment, "Ciência registrada.")}
            >
              Estou ciente
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-12 px-3 text-obra-nc"
              disabled={coment.trim().length < 3}
              onClick={() => fazer("recusado", coment, "Recusa registrada.")}
            >
              Recusar
            </button>
          </div>
        </div>
      )}
      {gestor && (f.status === "aberto" || f.status === "recusado") && (
        <button
          type="button"
          className="obra-btn min-h-11 px-3"
          onClick={() =>
            fazer("aprovado", "", "Espelho aprovado: aguardando a ciência do trabalhador.")
          }
        >
          Aprovar espelho
        </button>
      )}
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
      <span className="hidden">{perfilId}</span>
    </section>
  );
}

function Ajuste({
  pessoaId,
  data,
  marcacoes,
  ajustes,
  onFeito,
  onErro,
}: {
  pessoaId: string;
  data: string;
  marcacoes: MarcacaoRow[];
  ajustes: TratamentoRow[];
  onFeito: (msg: string) => Promise<void>;
  onErro: (m: string) => void;
}) {
  const perfil = usePerfil();
  const [tipo, setTipo] = useState<"inclusao" | "desconsiderar" | "abono" | "anular">("inclusao");
  const [hora, setHora] = useState("07:00");
  const [marc, setMarc] = useState(marcacoes[0]?.id ?? "");
  const [min, setMin] = useState("");
  const [categoria, setCategoria] = useState("atestado");
  const [alvo, setAlvo] = useState(ajustes[0]?.id ?? "");
  const [motivo, setMotivo] = useState("");
  const salvar = () => {
    if (motivo.trim().length < 3) return onErro("Escreva o motivo do ajuste.");
    const base = { pessoa_id: pessoaId, data, tipo, motivo: motivo.trim() };
    const extra =
      tipo === "inclusao"
        ? { data_hora: new Date(`${data}T${hora}:00-03:00`).toISOString() }
        : tipo === "desconsiderar"
          ? { marcacao_id: marc }
          : tipo === "abono"
            ? { minutos: min ? Number(min) : null, categoria }
            : { tratamento_id: alvo };
    void tratar({ ...base, ...extra }, perfil.id)
      .then(() => onFeito("Ajuste registrado (a marcação original não muda)."))
      .catch((e: unknown) => onErro(e instanceof Error ? e.message : "Não foi possível ajustar."));
  };
  return (
    <div className="mt-1 space-y-1 rounded-xl bg-obra-fundo p-2 text-xs">
      <select
        className="field w-full text-xs"
        aria-label="Tipo de ajuste"
        value={tipo}
        onChange={(e) => setTipo(e.target.value as typeof tipo)}
      >
        <option value="inclusao">Incluir marcação esquecida</option>
        {marcacoes.length > 0 && <option value="desconsiderar">Desconsiderar marcação</option>}
        <option value="abono">Abonar (atestado, folga, compensação)</option>
        {ajustes.length > 0 && <option value="anular">Anular um ajuste</option>}
      </select>
      {tipo === "inclusao" && (
        <input
          type="time"
          className="field w-full text-xs"
          aria-label="Hora"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
      )}
      {tipo === "desconsiderar" && (
        <select
          className="field w-full text-xs"
          aria-label="Marcação"
          value={marc}
          onChange={(e) => setMarc(e.target.value)}
        >
          {marcacoes.map((m) => (
            <option key={m.id} value={m.id}>
              NSR {m.nsr} ·{" "}
              {new Date(m.data_hora).toLocaleTimeString("pt-BR", {
                timeZone: "America/Sao_Paulo",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </option>
          ))}
        </select>
      )}
      {tipo === "abono" && (
        <div className="grid grid-cols-2 gap-1">
          <select
            className="field text-xs"
            aria-label="Categoria"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
          >
            <option value="atestado">Atestado</option>
            <option value="folga">Folga</option>
            <option value="compensacao">Compensação</option>
            <option value="outro">Outro</option>
          </select>
          <input
            className="field text-xs"
            inputMode="numeric"
            aria-label="Minutos"
            placeholder="min (vazio = dia)"
            value={min}
            onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))}
          />
        </div>
      )}
      {tipo === "anular" && (
        <select
          className="field w-full text-xs"
          aria-label="Ajuste a anular"
          value={alvo}
          onChange={(e) => setAlvo(e.target.value)}
        >
          {ajustes.map((a) => (
            <option key={a.id} value={a.id}>
              {a.tipo}: {a.motivo}
            </option>
          ))}
        </select>
      )}
      <input
        className="field w-full text-xs"
        aria-label="Motivo"
        placeholder="Motivo (obrigatório)"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <button type="button" className="obra-btn min-h-10 w-full text-xs" onClick={salvar}>
        Registrar ajuste
      </button>
    </div>
  );
}

function BancoHoras({ pessoaId }: { pessoaId: string }) {
  const [s, setS] = useState<ReturnType<typeof saldoBanco> | null>(null);
  useEffect(() => {
    bancoDaPessoa(pessoaId)
      .then((l) =>
        setS(
          saldoBanco(
            l.map((x) => ({
              competencia: x.competencia,
              minutos: x.minutos,
              vencimento: x.vencimento,
            })),
            new Date().toISOString().slice(0, 10),
          ),
        ),
      )
      .catch(() => setS(null));
  }, [pessoaId]);
  if (!s) return null;
  return (
    <p className="obra-card p-3 text-sm">
      Banco de horas: <b className="tabular-nums">{fmtMin(s.saldo)}</b>
      {s.vencendo30 > 0 && (
        <span className="text-obra-laranja-texto"> · {fmtMin(s.vencendo30)} vencem em 30 dias</span>
      )}
      {s.vencido > 0 && (
        <span className="text-obra-nc"> · {fmtMin(s.vencido)} vencidas sem compensar</span>
      )}
    </p>
  );
}
