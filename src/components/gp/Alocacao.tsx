// Alocação por CNO e serviço: cada marcação/acesso cai no CNO da cerca onde ocorreu; o gestor pode
// classificar o dia (ou parte dele) em outro CNO, tarefa do Prazo ou codigo_sequencia sem alterar a
// marcação. Relatórios da competência por CNO, empresa, função e serviço; terceiros por empreiteira
// (conferência da medição); pessoas sem classificação; exporta Excel.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, Trash2 } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { baixarArquivo } from "@/lib/pdf";
import {
  minutosDosPares,
  permanencia,
  ratearDia,
  somarPor,
  type Alocacao as Aloc,
} from "@/lib/efetivo";
import { fmtMin, local, mascararCno } from "@/lib/ponto";
import {
  acessosDaObra,
  alocacoesDaObra,
  alocar,
  apagarAlocacao,
  listarCnos,
  marcacoesDaObra,
  pessoasDaObra,
  tarefasDaObra,
  type AlocacaoRow,
  type CnoRow,
} from "@/lib/gp-store";
import { SemObra } from "./comum";

type Visao = "dias" | "cno" | "empresa" | "funcao" | "servico";
interface Linha {
  pessoa_id: string;
  data: string;
  minutos: number;
  cno: string | null;
}

export function Alocacao() {
  const { atual } = useEmpreendimentos();
  const [mes, setMes] = useState(
    new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7),
  );
  const [base, setBase] = useState<Linha[]>([]);
  const [alocs, setAlocs] = useState<AlocacaoRow[]>([]);
  const [cnos, setCnos] = useState<CnoRow[]>([]);
  const [tarefas, setTarefas] = useState<Awaited<ReturnType<typeof tarefasDaObra>>>([]);
  const [pessoas, setPessoas] = useState<Awaited<ReturnType<typeof pessoasDaObra>>>([]);
  const [emps, setEmps] = useState<Map<string, string>>(new Map());
  const [visao, setVisao] = useState<Visao>("dias");
  const [editar, setEditar] = useState<Linha | null>(null);
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  const inicio = `${mes}-01`;
  const fim = (() => {
    const [a, m] = mes.split("-").map(Number) as [number, number];
    return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  })();
  const carregar = useCallback(async () => {
    if (!obra) return;
    try {
      const desde = new Date(`${inicio}T00:00:00-03:00`).toISOString();
      const ate = new Date(new Date(`${fim}T00:00:00-03:00`).getTime() + 864e5).toISOString();
      const [m, a, al, c, t, p] = await Promise.all([
        marcacoesDaObra(obra, desde, ate),
        acessosDaObra(obra, desde, ate),
        alocacoesDaObra(obra, inicio, fim),
        listarCnos(),
        tarefasDaObra(obra),
        pessoasDaObra(obra),
      ]);
      // próprios: pares de marcação por pessoa e dia; terceiros: permanência pelo acesso
      const porDia = new Map<string, { datas: string[]; cno: string | null }>();
      for (const x of m) {
        const k = `${x.pessoa_id}|${local(x.data_hora).data}`;
        const v = porDia.get(k) ?? { datas: [], cno: x.cno_id };
        v.datas.push(x.data_hora);
        porDia.set(k, v);
      }
      const linhas: Linha[] = [...porDia].map(([k, v]) => {
        const [pessoa_id, data] = k.split("|") as [string, string];
        return { pessoa_id, data, minutos: minutosDosPares(v.datas), cno: v.cno };
      });
      const acPorDia = new Map<string, typeof a>();
      for (const x of a) {
        const k = local(x.data_hora).data;
        acPorDia.set(k, [...(acPorDia.get(k) ?? []), x]);
      }
      for (const [data, xs] of acPorDia) {
        const perm = permanencia(
          xs.map((x) => ({
            pessoa_id: x.pessoa_id,
            data_hora: x.data_hora,
            tipo: x.tipo as "entrada" | "saida",
            permitido: x.permitido,
          })),
        );
        for (const [pessoa_id, minutos] of perm)
          linhas.push({
            pessoa_id,
            data,
            minutos,
            cno: xs.find((x) => x.pessoa_id === pessoa_id)?.cno_id ?? null,
          });
      }
      setBase(linhas.sort((x, y) => x.data.localeCompare(y.data)));
      setAlocs(al);
      setCnos(c.filter((x) => x.empreendimento_id === obra));
      setTarefas(t);
      setPessoas(p);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra, inicio, fim]);
  useEffect(() => {
    void carregar();
    listarEmpreiteiros()
      .then((l) => setEmps(new Map(l.map((e) => [e.id, e.nome]))))
      .catch(() => undefined);
  }, [carregar]);
  const pessoa = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const cnoNome = (id: string | null) =>
    id
      ? cnos.find((c) => c.id === id)
        ? `${mascararCno(cnos.find((c) => c.id === id)!.cno)} ${cnos.find((c) => c.id === id)!.descricao}`
        : "CNO"
      : "Sem classificação";
  const servicoNome = (s: string) =>
    s ? (tarefas.find((t) => t.id === s)?.nome ?? s) : "Sem serviço";
  const rateado: Aloc[] = useMemo(
    () =>
      base.flatMap((l) =>
        ratearDia({
          pessoa_id: l.pessoa_id,
          data: l.data,
          trabalhado: l.minutos,
          cnoDaMarcacao: l.cno,
          alocacoes: alocs
            .filter((a) => a.pessoa_id === l.pessoa_id && a.data === l.data)
            .map((a) => ({
              pessoa_id: a.pessoa_id,
              data: a.data,
              cno_id: a.cno_id,
              servico: a.tarefa_id ?? a.codigo_sequencia,
              minutos: a.minutos,
            })),
        }),
      ),
    [base, alocs],
  );
  const empresaDe = (id: string) => {
    const p = pessoa.get(id);
    return p?.empreiteiro_id ? (emps.get(p.empreiteiro_id) ?? "Empreiteiro") : "Própria";
  };
  const resumo =
    visao === "cno"
      ? somarPor(
          rateado,
          (r) => cnoNome(r.cno_id),
          (r) => r.minutos,
        )
      : visao === "empresa"
        ? somarPor(
            rateado,
            (r) => empresaDe(r.pessoa_id),
            (r) => r.minutos,
          )
        : visao === "funcao"
          ? somarPor(
              rateado,
              (r) => pessoa.get(r.pessoa_id)?.funcao || "Sem função",
              (r) => r.minutos,
            )
          : somarPor(
              rateado,
              (r) => servicoNome(r.servico),
              (r) => r.minutos,
            );
  const exportar = async () => {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const cab = ["Data", "Pessoa", "Vínculo", "Empresa", "Função", "CNO", "Serviço", "Horas"];
    const linhas = rateado.map((r) => [
      r.data,
      pessoa.get(r.pessoa_id)?.nome ?? "",
      pessoa.get(r.pessoa_id)?.vinculo === "terceiro" ? "Terceiro" : "Próprio",
      empresaDe(r.pessoa_id),
      pessoa.get(r.pessoa_id)?.funcao ?? "",
      cnoNome(r.cno_id),
      servicoNome(r.servico),
      Math.round((r.minutos / 60) * 100) / 100,
    ]);
    const blob = await writeXlsxFile(
      [cab, ...linhas].map((l, i) =>
        l.map((v) =>
          v === "" ? null : { value: v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) },
        ),
      ),
      { sheet: "Alocação", stickyRowsCount: 1 },
    ).toBlob();
    baixarArquivo(blob, `alocacao-cno-${mes}.xlsx`);
  };
  if (!obra) return <SemObra />;
  const semClass = rateado.filter((r) => !r.cno_id).reduce((s, r) => s + r.minutos, 0);
  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <input
          type="month"
          className="obra-input w-40"
          aria-label="Competência"
          value={mes}
          onChange={(e) => setMes(e.target.value)}
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3"
          disabled={!rateado.length}
          onClick={() => void exportar()}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden /> Excel
        </button>
        {semClass > 0 && (
          <span className="text-sm font-bold text-obra-laranja-texto">
            {fmtMin(semClass)} sem classificação de CNO
          </span>
        )}
      </div>
      <div className="obra-card p-3">
        <Pilulas
          label="Visão"
          opcoes={[
            { v: "dias" as const, l: "Por pessoa e dia" },
            { v: "cno" as const, l: "Por CNO" },
            { v: "empresa" as const, l: "Por empresa" },
            { v: "funcao" as const, l: "Por função" },
            { v: "servico" as const, l: "Por serviço" },
          ]}
          valor={visao}
          onChange={setVisao}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {visao !== "dias" ? (
        <section className="obra-card p-3">
          {!resumo.length ? (
            <p className="text-sm text-obra-suave">Sem registros na competência.</p>
          ) : (
            <ul className="divide-y divide-obra-borda text-sm">
              {resumo.map((r) => (
                <li key={r.chave} className="flex justify-between gap-2 py-2">
                  <span className="min-w-0">{r.chave}</span>
                  <b className="tabular-nums">{fmtMin(r.total)} h</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : !base.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">
          Sem marcações nem acessos na competência.
        </p>
      ) : (
        <ul className="space-y-2">
          {base.map((l) => {
            const ds = alocs.filter((a) => a.pessoa_id === l.pessoa_id && a.data === l.data);
            return (
              <li key={`${l.pessoa_id}${l.data}`} className="obra-card space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <b>{l.data.split("-").reverse().join("/")}</b> ·{" "}
                    {pessoa.get(l.pessoa_id)?.nome ?? "—"}{" "}
                    <span className="text-xs text-obra-suave">({empresaDe(l.pessoa_id)})</span>
                  </span>
                  <span className="tabular-nums">{fmtMin(l.minutos)} h</span>
                  <button
                    type="button"
                    className="obra-link min-h-11"
                    onClick={() =>
                      setEditar(
                        editar?.pessoa_id === l.pessoa_id && editar.data === l.data ? null : l,
                      )
                    }
                  >
                    Classificar
                  </button>
                </div>
                <p className="text-xs text-obra-suave">Marcou em: {cnoNome(l.cno)}</p>
                {ds.map((a) => (
                  <p key={a.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1">
                      {fmtMin(a.minutos)} em {cnoNome(a.cno_id)}
                      {a.tarefa_id || a.codigo_sequencia
                        ? ` · ${servicoNome(a.tarefa_id ?? a.codigo_sequencia)}`
                        : ""}
                      {a.motivo ? ` — ${a.motivo}` : ""}
                    </span>
                    <button
                      type="button"
                      className="obra-icone-btn"
                      aria-label="Apagar classificação"
                      onClick={() => void apagarAlocacao(a.id).then(carregar)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </p>
                ))}
                {editar?.pessoa_id === l.pessoa_id && editar.data === l.data && (
                  <NovaAlocacao
                    linha={l}
                    obra={obra}
                    cnos={cnos}
                    tarefas={tarefas}
                    jaAlocado={ds.reduce((s, a) => s + a.minutos, 0)}
                    onFeito={() => {
                      setEditar(null);
                      void carregar();
                    }}
                    onErro={setErro}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function NovaAlocacao({
  linha,
  obra,
  cnos,
  tarefas,
  jaAlocado,
  onFeito,
  onErro,
}: {
  linha: Linha;
  obra: string;
  cnos: CnoRow[];
  tarefas: Awaited<ReturnType<typeof tarefasDaObra>>;
  jaAlocado: number;
  onFeito: () => void;
  onErro: (m: string) => void;
}) {
  const [cno, setCno] = useState(cnos[0]?.id ?? "");
  const [tarefa, setTarefa] = useState("");
  const [horas, setHoras] = useState(String(Math.max(0, (linha.minutos - jaAlocado) / 60)));
  const [motivo, setMotivo] = useState("");
  const salvar = () => {
    const min = Math.round(Number(horas.replace(",", ".")) * 60);
    if (!(min > 0)) return onErro("Quantas horas?");
    if (min + jaAlocado > linha.minutos)
      return onErro("A classificação passa das horas trabalhadas no dia.");
    const t = tarefas.find((x) => x.id === tarefa);
    void alocar({
      pessoa_id: linha.pessoa_id,
      data: linha.data,
      empreendimento_id: obra,
      cno_id: cno || null,
      tarefa_id: t?.id ?? null,
      codigo_sequencia: t?.codigo_sequencia ?? "",
      minutos: min,
      motivo: motivo.trim(),
    })
      .then(onFeito)
      .catch((e: unknown) => onErro(e instanceof Error ? e.message : "Não foi possível."));
  };
  return (
    <div className="grid gap-2 rounded-xl bg-obra-fundo p-2 sm:grid-cols-2">
      <select
        className="obra-input text-sm"
        aria-label="CNO"
        value={cno}
        onChange={(e) => setCno(e.target.value)}
      >
        {cnos.map((c) => (
          <option key={c.id} value={c.id}>
            {mascararCno(c.cno)} {c.descricao}
          </option>
        ))}
      </select>
      <select
        className="obra-input text-sm"
        aria-label="Serviço"
        value={tarefa}
        onChange={(e) => setTarefa(e.target.value)}
      >
        <option value="">Sem serviço</option>
        {tarefas.map((t) => (
          <option key={t.id} value={t.id}>
            {t.codigo_sequencia ? `${t.codigo_sequencia} · ` : ""}
            {t.nome}
          </option>
        ))}
      </select>
      <input
        className="obra-input text-sm"
        inputMode="decimal"
        aria-label="Horas"
        value={horas}
        onChange={(e) => setHoras(e.target.value)}
      />
      <input
        className="obra-input text-sm"
        aria-label="Motivo"
        placeholder="Motivo (opcional)"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <button type="button" className="obra-btn min-h-11 sm:col-span-2" onClick={salvar}>
        Classificar (a marcação não muda)
      </button>
    </div>
  );
}
