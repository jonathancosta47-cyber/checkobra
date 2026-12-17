// Mapa de equalização: linhas = itens (quantidade, unidade, referência), colunas = fornecedores
// (unitário e total); menor preço de cada linha destacado; "equalizado" nos itens não cotados;
// aviso de preço fora da curva; rodapé com subtotal, frete, impostos, desconto, ajustes, total
// equalizado, prazo e pagamento, e o ranking. No celular, um fornecedor por vez (abas).
// Embaixo: concluir (critério, vencedores, justificativa, exceção aos 3), aprovar/reprovar na
// alçada e emitir a OC (material) e o contrato (mão de obra). Exporta PDF e Excel.
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileText, Trophy } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { baixarArquivo } from "@/lib/pdf";
import {
  alertaPrazo,
  cotou,
  diferencaPrimeiroSegundo,
  economia,
  faltamPropostas,
  foraDaCurva,
  menorGlobal,
  menorPorItem,
  nivelAprovacao,
  podeConcluir,
  precisaJustificar,
  ranking,
  resultadoDaCompra,
  ROTULO_EXCECAO,
  ROTULO_NIVEL,
  totaisDaProposta,
  totalReferencia,
  unitarioEqualizado,
  type MotivoExcecao,
  type NivelAprovacao,
  type Vencedores,
} from "@/lib/equalizacao";
import {
  decidirEqualizacao,
  emitir,
  enviarEqualizacao,
  numeroOc,
  propostaEq,
  type DetalhePedido,
} from "@/lib/cotacoes-store";
import { avisarPedido, avisoSilencioso, lerConfigSup } from "@/lib/suprimentos-store";

type Filtro = "todos" | "material" | "mao_de_obra";

