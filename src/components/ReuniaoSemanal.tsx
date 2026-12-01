// Aba "Reunião" do Planejar, no mesmo formato do PDF "Plano semanal": indicadores, tarefas da
// semana (começam ou terminam nela, na mesma ordem e com as mesmas colunas), com "Cumpriu?" e o
// campo de causa / responsável / ação; atrasadas de semanas anteriores; lookahead; restrições
// pendentes; e a ata (participantes e observações). O PDF é o do plano semanal, já preenchido.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import { CamposAtraso } from "@/components/CamposAtraso";
import { useCadastrosAtraso, type Cadastros } from "@/components/cadastros-atraso";
import { AcoesPdf } from "@/components/AcoesPdf";
import { usePerfil } from "@/components/PerfilContext";
import { lerAta, salvarAta, type Ata } from "@/lib/reuniao-store";
import {
  montarReuniaoNoPlano,
  semanaEmAnalise,
  type InfoReuniao,
  type LinhaReuniao,
} from "@/lib/reuniao-semanal";
import type { LinhaTarefa } from "@/lib/plano-semanal";
import type { Planejamento } from "@/lib/last-planner-store";
import {
  dataBr,
  dataCurta,
  pct0,
  ROTULO_STATUS,
  somarDias,
  type StatusTarefa,
  type Tarefa,
} from "@/lib/last-planner";
import {
  caminhoDoLocal,
  nomeDoCaminho,
  type Empreendimento,
  type Local,
} from "@/lib/empreendimentos";

const COR_STATUS: Record<StatusTarefa, string> = {
  em_dia: "bg-obra-fundo text-obra-grafite",
  concluido: "bg-obra-ok-fundo text-obra-ok",
  alerta: "bg-obra-bege text-obra-laranja-texto",
  atrasado: "bg-obra-nc-fundo text-obra-nc",
};
const pct = (v: number | null) => (v === null ? "—" : pct0(v));

