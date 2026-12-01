import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CloudRain } from "lucide-react";
import { obterPrevisao } from "@/lib/clima-store";
import { listarDiarios, lerConfigRdo } from "@/lib/diario-store";
import {
  alertasDeChuva,
  CONFIG_RDO_PADRAO,
  datasImpraticaveis,
  impraticaveisPorMes,
  sugerirCausaClima,
  type AlertaChuva,
} from "@/lib/diario-integracoes";
import { frenteDe, nomeFrente } from "@/lib/sequenciamento";
import { dataBr, inicioDoMes, rotuloMes, somarDias, type Tarefa } from "@/lib/last-planner";

// Painel do Planejar: dias impraticáveis (Diário de obra) por mês, tarefas não cumpridas com
// sugestão de causa "Clima" e alerta de chuva prevista nas frentes externas.
export function ClimaNoPlanejar({
  empreendimentoId,
  tarefas,
  hoje,
}: {
  empreendimentoId: string;
  tarefas: Tarefa[];
  hoje: string;
}) {
  const [diarios, setDiarios] = useState<Awaited<ReturnType<typeof listarDiarios>>>([]);
  const [alertas, setAlertas] = useState<AlertaChuva[]>([]);
  const de = inicioDoMes(somarDias(inicioDoMes(hoje), -32)); // este mês e os 2 anteriores
  useEffect(() => {
    const desde = tarefas.reduce((m, t) => (t.inicio < m ? t.inicio : m), de);
    listarDiarios(empreendimentoId, desde, hoje)
      .then(setDiarios)
      .catch(() => setDiarios([]));
    Promise.all([
      obterPrevisao(empreendimentoId),
      lerConfigRdo().catch(() => CONFIG_RDO_PADRAO),
    ]).then(([p, cfg]) => {
      if (p.ok) setAlertas(alertasDeChuva(tarefas, p.valor.dados, cfg, frenteDe));
    });
  }, [empreendimentoId, tarefas, hoje, de]);

  const meses = impraticaveisPorMes(diarios).filter(([m]) => m >= de.slice(0, 7));
  const imp = useMemo(() => datasImpraticaveis(diarios), [diarios]);
  const comSugestao = tarefas.filter((t) => sugerirCausaClima(t, imp, hoje)).length;
  if (!diarios.length && !alertas.length) return null;

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Clima e Diário de obra">
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <CloudRain className="h-5 w-5" aria-hidden /> Clima (Diário de obra)
      </h2>
      {alertas.length > 0 && (
        <div role="alert" className="space-y-1 rounded-2xl bg-obra-nc-fundo p-3">
          <p className="text-sm font-extrabold text-obra-nc">Chuva prevista em frentes externas</p>
          <ul className="space-y-1 text-sm text-obra-grafite">
            {alertas.map((a) => (
              <li key={a.tarefa_id}>
                <Link to="/planejamento/$id" params={{ id: a.tarefa_id }} className="obra-link">
                  {a.nome}
                </Link>{" "}
                <span className="text-obra-suave">
                  ({nomeFrente(a.frente)}) · {a.dias.map(dataBr).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="flex flex-wrap gap-2" aria-label="Dias impraticáveis por mês">
        {(meses.length ? meses : [[hoje.slice(0, 7), 0] as [string, number]]).map(([m, n]) => (
          <li key={m} className="rounded-xl bg-obra-fundo px-3 py-2 text-sm">
            <span className="block text-xs font-bold capitalize text-obra-suave">
              {rotuloMes(`${m}-01`)}
            </span>
            <span className="font-extrabold text-obra-grafite">
              {n} {n === 1 ? "dia impraticável" : "dias impraticáveis"}
            </span>
          </li>
        ))}
      </ul>
      {comSugestao > 0 && (
        <p className="text-sm text-obra-grafite">
          {comSugestao} tarefa(s) não cumprida(s) sem causa tiveram dia impraticável no prazo: abra
          a tarefa para usar a causa “Clima”.
        </p>
      )}
    </section>
  );
}
