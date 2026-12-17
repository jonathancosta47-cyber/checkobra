import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, LockOpen, NotebookPen, Trash2 } from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { PrevisaoSemana } from "@/components/PrevisaoSemana";
import { PdfDoRdo } from "@/components/BaixarPdfRdo";
import {
  Secao,
  SecaoAssinaturas,
  SecaoAtividades,
  SecaoClima,
  SecaoEfetivo,
  SecaoEquipamentos,
  SecaoFotos,
  SecaoMateriais,
  SecaoOcorrencias,
  type Atualizar,
} from "@/components/RdoSecoes";
import {
  apagarDiario,
  atualizarDiario,
  criarDiario,
  fecharDiario,
  inicioDaObra,
  lerConfigRdo,
  lerDiarioPorData,
  reabrirDiario,
  type DiarioCompleto,
} from "@/lib/diario-store";
import {
  aplicarAutomatico,
  avancosParaLancar,
  climaVazio,
  diaDaSemana,
  diasCorridos,
  faltaParaFechar,
  lerClima,
  tarefasDoDia,
  type ClimaRdo,
} from "@/lib/diario";
import { obterDiaObservado } from "@/lib/clima-store";
import { CONFIG_RDO_PADRAO } from "@/lib/diario-integracoes";
import { carregarPlanejamento, registrarAvanco } from "@/lib/last-planner-store";
import { dataBr, hojeLocal, somarDias, type Tarefa } from "@/lib/last-planner";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarLocais } from "@/lib/empreendimentos-store";
import {
  caminhoDoLocal,
  nomeDoCaminho,
  type Empreendimento,
  type Local,
} from "@/lib/empreendimentos";
import { gerencia } from "@/lib/fvs-db";
import { lerNumero } from "@/lib/importar-cronograma";

const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/diario/$data")({
  head: ({ params }) => ({
    meta: [{ title: `RDO ${params.data.split("-").reverse().join("/")} — CheckObra` }],
  }),
  component: Page,
});

function Page() {
  const { data } = Route.useParams();
  return (
    <Pagina>
      <ComEmpreendimento>
        {(emp) => <Rdo key={`${emp.id}-${data}`} emp={emp} data={data} />}
      </ComEmpreendimento>
    </Pagina>
  );
}

interface Campos {
  horario_inicio: string;
  horario_fim: string;
  temp_min: string;
  temp_max: string;
  observacoes_gerais: string;
  comentario_fiscal: string;
  justificativa_sem_efetivo: string;
}
const camposDe = (r: DiarioCompleto): Campos => ({
  horario_inicio: r.diario.horario_inicio?.slice(0, 5) ?? "",
  horario_fim: r.diario.horario_fim?.slice(0, 5) ?? "",
  temp_min: r.diario.temp_min === null ? "" : String(r.diario.temp_min).replace(".", ","),
  temp_max: r.diario.temp_max === null ? "" : String(r.diario.temp_max).replace(".", ","),
  observacoes_gerais: r.diario.observacoes_gerais,
  comentario_fiscal: r.diario.comentario_fiscal,
  justificativa_sem_efetivo: r.diario.justificativa_sem_efetivo,
});
const temp = (s: string) => {
  const n = lerNumero(s);
  return n === null || Number.isNaN(n) ? null : n;
};

