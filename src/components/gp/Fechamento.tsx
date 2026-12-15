// Fechamento do período (ex.: 21 a 20), só funcionários próprios: abre o período para todos, revisa
// as inconsistências de cada espelho, o gestor aprova, o trabalhador dá ciência (ou recusa) pelo
// celular e o RH fecha. Reabrir só com justificativa (fica no histórico). Com banco de horas ligado,
// o saldo do período entra no banco ao fechar, com o vencimento configurado.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { fmtMin, periodoDe, type Escala, type Totais } from "@/lib/ponto";
import {
  abrirFechamentos,
  fechamentosDoPeriodo,
  lancarBanco,
  listarEscalas,
  mudarFechamento,
  propriosComEscala,
  type ConfigGp,
  type FechamentoRow,
} from "@/lib/gp-store";
import { calcularEspelho } from "./Espelho";
import { ArquivosPeriodo } from "./Arquivos";
import { ehRh } from "./comum";

const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const somarMeses = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
};
const ROT: Record<string, { l: string; tom: "aberta" | "andamento" | "ok" | "nc" }> = {
  aberto: { l: "Em aberto", tom: "aberta" },
  aprovado: { l: "Aguardando ciência", tom: "andamento" },
  ciente: { l: "Ciente", tom: "ok" },
  recusado: { l: "Recusado", tom: "nc" },
  fechado: { l: "Fechado", tom: "ok" },
};

