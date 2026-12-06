// Painel master › Planos: criar/editar planos, preços, limites e módulos incluídos. Antes de salvar
// a mudança de um plano, avisa quantos assinantes serão afetados.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Secao } from "@/components/admin/comum";
import { moeda } from "@/components/admin/formato";
import {
  assinantesNoPlano,
  listarModulosCatalogo,
  listarPlanoModulos,
  listarPlanos,
  salvarPlano,
  type CamposPlano,
  type ModuloRow,
  type PlanoRow,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/planos")({
  head: () => ({ meta: [{ title: "Planos — Painel master" }] }),
  component: Planos,
});

const vazio: CamposPlano = {
  nome: "",
  descricao: "",
  preco_mensal: null,
  preco_anual: null,
  ativo: true,
  ordem: 10,
  max_usuarios: null,
  max_empreendimentos: null,
  armazenamento_gb: null,
  max_modelos_bim: null,
};

function Planos() {
  const [planos, setPlanos] = useState<PlanoRow[]>([]);
  const [pm, setPm] = useState<{ plano_id: string; modulo_chave: string }[]>([]);
  const [catalogo, setCatalogo] = useState<ModuloRow[]>([]);
  const [edit, setEdit] = useState<(CamposPlano & { id?: string; modulos: string[] }) | null>(null);
  const [afetados, setAfetados] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const carregar = () =>
    Promise.all([listarPlanos(), listarPlanoModulos(), listarModulosCatalogo()])
      .then(([p, m, c]) => {
        setPlanos(p);
        setPm(m);
        setCatalogo(c);
      })
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  useEffect(() => {
    void carregar();
  }, []);

  const abrir = (p?: PlanoRow) => {
    setAfetados(null);
    setEdit(
      p
        ? {
            id: p.id,
            nome: p.nome,
            descricao: p.descricao,
            preco_mensal: p.preco_mensal,
            preco_anual: p.preco_anual,
            ativo: p.ativo,
            ordem: p.ordem,
            max_usuarios: p.max_usuarios,
            max_empreendimentos: p.max_empreendimentos,
            armazenamento_gb: p.armazenamento_gb,
            max_modelos_bim: p.max_modelos_bim,
            modulos: pm.filter((x) => x.plano_id === p.id).map((x) => x.modulo_chave),
          }
        : { ...vazio, modulos: [] },
    );
  };

  const salvar = async (confirmado: boolean) => {
    if (!edit) return;
    if (!edit.nome.trim()) return setErro("Dê um nome ao plano.");
    setErro("");
    if (edit.id && !confirmado) {
      setAfetados(await assinantesNoPlano(edit.id));
      return;
    }
    try {
      const { modulos, ...campos } = edit;
      await salvarPlano({ ...campos, nome: campos.nome.trim() }, modulos);
      setEdit(null);
      setAfetados(null);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };

  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const campoNum = (k: keyof CamposPlano, rotulo: string) => (
    <label className="obra-label">
      {rotulo}
      <input
        className="obra-input mt-1"
        inputMode="decimal"
        placeholder="ilimitado"
        value={edit![k] == null ? "" : String(edit![k])}
        onChange={(e) => setEdit({ ...edit!, [k]: num(e.target.value) })}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      <Secao
        titulo="Planos"
        acao={
          <button type="button" className="obra-btn min-h-11 px-3 text-sm" onClick={() => abrir()}>
            <Plus className="h-4 w-4" aria-hidden /> Novo plano
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-xs text-obra-suave">
              <tr>
                <th className="py-1">Plano</th>
                <th className="py-1 text-right">Mensal</th>
                <th className="py-1 text-right">Anual</th>
                <th className="py-1 text-right">Usuários</th>
                <th className="py-1 text-right">Empreend.</th>
                <th className="py-1 text-right">GB</th>
                <th className="py-1 text-right">BIM</th>
                <th className="py-1 text-right">Módulos</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {planos.map((p) => (
                <tr
                  key={p.id}
                  className={`border-t border-obra-borda ${p.ativo ? "" : "opacity-50"}`}
                >
                  <td className="py-2 font-bold text-obra-grafite">{p.nome}</td>
                  <td className="py-2 text-right">{moeda(p.preco_mensal)}</td>
                  <td className="py-2 text-right">{moeda(p.preco_anual)}</td>
                  <td className="py-2 text-right">{p.max_usuarios ?? "∞"}</td>
                  <td className="py-2 text-right">{p.max_empreendimentos ?? "∞"}</td>
                  <td className="py-2 text-right">{p.armazenamento_gb ?? "∞"}</td>
                  <td className="py-2 text-right">{p.max_modelos_bim ?? "∞"}</td>
                  <td className="py-2 text-right">
                    {pm.filter((x) => x.plano_id === p.id).length}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3 text-xs"
                      onClick={() => abrir(p)}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>

      {edit && (
        <Secao titulo={edit.id ? `Editar ${edit.nome}` : "Novo plano"}>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="obra-label">
              Nome
              <input
                className="obra-input mt-1"
                value={edit.nome}
                onChange={(e) => setEdit({ ...edit, nome: e.target.value })}
              />
            </label>
            <label className="obra-label md:col-span-2">
              Descrição
              <input
                className="obra-input mt-1"
                value={edit.descricao}
                onChange={(e) => setEdit({ ...edit, descricao: e.target.value })}
              />
            </label>
            {campoNum("preco_mensal", "Preço mensal (R$)")}
            {campoNum("preco_anual", "Preço anual (R$)")}
            <label className="obra-label">
              Ordem
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                value={edit.ordem}
                onChange={(e) => setEdit({ ...edit, ordem: Number(e.target.value) || 0 })}
              />
            </label>
            {campoNum("max_usuarios", "Máx. usuários")}
            {campoNum("max_empreendimentos", "Máx. empreendimentos")}
            {campoNum("armazenamento_gb", "Armazenamento (GB)")}
            {campoNum("max_modelos_bim", "Máx. modelos BIM")}
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={edit.ativo}
                onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })}
              />
              Plano ativo (aparece para novas assinaturas)
            </label>
          </div>
          <fieldset className="space-y-1">
            <legend className="obra-label">Módulos incluídos</legend>
            <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {catalogo
                .filter((m) => !m.essencial)
                .map((m) => (
                  <label
                    key={m.chave}
                    className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm hover:bg-obra-fundo"
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={edit.modulos.includes(m.chave)}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          modulos: e.target.checked
                            ? [...edit.modulos, m.chave]
                            : edit.modulos.filter((x) => x !== m.chave),
                        })
                      }
                    />
                    <span className={m.ativo_na_plataforma ? "" : "text-obra-suave"}>
                      {m.nome}
                      {!m.ativo_na_plataforma ? " (desligado)" : ""}
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
          {afetados !== null && (
            <p
              className="rounded-xl bg-obra-bege p-3 text-sm font-bold text-obra-grafite"
              role="alert"
            >
              {afetados === 0
                ? "Nenhum assinante usa este plano."
                : `${afetados} ${afetados === 1 ? "assinante será afetado" : "assinantes serão afetados"} na hora.`}{" "}
              Confirma?
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn flex-1"
              onClick={() => void salvar(afetados !== null)}
            >
              {afetados !== null ? "Confirmar e salvar" : "Salvar plano"}
            </button>
            <button type="button" className="obra-btn-claro px-4" onClick={() => setEdit(null)}>
              Cancelar
            </button>
          </div>
        </Secao>
      )}
    </div>
  );
}
