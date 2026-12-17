import { EfetivoNaMedicao } from "@/components/EfetivoNaMedicao";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  cobrancasDoContrato,
  descontarCobranca,
  removerCobrancaDaMedicao,
  type CobrancaDoContrato,
} from "@/lib/assistencia-store";
import { numeroAt } from "@/lib/assistencia";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Paperclip,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import {
  apagarAnexo,
  apagarMedicao,
  atualizarMedicao,
  enviarAnexo,
  fvsDasTarefas,
  lerMedicao,
  linksDosAnexos,
  mudarStatusMedicao,
  salvarItemMedicao,
  salvarItensMedicao,
} from "@/lib/medicoes-store";
import {
  linhasDoBoletim,
  podeAprovar,
  problemasParaEnviar,
  ROTULO_STATUS_MEDICAO,
  sugestaoPeloPlanner,
  TOM_STATUS_MEDICAO,
  totaisDoBoletim,
  type Anexo,
  type ItemMedicao,
  type Medicao,
  type StatusMedicao,
} from "@/lib/medicoes";
import type { Contrato, ItemContrato } from "@/lib/contratos";
import { lerOrcamento } from "@/lib/orcamento-store";
import { calcularOrcamento, type No } from "@/lib/orcamento";
import { carregarPlanejamento } from "@/lib/last-planner-store";
import type { Avanco, Tarefa } from "@/lib/last-planner";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { lerNumero } from "@/lib/importar-cronograma";
import { numeroFvs } from "@/lib/fvs-db";
import { centavos, percentual, quantidade, reais } from "@/lib/moeda";
import { baixarArquivo } from "@/lib/pdf";

