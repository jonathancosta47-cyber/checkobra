import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import type { Planejamento } from "@/lib/last-planner-store";
import { listarOrcamentos, lerOrcamento, type OrcamentoResumo } from "@/lib/orcamento-store";
import {
  desligarPesoCusto,
  lerConfigLp,
  ligarPesoCusto,
  type ConfigLp,
} from "@/lib/lp-config-store";
import { calcularOrcamento, rotuloVersao } from "@/lib/orcamento";
import { distribuirPesos, pesosParaGravar, valorPorAtividade } from "@/lib/peso-custo";
import { reais } from "@/lib/moeda";

// "Usar o custo do orçamento como peso" (por empreendimento, só admin e engenheiro mudam):
// o avanço físico vira avanço ponderado pelo custo.
export function PesoPeloCusto({
  emp,
  dados,
  onAplicado,
}: {
  emp: Empreendimento;
  dados: Planejamento;
  onAplicado: () => void;
}) {
  const perfil = usePerfil();
  const pode = gerencia(perfil.papel);
  const [config, setConfig] = useState<ConfigLp | null | undefined>(undefined);
  const [aberto, setAberto] = useState(false);
  const [orcs, setOrcs] = useState<OrcamentoResumo[]>([]);
  const [orcId, setOrcId] = useState("");
  const [previa, setPrevia] = useState<{
    comValor: number;
    semValor: number;
    semTarefa: bigint;
    semAtividade: bigint;
    novos: { id: string; peso: number }[];
  } | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    lerConfigLp(emp.id)
      .then(setConfig)
      .catch(() => setConfig(null));
  }, [emp.id]);
  useEffect(() => {
    if (!aberto || !pode) return;
    listarOrcamentos(emp.id)
      .then((l) => {
        setOrcs(l);
        const padrao =
          config?.orcamento_peso_id ?? l.find((o) => o.status === "aprovado")?.id ?? l[0]?.id ?? "";
        setOrcId(padrao);
      })
      .catch(() => setErro("Não foi possível carregar os orçamentos."));
  }, [aberto, pode, emp.id, config?.orcamento_peso_id]);

  const ligado = !!config?.orcamento_peso_id;
  if (config === undefined) return null;
  if (!pode)
    return ligado ? (
      <p className="text-xs text-obra-suave">
        O avanço deste empreendimento é ponderado pelo custo do orçamento.
      </p>
    ) : null;

  const calcular = async (id: string) => {
    setOrcId(id);
    setPrevia(null);
    if (!id) return;
    setOcupado("Calculando…");
    setErro("");
    try {
      const o = await lerOrcamento(id);
      if (!o) throw new Error();
      const { raiz } = calcularOrcamento(o.itens, Number(o.orcamento.bdi_percentual));
      const d = distribuirPesos(dados.tarefas, valorPorAtividade(raiz));
      setPrevia({
        comValor: d.pesos.size,
        semValor: d.semValor.length,
        semTarefa: d.semTarefa.reduce((s, x) => s + x.valor, 0n),
        semAtividade: d.semAtividade,
        novos: pesosParaGravar(dados.tarefas, d),
      });
    } catch {
      setErro("Não foi possível calcular os pesos.");
    } finally {
      setOcupado("");
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Peso das tarefas">
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 text-left"
        aria-expanded={aberto}
        onClick={() => {
          setAberto(!aberto);
          if (!aberto && orcId) void calcular(orcId);
        }}
      >
        <Scale className="h-5 w-5 shrink-0 text-obra-laranja-texto" aria-hidden />
        <span className="flex-1">
          <span className="block font-extrabold text-obra-grafite">Peso das tarefas</span>
          <span className="block text-sm text-obra-suave">
            {ligado
              ? "Pelo custo do orçamento (avanço ponderado pelo custo)"
              : "Pela duração (ou peso informado)"}
          </span>
        </span>
      </button>
      {aberto && (
        <div className="space-y-3">
          <p className="text-sm text-obra-suave">
            Com o custo como peso, cada tarefa vale o valor orçado da atividade do sequenciamento
            dela, dividido entre as tarefas da atividade pela duração. Ligue a atividade nos itens
            do orçamento.
          </p>
          <label className="block">
            <span className="obra-label">Orçamento</span>
            <select
              className="field w-full"
              value={orcId}
              onChange={(e) => void calcular(e.target.value)}
            >
              <option value="">Escolha o orçamento</option>
              {orcs.map((o) => (
                <option key={o.id} value={o.id}>
                  {rotuloVersao(o)} · {o.status === "aprovado" ? "aprovado" : "rascunho"} ·{" "}
                  {reais(o.preco)}
                </option>
              ))}
            </select>
          </label>
          {ocupado && <p className="obra-aviso">{ocupado}</p>}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          {previa && (
            <ul className="space-y-0.5 text-sm">
              <li>
                <strong>{previa.comValor}</strong> tarefas recebem valor do orçamento.
              </li>
              {previa.semValor > 0 && (
                <li className="text-obra-nc">
                  {previa.semValor} tarefas sem valor (atividade sem item no orçamento) ficam com
                  peso mínimo.
                </li>
              )}
              {previa.semTarefa > 0n && (
                <li className="text-obra-suave">
                  {reais(previa.semTarefa)} orçados em atividades sem tarefa programada.
                </li>
              )}
              {previa.semAtividade > 0n && (
                <li className="text-obra-suave">
                  {reais(previa.semAtividade)} em itens do orçamento sem atividade.
                </li>
              )}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-2">
            {ligado ? (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                disabled={!!ocupado}
                onClick={async () => {
                  setOcupado("Voltando aos pesos anteriores…");
                  try {
                    await desligarPesoCusto(emp.id, dados.tarefas);
                    setConfig({ orcamento_peso_id: null, pesos_aplicados_em: null });
                    onAplicado();
                  } catch {
                    setErro("Não foi possível desligar.");
                  } finally {
                    setOcupado("");
                  }
                }}
              >
                Desligar
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!previa || !orcId || !!ocupado}
              onClick={async () => {
                if (!previa) return;
                setOcupado("Gravando os pesos…");
                setErro("");
                try {
                  await ligarPesoCusto(emp.id, orcId, dados.tarefas, previa.novos);
                  setConfig({
                    orcamento_peso_id: orcId,
                    pesos_aplicados_em: new Date().toISOString(),
                  });
                  onAplicado();
                } catch {
                  setErro("Não foi possível gravar os pesos.");
                } finally {
                  setOcupado("");
                }
              }}
            >
              {ligado ? "Reaplicar" : "Usar o custo como peso"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
