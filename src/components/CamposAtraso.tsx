// Causa, responsável e ação corretiva de uma tarefa não cumprida (reunião semanal e tela da tarefa).
// Salva a cada mudança. O responsável é um empreiteiro, um usuário da empresa ou um nome escrito.
import { useEffect, useState } from "react";
import { salvarAtraso } from "@/lib/reuniao-store";
import type { Cadastros } from "@/components/cadastros-atraso";
import {
  lerResponsavel,
  opcoesDeCausa,
  responsavelDoValor,
  valorDoResponsavel,
} from "@/lib/reuniao-semanal";
import type { Tarefa } from "@/lib/last-planner";

export function CamposAtraso({
  tarefa: t,
  cadastros,
  onTarefa,
  compacto = false,
}: {
  tarefa: Tarefa;
  cadastros: Cadastros;
  onTarefa: (t: Tarefa) => void;
  compacto?: boolean;
}) {
  const resp = lerResponsavel(t);
  const [modo, setModo] = useState(valorDoResponsavel(resp));
  const [nome, setNome] = useState(resp.tipo === "nome" ? resp.nome : "");
  const [acao, setAcao] = useState(t.acao_corretiva);
  const [estado, setEstado] = useState<"" | "salvando" | "salvo" | "erro">("");
  useEffect(() => {
    const r = lerResponsavel(t);
    setModo(valorDoResponsavel(r));
    setNome(r.tipo === "nome" ? r.nome : "");
    setAcao(t.acao_corretiva);
  }, [t]);

  const salvar = async (a: Parameters<typeof salvarAtraso>[1]) => {
    setEstado("salvando");
    try {
      const campos = await salvarAtraso(t.id, a);
      onTarefa({ ...t, ...campos });
      setEstado("salvo");
    } catch {
      setEstado("erro");
    }
  };

  const id = `atraso-${t.id}`;
  return (
    <div className={compacto ? "space-y-2" : "space-y-3"}>
      <label className="obra-label" htmlFor={`${id}-causa`}>
        Causa
      </label>
      <select
        id={`${id}-causa`}
        className="obra-input"
        value={t.causa_nao_cumprimento}
        onChange={(e) => void salvar({ causa: e.target.value })}
      >
        <option value="">Escolha a causa</option>
        {opcoesDeCausa(cadastros.causas, t.causa_nao_cumprimento).map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      <label className="obra-label" htmlFor={`${id}-resp`}>
        Responsável
      </label>
      <select
        id={`${id}-resp`}
        className="obra-input"
        value={modo}
        onChange={(e) => {
          const v = e.target.value;
          setModo(v);
          if (v !== "n") void salvar({ responsavel: responsavelDoValor(v) });
          else if (nome.trim()) void salvar({ responsavel: responsavelDoValor("n", nome) });
        }}
      >
        <option value="">Ninguém definido</option>
        {cadastros.empreiteiros.length > 0 && (
          <optgroup label="Empreiteiros">
            {cadastros.empreiteiros.map((e) => (
              <option key={e.id} value={`e:${e.id}`}>
                {e.nome}
              </option>
            ))}
          </optgroup>
        )}
        {cadastros.pessoas.length > 0 && (
          <optgroup label="Equipe da empresa">
            {cadastros.pessoas.map((p) => (
              <option key={p.id} value={`u:${p.id}`}>
                {p.nome}
              </option>
            ))}
          </optgroup>
        )}
        <option value="n">Outro (escrever o nome)</option>
      </select>
      {modo === "n" && (
        <input
          className="obra-input"
          aria-label="Nome do responsável"
          placeholder="Nome do responsável"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onBlur={() => {
            if (nome.trim() !== (resp.tipo === "nome" ? resp.nome : ""))
              void salvar({ responsavel: responsavelDoValor("n", nome) });
          }}
        />
      )}

      <label className="obra-label" htmlFor={`${id}-acao`}>
        Ação corretiva
      </label>
      <textarea
        id={`${id}-acao`}
        className="obra-input min-h-16"
        placeholder="O que será feito e até quando"
        value={acao}
        onChange={(e) => setAcao(e.target.value)}
        onBlur={() => acao.trim() !== t.acao_corretiva && void salvar({ acao })}
      />
      <p
        role="status"
        className={`text-xs font-bold ${estado === "erro" ? "text-obra-nc" : "text-obra-suave"}`}
      >
        {estado === "salvando"
          ? "Salvando…"
          : estado === "salvo"
            ? "Salvo"
            : estado === "erro"
              ? "Não salvou: verifique a internet"
              : ""}
      </p>
    </div>
  );
}
