import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Wallet,
} from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  apagarPagamento,
  atualizarPagamento,
  criarParcelas,
  enviarComprovante,
  linkDoComprovante,
  listarAProgramar,
  listarPagamentos,
  type AProgramar,
  type PagamentoLista,
} from "@/lib/pagamentos-store";
import {
  alertas,
  calendarioDoMes,
  fluxoDeCaixa,
  parcelasSugeridas,
  ROTULO_FORMA,
  ROTULO_SITUACAO_PAGAMENTO,
  situacaoDoPagamento,
  TOM_SITUACAO_PAGAMENTO,
  type Forma,
} from "@/lib/pagamentos";
import { centavos, reais } from "@/lib/moeda";
import {
  dataBr,
  dataCurta,
  fimDoMes,
  hojeLocal,
  inicioDoMes,
  rotuloMes,
  somarDias,
} from "@/lib/last-planner";
import { lerNumero } from "@/lib/importar-cronograma";

const FORMAS: Forma[] = ["pix", "boleto", "transferencia", "outro"];
const DIAS_PADRAO = 30; // decisão: 1 parcela em 30 dias depois da aprovação

type Visao = "lista" | "calendario" | "fluxo";

// Aba Pagamentos do módulo: programação das parcelas das medições aprovadas e das devoluções de
// retenção, com alertas, calendário e fluxo de caixa. Baixa manual (sem integração bancária).
export function ListaPagamentos({ emp }: { emp: Empreendimento }) {
  const hoje = hojeLocal();
  const [pagamentos, setPagamentos] = useState<PagamentoLista[] | null>(null);
  const [aProgramar, setAProgramar] = useState<AProgramar[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [visao, setVisao] = useState<Visao>("lista");
  const [programando, setProgramando] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    try {
      const p = await listarPagamentos(emp.id);
      setPagamentos(p);
      setAProgramar(await listarAProgramar(emp.id, p, hoje));
    } catch {
      setErro("Não foi possível carregar os pagamentos. Verifique a internet.");
    }
  }, [emp.id, hoje]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  if (erro && !pagamentos)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!pagamentos)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando pagamentos…
      </p>
    );

  const al = alertas(pagamentos, hoje);
  const ativos = pagamentos.filter((p) => p.status !== "cancelado");
  const aPagar = ativos
    .filter((p) => p.status === "programado")
    .reduce((s, p) => s + centavos(p.valor), 0n);
  const pagoNoMes = ativos
    .filter(
      (p) =>
        p.status === "pago" &&
        p.pago_em &&
        p.pago_em >= inicioDoMes(hoje) &&
        p.pago_em <= fimDoMes(hoje),
    )
    .reduce((s, p) => s + centavos(p.valor_pago ?? p.valor), 0n);

  return (
    <div className="space-y-4">
      {(al.atrasados > 0 || al.vencemLogo > 0) && (
        <section
          className="obra-card space-y-1 border-2 border-obra-nc p-3"
          aria-label="Alertas de vencimento"
          role="status"
        >
          <p className="flex items-center gap-2 font-extrabold text-obra-nc">
            <BellRing className="h-5 w-5" aria-hidden /> Atenção aos vencimentos
          </p>
          {al.atrasados > 0 && (
            <p className="text-sm font-bold text-obra-nc">
              {al.atrasados} {al.atrasados === 1 ? "parcela atrasada" : "parcelas atrasadas"}:{" "}
              {reais(al.valorAtrasado)}
            </p>
          )}
          {al.vencemLogo > 0 && (
            <p className="text-sm text-obra-grafite">
              {al.vencemLogo} {al.vencemLogo === 1 ? "vence" : "vencem"} nos próximos 3 dias:{" "}
              {reais(al.valorVencemLogo)}
            </p>
          )}
        </section>
      )}

      <dl className="obra-card grid grid-cols-3 gap-2 p-3 text-center">
        <Resumo rotulo="A pagar" valor={reais(aPagar)} />
        <Resumo
          rotulo="Atrasado"
          valor={reais(al.valorAtrasado)}
          destaque={al.valorAtrasado > 0n}
        />
        <Resumo rotulo={`Pago em ${rotuloMes(hoje)}`} valor={reais(pagoNoMes)} />
      </dl>

      {aProgramar.length > 0 && (
        <section className="space-y-2" aria-label="A programar">
          <h2 className="text-sm font-extrabold text-obra-grafite">A programar</h2>
          <ul className="space-y-2">
            {aProgramar.map((a) => {
              const chave = `${a.tipo}-${a.medicaoId ?? a.contratoId}`;
              return (
                <li key={chave} className="obra-card space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-extrabold text-obra-grafite">
                        {a.tipo === "medicao"
                          ? `Medição ${a.medicaoNumero}`
                          : "Devolução da retenção"}{" "}
                        · {a.contratoNumero}
                      </p>
                      <p className="text-sm text-obra-grafite">{a.empreiteiro}</p>
                      <p className="text-xs text-obra-suave">
                        {a.tipo === "medicao" ? "Líquido" : "Retido"} {reais(a.total)}
                        {a.programado > 0n && ` · já programado ${reais(a.programado)}`}
                      </p>
                    </div>
                    {programando !== chave && (
                      <button
                        type="button"
                        className="obra-btn text-sm"
                        onClick={() => setProgramando(chave)}
                      >
                        <CalendarClock className="h-4 w-4" aria-hidden /> Programar {reais(a.saldo)}
                      </button>
                    )}
                  </div>
                  {programando === chave && (
                    <Programar
                      a={a}
                      onCancelar={() => setProgramando(null)}
                      onSalvar={async (parcelas) => {
                        setErro("");
                        try {
                          await criarParcelas(emp.id, a, parcelas);
                          setProgramando(null);
                          setAviso("Parcelas programadas.");
                          await recarregar();
                        } catch (e) {
                          setErro(
                            e instanceof Error && /parcelas passam/i.test(e.message)
                              ? "As parcelas passam do valor a pagar."
                              : "Não foi possível programar.",
                          );
                        }
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && <p className="obra-aviso">{aviso}</p>}

      {pagamentos.length === 0 ? (
        <div className="obra-card space-y-2 px-6 py-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
            <Wallet className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">Nenhum pagamento programado</p>
          <p className="text-sm text-obra-suave">
            Quando uma medição é aprovada, ela aparece em “A programar”. As parcelas vencidas e as
            que vencem em até 3 dias ficam em destaque aqui.
          </p>
          <Link to="/orcamento" className="obra-link text-sm">
            Ver as medições
          </Link>
        </div>
      ) : (
        <>
          <div className="obra-card p-2">
            <Pilulas
              label="Visão dos pagamentos"
              opcoes={[
                { v: "lista" as const, l: "Lista" },
                { v: "calendario" as const, l: "Calendário" },
                { v: "fluxo" as const, l: "Fluxo de caixa" },
              ]}
              valor={visao}
              onChange={setVisao}
            />
          </div>
          {visao === "lista" && (
            <Lista pagamentos={pagamentos} hoje={hoje} onMudou={recarregar} onErro={setErro} />
          )}
          {visao === "calendario" && <Calendario pagamentos={pagamentos} hoje={hoje} />}
          {visao === "fluxo" && <Fluxo pagamentos={pagamentos} />}
        </>
      )}
    </div>
  );
}

function Resumo({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <div>
      <dt className="text-[11px] font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-sm font-extrabold break-words tabular-nums sm:text-base ${destaque ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function Programar({
  a,
  onCancelar,
  onSalvar,
}: {
  a: AProgramar;
  onCancelar: () => void;
  onSalvar: (
    p: { parcela: number; vencimento: string; valor: number; forma: Forma }[],
  ) => Promise<void>;
}) {
  const sugerir = (n: number) =>
    parcelasSugeridas(a.saldo, a.base, n, DIAS_PADRAO, a.proximaParcela).map((p) => ({
      parcela: p.parcela,
      vencimento: p.vencimento,
      valor: (Number(p.valor) / 100).toFixed(2).replace(".", ","),
      forma: "pix" as Forma,
    }));
  const [n, setN] = useState(1);
  const [linhas, setLinhas] = useState(() => sugerir(1));
  const [ocupado, setOcupado] = useState(false);
  const soma = linhas.reduce((s, l) => s + centavos((lerNumero(l.valor) ?? 0) as number), 0n);
  const sobra = a.saldo - soma;
  return (
    <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      <div className="flex items-end gap-2">
        <label className="block w-28">
          <span className="obra-label">Parcelas</span>
          <select
            className="field w-full"
            value={n}
            onChange={(e) => {
              const v = Number(e.target.value);
              setN(v);
              setLinhas(sugerir(v));
            }}
          >
            {[1, 2, 3, 4, 5, 6].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-2 text-xs text-obra-suave">
          Sugestão: 1ª em {DIAS_PADRAO} dias depois de {dataBr(a.base)}, as outras a cada 30 dias.
        </p>
      </div>
      <ul className="space-y-2">
        {linhas.map((l, k) => (
          <li
            key={l.parcela}
            className="grid grid-cols-2 gap-2 sm:grid-cols-[auto_1fr_1fr_1fr] sm:items-end"
          >
            <span className="col-span-2 text-xs font-bold text-obra-suave sm:col-span-1 sm:pb-3">
              Parcela {l.parcela}
            </span>
            <label className="block">
              <span className="obra-label">Vencimento</span>
              <input
                type="date"
                className="obra-input"
                value={l.vencimento}
                onChange={(e) =>
                  setLinhas(
                    linhas.map((x, i) => (i === k ? { ...x, vencimento: e.target.value } : x)),
                  )
                }
              />
            </label>
            <label className="block">
              <span className="obra-label">Valor (R$)</span>
              <input
                className="obra-input text-right tabular-nums"
                inputMode="decimal"
                value={l.valor}
                onChange={(e) =>
                  setLinhas(linhas.map((x, i) => (i === k ? { ...x, valor: e.target.value } : x)))
                }
              />
            </label>
            <label className="col-span-2 block sm:col-span-1">
              <span className="obra-label">Forma</span>
              <select
                className="field w-full"
                value={l.forma}
                onChange={(e) =>
                  setLinhas(
                    linhas.map((x, i) => (i === k ? { ...x, forma: e.target.value as Forma } : x)),
                  )
                }
              >
                {FORMAS.map((f) => (
                  <option key={f} value={f}>
                    {ROTULO_FORMA[f]}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <p className={`text-sm font-bold ${sobra < 0n ? "text-obra-nc" : "text-obra-grafite"}`}>
        Total {reais(soma)} de {reais(a.saldo)}
        {sobra > 0n && ` · ficam ${reais(sobra)} para programar depois`}
        {sobra < 0n && " · passa do valor a pagar"}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro text-sm" onClick={onCancelar}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn text-sm"
          disabled={
            ocupado || sobra < 0n || linhas.some((l) => !l.vencimento || !(lerNumero(l.valor)! > 0))
          }
          onClick={async () => {
            setOcupado(true);
            await onSalvar(
              linhas.map((l) => ({
                parcela: l.parcela,
                vencimento: l.vencimento,
                valor: Number(centavos(lerNumero(l.valor)!)) / 100,
                forma: l.forma,
              })),
            );
            setOcupado(false);
          }}
        >
          Programar
        </button>
      </div>
    </div>
  );
}

function Lista({
  pagamentos,
  hoje,
  onMudou,
  onErro,
}: {
  pagamentos: PagamentoLista[];
  hoje: string;
  onMudou: () => Promise<void>;
  onErro: (e: string) => void;
}) {
  const perfil = usePerfil();
  const [filtro, setFiltro] = useState<"abertos" | "pagos" | "todos">("abertos");
  const [pagando, setPagando] = useState<string | null>(null);
  const lista = pagamentos.filter((p) =>
    filtro === "todos"
      ? true
      : filtro === "pagos"
        ? p.status === "pago"
        : p.status === "programado",
  );
  const acao = async (fn: () => Promise<unknown>, falha: string) => {
    onErro("");
    try {
      await fn();
      await onMudou();
    } catch (e) {
      onErro(e instanceof Error && /estorn|admin|pag/i.test(e.message) ? e.message : falha);
    }
  };
  return (
    <section className="space-y-2" aria-label="Parcelas">
      <Pilulas
        label="Filtrar parcelas"
        opcoes={[
          { v: "abertos" as const, l: "A pagar" },
          { v: "pagos" as const, l: "Pagas" },
          { v: "todos" as const, l: "Todas" },
        ]}
        valor={filtro}
        onChange={setFiltro}
      />
      {lista.length === 0 ? (
        <p className="obra-card p-4 text-center text-sm text-obra-suave">
          Nenhuma parcela neste filtro.
        </p>
      ) : (
        <ul className="space-y-2">
          {lista.map((p) => {
            const sit = situacaoDoPagamento(p, hoje);
            return (
              <li
                key={p.id}
                className={`obra-card space-y-2 p-3 ${sit === "atrasado" ? "border-2 border-obra-nc" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-obra-grafite">
                        {dataBr(p.vencimento)}
                      </span>
                      <Etiqueta tom={TOM_SITUACAO_PAGAMENTO[sit]}>
                        {ROTULO_SITUACAO_PAGAMENTO[sit]}
                      </Etiqueta>
                    </p>
                    <p className="text-sm text-obra-grafite">
                      {p.empreiteiro} · {p.contratoNumero}
                    </p>
                    <p className="text-xs text-obra-suave">
                      {p.tipo === "retencao"
                        ? "Devolução da retenção"
                        : `Medição ${p.medicaoNumero}`}{" "}
                      · parcela {p.parcela} · {ROTULO_FORMA[p.forma as Forma]}
                      {p.status === "pago" && p.pago_em && ` · pago em ${dataBr(p.pago_em)}`}
                    </p>
                  </div>
                  <p className="shrink-0 text-right font-extrabold text-obra-grafite tabular-nums">
                    {reais(p.status === "pago" ? (p.valor_pago ?? p.valor) : p.valor)}
                  </p>
                </div>
                {p.status === "programado" && pagando !== p.id && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      className="obra-btn col-span-2 text-sm"
                      onClick={() => setPagando(p.id)}
                    >
                      Marcar como pago
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro text-sm"
                      onClick={() =>
                        window.confirm(
                          "Cancelar esta parcela? O valor volta para “A programar”.",
                        ) &&
                        void acao(
                          () => atualizarPagamento(p.id, { status: "cancelado" }),
                          "Não foi possível cancelar.",
                        )
                      }
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro text-sm text-obra-nc"
                      onClick={() =>
                        window.confirm("Apagar esta parcela programada?") &&
                        void acao(() => apagarPagamento(p.id), "Não foi possível apagar.")
                      }
                    >
                      Apagar
                    </button>
                  </div>
                )}
                {pagando === p.id && (
                  <MarcarPago
                    valor={Number(p.valor)}
                    onCancelar={() => setPagando(null)}
                    onConfirmar={(data, valor, arquivo) =>
                      void acao(async () => {
                        const comprovante = arquivo
                          ? await enviarComprovante({
                              empresaId: perfil.empresaId,
                              pagamento: p,
                              arquivo,
                            })
                          : null;
                        await atualizarPagamento(p.id, {
                          status: "pago",
                          pago_em: data,
                          valor_pago: valor,
                          ...(comprovante ? { comprovante_caminho: comprovante } : {}),
                        });
                        setPagando(null);
                      }, "Não foi possível registrar o pagamento.")
                    }
                  />
                )}
                {p.status === "pago" && (
                  <div className="flex flex-wrap gap-2">
                    {p.comprovante_caminho && (
                      <button
                        type="button"
                        className="obra-btn-claro text-sm"
                        onClick={async () => {
                          const url = await linkDoComprovante(p.comprovante_caminho!);
                          if (url) window.open(url, "_blank", "noreferrer");
                        }}
                      >
                        <Paperclip className="h-4 w-4" aria-hidden /> Comprovante
                      </button>
                    )}
                    {perfil.papel === "admin_empresa" && (
                      <button
                        type="button"
                        className="obra-btn-claro text-sm"
                        onClick={() =>
                          window.confirm(
                            "Estornar este pagamento? A parcela volta a ficar programada.",
                          ) &&
                          void acao(
                            () => atualizarPagamento(p.id, { status: "programado" }),
                            "Não foi possível estornar.",
                          )
                        }
                      >
                        Estornar
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function MarcarPago({
  valor,
  onCancelar,
  onConfirmar,
}: {
  valor: number;
  onCancelar: () => void;
  onConfirmar: (data: string, valor: number, arquivo: File | null) => void;
}) {
  const [data, setData] = useState(hojeLocal());
  const [v, setV] = useState(valor.toFixed(2).replace(".", ","));
  const [arquivo, setArquivo] = useState<File | null>(null);
  const n = lerNumero(v);
  return (
    <div className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Pago em</span>
          <input
            type="date"
            className="obra-input"
            value={data}
            max={hojeLocal()}
            onChange={(e) => setData(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="obra-label">Valor pago (R$)</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="decimal"
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
        </label>
      </div>
      <label className="obra-btn-claro w-full cursor-pointer text-sm">
        <Paperclip className="h-4 w-4" aria-hidden />{" "}
        {arquivo ? arquivo.name : "Anexar comprovante (opcional)"}
        <input
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro text-sm" onClick={onCancelar}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn text-sm"
          disabled={!data || n === null || Number.isNaN(n) || n < 0}
          onClick={() => onConfirmar(data, Math.round(n! * 100) / 100, arquivo)}
        >
          Confirmar pagamento
        </button>
      </div>
    </div>
  );
}

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function Calendario({ pagamentos, hoje }: { pagamentos: PagamentoLista[]; hoje: string }) {
  const [mes, setMes] = useState(inicioDoMes(hoje));
  const [dia, setDia] = useState<string | null>(null);
  const semanas = useMemo(() => calendarioDoMes(mes, pagamentos, hoje), [mes, pagamentos, hoje]);
  const doDia = dia
    ? pagamentos.filter((p) => p.vencimento === dia && p.status !== "cancelado")
    : [];
  return (
    <section className="obra-card space-y-3 p-3" aria-label="Calendário de vencimentos">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Mês anterior"
          onClick={() => {
            setMes(inicioDoMes(somarDias(mes, -1)));
            setDia(null);
          }}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <h3 className="font-extrabold text-obra-grafite">{rotuloMes(mes)}</h3>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Próximo mês"
          onClick={() => {
            setMes(somarDias(fimDoMes(mes), 1));
            setDia(null);
          }}
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-obra-suave">
        {DIAS_SEMANA.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {semanas.flat().map((d) => (
          <button
            key={d.data}
            type="button"
            disabled={!d.quantidade}
            aria-pressed={dia === d.data}
            aria-label={`${dataBr(d.data)}${d.quantidade ? `: ${d.quantidade} parcela(s), ${reais(d.total)}` : ""}`}
            onClick={() => setDia(dia === d.data ? null : d.data)}
            className={`flex min-h-12 flex-col items-center justify-start rounded-xl p-1 text-xs ${d.doMes ? "text-obra-grafite" : "text-obra-suave opacity-50"} ${d.data === hoje ? "ring-2 ring-obra-laranja" : ""} ${d.quantidade ? (d.atrasado ? "bg-obra-nc-fundo font-extrabold" : "bg-obra-bege font-extrabold") : ""} ${dia === d.data ? "outline outline-2 outline-obra-grafite" : ""}`}
          >
            <span>{Number(d.data.slice(8))}</span>
            {d.quantidade > 0 && (
              <span
                className={`mt-0.5 text-[9px] leading-tight ${d.atrasado ? "text-obra-nc" : "text-obra-laranja-texto"}`}
              >
                {(Number(d.total) / 100).toLocaleString("pt-BR", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                })}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="text-xs text-obra-suave">
        Dias com vencimento em destaque (vermelho = atrasado). Toque para ver as parcelas.
      </p>
      {dia && (
        <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
          {doDia.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 p-2 text-sm">
              <span className="min-w-0">
                <span className="block font-bold text-obra-grafite">{p.empreiteiro}</span>
                <span className="block text-xs text-obra-suave">
                  {p.contratoNumero} ·{" "}
                  {p.tipo === "retencao" ? "retenção" : `medição ${p.medicaoNumero}`} ·{" "}
                  {ROTULO_SITUACAO_PAGAMENTO[situacaoDoPagamento(p, hoje)]}
                </span>
              </span>
              <span className="shrink-0 font-extrabold tabular-nums">{reais(p.valor)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Fluxo({ pagamentos }: { pagamentos: PagamentoLista[] }) {
  const [por, setPor] = useState<"semana" | "mes">("mes");
  const periodos = useMemo(() => fluxoDeCaixa(pagamentos, por), [pagamentos, por]);
  const max = periodos.reduce(
    (m, p) => (p.previsto > m ? p.previsto : p.realizado > m ? p.realizado : m),
    1n,
  );
  const largura = (v: bigint) => `${Math.max(0, Math.min(100, (Number(v) / Number(max)) * 100))}%`;
  return (
    <section className="obra-card space-y-3 p-3" aria-label="Fluxo de caixa">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Pilulas
          label="Agrupar por"
          opcoes={[
            { v: "mes" as const, l: "Por mês" },
            { v: "semana" as const, l: "Por semana" },
          ]}
          valor={por}
          onChange={setPor}
        />
        <ul className="flex gap-3 text-xs text-obra-grafite" aria-label="Legenda">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-full bg-obra-neutro" aria-hidden /> Previsto
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-full bg-obra-laranja-forte" aria-hidden /> Realizado
          </li>
        </ul>
      </div>
      <ul className="space-y-3">
        {periodos.map((p) => (
          <li key={p.inicio} className="space-y-1">
            <p className="flex justify-between gap-2 text-sm">
              <span className="font-bold text-obra-grafite">
                {por === "mes"
                  ? rotuloMes(p.inicio)
                  : `${dataCurta(p.inicio)} a ${dataCurta(p.fim)}`}
              </span>
              <span className="text-xs text-obra-suave">
                acumulado {reais(p.realizadoAcumulado)} de {reais(p.previstoAcumulado)}
              </span>
            </p>
            {[
              { v: p.previsto, cor: "bg-obra-neutro", r: "Previsto" },
              { v: p.realizado, cor: "bg-obra-laranja-forte", r: "Realizado" },
            ].map((b) => (
              <div
                key={b.r}
                className="flex items-center gap-2"
                role="img"
                aria-label={`${b.r}: ${reais(b.v)}`}
              >
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-obra-fundo">
                  <div className={`h-full rounded-full ${b.cor}`} style={{ width: largura(b.v) }} />
                </div>
                <span className="w-28 text-right text-xs font-bold text-obra-grafite tabular-nums">
                  {reais(b.v)}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {periodos.length === 0 && (
        <p className="text-sm text-obra-suave">Sem parcelas para o fluxo de caixa.</p>
      )}
      <p className="flex items-start gap-1.5 text-xs text-obra-suave">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Previsto pelo
        vencimento das parcelas programadas; realizado pela data em que foram pagas.
      </p>
    </section>
  );
}