export const Route = createFileRoute("/orcamento/medicoes/$id")({
  head: () => ({ meta: [{ title: "Boletim de medição — CheckObra" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="As medições são acessadas pelo admin da empresa ou por um engenheiro.">
          <Boletim key={id} id={id} />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

interface Dados {
  medicao: Medicao;
  contrato: Contrato;
  empreiteiro: string;
  itensContrato: ItemContrato[];
  medicoes: Awaited<ReturnType<typeof lerMedicao>> extends infer R
    ? R extends { medicoes: infer M }
      ? M
      : never
    : never;
  anexos: Anexo[];
  itensAtual: ItemMedicao[];
  nos: Map<string, No>;
  tarefas: Tarefa[];
  avancos: Avanco[];
}

const numeroBr = (v: string) => {
  const n = lerNumero(v);
  return n === null || Number.isNaN(n) ? null : n;
};

function Boletim({ id }: { id: string }) {
  const navigate = useNavigate();
  const perfil = usePerfil();
  const { lista: empreendimentos } = useEmpreendimentos();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [carregado, setCarregado] = useState(false);
  const [rejeitando, setRejeitando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [fvs, setFvs] = useState<{ id: string; numero: number; tarefa_id: string }[]>([]);

  const recarregar = useCallback(async () => {
    try {
      const r = await lerMedicao(id);
      if (!r) {
        setErro("Medição não encontrada.");
        return;
      }
      const [o, plan] = await Promise.all([
        lerOrcamento(r.contrato.orcamento_id),
        carregarPlanejamento(r.medicao.empreendimento_id).catch(() => ({
          tarefas: [],
          avancos: [],
          restricoes: [],
        })),
      ]);
      const nos = o
        ? calcularOrcamento(o.itens, Number(o.orcamento.bdi_percentual)).porId
        : new Map();
      const itensAtual = r.medicoes.find((m) => m.id === id)?.itens ?? [];
      setDados({ ...r, itensAtual, nos, tarefas: plan.tarefas, avancos: plan.avancos });
      setLinks(await linksDosAnexos(r.anexos.map((a) => a.caminho)));
    } catch {
      setErro("Não foi possível carregar a medição. Verifique a internet.");
    } finally {
      setCarregado(true);
    }
  }, [id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  // tarefas do Last Planner da mesma atividade de cada item, e as FVS concluídas no período
  const tarefasDoItem = useCallback(
    (orcamentoItemId: string) => {
      const cod = dados?.nos.get(orcamentoItemId)?.item.codigo_sequencia;
      return cod ? (dados?.tarefas ?? []).filter((t) => t.codigo_sequencia === cod) : [];
    },
    [dados],
  );
  useEffect(() => {
    if (!dados) return;
    const ids = [
      ...new Set(
        dados.itensContrato.flatMap((ci) => tarefasDoItem(ci.orcamento_item_id).map((t) => t.id)),
      ),
    ];
    fvsDasTarefas(ids, { inicio: dados.medicao.periodo_inicio, fim: dados.medicao.periodo_fim })
      .then(setFvs)
      .catch(() => setFvs([]));
  }, [dados, tarefasDoItem]);

  const calc = useMemo(() => {
    if (!dados) return null;
    const linhas = linhasDoBoletim(
      dados.itensContrato,
      dados.medicoes,
      dados.medicao,
      dados.itensAtual,
    );
    const totais = totaisDoBoletim(
      linhas,
      dados.contrato.retencao_percentual,
      dados.medicao.descontos,
    );
    return { linhas, totais, problemas: problemasParaEnviar(linhas) };
  }, [dados]);

  const executar = async (rotulo: string, fn: () => Promise<void>, falha: string) => {
    setOcupado(rotulo);
    setErro("");
    setAviso("");
    try {
      await fn();
    } catch (e) {
      setErro(
        e instanceof Error &&
          /medição|justificativa|aprova|motivo|quantidade|rascunho/i.test(e.message)
          ? e.message
          : falha,
      );
    } finally {
      setOcupado("");
    }
  };

  if (!carregado) return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  if (!dados || !calc)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro || "Medição não encontrada."}
      </p>
    );

  const m = dados.medicao;
  const status = m.status as StatusMedicao;
  const rascunho = status === "rascunho";
  const aprovador = podeAprovar(m, { id: perfil.id, papel: perfil.papel });
  const podePuxar =
    status === "enviada" && (m.enviada_por === perfil.id || perfil.papel === "admin_empresa");
  const emp = empreendimentos?.find((e) => e.id === m.empreendimento_id);
  const periodo = { inicio: m.periodo_inicio, fim: m.periodo_fim };
  const sugestoes = new Map(
    calc.linhas.map((l) => [
      l.contratoItemId,
      sugestaoPeloPlanner(
        Number(l.contratado) / 1e7,
        tarefasDoItem(l.orcamentoItemId),
        dados.avancos,
        periodo,
        hojeLocal(),
      ),
    ]),
  );
  const comSugestao = calc.linhas.filter((l) => (sugestoes.get(l.contratoItemId) ?? null) !== null);

  const atualizarItem = (novo: ItemMedicao) =>
    setDados((d) => {
      if (!d) return d;
      const itensAtual = [
        ...d.itensAtual.filter((x) => x.contrato_item_id !== novo.contrato_item_id),
        novo,
      ];
      return {
        ...d,
        itensAtual,
        medicoes: d.medicoes.map((x) => (x.id === d.medicao.id ? { ...x, itens: itensAtual } : x)),
      };
    });

  const pdf = () =>
    executar(
      "Gerando PDF…",
      async () => {
        const { gerarPdfBoletim, nomeArquivoBoletim } = await import("@/lib/medicoes-pdf");
        const blob = await gerarPdfBoletim({
          empresa: perfil.empresaNome,
          empreendimento: emp?.nome ?? "",
          contrato: {
            numero: dados.contrato.numero,
            objeto: dados.contrato.objeto,
            retencao: Number(dados.contrato.retencao_percentual),
          },
          empreiteiro: dados.empreiteiro,
          medicao: m,
          linhas: calc.linhas
            .filter((l) => l.periodo > 0n || l.anterior > 0n)
            .map((l) => {
              const n = dados.nos.get(l.orcamentoItemId);
              return {
                ...l,
                numero: n?.numero ?? "",
                descricao: n?.item.descricao ?? "",
                unidade: n?.item.unidade ?? "",
              };
            }),
          totais: calc.totais,
          emissao: hojeLocal(),
        });
        baixarArquivo(blob, nomeArquivoBoletim(dados.contrato.numero, m.numero));
      },
      "Não foi possível gerar o PDF.",
    );

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold text-obra-grafite">Medição {m.numero}</span>
              <Etiqueta tom={TOM_STATUS_MEDICAO[status]}>{ROTULO_STATUS_MEDICAO[status]}</Etiqueta>
            </p>
            <p className="font-bold text-obra-grafite">
              {dados.contrato.numero} · {dados.empreiteiro}
            </p>
            <p className="text-sm text-obra-suave">{dados.contrato.objeto}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-obra-suave">Valor líquido</p>
            <p className="text-xl font-extrabold text-obra-grafite tabular-nums">
              {reais(calc.totais.liquido)}
            </p>
          </div>
        </div>

        {rascunho ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <CampoData
              rotulo="Início do período"
              valor={m.periodo_inicio}
              onSalvar={(v) =>
                executar(
                  "Salvando…",
                  async () =>
                    setDados({
                      ...dados,
                      medicao: await atualizarMedicao(m.id, { periodo_inicio: v }),
                    }),
                  "Não foi possível salvar o período.",
                )
              }
            />
            <CampoData
              rotulo="Fim do período"
              valor={m.periodo_fim}
              onSalvar={(v) =>
                executar(
                  "Salvando…",
                  async () =>
                    setDados({
                      ...dados,
                      medicao: await atualizarMedicao(m.id, { periodo_fim: v }),
                    }),
                  "Não foi possível salvar o período.",
                )
              }
            />
          </div>
        ) : (
          <p className="text-sm text-obra-grafite">
            Período {dataBr(m.periodo_inicio)} a {dataBr(m.periodo_fim)}
            {m.enviada_em && ` · enviada em ${dataBr(m.enviada_em.slice(0, 10))}`}
            {m.aprovada_em && ` · aprovada em ${dataBr(m.aprovada_em.slice(0, 10))}`}
          </p>
        )}
        {status === "rejeitada" && m.motivo_rejeicao && (
          <p className="obra-alerta-erro">Rejeitada: {m.motivo_rejeicao}</p>
        )}

        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <Info rotulo="Bruto do período" valor={reais(calc.totais.bruto)} />
          <Info
            rotulo={`Retenção (${percentual(Number(dados.contrato.retencao_percentual))})`}
            valor={reais(calc.totais.retencao)}
          />
          <Info rotulo="Descontos" valor={reais(calc.totais.descontos)} />
          <Info
            rotulo="Medido acumulado"
            valor={reais(calc.totais.acumulado)}
            detalhe={`${percentual(calc.totais.fisicoFinanceiro, 1)} de ${reais(calc.totais.contratado)}`}
          />
        </dl>

        {rascunho && (
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            <CampoTexto
              rotulo="Descontos (R$)"
              valor={String(m.descontos).replace(".", ",")}
              decimal
              onSalvar={(v) => {
                const n = numeroBr(v);
                if (n === null || n < 0) return setErro("Desconto inválido.");
                void executar(
                  "Salvando…",
                  async () =>
                    setDados({
                      ...dados,
                      medicao: await atualizarMedicao(m.id, {
                        descontos: Math.round(n * 100) / 100,
                      }),
                    }),
                  "Não foi possível salvar.",
                );
              }}
            />
            <CampoTexto
              rotulo="Motivo dos descontos"
              valor={m.descricao_descontos}
              onSalvar={(v) =>
                void executar(
                  "Salvando…",
                  async () =>
                    setDados({
                      ...dados,
                      medicao: await atualizarMedicao(m.id, { descricao_descontos: v }),
                    }),
                  "Não foi possível salvar.",
                )
              }
            />
          </div>
        )}

        <CobrancasAt
          contratoId={m.contrato_id}
          medicaoId={m.id}
          rascunho={rascunho}
          onMudou={recarregar}
        />

        <div className="flex flex-wrap gap-2">
          {rascunho && (
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!!ocupado || calc.problemas.length > 0}
              onClick={() =>
                void executar(
                  "Enviando…",
                  async () => {
                    setDados({ ...dados, medicao: await mudarStatusMedicao(m.id, "enviada") });
                    setAviso("Medição enviada para aprovação.");
                  },
                  "Não foi possível enviar.",
                )
              }
            >
              <Send className="h-4 w-4" aria-hidden /> Enviar para aprovação
            </button>
          )}
          {aprovador && (
            <>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!!ocupado}
                onClick={() => {
                  if (
                    !window.confirm(
                      `Aprovar a medição ${m.numero}? Líquido ${reais(calc.totais.liquido)}. Depois de aprovada ela fica só leitura.`,
                    )
                  )
                    return;
                  void executar(
                    "Aprovando…",
                    async () => {
                      setDados({ ...dados, medicao: await mudarStatusMedicao(m.id, "aprovada") });
                      setAviso("Medição aprovada.");
                    },
                    "Não foi possível aprovar.",
                  );
                }}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Aprovar
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setRejeitando(true)}
              >
                <XCircle className="h-4 w-4" aria-hidden /> Rejeitar
              </button>
            </>
          )}
          {status === "enviada" && !aprovador && (
            <p className="text-sm text-obra-suave">
              Aguardando aprovação do admin da empresa ou de outro engenheiro.
            </p>
          )}
          {(podePuxar || status === "rejeitada") && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              disabled={!!ocupado}
              onClick={() =>
                void executar(
                  "Voltando…",
                  async () =>
                    setDados({ ...dados, medicao: await mudarStatusMedicao(m.id, "rascunho") }),
                  "Não foi possível voltar para rascunho.",
                )
              }
            >
              <Undo2 className="h-4 w-4" aria-hidden /> Voltar para rascunho
            </button>
          )}
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={!!ocupado}
            onClick={() => void pdf()}
          >
            <FileText className="h-4 w-4" aria-hidden /> PDF do boletim
          </button>
          {rascunho && (
            <button
              type="button"
              className="obra-btn-claro text-sm text-obra-nc"
              onClick={() => {
                if (!window.confirm(`Apagar a medição ${m.numero} (rascunho)?`)) return;
                void executar(
                  "Apagando…",
                  async () => {
                    await apagarMedicao(m.id);
                    void navigate({ to: "/orcamento" });
                  },
                  "Não foi possível apagar.",
                );
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Apagar
            </button>
          )}
        </div>
        {rejeitando && (
          <div
            role="alertdialog"
            aria-label="Rejeitar medição"
            className="space-y-2 rounded-2xl bg-obra-bege p-3"
          >
            <label className="block">
              <span className="obra-label">Motivo da rejeição *</span>
              <input
                className="obra-input"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: quantidade do item 1.2 acima do executado"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setRejeitando(false)}
              >
                Voltar
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!motivo.trim()}
                onClick={() =>
                  void executar(
                    "Rejeitando…",
                    async () => {
                      setDados({
                        ...dados,
                        medicao: await mudarStatusMedicao(m.id, "rejeitada", motivo.trim()),
                      });
                      setRejeitando(false);
                    },
                    "Não foi possível rejeitar.",
                  )
                }
              >
                Rejeitar
              </button>
            </div>
          </div>
        )}
        {rascunho && calc.problemas.length > 0 && (
          <ul className="space-y-0.5 text-sm font-bold text-obra-nc">
            {calc.problemas.map((p) => (
              <li key={p} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {p}
              </li>
            ))}
          </ul>
        )}
        {ocupado && (
          <p role="status" className="obra-aviso">
            {ocupado}
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {aviso && <p className="obra-aviso">{aviso}</p>}
      </section>

      <EfetivoNaMedicao
        empreendimentoId={m.empreendimento_id}
        empreiteiroId={dados.contrato.empreiteiro_id}
        empreiteiro={dados.empreiteiro}
        inicio={m.periodo_inicio}
        fim={m.periodo_fim}
      />

      <section className="space-y-2" aria-label="Itens do boletim">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-obra-grafite">Itens ({calc.linhas.length})</h2>
          {rascunho && comSugestao.length > 0 && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              disabled={!!ocupado}
              onClick={() =>
                void executar(
                  "Aplicando sugestões…",
                  async () => {
                    const novos = await salvarItensMedicao(
                      m.id,
                      comSugestao.map((l) => ({
                        contrato_item_id: l.contratoItemId,
                        quantidade: sugestoes.get(l.contratoItemId)!,
                        quantidade_sugerida: sugestoes.get(l.contratoItemId)!,
                      })),
                    );
                    novos.forEach(atualizarItem);
                  },
                  "Não foi possível aplicar as sugestões.",
                )
              }
            >
              <Sparkles className="h-4 w-4" aria-hidden /> Usar as sugestões do Last Planner
            </button>
          )}
        </div>
        <ul className="space-y-2">
          {calc.linhas.map((l) => {
            const n = dados.nos.get(l.orcamentoItemId);
            const sug = sugestoes.get(l.contratoItemId) ?? null;
            const tarefas = tarefasDoItem(l.orcamentoItemId);
            const fvsItem = fvs.filter((f) => tarefas.some((t) => t.id === f.tarefa_id));
            const un = n?.item.unidade ?? "";
            return (
              <li
                key={l.contratoItemId}
                className={`obra-card space-y-2 p-3 ${l.acima ? "border-2 border-obra-nc" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-obra-suave">
                      {n?.numero}{" "}
                      {n?.item.codigo && <span className="font-mono">{n.item.codigo}</span>}
                    </p>
                    <p className="text-sm font-bold text-obra-grafite">
                      {n?.item.descricao ?? "Item do contrato"}
                    </p>
                  </div>
                  <p className="shrink-0 text-right">
                    <span className="block text-base font-extrabold text-obra-grafite tabular-nums">
                      {reais(l.valorPeriodo)}
                    </span>
                    <span className="block text-[11px] text-obra-suave">
                      {reais(l.preco)} / {un}
                    </span>
                  </p>
                </div>
                <dl className="grid grid-cols-4 gap-1 text-center text-xs">
                  <Mini rotulo="Contratado" valor={quantidade(Number(l.contratado) / 1e7, 4)} />
                  <Mini rotulo="Anterior" valor={quantidade(Number(l.anterior) / 1e7, 4)} />
                  <Mini rotulo="Acumulado" valor={quantidade(Number(l.acumulado) / 1e7, 4)} />
                  <Mini
                    rotulo="Saldo"
                    valor={quantidade(Number(l.saldo) / 1e7, 4)}
                    destaque={l.acima}
                  />
                </dl>
                <div className="flex items-center gap-2">
                  <div
                    className="h-2 flex-1 overflow-hidden rounded-full bg-obra-fundo"
                    role="img"
                    aria-label={`${percentual(l.fisico, 1)} executado`}
                  >
                    <div
                      className={`h-full rounded-full ${l.acima ? "bg-obra-nc" : "bg-obra-destaque-forte"}`}
                      style={{ width: `${Math.min(100, l.fisico)}%` }}
                    />
                  </div>
                  <span className="w-14 text-right text-xs font-bold">
                    {percentual(l.fisico, 1)}
                  </span>
                </div>
                {rascunho ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-36">
                      <CampoTexto
                        rotulo={`Medido no período (${un})`}
                        valor={
                          l.periodo === 0n
                            ? ""
                            : quantidade(Number(l.periodo) / 1e7).replace(/\./g, "")
                        }
                        decimal
                        onSalvar={(v) => {
                          const q = v.trim() ? numeroBr(v) : 0;
                          if (q === null || q < 0) return setErro("Quantidade inválida.");
                          void executar(
                            "Salvando…",
                            async () =>
                              atualizarItem(
                                await salvarItemMedicao(m.id, l.contratoItemId, {
                                  quantidade: Math.round(q * 1e7) / 1e7,
                                  quantidade_sugerida: sug,
                                }),
                              ),
                            "Não foi possível salvar.",
                          );
                        }}
                      />
                    </div>
                    {sug !== null && (
                      <button
                        type="button"
                        className="obra-btn-claro text-sm"
                        onClick={() =>
                          void executar(
                            "Salvando…",
                            async () =>
                              atualizarItem(
                                await salvarItemMedicao(m.id, l.contratoItemId, {
                                  quantidade: sug,
                                  quantidade_sugerida: sug,
                                }),
                              ),
                            "Não foi possível salvar.",
                          )
                        }
                      >
                        <Sparkles className="h-4 w-4" aria-hidden /> Sugestão: {quantidade(sug, 4)}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-sm">
                    Medido no período:{" "}
                    <strong>
                      {quantidade(Number(l.periodo) / 1e7, 4)} {un}
                    </strong>
                    {l.item?.quantidade_sugerida !== null &&
                      l.item?.quantidade_sugerida !== undefined &&
                      ` · sugerido pelo Last Planner ${quantidade(Number(l.item.quantidade_sugerida), 4)}`}
                  </p>
                )}
                {(tarefas.length > 0 || fvsItem.length > 0) && (
                  <p className="text-xs text-obra-suave">
                    {tarefas.length} {tarefas.length === 1 ? "tarefa" : "tarefas"} no Last Planner
                    {" · "}
                    {fvsItem.length
                      ? `FVS concluídas no período: ${fvsItem.map((f) => numeroFvs(f.numero)).join(", ")}`
                      : "nenhuma FVS concluída no período"}
                  </p>
                )}
                {l.acima &&
                  (rascunho || l.item?.justificativa) &&
                  (rascunho ? (
                    <CampoTexto
                      rotulo="Justificativa (acima do contratado) *"
                      valor={l.item?.justificativa ?? ""}
                      onSalvar={(v) =>
                        void executar(
                          "Salvando…",
                          async () =>
                            atualizarItem(
                              await salvarItemMedicao(m.id, l.contratoItemId, {
                                quantidade: Number(l.periodo) / 1e7,
                                justificativa: v,
                              }),
                            ),
                          "Não foi possível salvar.",
                        )
                      }
                    />
                  ) : (
                    <p className="text-xs font-bold text-obra-nc">
                      Acima do contratado: {l.item?.justificativa}
                    </p>
                  ))}
              </li>
            );
          })}
        </ul>
      </section>

      <Anexos
        anexos={dados.anexos}
        links={links}
        editavel={status !== "aprovada"}
        onEnviar={(arquivos) =>
          executar(
            "Enviando anexos…",
            async () => {
              for (const f of arquivos)
                await enviarAnexo({
                  empresaId: perfil.empresaId,
                  empreendimentoId: m.empreendimento_id,
                  medicaoId: m.id,
                  medicaoItemId: null,
                  arquivo: f,
                });
              await recarregar();
            },
            "Não foi possível enviar o anexo.",
          )
        }
        onApagar={(a) =>
          executar(
            "Apagando…",
            async () => {
              await apagarAnexo(a);
              setDados({ ...dados, anexos: dados.anexos.filter((x) => x.id !== a.id) });
            },
            "Não foi possível apagar o anexo.",
          )
        }
      />

      <p className="text-center text-xs text-obra-suave">
        <Link
          to="/orcamento/contratos/$id"
          params={{ id: dados.contrato.id }}
          className="obra-link"
        >
          Ver o contrato {dados.contrato.numero}
        </Link>
      </p>
    </div>
  );
}

function Info({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-2xl bg-obra-fundo p-2">
      <dt className="text-xs font-bold text-obra-suave">{rotulo}</dt>
      <dd className="font-extrabold break-words text-obra-grafite tabular-nums">{valor}</dd>
      {detalhe && <dd className="text-xs text-obra-suave">{detalhe}</dd>}
    </div>
  );
}

function Mini({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="rounded-xl bg-obra-fundo p-1.5">
      <dt className="text-[10px] font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`font-extrabold tabular-nums ${destaque ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function CampoTexto({
  rotulo,
  valor,
  onSalvar,
  decimal,
}: {
  rotulo: string;
  valor: string;
  onSalvar: (v: string) => void;
  decimal?: boolean;
}) {
  const [t, setT] = useState(valor);
  useEffect(() => setT(valor), [valor]);
  return (
    <label className="block">
      <span className="obra-label">{rotulo}</span>
      <input
        className={`obra-input ${decimal ? "text-right tabular-nums" : ""}`}
        inputMode={decimal ? "decimal" : undefined}
        value={t}
        onChange={(e) => setT(e.target.value)}
        onBlur={() => t !== valor && onSalvar(t)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

function CampoData({
  rotulo,
  valor,
  onSalvar,
}: {
  rotulo: string;
  valor: string;
  onSalvar: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="obra-label">{rotulo}</span>
      <input
        type="date"
        className="obra-input"
        value={valor}
        onChange={(e) => e.target.value && onSalvar(e.target.value)}
      />
    </label>
  );
}

function Anexos({
  anexos,
  links,
  editavel,
  onEnviar,
  onApagar,
}: {
  anexos: Anexo[];
  links: Record<string, string>;
  editavel: boolean;
  onEnviar: (f: File[]) => void;
  onApagar: (a: Anexo) => void;
}) {
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Fotos e anexos">
      <h2 className="font-extrabold text-obra-grafite">Fotos e anexos ({anexos.length})</h2>
      {editavel && (
        <div className="grid grid-cols-2 gap-2">
          <label className="obra-btn-claro cursor-pointer text-sm">
            <Camera className="h-5 w-5" aria-hidden /> Câmera
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                onEnviar([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          <label className="obra-btn-claro cursor-pointer text-sm">
            <Paperclip className="h-5 w-5" aria-hidden /> Fotos ou PDF
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="sr-only"
              onChange={(e) => {
                onEnviar([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}
      {anexos.length === 0 ? (
        <p className="text-sm text-obra-suave">
          Nenhum anexo. Fotos do serviço executado ajudam na aprovação.
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {anexos.map((a) => (
            <li key={a.id} className="relative">
              <a
                href={links[a.caminho]}
                target="_blank"
                rel="noreferrer"
                className="block overflow-hidden rounded-xl border border-obra-borda"
              >
                {a.tipo === "foto" && links[a.caminho] ? (
                  <img
                    src={links[a.caminho]}
                    alt={a.nome || "Foto da medição"}
                    className="aspect-square w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-obra-fundo p-2 text-center text-[11px]">
                    <FileText className="h-6 w-6 text-obra-suave" aria-hidden />
                    <span className="line-clamp-2 break-all">{a.nome || "Documento"}</span>
                  </span>
                )}
              </a>
              {editavel && (
                <button
                  type="button"
                  className="absolute top-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-obra-card/90 shadow-obra"
                  aria-label={`Apagar ${a.nome || "anexo"}`}
                  onClick={() => window.confirm("Apagar este anexo?") && onApagar(a)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Cobranças de reparo (AT) aprovadas para este contrato: descontar nesta medição (rascunho) ou
// remover. O banco soma/subtrai nos descontos e escreve "AT #n: ..." no motivo.
function CobrancasAt({
  contratoId,
  medicaoId,
  rascunho,
  onMudou,
}: {
  contratoId: string;
  medicaoId: string;
  rascunho: boolean;
  onMudou: () => Promise<void>;
}) {
  const [lista, setLista] = useState<CobrancaDoContrato[]>([]);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(
    () =>
      cobrancasDoContrato(contratoId, medicaoId)
        .then(setLista)
        .catch(() => setLista([])),
    [contratoId, medicaoId],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const visiveis = rascunho ? lista : lista.filter((c) => c.status === "descontada");
  if (!visiveis.length) return null;
  const acao = async (fn: () => Promise<void>) => {
    setOcupado(true);
    setMsg("");
    try {
      await fn();
      await Promise.all([carregar(), onMudou()]);
    } catch {
      setMsg("Não foi possível atualizar o desconto.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div
      className="space-y-2 rounded-2xl border border-obra-borda p-3"
      aria-label="Cobranças de assistência técnica"
    >
      <p className="text-sm font-extrabold text-obra-grafite">
        Cobranças de reparo (assistência técnica)
      </p>
      <ul className="space-y-2">
        {visiveis.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0">
              <Link to="/at/$id" params={{ id: c.chamado_id }} className="obra-link font-bold">
                {numeroAt(c.chamadoNumero)}
              </Link>{" "}
              · {reais(centavos(c.valor))}
              {c.descricao ? ` · ${c.descricao}` : ""}
              <span className="block text-xs text-obra-suave">
                {c.status === "descontada"
                  ? "Descontada nesta medição"
                  : "Aprovada, ainda não descontada"}
              </span>
            </span>
            {rascunho &&
              (c.status === "aprovada" ? (
                <button
                  type="button"
                  className="obra-btn text-sm"
                  disabled={ocupado}
                  onClick={() => void acao(() => descontarCobranca(c.id, medicaoId))}
                >
                  Descontar nesta medição
                </button>
              ) : (
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  disabled={ocupado}
                  onClick={() => void acao(() => removerCobrancaDaMedicao(c.id))}
                >
                  Remover
                </button>
              ))}
          </li>
        ))}
      </ul>
      {msg && (
        <p role="alert" className="text-sm text-obra-nc">
          {msg}
        </p>
      )}
    </div>
  );
}