function Rdo({ emp, data }: { emp: Empreendimento; data: string }) {
  const perfil = usePerfil();
  const navigate = useNavigate();
  const hoje = hojeLocal();
  const valida = DATA_OK.test(data) && !Number.isNaN(Date.parse(data)) && data <= hoje;
  const podeGerenciar = gerencia(perfil.papel);

  const [rdo, setRdo] = useState<DiarioCompleto | null | undefined>(undefined);
  const [clima, setClima] = useState<ClimaRdo>(climaVazio());
  const [campos, setCampos] = useState<Campos | null>(null);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<{ id: string; nome: string }[]>([]);
  const [inicio, setInicio] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState<"" | "salvando" | "salvo" | "erro">("");
  const [criando, setCriando] = useState(false);
  const [config, setConfig] = useState(CONFIG_RDO_PADRAO);

  const carregar = useCallback(async () => {
    const r = await lerDiarioPorData(emp.id, data);
    setRdo(r);
    if (r) {
      setClima(lerClima(r.diario.clima));
      setCampos(camposDe(r));
    }
  }, [emp.id, data]);

  useEffect(() => {
    if (!valida) return;
    carregar().catch(() => setErro("Não foi possível carregar o RDO. Verifique a internet."));
    carregarPlanejamento(emp.id)
      .then((p) => setTarefas(p.tarefas))
      .catch(() => undefined);
    listarLocais([emp.id])
      .then(setLocais)
      .catch(() => undefined);
    listarEmpreiteiros()
      .then((l) => setEmpreiteiros(l.map((e) => ({ id: e.id, nome: e.nome }))))
      .catch(() => undefined);
    inicioDaObra(emp.id)
      .then(setInicio)
      .catch(() => undefined);
    lerConfigRdo()
      .then(setConfig)
      .catch(() => undefined);
  }, [emp.id, valida, carregar]);

  const atualizar: Atualizar = useCallback((f) => setRdo((r) => (r ? f(r) : r)), []);
  const somenteLeitura = rdo?.diario.status === "fechado";

  // autosave dos campos do RDO (800 ms depois da última digitação)
  const ultimo = useRef<string>("");
  useEffect(() => {
    if (!rdo || !campos || somenteLeitura) return;
    const chave = JSON.stringify(campos);
    if (!ultimo.current) {
      ultimo.current = chave;
      return;
    }
    if (chave === ultimo.current) return;
    const t = setTimeout(async () => {
      setSalvo("salvando");
      try {
        await atualizarDiario(rdo.diario.id, {
          horario_inicio: campos.horario_inicio || null,
          horario_fim: campos.horario_fim || null,
          temp_min: temp(campos.temp_min),
          temp_max: temp(campos.temp_max),
          observacoes_gerais: campos.observacoes_gerais,
          comentario_fiscal: campos.comentario_fiscal,
          justificativa_sem_efetivo: campos.justificativa_sem_efetivo,
        });
        ultimo.current = chave;
        setSalvo("salvo");
      } catch {
        setSalvo("erro");
      }
    }, 800);
    return () => clearTimeout(t);
  }, [campos, rdo, somenteLeitura]);

  const salvarClima = async (
    c: ClimaRdo,
    temps?: { temp_min: number | null; temp_max: number | null },
  ) => {
    if (!rdo) return;
    setClima(c);
    setSalvo("salvando");
    try {
      const d = await atualizarDiario(rdo.diario.id, { clima: c, ...(temps ?? {}) });
      atualizar((r) => ({ ...r, diario: d }));
      if (temps && campos) {
        const novos = {
          ...campos,
          temp_min: camposDe({ ...rdo, diario: d }).temp_min,
          temp_max: camposDe({ ...rdo, diario: d }).temp_max,
        };
        ultimo.current = JSON.stringify(novos);
        setCampos(novos);
      }
      setSalvo("salvo");
    } catch {
      setSalvo("erro");
    }
  };

  const comecar = async () => {
    setCriando(true);
    setErro("");
    try {
      const d = await criarDiario(emp.id, data, perfil.id);
      // clima automático já na criação (sem internet, segue para o preenchimento manual)
      const r = await obterDiaObservado(emp.id, data);
      if (r.ok)
        await atualizarDiario(d.id, {
          clima: aplicarAutomatico(climaVazio(), r.valor.dados, r.valor.obtido_em, config.regra),
          temp_min: r.valor.dados.tmin,
          temp_max: r.valor.dados.tmax,
        });
      ultimo.current = "";
      await carregar();
    } catch {
      setErro("Não foi possível começar o RDO. Verifique a internet.");
    } finally {
      setCriando(false);
    }
  };

  const nomeLocal = (id: string) => nomeDoCaminho(caminhoDoLocal(locais, id)) || "—";
  const previstas = useMemo(() => tarefasDoDia(tarefas, data), [tarefas, data]);

  if (!valida)
    return (
      <div className="obra-card mt-2 space-y-3 p-5 text-center">
        <p className="font-bold text-obra-grafite">Data inválida ou no futuro.</p>
        <Link to="/diario" className="obra-btn-claro">
          Voltar ao calendário
        </Link>
      </div>
    );

  const navegacao = (
    <div className="relative z-10 -mt-7 obra-card flex items-center gap-1 p-2">
      <Link
        to="/diario/$data"
        params={{ data: somarDias(data, -1) }}
        className="obra-icone-btn"
        aria-label="Dia anterior"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </Link>
      <Link to="/diario" className="min-w-0 flex-1 text-center" aria-label="Voltar ao calendário">
        <span className="block font-extrabold text-obra-grafite">
          {dataBr(data)}
          {rdo && ` · RDO nº ${rdo.diario.numero}`}
        </span>
        <span className="block text-xs text-obra-suave">
          {diaDaSemana(data).replace(/^./, (x) => x.toUpperCase())}
          {diasCorridos(inicio, data) && diasCorridos(inicio, data)! > 0
            ? ` · ${diasCorridos(inicio, data)}º dia de obra`
            : ""}
        </span>
      </Link>
      <Link
        to="/diario/$data"
        params={{ data: somarDias(data, 1) }}
        disabled={data >= hoje}
        className={`obra-icone-btn ${data >= hoje ? "pointer-events-none opacity-30" : ""}`}
        aria-label="Próximo dia"
      >
        <ChevronRight className="h-5 w-5" aria-hidden />
      </Link>
    </div>
  );

  if (rdo === undefined)
    return (
      <div className="space-y-4">
        {navegacao}
        {erro ? (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        ) : (
          <p role="status" className="py-10 text-center text-obra-suave">
            Carregando…
          </p>
        )}
      </div>
    );

  if (rdo === null)
    return (
      <div className="space-y-4">
        {navegacao}
        {data === hoje && <PrevisaoSemana empreendimentoId={emp.id} hoje={hoje} />}
        <div className="obra-card space-y-3 p-5 text-center">
          <NotebookPen className="mx-auto h-10 w-10 text-obra-dourado-texto" aria-hidden />
          <p className="font-bold text-obra-grafite">Ainda não há RDO de {dataBr(data)}.</p>
          <p className="text-sm text-obra-suave">
            O clima do dia é buscado automaticamente;{" "}
            {previstas.length
              ? `${previstas.length} tarefa(s) do Planejar estão previstas para este dia.`
              : "você completa o resto."}
          </p>
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <button type="button" className="obra-btn w-full" disabled={criando} onClick={comecar}>
            {criando ? "Começando…" : `Começar RDO de ${dataBr(data)}`}
          </button>
        </div>
      </div>
    );

  const c = campos ?? camposDe(rdo);
  const muda = (k: keyof Campos) => (v: string) => setCampos({ ...c, [k]: v });

  return (
    <div className="space-y-3 pb-4">
      {navegacao}
      {data === hoje && <PrevisaoSemana empreendimentoId={emp.id} hoje={hoje} />}

      <div className="flex items-center justify-between gap-2 px-1">
        <Etiqueta tom={somenteLeitura ? "ok" : "andamento"}>
          {somenteLeitura ? "Fechado" : "Rascunho"}
        </Etiqueta>
        <span
          role="status"
          className={`text-xs font-bold ${salvo === "erro" ? "text-obra-nc" : "text-obra-suave"}`}
        >
          {somenteLeitura
            ? `Fechado em ${new Date(rdo.diario.fechado_em ?? "").toLocaleString("pt-BR")} · só leitura`
            : salvo === "salvando"
              ? "Salvando…"
              : salvo === "salvo"
                ? "Salvo"
                : salvo === "erro"
                  ? "Não salvou: verifique a internet"
                  : "Salva sozinho"}
        </span>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro" onClick={() => setErro("")}>
          {erro}
        </p>
      )}

      <SecaoClima
        rdo={rdo}
        clima={clima}
        regra={config.regra}
        empreendimentoId={emp.id}
        somenteLeitura={somenteLeitura}
        onClima={salvarClima}
      />

      <Secao
        titulo="Expediente e temperatura"
        resumo={`${c.horario_inicio || "—"} às ${c.horario_fim || "—"} · ${c.temp_min || "—"}° / ${c.temp_max || "—"}°`}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="obra-label">
            Início
            <input
              className="obra-input mt-1"
              type="time"
              disabled={somenteLeitura}
              value={c.horario_inicio}
              onChange={(e) => muda("horario_inicio")(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Fim
            <input
              className="obra-input mt-1"
              type="time"
              disabled={somenteLeitura}
              value={c.horario_fim}
              onChange={(e) => muda("horario_fim")(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Mínima (°C)
            <input
              className="obra-input mt-1"
              inputMode="decimal"
              disabled={somenteLeitura}
              value={c.temp_min}
              onChange={(e) => muda("temp_min")(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Máxima (°C)
            <input
              className="obra-input mt-1"
              inputMode="decimal"
              disabled={somenteLeitura}
              value={c.temp_max}
              onChange={(e) => muda("temp_max")(e.target.value)}
            />
          </label>
        </div>
      </Secao>

      <SecaoEfetivo
        rdo={rdo}
        empreiteiros={empreiteiros}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        onErro={setErro}
        justificativa={c.justificativa_sem_efetivo}
        onJustificativa={muda("justificativa_sem_efetivo")}
      />
      <SecaoAtividades
        rdo={rdo}
        previstas={previstas}
        nomeLocal={nomeLocal}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        onErro={setErro}
      />
      <SecaoEquipamentos
        rdo={rdo}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        onErro={setErro}
      />
      <SecaoOcorrencias
        rdo={rdo}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        onErro={setErro}
      />
      <SecaoMateriais
        rdo={rdo}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        onErro={setErro}
      />
      <SecaoFotos
        rdo={rdo}
        empresaId={perfil.empresaId}
        somenteLeitura={somenteLeitura}
        recarregar={carregar}
        onErro={setErro}
      />

      <Secao
        titulo="Observações"
        resumo={c.observacoes_gerais || c.comentario_fiscal ? "Preenchidas" : "Nenhuma"}
      >
        <label className="obra-label">
          Observações gerais
          <textarea
            className="obra-input mt-1 min-h-24"
            disabled={somenteLeitura}
            value={c.observacoes_gerais}
            onChange={(e) => muda("observacoes_gerais")(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Comentário da fiscalização / cliente
          <textarea
            className="obra-input mt-1 min-h-20"
            disabled={somenteLeitura}
            value={c.comentario_fiscal}
            onChange={(e) => muda("comentario_fiscal")(e.target.value)}
          />
        </label>
      </Secao>

      <SecaoAssinaturas
        rdo={rdo}
        somenteLeitura={somenteLeitura}
        atualizar={atualizar}
        recarregar={carregar}
        onErro={setErro}
      />

      {podeGerenciar && !somenteLeitura && (
        <Fechar
          rdo={rdo}
          clima={clima}
          justificativa={c.justificativa_sem_efetivo}
          tarefas={tarefas}
          onFechado={async () => {
            ultimo.current = "";
            await carregar();
            carregarPlanejamento(emp.id)
              .then((p) => setTarefas(p.tarefas))
              .catch(() => undefined);
          }}
        />
      )}
      {!podeGerenciar && !somenteLeitura && (
        <p className="obra-aviso text-sm">Quem fecha o RDO é o engenheiro ou o administrador.</p>
      )}
      {podeGerenciar && somenteLeitura && (
        <Reabrir
          id={rdo.diario.id}
          onReaberto={async () => {
            ultimo.current = "";
            await carregar();
          }}
        />
      )}

      <section className="obra-card space-y-2 p-3" aria-label="PDF do RDO">
        <h2 className="text-sm font-extrabold text-obra-grafite">PDF</h2>
        <PdfDoRdo empreendimento={emp} diario={rdo} />
      </section>

      {podeGerenciar && !somenteLeitura && (
        <ApagarRdo
          onApagar={async () => {
            await apagarDiario(rdo.diario.id, rdo.fotos);
            navigate({ to: "/diario" });
          }}
        />
      )}
    </div>
  );
}

function Fechar({
  rdo,
  clima,
  justificativa,
  tarefas,
  onFechado,
}: {
  rdo: DiarioCompleto;
  clima: ClimaRdo;
  justificativa: string;
  tarefas: Tarefa[];
  onFechado: () => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [lancar, setLancar] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const falta = faltaParaFechar({
    clima,
    efetivo: rdo.efetivo.length,
    justificativaSemEfetivo: justificativa,
  });
  const avancos = avancosParaLancar(rdo.atividades, tarefas);

  const fechar = async () => {
    setOcupado(true);
    setErro("");
    try {
      if (lancar)
        for (const a of avancos) {
          const t = tarefas.find((x) => x.id === a.tarefa_id);
          if (t) await registrarAvanco(t, a.depois, rdo.diario.data);
        }
      await fecharDiario(rdo.diario.id);
      setAberto(false);
      await onFechado();
    } catch (e) {
      setErro(
        e instanceof Error && /clima|efetivo/i.test(e.message)
          ? e.message
          : "Não foi possível fechar. Verifique a internet.",
      );
    } finally {
      setOcupado(false);
    }
  };

  if (!aberto)
    return (
      <button type="button" className="obra-btn w-full" onClick={() => setAberto(true)}>
        <Lock className="h-5 w-5" aria-hidden /> Fechar RDO
      </button>
    );
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Fechar RDO">
      <h2 className="font-extrabold text-obra-grafite">Fechar o RDO nº {rdo.diario.numero}</h2>
      {falta.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm font-bold text-obra-nc">
          {falta.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : (
        <>
          <p className="text-sm text-obra-suave">
            Depois de fechado, o RDO fica só leitura. Para corrigir, será preciso reabrir informando
            o motivo.
          </p>
          {avancos.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-obra-bege p-3">
              <label className="flex min-h-11 items-center gap-3 font-bold text-obra-grafite">
                <input
                  type="checkbox"
                  className="h-6 w-6 accent-obra-laranja"
                  checked={lancar}
                  onChange={(e) => setLancar(e.target.checked)}
                />
                Lançar os avanços no Planejar ({dataBr(rdo.diario.data)})
              </label>
              <ul className="space-y-1 text-sm text-obra-grafite">
                {avancos.map((a) => (
                  <li key={a.tarefa_id}>
                    {a.nome}: {a.antes}% → <b>{a.depois}%</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={() => setAberto(false)}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado || falta.length > 0}
          onClick={fechar}
        >
          {ocupado ? "Fechando…" : "Fechar RDO"}
        </button>
      </div>
    </section>
  );
}

function Reabrir({ id, onReaberto }: { id: string; onReaberto: () => Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  if (!aberto)
    return (
      <button type="button" className="obra-btn-claro w-full" onClick={() => setAberto(true)}>
        <LockOpen className="h-5 w-5" aria-hidden /> Reabrir RDO
      </button>
    );
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Reabrir RDO">
      <label className="obra-label">
        Motivo da reabertura (fica registrado)
        <textarea
          className="obra-input mt-1 min-h-20"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={() => setAberto(false)}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado || motivo.trim().length < 5}
          onClick={async () => {
            setOcupado(true);
            setErro("");
            try {
              await reabrirDiario(id, motivo);
              await onReaberto();
            } catch {
              setErro("Não foi possível reabrir. Verifique a internet.");
            } finally {
              setOcupado(false);
            }
          }}
        >
          {ocupado ? "Reabrindo…" : "Reabrir"}
        </button>
      </div>
    </section>
  );
}

function ApagarRdo({ onApagar }: { onApagar: () => Promise<void> }) {
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState("");
  return (
    <div className="space-y-2">
      {confirmar ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="obra-btn-claro" onClick={() => setConfirmar(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="obra-btn-claro border-obra-nc text-obra-nc"
            onClick={() => onApagar().catch(() => setErro("Não foi possível apagar o RDO."))}
          >
            Apagar de vez
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="obra-btn-claro w-full text-obra-nc"
          onClick={() => setConfirmar(true)}
        >
          <Trash2 className="h-5 w-5" aria-hidden /> Apagar este RDO (rascunho)
        </button>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </div>
  );
}