export function MapaEqualizacao({
  d,
  obras,
  onMudou,
}: {
  d: DetalhePedido;
  obras: Map<string, string>;
  onMudou: () => Promise<void>;
}) {
  const perfil = usePerfil();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const props = useMemo(() => d.propostas.map((p) => propostaEq(p, d.fornecedores)), [d]);
  const validas = props.filter((p) => p.status === "recebida");
  const [colMobile, setColMobile] = useState(validas[0]?.id ?? "");
  const itens = d.itens;
  const visiveis = itens.filter((i) => filtro === "todos" || i.tipo_linha === filtro);
  const rk = useMemo(() => ranking(itens, props), [itens, props]);
  const posicao = new Map(rk.map((t, k) => [t.propostaId, k + 1]));
  const totais = new Map(validas.map((p) => [p.id, totaisDaProposta(p, itens, props)]));
  const menores = menorPorItem(itens, props);
  const curva = foraDaCurva(itens, props);
  const ref = totalReferencia(itens);
  const hoje = hojeLocal();
  const dif = diferencaPrimeiroSegundo(rk);
  const temMo = itens.some((i) => i.tipo_linha === "mao_de_obra");
  const temMat = itens.some((i) => i.tipo_linha === "material");
  const status = d.pedido.status;

  if (!validas.length)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Nenhuma proposta recebida ainda. Lance as propostas ou envie o link aos fornecedores em
        Propostas.
      </p>
    );

  const celula = (itemId: string, pid: string) => {
    const it = itens.find((i) => i.id === itemId)!;
    const p = props.find((x) => x.id === pid)!;
    const u = unitarioEqualizado(it, p, props);
    const q = p.precos.find((x) => x.item_id === itemId)?.quantidade ?? it.quantidade;
    return {
      u,
      total: u.valor === null ? null : u.valor * (u.equalizado ? it.quantidade : q),
      menor: menores[itemId] === pid,
      fora: curva.find((c) => c.itemId === itemId && c.propostaId === pid),
    };
  };

  const exportar = async (tipo: "pdf" | "xlsx") => {
    const ex = await import("@/lib/cotacoes-exportar");
    const dados = ex.dadosDoMapa(d, props, obras);
    const blob =
      tipo === "pdf" ? await ex.pdfMapa(dados, perfil.empresaNome) : await ex.excelMapa(dados);
    baixarArquivo(blob, `mapa-equalizacao-PC-${String(d.pedido.numero).padStart(4, "0")}.${tipo}`);
  };

  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap items-center justify-between gap-2 p-3">
        {temMat && temMo ? (
          <Pilulas
            label="Mostrar"
            opcoes={[
              { v: "todos" as const, l: "Tudo" },
              { v: "material" as const, l: "Material" },
              { v: "mao_de_obra" as const, l: "Mão de obra" },
            ]}
            valor={filtro}
            onChange={setFiltro}
          />
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className="obra-btn-claro text-sm"
            onClick={() => void exportar("pdf")}
          >
            <FileText className="h-4 w-4" aria-hidden /> PDF
          </button>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            onClick={() => void exportar("xlsx")}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden /> Excel
          </button>
        </div>
      </div>

      {/* computador: mapa completo (rolagem horizontal só dentro do box) */}
      <div className="obra-card hidden overflow-hidden p-0 md:block">
        <div className="max-h-[70vh] overflow-auto">
          <table
            className="border-separate border-spacing-0 text-sm"
            style={{ minWidth: 420 + validas.length * 220 }}
          >
            <thead className="sticky top-0 z-20 bg-obra-bege text-xs text-obra-grafite">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-30 border-b border-r border-obra-borda bg-obra-bege px-2 py-2 text-left"
                >
                  Item
                </th>
                <th scope="col" className="border-b border-obra-borda px-2 py-2 text-right">
                  Qtd.
                </th>
                <th scope="col" className="border-b border-obra-borda px-2 py-2 text-right">
                  Referência
                </th>
                {validas.map((p) => (
                  <th
                    key={p.id}
                    scope="col"
                    colSpan={2}
                    className="border-b border-l border-obra-borda px-2 py-2 text-center"
                  >
                    <span className="block font-extrabold">
                      {posicao.get(p.id) === 1 && (
                        <Trophy
                          className="mr-1 inline h-3.5 w-3.5 text-obra-dourado-texto"
                          aria-label="1º"
                        />
                      )}
                      {p.fornecedor}
                    </span>
                    <span className="font-normal text-obra-suave">unitário · total</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visiveis.map((i) => (
                <tr key={i.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-b border-r border-obra-borda bg-obra-card px-2 py-1.5 text-left font-normal"
                  >
                    <span className="block font-bold text-obra-grafite">{i.descricao}</span>
                    <span className="text-xs text-obra-suave">
                      {i.tipo_linha === "mao_de_obra" ? "Mão de obra · " : ""}
                      {obras.get(i.empreendimento_id) ?? ""}
                    </span>
                  </th>
                  <td className="border-b border-obra-borda px-2 text-right tabular-nums">
                    {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                  </td>
                  <td className="border-b border-obra-borda px-2 text-right tabular-nums">
                    {i.preco_referencia === null ? "—" : reais(i.preco_referencia)}
                  </td>
                  {validas.map((p) => {
                    const c = celula(i.id, p.id);
                    const fundo = c.menor
                      ? "bg-green-50 font-extrabold text-obra-ok"
                      : c.u.equalizado
                        ? "bg-obra-fundo italic text-obra-suave"
                        : "";
                    return [
                      <td
                        key={`${p.id}u`}
                        className={`border-b border-l border-obra-borda px-2 text-right tabular-nums ${fundo}`}
                      >
                        {c.u.valor === null ? "—" : reais(c.u.valor)}
                        {c.u.equalizado && (
                          <span title="Não cotou: completado para comparar"> *</span>
                        )}
                        {c.fora && (
                          <AlertTriangle
                            className="ml-1 inline h-3.5 w-3.5 text-obra-alerta"
                            aria-label={`Fora da curva: ${c.fora.desvio > 0 ? "+" : ""}${c.fora.desvio}% da média`}
                          />
                        )}
                      </td>,
                      <td
                        key={`${p.id}t`}
                        className={`border-b border-obra-borda px-2 text-right tabular-nums ${fundo}`}
                      >
                        {c.total === null ? "—" : reais(c.total)}
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot className="text-xs">
              {(
                [
                  ["Itens cotados", (t) => reais(t.materialCotado + t.maoDeObraCotada)],
                  ["Não cotados (equalizado)", (t) => (t.complemento ? reais(t.complemento) : "—")],
                  ["Frete FOB", (t) => (t.frete ? reais(t.frete) : "CIF")],
                  ["Impostos não inclusos", (t) => (t.impostos ? reais(t.impostos) : "inclusos")],
                  ["Desconto", (t) => (t.desconto ? `− ${reais(t.desconto)}` : "—")],
                  ["Ajuste de escopo", (t) => (t.ajustes ? reais(t.ajustes) : "—")],
                ] as [string, (t: ReturnType<typeof totaisDaProposta>) => string][]
              ).map(([rot, f]) => (
                <tr key={rot}>
                  <th
                    scope="row"
                    colSpan={3}
                    className="sticky left-0 border-t border-obra-borda bg-obra-card px-2 py-1 text-right font-bold text-obra-suave"
                  >
                    {rot}
                  </th>
                  {validas.map((p) => (
                    <td
                      key={p.id}
                      colSpan={2}
                      className="border-t border-l border-obra-borda px-2 text-right tabular-nums"
                    >
                      {f(totais.get(p.id)!)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="text-sm">
                <th
                  scope="row"
                  colSpan={3}
                  className="sticky left-0 bg-obra-grafite px-2 py-2 text-right font-extrabold text-white"
                >
                  Total equalizado
                </th>
                {validas.map((p) => (
                  <td
                    key={p.id}
                    colSpan={2}
                    className="border-l border-obra-borda bg-obra-grafite px-2 text-right font-extrabold text-white tabular-nums"
                  >
                    {posicao.get(p.id)}º · {reais(totais.get(p.id)!.totalEqualizado)}
                  </td>
                ))}
              </tr>
              <tr>
                <th
                  scope="row"
                  colSpan={3}
                  className="sticky left-0 bg-obra-card px-2 py-1 text-right font-bold text-obra-suave"
                >
                  Prazo · pagamento
                </th>
                {validas.map((p) => {
                  const a = alertaPrazo(p, itens, hoje);
                  return (
                    <td
                      key={p.id}
                      colSpan={2}
                      className="border-l border-obra-borda px-2 py-1 text-right"
                    >
                      {p.prazo_dias === null ? "—" : `${p.prazo_dias} d`}
                      {a && (
                        <AlertTriangle
                          className="ml-1 inline h-3.5 w-3.5 text-obra-nc"
                          aria-label="Entrega depois da data necessária"
                        />
                      )}
                      {p.condicao_pagamento ? ` · ${p.condicao_pagamento}` : ""}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* celular: um fornecedor por vez */}
      <div className="space-y-2 md:hidden">
        <div className="obra-card overflow-x-auto p-2">
          <Pilulas
            label="Fornecedor"
            opcoes={validas.map((p) => ({ v: p.id, l: `${posicao.get(p.id)}º ${p.fornecedor}` }))}
            valor={colMobile || validas[0]!.id}
            onChange={setColMobile}
          />
        </div>
        {(() => {
          const pid = colMobile || validas[0]!.id;
          const p = props.find((x) => x.id === pid)!;
          const t = totais.get(pid)!;
          const a = alertaPrazo(p, itens, hoje);
          return (
            <>
              <ul className="space-y-2">
                {visiveis.map((i) => {
                  const c = celula(i.id, pid);
                  return (
                    <li
                      key={i.id}
                      className={`obra-card p-3 ${c.menor ? "border-l-4 border-obra-ok" : ""}`}
                    >
                      <p className="flex items-start justify-between gap-2 text-sm">
                        <span className="min-w-0">
                          <span className="block font-bold text-obra-grafite">{i.descricao}</span>
                          <span className="text-xs text-obra-suave">
                            {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                            {i.preco_referencia !== null
                              ? ` · ref. ${reais(i.preco_referencia)}`
                              : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className={`block font-extrabold ${c.menor ? "text-obra-ok" : ""}`}>
                            {c.total === null ? "—" : reais(c.total)}
                          </span>
                          <span className="block text-xs text-obra-suave">
                            {c.u.valor === null ? "—" : `${reais(c.u.valor)}/${i.unidade || "un"}`}
                          </span>
                        </span>
                      </p>
                      <p className="mt-1 flex flex-wrap gap-2 text-xs">
                        {c.menor && <span className="font-bold text-obra-ok">Menor preço</span>}
                        {c.u.equalizado && (
                          <span className="italic text-obra-suave">Não cotou (equalizado)</span>
                        )}
                        {c.fora && (
                          <span className="font-bold text-obra-alerta">
                            Fora da curva ({c.fora.desvio > 0 ? "+" : ""}
                            {c.fora.desvio}%)
                          </span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
              <dl className="obra-card grid grid-cols-2 gap-x-3 gap-y-1 p-3 text-sm">
                <dt className="text-obra-suave">Itens cotados</dt>
                <dd className="text-right tabular-nums">
                  {reais(t.materialCotado + t.maoDeObraCotada)}
                </dd>
                {t.complemento > 0 && (
                  <>
                    <dt className="text-obra-suave">Não cotados (equalizado)</dt>
                    <dd className="text-right tabular-nums">{reais(t.complemento)}</dd>
                  </>
                )}
                <dt className="text-obra-suave">Frete</dt>
                <dd className="text-right tabular-nums">{t.frete ? reais(t.frete) : "CIF"}</dd>
                <dt className="text-obra-suave">Impostos</dt>
                <dd className="text-right tabular-nums">
                  {t.impostos ? reais(t.impostos) : "inclusos"}
                </dd>
                {t.desconto > 0 && (
                  <>
                    <dt className="text-obra-suave">Desconto</dt>
                    <dd className="text-right tabular-nums">− {reais(t.desconto)}</dd>
                  </>
                )}
                {t.ajustes !== 0 && (
                  <>
                    <dt className="text-obra-suave">Ajuste de escopo</dt>
                    <dd className="text-right tabular-nums">{reais(t.ajustes)}</dd>
                  </>
                )}
                <dt className="font-extrabold">Total equalizado</dt>
                <dd className="text-right font-extrabold tabular-nums">
                  {reais(t.totalEqualizado)}
                </dd>
                <dt className="text-obra-suave">Prazo · pagamento</dt>
                <dd className="text-right">
                  {p.prazo_dias === null ? "—" : `${p.prazo_dias} d`}
                  {p.condicao_pagamento ? ` · ${p.condicao_pagamento}` : ""}
                </dd>
              </dl>
              {a && (
                <p className="obra-alerta-erro text-sm">
                  Entrega prevista {a.entrega.split("-").reverse().join("/")}: depois da data
                  necessária de {a.atrasados.join(", ")}.
                </p>
              )}
            </>
          );
        })()}
      </div>

      <section className="obra-card space-y-2 p-4 text-sm">
        <h3 className="font-extrabold text-obra-grafite">Ranking</h3>
        <ol className="space-y-1">
          {rk.map((t, k) => (
            <li key={t.propostaId} className="flex justify-between gap-2">
              <span>
                {k + 1}º {props.find((p) => p.id === t.propostaId)?.fornecedor}
              </span>
              <span className="tabular-nums font-bold">{reais(t.totalEqualizado)}</span>
            </li>
          ))}
        </ol>
        {dif && (
          <p className="text-obra-suave">
            Diferença 1º × 2º: {reais(dif.valor)} ({dif.percentual.toLocaleString("pt-BR")}%)
          </p>
        )}
        {ref !== null && rk[0] && (
          <p className="text-obra-suave">
            Referência {reais(ref)} · economia do 1º:{" "}
            {(() => {
              const e = economia(rk[0].totalEqualizado, ref)!;
              return `${reais(e.valor)} (${e.percentual.toLocaleString("pt-BR")}%)`;
            })()}
          </p>
        )}
        {curva.length > 0 && (
          <p className="flex items-start gap-1 text-obra-alerta">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {curva.length}{" "}
            preço(s) mais de 30% fora da média do item: confira se a especificação foi entendida
            igual.
          </p>
        )}
        {validas.some((p) => alertaPrazo(p, itens, hoje)) && (
          <p className="flex items-start gap-1 text-obra-nc">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Há prazo de entrega
            depois da data necessária da requisição.
          </p>
        )}
      </section>

      {gestor && (status === "em_cotacao" || status === "em_equalizacao") && (
        <Concluir d={d} props={props} onMudou={onMudou} />
      )}
      {status === "aguardando_aprovacao" && d.equalizacao && (
        <Aprovar d={d} props={props} onMudou={onMudou} />
      )}
      {(status === "aprovado" || status === "emitido") && d.equalizacao && (
        <Emitir d={d} props={props} obras={obras} gestor={gestor} onMudou={onMudou} />
      )}
    </div>
  );
}

// ───────────── concluir ─────────────

function Concluir({
  d,
  props,
  onMudou,
}: {
  d: DetalhePedido;
  props: ReturnType<typeof propostaEq>[];
  onMudou: () => Promise<void>;
}) {
  const itens = d.itens;
  const [criterio, setCriterio] = useState<"global" | "por_item">("global");
  const [trocas, setTrocas] = useState<Vencedores>({});
  const [just, setJust] = useState("");
  const [excecao, setExcecao] = useState<MotivoExcecao | "">("");
  const [excJust, setExcJust] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [alcadas, setAlcadas] = useState({ comprador: 5000, engenheiro: 50000 });
  useEffect(() => {
    lerConfigSup()
      .then((c) =>
        setAlcadas({
          comprador: Number(c.alcada_comprador),
          engenheiro: Number(c.alcada_engenheiro),
        }),
      )
      .catch(() => undefined);
  }, []);
  const base = criterio === "global" ? menorGlobal(itens, props) : menorPorItem(itens, props);
  const vencedores: Vencedores = { ...base, ...trocas };
  const r = resultadoDaCompra(itens, props, vencedores);
  const ref = totalReferencia(itens);
  const eco = economia(r.total, ref);
  const falta = faltamPropostas(props);
  const pode = podeConcluir(
    props,
    excecao ? { motivo: excecao, justificativa: excJust } : undefined,
  );
  const justificar = precisaJustificar(itens, props, vencedores, criterio);
  const nivel: NivelAprovacao = nivelAprovacao(r.total, alcadas, pode.ok && pode.excecao);
  const validas = props.filter((p) => p.status === "recebida");

  const enviar = async () => {
    setErro("");
    if (!pode.ok) return setErro(pode.erro);
    if (r.semVencedor.length) return setErro("Há item sem nenhum fornecedor que cotou.");
    if (justificar && just.trim().length < 5)
      return setErro("Justifique por que não é o menor preço.");
    setOcupado(true);
    try {
      const n = await enviarEqualizacao({
        pedidoId: d.pedido.id,
        criterio,
        vencedores,
        valorTotal: r.total,
        valorReferencia: ref,
        justificativa: just.trim(),
        excecaoMotivo: pode.excecao ? excecao || null : null,
        excecaoJustificativa: pode.excecao ? excJust.trim() : "",
      });
      await onMudou();
      window.alert(`Enviado para aprovação: ${ROTULO_NIVEL[n as NivelAprovacao] ?? n}.`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Concluir equalização"
    >
      <h3 className="font-extrabold text-obra-grafite">Concluir equalização</h3>
      <Pilulas
        label="Critério"
        opcoes={[
          { v: "global" as const, l: "Menor preço global" },
          { v: "por_item" as const, l: "Menor preço por item" },
        ]}
        valor={criterio}
        onChange={(c) => {
          setCriterio(c);
          setTrocas({});
        }}
      />
      <ul className="divide-y divide-obra-borda text-sm">
        {itens.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">{i.descricao}</span>
            <select
              className="field"
              aria-label={`Vencedor de ${i.descricao}`}
              value={vencedores[i.id] ?? ""}
              onChange={(e) => setTrocas((t) => ({ ...t, [i.id]: e.target.value }))}
            >
              <option value="">—</option>
              {validas
                .filter((p) => cotou(p, i.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fornecedor} ·{" "}
                    {reais(p.precos.find((x) => x.item_id === i.id)!.valor_unitario!)}
                  </option>
                ))}
            </select>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-2 gap-1 rounded-2xl bg-obra-fundo p-3 text-sm">
        <dt>Total da compra</dt>
        <dd className="text-right font-extrabold tabular-nums">{reais(r.total)}</dd>
        {eco && (
          <>
            <dt>Economia vs referência</dt>
            <dd
              className={`text-right font-bold tabular-nums ${eco.valor >= 0 ? "text-obra-ok" : "text-obra-nc"}`}
            >
              {reais(eco.valor)} ({eco.percentual.toLocaleString("pt-BR")}%)
            </dd>
          </>
        )}
        <dt>Fornecedores</dt>
        <dd className="text-right">{r.porFornecedor.length}</dd>
        <dt>Quem aprova</dt>
        <dd className="text-right font-bold">{ROTULO_NIVEL[nivel]}</dd>
      </dl>
      {justificar && (
        <label className="block">
          <span className="obra-label">Justificativa (não é o menor preço)</span>
          <textarea
            className="obra-input min-h-16"
            value={just}
            onChange={(e) => setJust(e.target.value)}
          />
        </label>
      )}
      {falta > 0 && (
        <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm">
          <p className="font-extrabold text-obra-nc">
            Faltam {falta} {falta === 1 ? "proposta" : "propostas"} (mínimo de 3 válidas).
          </p>
          <p className="text-obra-grafite">
            Só com exceção justificada, que vai para aprovação do admin da empresa e fica no
            histórico:
          </p>
          <select
            className="field w-full"
            aria-label="Motivo da exceção"
            value={excecao}
            onChange={(e) => setExcecao(e.target.value as MotivoExcecao | "")}
          >
            <option value="">Sem exceção</option>
            {(Object.keys(ROTULO_EXCECAO) as MotivoExcecao[]).map((m) => (
              <option key={m} value={m}>
                {ROTULO_EXCECAO[m]}
              </option>
            ))}
          </select>
          {excecao && (
            <textarea
              className="obra-input min-h-16"
              placeholder="Justificativa escrita (ex.: único fabricante homologado do modelo)"
              aria-label="Justificativa da exceção"
              value={excJust}
              onChange={(e) => setExcJust(e.target.value)}
            />
          )}
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn min-h-12 w-full"
        disabled={ocupado || !pode.ok}
        title={!pode.ok ? pode.erro : undefined}
        onClick={() => void enviar()}
      >
        {pode.ok ? "Concluir e enviar para aprovação" : pode.erro}
      </button>
    </section>
  );
}

// ───────────── aprovar ─────────────

function Aprovar({
  d,
  props,
  onMudou,
}: {
  d: DetalhePedido;
  props: ReturnType<typeof propostaEq>[];
  onMudou: () => Promise<void>;
}) {
  const e = d.equalizacao!;
  const [comentario, setComentario] = useState("");
  const [erro, setErro] = useState("");
  const venc = e.vencedores as Record<string, string>;
  const nomes = [...new Set(Object.values(venc))].map(
    (pid) => props.find((p) => p.id === pid)?.fornecedor ?? "",
  );
  const decidir = async (aprovar: boolean) => {
    setErro("");
    try {
      await decidirEqualizacao(d.pedido.id, aprovar, comentario.trim());
      await onMudou();
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível.");
    }
  };
  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Aprovação"
    >
      <h3 className="font-extrabold text-obra-grafite">
        Aguardando aprovação: {ROTULO_NIVEL[e.nivel_aprovacao as NivelAprovacao]}
      </h3>
      <p className="text-sm">
        {e.criterio === "global" ? "Menor preço global" : "Menor preço por item"} ·{" "}
        {reais(Number(e.valor_total))} · {nomes.join(", ")}
      </p>
      {e.justificativa && <p className="text-sm">Justificativa: {e.justificativa}</p>}
      {e.excecao_motivo && (
        <p className="rounded-xl bg-red-50 p-2 text-sm text-obra-nc">
          Exceção aos 3 fornecedores ({ROTULO_EXCECAO[e.excecao_motivo as MotivoExcecao]}):{" "}
          {e.excecao_justificativa}
        </p>
      )}
      <textarea
        className="obra-input min-h-16"
        placeholder="Comentário (obrigatório para reprovar)"
        aria-label="Comentário"
        value={comentario}
        onChange={(x) => setComentario(x.target.value)}
      />
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-12 text-obra-nc"
          onClick={() => void decidir(false)}
        >
          Reprovar
        </button>
        <button type="button" className="obra-btn min-h-12" onClick={() => void decidir(true)}>
          <CheckCircle2 className="h-5 w-5" aria-hidden /> Aprovar
        </button>
      </div>
      <p className="text-xs text-obra-suave">
        O banco confere a sua alçada; sem alçada, aparece o aviso.
      </p>
    </section>
  );
}

// ───────────── emitir ─────────────

function Emitir({
  d,
  props,
  obras,
  gestor,
  onMudou,
}: {
  d: DetalhePedido;
  props: ReturnType<typeof propostaEq>[];
  obras: Map<string, string>;
  gestor: boolean;
  onMudou: () => Promise<void>;
}) {
  const perfil = usePerfil();
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const venc = d.equalizacao!.vencedores as Vencedores;
  const r = resultadoDaCompra(d.itens, props, venc);
  const temMat = d.itens.some((i) => i.tipo_linha === "material");
  const temMo = d.itens.some((i) => i.tipo_linha === "mao_de_obra");
  const baixarOc = async (ocId: string) => {
    const ex = await import("@/lib/cotacoes-exportar");
    const oc = d.ordens.find((o) => o.id === ocId)!;
    const blob = await ex.pdfOrdemCompra(oc, d, obras, perfil.empresaNome);
    baixarArquivo(blob, `${numeroOc(oc.numero)}.pdf`);
  };
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Ordem de compra e contrato">
      <h3 className="font-extrabold text-obra-grafite">
        {d.pedido.status === "aprovado" ? "Aprovada: gerar o pedido de compra" : "Pedido gerado"}
      </h3>
      {d.pedido.status === "aprovado" && gestor && (
        <>
          <p className="text-sm text-obra-suave">
            {temMat
              ? "Material: gera o pedido de compra (OC), um por fornecedor vencedor e obra, na aba Pedidos. "
              : ""}
            {temMo
              ? "Mão de obra: gera o contrato do empreiteiro em Custo › Contratos (em rascunho), com os valores equalizados."
              : ""}
          </p>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <button
            type="button"
            className="obra-btn min-h-12 w-full"
            disabled={ocupado}
            onClick={() => {
              setOcupado(true);
              setErro("");
              emitir(d.pedido.id, r.unitarios)
                .then(async (res) => {
                  // aviso aos solicitantes das requisições atendidas (não trava se falhar)
                  await Promise.all(
                    res.ordens.map((o) => avisoSilencioso(avisarPedido(o.id, "pedido_emitido"))),
                  );
                  await onMudou();
                })
                .catch((e: Error) => setErro(e.message))
                .finally(() => setOcupado(false));
            }}
          >
            Gerar {temMat ? "pedido de compra" : ""}
            {temMat && temMo ? " e " : ""}
            {temMo ? "contrato" : ""}
          </button>
        </>
      )}
      {d.ordens.length > 0 && (
        <ul className="divide-y divide-obra-borda text-sm">
          {d.ordens.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong>{numeroOc(o.numero)}</strong> ·{" "}
                {d.fornecedores.get(o.fornecedor_id)?.razao_social} ·{" "}
                {obras.get(o.empreendimento_id) ?? ""} · {reais(Number(o.valor_total))}
              </span>
              <span className="flex gap-2">
                <Link
                  to="/suprimentos/pedidos"
                  search={{ oc: o.id }}
                  className="obra-btn-claro flex min-h-11 items-center px-3 text-sm"
                >
                  Abrir pedido
                </Link>
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 text-sm"
                  onClick={() => void baixarOc(o.id)}
                >
                  <FileText className="h-4 w-4" aria-hidden /> PDF da OC
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {d.contratos.length > 0 && (
        <ul className="divide-y divide-obra-borda text-sm">
          {d.contratos.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                Contrato <strong>{c.numero}</strong> · {obras.get(c.empreendimento_id) ?? ""} ·{" "}
                {c.status}
              </span>
              <Link
                to="/orcamento/contratos/$id"
                params={{ id: c.id }}
                className="obra-link min-h-11 text-sm"
              >
                Abrir contrato
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
