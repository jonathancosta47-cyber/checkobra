// Aba "Reunião" do Planejar: a semana em análise (padrão: a anterior), as tarefas programadas
// para terminar nela, causa / responsável / ação de cada não cumprida, as atrasadas de antes e a
// ata (data, participantes, observações), com PDF da ata.
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import { CamposAtraso } from "@/components/CamposAtraso";
import { useCadastrosAtraso, type Cadastros } from "@/components/cadastros-atraso";
import { AcoesPdf } from "@/components/AcoesPdf";
import { usePerfil } from "@/components/PerfilContext";
import { lerAta, salvarAta, type Ata } from "@/lib/reuniao-store";
import { montarReuniao, semanaEmAnalise, type LinhaReuniao } from "@/lib/reuniao-semanal";
import { dataBr, dataCurta, pct0, somarDias, type Tarefa } from "@/lib/last-planner";
import {
  caminhoDoLocal,
  nomeDoCaminho,
  type Empreendimento,
  type Local,
} from "@/lib/empreendimentos";

export function ReuniaoSemanal({
  emp,
  tarefas,
  locais,
  hoje,
  onTarefa,
}: {
  emp: Empreendimento;
  tarefas: Tarefa[];
  locais: Local[];
  hoje: string;
  onTarefa: (t: Tarefa) => void;
}) {
  const perfil = usePerfil();
  const cadastros = useCadastrosAtraso();
  const [semana, setSemana] = useState(semanaEmAnalise(hoje));
  const r = useMemo(
    () => montarReuniao(tarefas, semana, hoje, cadastros.nomes),
    [tarefas, semana, hoje, cadastros.nomes],
  );
  const nomeLocal = (id: string | null) => (id ? nomeDoCaminho(caminhoDoLocal(locais, id)) : "");
  const [verCumpridas, setVerCumpridas] = useState(false);
  const naoCumpridas = r.daSemana.filter((l) => !l.cumpriu);
  const cumpridas = r.daSemana.filter((l) => l.cumpriu);

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4" aria-label="Semana em análise">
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
            <p className="text-xs font-bold text-obra-suave">Semana em análise</p>
            <p className="font-extrabold text-obra-grafite">
              {dataCurta(r.semana)} a {dataCurta(r.fim)}
            </p>
          </div>
          <button
            type="button"
            className={`obra-icone-btn ${semana >= somarDias(semanaEmAnalise(hoje), 7) ? "pointer-events-none opacity-30" : ""}`}
            aria-label="Próxima semana"
            disabled={semana >= somarDias(semanaEmAnalise(hoje), 7)}
            onClick={() => setSemana(somarDias(semana, 7))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ["PPC", r.ppc === null ? "—" : pct0(r.ppc)],
            ["Cumpridas", `${r.cumpridas} de ${r.planejadas}`],
            ["A preencher", String(r.pendentes)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-obra-fundo p-2">
              <dt className="text-xs font-bold text-obra-suave">{k}</dt>
              <dd
                className={`text-lg font-extrabold tabular-nums ${k === "A preencher" && r.pendentes ? "text-obra-nc" : "text-obra-grafite"}`}
              >
                {v}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-obra-suave">
          Para cada tarefa não cumprida, registre a causa, o responsável e a ação corretiva. Tudo
          salva na hora.
        </p>
      </section>

      <section className="space-y-2" aria-label="Não cumpridas na semana">
        <h2 className="px-1 font-extrabold text-obra-grafite">
          Não cumpridas na semana ({naoCumpridas.length})
        </h2>
        {r.planejadas === 0 ? (
          <p className="obra-card p-4 text-center text-sm text-obra-suave">
            Nenhuma tarefa programada para terminar nesta semana.
          </p>
        ) : naoCumpridas.length === 0 ? (
          <p className="obra-card p-4 text-center text-sm font-bold text-obra-ok">
            Todas as tarefas da semana foram cumpridas.
          </p>
        ) : (
          naoCumpridas.map((l) => (
            <CartaoTarefa
              key={l.tarefa.id}
              l={l}
              local={nomeLocal(l.tarefa.local_id)}
              cadastros={cadastros}
              onTarefa={onTarefa}
            />
          ))
        )}
        {cumpridas.length > 0 && (
          <button
            type="button"
            className="obra-btn-claro w-full text-sm"
            onClick={() => setVerCumpridas(!verCumpridas)}
          >
            {verCumpridas ? "Ocultar" : "Ver"} as cumpridas ({cumpridas.length})
          </button>
        )}
        {verCumpridas && (
          <ul className="obra-card divide-y divide-obra-borda">
            {cumpridas.map((l) => (
              <li key={l.tarefa.id} className="flex items-center gap-2 px-4 py-3 text-sm">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-obra-ok" aria-hidden />
                <span className="min-w-0 flex-1 text-obra-grafite">{l.tarefa.nome}</span>
                <span className="text-xs text-obra-suave">{dataCurta(l.tarefa.termino)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {r.anteriores.length > 0 && (
        <section className="space-y-2" aria-label="Atrasadas de semanas anteriores">
          <h2 className="px-1 font-extrabold text-obra-grafite">
            Ainda atrasadas de semanas anteriores ({r.anteriores.length})
          </h2>
          {r.anteriores.map((l) => (
            <CartaoTarefa
              key={l.tarefa.id}
              l={l}
              local={nomeLocal(l.tarefa.local_id)}
              cadastros={cadastros}
              onTarefa={onTarefa}
            />
          ))}
        </section>
      )}

      <AtaDaReuniao
        key={`${emp.id}-${semana}`}
        emp={emp}
        semana={semana}
        hoje={hoje}
        gerarPdf={async (ata) => {
          const { gerarPdfAta } = await import("@/lib/reuniao-pdf");
          return gerarPdfAta(r, ata, {
            empresa: perfil.empresaNome,
            empreendimento: emp.nome,
            local: (t) => nomeLocal(t.local_id),
          });
        }}
      />
    </div>
  );
}

function CartaoTarefa({
  l,
  local,
  cadastros,
  onTarefa,
}: {
  l: LinhaReuniao;
  local: string;
  cadastros: Cadastros;
  onTarefa: (t: Tarefa) => void;
}) {
  const [aberto, setAberto] = useState(l.pendente);
  const t = l.tarefa;
  return (
    <article
      className={`obra-card space-y-2 border-l-4 p-4 ${l.pendente ? "border-obra-nc" : "border-obra-borda"}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to="/planejamento/$id"
            params={{ id: t.id }}
            className="font-bold text-obra-grafite"
          >
            {t.nome}
          </Link>
          <p className="text-xs text-obra-suave">
            {local ? `${local} · ` : ""}término {dataBr(t.termino)} · {t.executado}% executado
          </p>
        </div>
        {l.pendente && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-obra-nc-fundo px-2 py-0.5 text-xs font-extrabold text-obra-nc">
            <CircleAlert className="h-3.5 w-3.5" aria-hidden /> Preencher
          </span>
        )}
      </div>
      {!aberto ? (
        <button
          type="button"
          className="w-full rounded-xl bg-obra-fundo p-3 text-left text-sm"
          onClick={() => setAberto(true)}
        >
          <span className="block text-obra-grafite">
            <b>Causa:</b> {l.causa || "—"} · <b>Responsável:</b> {l.responsavel || "—"}
          </span>
          {l.acao && <span className="block text-obra-suave">Ação: {l.acao}</span>}
          <span className="mt-1 block text-xs font-bold text-obra-laranja-texto">Alterar</span>
        </button>
      ) : (
        <CamposAtraso tarefa={t} cadastros={cadastros} onTarefa={onTarefa} compacto />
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
      <h2 className="font-extrabold text-obra-grafite">Ata da reunião</h2>
      <p className="text-xs text-obra-suave">
        {ata === undefined
          ? "Carregando…"
          : ata
            ? `Registrada em ${dataBr(ata.realizada_em)}.`
            : "Ainda não registrada para esta semana."}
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
        Observações e combinados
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
        {ocupado ? "Salvando…" : ata ? "Salvar alterações da ata" : "Registrar a reunião"}
      </button>
      <AcoesPdf
        nome={`Ata reuniao ${emp.nome} ${semana}.pdf`.replace(/[\\/:*?"<>|]/g, "")}
        titulo={`Ata da reunião semanal — ${emp.nome}`}
        gerar={() => gerarPdf(ata ?? null)}
        rotuloGerar="PDF da ata"
      />
    </section>
  );
}
