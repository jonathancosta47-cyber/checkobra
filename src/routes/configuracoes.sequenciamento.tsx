import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, X } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { useSequenciamento } from "@/components/SequenciamentoContext";
import {
  catalogoAtual,
  catalogoPersonalizado,
  novoCodigo,
  ordenarCatalogo,
  podeSerAntecessora,
  problemasDoCatalogo,
  restaurarPadrao,
  type AtividadeCat,
  type Catalogo,
} from "@/lib/sequenciamento";
import { salvarCatalogo } from "@/lib/sequenciamento-store";

export const Route = createFileRoute("/configuracoes/sequenciamento")({
  head: () => ({ meta: [{ title: "Sequenciamento executivo — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro editam o sequenciamento da empresa.">
          <Editor />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

// reescreve as ordens 1..n na ordem da lista
const renumerar = <T extends { ordem: number }>(l: T[]) =>
  l.map((x, k) => ({ ...x, ordem: k + 1 }));

function Editor() {
  const { recarregar } = useSequenciamento();
  const [cat, setCat] = useState<Catalogo>(() => ordenarCatalogo(catalogoAtual()));
  const [frente, setFrente] = useState(
    cat.frentes.find((f) => f.ativo)?.id ?? cat.frentes[0]?.id ?? "",
  );
  const [aberta, setAberta] = useState<string | null>(null);
  const [mostrarInativas, setMostrarInativas] = useState(false);
  const [mudou, setMudou] = useState(false);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const problemas = useMemo(() => problemasDoCatalogo(cat.atividades), [cat.atividades]);

  const alterar = (c: Catalogo) => {
    setCat(c);
    setMudou(true);
    setMsg("");
  };
  const daFrente = cat.atividades
    .filter((a) => a.frente === frente)
    .sort((a, b) => a.ordem - b.ordem);
  const visiveis = daFrente.filter((a) => mostrarInativas || a.ativo);
  const infoFrente = cat.frentes.find((f) => f.id === frente);

  const moverAtividade = (codigo: string, d: -1 | 1) => {
    const lista = [...daFrente];
    const k = lista.findIndex((a) => a.codigo === codigo);
    const alvo = k + d;
    if (alvo < 0 || alvo >= lista.length) return;
    [lista[k], lista[alvo]] = [lista[alvo]!, lista[k]!];
    const novas = new Map(renumerar(lista).map((a) => [a.codigo, a]));
    alterar({ ...cat, atividades: cat.atividades.map((a) => novas.get(a.codigo) ?? a) });
  };
  const moverFrente = (id: string, d: -1 | 1) => {
    const lista = [...cat.frentes].sort((a, b) => a.ordem - b.ordem);
    const k = lista.findIndex((f) => f.id === id);
    const alvo = k + d;
    if (alvo < 0 || alvo >= lista.length) return;
    [lista[k], lista[alvo]] = [lista[alvo]!, lista[k]!];
    alterar({ ...cat, frentes: renumerar(lista) });
  };
  const editarAtividade = (codigo: string, campos: Partial<AtividadeCat>) =>
    alterar({
      ...cat,
      atividades: cat.atividades.map((a) => (a.codigo === codigo ? { ...a, ...campos } : a)),
    });

  return (
    <>
      <section className="obra-card space-y-3 p-4">
        <div>
          <h2 className="text-lg font-extrabold text-obra-grafite">
            Sequenciamento executivo da empresa
          </h2>
          <p className="text-sm text-obra-suave">
            {catalogoPersonalizado()
              ? "Versão da empresa. Organiza o orçamento, o Planejar e as FVS."
              : "Usando o padrão TH. A primeira alteração salva grava a cópia da empresa."}{" "}
            Atividades não são apagadas, só desativadas: os códigos já usados continuam valendo.
          </p>
        </div>
        <label className="block">
          <span className="obra-label">Frente</span>
          <select
            className="field w-full"
            value={frente}
            onChange={(e) => setFrente(e.target.value)}
          >
            {[...cat.frentes]
              .sort((a, b) => a.ordem - b.ordem)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.ordem}. {f.nome}
                  {f.ativo ? "" : " (desativada)"}
                </option>
              ))}
          </select>
        </label>
        {infoFrente && (
          <div className="grid gap-2 rounded-2xl bg-obra-fundo p-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block">
              <span className="obra-label">Nome da frente</span>
              <input
                className="obra-input"
                value={infoFrente.nome}
                onChange={(e) =>
                  alterar({
                    ...cat,
                    frentes: cat.frentes.map((f) =>
                      f.id === frente ? { ...f, nome: e.target.value } : f,
                    ),
                  })
                }
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => moverFrente(frente, -1)}
                aria-label="Subir a frente"
              >
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => moverFrente(frente, 1)}
                aria-label="Descer a frente"
              >
                <ArrowDown className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() =>
                  alterar({
                    ...cat,
                    frentes: cat.frentes.map((f) =>
                      f.id === frente ? { ...f, ativo: !f.ativo } : f,
                    ),
                  })
                }
              >
                {infoFrente.ativo ? "Desativar frente" : "Reativar frente"}
              </button>
            </div>
          </div>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={mostrarInativas}
            onChange={(e) => setMostrarInativas(e.target.checked)}
          />
          Mostrar atividades desativadas
        </label>
      </section>

      <section className="space-y-2" aria-label={`Atividades de ${infoFrente?.nome ?? ""}`}>
        {visiveis.map((a, k) => (
          <div key={a.codigo} className={`obra-card space-y-2 p-3 ${a.ativo ? "" : "opacity-60"}`}>
            <div className="flex items-start gap-2">
              <span className="mt-1 w-7 shrink-0 text-right text-sm font-extrabold text-obra-suave">
                {k + 1}
              </span>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => setAberta(aberta === a.codigo ? null : a.codigo)}
                aria-expanded={aberta === a.codigo}
              >
                <span className="block font-bold text-obra-grafite">{a.nome}</span>
                <span className="block text-xs text-obra-suave">
                  {a.dias} dias · {a.depende.length}{" "}
                  {a.depende.length === 1 ? "antecessora" : "antecessoras"}
                  {a.ativo ? "" : " · desativada"} · <span className="font-mono">{a.codigo}</span>
                </span>
              </button>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className="obra-icone-btn"
                  onClick={() => moverAtividade(a.codigo, -1)}
                  aria-label={`Subir ${a.nome}`}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className="obra-icone-btn"
                  onClick={() => moverAtividade(a.codigo, 1)}
                  aria-label={`Descer ${a.nome}`}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            {aberta === a.codigo && (
              <EditarAtividade
                a={a}
                todas={cat.atividades}
                onMudar={(c) => editarAtividade(a.codigo, c)}
              />
            )}
          </div>
        ))}
        <button
          type="button"
          className="obra-btn-claro w-full"
          onClick={() => {
            const codigo = novoCodigo(
              frente,
              cat.atividades.map((a) => a.codigo),
            );
            const nova: AtividadeCat = {
              codigo,
              frente,
              nome: "Nova atividade",
              depende: daFrente.length ? [daFrente[daFrente.length - 1]!.codigo] : [],
              dias: 5,
              ordem: daFrente.length + 1,
              ativo: true,
            };
            alterar({ ...cat, atividades: [...cat.atividades, nova] });
            setAberta(codigo);
          }}
        >
          <Plus className="h-5 w-5" aria-hidden /> Incluir atividade nesta frente
        </button>
      </section>

      {problemas.length > 0 && (
        <ul
          className="obra-card space-y-1 border-2 border-obra-nc p-3 text-sm text-obra-nc"
          role="alert"
        >
          {problemas.slice(0, 6).map((p) => (
            <li key={p} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {p}
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {msg && (
        <p role="status" className="obra-aviso">
          {msg}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          className="obra-btn-claro"
          onClick={() => {
            if (
              !window.confirm(
                "Restaurar o padrão TH? Frentes e atividades voltam aos nomes, ordem, antecessoras e durações do padrão. As atividades criadas pela empresa ficam desativadas (não são apagadas). Só vale depois de salvar.",
              )
            )
              return;
            alterar(ordenarCatalogo(restaurarPadrao(cat)));
          }}
        >
          <RotateCcw className="h-5 w-5" aria-hidden /> Restaurar padrão
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={!mudou || ocupado || problemas.length > 0}
          onClick={async () => {
            setOcupado(true);
            setErro("");
            try {
              await salvarCatalogo(cat);
              await recarregar();
              setMudou(false);
              setMsg(
                "Sequenciamento salvo. Orçamento, Planejar e FVS passam a seguir esta versão.",
              );
            } catch (e) {
              setErro(
                e instanceof Error && /Ciclo|Antecessora|apagadas/.test(e.message)
                  ? e.message
                  : "Não foi possível salvar.",
              );
            } finally {
              setOcupado(false);
            }
          }}
        >
          Salvar sequenciamento
        </button>
      </div>
    </>
  );
}

function EditarAtividade({
  a,
  todas,
  onMudar,
}: {
  a: AtividadeCat;
  todas: AtividadeCat[];
  onMudar: (c: Partial<AtividadeCat>) => void;
}) {
  const [busca, setBusca] = useState("");
  const opcoes =
    busca.trim().length >= 2
      ? todas
          .filter(
            (x) => !a.depende.includes(x.codigo) && podeSerAntecessora(todas, a.codigo, x.codigo),
          )
          .filter((x) => `${x.nome} ${x.codigo}`.toLowerCase().includes(busca.trim().toLowerCase()))
          .slice(0, 8)
      : [];
  const nome = (c: string) => todas.find((x) => x.codigo === c)?.nome ?? c;
  return (
    <div className="space-y-3 rounded-2xl bg-obra-fundo p-3">
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <label className="block">
          <span className="obra-label">Nome</span>
          <input
            className="obra-input"
            value={a.nome}
            onChange={(e) => onMudar({ nome: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Dias</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="numeric"
            value={a.dias}
            onChange={(e) =>
              onMudar({ dias: Math.min(365, Number(e.target.value.replace(/\D/g, "")) || 0) })
            }
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Nota (condição do fluxograma)</span>
        <input
          className="obra-input"
          value={a.nota ?? ""}
          onChange={(e) => onMudar({ nota: e.target.value })}
        />
      </label>
      <div className="space-y-2">
        <span className="obra-label">Antecessoras</span>
        {a.depende.length === 0 && (
          <p className="text-sm text-obra-suave">
            Nenhuma: pode começar sem esperar outra atividade.
          </p>
        )}
        <ul className="flex flex-wrap gap-2">
          {a.depende.map((d) => (
            <li key={d}>
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-obra-card px-3 py-1 text-left text-sm"
                onClick={() => onMudar({ depende: a.depende.filter((x) => x !== d) })}
                aria-label={`Tirar a antecessora ${nome(d)}`}
              >
                {nome(d)} <X className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <input
          className="obra-input"
          placeholder="Buscar antecessora (sem criar ciclo)"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar antecessora"
        />
        {opcoes.length > 0 && (
          <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda bg-obra-card">
            {opcoes.map((x) => (
              <li key={x.codigo}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm hover:bg-obra-fundo"
                  onClick={() => {
                    onMudar({ depende: [...a.depende, x.codigo] });
                    setBusca("");
                  }}
                >
                  {x.nome} <span className="ml-1 text-xs text-obra-suave">({x.frente})</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn-claro text-sm"
          onClick={() => onMudar({ ativo: !a.ativo })}
        >
          {a.ativo ? "Desativar atividade" : "Reativar atividade"}
        </button>
        <Link
          to="/sequenciamento/$codigo"
          params={{ codigo: a.codigo }}
          className="obra-btn-claro text-sm"
        >
          <ExternalLink className="h-4 w-4" aria-hidden /> Visão da atividade
        </Link>
      </div>
    </div>
  );
}
