// Estoque no Prazo: seção "Materiais" na tarefa (saídas apropriadas a ela, valorizadas pelo custo
// médio) e aviso de falta de material para as tarefas da semana no Planejamento.
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Boxes, PackageX } from "lucide-react";
import { useAssinatura } from "@/components/assinatura-contexto";
import { Pilulas } from "@/components/modulos";
import { consumosDosMovimentos, faltasDaSemana, fmtQtd, type FaltaMaterial } from "@/lib/estoque";
import { dataBr, fimDaSemana, inicioDaSemana, somarDias, type Tarefa } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { listarInsumos } from "@/lib/insumos-store";
import {
  carregarSaldos,
  consumoDoPeriodo,
  listarAlmoxarifados,
  listarItensEstoque,
  listarRequisicoes,
  movimentosDaTarefa,
  previstoDoOrcamento,
  type MovimentoRow,
} from "@/lib/estoque-store";

export function MateriaisDaTarefa({ tarefaId }: { tarefaId: string }) {
  const { liberado } = useAssinatura();
  const [movs, setMovs] = useState<MovimentoRow[] | null>(null);
  const [nomes, setNomes] = useState<Map<string, { nome: string; unidade: string }>>(new Map());
  const ativo = liberado("estoque");
  useEffect(() => {
    if (!ativo) return;
    Promise.all([movimentosDaTarefa(tarefaId), listarItensEstoque()])
      .then(([m, is]) => {
        setMovs(m);
        setNomes(new Map(is.map((i) => [i.id, { nome: i.nome, unidade: i.unidade }])));
      })
      .catch(() => setMovs([]));
  }, [tarefaId, ativo]);
  if (!ativo || movs === null) return null;
  const estornados = new Set(movs.map((m) => m.estorna_id).filter(Boolean));
  const saidas = movs.filter(
    (m) => (m.tipo === "saida" || m.tipo === "devolucao") && !estornados.has(m.id),
  );
  const valor = saidas.reduce(
    (s, m) => s + (m.tipo === "saida" ? 1 : -1) * m.quantidade * m.custo_unitario,
    0,
  );
  return (
    <section className="obra-card space-y-2 p-4" aria-label="Materiais">
      <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Boxes className="h-5 w-5" aria-hidden /> Materiais
        {saidas.length > 0 && (
          <span className="text-sm font-bold text-obra-suave">{reais(valor)}</span>
        )}
      </h2>
      {!saidas.length ? (
        <p className="text-sm text-obra-suave">
          Nenhuma saída de estoque apropriada a esta tarefa.
        </p>
      ) : (
        <ul className="divide-y divide-obra-borda text-sm">
          {saidas.map((m) => (
            <li key={m.id} className="flex justify-between gap-2 py-1.5">
              <span className="min-w-0">
                <span className="block text-obra-grafite">
                  {m.tipo === "devolucao" ? "Devolução: " : ""}
                  {nomes.get(m.item_id)?.nome ?? "item"}
                </span>
                <span className="text-xs text-obra-suave">
                  {dataBr(m.data)}
                  {m.retirado_por ? ` · ${m.retirado_por}` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {m.tipo === "devolucao" ? "−" : ""}
                {fmtQtd(m.quantidade)} {nomes.get(m.item_id)?.unidade}
                <span className="block text-xs text-obra-suave">
                  {reais(m.quantidade * m.custo_unitario)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link
        to="/suprimentos/estoque"
        search={{ secao: "movimentar" }}
        className="obra-link inline-flex min-h-11 items-center text-sm"
      >
        Dar saída de material
      </Link>
    </section>
  );
}

// Aviso no Planejamento: material que falta no estoque para as tarefas desta semana ou da próxima.
export function MaterialDaSemana({
  empreendimentoId,
  tarefas,
  hoje,
}: {
  empreendimentoId: string;
  tarefas: Tarefa[];
  hoje: string;
}) {
  const { liberado } = useAssinatura();
  const ativo = liberado("estoque");
  const [semana, setSemana] = useState<"esta" | "proxima">("esta");
  const [base, setBase] = useState<Omit<Parameters<typeof faltasDaSemana>[0], "tarefas"> | null>(
    null,
  );
  useEffect(() => {
    if (!ativo) return;
    (async () => {
      const as = (await listarAlmoxarifados()).filter(
        (a) => a.empreendimento_id === empreendimentoId,
      );
      if (!as.length) return setBase(null);
      const ids = as.map((a) => a.id);
      const [prev, movs, saldo, reqs, itens, insumos] = await Promise.all([
        previstoDoOrcamento(empreendimentoId).catch(() => ({ orcamento: null, previstos: [] })),
        consumoDoPeriodo({ almoxIds: ids, de: "2000-01-01", ate: hoje }),
        carregarSaldos(ids),
        listarRequisicoes(ids),
        listarItensEstoque(),
        listarInsumos().catch(() => []),
      ]);
      const codigo = new Map(insumos.map((i) => [i.id, i.codigo]));
      const its = itens.map((i) => ({
        id: i.id,
        nome: i.nome,
        unidade: i.unidade,
        insumoCodigo: (i.insumo_id && codigo.get(i.insumo_id)) || "",
      }));
      const saldoPorItem = new Map<string, number>();
      for (const s of saldo.saldos)
        saldoPorItem.set(s.item_id, (saldoPorItem.get(s.item_id) ?? 0) + s.quantidade);
      const pavs = new Map<string, string[]>();
      for (const t of tarefas)
        if (t.codigo_sequencia && t.pavimento) {
          const l = pavs.get(t.codigo_sequencia) ?? [];
          if (!l.includes(t.pavimento)) l.push(t.pavimento);
          pavs.set(t.codigo_sequencia, l);
        }
      setBase({
        previstos: prev.previstos,
        pavimentosDoServico: pavs,
        consumos: consumosDosMovimentos(movs, new Map(its.map((i) => [i.id, i]))),
        requisicoes: reqs
          .filter((r) => r.status === "pendente" || r.status === "aprovada")
          .flatMap((r) =>
            r.itens.map((i) => ({
              tarefa_id: r.tarefa_id,
              item_id: i.item_id,
              pendente: i.quantidade - i.quantidade_atendida,
            })),
          ),
        itens: its,
        saldoPorItem,
      });
    })().catch(() => setBase(null));
  }, [ativo, empreendimentoId, tarefas, hoje]);

  const faltas: FaltaMaterial[] = useMemo(() => {
    if (!base) return [];
    const ini = semana === "esta" ? inicioDaSemana(hoje) : somarDias(inicioDaSemana(hoje), 7);
    const fim = semana === "esta" ? fimDaSemana(hoje) : somarDias(fimDaSemana(hoje), 7);
    const daSemana = tarefas.filter(
      (t) => t.inicio <= fim && t.termino >= ini && Number(t.executado) < 100,
    );
    return faltasDaSemana({ ...base, tarefas: daSemana });
  }, [base, tarefas, semana, hoje]);

  if (!ativo || !base) return null;
  return (
    <section
      className={`obra-card space-y-2 p-4 ${faltas.length ? "border-l-4 border-obra-nc" : ""}`}
      aria-label="Material para a semana"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-extrabold text-obra-grafite">
          <PackageX
            className={`h-5 w-5 ${faltas.length ? "text-obra-nc" : "text-obra-ok"}`}
            aria-hidden
          />
          {faltas.length
            ? `Falta material para ${faltas.length === 1 ? "1 item" : `${faltas.length} itens`}`
            : "Material da semana em estoque"}
        </h2>
        <Pilulas
          label="Semana"
          opcoes={[
            { v: "esta" as const, l: "Esta semana" },
            { v: "proxima" as const, l: "Próxima" },
          ]}
          valor={semana}
          onChange={setSemana}
        />
      </div>
      {faltas.length > 0 && (
        <>
          <ul className="divide-y divide-obra-borda text-sm">
            {faltas.map((f) => (
              <li key={f.chave} className="py-1.5">
                <p className="flex justify-between gap-2">
                  <span className="font-bold text-obra-grafite">{f.descricao}</span>
                  <span className="shrink-0 font-bold text-obra-nc tabular-nums">
                    faltam {fmtQtd(f.falta, 2)} {f.unidade}
                  </span>
                </p>
                <p className="text-xs text-obra-suave">
                  precisa {fmtQtd(f.necessario, 2)} · saldo {fmtQtd(f.saldo, 2)} ·{" "}
                  {f.tarefas.join(", ")}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-obra-suave">
            Pela quantidade do orçamento vigente por serviço e pavimento (menos o que já saiu) e
            pelas requisições em aberto das tarefas.
          </p>
          <Link
            to="/suprimentos/requisicoes"
            search={{ nova: true }}
            className="obra-link inline-flex min-h-11 items-center text-sm"
          >
            Pedir compra em Suprimentos
          </Link>
        </>
      )}
    </section>
  );
}
