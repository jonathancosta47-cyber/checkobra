import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, FileUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia, useSuperAdmin } from "@/components/AcessoConfig";
import { rotuloReferencia } from "@/lib/sinapi";
import {
  analiticoDaComposicao,
  apagarInsumoEmpresa,
  apagarReferencia,
  buscarSinapi,
  listarInsumosEmpresa,
  listarReferencias,
  salvarInsumoEmpresa,
  type InsumoEmpresa,
  type ItemBusca,
  type LinhaAnalitico,
  type Referencia,
} from "@/lib/sinapi-store";
import { multiplicar, qtd7, centavos, quantidade, reais } from "@/lib/moeda";

export const Route = createFileRoute("/configuracoes/sinapi")({
  head: () => ({ meta: [{ title: "Base SINAPI — CheckObra" }] }),
  component: Page,
});

function Page() {
  const [aba, setAba] = useState<"sinapi" | "empresa">("sinapi");
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia>
          <div className="obra-card p-2">
            <Pilulas
              label="Base"
              opcoes={[
                { v: "sinapi" as const, l: "SINAPI" },
                { v: "empresa" as const, l: "Insumos da empresa" },
              ]}
              valor={aba}
              onChange={setAba}
            />
          </div>
          {aba === "sinapi" ? <BaseSinapi /> : <InsumosEmpresa />}
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function BaseSinapi() {
  const superAdmin = useSuperAdmin();
  const [refs, setRefs] = useState<Referencia[] | null>(null);
  const [refId, setRefId] = useState("");
  const [termo, setTermo] = useState("");
  const [tipo, setTipo] = useState<"todos" | "insumo" | "composicao">("todos");
  const [res, setRes] = useState<ItemBusca[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    listarReferencias()
      .then((l) => {
        setRefs(l);
        setRefId((id) => id || l[0]?.id || "");
      })
      .catch(() => setErro("Não foi possível carregar as referências."));
  }, []);

  const buscar = async () => {
    if (!refId || !termo.trim()) return;
    setBuscando(true);
    setErro("");
    try {
      setRes(await buscarSinapi(refId, termo, tipo));
      setAberta(null);
    } catch {
      setErro("Não foi possível buscar. Verifique a internet.");
    } finally {
      setBuscando(false);
    }
  };

  if (!refs)
    return <p className="obra-card p-4 text-center text-obra-suave">{erro || "Carregando…"}</p>;
  if (!refs.length)
    return (
      <div className="obra-card space-y-3 p-5 text-center">
        <p className="font-extrabold text-obra-grafite">Nenhuma referência SINAPI importada</p>
        <p className="text-sm text-obra-suave">
          {superAdmin
            ? "Importe o relatório mensal da Caixa em Configurações › Importações › Base SINAPI."
            : "Peça ao super admin do CheckObra para importar o relatório mensal da Caixa."}
        </p>
        {superAdmin && (
          <Link to="/configuracoes/importacoes/sinapi" className="obra-btn">
            <FileUp className="h-5 w-5" aria-hidden /> Importar base SINAPI
          </Link>
        )}
      </div>
    );

  return (
    <>
      <section className="obra-card space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-extrabold text-obra-grafite">Referências importadas</h2>
          {superAdmin && (
            <Link to="/configuracoes/importacoes/sinapi" className="obra-link text-sm">
              Importar
            </Link>
          )}
        </div>
        <ul className="divide-y divide-obra-borda text-sm">
          {refs.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-bold text-obra-grafite">{rotuloReferencia(r)}</p>
                <p className="text-xs text-obra-suave">
                  {r.total_insumos.toLocaleString("pt-BR")} insumos ·{" "}
                  {r.total_composicoes.toLocaleString("pt-BR")} composições ·{" "}
                  {r.total_itens.toLocaleString("pt-BR")} itens analíticos
                </p>
              </div>
              {superAdmin && (
                <button
                  type="button"
                  className="obra-icone-btn shrink-0"
                  aria-label={`Apagar ${rotuloReferencia(r)}`}
                  onClick={async () => {
                    if (!window.confirm(`Apagar a referência ${rotuloReferencia(r)}?`)) return;
                    try {
                      await apagarReferencia(r.id);
                      setRefs((l) => l?.filter((x) => x.id !== r.id) ?? l);
                    } catch {
                      setErro("Não foi possível apagar.");
                    }
                  }}
                >
                  <Trash2 className="h-5 w-5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Buscar no SINAPI">
        <label className="block">
          <span className="obra-label">Referência</span>
          <select className="field w-full" value={refId} onChange={(e) => setRefId(e.target.value)}>
            {refs.map((r) => (
              <option key={r.id} value={r.id}>
                {rotuloReferencia(r)}
              </option>
            ))}
          </select>
        </label>
        <Pilulas
          label="Tipo"
          opcoes={[
            { v: "todos" as const, l: "Tudo" },
            { v: "insumo" as const, l: "Insumos" },
            { v: "composicao" as const, l: "Composições" },
          ]}
          valor={tipo}
          onChange={setTipo}
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar();
          }}
        >
          <input
            className="obra-input flex-1"
            placeholder="Código ou descrição (ex.: 87292 ou argamassa)"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            aria-label="Código ou descrição"
          />
          <button
            type="submit"
            className="obra-btn shrink-0"
            disabled={buscando}
            aria-label="Buscar"
          >
            <Search className="h-5 w-5" aria-hidden />
          </button>
        </form>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {res && (
          <ul className="divide-y divide-obra-borda">
            {res.length === 0 && (
              <li className="py-4 text-center text-sm text-obra-suave">Nada encontrado.</li>
            )}
            {res.map((i) => {
              const chave = `${i.tipo}-${i.codigo}`;
              const abre = i.tipo === "composicao";
              return (
                <li key={chave} className="py-2">
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-start gap-2 text-left disabled:cursor-default"
                    disabled={!abre}
                    aria-expanded={abre ? aberta === chave : undefined}
                    onClick={() => setAberta((a) => (a === chave ? null : chave))}
                  >
                    {abre ? (
                      aberta === chave ? (
                        <ChevronDown
                          className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave"
                          aria-hidden
                        />
                      ) : (
                        <ChevronRight
                          className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave"
                          aria-hidden
                        />
                      )
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <Etiqueta tom={i.tipo === "insumo" ? "aberta" : "andamento"}>
                          {i.tipo === "insumo" ? "Insumo" : "Composição"}
                        </Etiqueta>
                        <span className="font-mono text-xs text-obra-suave">{i.codigo}</span>
                      </span>
                      <span className="mt-1 block text-sm font-bold text-obra-grafite">
                        {i.descricao}
                      </span>
                      <span className="block text-xs text-obra-suave">
                        {i.unidade} · {i.classe || "—"}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-extrabold text-obra-grafite">
                      {reais(i.custo)}
                    </span>
                  </button>
                  {aberta === chave && <Analitico referenciaId={refId} codigo={i.codigo} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function Analitico({ referenciaId, codigo }: { referenciaId: string; codigo: string }) {
  const [linhas, setLinhas] = useState<LinhaAnalitico[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    analiticoDaComposicao(referenciaId, codigo)
      .then(setLinhas)
      .catch(() => setErro(true));
  }, [referenciaId, codigo]);
  if (erro) return <p className="obra-alerta-erro mt-2">Não foi possível carregar o analítico.</p>;
  if (!linhas) return <p className="mt-2 text-sm text-obra-suave">Carregando o analítico…</p>;
  if (!linhas.length)
    return <p className="mt-2 text-sm text-obra-suave">Sem analítico nesta referência.</p>;
  return (
    <div className="mt-2 overflow-x-auto rounded-xl border border-obra-borda">
      <table className="w-full min-w-[560px] text-xs">
        <thead className="bg-obra-bege text-left">
          <tr>
            <th className="px-2 py-1.5">Tipo</th>
            <th className="px-2 py-1.5">Código</th>
            <th className="px-2 py-1.5">Descrição</th>
            <th className="px-2 py-1.5">Un.</th>
            <th className="px-2 py-1.5 text-right">Coeficiente</th>
            <th className="px-2 py-1.5 text-right">Custo unit.</th>
            <th className="px-2 py-1.5 text-right">Custo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, k) => (
            <tr key={k} className="border-t border-obra-borda">
              <td className="px-2 py-1">{l.tipo === "insumo" ? "Insumo" : "Composição"}</td>
              <td className="px-2 py-1 font-mono">{l.codigo}</td>
              <td className="px-2 py-1">{l.descricao}</td>
              <td className="px-2 py-1">{l.unidade}</td>
              <td className="px-2 py-1 text-right">{quantidade(l.coeficiente)}</td>
              <td className="px-2 py-1 text-right">{reais(l.custoUnitario)}</td>
              <td className="px-2 py-1 text-right">
                {l.custoUnitario === null
                  ? "—"
                  : reais(multiplicar(qtd7(l.coeficiente), centavos(l.custoUnitario)))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const vazio = (): Omit<InsumoEmpresa, "id"> => ({
  tipo: "insumo",
  codigo: "",
  descricao: "",
  unidade: "",
  classe: "",
  preco: null,
  fonte: "COTACAO",
  observacao: "",
});

function InsumosEmpresa() {
  const [lista, setLista] = useState<InsumoEmpresa[] | null>(null);
  const [termo, setTermo] = useState("");
  const [editando, setEditando] = useState<{
    id: string | null;
    d: Omit<InsumoEmpresa, "id">;
  } | null>(null);
  const [erro, setErro] = useState("");
  const [precoTxt, setPrecoTxt] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      listarInsumosEmpresa(termo)
        .then(setLista)
        .catch(() => setErro("Não foi possível carregar os insumos da empresa."));
    }, 250);
    return () => clearTimeout(t);
  }, [termo]);

  const abrir = (id: string | null, d: Omit<InsumoEmpresa, "id">) => {
    setEditando({ id, d });
    setPrecoTxt(d.preco === null ? "" : String(d.preco).replace(".", ","));
    setErro("");
  };

  const salvar = async () => {
    if (!editando) return;
    const { d } = editando;
    if (!d.codigo.trim() || !d.descricao.trim()) {
      setErro("Informe o código e a descrição.");
      return;
    }
    const preco = precoTxt.trim()
      ? Number(centavos(precoTxt.replace(/\./g, "").replace(",", "."))) / 100
      : null;
    try {
      const salvo = await salvarInsumoEmpresa(editando.id, { ...d, preco });
      setLista((l) => {
        const sem = (l ?? []).filter((x) => x.id !== salvo.id);
        return [...sem, salvo].sort((a, b) =>
          a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
        );
      });
      setEditando(null);
    } catch (e) {
      setErro(
        e instanceof Error && /duplicate|unique/i.test(e.message)
          ? "Já existe um item com esse código."
          : "Não foi possível salvar.",
      );
    }
  };

  return (
    <section className="obra-card space-y-3 p-4">
      <p className="text-sm text-obra-suave">
        Insumos e composições próprios da empresa (cotações), para o que não está no SINAPI. Só a
        sua empresa vê.
      </p>
      <div className="flex gap-2">
        <input
          className="obra-input flex-1"
          placeholder="Buscar por código ou descrição"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          aria-label="Buscar insumos da empresa"
        />
        <button type="button" className="obra-btn shrink-0" onClick={() => abrir(null, vazio())}>
          <Plus className="h-5 w-5" aria-hidden /> Novo
        </button>
      </div>
      {erro && !editando && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {editando && (
        <div className="space-y-3 rounded-2xl border border-obra-laranja p-3">
          <div className="flex items-center justify-between">
            <strong className="text-obra-grafite">{editando.id ? "Editar" : "Novo item"}</strong>
            <button
              type="button"
              className="obra-icone-btn"
              aria-label="Fechar"
              onClick={() => setEditando(null)}
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <Pilulas
            label="Tipo"
            opcoes={[
              { v: "insumo" as const, l: "Insumo" },
              { v: "composicao" as const, l: "Composição" },
            ]}
            valor={editando.d.tipo}
            onChange={(v) => setEditando({ ...editando, d: { ...editando.d, tipo: v } })}
          />
          <div className="grid grid-cols-2 gap-2">
            <Campo
              rotulo="Código *"
              valor={editando.d.codigo}
              onChange={(v) => setEditando({ ...editando, d: { ...editando.d, codigo: v } })}
            />
            <Campo
              rotulo="Unidade"
              valor={editando.d.unidade}
              onChange={(v) => setEditando({ ...editando, d: { ...editando.d, unidade: v } })}
            />
          </div>
          <Campo
            rotulo="Descrição *"
            valor={editando.d.descricao}
            onChange={(v) => setEditando({ ...editando, d: { ...editando.d, descricao: v } })}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">Classe</span>
              <select
                className="field w-full"
                value={editando.d.classe}
                onChange={(e) =>
                  setEditando({ ...editando, d: { ...editando.d, classe: e.target.value } })
                }
              >
                <option value="">—</option>
                <option value="MATERIAL">Material</option>
                <option value="MAO DE OBRA">Mão de obra</option>
                <option value="EQUIPAMENTO">Equipamento</option>
                <option value="SERVICOS">Serviços</option>
              </select>
            </label>
            <Campo
              rotulo="Preço (R$)"
              valor={precoTxt}
              onChange={setPrecoTxt}
              inputMode="decimal"
            />
          </div>
          <Pilulas
            label="Fonte"
            opcoes={[
              { v: "COTACAO" as const, l: "Cotação" },
              { v: "PROPRIO" as const, l: "Próprio" },
            ]}
            valor={editando.d.fonte}
            onChange={(v) => setEditando({ ...editando, d: { ...editando.d, fonte: v } })}
          />
          <Campo
            rotulo="Observação"
            valor={editando.d.observacao}
            onChange={(v) => setEditando({ ...editando, d: { ...editando.d, observacao: v } })}
          />
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <button type="button" className="obra-btn w-full" onClick={() => void salvar()}>
            Salvar
          </button>
        </div>
      )}
      {!lista ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : lista.length === 0 ? (
        <p className="py-4 text-center text-sm text-obra-suave">Nenhum item cadastrado.</p>
      ) : (
        <ul className="divide-y divide-obra-borda">
          {lista.map((i) => (
            <li key={i.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-obra-grafite">
                  <span className="font-mono text-xs text-obra-suave">{i.codigo}</span>{" "}
                  {i.descricao}
                </p>
                <p className="text-xs text-obra-suave">
                  {i.tipo === "insumo" ? "Insumo" : "Composição"} · {i.unidade || "—"} ·{" "}
                  {i.fonte === "COTACAO" ? "Cotação" : "Próprio"} · {reais(i.preco)}
                </p>
              </div>
              <button
                type="button"
                className="obra-icone-btn"
                aria-label={`Editar ${i.codigo}`}
                onClick={() => abrir(i.id, i)}
              >
                <Pencil className="h-5 w-5" aria-hidden />
              </button>
              <button
                type="button"
                className="obra-icone-btn"
                aria-label={`Apagar ${i.codigo}`}
                onClick={async () => {
                  if (!window.confirm(`Apagar ${i.codigo} — ${i.descricao}?`)) return;
                  try {
                    await apagarInsumoEmpresa(i.id);
                    setLista((l) => l?.filter((x) => x.id !== i.id) ?? l);
                  } catch {
                    setErro("Não foi possível apagar.");
                  }
                }}
              >
                <Trash2 className="h-5 w-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Campo({
  rotulo,
  valor,
  onChange,
  inputMode,
}: {
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
  inputMode?: "decimal";
}) {
  return (
    <label className="block">
      <span className="obra-label">{rotulo}</span>
      <input
        className="obra-input"
        value={valor}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
