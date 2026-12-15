import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { diariosComEfetivo } from "@/lib/diario-store";
import { efetivoDoEmpreiteiro } from "@/lib/diario-integracoes";
import { dataBr } from "@/lib/last-planner";
import { useAssinatura } from "@/components/assinatura-contexto";
import { divergenciaMedicao } from "@/lib/efetivo";
import { pessoasDiaPorEmpresa } from "@/lib/gp-store";

// Medição: efetivo diário do empreiteiro no período, tirado dos RDOs (conferência do que foi medido).
export function EfetivoNaMedicao({
  empreendimentoId,
  empreiteiroId,
  empreiteiro,
  inicio,
  fim,
}: {
  empreendimentoId: string;
  empreiteiroId: string;
  empreiteiro: string;
  inicio: string;
  fim: string;
}) {
  const [r, setR] = useState<ReturnType<typeof efetivoDoEmpreiteiro> | null>(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    diariosComEfetivo(empreendimentoId, inicio, fim)
      .then((l) => setR(efetivoDoEmpreiteiro(l, empreiteiroId, inicio, fim)))
      .catch(() => setR(null));
  }, [empreendimentoId, empreiteiroId, inicio, fim]);
  if (!r) return null;
  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <section className="obra-card space-y-2 p-4" aria-label="Efetivo do empreiteiro nos RDOs">
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Users className="h-5 w-5" aria-hidden /> Efetivo de {empreiteiro} no período (RDO)
      </h2>
      {r.dias.length === 0 ? (
        <p className="text-sm text-obra-suave">
          Nenhum efetivo deste empreiteiro nos RDOs de {dataBr(inicio)} a {dataBr(fim)}.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Dias", String(r.dias.length)],
              ["Média/dia", fmt(r.media)],
              ["Homens-dia", String(r.homensDia)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-obra-fundo p-2">
                <dt className="text-xs font-bold text-obra-suave">{k}</dt>
                <dd className="text-lg font-extrabold text-obra-grafite">{v}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            className="obra-btn-claro w-full text-sm"
            onClick={() => setAberto(!aberto)}
          >
            {aberto ? "Ocultar dia a dia" : "Ver dia a dia"}
          </button>
          <NaPortaria
            empreendimentoId={empreendimentoId}
            empreiteiroId={empreiteiroId}
            inicio={inicio}
            fim={fim}
            informado={r.homensDia}
          />
          {aberto && (
            <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda text-sm">
              {r.dias.map((d) => (
                <li key={d.data} className="flex justify-between px-3 py-2">
                  <span>{dataBr(d.data)}</span>
                  <span className="font-bold tabular-nums">{d.total}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

// Gestão de Pessoas: pessoas-dia registradas na portaria × homens-dia informados no RDO.
function NaPortaria({
  empreendimentoId,
  empreiteiroId,
  inicio,
  fim,
  informado,
}: {
  empreendimentoId: string;
  empreiteiroId: string;
  inicio: string;
  fim: string;
  informado: number;
}) {
  const { liberado } = useAssinatura();
  const [n, setN] = useState<number | null>(null);
  const ativo = liberado("gestao_pessoas");
  useEffect(() => {
    if (!ativo) return;
    pessoasDiaPorEmpresa(empreendimentoId, inicio, fim)
      .then((l) => setN(l.find((x) => x.empreiteiro_id === empreiteiroId)?.pessoas_dia ?? 0))
      .catch(() => setN(null));
  }, [ativo, empreendimentoId, empreiteiroId, inicio, fim]);
  if (n === null) return null;
  const d = divergenciaMedicao(informado, n);
  return (
    <p
      className={`rounded-xl p-2 text-sm ${d.alerta ? "bg-obra-nc-fundo text-obra-nc" : "bg-obra-fundo"}`}
    >
      Na portaria (acesso registrado): <b>{n}</b> pessoas-dia
      {n || informado
        ? ` · diferença ${d.dif > 0 ? "+" : ""}${d.dif} (${d.pct.toLocaleString("pt-BR")}%)`
        : ""}
      {d.alerta && " — confira antes de medir"}
    </p>
  );
}
