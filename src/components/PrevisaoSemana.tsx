import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Umbrella } from "lucide-react";
import { IconeClima } from "@/components/IconeClima";
import { obterPrevisao } from "@/lib/clima-store";
import { ATRIBUICAO_CLIMA, tempoDoCodigo, type DiaPrevisao } from "@/lib/clima";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const rotuloDia = (d: string, hoje: string) =>
  d === hoje
    ? "Hoje"
    : `${DIAS[new Date(`${d}T12:00:00`).getDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

// Previsão dos próximos 7 dias do empreendimento (cartões roláveis), com a atribuição da fonte.
export function PrevisaoSemana({
  empreendimentoId,
  hoje,
}: {
  empreendimentoId: string;
  hoje: string;
}) {
  const [dias, setDias] = useState<DiaPrevisao[] | null>(null);
  const [aviso, setAviso] = useState("");
  const [semLocal, setSemLocal] = useState(false);
  useEffect(() => {
    obterPrevisao(empreendimentoId).then((r) => {
      if (r.ok) {
        setDias(r.valor.dados);
        if (r.valor.desatualizado)
          setAviso("Previsão desatualizada (provedor indisponível agora).");
      } else {
        setDias([]);
        setSemLocal(/localização/i.test(r.erro));
        setAviso(r.erro);
      }
    });
  }, [empreendimentoId]);

  return (
    <section className="obra-card space-y-2 p-3" aria-label="Previsão do tempo para 7 dias">
      <h2 className="text-sm font-extrabold text-obra-grafite">Previsão — próximos 7 dias</h2>
      {dias === null ? (
        <p className="text-sm text-obra-suave">Carregando a previsão…</p>
      ) : dias.length === 0 ? (
        <p className="text-sm text-obra-suave">
          {aviso || "Previsão indisponível."}{" "}
          {semLocal && (
            <Link to="/empreendimentos/$id" params={{ id: empreendimentoId }} className="obra-link">
              Definir a localização
            </Link>
          )}
        </p>
      ) : (
        <ul className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {dias.map((d) => (
            <li
              key={d.data}
              className={`flex w-[4.6rem] shrink-0 flex-col items-center gap-0.5 rounded-2xl p-2 text-center ${d.data === hoje ? "bg-obra-bege" : "bg-obra-fundo"}`}
              aria-label={`${rotuloDia(d.data, hoje)}: ${tempoDoCodigo(d.codigo).texto}, mínima ${d.tmin ?? "—"}°, máxima ${d.tmax ?? "—"}°, chance de chuva ${d.probabilidade ?? "—"}%`}
            >
              <span className="text-[11px] font-bold text-obra-grafite">
                {rotuloDia(d.data, hoje)}
              </span>
              <IconeClima codigo={d.codigo} className="h-6 w-6 text-obra-grafite" />
              <span className="text-xs font-extrabold tabular-nums text-obra-grafite">
                {d.tmax === null ? "—" : Math.round(d.tmax)}° /{" "}
                {d.tmin === null ? "—" : Math.round(d.tmin)}°
              </span>
              <span
                className={`flex items-center gap-0.5 text-[11px] font-bold ${(d.probabilidade ?? 0) >= 60 ? "text-obra-nc" : "text-obra-suave"}`}
              >
                <Umbrella className="h-3 w-3" aria-hidden /> {d.probabilidade ?? "—"}%
              </span>
            </li>
          ))}
        </ul>
      )}
      {aviso && dias && dias.length > 0 && <p className="text-xs text-obra-suave">{aviso}</p>}
      <p className="text-[11px] text-obra-suave">{ATRIBUICAO_CLIMA}</p>
    </section>
  );
}
