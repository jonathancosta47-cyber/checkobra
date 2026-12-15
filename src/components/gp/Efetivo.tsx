// Efetivo do dia na obra: próprios presentes (pelo ponto) e terceiros presentes (pelo acesso), por
// empresa e função; quem entrou e não saiu; acessos negados pelo SST (para o técnico de segurança).
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { efetivoDoDia, presentesAgora } from "@/lib/efetivo";
import {
  acessosDaObra,
  efetivoAgregado,
  marcacoesDaObra,
  pessoasDaObra,
  type AcessoRow,
  type LinhaEfetivoGp,
  type MarcacaoRow,
} from "@/lib/gp-store";
import { dataHoraBr } from "@/lib/gp-pdf";
import { ehGestorGp, SemObra } from "./comum";

const hojeBr = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const inicioDoDia = (d: string) => new Date(`${d}T00:00:00-03:00`).toISOString();
const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

export function Efetivo() {
  const perfil = usePerfil();
  const gestor = ehGestorGp(perfil.papel);
  const { atual } = useEmpreendimentos();
  const [data, setData] = useState(hojeBr());
  const [agreg, setAgreg] = useState<LinhaEfetivoGp[] | null>(null);
  const [marc, setMarc] = useState<MarcacaoRow[]>([]);
  const [aces, setAces] = useState<AcessoRow[]>([]);
  const [pessoas, setPessoas] = useState<Awaited<ReturnType<typeof pessoasDaObra>>>([]);
  const [emps, setEmps] = useState<Map<string, string>>(new Map());
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  const carregar = useCallback(async () => {
    if (!obra) return;
    try {
      const desde = inicioDoDia(data);
      const ate = inicioDoDia(somar(data, 1));
      const [a, p] = await Promise.all([efetivoAgregado(obra, data), pessoasDaObra(obra)]);
      setAgreg(a ?? []);
      setPessoas(p);
      setAces(await acessosDaObra(obra, desde, ate).catch(() => []));
      setMarc(gestor ? await marcacoesDaObra(obra, desde, ate).catch(() => []) : []);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra, data, gestor]);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then((l) => setEmps(new Map(l.map((e) => [e.id, e.nome]))))
      .catch(() => undefined);
  }, [carregar]);
  const nome = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const agora = useMemo(
    () =>
      presentesAgora({
        marcacoes: marc.map((m) => ({ pessoa_id: m.pessoa_id, data_hora: m.data_hora })),
        acessos: aces.map((a) => ({
          pessoa_id: a.pessoa_id,
          data_hora: a.data_hora,
          tipo: a.tipo as "entrada" | "saida",
          permitido: a.permitido,
        })),
      }),
    [marc, aces],
  );
  const detalhe = useMemo(() => {
    const presentes = new Set([
      ...marc.map((m) => m.pessoa_id),
      ...aces.filter((a) => a.permitido && a.tipo === "entrada").map((a) => a.pessoa_id),
    ]);
    return efetivoDoDia(
      pessoas.map((p) => ({
        id: p.id,
        vinculo: p.vinculo,
        empresa: p.empreiteiro_id ? (emps.get(p.empreiteiro_id) ?? "Empreiteiro") : "Própria",
        funcao: p.funcao,
      })),
      presentes,
    );
  }, [marc, aces, pessoas, emps]);
  if (!obra) return <SemObra />;
  const linhas: { vinculo: string; empresa: string; funcao: string; quantidade: number }[] =
    gestor && detalhe.length ? detalhe : (agreg ?? []);
  const total = (v: string) =>
    linhas.filter((l) => l.vinculo === v).reduce((s, l) => s + l.quantidade, 0);
  const negados = aces.filter((a) => !a.permitido);
  const ehHoje = data === hojeBr();
  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <input
          type="date"
          className="obra-input w-44"
          aria-label="Dia"
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3"
          onClick={() => void carregar()}
        >
          <RefreshCw className="h-4 w-4" aria-hidden /> Atualizar
        </button>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-obra-fundo p-3">
          <dt className="text-xs font-bold text-obra-suave">Próprios no dia</dt>
          <dd className="text-2xl font-extrabold tabular-nums">{total("proprio")}</dd>
        </div>
        <div className="rounded-xl bg-obra-fundo p-3">
          <dt className="text-xs font-bold text-obra-suave">Terceiros no dia</dt>
          <dd className="text-2xl font-extrabold tabular-nums">{total("terceiro")}</dd>
        </div>
        {ehHoje && (
          <div className="rounded-xl bg-obra-fundo p-3">
            <dt className="text-xs font-bold text-obra-suave">No canteiro agora</dt>
            <dd className="text-2xl font-extrabold tabular-nums">
              {(gestor ? agora.proprios.length : 0) + agora.terceiros.length}
            </dd>
          </div>
        )}
        <div className="rounded-xl bg-obra-fundo p-3">
          <dt className="text-xs font-bold text-obra-suave">Acessos negados</dt>
          <dd
            className={`text-2xl font-extrabold tabular-nums ${negados.length ? "text-obra-nc" : ""}`}
          >
            {negados.length}
          </dd>
        </div>
      </dl>
      <section className="obra-card overflow-x-auto p-3" aria-label="Efetivo por empresa e função">
        <h3 className="mb-2 font-extrabold text-obra-grafite">Efetivo por empresa e função</h3>
        {!linhas.length ? (
          <p className="text-sm text-obra-suave">Ninguém registrado neste dia.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-obra-suave">
              <tr>
                <th className="py-1">Empresa</th>
                <th className="py-1">Função</th>
                <th className="py-1 text-right">Pessoas</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr
                  key={`${l.vinculo}${l.empresa}${l.funcao}`}
                  className="border-t border-obra-borda"
                >
                  <td className="py-1">
                    {l.empresa}{" "}
                    <span className="text-xs text-obra-suave">
                      ({l.vinculo === "proprio" ? "ponto" : "acesso"})
                    </span>
                  </td>
                  <td className="py-1">{l.funcao}</td>
                  <td className="py-1 text-right font-bold tabular-nums">{l.quantidade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {ehHoje && agora.terceiros.length > 0 && (
        <section className="obra-card space-y-1 p-3 text-sm" aria-label="Terceiros no canteiro">
          <h3 className="font-extrabold text-obra-grafite">Terceiros que entraram e não saíram</h3>
          {agora.terceiros.map((id) => (
            <p key={id}>
              {nome.get(id)?.nome ?? "—"}{" "}
              <span className="text-xs text-obra-suave">
                {nome.get(id)?.empreiteiro_id ? emps.get(nome.get(id)!.empreiteiro_id!) : ""}
              </span>
            </p>
          ))}
        </section>
      )}
      {negados.length > 0 && (
        <section
          className="obra-card space-y-1 border-obra-nc p-3 text-sm"
          aria-label="Acessos negados"
        >
          <h3 className="flex items-center gap-2 font-extrabold text-obra-nc">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Acessos negados pelo SST
          </h3>
          {negados.map((a) => (
            <p key={a.id}>
              <b>{nome.get(a.pessoa_id)?.nome ?? "—"}</b> · {dataHoraBr(a.data_hora)} · {a.motivo}{" "}
              <Etiqueta tom="nc">ver no SST</Etiqueta>
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
