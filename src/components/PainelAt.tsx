import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Lightbulb, Repeat } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { custosDosChamados, type ChamadoComLocal } from "@/lib/assistencia-store";
import {
  custosPor,
  indicadores,
  licoesAprendidas,
  paretoPorCausa,
  paretoPorSistema,
  porUnidade,
  type BarraPareto,
  type CustoChamado,
} from "@/lib/assistencia-painel";
import type { RegraSla } from "@/lib/assistencia";
import type { Empreendimento } from "@/lib/empreendimentos";
import { reais } from "@/lib/moeda";
import { rotuloAtividade } from "@/lib/sequenciamento";

// Painel da AT (mesmas regras de gráfico do Last Planner: barras horizontais finas com o valor
// escrito ao lado, uma cor por papel, rótulos em texto, descrição para leitores de tela).
export function PainelAt({
  chamados,
  regras,
  feriados,
}: {
  chamados: ChamadoComLocal[];
  regras: RegraSla[];
  feriados: ReadonlySet<string>;
  emp: Empreendimento;
}) {
  const perfil = usePerfil();
  const podeVerCustos = gerencia(perfil.papel);
  const [custos, setCustos] = useState<CustoChamado[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!podeVerCustos) return;
    custosDosChamados(chamados.map((c) => c.id))
      .then(setCustos)
      .catch(() => setCustos([]));
    listarEmpreiteiros()
      .then((l) => setEmpreiteiros(new Map(l.map((e) => [e.id, e.nome]))))
      .catch(() => undefined);
  }, [chamados, podeVerCustos]);

  const agora = useMemo(() => new Date(), []);
  const ind = indicadores(chamados, regras, agora, feriados);
  const sistemas = paretoPorSistema(chamados);
  const causas = paretoPorCausa(chamados);
  const unidades = porUnidade(chamados).slice(0, 8);
  const licoes = licoesAprendidas(chamados).slice(0, 6);
  const nomeEmp = (id: string) => empreiteiros.get(id) ?? "Empreiteiro";
  const porCausa = custosPor(chamados, custos, "causa", nomeEmp);
  const porEmpreiteiro = custosPor(chamados, custos, "empreiteiro", nomeEmp);

  if (!chamados.length)
    return (
      <p className="obra-card mt-4 p-6 text-center text-sm text-obra-suave">
        O painel aparece quando houver chamados neste empreendimento.
      </p>
    );

  const num1 = (n: number | null, suf: string) =>
    n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${suf}`;
  return (
    <section className="obra-card mt-4 space-y-6 p-4" aria-label="Painel da assistência técnica">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi rotulo="Em aberto" valor={String(ind.abertos)} />
        <Kpi
          rotulo="SLA vencido"
          valor={String(ind.slaVencido)}
          tom={ind.slaVencido ? "nc" : "ok"}
        />
        <Kpi rotulo="Concluídos no mês" valor={String(ind.concluidosNoMes)} />
        <Kpi
          rotulo="1º atendimento (média)"
          valor={num1(ind.mediaAtendimentoHoras, "h")}
          extra="da abertura à triagem"
        />
        <Kpi
          rotulo="Solução (média)"
          valor={num1(ind.mediaSolucaoDias, "dias")}
          extra="da abertura à conclusão"
        />
        <Kpi
          rotulo="Procedentes"
          valor={ind.pctProcedente === null ? "—" : `${Math.round(ind.pctProcedente)}%`}
          extra={
            ind.comParecer
              ? `de ${ind.comParecer} com parecer (parcial conta)`
              : "sem pareceres ainda"
          }
        />
      </div>

      <Pareto titulo="Chamados por sistema" barras={sistemas} vazio="Sem chamados." />
      <Pareto
        titulo="Chamados por causa"
        barras={causas}
        vazio="Nenhum chamado vistoriado com causa."
      />

      <div className="space-y-2">
        <Titulo extra="mais chamados primeiro">Chamados por unidade</Titulo>
        <ul className="space-y-1.5">
          {unidades.map((u) => (
            <li
              key={u.local_id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm"
            >
              <span className="min-w-0">
                <span className="block truncate font-bold text-obra-grafite" title={u.local_nome}>
                  {u.local_nome}
                </span>
                {u.reincidencias > 0 && (
                  <span className="flex items-center gap-1 text-xs font-bold text-obra-laranja-texto">
                    <Repeat className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {u.reincidencias} {u.reincidencias === 1 ? "reincidência" : "reincidências"}:{" "}
                    {u.sistemaReincidente.join(", ")}
                  </span>
                )}
              </span>
              <span className="font-extrabold tabular-nums text-obra-grafite">
                {u.qtd} {u.qtd === 1 ? "chamado" : "chamados"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {podeVerCustos && (
        <div className="space-y-4">
          <BarrasValor titulo="Custo por causa" itens={porCausa} />
          <BarrasValor titulo="Custo por empreiteiro" itens={porEmpreiteiro} />
          <p className="text-xs text-obra-suave">Custos visíveis só para admin e engenheiro.</p>
        </div>
      )}

      <div className="space-y-2">
        <Titulo>Lições aprendidas</Titulo>
        <p className="text-xs text-obra-suave">
          Atividades do sequenciamento com mais chamados procedentes por falha de execução. Revise
          as FVS dessas atividades e reforce os critérios nas próximas obras.
        </p>
        {licoes.length === 0 ? (
          <p className="text-sm text-obra-suave">
            Nenhum chamado procedente por falha de execução com atividade registrada na vistoria.
          </p>
        ) : (
          <ul className="space-y-2">
            {licoes.map((l) => (
              <li key={l.codigo} className="flex items-center gap-3 rounded-2xl bg-obra-fundo p-3">
                <Lightbulb className="h-5 w-5 shrink-0 text-obra-dourado-texto" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-obra-grafite">
                    {rotuloAtividade(l.codigo)}
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {l.qtd} {l.qtd === 1 ? "chamado procedente" : "chamados procedentes"}
                  </span>
                </span>
                <Link
                  to="/qualidade"
                  search={{ aba: "fvs", atividade: l.codigo }}
                  className="obra-btn-claro shrink-0 text-sm"
                >
                  Ver FVS
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Titulo({ children, extra }: { children: string; extra?: string | undefined }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-base font-extrabold text-obra-grafite">{children}</h3>
      {extra && <span className="text-xs text-obra-suave">{extra}</span>}
    </div>
  );
}

function Kpi({
  rotulo,
  valor,
  extra,
  tom,
}: {
  rotulo: string;
  valor: string;
  extra?: string;
  tom?: "ok" | "nc";
}) {
  return (
    <div className="rounded-2xl bg-obra-fundo p-3">
      <p className="text-xs font-bold text-obra-suave">{rotulo}</p>
      <p
        className={`text-2xl font-extrabold leading-tight ${tom === "nc" ? "text-obra-nc" : tom === "ok" ? "text-obra-ok" : "text-obra-grafite"}`}
      >
        {valor}
      </p>
      {extra && <p className="text-xs text-obra-suave">{extra}</p>}
    </div>
  );
}

// Pareto: barras da maior para a menor, com a quantidade e o % acumulado escritos.
function Pareto({
  titulo,
  barras,
  vazio,
}: {
  titulo: string;
  barras: BarraPareto[];
  vazio: string;
}) {
  const max = Math.max(1, ...barras.map((b) => b.qtd));
  return (
    <div className="space-y-2">
      <Titulo extra={barras.length ? "% acumulado à direita" : undefined}>{titulo}</Titulo>
      {barras.length === 0 ? (
        <p className="text-sm text-obra-suave">{vazio}</p>
      ) : (
        <ul className="space-y-1.5">
          {barras.slice(0, 8).map((b) => (
            <li
              key={b.rotulo}
              className="grid grid-cols-[minmax(0,8.5rem)_1fr_1.75rem_2.5rem] items-center gap-2 text-xs"
              role="img"
              aria-label={`${b.rotulo}: ${b.qtd} ${b.qtd === 1 ? "chamado" : "chamados"}, ${b.pctAcumulado}% acumulado`}
            >
              <span className="truncate font-bold text-obra-grafite" title={b.rotulo}>
                {b.rotulo}
              </span>
              <div className="h-3 overflow-hidden rounded-full bg-obra-fundo">
                <div
                  className="h-full rounded-full bg-obra-destaque-forte"
                  style={{ width: `${(b.qtd / max) * 100}%` }}
                />
              </div>
              <span className="text-right font-extrabold tabular-nums text-obra-grafite">
                {b.qtd}
              </span>
              <span className="text-right tabular-nums text-obra-suave">{b.pctAcumulado}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BarrasValor({
  titulo,
  itens,
}: {
  titulo: string;
  itens: { rotulo: string; total: bigint }[];
}) {
  const max = itens.reduce((m, i) => (i.total > m ? i.total : m), 1n);
  const soma = itens.reduce((s, i) => s + i.total, 0n);
  return (
    <div className="space-y-2">
      <Titulo extra={itens.length ? `total ${reais(soma)}` : undefined}>{titulo}</Titulo>
      {itens.length === 0 ? (
        <p className="text-sm text-obra-suave">Nenhum custo lançado.</p>
      ) : (
        <ul className="space-y-1.5">
          {itens.map((i) => (
            <li
              key={i.rotulo}
              className="grid grid-cols-[minmax(0,8.5rem)_1fr_6.5rem] items-center gap-2 text-xs"
              role="img"
              aria-label={`${i.rotulo}: ${reais(i.total)}`}
            >
              <span className="truncate font-bold text-obra-grafite" title={i.rotulo}>
                {i.rotulo}
              </span>
              <div className="h-3 overflow-hidden rounded-full bg-obra-fundo">
                <div
                  className="h-full rounded-full bg-obra-neutro"
                  style={{ width: `${(Number(i.total) / Number(max)) * 100}%` }}
                />
              </div>
              <span className="text-right font-extrabold tabular-nums text-obra-grafite">
                {reais(i.total)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
