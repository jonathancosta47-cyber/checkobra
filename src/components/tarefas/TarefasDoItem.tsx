// "Tarefas ligadas" + "Criar tarefa" nas telas dos outros módulos (Prazo, requisição, AT,
// apontamento de Projetos, inspeção de SST, FVS, medição). A tarefa nasce com o vínculo preenchido
// (e o link de volta); aqui aparecem as tarefas já ligadas a este item. Só com o módulo no plano.
import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ListPlus, ListTodo } from "lucide-react";
import { useAssinatura } from "@/components/assinatura-contexto";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { agoraLocal, ROTULO_STATUS, statusTarefa, type TipoVinculo } from "@/lib/tarefas";
import {
  listarEquipes,
  listarPessoas,
  listarQuadros,
  meuQuadro,
  nomeDoQuadro,
  tarefasDoVinculo,
  type Equipe,
  type Pessoa,
  type QuadroRow,
  type TarefaRow,
} from "@/lib/tarefas-store";
import { NovaTarefa } from "./NovaTarefa";

export function TarefasDoItem({
  tipo,
  id,
  rotulo,
  titulo,
  descricao = "",
  empreendimentoId,
  compacto = false,
}: {
  tipo: TipoVinculo;
  id: string;
  rotulo: string; // como o item aparece na tarefa ("Chamado AT-0012 · Apto 302")
  titulo: string; // título sugerido para a tarefa
  descricao?: string;
  empreendimentoId: string | null;
  compacto?: boolean; // só o botão (a lista fica no bloco do item)
}) {
  const { liberado, carregando } = useAssinatura();
  const ativo = !carregando && liberado("tarefas");
  const perfil = usePerfil();
  const obras = useEmpreendimentos().lista ?? [];
  const [ligadas, setLigadas] = useState<TarefaRow[]>([]);
  const [base, setBase] = useState<{
    quadros: QuadroRow[];
    pessoas: Pessoa[];
    equipes: Equipe[];
  } | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(() => {
    if (!ativo) return;
    if (compacto) return;
    void tarefasDoVinculo(tipo, id)
      .then(setLigadas)
      .catch(() => setLigadas([]));
  }, [ativo, tipo, id, compacto]);
  useEffect(carregar, [carregar]);

  if (!ativo) return null;
  const abrir = async () => {
    setErro("");
    try {
      if (!base) {
        await meuQuadro();
        const [quadros, pessoas, equipes] = await Promise.all([
          listarQuadros(),
          listarPessoas(),
          listarEquipes(),
        ]);
        setBase({ quadros, pessoas, equipes });
      }
      setAberto(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível abrir.");
    }
  };
  const agora = agoraLocal();
  // a tarefa nasce no quadro da obra deste item (se houver), senão no pessoal
  const quadroInicial =
    base?.quadros.find((q) => q.tipo === "obra" && q.empreendimento_id === empreendimentoId)?.id ??
    base?.quadros.find((q) => q.tipo === "pessoal")?.id;

  return (
    <section
      className={compacto ? "space-y-1" : "obra-card space-y-2 p-3"}
      aria-label="Tarefas ligadas"
    >
      <div className="flex flex-wrap items-center gap-2">
        {!compacto && (
          <h3 className="flex flex-1 items-center gap-2 font-extrabold text-obra-grafite">
            <ListTodo className="h-5 w-5" aria-hidden /> Tarefas ligadas
            <span className="text-sm font-semibold text-obra-suave">({ligadas.length})</span>
          </h3>
        )}
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={() => void abrir()}
        >
          <ListPlus className="h-4 w-4" aria-hidden /> Criar tarefa
        </button>
      </div>
      {!compacto && ligadas.length > 0 && (
        <ul className="space-y-1 text-sm">
          {ligadas.map((t) => {
            const s = statusTarefa(t, agora);
            return (
              <li key={t.id}>
                <Link
                  to="/tarefas"
                  search={{ tarefa: t.id }}
                  className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-obra-fundo"
                >
                  <span
                    className={`min-w-0 flex-1 break-words ${t.concluida_em ? "text-obra-suave line-through" : "font-bold text-obra-grafite"}`}
                  >
                    {t.titulo}
                  </span>
                  <span
                    className={`shrink-0 text-xs ${s === "atrasada" ? "font-bold text-obra-nc" : "text-obra-suave"}`}
                  >
                    {ROTULO_STATUS[s]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
      {aberto && base && (
        <NovaTarefa
          quadros={base.quadros}
          nomeQuadro={(q) =>
            nomeDoQuadro(
              q,
              new Map(base.equipes.map((e) => [e.id, e.nome])),
              new Map(obras.map((o) => [o.id, o.nome])),
            )
          }
          pessoas={base.pessoas}
          eu={perfil.id}
          inicial={{ titulo, descricao, ...(quadroInicial ? { quadroId: quadroInicial } : {}) }}
          origem={{
            origem: "modulo",
            vinculo_tipo: tipo,
            vinculo_id: id,
            vinculo_rotulo: rotulo.slice(0, 200),
            empreendimento_id: empreendimentoId,
          }}
          onCancelar={() => setAberto(false)}
          onCriada={() => {
            setAberto(false);
            carregar();
          }}
        />
      )}
    </section>
  );
}