export function ReuniaoSemanal({
  emp,
  dados,
  locais,
  hoje,
  onTarefa,
}: {
  emp: Empreendimento;
  dados: Planejamento;
  locais: Local[];
  hoje: string;
  onTarefa: (t: Tarefa) => void;
}) {
  const perfil = usePerfil();
  const cadastros = useCadastrosAtraso();
  const [semana, setSemana] = useState(semanaEmAnalise(hoje));
  const { plano, reuniao, info } = useMemo(
    () =>
      montarReuniaoNoPlano(
        { ...dados, locais, empreiteiros: cadastros.empreiteiros },
        semana,
        hoje,
        cadastros.nomes,
      ),
    [dados, locais, cadastros.empreiteiros, cadastros.nomes, semana, hoje],
  );
  const tarefaPorId = useMemo(() => new Map(dados.tarefas.map((t) => [t.id, t])), [dados.tarefas]);
  const nomeLocal = (t: Tarefa) =>
    t.local_id ? nomeDoCaminho(caminhoDoLocal(locais, t.local_id)) || "—" : "Empreendimento todo";
  const nomeEmpreiteiro = (t: Tarefa) =>
    (t.empreiteiro_id && cadastros.nomes.empreiteiro(t.empreiteiro_id)) || "—";
  const ultima = somarDias(semanaEmAnalise(hoje), 7);
  const ind = plano.indicadores;

  // tarefas por agrupador, na ordem do plano
  const grupos: [string, LinhaTarefa[]][] = [];
  for (const l of plano.tarefas) {
    const g = grupos.at(-1);
    if (g && g[0] === l.agrupador) g[1].push(l);
    else grupos.push([l.agrupador, [l]]);
  }

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4" aria-label="Semana da reunião">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Semana anterior"
            onClick={() => setSemana(somarDias(semana, -7))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-xs font-bold text-obra-suave">Reunião semanal — semana de</p>
            <p className="font-extrabold text-obra-grafite">
              {dataCurta(plano.inicio)} a {dataBr(plano.fim)}
            </p>
          </div>
          <button
            type="button"
            className={`obra-icone-btn ${semana >= ultima ? "pointer-events-none opacity-30" : ""}`}
            aria-label="Próxima semana"
            disabled={semana >= ultima}
            onClick={() => setSemana(somarDias(semana, 7))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <h2 className="text-sm font-extrabold text-obra-grafite">Indicadores</h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Indicador
            rotulo="PPC da semana"
            valor={pct(ind.ppcAnterior)}
            detalhe={ind.ppcAnterior === null ? "nada programado" : "meta: 80%"}
            destaque={ind.ppcAnterior !== null && ind.ppcAnterior < 80}
          />
          <Indicador
            rotulo="PPC médio (4 semanas)"
            valor={pct(ind.ppcMedio4)}
            detalhe="meta: 80%"
          />
          <Indicador
            rotulo="Executado x previsto"
            valor={`${pct0(ind.executado)} / ${pct0(ind.previsto)}`}
            detalhe="acumulado até hoje"
          />
          <Indicador
            rotulo="IDP (prazo)"
            valor={ind.idp === null ? "—" : ind.idp.toFixed(2).replace(".", ",")}
            detalhe={
              ind.idp === null ? "" : ind.idp >= 1 ? "no prazo ou adiantado" : "abaixo do previsto"
            }
            destaque={ind.idp !== null && ind.idp < 0.9}
          />
          <Indicador
            rotulo="Tarefas da semana"
            valor={String(ind.tarefasSemana)}
            detalhe="começam ou terminam"
          />
          <Indicador
            rotulo="Causas a preencher"
            valor={String(reuniao.pendentes)}
            detalhe="sem causa ou responsável"
            destaque={reuniao.pendentes > 0}
          />
        </dl>
      </section>

      <section className="space-y-2" aria-label="Tarefas da semana">
        <div className="px-1">
          <h2 className="font-extrabold text-obra-grafite">
            Tarefas da semana ({plano.tarefas.length})
          </h2>
          <p className="text-xs text-obra-suave">
            Começam ou terminam na semana. Em “Cumpriu?”, as que deviam terminar nela; registre a
            causa das não cumpridas e das atrasadas.
          </p>
        </div>
        {!plano.tarefas.length ? (
          <p className="obra-card p-4 text-center text-sm text-obra-suave">
            Nenhuma tarefa começa ou termina nesta semana.
          </p>
        ) : (
          grupos.map(([g, linhas]) => (
            <div key={g} className="space-y-2">
              <h3 className="px-1 pt-1 text-xs font-extrabold uppercase tracking-wide text-obra-suave">
                {g}
              </h3>
              {linhas.map((l) => {
                const t = tarefaPorId.get(l.id);
                const i = info.get(l.id);
                return t && i ? (
                  <LinhaDaTarefa
                    key={l.id}
                    l={l}
                    t={t}
                    info={i}
                    cadastros={cadastros}
                    onTarefa={onTarefa}
                  />
                ) : null;
              })}
            </div>
          ))
        )}
      </section>

      {reuniao.anteriores.length > 0 && (
        <section className="space-y-2" aria-label="Atrasadas de semanas anteriores">
          <div className="px-1">
            <h2 className="font-extrabold text-obra-grafite">
              Ainda atrasadas de semanas anteriores ({reuniao.anteriores.length})
            </h2>
            <p className="text-xs text-obra-suave">
              Término antes da semana e ainda não concluídas.
            </p>
          </div>
          {reuniao.anteriores.map((r) => (
            <LinhaAnterior
              key={r.tarefa.id}
              r={r}
              local={nomeLocal(r.tarefa)}
              empreiteiro={nomeEmpreiteiro(r.tarefa)}
              cadastros={cadastros}
              onTarefa={onTarefa}
            />
          ))}
        </section>
      )}

      <Recolhivel titulo={`Lookahead — próximas 3 semanas (${plano.lookahead.length})`}>
        {!plano.lookahead.length ? (
          <p className="text-sm text-obra-suave">Nenhuma tarefa começa nas próximas 3 semanas.</p>
        ) : (
          <ul className="divide-y divide-obra-borda">
            {plano.lookahead.map((l) => (
              <li
                key={l.id}
                className={`py-2 text-sm ${l.impedida ? "text-obra-nc" : "text-obra-grafite"}`}
              >
                <span className="font-bold">
                  +{l.semana} · {l.tarefa}
                </span>
                <span className="block text-xs text-obra-suave">
                  {l.agrupador} · {l.local} · {l.empreiteiro} · {dataCurta(l.inicio)} a{" "}
                  {dataCurta(l.termino)}
                </span>
                <span
                  className={`block text-xs font-bold ${l.impedida ? "text-obra-nc" : "text-obra-ok"}`}
                >
                  {l.impedida
                    ? `Impedida${l.restricoesPendentes ? ` · ${l.restricoesPendentes} restrição(ões)` : ""}${l.antecessorasPendentes.length ? ` · falta: ${l.antecessorasPendentes.join(", ")}` : ""}`
                    : "Liberada"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Recolhivel>

      <Recolhivel titulo={`Restrições pendentes (${plano.restricoes.length})`}>
        {!plano.restricoes.length ? (
          <p className="text-sm text-obra-suave">Nenhuma restrição pendente.</p>
        ) : (
          <ul className="divide-y divide-obra-borda">
            {plano.restricoes.map((r) => (
              <li key={r.id} className="py-2 text-sm text-obra-grafite">
                <span className="font-bold">
                  {r.tipo}: {r.descricao}
                </span>
                <span className="block text-xs text-obra-suave">
                  {r.tarefa} · {r.responsavel} · prazo {dataBr(r.prazo)}
                </span>
                <span
                  className={`block text-xs font-bold ${r.status === "atrasada" ? "text-obra-nc" : "text-obra-laranja-texto"}`}
                >
                  {r.status === "atrasada" ? "Atrasada" : "Aberta"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Recolhivel>

      <AtaDaReuniao
        key={`${emp.id}-${semana}`}
        emp={emp}
        semana={semana}
        hoje={hoje}
        gerarPdf={async (ata) => {
          const { gerarPdfPlanoSemanal } = await import("@/lib/plano-semanal-pdf");
          return gerarPdfPlanoSemanal(
            plano,
            { empresa: perfil.empresaNome, empreendimento: emp.nome, emissao: hoje },
            { info, anteriores: reuniao.anteriores, nomeLocal, nomeEmpreiteiro, ata },
          );
        }}
      />
    </div>
  );
}

function Indicador({
  rotulo,
  valor,
  detalhe,
  destaque = false,
}: {
  rotulo: string;
  valor: string;
  detalhe: string;
  destaque?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-2 ${destaque ? "border-obra-nc bg-obra-nc-fundo" : "border-obra-borda bg-obra-bege"}`}
    >
      <dt className="text-[11px] font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-lg font-extrabold tabular-nums ${destaque ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
      <dd className={`text-[11px] ${destaque ? "font-bold text-obra-nc" : "text-obra-suave"}`}>
        {detalhe}
      </dd>
    </div>
  );
}

function Recolhivel({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="obra-card group overflow-hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4">
        <span className="flex-1 font-extrabold text-obra-grafite">{titulo}</span>
        <ChevronDown
          className="h-5 w-5 text-obra-suave transition group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-t border-obra-borda px-4 py-2">{children}</div>
    </details>
  );
}

function ResumoAtraso({
  causa,
  responsavel,
  acao,
  onAlterar,
}: {
  causa: string;
  responsavel: string;
  acao: string;
  onAlterar: () => void;
}) {
  return (
    <button
      type="button"
      className="w-full rounded-xl bg-obra-fundo p-3 text-left text-sm"
      onClick={onAlterar}
    >
      <span className="block text-obra-grafite">
        <b>Causa:</b> {causa || "—"} · <b>Responsável:</b> {responsavel || "—"}
      </span>
      {acao && <span className="block text-obra-suave">Ação: {acao}</span>}
      <span className="mt-1 block text-xs font-bold text-obra-laranja-texto">Alterar</span>
    </button>
  );
}

function LinhaDaTarefa({
  l,
  t,
  info,
  cadastros,
  onTarefa,
}: {
  l: LinhaTarefa;
  t: Tarefa;
  info: InfoReuniao;
  cadastros: Cadastros;
  onTarefa: (t: Tarefa) => void;
}) {
  const pendente = info.precisaCausa && (!info.causa || !info.responsavel);
  const [aberto, setAberto] = useState(pendente);
  const [incluir, setIncluir] = useState(false);
  return (
    <article
      className={`obra-card space-y-2 border-l-4 p-4 ${info.cumpriu === false ? "border-obra-nc" : info.cumpriu ? "border-obra-ok" : "border-obra-borda"}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to="/planejamento/$id"
            params={{ id: t.id }}
            className="font-bold text-obra-grafite"
          >
            {l.tarefa}
          </Link>
          <p className="text-xs text-obra-suave">
            {l.local} · {l.empreiteiro}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-extrabold ${COR_STATUS[l.status]}`}
        >
          {ROTULO_STATUS[l.status]}
        </span>
      </div>
      <dl className="grid grid-cols-5 gap-1 text-center text-xs">
        {[
          ["Início", dataCurta(l.inicio)],
          ["Término", dataCurta(l.termino)],
          ["Prev. %", pct0(l.previsto)],
          ["Exec. %", pct0(l.executado)],
          ["Cumpriu?", info.cumpriu === true ? "Sim" : info.cumpriu === false ? "Não" : "—"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-obra-fundo px-1 py-1.5">
            <dt className="text-[10px] font-bold text-obra-suave">{k}</dt>
            <dd
              className={`font-extrabold tabular-nums ${k === "Cumpriu?" && info.cumpriu === false ? "text-obra-nc" : k === "Cumpriu?" && info.cumpriu ? "text-obra-ok" : "text-obra-grafite"}`}
            >
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {info.precisaCausa || info.causa || incluir ? (
        <>
          {pendente && (
            <p className="flex items-center gap-1 text-xs font-extrabold text-obra-nc">
              <CircleAlert className="h-3.5 w-3.5" aria-hidden /> Registre a causa e o responsável
            </p>
          )}
          {aberto || incluir ? (
            <CamposAtraso tarefa={t} cadastros={cadastros} onTarefa={onTarefa} compacto />
          ) : (
            <ResumoAtraso
              causa={info.causa}
              responsavel={info.responsavel}
              acao={info.acao}
              onAlterar={() => setAberto(true)}
            />
          )}
        </>
      ) : info.cumpriu ? null : (
        <button type="button" className="obra-link text-xs" onClick={() => setIncluir(true)}>
          Registrar causa mesmo assim
        </button>
      )}
    </article>
  );
}

function LinhaAnterior({
  r,
  local,
  empreiteiro,
  cadastros,
  onTarefa,
}: {
  r: LinhaReuniao;
  local: string;
  empreiteiro: string;
  cadastros: Cadastros;
  onTarefa: (t: Tarefa) => void;
}) {
  const [aberto, setAberto] = useState(r.pendente);
  const t = r.tarefa;
  return (
    <article
      className={`obra-card space-y-2 border-l-4 p-4 ${r.pendente ? "border-obra-nc" : "border-obra-borda"}`}
    >
      <div>
        <Link to="/planejamento/$id" params={{ id: t.id }} className="font-bold text-obra-grafite">
          {t.nome}
        </Link>
        <p className="text-xs text-obra-suave">
          {t.agrupador.trim() || "Sem agrupador"} · {local} · {empreiteiro} · término{" "}
          {dataCurta(t.termino)} · {pct0(t.executado)} executado
        </p>
      </div>
      {aberto ? (
        <CamposAtraso tarefa={t} cadastros={cadastros} onTarefa={onTarefa} compacto />
      ) : (
        <ResumoAtraso
          causa={r.causa}
          responsavel={r.responsavel}
          acao={r.acao}
          onAlterar={() => setAberto(true)}
        />
      )}
    </article>
  );
}

function AtaDaReuniao({
  emp,
  semana,
  hoje,
  gerarPdf,
}: {
  emp: Empreendimento;
  semana: string;
  hoje: string;
  gerarPdf: (ata: Ata | null) => Promise<Blob>;
}) {
  const [ata, setAta] = useState<Ata | null | undefined>(undefined);
  const [data, setData] = useState(hoje);
  const [participantes, setParticipantes] = useState("");
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    lerAta(emp.id, semana)
      .then((a) => {
        setAta(a);
        if (a) {
          setData(a.realizada_em);
          setParticipantes(a.participantes);
          setObs(a.observacoes);
        }
      })
      .catch(() => setAta(null));
  }, [emp.id, semana]);

  const salvar = async () => {
    setOcupado(true);
    setMsg(null);
    try {
      setAta(
        await salvarAta(emp.id, semana, {
          realizada_em: data || hoje,
          participantes,
          observacoes: obs,
        }),
      );
      setMsg({ tipo: "ok", texto: "Ata salva." });
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível salvar a ata. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Ata da reunião">
      <h2 className="font-extrabold text-obra-grafite">Participantes e observações</h2>
      <p className="text-xs text-obra-suave">
        {ata === undefined
          ? "Carregando…"
          : ata
            ? `Reunião registrada em ${dataBr(ata.realizada_em)}.`
            : "Reunião ainda não registrada para esta semana."}
      </p>
      <label className="obra-label">
        Data da reunião
        <input
          className="obra-input mt-1"
          type="date"
          value={data}
          max={hoje}
          onChange={(e) => setData(e.target.value)}
        />
      </label>
      <label className="obra-label">
        Participantes
        <textarea
          className="obra-input mt-1 min-h-16"
          placeholder="Ex.: Eng. Ana, mestre João, Alvenarias Silva"
          value={participantes}
          onChange={(e) => setParticipantes(e.target.value)}
        />
      </label>
      <label className="obra-label">
        Observações
        <textarea
          className="obra-input mt-1 min-h-24"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      </label>
      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "obra-aviso"}
        >
          {msg.texto}
        </p>
      )}
      <button type="button" className="obra-btn w-full" disabled={ocupado} onClick={salvar}>
        {ocupado ? "Salvando…" : ata ? "Salvar alterações" : "Registrar a reunião"}
      </button>
      <AcoesPdf
        nome={`reuniao-semanal ${emp.nome} ${semana}.pdf`.replace(/[\\/:*?"<>|]/g, "")}
        titulo={`Reunião semanal — ${emp.nome}`}
        gerar={() => gerarPdf(ata ?? null)}
        rotuloGerar="PDF da reunião"
      />
    </section>
  );
}
