// "Colorir por" no visualizador: Last Planner (4D, com linha do tempo planejado x real e
// "reproduzir" semana a semana), FVS, AT e orçamento. Legenda sempre visível; no 4D, opção de
// deixar o não iniciado "fantasma" (transparente).
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleDashed,
  Clock,
  Palette,
  Pause,
  Play,
} from "lucide-react";
import type { InfoModelo, Visualizador } from "@/lib/bim-visualizador";
import type { ModeloBim } from "@/lib/bim-store";
import { arvorePorPavimento } from "@/lib/bim";
import {
  COR_SEM_VALOR,
  COR_SITUACAO_4D,
  COR_SITUACAO_AT,
  COR_SITUACAO_FVS,
  coresAt,
  coresFvs,
  coresLastPlanner,
  coresOrcamento,
  ESCALA_ORCAMENTO,
  ROTULO_SITUACAO_4D,
  ROTULO_SITUACAO_AT,
  ROTULO_SITUACAO_FVS,
  semanasDoPlano,
  type ChamadoMin,
  type Contexto4d,
  type ElementoBim,
  type FvsMin,
  type Modo4d,
  type Situacao4d,
} from "@/lib/bim-4d";
import { dataBr, inicioDaSemana, somarDias } from "@/lib/last-planner";

type Tipo = "nenhum" | "lp" | "fvs" | "at" | "orc";
const TIPOS: { v: Tipo; l: string }[] = [
  { v: "nenhum", l: "Cores do modelo" },
  { v: "lp", l: "Last Planner (4D)" },
  { v: "fvs", l: "FVS" },
  { v: "at", l: "Assistência técnica" },
  { v: "orc", l: "Orçamento" },
];
const ICONE_4D: Record<Situacao4d, typeof Circle> = {
  concluido: CheckCircle2,
  andamento: Clock,
  atrasado: AlertTriangle,
  nao_iniciado: CircleDashed,
  sem_tarefa: Circle,
};

interface Base {
  ctx: Contexto4d;
  elementos: Record<string, ElementoBim[]>;
  ligados: number;
  totalPavimentos: number;
}

