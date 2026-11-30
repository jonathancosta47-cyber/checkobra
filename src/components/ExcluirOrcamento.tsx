import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Trash2 } from "lucide-react";
import {
  bloqueiosExclusaoOrcamento,
  excluirOrcamento,
  type BloqueioOrcamento,
} from "@/lib/orcamento-store";
import { ROTULO_STATUS_CONTRATO } from "@/lib/contratos";

// "Excluir orçamento" (só admin e engenheiro; o banco confere tudo em excluir_orcamento):
// contratos ligados impedem e são listados; vigente exige digitar o nome.
export function ExcluirOrcamento({
  orc,
  vigente,
  qtdItens,
  onExcluido,
}: {
  orc: { id: string; nome: string; versao: number; status: string };
  vigente: boolean;
  qtdItens: number;
  onExcluido: (r: { era_vigente: boolean; pesos_restaurados: number }) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [bloqueios, setBloqueios] = useState<BloqueioOrcamento[] | null>(null);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const abrir = async () => {
    setAberto(true);
    setErro("");
    setBloqueios(null);
    try {
      setBloqueios(await bloqueiosExclusaoOrcamento(orc.id));
    } catch {
      setErro("Não foi possível verificar os contratos ligados.");
    }
  };

  if (!aberto)
    return (
      <button
        type="button"
        className="obra-btn-claro w-full text-obra-nc"
        onClick={() => void abrir()}
      >
        <Trash2 className="h-5 w-5" aria-hidden /> Excluir orçamento
      </button>
    );

  const rotulo = `${orc.nome} v${orc.versao}`;
  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-nc p-4"
      aria-label={`Excluir ${rotulo}`}
      role="alertdialog"
    >
      <p className="flex items-center gap-2 font-extrabold text-obra-nc">
        <AlertTriangle className="h-5 w-5" aria-hidden /> Excluir o orçamento {rotulo}?
      </p>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {bloqueios === null && !erro && (
        <p className="text-sm text-obra-suave">Verificando contratos ligados…</p>
      )}
      {bloqueios && bloqueios.length > 0 && (
        <div className="space-y-2 text-sm text-obra-grafite">
          <p className="font-bold">Não dá para excluir: há contratos ligados a este orçamento.</p>
          <ul className="space-y-1">
            {bloqueios.map((b) => (
              <li key={b.contrato_id} className="rounded-xl bg-obra-fundo p-2">
                <Link
                  to="/orcamento/contratos/$id"
                  params={{ id: b.contrato_id }}
                  className="obra-link font-bold"
                >
                  {b.numero}
                </Link>{" "}
                · {b.empreiteiro || "—"} ·{" "}
                {ROTULO_STATUS_CONTRATO[b.status as keyof typeof ROTULO_STATUS_CONTRATO] ??
                  b.status}
                <span className="block text-xs text-obra-suave">
                  {b.medicoes} {b.medicoes === 1 ? "medição" : "medições"} · {b.pagamentos}{" "}
                  {b.pagamentos === 1 ? "pagamento" : "pagamentos"}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-obra-suave">
            Contrato em rascunho pode ser excluído na tela dele. Contrato vigente, encerrado ou
            cancelado guarda o histórico de medições e pagamentos e mantém este orçamento: nesse
            caso o orçamento não pode ser excluído.
          </p>
          <button type="button" className="obra-btn-claro w-full" onClick={() => setAberto(false)}>
            Voltar
          </button>
        </div>
      )}
      {bloqueios && bloqueios.length === 0 && (
        <div className="space-y-3 text-sm text-obra-grafite">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Apaga o orçamento e os seus {qtdItens} {qtdItens === 1 ? "item" : "itens e etapas"}.
              Não tem como desfazer.
            </li>
            <li>As outras versões continuam (perdem só a ligação com esta).</li>
            <li>
              Se este orçamento era o peso pelo custo no Planejar, as tarefas voltam aos pesos de
              antes.
            </li>
            {vigente && (
              <li className="font-bold text-obra-nc">
                É o orçamento aprovado vigente: depois de excluir, nenhum outro vira vigente
                sozinho. O físico-financeiro e as novas medições ficam sem orçamento vigente até
                você aprovar outro.
              </li>
            )}
          </ul>
          {vigente && (
            <label className="block">
              <span className="obra-label">
                Para confirmar, digite o nome do orçamento: {orc.nome}
              </span>
              <input
                className="obra-input"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                autoComplete="off"
              />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="obra-btn bg-obra-nc text-white"
              disabled={
                ocupado || (vigente && nome.trim().toLowerCase() !== orc.nome.trim().toLowerCase())
              }
              onClick={async () => {
                setOcupado(true);
                setErro("");
                try {
                  onExcluido(await excluirOrcamento(orc.id, vigente ? nome : null));
                } catch (e) {
                  setErro(
                    e instanceof Error && /contratos ligados/i.test(e.message)
                      ? "Um contrato foi ligado a este orçamento agora há pouco. Abra de novo para ver."
                      : e instanceof Error && /digite o nome/i.test(e.message)
                        ? "O nome digitado não confere."
                        : "Não foi possível excluir. Verifique a internet.",
                  );
                  setOcupado(false);
                }
              }}
            >
              Excluir definitivamente
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
