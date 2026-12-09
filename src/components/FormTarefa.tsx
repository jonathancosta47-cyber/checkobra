import { useEffect, useState } from "react";
import { listarLocais } from "@/lib/empreendimentos-store";
import { caminhoDoLocal, nomeDoCaminho, type Local } from "@/lib/empreendimentos";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import type { Empreiteiro } from "@/lib/configuracoes";
import { duracao, validarTarefa, type DadosTarefa, type Tarefa } from "@/lib/last-planner";

export const dadosDaTarefa = (t: Tarefa): DadosTarefa => ({
  agrupador: t.agrupador,
  pacote: t.pacote,
  nome: t.nome,
  inicio: t.inicio,
  termino: t.termino,
  peso: t.peso,
  localId: t.local_id,
  empreiteiroId: t.empreiteiro_id,
  observacao: t.observacao,
});

export const tarefaVazia = (hoje: string): DadosTarefa => ({
  agrupador: "",
  pacote: "",
  nome: "",
  inicio: hoje,
  termino: hoje,
  peso: null,
  localId: null,
  empreiteiroId: null,
  observacao: "",
});

// Programação da tarefa: agrupador › pacote › tarefa, local, empreiteiro, datas e peso.
export function FormTarefa({
  empreendimentoId,
  inicial,
  sugestoes,
  rotuloSalvar,
  onSalvar,
  onCancelar,
  datasDoCronograma = false,
}: {
  empreendimentoId: string;
  datasDoCronograma?: boolean; // tarefa vinculada a item do cronograma: datas só pelo Gantt
  inicial: DadosTarefa;
  sugestoes: { agrupadores: string[]; pacotes: string[] };
  rotuloSalvar: string;
  onSalvar: (d: DadosTarefa) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [d, setD] = useState<DadosTarefa>(inicial);
  const [peso, setPeso] = useState(inicial.peso === null ? "" : String(inicial.peso));
  const [locais, setLocais] = useState<Local[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<Empreiteiro[]>([]);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listarLocais([empreendimentoId])
      .then(setLocais)
      .catch(() => setLocais([]));
    listarEmpreiteiros()
      .then((es) => setEmpreiteiros(es.filter((e) => e.ativo || e.id === inicial.empreiteiroId)))
      .catch(() => setEmpreiteiros([]));
  }, [empreendimentoId, inicial.empreiteiroId]);

  const muda = <K extends keyof DadosTarefa>(k: K, v: DadosTarefa[K]) =>
    setD((x) => ({ ...x, [k]: v }));
  const opcoesLocal = locais
    .filter((l) => l.tipo !== "unidade")
    .map((l) => ({ id: l.id, nome: nomeDoCaminho(caminhoDoLocal(locais, l.id)) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  const dias = d.inicio && d.termino && d.termino >= d.inicio ? duracao(d) : null;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const pesoNum = peso.trim() ? Number(peso.replace(",", ".")) : null;
        const dados = { ...d, peso: pesoNum !== null && Number.isNaN(pesoNum) ? 0 : pesoNum };
        const v = validarTarefa(dados);
        if (v) return setErro(v);
        setBusy(true);
        setErro("");
        try {
          await onSalvar(dados);
        } catch {
          setErro(
            "Não foi possível salvar. Verifique a internet e se você tem permissão (admin ou engenheiro).",
          );
          setBusy(false);
        }
      }}
    >
      <label className="block">
        <span className="obra-label">Tarefa *</span>
        <input
          className="obra-input"
          value={d.nome}
          onChange={(e) => muda("nome", e.target.value)}
          placeholder="Ex.: Elevação de alvenaria – 5º pavimento"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="obra-label">Agrupador</span>
          <input
            className="obra-input"
            list="lp-agrupadores"
            value={d.agrupador}
            onChange={(e) => muda("agrupador", e.target.value)}
            placeholder="Ex.: Alvenarias"
          />
          <datalist id="lp-agrupadores">
            {sugestoes.agrupadores.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="obra-label">Pacote</span>
          <input
            className="obra-input"
            list="lp-pacotes"
            value={d.pacote}
            onChange={(e) => muda("pacote", e.target.value)}
            placeholder="Ex.: Elevação Alvenaria"
          />
          <datalist id="lp-pacotes">
            {sugestoes.pacotes.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="obra-label">Início *</span>
          <input
            type="date"
            className="obra-input"
            value={d.inicio}
            disabled={datasDoCronograma}
            onChange={(e) => muda("inicio", e.target.value)}
          />
        </label>
        <label className="block">
          <span className="obra-label">Término *</span>
          <input
            type="date"
            className="obra-input"
            value={d.termino}
            min={d.inicio || undefined}
            disabled={datasDoCronograma}
            onChange={(e) => muda("termino", e.target.value)}
          />
        </label>
      </div>
      {datasDoCronograma && (
        <p
          role="note"
          className="-mt-2 rounded-xl bg-obra-info-fundo px-3 py-2 text-xs font-semibold text-obra-info"
        >
          Datas vêm do cronograma. Para mudar, edite no Prazo › Cronograma (Gantt) ou reimporte o MS
          Project.
        </p>
      )}
      {dias !== null && (
        <p className="-mt-2 text-xs text-obra-suave">
          Duração: {dias} {dias === 1 ? "dia" : "dias"} corridos
        </p>
      )}
      <label className="block">
        <span className="obra-label">Local</span>
        <select
          className="field w-full"
          value={d.localId ?? ""}
          onChange={(e) => muda("localId", e.target.value || null)}
        >
          <option value="">Empreendimento todo</option>
          {opcoesLocal.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="obra-label">Empreiteiro responsável</span>
        <select
          className="field w-full"
          value={d.empreiteiroId ?? ""}
          onChange={(e) => muda("empreiteiroId", e.target.value || null)}
        >
          <option value="">Equipe própria / não definido</option>
          {empreiteiros.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="obra-label">Peso no avanço da obra</span>
        <input
          className="obra-input"
          inputMode="decimal"
          value={peso}
          onChange={(e) => setPeso(e.target.value)}
          placeholder={dias ? `vazio = duração (${dias})` : "vazio = duração em dias"}
        />
        <span className="mt-1 block text-xs text-obra-suave">
          Deixe em branco para pesar pela duração. Use o custo ou as horas se preferir.
        </span>
      </label>
      <label className="block">
        <span className="obra-label">Observação</span>
        <textarea
          className="obra-input min-h-20"
          value={d.observacao}
          onChange={(e) => muda("observacao", e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className={onCancelar ? "grid grid-cols-2 gap-2" : ""}>
        {onCancelar && (
          <button type="button" className="obra-btn-claro" onClick={onCancelar}>
            Cancelar
          </button>
        )}
        <button type="submit" className="obra-btn w-full" disabled={busy}>
          {busy ? "Salvando…" : rotuloSalvar}
        </button>
      </div>
    </form>
  );
}
