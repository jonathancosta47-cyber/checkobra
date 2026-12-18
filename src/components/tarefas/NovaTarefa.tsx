// "+ Tarefa": título, quadro, responsável, prazo e prioridade. Entra na primeira lista aberta do
// quadro. Usada no "Hoje", na triagem de pendências e nos outros módulos (com vínculo).
import { useState } from "react";
import { X } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import { PRIORIDADES, type TipoVinculo } from "@/lib/tarefas";
import {
  criarTarefa,
  meuQuadro,
  primeiraLista,
  type Pessoa,
  type QuadroRow,
  type Tarefa,
} from "@/lib/tarefas-store";

export interface OrigemNovaTarefa {
  origem?: "manual" | "ata" | "pendencia" | "modulo";
  origem_id?: string | null;
  vinculo_tipo?: TipoVinculo | null;
  vinculo_id?: string | null;
  vinculo_rotulo?: string;
  empreendimento_id?: string | null;
}

export function NovaTarefa({
  quadros,
  nomeQuadro,
  pessoas,
  eu,
  inicial,
  origem,
  onCancelar,
  onCriada,
}: {
  quadros: QuadroRow[];
  nomeQuadro: (q: QuadroRow) => string;
  pessoas: Pessoa[];
  eu: string;
  inicial?: { titulo?: string; descricao?: string; quadroId?: string };
  origem?: OrigemNovaTarefa;
  onCancelar: () => void;
  onCriada: (t: Tarefa) => void;
}) {
  const pessoal = quadros.find((q) => q.tipo === "pessoal");
  const [titulo, setTitulo] = useState(inicial?.titulo ?? "");
  const [quadro, setQuadro] = useState(inicial?.quadroId ?? pessoal?.id ?? quadros[0]?.id ?? "meu");
  const [responsavel, setResponsavel] = useState(eu);
  const [prazo, setPrazo] = useState("");
  const [hora, setHora] = useState("");
  const [prioridade, setPrioridade] = useState("media");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const criar = async () => {
    if (!titulo.trim()) return setErro("Dê um título à tarefa.");
    setOcupado(true);
    setErro("");
    try {
      const quadroId = quadro === "meu" ? await meuQuadro() : quadro;
      const lista = await primeiraLista(quadroId);
      if (!lista) throw new Error("O quadro não tem lista aberta.");
      const q = quadros.find((x) => x.id === quadroId);
      const t = await criarTarefa({
        quadro_id: quadroId,
        lista_id: lista,
        titulo,
        descricao: inicial?.descricao ?? "",
        ordem: 0,
        responsavel_id: responsavel || null,
        prazo: prazo || null,
        prazo_hora: prazo && hora ? hora : null,
        prioridade,
        empreendimento_id: origem?.empreendimento_id ?? q?.empreendimento_id ?? null,
        origem: origem?.origem ?? "manual",
        origem_id: origem?.origem_id ?? null,
        vinculo_tipo: origem?.vinculo_tipo ?? null,
        vinculo_id: origem?.vinculo_id ?? null,
        vinculo_rotulo: origem?.vinculo_rotulo ?? "",
        recorrencia: null as Json | null,
        criado_por: eu,
      });
      onCriada(t);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a tarefa.");
      setOcupado(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Nova tarefa"
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onCancelar()}
    >
      <div className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Nova tarefa</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onCancelar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <label className="obra-label">
          O que precisa ser feito
          <input
            className="obra-input mt-1"
            value={titulo}
            maxLength={200}
            autoFocus
            onChange={(e) => setTitulo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void criar()}
          />
        </label>
        <label className="obra-label">
          Quadro
          <select
            className="obra-input mt-1"
            value={quadro}
            onChange={(e) => setQuadro(e.target.value)}
          >
            {!pessoal && <option value="meu">Minhas tarefas (pessoal)</option>}
            {quadros.map((q) => (
              <option key={q.id} value={q.id}>
                {nomeQuadro(q)}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Responsável
          <select
            className="obra-input mt-1"
            value={responsavel}
            onChange={(e) => setResponsavel(e.target.value)}
          >
            <option value="">Ninguém ainda</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === eu ? `${p.nome} (eu)` : p.nome}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <label className="obra-label">
            Prazo
            <input
              type="date"
              className="obra-input mt-1"
              value={prazo}
              onChange={(e) => setPrazo(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Hora
            <input
              type="time"
              className="obra-input mt-1"
              value={hora}
              disabled={!prazo}
              onChange={(e) => setHora(e.target.value)}
            />
          </label>
        </div>
        <fieldset>
          <legend className="obra-label">Prioridade</legend>
          <div className="mt-1 grid grid-cols-4 gap-1">
            {PRIORIDADES.map((p) => (
              <button
                key={p.v}
                type="button"
                aria-pressed={prioridade === p.v}
                className={`min-h-11 rounded-xl border text-xs font-bold ${
                  prioridade === p.v
                    ? p.v === "urgente"
                      ? "border-obra-nc bg-obra-nc text-white"
                      : "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                    : "border-obra-borda text-obra-suave"
                }`}
                onClick={() => setPrioridade(p.v)}
              >
                {p.l}
              </button>
            ))}
          </div>
        </fieldset>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="obra-btn min-h-12 w-full"
          disabled={ocupado || !titulo.trim()}
          onClick={() => void criar()}
        >
          {ocupado ? "Criando…" : "Criar tarefa"}
        </button>
      </div>
    </div>
  );
}
