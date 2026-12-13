// Relatórios do estoque: consumo por serviço, pavimento e item no período (valorizado pelo custo
// médio da saída), previsto (orçamento vigente) × real com desperdício, curva ABC por valor de
// consumo, itens parados e vencimentos. Exporta Excel e PDF.
import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import {
  consumoPor,
  consumosDosMovimentos,
  curvaAbc,
  desperdicioPorGrupo,
  fmtQtd,
  previstoReal,
  vencido,
  type Consumo,
  type Previsto,
} from "@/lib/estoque";
import { atividade } from "@/lib/sequenciamento";
import { rotuloPavimento } from "@/lib/vinculo-cronograma";
import { dataBr, somarDias } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { listarInsumos } from "@/lib/insumos-store";
import { consumoDoPeriodo, previstoDoOrcamento } from "@/lib/estoque-store";
import { excelRelatorio, pdfRelatorio, type TabelaRelatorio } from "@/lib/estoque-exportar";
import { baixarArquivo } from "@/lib/pdf";
import { linhasDoSaldo, nomeAlmox, type CtxEstoque } from "./contexto";
import { useTarefasDaObra } from "./tarefas-da-obra";

type Rel = "consumo" | "previsto" | "abc" | "parados" | "vencimentos";
type Grupo = "codigoSequencia" | "pavimento" | "itemId";
const nomeServico = (c: string) => (c ? (atividade(c)?.nome ?? c) : "Sem serviço");

