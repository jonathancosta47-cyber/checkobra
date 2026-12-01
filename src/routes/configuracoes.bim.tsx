import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import {
  apagarRegraBim,
  atualizarRegraBim,
  inserirRegrasBim,
  listarMapaBim,
  type RegraMapaBim,
} from "@/lib/bim-store";
import { MAPA_PADRAO, problemaDaRegra, type RegraMapa } from "@/lib/bim-estrutura";
import { rotuloCategoria } from "@/lib/bim";
import { ATIVIDADES, nomeFrente, rotuloAtividade } from "@/lib/sequenciamento";

export const Route = createFileRoute("/configuracoes/bim")({
  head: () => ({ meta: [{ title: "BIM — Configurações — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro configuram o BIM.">
          <Mapa />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

const CATEGORIAS = [...new Set(MAPA_PADRAO.map((r) => r.categoria))];

function SeletorAtividade({
  valor,
  onChange,
  rotulo,
}: {
  valor: string;
  onChange: (v: string) => void;
  rotulo: string;
}) {
  const grupos = useMemo(() => {
    const m = new Map<string, { codigo: string; nome: string }[]>();
    for (const a of ATIVIDADES)
      m.set(a.frente, [...(m.get(a.frente) ?? []), { codigo: a.codigo, nome: a.nome }]);
    return [...m.entries()];
  }, []);
  return (
    <select
      className="obra-input"
      aria-label={rotulo}
      value={valor}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Escolha a atividade</option>
      {valor && !ATIVIDADES.some((a) => a.codigo === valor) && (
        <option value={valor}>{rotuloAtividade(valor)}</option>
      )}
      {grupos.map(([f, lista]) => (
        <optgroup key={f} label={nomeFrente(f)}>
          {lista.map((a) => (
            <option key={a.codigo} value={a.codigo}>
              {a.nome}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Mapa() {
  const [regras, setRegras] = useState<RegraMapaBim[] | null>(null);
  const [nova, setNova] = useState<RegraMapa>({
    categoria: "IFCWALL",
    palavras: "",
    atividade: "",
  });
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(
    () =>
      listarMapaBim()
        .then(setRegras)
        .catch(() => setMsg({ tipo: "erro", texto: "Não foi possível carregar o mapa." })),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const executar = async (fn: () => Promise<void>, ok?: string) => {
    setOcupado(true);
    setMsg(null);
    try {
      await fn();
      await carregar();
      if (ok) setMsg({ tipo: "ok", texto: ok });
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível salvar. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };
  const padraoParaBanco = () =>
    inserirRegrasBim(
      MAPA_PADRAO.map((r, k) => ({
        categoria_ifc: r.categoria,
        palavras: r.palavras,
        atividade_codigo: r.atividade,
        ordem: k + 1,
      })),
    );

  if (!regras)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        {msg?.texto ?? "Carregando…"}
      </p>
    );
  const personalizado = regras.length > 0;
  const lista: (RegraMapa & { id?: string })[] = personalizado
    ? regras.map((r) => ({
        id: r.id,
        categoria: r.categoria_ifc,
        palavras: r.palavras,
        atividade: r.atividade_codigo,
      }))
    : MAPA_PADRAO;

  return (
    <>
      <section className="obra-card space-y-3 p-4" aria-label="Mapa categoria IFC → atividade">
        <h2 className="font-extrabold text-obra-grafite">
          Categoria IFC → atividade do sequenciamento
        </h2>
        <p className="text-sm text-obra-suave">
          Usado para colorir o modelo pelo Last Planner, FVS e orçamento: cada elemento recebe a
          atividade da sua categoria. Regras com palavras (separadas por |) valem quando o nome ou o
          tipo do elemento as contém e vêm antes da regra geral.
        </p>
        {!personalizado && (
          <div className="space-y-2 rounded-2xl bg-obra-bege p-3">
            <p className="text-sm text-obra-grafite">Sua empresa usa o mapa padrão abaixo.</p>
            <button
              type="button"
              className="obra-btn-claro w-full text-sm"
              disabled={ocupado}
              onClick={() => void executar(padraoParaBanco, "Mapa pronto para editar.")}
            >
              Personalizar o mapa
            </button>
          </div>
        )}
        <ul className="divide-y divide-obra-borda">
          {lista.map((r, k) => (
            <li key={r.id ?? k} className="space-y-1 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-sm">
                  <b className="text-obra-grafite">{rotuloCategoria(r.categoria)}</b>{" "}
                  <span className="text-xs text-obra-suave">{r.categoria}</span>
                </span>
                {r.id && (
                  <button
                    type="button"
                    className="obra-icone-btn text-obra-nc"
                    aria-label={`Apagar regra de ${rotuloCategoria(r.categoria)}`}
                    disabled={ocupado}
                    onClick={() => void executar(() => apagarRegraBim(r.id!))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              {r.id ? (
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  <input
                    className="obra-input"
                    aria-label="Palavras do nome/tipo"
                    placeholder="Qualquer elemento da categoria"
                    defaultValue={r.palavras}
                    onBlur={(e) =>
                      e.target.value !== r.palavras &&
                      void executar(() =>
                        atualizarRegraBim(r.id!, { palavras: e.target.value.trim() }),
                      )
                    }
                  />
                  <SeletorAtividade
                    rotulo="Atividade"
                    valor={r.atividade}
                    onChange={(v) =>
                      v && void executar(() => atualizarRegraBim(r.id!, { atividade_codigo: v }))
                    }
                  />
                </div>
              ) : (
                <p className="text-xs text-obra-suave">
                  {r.palavras ? `com “${r.palavras.replace(/\|/g, "”, “")}” → ` : "→ "}
                  <b className="text-obra-grafite">{rotuloAtividade(r.atividade)}</b>
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      {personalizado && (
        <section className="obra-card space-y-2 p-4" aria-label="Nova regra">
          <h2 className="font-extrabold text-obra-grafite">Nova regra</h2>
          <label className="obra-label">
            Categoria IFC
            <input
              className="obra-input mt-1"
              list="bim-categorias"
              value={nova.categoria}
              onChange={(e) => setNova({ ...nova, categoria: e.target.value.toUpperCase() })}
            />
            <datalist id="bim-categorias">
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {rotuloCategoria(c)}
                </option>
              ))}
            </datalist>
          </label>
          <label className="obra-label">
            Palavras do nome/tipo (opcional)
            <input
              className="obra-input mt-1"
              placeholder="ex.: drywall|gesso acartonado"
              value={nova.palavras}
              onChange={(e) => setNova({ ...nova, palavras: e.target.value })}
            />
          </label>
          <SeletorAtividade
            rotulo="Atividade da nova regra"
            valor={nova.atividade}
            onChange={(v) => setNova({ ...nova, atividade: v })}
          />
          <button
            type="button"
            className="obra-btn w-full text-sm"
            disabled={ocupado}
            onClick={() => {
              const p = problemaDaRegra(nova, lista);
              if (p) return setMsg({ tipo: "erro", texto: p });
              void executar(async () => {
                await inserirRegrasBim([
                  {
                    categoria_ifc: nova.categoria.trim().toUpperCase(),
                    palavras: nova.palavras.trim(),
                    atividade_codigo: nova.atividade,
                    ordem: 0, // regras novas vêm antes das gerais
                  },
                ]);
                setNova({ categoria: nova.categoria, palavras: "", atividade: "" });
              }, "Regra incluída.");
            }}
          >
            <Plus className="h-4 w-4" aria-hidden /> Incluir regra
          </button>
        </section>
      )}
      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "obra-aviso"}
        >
          {msg.texto}
        </p>
      )}
    </>
  );
}