export function ColorirPor({
  viz,
  modelos,
  infos,
  hoje,
}: {
  viz: Visualizador | null;
  modelos: ModeloBim[];
  infos: Record<string, InfoModelo>;
  hoje: string;
}) {
  const [tipo, setTipo] = useState<Tipo>("nenhum");
  const [aberto, setAberto] = useState(false);
  const [base, setBase] = useState<Base | null>(null);
  const [fvs, setFvs] = useState<FvsMin[] | null>(null);
  const [chamados, setChamados] = useState<ChamadoMin[] | null>(null);
  const [orc, setOrc] = useState<{ valores: Map<string, bigint>; orcamento: string | null } | null>(
    null,
  );
  const [carregando, setCarregando] = useState("");
  const [erro, setErro] = useState("");
  const [modo4d, setModo4d] = useState<Modo4d>("real");
  const [fantasma, setFantasma] = useState(false);
  const [semana, setSemana] = useState<number | null>(null);
  const [tocando, setTocando] = useState(false);
  const [contagem, setContagem] = useState<Map<string, number>>(new Map());
  const empId = modelos[0]?.empreendimento_id;
  const prontos = modelos.filter((m) => infos[m.id]);

  // dados comuns (elementos com pavimento e atividade, tarefas e vínculos): na 1ª escolha
  useEffect(() => {
    if (tipo === "nenhum" || base || !viz || !empId || !prontos.length) return;
    let vivo = true;
    setCarregando("Ligando o modelo ao planejamento…");
    void (async () => {
      try {
        const { contextoDasCores } = await import("@/lib/bim-cores-store");
        const c = await contextoDasCores(
          empId,
          prontos.map((m) => m.id),
        );
        const elementos: Record<string, ElementoBim[]> = {};
        for (const m of prontos) {
          const info = infos[m.id]!;
          const storeyDe = new Map<number, number>();
          for (const g of arvorePorPavimento(info.arvore, info.pavimentos, (x) =>
            info.categoriaDe.get(x),
          ))
            for (const id of g.ids) storeyDe.set(id, Number(g.chave.split(":")[1]));
          const ids = [...info.categoriaDe.keys()];
          const { nomes, guids } = await viz.nomesEGuids(m.id, ids);
          elementos[m.id] = c.elementos({
            modeloId: m.id,
            itens: ids.map((id, k) => ({
              localId: id,
              categoria: info.categoriaDe.get(id) ?? "",
              nomeTipo: nomes[k] ?? "",
              globalId: guids[k] ?? "",
              storeyLocalId: storeyDe.get(id) ?? null,
            })),
          });
        }
        if (vivo)
          setBase({
            ctx: c.ctx,
            elementos,
            ligados: c.ligados,
            totalPavimentos: c.totalPavimentos,
          });
      } catch (e) {
        console.error("Colorir por:", e);
        if (vivo) setErro("Não foi possível carregar o planejamento. Verifique a internet.");
      } finally {
        if (vivo) setCarregando("");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [tipo, base, viz, empId, prontos.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // dados de cada tipo, sob demanda
  useEffect(() => {
    if (!empId) return;
    const carregar = async () => {
      const s = await import("@/lib/bim-cores-store");
      if (tipo === "fvs" && !fvs) setFvs(await s.fvsDoEmpreendimento(empId));
      if (tipo === "at" && !chamados) setChamados(await s.chamadosDoEmpreendimento(empId));
      if (tipo === "orc" && !orc) setOrc(await s.valorPorAtividade(empId));
    };
    carregar().catch(() => setErro("Não foi possível carregar os dados. Verifique a internet."));
  }, [tipo, empId, fvs, chamados, orc]);

  const semanas = useMemo(() => (base ? semanasDoPlano(base.ctx.tarefas, hoje) : []), [base, hoje]);
  const idxHoje = Math.max(0, semanas.indexOf(inicioDaSemana(hoje)));
  const idx =
    semana ??
    (semanas.length ? (semanas.includes(inicioDaSemana(hoje)) ? idxHoje : semanas.length - 1) : 0);
  const dataDaVista = semana === null ? hoje : somarDias(semanas[idx] ?? hoje, 6);

  // reproduzir semana a semana
  const relogio = useRef<number | null>(null);
  useEffect(() => {
    if (!tocando) return;
    relogio.current = window.setInterval(() => {
      setSemana((s) => {
        const atual = s ?? 0;
        if (atual >= semanas.length - 1) {
          setTocando(false);
          return atual;
        }
        return atual + 1;
      });
    }, 1100);
    return () => {
      if (relogio.current) window.clearInterval(relogio.current);
    };
  }, [tocando, semanas.length]);

  // aplicar as cores
  useEffect(() => {
    if (!viz) return;
    if (tipo === "nenhum") {
      void viz.limparCores();
      setContagem(new Map());
      return;
    }
    if (!base) return;
    if ((tipo === "fvs" && !fvs) || (tipo === "at" && !chamados) || (tipo === "orc" && !orc))
      return;
    const total = new Map<string, number>();
    void (async () => {
      for (const m of prontos) {
        const els = base.elementos[m.id] ?? [];
        let grupos: Map<string, number[]>;
        let fant: number[] = [];
        if (tipo === "lp") {
          const g = coresLastPlanner(els, base.ctx, dataDaVista, hoje, modo4d);
          grupos = new Map();
          for (const [sit, ids] of g) {
            total.set(sit, (total.get(sit) ?? 0) + ids.length);
            if (fantasma && sit === "nao_iniciado") fant = ids;
            else grupos.set(COR_SITUACAO_4D[sit], ids);
          }
        } else if (tipo === "fvs") {
          const g = coresFvs(els, fvs!, base.ctx);
          grupos = new Map([...g].map(([k, ids]) => [COR_SITUACAO_FVS[k], ids]));
          for (const [k, ids] of g) total.set(k, (total.get(k) ?? 0) + ids.length);
        } else if (tipo === "at") {
          const g = coresAt(els, chamados!, base.ctx);
          grupos = new Map([...g].map(([k, ids]) => [COR_SITUACAO_AT[k], ids]));
          for (const [k, ids] of g) total.set(k, (total.get(k) ?? 0) + ids.length);
        } else {
          grupos = coresOrcamento(els, orc!.valores);
          for (const [k, ids] of grupos) total.set(k, (total.get(k) ?? 0) + ids.length);
        }
        await viz.colorir(m.id, grupos, fant);
      }
      setContagem(total);
    })();
  }, [tipo, base, fvs, chamados, orc, modo4d, fantasma, dataDaVista, viz]); // eslint-disable-line react-hooks/exhaustive-deps

  const legenda: { chave: string; cor: string; rotulo: string; Icone?: typeof Circle }[] =
    tipo === "lp"
      ? (Object.keys(ROTULO_SITUACAO_4D) as Situacao4d[]).map((k) => ({
          chave: k,
          cor: COR_SITUACAO_4D[k],
          rotulo: ROTULO_SITUACAO_4D[k] + (k === "nao_iniciado" && fantasma ? " (fantasma)" : ""),
          Icone: ICONE_4D[k],
        }))
      : tipo === "fvs"
        ? (Object.keys(ROTULO_SITUACAO_FVS) as (keyof typeof ROTULO_SITUACAO_FVS)[]).map((k) => ({
            chave: k,
            cor: COR_SITUACAO_FVS[k],
            rotulo: ROTULO_SITUACAO_FVS[k],
          }))
        : tipo === "at"
          ? (Object.keys(ROTULO_SITUACAO_AT) as (keyof typeof ROTULO_SITUACAO_AT)[]).map((k) => ({
              chave: k,
              cor: COR_SITUACAO_AT[k],
              rotulo: ROTULO_SITUACAO_AT[k],
            }))
          : tipo === "orc"
            ? [
                ...ESCALA_ORCAMENTO.map((c, k) => ({
                  chave: c,
                  cor: c,
                  rotulo:
                    k === 0
                      ? "Menor valor"
                      : k === ESCALA_ORCAMENTO.length - 1
                        ? "Maior valor"
                        : "",
                })),
                { chave: COR_SEM_VALOR, cor: COR_SEM_VALOR, rotulo: "Sem valor no orçamento" },
              ]
            : [];

  return (
    <>
      <div className="absolute bottom-3 left-2 z-10 max-w-[calc(100%-1rem)] sm:max-w-sm">
        {aberto ? (
          <div className="space-y-2 rounded-2xl bg-obra-card/95 p-3 shadow-obra">
            <div className="flex items-center gap-2">
              <label className="flex-1 text-xs font-bold text-obra-grafite">
                Colorir por
                <select
                  className="obra-input mt-1"
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value as Tipo);
                    setErro("");
                  }}
                >
                  {TIPOS.map((t) => (
                    <option key={t.v} value={t.v}>
                      {t.l}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="obra-link mt-4 text-xs"
                onClick={() => setAberto(false)}
              >
                Recolher
              </button>
            </div>
            {carregando && <p className="text-xs text-obra-suave">{carregando}</p>}
            {erro && <p className="text-xs font-bold text-obra-nc">{erro}</p>}
            {base && tipo !== "nenhum" && base.ligados < base.totalPavimentos && (
              <p className="text-xs text-obra-laranja-texto">
                {base.totalPavimentos - base.ligados} pavimento(s) do modelo sem ligação com a
                estrutura: ligue em Modelos BIM › Pavimentos para colorir tudo.
              </p>
            )}
            {tipo === "orc" && orc && (
              <p className="text-xs text-obra-suave">
                {orc.orcamento
                  ? `Orçamento vigente: ${orc.orcamento} (valor por atividade).`
                  : "Sem orçamento aprovado vigente."}
              </p>
            )}
            {tipo === "lp" && base && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1" role="group" aria-label="Planejado ou real">
                  {(
                    [
                      ["real", "Real"],
                      ["planejado", "Planejado"],
                    ] as const
                  ).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={modo4d === k}
                      onClick={() => setModo4d(k)}
                      className={`min-h-10 rounded-xl border text-xs font-bold ${modo4d === k ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda text-obra-suave"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="obra-icone-btn shrink-0"
                    aria-label={tocando ? "Pausar" : "Reproduzir semana a semana"}
                    onClick={() => {
                      if (!tocando && (semana === null || idx >= semanas.length - 1)) setSemana(0);
                      setTocando(!tocando);
                    }}
                  >
                    {tocando ? (
                      <Pause className="h-4 w-4" aria-hidden />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, semanas.length - 1)}
                    value={idx}
                    aria-label="Semana"
                    className="min-w-0 flex-1 accent-obra-laranja"
                    onChange={(e) => {
                      setTocando(false);
                      setSemana(Number(e.target.value));
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-obra-grafite">
                    {semana === null
                      ? `Hoje, ${dataBr(hoje)}`
                      : `Semana de ${dataBr(semanas[idx] ?? hoje)}`}
                  </span>
                  {semana !== null && (
                    <button
                      type="button"
                      className="obra-link"
                      onClick={() => {
                        setTocando(false);
                        setSemana(null);
                      }}
                    >
                      Voltar para hoje
                    </button>
                  )}
                </div>
                <label className="flex min-h-10 items-center gap-2 text-xs font-bold text-obra-grafite">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-obra-laranja"
                    checked={fantasma}
                    onChange={(e) => setFantasma(e.target.checked)}
                  />
                  Não iniciado transparente (fantasma)
                </label>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-obra-borda bg-obra-card/95 px-3 text-xs font-bold text-obra-grafite shadow-sm"
            onClick={() => setAberto(true)}
          >
            <Palette className="h-4 w-4" aria-hidden />{" "}
            {tipo === "nenhum" ? "Colorir por…" : TIPOS.find((t) => t.v === tipo)!.l}
          </button>
        )}
        {legenda.length > 0 && (
          <ul
            className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-obra-card/95 px-3 py-2 text-[11px] text-obra-grafite shadow-sm"
            aria-label="Legenda"
          >
            {legenda.map((l) => (
              <li key={l.chave} className="flex items-center gap-1">
                <span
                  className="inline-block h-3 w-3 rounded-sm border border-black/10"
                  style={{ background: l.cor }}
                  aria-hidden
                />
                {l.Icone && <l.Icone className="h-3 w-3" aria-hidden />}
                {l.rotulo}
                {contagem.get(l.chave) ? (
                  <span className="text-obra-suave">({contagem.get(l.chave)})</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