export function RelatoriosEstoque({ ctx }: { ctx: CtxEstoque }) {
  const perfil = usePerfil();
  const almox = ctx.almox!;
  const [rel, setRel] = useState<Rel>("consumo");
  const [grupo, setGrupo] = useState<Grupo>("codigoSequencia");
  const [de, setDe] = useState(somarDias(ctx.hoje, -29));
  const [ate, setAte] = useState(ctx.hoje);
  const [consumos, setConsumos] = useState<Consumo[] | null>(null);
  const [previstos, setPrevistos] = useState<{
    orcamento: string | null;
    previstos: Previsto[];
  } | null>(null);
  const [porServico, setPorServico] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    setConsumos(null);
    (async () => {
      try {
        const [movs, insumos] = await Promise.all([
          consumoDoPeriodo({ almoxIds: [almox.id], de, ate }),
          listarInsumos().catch(() => []),
        ]);
        const codigo = new Map(insumos.map((i) => [i.id, i.codigo]));
        const itens = new Map(
          ctx.itens.map((i) => [
            i.id,
            {
              nome: i.nome,
              unidade: i.unidade,
              insumoCodigo: (i.insumo_id && codigo.get(i.insumo_id)) || "",
            },
          ]),
        );
        setConsumos(consumosDosMovimentos(movs, itens));
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível carregar o consumo.");
        setConsumos([]);
      }
    })();
  }, [almox.id, de, ate, ctx.itens]);

  useEffect(() => {
    if (rel !== "previsto" || previstos || !almox.empreendimento_id) return;
    previstoDoOrcamento(almox.empreendimento_id)
      .then(setPrevistos)
      .catch(() => setPrevistos({ orcamento: null, previstos: [] }));
  }, [rel, previstos, almox.empreendimento_id]);

  const tabela = useMemo((): TabelaRelatorio | null => {
    if (!consumos) return null;
    if (rel === "consumo") {
      const g = consumoPor(consumos, grupo);
      const rot = (k: string) =>
        grupo === "codigoSequencia"
          ? nomeServico(k)
          : grupo === "pavimento"
            ? k
              ? rotuloPavimento(k)
              : "Sem pavimento"
            : (ctx.itensPorId.get(k)?.nome ?? "item");
      const total = g.reduce((s, x) => s + x.valor, 0);
      return {
        titulo: `Consumo por ${grupo === "codigoSequencia" ? "serviço" : grupo === "pavimento" ? "pavimento" : "item"}`,
        colunas: [
          {
            titulo: grupo === "itemId" ? "Item" : grupo === "pavimento" ? "Pavimento" : "Serviço",
            largura: 110,
          },
          ...(grupo === "itemId"
            ? [
                { titulo: "Quantidade", largura: 30, numero: true, casas: 4 },
                { titulo: "Un.", largura: 15 },
              ]
            : [{ titulo: "Itens", largura: 20, numero: true }]),
          { titulo: "Valor (custo médio)", largura: 40, numero: true },
          { titulo: "% do valor", largura: 25, numero: true },
        ],
        linhas: g.map((x) => [
          rot(x.chave),
          ...(grupo === "itemId"
            ? [x.quantidade, ctx.itensPorId.get(x.chave)?.unidade ?? ""]
            : [x.itens]),
          x.valor,
          total ? Math.round((x.valor / total) * 1000) / 10 : 0,
        ]),
      };
    }
    if (rel === "previsto") {
      if (!previstos) return null;
      const r = previstoReal(previstos.previstos, consumos, porServico);
      return {
        titulo: `Previsto × real${previstos.orcamento ? ` (${previstos.orcamento})` : ""}`,
        colunas: [
          { titulo: "Insumo", largura: 90 },
          ...(porServico ? [{ titulo: "Serviço", largura: 60 }] : []),
          { titulo: "Un.", largura: 14 },
          { titulo: "Previsto", largura: 28, numero: true, casas: 4 },
          { titulo: "Real", largura: 28, numero: true, casas: 4 },
          { titulo: "Diferença", largura: 28, numero: true, casas: 4 },
          { titulo: "Desperdício %", largura: 26, numero: true },
          { titulo: "Valor previsto", largura: 30, numero: true },
          { titulo: "Valor real", largura: 30, numero: true },
        ],
        linhas: r
          .filter((l) => l.real !== 0)
          .map((l) => [
            l.descricao,
            ...(porServico ? [nomeServico(l.codigoSequencia)] : []),
            l.unidade,
            l.previsto,
            l.real,
            l.diferenca,
            l.desperdicio,
            l.valorPrevisto,
            l.valorReal,
          ]),
      };
    }
    if (rel === "abc") {
      const r = curvaAbc(
        consumoPor(consumos, "itemId").map((g) => ({
          itemId: g.chave,
          descricao: ctx.itensPorId.get(g.chave)?.nome ?? "item",
          valor: g.valor,
        })),
      );
      return {
        titulo: "Curva ABC do consumo",
        colunas: [
          { titulo: "Classe", largura: 16 },
          { titulo: "Item", largura: 120 },
          { titulo: "Valor", largura: 35, numero: true },
          { titulo: "%", largura: 20, numero: true },
          { titulo: "% acumulado", largura: 25, numero: true },
        ],
        linhas: r.map((l) => [l.classe, l.descricao, l.valor, l.percentual, l.acumulado]),
      };
    }
    const linhas = linhasDoSaldo(ctx);
    if (rel === "parados") {
      const p = linhas.filter((l) => l.situacoes.includes("parado"));
      return {
        titulo: "Itens parados (60 dias sem saída)",
        colunas: [
          { titulo: "Item", largura: 110 },
          { titulo: "Saldo", largura: 30, numero: true, casas: 4 },
          { titulo: "Un.", largura: 15 },
          { titulo: "Valor parado", largura: 35, numero: true },
          { titulo: "Última saída", largura: 30 },
        ],
        linhas: p.map((l) => [
          l.item.nome,
          l.quantidade,
          l.item.unidade,
          l.valor,
          l.ultimaSaida ? dataBr(l.ultimaSaida) : "nunca",
        ]),
      };
    }
    const venc = linhas.flatMap((l) =>
      l.lotes
        .filter((x) => x.validade && x.quantidade > 0 && x.validade <= somarDias(ctx.hoje, 60))
        .map((x) => ({ l, x })),
    );
    venc.sort((a, b) => a.x.validade!.localeCompare(b.x.validade!));
    return {
      titulo: "Vencimentos (vencidos e próximos 60 dias)",
      colunas: [
        { titulo: "Item", largura: 100 },
        { titulo: "Lote", largura: 30 },
        { titulo: "Validade", largura: 28 },
        { titulo: "Situação", largura: 25 },
        { titulo: "Quantidade", largura: 30, numero: true, casas: 4 },
        { titulo: "Valor", largura: 30, numero: true },
      ],
      linhas: venc.map(({ l, x }) => [
        l.item.nome,
        x.lote || "—",
        dataBr(x.validade!),
        vencido(x.validade, ctx.hoje) ? "Vencido" : "A vencer",
        x.quantidade,
        Math.round(x.quantidade * l.custoMedio * 100) / 100,
      ]),
    };
  }, [rel, grupo, consumos, previstos, porServico, ctx]);

  const exportar = async (tipo: "xlsx" | "pdf") => {
    if (!tabela) return;
    const nome = `estoque-${rel}-${de}-a-${ate}.${tipo}`;
    const periodo =
      rel === "parados" || rel === "vencimentos"
        ? `Posição em ${dataBr(ctx.hoje)}`
        : `${dataBr(de)} a ${dataBr(ate)}`;
    const blob =
      tipo === "xlsx"
        ? await excelRelatorio([tabela])
        : await pdfRelatorio(
            `Estoque — ${tabela.titulo}`,
            {
              empresa: perfil.empresaNome,
              empreendimento: `${almox.empreendimento_id ? (ctx.obras.get(almox.empreendimento_id) ?? "") : "Central"} · ${nomeAlmox(almox, ctx.obras)}`,
              periodo,
              emissao: ctx.hoje,
            },
            [tabela],
          );
    baixarArquivo(blob, nome);
  };

  const comPeriodo = rel === "consumo" || rel === "previsto" || rel === "abc";
  return (
    <div className="space-y-3">
      <div className="obra-card space-y-3 p-3">
        <Pilulas
          label="Relatório"
          opcoes={[
            { v: "consumo" as const, l: "Consumo" },
            { v: "previsto" as const, l: "Previsto × real" },
            { v: "abc" as const, l: "Curva ABC" },
            { v: "parados" as const, l: "Parados" },
            { v: "vencimentos" as const, l: "Vencimentos" },
          ]}
          valor={rel}
          onChange={setRel}
        />
        {comPeriodo && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">De</span>
              <input
                className="obra-input"
                type="date"
                value={de}
                max={ate}
                onChange={(e) => setDe(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="obra-label">Até</span>
              <input
                className="obra-input"
                type="date"
                value={ate}
                min={de}
                onChange={(e) => setAte(e.target.value)}
              />
            </label>
          </div>
        )}
        {rel === "consumo" && (
          <Pilulas
            label="Agrupar por"
            opcoes={[
              { v: "codigoSequencia" as const, l: "Serviço" },
              { v: "pavimento" as const, l: "Pavimento" },
              { v: "itemId" as const, l: "Item" },
            ]}
            valor={grupo}
            onChange={setGrupo}
          />
        )}
        {rel === "previsto" && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={porServico}
              onChange={(e) => setPorServico(e.target.checked)}
            />
            Separar por serviço (o orçamento precisa ter os itens ligados ao sequenciamento)
          </label>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={!tabela}
            onClick={() => void exportar("xlsx")}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden /> Excel
          </button>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={!tabela}
            onClick={() => void exportar("pdf")}
          >
            <FileText className="h-4 w-4" aria-hidden /> PDF
          </button>
        </div>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {rel === "previsto" && previstos && !previstos.orcamento && (
        <p className="obra-aviso">
          Esta obra não tem orçamento vigente (aprovado): só aparece o real.
        </p>
      )}
      {!tabela ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : (
        <TabelaNaTela t={tabela} />
      )}
      {rel === "previsto" && tabela && previstos && (
        <ResumoDesperdicio
          previstos={previstos.previstos}
          consumos={consumos ?? []}
          empreendimentoId={almox.empreendimento_id}
        />
      )}
    </div>
  );
}

// Tabela no celular vira lista; no computador, tabela.
function TabelaNaTela({ t }: { t: TabelaRelatorio }) {
  const fmt = (v: string | number | null, casas = 2) =>
    v === null ? "—" : typeof v === "number" ? fmtQtd(v, casas) : v;
  if (!t.linhas.length) return <p className="obra-card p-4 text-sm text-obra-suave">Sem dados.</p>;
  return (
    <section className="obra-card overflow-x-auto p-0">
      <h3 className="px-4 pt-3 font-extrabold text-obra-grafite">{t.titulo}</h3>
      <table className="mt-2 w-full min-w-[32rem] text-left text-sm">
        <thead className="bg-obra-bege text-xs text-obra-grafite">
          <tr>
            {t.colunas.map((c) => (
              <th
                key={c.titulo}
                scope="col"
                className={`px-3 py-2 font-extrabold ${c.numero ? "text-right" : ""}`}
              >
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.linhas.map((l, i) => (
            <tr key={i} className="border-t border-obra-borda">
              {l.map((v, k) => (
                <td
                  key={k}
                  className={`px-3 py-1.5 ${t.colunas[k]?.numero ? "text-right tabular-nums" : ""}`}
                >
                  {t.colunas[k]?.titulo.startsWith("Valor") && typeof v === "number"
                    ? reais(v)
                    : fmt(v, t.colunas[k]?.casas)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// Desperdício por serviço e por pavimento (o previsto do serviço dividido pelos pavimentos que têm
// tarefa dele no cronograma).
function ResumoDesperdicio({
  previstos,
  consumos,
  empreendimentoId,
}: {
  previstos: Previsto[];
  consumos: Consumo[];
  empreendimentoId: string | null;
}) {
  const tarefas = useTarefasDaObra(empreendimentoId);
  const r = useMemo(() => {
    const pavs = new Map<string, string[]>();
    for (const t of tarefas)
      if (t.codigo_sequencia && t.pavimento) {
        const l = pavs.get(t.codigo_sequencia) ?? [];
        if (!l.includes(t.pavimento)) l.push(t.pavimento);
        pavs.set(t.codigo_sequencia, l);
      }
    return desperdicioPorGrupo(previstos, consumos, pavs);
  }, [previstos, consumos, tarefas]);
  if (!r.servicos.length) return null;
  const Lista = ({
    titulo,
    l,
    rot,
  }: {
    titulo: string;
    l: typeof r.servicos;
    rot: (k: string) => string;
  }) => (
    <div>
      <h4 className="text-sm font-extrabold text-obra-grafite">{titulo}</h4>
      <ul className="mt-1 divide-y divide-obra-borda text-sm">
        {l.map((s) => (
          <li key={s.chave} className="flex justify-between gap-2 py-1.5">
            <span>{rot(s.chave)}</span>
            <span
              className={`font-bold tabular-nums ${(s.desperdicio ?? 0) > 0 ? "text-obra-nc" : "text-obra-ok"}`}
            >
              {s.desperdicio === null ? "—" : `${fmtQtd(s.desperdicio, 1)}%`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <section className="obra-card grid gap-4 p-4 sm:grid-cols-2">
      <Lista titulo="Desperdício por serviço" l={r.servicos} rot={nomeServico} />
      {r.pavimentos.length > 0 && (
        <Lista
          titulo="Desperdício por pavimento"
          l={r.pavimentos}
          rot={(k) => rotuloPavimento(k)}
        />
      )}
    </section>
  );
}