export function Fechamento({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const rh = ehRh(perfil.papel);
  const { atual } = useEmpreendimentos();
  const [ref, setRef] = useState(somar(new Date().toISOString().slice(0, 10), -10));
  const per = periodoDe(ref, cfg.dia_fechamento);
  const [pessoas, setPessoas] = useState<Awaited<ReturnType<typeof propriosComEscala>>>([]);
  const [escalas, setEscalas] = useState<Map<string, Escala>>(new Map());
  const [fechs, setFechs] = useState<FechamentoRow[]>([]);
  const [calc, setCalc] = useState<Map<string, Totais>>(new Map());
  const [calculando, setCalculando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const [soObra, setSoObra] = useState(true);
  const carregar = useCallback(async () => {
    try {
      const [p, e, f] = await Promise.all([
        propriosComEscala(),
        listarEscalas(),
        fechamentosDoPeriodo(per.inicio),
      ]);
      setPessoas(
        p.filter((x) => x.situacao !== "desligado").sort((a, b) => a.nome.localeCompare(b.nome)),
      );
      setEscalas(new Map(e.map((x) => [x.id, x.regra])));
      setFechs(f);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [per.inicio]);
  useEffect(() => {
    setCalc(new Map());
    void carregar();
  }, [carregar]);
  const lista = useMemo(
    () => pessoas.filter((p) => !soObra || !atual || p.obras.includes(atual.id)),
    [pessoas, soObra, atual],
  );
  const fechDe = (id: string) => fechs.find((f) => f.pessoa_id === id) ?? null;
  const calcular = async () => {
    setCalculando(true);
    const m = new Map<string, Totais>();
    try {
      for (const p of lista) {
        const e = await calcularEspelho({
          pessoaId: p.id,
          escala: p.escala_id ? (escalas.get(p.escala_id) ?? null) : null,
          obraId: p.obras[0] ?? null,
          inicio: per.inicio,
          fim: per.fim,
          cfg,
        });
        m.set(p.id, e.totais);
        setCalc(new Map(m));
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao calcular.");
    } finally {
      setCalculando(false);
    }
  };
  const fazer = async (f: () => Promise<unknown>, msg: string) => {
    setErro("");
    try {
      await f();
      setAviso(msg);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível.");
    }
  };
  const fechar = async (f: FechamentoRow, totais: Totais | undefined) => {
    await mudarFechamento(f.id, "fechado");
    if (cfg.banco_horas && totais) {
      const saldo = totais.extras50 - totais.atraso - totais.saidaAntecipada - totais.falta;
      if (saldo)
        await lancarBanco({
          pessoa_id: f.pessoa_id,
          competencia: f.fim,
          minutos: saldo,
          vencimento: saldo > 0 ? somarMeses(f.fim, cfg.banco_horas_meses) : null,
          motivo: "Saldo do período no fechamento",
          fechamento_id: f.id,
        });
    }
  };
  const semFech = lista.filter((p) => !fechDe(p.id));
  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Período anterior"
          onClick={() => setRef(somar(per.inicio, -1))}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <span className="text-sm font-bold">
          {per.inicio.split("-").reverse().join("/")} a {per.fim.split("-").reverse().join("/")}
        </span>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Próximo período"
          onClick={() => setRef(somar(per.fim, 1))}
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
        {atual && (
          <label className="ml-auto flex min-h-11 items-center gap-2 text-sm">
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
      <div className="flex flex-wrap gap-2">
        {rh && semFech.length > 0 && (
          <button
            type="button"
            className="obra-btn min-h-12 px-4"
            onClick={() =>
              void fazer(
                () =>
                  abrirFechamentos(
                    semFech.map((p) => p.id),
                    per.inicio,
                    per.fim,
                  ),
                `Período aberto para ${semFech.length} pessoa(s).`,
              )
            }
          >
            Abrir o período para {semFech.length} pessoa(s)
          </button>
        )}
        <button
          type="button"
          className="obra-btn-claro min-h-12 px-4"
          disabled={calculando || !lista.length}
          onClick={() => void calcular()}
        >
          <RefreshCw className="h-4 w-4" aria-hidden />{" "}
          {calculando ? `Calculando ${calc.size}/${lista.length}…` : "Revisar inconsistências"}
        </button>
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
      {!lista.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhum funcionário próprio.</p>
      ) : (
        <div className="obra-card overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-obra-borda text-xs text-obra-suave">
              <tr>
                <th className="p-2">Pessoa</th>
                <th className="p-2">Situação</th>
                <th className="p-2 text-right">Normais</th>
                <th className="p-2 text-right">Extras</th>
                <th className="p-2 text-right">Faltas/atrasos</th>
                <th className="p-2 text-right">Inconsist.</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => {
                const f = fechDe(p.id);
                const t = calc.get(p.id);
                return (
                  <tr key={p.id} className="border-b border-obra-borda last:border-0">
                    <td className="p-2">
                      <b>{p.nome}</b>
                      <span className="block text-xs text-obra-suave">{p.matricula}</span>
                      {f?.comentario_trabalhador && (
                        <span className="block text-xs text-obra-nc">
                          “{f.comentario_trabalhador}”
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      {f ? (
                        <Etiqueta tom={ROT[f.status]!.tom}>{ROT[f.status]!.l}</Etiqueta>
                      ) : (
                        <span className="text-xs text-obra-suave">Não aberto</span>
                      )}
                    </td>
                    <td className="p-2 text-right tabular-nums">{t ? fmtMin(t.normais) : ""}</td>
                    <td className="p-2 text-right tabular-nums">
                      {t ? fmtMin(t.extras50 + t.extras100) : ""}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {t ? fmtMin(t.falta + t.atraso + t.saidaAntecipada) : ""}
                    </td>
                    <td
                      className={`p-2 text-right tabular-nums ${t?.inconsistencias ? "font-bold text-obra-nc" : ""}`}
                    >
                      {t ? t.inconsistencias : ""}
                    </td>
                    <td className="p-2 text-right">
                      {f && (f.status === "aberto" || f.status === "recusado") && (
                        <button
                          type="button"
                          className="obra-link min-h-11 text-sm"
                          disabled={!t}
                          title={!t ? "Revise as inconsistências antes" : undefined}
                          onClick={() =>
                            void fazer(
                              () => mudarFechamento(f.id, "aprovado", "", t),
                              `${p.nome}: espelho aprovado.`,
                            )
                          }
                        >
                          Aprovar
                        </button>
                      )}
                      {rh && f && ["aprovado", "ciente", "recusado"].includes(f.status) && (
                        <button
                          type="button"
                          className="obra-link ml-2 min-h-11 text-sm"
                          onClick={() =>
                            void fazer(
                              () => fechar(f, t ?? (f.totais as unknown as Totais)),
                              `${p.nome}: período fechado.`,
                            )
                          }
                        >
                          Fechar
                        </button>
                      )}
                      {rh && f?.status === "fechado" && (
                        <button
                          type="button"
                          className="obra-link min-h-11 text-sm text-obra-nc"
                          onClick={() => {
                            const m = window.prompt("Reabrir: qual a justificativa?");
                            if (m?.trim())
                              void fazer(
                                () => mudarFechamento(f.id, "aberto", m.trim()),
                                `${p.nome}: período reaberto.`,
                              );
                          }}
                        >
                          Reabrir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rh && (
        <ArquivosPeriodo
          cfg={cfg}
          inicio={per.inicio}
          fim={per.fim}
          pessoas={lista}
          escalas={escalas}
        />
      )}
      <p className="text-xs text-obra-suave">
        Fluxo: abrir → revisar inconsistências (ajustes no Espelho) → o gestor aprova → o
        trabalhador dá ciência ou recusa no celular → o RH fecha. Fechar com recusa é possível, mas
        a recusa e o comentário ficam registrados.
      </p>
    </div>
  );
}
