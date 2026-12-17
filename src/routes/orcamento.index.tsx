import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ExcluirOrcamento } from "@/components/ExcluirOrcamento";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Calculator, ChevronRight, FileUp, Plus, Star } from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { ListaContratos } from "@/components/ListaContratos";
import { ListaMedicoes } from "@/components/ListaMedicoes";
import { ListaPagamentos } from "@/components/ListaPagamentos";
import type { Empreendimento } from "@/lib/empreendimentos";
import { listarOrcamentos, lerOrcamento, type OrcamentoResumo } from "@/lib/orcamento-store";
import { rotuloReferencia } from "@/lib/sinapi";
import type { Referencia } from "@/lib/sinapi-store";
import {
  calcularOrcamento,
  contarItens,
  custoPorM2,
  orcamentoVigente,
  ROTULO_SITUACAO,
  situacaoDo,
  totaisPorEtapa,
  type ItemOrcamento,
  type Orcamento,
} from "@/lib/orcamento";
import { ABAS_ORCAMENTO, type AbaOrcamento } from "@/lib/modules";
import { percentual, reais } from "@/lib/moeda";
import { dataBr } from "@/lib/last-planner";

export const Route = createFileRoute("/orcamento/")({
  // ?aviso= mensagem depois de excluir um orçamento na planilha
  validateSearch: (s: Record<string, unknown>): { aviso?: string } =>
    typeof s["aviso"] === "string" ? { aviso: s["aviso"].slice(0, 300) } : {},
  head: () => ({ meta: [{ title: "Custo · Orçamento e Medições — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="O orçamento é acessado pelo admin da empresa ou por um engenheiro.">
          <ComEmpreendimento>{(emp) => <Modulo key={emp.id} emp={emp} />}</ComEmpreendimento>
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function Modulo({ emp }: { emp: Empreendimento }) {
  const [aba, setAba] = useState<AbaOrcamento>("orcamento");
  const info = ABAS_ORCAMENTO.find((a) => a.v === aba)!;
  return (
    <div className="space-y-4">
      <div className="obra-card p-2">
        <Pilulas
          label="Seção do módulo Orçamento e Medições"
          opcoes={ABAS_ORCAMENTO.map((a) => ({ v: a.v, l: a.pronta ? a.l : `${a.l} · em breve` }))}
          valor={aba}
          onChange={setAba}
        />
      </div>
      {info.pronta ? (
        aba === "contratos" ? (
          <ListaContratos emp={emp} />
        ) : aba === "medicoes" ? (
          <ListaMedicoes emp={emp} />
        ) : aba === "pagamentos" ? (
          <ListaPagamentos emp={emp} />
        ) : (
          <AbaDoOrcamento emp={emp} />
        )
      ) : (
        <section className="obra-card space-y-2 p-5 text-center">
          <Etiqueta tom="andamento">Em breve</Etiqueta>
          <p className="text-lg font-extrabold text-obra-grafite">{info.l}</p>
          <p className="mx-auto max-w-md text-sm text-obra-suave">{info.descricao}</p>
          <p className="text-xs text-obra-suave">
            Vai usar como base o orçamento aprovado vigente de {emp.nome}.
          </p>
        </section>
      )}
    </div>
  );
}

function AbaDoOrcamento({ emp }: { emp: Empreendimento }) {
  const { aviso: avisoInicial } = Route.useSearch();
  const [lista, setLista] = useState<OrcamentoResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(avisoInicial ?? "");
  const [escolhido, setEscolhido] = useState<string | null>(null);

  const carregar = useCallback(
    () =>
      listarOrcamentos(emp.id)
        .then(setLista)
        .catch(() => setErro("Não foi possível carregar os orçamentos. Verifique a internet.")),
    [emp.id],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const vigente = useMemo(() => (lista ? orcamentoVigente(lista) : null), [lista]);
  // o resumo mostra o escolhido; sem escolha, o vigente; sem vigente, o mais recente
  const atual = lista?.find((o) => o.id === escolhido) ?? vigente ?? lista?.[0] ?? null;

  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!lista)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando orçamentos…
      </p>
    );
  if (!lista.length)
    return (
      <div className="obra-card space-y-3 px-6 py-10 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
          <Calculator className="h-7 w-7 text-obra-dourado-texto" aria-hidden />
        </span>
        <p className="text-lg font-extrabold text-obra-grafite">Nenhum orçamento em {emp.nome}</p>
        <p className="text-sm text-obra-suave">
          Toque no + para criar um, ou importe uma planilha pronta.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Link to="/orcamento/novo" className="obra-btn">
            <Plus className="h-5 w-5" aria-hidden /> Novo orçamento
          </Link>
          <Link to="/configuracoes/importacoes/orcamento" className="obra-btn-claro">
            <FileUp className="h-5 w-5" aria-hidden /> Importar planilha
          </Link>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link to="/configuracoes/importacoes/orcamento" className="obra-btn-claro text-sm">
          <FileUp className="h-4 w-4" aria-hidden /> Importar planilha
        </Link>
        <Link to="/configuracoes/insumos" className="obra-btn-claro text-sm">
          Insumos e composições
        </Link>
      </div>
      {lista.length > 1 && (
        <section className="space-y-2" aria-label="Orçamentos e versões">
          <h2 className="text-sm font-extrabold text-obra-grafite">
            {lista.length} orçamentos e versões
          </h2>
          <ul className="space-y-2">
            {lista.map((o) => {
              const sit = situacaoDo(o, vigente?.id ?? null);
              const ativo = o.id === atual?.id;
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setEscolhido(o.id)}
                    className={`obra-card flex min-h-16 w-full items-center gap-3 p-3 text-left transition ${ativo ? "ring-2 ring-obra-laranja" : ""} ${sit === "vigente" ? "border-2 border-obra-ok" : ""}`}
                  >
                    {sit === "vigente" && (
                      <Star className="h-5 w-5 shrink-0 fill-current text-obra-ok" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-obra-grafite">{o.nome}</span>
                        <span className="text-xs font-bold text-obra-suave">v{o.versao}</span>
                        <Etiqueta
                          tom={
                            sit === "vigente" ? "ok" : sit === "rascunho" ? "aberta" : "andamento"
                          }
                        >
                          {ROTULO_SITUACAO[sit]}
                        </Etiqueta>
                      </p>
                      <p className="text-xs text-obra-suave">
                        {sit === "rascunho" ? "Criado em " : "Aprovado em "}
                        {dataBr((o.aprovado_em ?? o.created_at).slice(0, 10))} · {o.itens} itens
                      </p>
                    </div>
                    <span className="shrink-0 text-right font-extrabold text-obra-grafite tabular-nums">
                      {reais(o.preco)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {atual && (
        <Resumo
          key={atual.id}
          orc={atual}
          emp={emp}
          vigenteId={vigente?.id ?? null}
          onExcluido={(r) => {
            setEscolhido(null);
            setAviso(
              r.era_vigente
                ? `Orçamento ${atual.nome} v${atual.versao} excluído. Não há orçamento vigente agora: aprove outro quando quiser.`
                : `Orçamento ${atual.nome} v${atual.versao} excluído.`,
            );
            void carregar();
          }}
        />
      )}
    </div>
  );
}

// Cards de resumo e total por etapa do orçamento escolhido (o vigente, se houver).
function Resumo({
  orc,
  emp,
  vigenteId,
  onExcluido,
}: {
  orc: Orcamento;
  emp: Empreendimento;
  vigenteId: string | null;
  onExcluido: (r: { era_vigente: boolean; pesos_restaurados: number }) => void;
}) {
  const navigate = useNavigate();
  const [dados, setDados] = useState<{
    itens: ItemOrcamento[];
    referencia: Referencia | null;
  } | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    lerOrcamento(orc.id)
      .then((r) =>
        setDados(
          r ? { itens: r.itens, referencia: r.referencia } : { itens: [], referencia: null },
        ),
      )
      .catch(() => setErro("Não foi possível carregar o resumo."));
  }, [orc.id]);
  const calc = useMemo(
    () => (dados ? calcularOrcamento(dados.itens, Number(orc.bdi_percentual)) : null),
    [dados, orc.bdi_percentual],
  );
  const sit = situacaoDo(orc, vigenteId);

  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!calc || !dados)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando resumo…
      </p>
    );
  const etapas = totaisPorEtapa(calc.raiz);
  const area = emp.area_construida === null ? null : Number(emp.area_construida);
  const m2 = custoPorM2(calc.totais.preco, area);
  const ref = dados.referencia;
  const cards: { rotulo: string; valor: string; detalhe?: string }[] = [
    { rotulo: "Valor total com BDI", valor: reais(calc.totais.preco) },
    { rotulo: "Custo sem BDI", valor: reais(calc.totais.custo) },
    {
      rotulo: "BDI",
      valor: percentual(Number(orc.bdi_percentual)),
      detalhe: reais(calc.totais.bdiValor),
    },
    {
      rotulo: "Referência SINAPI",
      valor: ref ? rotuloReferencia(ref).split(" · ").slice(0, 2).join(" · ") : "—",
      detalhe: ref ? (ref.desonerado ? "desonerado" : "não desonerado") : "sem referência",
    },
    { rotulo: "Itens", valor: contarItens(calc.raiz).toLocaleString("pt-BR") },
    ...(m2 !== null && area !== null
      ? [
          {
            rotulo: "Custo por m²",
            valor: reais(m2),
            detalhe: `${area.toLocaleString("pt-BR")} m²`,
          },
        ]
      : []),
  ];

  return (
    <section className="space-y-4" aria-label={`Resumo de ${orc.nome} v${orc.versao}`}>
      <div className="obra-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-extrabold text-obra-grafite">{orc.nome}</span>
            <span className="text-sm font-bold text-obra-suave">v{orc.versao}</span>
            <Etiqueta tom={sit === "vigente" ? "ok" : sit === "rascunho" ? "aberta" : "andamento"}>
              {ROTULO_SITUACAO[sit]}
            </Etiqueta>
          </p>
          <Link to="/orcamento/$id" params={{ id: orc.id }} className="obra-btn text-sm">
            Abrir planilha <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        {sit === "vigente" && (
          <p className="text-xs text-obra-suave">
            Este é o orçamento aprovado vigente: a base das medições.
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {cards.map((c) => (
            <div key={c.rotulo} className="rounded-2xl bg-obra-fundo p-3">
              <dt className="text-xs font-bold text-obra-suave">{c.rotulo}</dt>
              <dd className="mt-0.5 text-lg leading-tight font-extrabold break-words text-obra-grafite tabular-nums">
                {c.valor}
              </dd>
              {c.detalhe && <dd className="text-xs text-obra-suave">{c.detalhe}</dd>}
            </div>
          ))}
        </dl>
        {m2 === null && (
          <p className="text-xs text-obra-suave">
            Cadastre a área construída na página do empreendimento para ver o custo por m².
          </p>
        )}
        <ExcluirOrcamento
          orc={orc}
          vigente={sit === "vigente"}
          qtdItens={dados.itens.length}
          onExcluido={onExcluido}
        />
      </div>

      <div className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Total por etapa</h2>
        {etapas.length === 0 ? (
          <p className="text-sm text-obra-suave">Este orçamento ainda não tem etapas.</p>
        ) : (
          <ul className="space-y-1">
            {etapas.map((e, k) => (
              <li key={e.numero}>
                <button
                  type="button"
                  className="block min-h-12 w-full space-y-1 rounded-xl px-1 py-1.5 text-left transition hover:bg-obra-fundo"
                  onClick={() =>
                    void navigate({
                      to: "/orcamento/$id",
                      params: { id: orc.id },
                      search: { etapa: calc.raiz[k]!.item.id },
                    })
                  }
                  aria-label={`${e.numero} ${e.descricao}: ${reais(e.preco)}, ${percentual(e.percentual, 1)} do total. Abrir na planilha`}
                >
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-bold text-obra-grafite">
                      {e.numero} {e.descricao}
                    </span>
                    <span className="shrink-0 font-extrabold text-obra-grafite tabular-nums">
                      {reais(e.preco)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-obra-fundo">
                      <span
                        className="block h-full rounded-full bg-obra-destaque-forte"
                        style={{ width: `${Math.max(0, Math.min(100, e.percentual))}%` }}
                      />
                    </span>
                    <span className="w-12 text-right text-[11px] font-bold text-obra-grafite">
                      {percentual(e.percentual, 1)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
