import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, ListChecks } from "lucide-react";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { Pagina } from "@/components/modulos";
import type { Empreendimento, Local } from "@/lib/empreendimentos";
import { filhosDe } from "@/lib/empreendimentos";
import { listarLocais } from "@/lib/empreendimentos-store";
import { gerencia } from "@/lib/fvs-db";
import { listarModelos } from "@/lib/fvs-store";
import { atividadesComFvs } from "@/lib/fvs-planejamento";
import { dataBr, hojeLocal, inicioDaSemana } from "@/lib/last-planner";
import { carregarPlanejamento, criarTarefas } from "@/lib/last-planner-store";
import {
  gerarProgramacao,
  resumoProgramacao,
  type LocalProgramacao,
} from "@/lib/programacao-sequencia";
import {
  atividadesDaFrente,
  frenteDe,
  FRENTES,
  passosDaFrente,
  rotuloAtividade,
  type Frente,
} from "@/lib/sequenciamento";

export const Route = createFileRoute("/planejamento/sequencia")({
  // ?local=&atividade= vem do visualizador 3D: já abre a frente, a atividade e o local
  validateSearch: (s: Record<string, unknown>): { local?: string; atividade?: string } => ({
    ...(typeof s["local"] === "string" ? { local: s["local"] } : {}),
    ...(typeof s["atividade"] === "string" ? { atividade: s["atividade"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Programar pelo sequenciamento — Last Planner — CheckObra" }] }),
  component: Page,
});

function Page() {
  const perfil = usePerfil();
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        {gerencia(perfil.papel) ? (
          <ComEmpreendimento>{(emp) => <Programar key={emp.id} emp={emp} />}</ComEmpreendimento>
        ) : (
          <p className="obra-card p-4 text-sm text-obra-suave">
            Só admin e engenheiro programam tarefas.
          </p>
        )}
        <Link to="/planejamento" className="obra-link">
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Voltar ao planejamento
        </Link>
        <Link to="/configuracoes/sequenciamento" className="obra-link ml-3">
          Editar o sequenciamento da empresa
        </Link>
      </div>
    </Pagina>
  );
}

const numero = (nome: string) => {
  const m = nome.match(/\d+/);
  return m ? Number(m[0]) : -1; // sem número (térreo, subsolo) primeiro
};

// Locais que podem receber tarefas, na ordem de execução: por torre, do pavimento mais baixo ao mais alto.
function opcoesDeLocal(locais: Local[]): { local: Local; rotulo: string; grupo: string }[] {
  const torres = filhosDe(locais, null).filter((l) => l.tipo === "torre");
  const varias = torres.length > 1;
  const saida: { local: Local; rotulo: string; grupo: string }[] = [];
  for (const torre of torres) {
    const grupo = torre.nome;
    saida.push({ local: torre, rotulo: `${torre.nome} (inteira)`, grupo });
    const filhos = filhosDe(locais, torre.id);
    const pavs = filhos
      .filter((l) => l.tipo === "pavimento")
      .sort((a, b) => numero(a.nome) - numero(b.nome) || a.ordem - b.ordem);
    for (const p of pavs)
      saida.push({ local: p, rotulo: varias ? `${torre.nome} › ${p.nome}` : p.nome, grupo });
    for (const a of filhos.filter((l) => l.tipo === "area_comum"))
      saida.push({ local: a, rotulo: varias ? `${torre.nome} › ${a.nome}` : a.nome, grupo });
  }
  for (const a of filhosDe(locais, null).filter((l) => l.tipo === "area_comum"))
    saida.push({ local: a, rotulo: a.nome, grupo: "Áreas comuns" });
  return saida;
}

function Programar({ emp }: { emp: Empreendimento }) {
  const navigate = useNavigate();
  const hoje = hojeLocal();
  const doModelo = Route.useSearch();
  const [frente, setFrente] = useState<Frente>(
    () =>
      (doModelo.atividade && (frenteDe(doModelo.atividade) as Frente | undefined)) || "apartamento",
  );
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () => new Set(doModelo.atividade && frenteDe(doModelo.atividade) ? [doModelo.atividade] : []),
  );
  const [dias, setDias] = useState<Record<string, number>>({});
  const [locais, setLocais] = useState<Local[]>([]);
  const [locaisSel, setLocaisSel] = useState<string[]>(() =>
    doModelo.local ? [doModelo.local] : [],
  );
  const [inicio, setInicio] = useState(inicioDaSemana(hoje));
  const [defasagem, setDefasagem] = useState("0");
  const [equipeUnica, setEquipeUnica] = useState(true);
  const [jaProgramadas, setJaProgramadas] = useState<Map<string, number>>(new Map());
  const [comFvs, setComFvs] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listarLocais([emp.id])
      .then(setLocais)
      .catch(() => setLocais([]));
    listarModelos()
      .then((ms) => setComFvs(atividadesComFvs(ms)))
      .catch(() => undefined);
    carregarPlanejamento(emp.id)
      .then((p) => {
        const m = new Map<string, number>();
        for (const t of p.tarefas)
          if (t.codigo_sequencia) m.set(t.codigo_sequencia, (m.get(t.codigo_sequencia) ?? 0) + 1);
        setJaProgramadas(m);
      })
      .catch(() => undefined);
  }, [emp.id]);

  const atividades = atividadesDaFrente(frente);
  const passos = useMemo(() => passosDaFrente(frente), [frente]);
  const opcoes = useMemo(() => opcoesDeLocal(locais), [locais]);
  const infoFrente = FRENTES.find((f) => f.id === frente)!;

  const trocarFrente = (f: Frente) => {
    setFrente(f);
    setMarcadas(new Set());
    setLocaisSel([]);
    setErro("");
  };
  const alternar = (c: string) =>
    setMarcadas((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const alternarLocal = (id: string) =>
    setLocaisSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const pavimentos = opcoes.filter((o) => o.local.tipo === "pavimento").map((o) => o.local.id);

  // locais escolhidos na ordem da estrutura
  const locaisProg: LocalProgramacao[] = opcoes
    .filter((o) => locaisSel.includes(o.local.id))
    .map((o) => ({ id: o.local.id, nome: o.rotulo }));
  const geradas = marcadas.size
    ? gerarProgramacao({
        codigos: [...marcadas],
        locais: locaisProg,
        inicio,
        dias,
        defasagem: Number(defasagem) || 0,
        equipeUnica,
      })
    : [];
  const resumo = resumoProgramacao(geradas);

  // agrupa as atividades por passo (as do mesmo passo podem andar juntas)
  const porPasso = new Map<number, typeof atividades>();
  for (const a of atividades)
    porPasso.set(passos.get(a.codigo)!, [...(porPasso.get(passos.get(a.codigo)!) ?? []), a]);

  return (
    <>
      <section className="obra-card space-y-3 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-laranja text-obra-grafite">
            <ListChecks className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-xl font-extrabold text-obra-grafite">
              Programar pelo sequenciamento
            </h2>
            <p className="text-sm text-obra-suave">
              {emp.nome} · escolha a frente, marque as atividades e os locais. As datas saem em
              sequência.
            </p>
          </div>
        </div>
        <label className="block">
          <span className="obra-label">1. Frente de serviço</span>
          <select
            className="field w-full"
            value={frente}
            onChange={(e) => trocarFrente(e.target.value as Frente)}
          >
            {FRENTES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-obra-suave">{infoFrente.descricao}</span>
        </label>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Atividades">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-obra-grafite">
            2. Atividades ({marcadas.size} de {atividades.length})
          </h3>
          <div className="flex gap-1">
            <button
              type="button"
              className="obra-link px-2"
              onClick={() => setMarcadas(new Set(atividades.map((a) => a.codigo)))}
            >
              Todas
            </button>
            <button type="button" className="obra-link px-2" onClick={() => setMarcadas(new Set())}>
              Nenhuma
            </button>
          </div>
        </div>
        <ol className="space-y-3">
          {[...porPasso.entries()].map(([passo, lista]) => (
            <li key={passo} className="flex gap-3">
              <span
                className="mt-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-obra-bege text-xs font-extrabold text-obra-laranja-texto"
                title={`Passo ${passo}`}
              >
                {passo}
              </span>
              <ul className="min-w-0 flex-1 space-y-1.5">
                {lista.map((a) => {
                  const on = marcadas.has(a.codigo);
                  const externas = a.depende.filter((d) => frenteDe(d) !== frente);
                  const ja = jaProgramadas.get(a.codigo) ?? 0;
                  return (
                    <li
                      key={a.codigo}
                      className={`rounded-2xl border p-2.5 ${on ? "border-obra-laranja bg-obra-bege/60" : "border-obra-borda"}`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => alternar(a.codigo)}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-obra-laranja-forte bg-obra-laranja-forte text-white" : "border-obra-borda-campo bg-obra-card"}`}
                          >
                            {on && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-bold text-obra-grafite">
                              {a.nome}
                            </span>
                            {a.nota && (
                              <span className="block text-xs text-obra-suave">{a.nota}</span>
                            )}
                            {externas.length > 0 && (
                              <span className="block text-xs text-obra-suave">
                                Depois de: {externas.map(rotuloAtividade).join("; ")}
                              </span>
                            )}
                            {comFvs.has(a.codigo) && (
                              <span className="mr-1 mt-0.5 inline-block rounded-full bg-obra-ok-fundo px-2 py-0.5 text-[11px] font-bold text-obra-ok">
                                tem FVS
                              </span>
                            )}
                            {ja > 0 && (
                              <span className="mt-0.5 inline-block rounded-full bg-obra-info-fundo px-2 py-0.5 text-[11px] font-bold text-obra-info">
                                já programada ({ja})
                              </span>
                            )}
                          </span>
                        </button>
                        <label className="flex shrink-0 items-center gap-1 text-xs text-obra-suave">
                          <input
                            type="number"
                            min={1}
                            inputMode="numeric"
                            aria-label={`Duração de ${a.nome} em dias`}
                            className="field w-16 px-2 py-1 text-center text-sm"
                            value={dias[a.codigo] ?? a.dias}
                            onChange={(e) =>
                              setDias((d) => ({ ...d, [a.codigo]: Number(e.target.value) }))
                            }
                          />
                          dias
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Locais">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-obra-grafite">3. Locais</h3>
          {pavimentos.length > 0 && (
            <button
              type="button"
              className="obra-link px-2"
              onClick={() => setLocaisSel(pavimentos)}
            >
              Todos os pavimentos
            </button>
          )}
        </div>
        <p className="text-xs text-obra-suave">
          {infoFrente.porPavimento
            ? "Marque os pavimentos: cada atividade vira uma tarefa por pavimento, do mais baixo para o mais alto."
            : "Opcional. Sem local marcado, as tarefas ficam para o empreendimento todo."}
        </p>
        {opcoes.length === 0 ? (
          <p className="text-sm text-obra-suave">
            Este empreendimento ainda não tem estrutura cadastrada. As tarefas ficam para o
            empreendimento todo.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {opcoes.map((o) => {
              const on = locaisSel.includes(o.local.id);
              return (
                <button
                  key={o.local.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => alternarLocal(o.local.id)}
                  className={`min-h-11 rounded-full border px-3.5 text-sm font-bold transition ${on ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda bg-obra-card text-obra-suave"}`}
                >
                  {o.rotulo}
                </button>
              );
            })}
          </div>
        )}
        {locaisSel.length > 0 && (
          <button type="button" className="obra-link -ml-3" onClick={() => setLocaisSel([])}>
            Limpar locais ({locaisSel.length})
          </button>
        )}
      </section>

      <section className="obra-card space-y-4 p-4" aria-label="Datas">
        <h3 className="text-base font-extrabold text-obra-grafite">4. Datas</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="obra-label">Início</span>
            <input
              type="date"
              className="obra-input"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="obra-label">Defasagem entre locais</span>
            <input
              className="obra-input"
              inputMode="numeric"
              value={defasagem}
              onChange={(e) => setDefasagem(e.target.value.replace(/\D/g, ""))}
            />
            <span className="mt-1 block text-xs text-obra-suave">
              dias entre um pavimento e o seguinte
            </span>
          </label>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-obra-grafite">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 accent-[var(--obra-laranja-forte)]"
            checked={equipeUnica}
            onChange={(e) => setEquipeUnica(e.target.checked)}
          />
          <span>
            <strong>Mesma equipe sobe pavimento a pavimento</strong>
            <span className="block text-xs text-obra-suave">
              A atividade só começa no próximo local quando terminar no anterior.
            </span>
          </span>
        </label>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Prévia">
        <h3 className="text-base font-extrabold text-obra-grafite">5. Prévia</h3>
        {!resumo ? (
          <p className="text-sm text-obra-suave">Marque ao menos uma atividade.</p>
        ) : (
          <>
            <p className="text-sm text-obra-grafite">
              <strong>{resumo.tarefas}</strong> {resumo.tarefas === 1 ? "tarefa" : "tarefas"} de{" "}
              {dataBr(resumo.inicio)} a {dataBr(resumo.termino)}
            </p>
            <div className="-mx-4 max-h-80 overflow-auto px-4">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-obra-card text-obra-suave">
                  <tr>
                    <th className="py-1.5 pr-2 font-bold">Tarefa</th>
                    <th className="py-1.5 pr-2 font-bold whitespace-nowrap">Início</th>
                    <th className="py-1.5 font-bold whitespace-nowrap">Término</th>
                  </tr>
                </thead>
                <tbody>
                  {geradas.map((t, k) => (
                    <tr key={k} className="border-t border-obra-borda">
                      <td className="py-1.5 pr-2 text-obra-grafite">{t.nome}</td>
                      <td className="py-1.5 pr-2 whitespace-nowrap">{dataBr(t.inicio)}</td>
                      <td className="py-1.5 whitespace-nowrap">{dataBr(t.termino)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="obra-btn w-full"
          disabled={!geradas.length || busy}
          onClick={async () => {
            if (geradas.length > 400)
              return setErro(
                "São muitas tarefas de uma vez (mais de 400). Divida por frente ou por pavimentos.",
              );
            setBusy(true);
            setErro("");
            try {
              await criarTarefas(emp.id, geradas);
              navigate({ to: "/planejamento", replace: true });
            } catch {
              setErro(
                "Não foi possível criar as tarefas. Verifique a internet e se você é admin ou engenheiro.",
              );
              setBusy(false);
            }
          }}
        >
          {busy
            ? "Criando…"
            : geradas.length
              ? `Criar ${geradas.length} ${geradas.length === 1 ? "tarefa" : "tarefas"}`
              : "Criar tarefas"}
        </button>
      </section>
    </>
  );
}
