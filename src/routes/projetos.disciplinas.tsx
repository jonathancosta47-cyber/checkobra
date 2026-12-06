// Disciplinas e projetistas do empreendimento (cor, empresa projetista, responsável e e-mail).
// Edita admin/engenheiro; os demais só consultam.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  apagarDisciplina,
  atualizarDisciplina,
  criarDisciplina,
  listarDisciplinas,
  type CamposDisciplina,
  type DisciplinaRow,
} from "@/lib/projetos-store";

export const Route = createFileRoute("/projetos/disciplinas")({
  head: () => ({ meta: [{ title: "Disciplinas e projetistas — CheckObra" }] }),
  component: () => (
    <Pagina>
      <ComEmpreendimento>{(emp) => <TelaDisciplinas key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  ),
});

const vazia = (ordem: number): CamposDisciplina => ({
  nome: "",
  empresa_projetista: "",
  responsavel: "",
  email: "",
  cor: "#64748b",
  ordem,
});

function TelaDisciplinas({ emp }: { emp: Empreendimento }) {
  const pode = gerencia(usePerfil().papel);
  const [lista, setLista] = useState<DisciplinaRow[] | null>(null);
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState<CamposDisciplina | null>(null);
  const carregar = () =>
    listarDisciplinas(emp.id)
      .then(setLista)
      .catch(() => setErro("Não foi possível carregar as disciplinas."));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);

  return (
    <div className="relative z-10 -mt-7 space-y-3">
      <div className="obra-card flex items-center gap-2 p-3">
        <Link to="/projetos" className="obra-icone-btn" aria-label="Voltar à Gestão de Projetos">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Link>
        <p className="min-w-0 flex-1 text-sm text-obra-suave">
          Disciplinas de {emp.nome}. Criadas automaticamente com o primeiro quadro.
        </p>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null && !erro && (
        <p role="status" className="obra-card p-5 text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {lista?.length === 0 && (
        <p className="obra-card p-5 text-center text-obra-suave">
          Nenhuma disciplina ainda. Crie um quadro ou adicione abaixo.
        </p>
      )}
      <ul className="space-y-2">
        {lista?.map((d) => (
          <LinhaDisciplina
            key={d.id}
            d={d}
            pode={pode}
            onSalvar={async (c) => {
              await atualizarDisciplina(d.id, c);
              await carregar();
            }}
            onApagar={async () => {
              await apagarDisciplina(d.id);
              await carregar();
            }}
          />
        ))}
      </ul>
      {pode &&
        (nova ? (
          <FormDisciplina
            valor={nova}
            onChange={setNova}
            rotulo="Adicionar"
            onSalvar={async () => {
              await criarDisciplina(emp.id, nova);
              setNova(null);
              await carregar();
            }}
            onCancelar={() => setNova(null)}
          />
        ) : (
          <button
            type="button"
            className="obra-btn w-full"
            onClick={() => setNova(vazia((lista?.length ?? 0) + 1))}
          >
            <Plus className="h-5 w-5" aria-hidden /> Nova disciplina
          </button>
        ))}
    </div>
  );
}

function LinhaDisciplina({
  d,
  pode,
  onSalvar,
  onApagar,
}: {
  d: DisciplinaRow;
  pode: boolean;
  onSalvar: (c: CamposDisciplina) => Promise<void>;
  onApagar: () => Promise<void>;
}) {
  const [editando, setEditando] = useState<CamposDisciplina | null>(null);
  if (editando)
    return (
      <li>
        <FormDisciplina
          valor={editando}
          onChange={setEditando}
          rotulo="Salvar"
          onSalvar={async () => {
            await onSalvar(editando);
            setEditando(null);
          }}
          onCancelar={() => setEditando(null)}
          onApagar={onApagar}
        />
      </li>
    );
  return (
    <li className="obra-card flex items-center gap-3 p-3">
      <span
        className="h-4 w-4 shrink-0 rounded-full"
        style={{ backgroundColor: d.cor }}
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-obra-grafite">{d.nome}</span>
        <span className="block truncate text-sm text-obra-suave">
          {[d.empresa_projetista, d.responsavel, d.email].filter(Boolean).join(" · ") ||
            "Projetista não informado"}
        </span>
      </span>
      {pode && (
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={() =>
            setEditando({
              nome: d.nome,
              empresa_projetista: d.empresa_projetista,
              responsavel: d.responsavel,
              email: d.email,
              cor: d.cor,
              ordem: d.ordem,
            })
          }
        >
          Editar
        </button>
      )}
    </li>
  );
}

function FormDisciplina({
  valor,
  onChange,
  rotulo,
  onSalvar,
  onCancelar,
  onApagar,
}: {
  valor: CamposDisciplina;
  onChange: (v: CamposDisciplina) => void;
  rotulo: string;
  onSalvar: () => Promise<void>;
  onCancelar: () => void;
  onApagar?: () => Promise<void>;
}) {
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof CamposDisciplina, v: string | number) => onChange({ ...valor, [k]: v });
  const executar = async (fn: () => Promise<void>) => {
    setSalvando(true);
    setErro("");
    try {
      await fn();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setErro(
        /duplicate|unique/i.test(m)
          ? "Já existe uma disciplina com esse nome."
          : m || "Não foi possível salvar.",
      );
    } finally {
      setSalvando(false);
    }
  };
  return (
    <div className="obra-card space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="obra-label">
          Nome
          <input
            className="obra-input mt-1"
            value={valor.nome}
            maxLength={80}
            onChange={(e) => set("nome", e.target.value)}
          />
        </label>
        <label className="obra-label">
          Cor
          <input
            type="color"
            className="mt-1 block h-12 w-full min-w-16 cursor-pointer rounded-xl border border-obra-borda"
            value={valor.cor}
            onChange={(e) => set("cor", e.target.value)}
          />
        </label>
      </div>
      <label className="obra-label">
        Empresa projetista
        <input
          className="obra-input mt-1"
          value={valor.empresa_projetista}
          onChange={(e) => set("empresa_projetista", e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="obra-label">
          Responsável
          <input
            className="obra-input mt-1"
            value={valor.responsavel}
            onChange={(e) => set("responsavel", e.target.value)}
          />
        </label>
        <label className="obra-label">
          E-mail
          <input
            type="email"
            className="obra-input mt-1"
            value={valor.email}
            onChange={(e) => set("email", e.target.value)}
          />
        </label>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn flex-1"
          disabled={salvando || !valor.nome.trim()}
          onClick={() => void executar(onSalvar)}
        >
          {rotulo}
        </button>
        <button type="button" className="obra-btn-claro px-4" onClick={onCancelar}>
          Cancelar
        </button>
        {onApagar && (
          <button
            type="button"
            className="obra-btn-claro px-3 text-obra-nc"
            aria-label="Apagar disciplina"
            onClick={() => void executar(onApagar)}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {onApagar && (
        <p className="text-xs text-obra-suave">
          Apagar a disciplina não apaga os cartões nem as revisões: eles ficam sem disciplina.
        </p>
      )}
    </div>
  );
}
