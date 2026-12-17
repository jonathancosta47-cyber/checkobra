import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CloudRain, NotebookPen } from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { PrevisaoSemana } from "@/components/PrevisaoSemana";
import { IconeClima } from "@/components/IconeClima";
import { BaixarPdfPeriodo } from "@/components/BaixarPdfRdo";
import { apagarDiarios, listarDiarios } from "@/lib/diario-store";
import { usePerfil } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import {
  estadoDosDias,
  lerClima,
  diaImpraticavel,
  ROTULO_ESTADO_DIA,
  type EstadoDia,
} from "@/lib/diario";
import {
  dataBr,
  fimDoMes,
  hojeLocal,
  inicioDaSemana,
  inicioDoMes,
  rotuloMes,
  somarDias,
} from "@/lib/last-planner";
import type { Empreendimento } from "@/lib/empreendimentos";

export const Route = createFileRoute("/diario/")({
  head: () => ({ meta: [{ title: "RDO · Diário de Obra — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <ComEmpreendimento>{(emp) => <Diario key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  );
}

const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const COR_ESTADO: Record<EstadoDia, string> = {
  sem_rdo: "bg-obra-fundo text-obra-suave",
  rascunho: "bg-obra-bege text-obra-grafite",
  fechado: "bg-obra-ok-fundo text-obra-grafite",
};

function Diario({ emp }: { emp: Empreendimento }) {
  const hoje = hojeLocal();
  const [mes, setMes] = useState(inicioDoMes(hoje));
  const [dias, setDias] = useState<Awaited<ReturnType<typeof listarDiarios>> | null>(null);
  const [erro, setErro] = useState("");
  const perfil = usePerfil();
  const podeGerenciar = gerencia(perfil.papel);
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [versao, setVersao] = useState(0); // recarrega depois de excluir
  useEffect(() => {
    setDias(null);
    listarDiarios(emp.id, inicioDaSemana(mes), somarDias(inicioDaSemana(fimDoMes(mes)), 6))
      .then(setDias)
      .catch(() => setErro("Não foi possível carregar o diário. Verifique a internet."));
  }, [emp.id, mes, versao]);
  // RDOs do mês do calendário, do mais novo para o mais antigo (as setas do mês levam aos outros)
  const doMes = (dias ?? [])
    .filter((d) => d.data.slice(0, 7) === mes.slice(0, 7))
    .sort((a, b) => b.data.localeCompare(a.data));
  // admin/engenheiro; RDO fechado precisa ser reaberto antes (como na tela do RDO)
  const pode = (d: { status: string }) => podeGerenciar && d.status !== "fechado";
  const selecionaveis = doMes.filter(pode).map((d) => d.id);
  const estados = useMemo(() => estadoDosDias(dias ?? []), [dias]);
  const doHoje = estados.get(hoje);
  const semanas = useMemo(() => {
    const ini = inicioDaSemana(mes);
    const fim = somarDias(inicioDaSemana(fimDoMes(mes)), 6);
    const r: string[] = [];
    for (let d = ini; d <= fim; d = somarDias(d, 1)) r.push(d);
    return r;
  }, [mes]);
  const impraticaveisMes = (dias ?? []).filter(
    (d) => d.data.slice(0, 7) === mes.slice(0, 7) && diaImpraticavel(lerClima(d.clima)),
  ).length;

  return (
    <div className="space-y-4">
      <div className="relative z-10 -mt-7">
        <Link
          to="/diario/$data"
          params={{ data: hoje }}
          className="obra-card flex min-h-16 items-center gap-3 p-4"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-marca text-obra-dourado-claro">
            <NotebookPen className="h-6 w-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold text-obra-grafite">
              RDO de hoje · {dataBr(hoje)}
            </span>
            <span className="block text-sm text-obra-suave">
              {doHoje
                ? doHoje.estado === "fechado"
                  ? "Preenchido e fechado"
                  : "Em rascunho: continuar"
                : "Preencher"}
            </span>
          </span>
          {doHoje && (
            <Etiqueta tom={doHoje.estado === "fechado" ? "ok" : "andamento"}>
              {ROTULO_ESTADO_DIA[doHoje.estado]}
            </Etiqueta>
          )}
        </Link>
      </div>

      <PrevisaoSemana empreendimentoId={emp.id} hoje={hoje} />

      <section className="obra-card space-y-3 p-3" aria-label="Calendário do diário">
        <div className="flex items-center justify-between">
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Mês anterior"
            onClick={() => setMes(inicioDoMes(somarDias(mes, -1)))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <h2 className="font-extrabold capitalize text-obra-grafite">{rotuloMes(mes)}</h2>
          <button
            type="button"
            className="obra-icone-btn"
            aria-label="Próximo mês"
            onClick={() => setMes(somarDias(fimDoMes(mes), 1))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-obra-suave">
          {SEMANA.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {semanas.map((d) => {
            const e = estados.get(d);
            const estado: EstadoDia = e?.estado ?? "sem_rdo";
            const doMes = d.slice(0, 7) === mes.slice(0, 7);
            const futuro = d > hoje;
            return (
              <Link
                key={d}
                to="/diario/$data"
                params={{ data: d }}
                disabled={futuro}
                aria-label={`${dataBr(d)}: ${ROTULO_ESTADO_DIA[estado]}${e?.impraticavel ? ", dia impraticável" : ""}`}
                className={`flex min-h-14 flex-col items-center justify-start gap-0.5 rounded-xl p-1 text-xs ${COR_ESTADO[estado]} ${doMes ? "" : "opacity-40"} ${d === hoje ? "ring-2 ring-obra-laranja" : ""} ${futuro ? "pointer-events-none opacity-30" : ""} ${e?.impraticavel ? "outline outline-2 outline-obra-nc" : ""}`}
              >
                <span className="font-bold">{Number(d.slice(8))}</span>
                {e && e.condicao !== null && <IconeClima codigo={e.condicao} className="h-4 w-4" />}
                {e?.impraticavel && <CloudRain className="h-3 w-3 text-obra-nc" aria-hidden />}
              </Link>
            );
          })}
        </div>
        <ul className="flex flex-wrap gap-3 text-xs text-obra-grafite" aria-label="Legenda">
          {(["sem_rdo", "rascunho", "fechado"] as EstadoDia[]).map((x) => (
            <li key={x} className="flex items-center gap-1.5">
              <span
                className={`h-3 w-4 rounded ${COR_ESTADO[x]} border border-obra-borda`}
                aria-hidden
              />{" "}
              {ROTULO_ESTADO_DIA[x]}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-4 rounded outline outline-2 outline-obra-nc" aria-hidden />{" "}
            Impraticável
          </li>
        </ul>
        <p className="text-xs text-obra-suave">
          {impraticaveisMes} {impraticaveisMes === 1 ? "dia impraticável" : "dias impraticáveis"} em{" "}
          {rotuloMes(mes)}.
        </p>
        <BaixarPdfPeriodo empreendimento={emp} mes={mes} />
      </section>

      <section className="space-y-2" aria-label="RDOs do mês">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-sm font-extrabold capitalize text-obra-grafite">
            RDOs de {rotuloMes(mes)}
          </h2>
          {selecionaveis.length > 0 && <BotaoSelecionar selecao={selecao} />}
        </div>
        <BarraSelecao
          selecao={selecao}
          selecionaveis={selecionaveis}
          onExcluir={() => setExcluir([...selecao.ids])}
          aviso="RDOs fechados não podem ser excluídos: reabra o RDO antes."
        />
        {mensagem && (
          <p role="status" className="obra-aviso">
            {mensagem}
          </p>
        )}
        {dias === null ? (
          <p role="status" className="obra-card p-4 text-center text-sm text-obra-suave">
            Carregando…
          </p>
        ) : doMes.length === 0 ? (
          <p className="obra-card p-4 text-center text-sm text-obra-suave">
            Nenhum RDO neste mês. Toque em “RDO de hoje” para começar.
          </p>
        ) : (
          <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
            <ul className="space-y-2">
              {doMes.map((d) => {
                const c = lerClima(d.clima);
                return (
                  <ItemSelecionavel
                    key={d.id}
                    selecao={selecao}
                    id={d.id}
                    rotulo={`RDO nº ${d.numero} · ${dataBr(d.data)}`}
                    podeExcluir={pode(d)}
                    onExcluir={() => setExcluir([d.id])}
                  >
                    <Link
                      to="/diario/$data"
                      params={{ data: d.data }}
                      className={`obra-card flex items-center gap-3 p-3 ${pode(d) && !selecao.ativo ? "pr-14" : ""}`}
                    >
                      <IconeClima
                        codigo={c.turnos[1]?.condicao ?? null}
                        className="h-6 w-6 shrink-0 text-obra-grafite"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-obra-grafite">
                          RDO nº {d.numero} · {dataBr(d.data)}
                        </span>
                        <span className="block text-xs text-obra-suave">
                          {diaImpraticavel(c) ? "Com turno impraticável" : "Praticável"}
                        </span>
                      </span>
                      <Etiqueta tom={d.status === "fechado" ? "ok" : "andamento"}>
                        {d.status === "fechado" ? "Fechado" : "Rascunho"}
                      </Etiqueta>
                    </Link>
                  </ItemSelecionavel>
                );
              })}
            </ul>
          </AreaSelecao>
        )}
      </section>
      {excluir && (
        <ConfirmarExclusao
          titulo={excluir.length === 1 ? "Excluir este RDO?" : `Excluir ${excluir.length} RDOs?`}
          texto="Efetivo, equipamentos, atividades, ocorrências, materiais, fotos e assinaturas são apagados junto."
          quantidade={excluir.length}
          excluir={() => apagarDiarios(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setMensagem(m);
            selecao.sair();
            setVersao((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
