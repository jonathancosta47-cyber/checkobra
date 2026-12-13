// Cadastro de fornecedores (material, mão de obra ou ambos): CPF/CNPJ validado, categorias de lead
// time, contato. Os empreiteiros aparecem aqui como fornecedores de mão de obra (ligados).
import { useEffect, useMemo, useState } from "react";
import { HardHat, Plus, Search, X } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { documentoValido, formatarDocumento } from "@/lib/equalizacao";
import { listarLeadTimes } from "@/lib/suprimentos-store";
import { salvarFornecedor, type Fornecedor } from "@/lib/cotacoes-store";

const ROTULO_TIPO: Record<string, string> = {
  material: "Material",
  mao_de_obra: "Mão de obra",
  ambos: "Material e mão de obra",
};

export function FornecedoresCotacao({
  lista,
  onMudou,
  podeEditar,
}: {
  lista: Fornecedor[];
  onMudou: (l: Fornecedor[]) => void;
  podeEditar: boolean;
}) {
  const [q, setQ] = useState("");
  const [editando, setEditando] = useState<Fornecedor | "novo" | null>(null);
  const [categorias, setCategorias] = useState<string[]>([]);
  useEffect(() => {
    listarLeadTimes()
      .then((l) =>
        setCategorias(
          [...new Set(l.filter((x) => !x.insumo_codigo).map((x) => x.categoria))].sort(),
        ),
      )
      .catch(() => undefined);
  }, []);
  const t = q.trim().toLowerCase();
  const visiveis = lista.filter(
    (f) =>
      !t ||
      f.razao_social.toLowerCase().includes(t) ||
      f.nome_fantasia.toLowerCase().includes(t) ||
      (f.documento ?? "").includes(t.replace(/\D/g, "") || "§") ||
      f.categorias.some((c) => c.toLowerCase().includes(t)),
  );
  return (
    <div className="space-y-3">
      <div className="obra-card flex gap-2 p-3">
        <label className="relative flex-1">
          <span className="sr-only">Buscar fornecedor</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-obra-suave"
            aria-hidden
          />
          <input
            className="obra-input pl-9"
            placeholder="Nome, CNPJ ou categoria"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        {podeEditar && (
          <button
            type="button"
            className="obra-btn min-h-11 shrink-0"
            onClick={() => setEditando("novo")}
          >
            <Plus className="h-5 w-5" aria-hidden /> Novo
          </button>
        )}
      </div>
      {editando && (
        <FormFornecedor
          f={editando === "novo" ? null : editando}
          categorias={categorias}
          onFechar={() => setEditando(null)}
          onSalvo={(f) => {
            onMudou(
              [...lista.filter((x) => x.id !== f.id), f].sort((a, b) =>
                a.razao_social.localeCompare(b.razao_social, "pt-BR"),
              ),
            );
            setEditando(null);
          }}
        />
      )}
      {!visiveis.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhum fornecedor.</p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                disabled={!podeEditar}
                className="obra-card block w-full space-y-1 p-3 text-left"
                onClick={() => setEditando(f)}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span
                      className={`block font-bold ${f.ativo ? "text-obra-grafite" : "text-obra-suave line-through"}`}
                    >
                      {f.nome_fantasia || f.razao_social}
                    </span>
                    <span className="block text-xs text-obra-suave">
                      {[
                        formatarDocumento(f.documento),
                        f.cidade && `${f.cidade}${f.uf ? `/${f.uf}` : ""}`,
                        f.email,
                        f.telefone,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {f.empreiteiro_id && (
                      <HardHat className="h-4 w-4 text-obra-suave" aria-label="Empreiteiro" />
                    )}
                    <Etiqueta tom="aberta">{ROTULO_TIPO[f.tipo] ?? f.tipo}</Etiqueta>
                  </span>
                </span>
                {f.categorias.length > 0 && (
                  <span className="block text-xs text-obra-suave">{f.categorias.join(", ")}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormFornecedor({
  f,
  categorias,
  onFechar,
  onSalvo,
}: {
  f: Fornecedor | null;
  categorias: string[];
  onFechar: () => void;
  onSalvo: (f: Fornecedor) => void;
}) {
  const [d, setD] = useState({
    razao_social: f?.razao_social ?? "",
    nome_fantasia: f?.nome_fantasia ?? "",
    documento: formatarDocumento(f?.documento),
    tipo: f?.tipo ?? "material",
    categorias: f?.categorias ?? [],
    contato: f?.contato ?? "",
    email: f?.email ?? "",
    telefone: f?.telefone ?? "",
    cidade: f?.cidade ?? "",
    uf: f?.uf ?? "",
    observacoes: f?.observacoes ?? "",
    ativo: f?.ativo ?? true,
  });
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const docOk = useMemo(() => !d.documento.trim() || documentoValido(d.documento), [d.documento]);
  const salvar = async () => {
    setErro("");
    if (!d.razao_social.trim()) return setErro("Informe a razão social (ou o nome).");
    if (!docOk) return setErro("CPF/CNPJ inválido (confira os dígitos).");
    setOcupado(true);
    try {
      onSalvo(
        await salvarFornecedor(f?.id ?? null, {
          ...d,
          razao_social: d.razao_social.trim(),
          nome_fantasia: d.nome_fantasia.trim(),
          documento: d.documento.replace(/\D/g, "") || null,
          email: d.email.trim().toLowerCase(),
          uf: d.uf.trim().toUpperCase(),
        }),
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Fornecedor"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-obra-grafite">{f ? "Fornecedor" : "Novo fornecedor"}</h3>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {f?.empreiteiro_id && (
        <p className="obra-aviso text-sm">
          Ligado a um empreiteiro: nome, contato, e-mail e telefone acompanham o cadastro de
          empreiteiros.
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="obra-label">Razão social</span>
          <input
            className="obra-input"
            value={d.razao_social}
            onChange={(e) => setD({ ...d, razao_social: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Nome fantasia</span>
          <input
            className="obra-input"
            value={d.nome_fantasia}
            onChange={(e) => setD({ ...d, nome_fantasia: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">CNPJ ou CPF</span>
          <input
            className={`obra-input ${docOk ? "" : "border-obra-nc"}`}
            inputMode="numeric"
            value={d.documento}
            aria-invalid={!docOk || undefined}
            onChange={(e) => setD({ ...d, documento: e.target.value })}
            onBlur={() =>
              docOk &&
              setD((x) => ({ ...x, documento: formatarDocumento(x.documento.replace(/\D/g, "")) }))
            }
          />
          {!docOk && <span className="text-xs text-obra-nc">Dígitos não conferem.</span>}
        </label>
        <label className="block">
          <span className="obra-label">Fornece</span>
          <select
            className="field w-full"
            value={d.tipo}
            onChange={(e) => setD({ ...d, tipo: e.target.value })}
          >
            <option value="material">Material</option>
            <option value="mao_de_obra">Mão de obra</option>
            <option value="ambos">Material e mão de obra</option>
          </select>
        </label>
        <label className="block">
          <span className="obra-label">Contato</span>
          <input
            className="obra-input"
            value={d.contato}
            onChange={(e) => setD({ ...d, contato: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">E-mail</span>
          <input
            className="obra-input"
            type="email"
            value={d.email}
            onChange={(e) => setD({ ...d, email: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Telefone / WhatsApp</span>
          <input
            className="obra-input"
            inputMode="tel"
            value={d.telefone}
            onChange={(e) => setD({ ...d, telefone: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-[1fr_5rem] gap-2">
          <label className="block">
            <span className="obra-label">Cidade</span>
            <input
              className="obra-input"
              value={d.cidade}
              onChange={(e) => setD({ ...d, cidade: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">UF</span>
            <input
              className="obra-input uppercase"
              maxLength={2}
              value={d.uf}
              onChange={(e) => setD({ ...d, uf: e.target.value })}
            />
          </label>
        </div>
      </div>
      {categorias.length > 0 && (
        <fieldset>
          <legend className="obra-label">Categorias que atende</legend>
          <div className="flex flex-wrap gap-2">
            {categorias.map((c) => {
              const on = d.categorias.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  className={`min-h-11 rounded-full border px-3 text-sm ${on ? "border-obra-laranja bg-obra-bege font-bold" : "border-obra-borda"}`}
                  onClick={() =>
                    setD({
                      ...d,
                      categorias: on ? d.categorias.filter((x) => x !== c) : [...d.categorias, c],
                    })
                  }
                >
                  {c}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <label className="block">
        <span className="obra-label">Observações</span>
        <textarea
          className="obra-input min-h-20"
          value={d.observacoes}
          onChange={(e) => setD({ ...d, observacoes: e.target.value })}
        />
      </label>
      {f && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={d.ativo}
            onChange={(e) => setD({ ...d, ativo: e.target.checked })}
          />
          Ativo
        </label>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="obra-btn" disabled={ocupado} onClick={() => void salvar()}>
          Salvar
        </button>
      </div>
    </section>
  );
}
