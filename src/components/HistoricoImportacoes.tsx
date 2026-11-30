import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calculator,
  CalendarRange,
  Database,
  ExternalLink,
  Package,
  Trash2,
} from "lucide-react";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { useSuperAdmin } from "@/components/AcessoConfig";
import { ExcluirOrcamento } from "@/components/ExcluirOrcamento";
import {
  apagarRegistroImportacao,
  desfazerImportacao,
  excluirImportacaoInsumos,
  excluirReferenciaSinapi,
  listarHistorico,
  orcamentosDaReferencia,
  type ItemHistorico,
  type TipoImportacao,
} from "@/lib/importacao-store";
import { listarPessoas } from "@/lib/assistencia-store";
import { lerOrcamento, vigenteDoEmpreendimento } from "@/lib/orcamento-store";

const ROTULO: Record<TipoImportacao, string> = {
  orcamento: "Orçamento",
  insumos: "Insumos",
  cronograma: "Cronograma",
  sinapi: "SINAPI",
};
const ICONE = {
  orcamento: Calculator,
  insumos: Package,
  cronograma: CalendarRange,
  sinapi: Database,
};
const FILTROS: (TipoImportacao | "todos")[] = [
  "todos",
  "orcamento",
  "insumos",
  "cronograma",
  "sinapi",
];

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Histórico de todas as importações (cronograma, orçamento, insumos e SINAPI) com Abrir e Excluir.
export function HistoricoImportacoes({ so }: { so?: TipoImportacao[] }) {
  const { lista: empreendimentos } = useEmpreendimentos();
  const superAdmin = useSuperAdmin();
  const [itens, setItens] = useState<ItemHistorico[] | null>(null);
  const [pessoas, setPessoas] = useState<Map<string, string>>(new Map());
  const [filtro, setFiltro] = useState<TipoImportacao | "todos">("todos");
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(
    () =>
      listarHistorico()
        .then(setItens)
        .catch(() => setErro("Não foi possível carregar o histórico.")),
    [],
  );
  useEffect(() => {
    void carregar();
    listarPessoas()
      .then((l) => setPessoas(new Map(l.map((p) => [p.id, p.nome]))))
      .catch(() => undefined);
  }, [carregar]);

  const nomeEmp = (id: string | null) =>
    (empreendimentos ?? []).find((e) => e.id === id)?.nome ?? "";
  const visiveis = useMemo(
    () =>
      (itens ?? []).filter(
        (i) => (!so || so.includes(i.tipo)) && (filtro === "todos" || i.tipo === filtro),
      ),
    [itens, filtro, so],
  );

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-historico">
      <h2 id="t-historico" className="font-extrabold text-obra-grafite">
        Histórico de importações
      </h2>
      {!so && (
        <div
          role="group"
          aria-label="Filtrar por tipo"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
        >
          {FILTROS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => setFiltro(f)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold ${filtro === f ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda bg-obra-card text-obra-suave"}`}
            >
              {f === "todos" ? "Todos" : ROTULO[f]}
            </button>
          ))}
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {itens === null ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : visiveis.length === 0 ? (
        <p className="text-sm text-obra-suave">Nenhuma importação registrada.</p>
      ) : (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
          {visiveis.map((i) => {
            const Icone = ICONE[i.tipo];
            const podeExcluir = i.tipo !== "sinapi" || superAdmin;
            return (
              <li key={`${i.tipo}-${i.id}`} className="space-y-2 p-3">
                <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_10rem_9rem_auto] md:items-center">
                  <div className="flex min-w-0 items-start gap-2">
                    <Icone
                      className="mt-0.5 h-5 w-5 shrink-0 text-obra-laranja-texto"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-obra-grafite" title={i.arquivo}>
                        {i.arquivo || "Arquivo"}
                      </p>
                      <p className="text-xs text-obra-suave">
                        {ROTULO[i.tipo]} · {i.totais}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-obra-grafite">
                    {nomeEmp(i.empreendimentoId) ||
                      (i.tipo === "sinapi" ? "Todas as empresas" : "Empresa")}
                  </p>
                  <p className="text-xs text-obra-suave">
                    {quando(i.data)}
                    {i.quem && pessoas.get(i.quem) ? ` · ${pessoas.get(i.quem)}` : ""}
                  </p>
                  <div className="flex gap-2">
                    <Abrir i={i} />
                    {podeExcluir && (
                      <button
                        type="button"
                        className="obra-btn-claro text-sm text-obra-nc"
                        onClick={() => {
                          setAviso("");
                          setExcluindo(excluindo === i.id ? null : i.id);
                        }}
                        aria-expanded={excluindo === i.id}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden /> Excluir
                      </button>
                    )}
                  </div>
                </div>
                {excluindo === i.id && (
                  <ExcluirImportacao
                    i={i}
                    onFechar={() => setExcluindo(null)}
                    onFeito={async (msg) => {
                      setExcluindo(null);
                      setAviso(msg);
                      await carregar();
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Abrir({ i }: { i: ItemHistorico }) {
  const cls = "obra-btn-claro text-sm";
  const conteudo = (
    <>
      <ExternalLink className="h-4 w-4" aria-hidden /> Abrir
    </>
  );
  if (i.tipo === "orcamento")
    return i.alvoId ? (
      <Link to="/orcamento/$id" params={{ id: i.alvoId }} className={cls}>
        {conteudo}
      </Link>
    ) : null;
  if (i.tipo === "cronograma")
    return (
      <Link to="/planejamento" className={cls}>
        {conteudo}
      </Link>
    );
  if (i.tipo === "insumos")
    return (
      <Link to="/configuracoes/insumos" className={cls}>
        {conteudo}
      </Link>
    );
  return (
    <Link to="/configuracoes/sinapi" className={cls}>
      {conteudo}
    </Link>
  );
}

// Excluir, com a regra de cada tipo e a explicação do que acontece.
function ExcluirImportacao({
  i,
  onFechar,
  onFeito,
}: {
  i: ItemHistorico;
  onFechar: () => void;
  onFeito: (msg: string) => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [mantidos, setMantidos] = useState<{ codigo: string; descricao: string }[] | null>(null);
  const [usos, setUsos] = useState<
    { empresa: string; empreendimento: string; orcamento: string; versao: number }[] | null
  >(null);
  const [orc, setOrc] = useState<
    | { id: string; nome: string; versao: number; status: string; vigente: boolean; itens: number }
    | null
    | undefined
  >(undefined);

  useEffect(() => {
    if (i.tipo === "orcamento") {
      if (!i.alvoId) return setOrc(null);
      void (async () => {
        try {
          const r = await lerOrcamento(i.alvoId!);
          if (!r) return setOrc(null);
          const v = await vigenteDoEmpreendimento(r.orcamento.empreendimento_id);
          setOrc({ ...r.orcamento, vigente: v?.id === r.orcamento.id, itens: r.itens.length });
        } catch {
          setErro("Não foi possível ler o orçamento.");
        }
      })();
    }
    if (i.tipo === "sinapi")
      orcamentosDaReferencia(i.id)
        .then(setUsos)
        .catch(() => setErro("Não foi possível verificar os orçamentos que usam esta referência."));
  }, [i]);

  const acao = async (fn: () => Promise<string>) => {
    setOcupado(true);
    setErro("");
    try {
      await onFeito(await fn());
    } catch {
      setErro("Não foi possível excluir. Verifique a internet.");
      setOcupado(false);
    }
  };

  const caixa = (conteudo: React.ReactNode) => (
    <div
      className="space-y-2 rounded-2xl border-2 border-obra-nc p-3 text-sm text-obra-grafite"
      role="alertdialog"
      aria-label="Excluir importação"
    >
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {conteudo}
    </div>
  );
  const botoes = (rotulo: string, fn: () => Promise<string>) => (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="obra-btn-claro" onClick={onFechar}>
        Cancelar
      </button>
      <button
        type="button"
        className="obra-btn bg-obra-nc text-white"
        disabled={ocupado}
        onClick={() => void acao(fn)}
      >
        {rotulo}
      </button>
    </div>
  );

  if (i.tipo === "orcamento") {
    if (orc === undefined)
      return caixa(<p className="text-obra-suave">Verificando o orçamento…</p>);
    if (orc === null)
      return caixa(
        <>
          <p>O orçamento desta importação já foi excluído. Apagar só este registro do histórico?</p>
          {botoes("Apagar registro", async () => {
            await apagarRegistroImportacao(i.id);
            return "Registro apagado.";
          })}
        </>,
      );
    return (
      <ExcluirOrcamento
        orc={orc}
        vigente={orc.vigente}
        qtdItens={orc.itens}
        onExcluido={async (r) => {
          await apagarRegistroImportacao(i.id).catch(() => undefined);
          await onFeito(
            r.era_vigente
              ? `Orçamento ${orc.nome} excluído. Não há orçamento vigente agora.`
              : `Orçamento ${orc.nome} excluído com a importação.`,
          );
        }}
      />
    );
  }

  if (i.tipo === "cronograma")
    return caixa(
      <>
        <p>
          Apaga as tarefas desta importação ({i.totais}), com os avanços e as restrições delas. FVS
          ligadas a essas tarefas continuam, sem a ligação. Não tem como desfazer.
        </p>
        {botoes("Excluir tarefas", async () => {
          const n = await desfazerImportacao(i.id);
          return `${n} ${n === 1 ? "tarefa apagada" : "tarefas apagadas"}.`;
        })}
      </>,
    );

  if (i.tipo === "insumos")
    return caixa(
      mantidos ? (
        <>
          <p className="font-bold">Importação excluída.</p>
          {mantidos.length > 0 && (
            <>
              <p>
                Estes insumos estão em uso em orçamentos e foram mantidos (sem a ligação com a
                importação):
              </p>
              <ul className="list-disc pl-5">
                {mantidos.slice(0, 20).map((m) => (
                  <li key={m.codigo}>
                    {m.codigo} · {m.descricao}
                  </li>
                ))}
              </ul>
              {mantidos.length > 20 && <p>… e mais {mantidos.length - 20}.</p>}
            </>
          )}
          <button
            type="button"
            className="obra-btn-claro w-full"
            onClick={() => void onFeito("Importação de insumos excluída.")}
          >
            Fechar
          </button>
        </>
      ) : (
        <>
          <p>
            Apaga os insumos desta importação que não estão em uso. Os que já estão em orçamentos
            ficam (a lista aparece depois). Não tem como desfazer.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={onFechar}>
              Cancelar
            </button>
            <button
              type="button"
              className="obra-btn bg-obra-nc text-white"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                setErro("");
                try {
                  setMantidos((await excluirImportacaoInsumos(i.id)).mantidos);
                } catch {
                  setErro("Não foi possível excluir. Verifique a internet.");
                } finally {
                  setOcupado(false);
                }
              }}
            >
              Excluir insumos
            </button>
          </div>
        </>
      ),
    );

  // SINAPI: só super admin, e só sem uso
  if (usos === null)
    return caixa(
      <p className="text-obra-suave">Verificando os orçamentos que usam esta referência…</p>,
    );
  if (usos.length)
    return caixa(
      <>
        <p className="flex items-center gap-2 font-bold">
          <AlertTriangle className="h-4 w-4 text-obra-nc" aria-hidden /> Referência em uso: não pode
          ser excluída.
        </p>
        <ul className="list-disc pl-5">
          {usos.map((u, k) => (
            <li key={k}>
              {u.empresa} · {u.empreendimento} · {u.orcamento} v{u.versao}
            </li>
          ))}
        </ul>
        <p className="text-xs text-obra-suave">
          Troque a referência desses orçamentos (ou exclua-os) antes.
        </p>
        <button type="button" className="obra-btn-claro w-full" onClick={onFechar}>
          Voltar
        </button>
      </>,
    );
  return caixa(
    <>
      <p>
        Apaga a referência SINAPI inteira (insumos, composições e analítico) para todas as empresas.
        Nenhum orçamento usa esta referência. Não tem como desfazer.
      </p>
      {botoes("Excluir referência", async () => {
        await excluirReferenciaSinapi(i.id);
        return "Referência SINAPI excluída.";
      })}
    </>,
  );
}
