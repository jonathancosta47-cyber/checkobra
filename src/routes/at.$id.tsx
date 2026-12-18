import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  ShieldCheck,
  ShieldX,
  Trash2,
  User,
  Wrench,
} from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { CampoFotos } from "@/components/CampoFotos";
import { SignaturePad } from "@/components/SignaturePad";
import { AcoesPdf } from "@/components/AcoesPdf";
import { VerNoModelo } from "@/components/bim/VerNoModelo";
import { OrderCheckIcon } from "@/components/OrderCheckIcon";
import { listarLocais } from "@/lib/empreendimentos-store";
import { caminhoDoLocal, nomeDoCaminho, type Local } from "@/lib/empreendimentos";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarContratos, type ContratoResumo } from "@/lib/contratos-store";
import { Copy, Link2, RefreshCw, Share2 } from "lucide-react";
import { gerencia } from "@/lib/fvs-db";
import type { Json } from "@/integrations/supabase/types";
import {
  apagarChamado,
  apagarFotoAt,
  atualizarChamado,
  comentar,
  enviarFotoAt,
  lerChamado,
  lerCustos,
  lerSla,
  listarEventos,
  listarFotos,
  listarPessoas,
  feriadosParaSla,
  linkDoCliente,
  renovarLinkDoCliente,
  lerCobranca,
  proporCobranca,
  atualizarCobranca,
  apagarCobranca,
  type Cobranca,
  listarSistemas,
  rastreabilidade,
  salvarCustos,
  type CamposChamado,
  type Chamado,
  type Custos,
  type Evento,
  type FotoAt,
  type FvsDoLocal,
  type Pessoa,
  type SistemaAt,
  type TarefaDoLocal,
} from "@/lib/assistencia-store";
import {
  diasEmAberto,
  encerrado,
  faltaParaIr,
  ligadosAsAtividades,
  numeroAt,
  prazoAtual,
  proximosStatus,
  rotuloAcao,
  ROTULO_CAUSA,
  ROTULO_FASE,
  ROTULO_PARECER,
  ROTULO_PRIORIDADE,
  ROTULO_RELACAO,
  ROTULO_SELO_SLA,
  ROTULO_STATUS_AT,
  seloSla,
  TOM_STATUS_AT,
  type Causa,
  type FaseFoto,
  type Parecer,
  type Prioridade,
  type Relacao,
  type RegraSla,
  type StatusAt,
} from "@/lib/assistencia";
import { gerarPdfAt, nomeArquivoAt, TITULO_PDF_AT, type TipoPdfAt } from "@/lib/assistencia-pdf";
import { checkLabel, type CheckResult, type OrderCheck } from "@/lib/orders";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { centavos, reais } from "@/lib/moeda";
import { lerNumero } from "@/lib/importar-cronograma";
import { rotuloAtividade } from "@/lib/sequenciamento";
import { SeloSla } from "@/components/SeloSla";
import { TarefasDoItem } from "@/components/tarefas/TarefasDoItem";

export const Route = createFileRoute("/at/$id")({
  head: () => ({
    meta: [
      { title: "Chamado de AT — CheckObra" },
      {
        name: "description",
        content: "Atendimento de assistência técnica: etapas, vistoria, execução e aceite.",
      },
      { property: "og:title", content: "Chamado de assistência técnica" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return (
    <Pagina className="pt-5">
      <TelaChamado key={id} id={id} />
    </Pagina>
  );
}

const PARECERES: Parecer[] = ["procedente", "parcial", "improcedente"];
const CAUSAS: Causa[] = [
  "execucao",
  "projeto",
  "material",
  "mau_uso",
  "falta_manutencao",
  "desgaste",
  "outro",
];
const FASES: FaseFoto[] = ["antes", "durante", "depois"];

const dataHora = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
// datetime-local <-> ISO
const paraInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function TelaChamado({ id }: { id: string }) {
  const perfil = usePerfil();
  const navigate = useNavigate();
  const { lista: empreendimentos } = useEmpreendimentos();
  const [c, setC] = useState<Chamado | null | undefined>(undefined);
  const [locais, setLocais] = useState<Local[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<{ id: string; nome: string }[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [fotos, setFotos] = useState<FotoAt[]>([]);
  const [regras, setRegras] = useState<RegraSla[]>([]);
  const [feriados, setFeriados] = useState<Set<string>>(new Set());
  const [sistemas, setSistemas] = useState<SistemaAt[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const podeGerir = gerencia(perfil.papel);

  const recarregarEventos = useCallback(
    () =>
      listarEventos(id)
        .then(setEventos)
        .catch(() => undefined),
    [id],
  );
  const recarregarFotos = useCallback(
    () =>
      listarFotos(id)
        .then(setFotos)
        .catch(() => undefined),
    [id],
  );
  useEffect(() => {
    lerChamado(id)
      .then((ch) => {
        setC(ch);
        if (ch)
          listarLocais([ch.empreendimento_id])
            .then(setLocais)
            .catch(() => undefined);
      })
      .catch(() => setC(null));
    listarPessoas()
      .then(setPessoas)
      .catch(() => undefined);
    listarEmpreiteiros()
      .then(setEmpreiteiros)
      .catch(() => undefined);
    lerSla()
      .then((r) => setRegras(r.regras))
      .catch(() => undefined);
    feriadosParaSla()
      .then(setFeriados)
      .catch(() => undefined);
    listarSistemas()
      .then(setSistemas)
      .catch(() => undefined);
    void recarregarEventos();
    void recarregarFotos();
  }, [id, recarregarEventos, recarregarFotos]);

  if (c === undefined)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando…
      </p>
    );
  if (c === null)
    return (
      <div className="obra-card space-y-2 p-6 text-center">
        <p className="font-extrabold text-obra-grafite">Chamado não encontrado</p>
        <p className="text-sm text-obra-suave">
          Ele pode ter sido apagado, ou é de um empreendimento que você não acessa.
        </p>
        <Link to="/at" className="obra-link">
          Voltar para a AT
        </Link>
      </div>
    );

  const nomeLocal = locais.length ? nomeDoCaminho(caminhoDoLocal(locais, c.local_id)) : "…";
  const areaComum = locais.find((l) => l.id === c.local_id)?.tipo === "area_comum";
  const nomeEmp = (empreendimentos ?? []).find((e) => e.id === c.empreendimento_id)?.nome ?? "";
  const nomePessoa = (uid: string | null) => pessoas.find((p) => p.id === uid)?.nome ?? "";
  const responsavel = nomePessoa(c.responsavel_id) || c.responsavel_nome;
  const empreiteiro = empreiteiros.find((e) => e.id === c.empreiteiro_id)?.nome ?? "";
  const podeEditar = podeGerir || c.criado_por === perfil.id || c.responsavel_id === perfil.id;
  const fechado = encerrado(c.status);
  const atividadesDoSistema = sistemas.find((s) => s.id === c.sistema_id)?.codigos_sequencia ?? [];

  const salvar = async (campos: CamposChamado, msg: string) => {
    setErro("");
    setAviso("");
    try {
      const novo = await atualizarChamado(c.id, campos);
      setC(novo);
      setAviso(msg);
      await recarregarEventos();
      return true;
    } catch (e) {
      setErro(
        e instanceof Error &&
          /Passo|Informe|Registre|Só chamado|justificativa|aceite|admin/i.test(e.message)
          ? e.message
          : "Não foi possível salvar. Verifique a internet.",
      );
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <Cabecalho
        c={c}
        nomeLocal={nomeLocal}
        responsavel={responsavel}
        regras={regras}
        feriados={feriados}
      />

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}

      {!fechado && podeEditar && (
        <ProximosPassos
          areaComum={areaComum}
          c={c}
          atividades={atividadesDoSistema}
          pessoas={pessoas}
          empreiteiros={empreiteiros}
          salvar={salvar}
          onComentar={async (t) => {
            await comentar(c.id, t);
            await recarregarEventos();
          }}
        />
      )}
      {!podeEditar && !fechado && (
        <p className="obra-card p-3 text-sm text-obra-suave">
          Só o responsável, quem abriu o chamado, o admin e os engenheiros avançam as etapas. Você
          pode comentar e enviar fotos.
        </p>
      )}

      {(c.vistoriado_em || c.parecer) && <Vistoria c={c} />}
      {(c.execucao_inicio || c.solucao) && <Execucao c={c} empreiteiro={empreiteiro} />}

      <Rastreio c={c} atividadesDoSistema={atividadesDoSistema} />

      <Fotos
        fotos={fotos}
        podeApagar={(f) => podeGerir || f.enviado_por === perfil.id}
        onAdicionar={async (fase, arqs) => {
          for (const a of arqs)
            await enviarFotoAt({ empresaId: perfil.empresaId, chamado: c, fase, arquivo: a });
          await recarregarFotos();
        }}
        onRemover={async (f) => {
          await apagarFotoAt(f);
          await recarregarFotos();
        }}
      />

      <TarefasDoItem
        tipo="at"
        id={c.id}
        rotulo={`${numeroAt(c.numero)} · ${nomeLocal}`}
        titulo={`${numeroAt(c.numero)} (${nomeLocal}): ${c.descricao.trim().slice(0, 120)}`}
        empreendimentoId={c.empreendimento_id}
      />

      {podeGerir && <CustosChamado chamadoId={c.id} />}

      {(c.status === "em_execucao" ||
        c.status === "aguardando_aceite" ||
        c.status === "concluido") && (
        <section className="obra-card space-y-2 p-4" aria-labelledby="t-fvs">
          <h2 id="t-fvs" className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <ClipboardCheck className="h-5 w-5" aria-hidden /> FVS de verificação
          </h2>
          {c.fvs_verificacao_id ? (
            <Link
              to="/fvs/$id"
              params={{ id: c.fvs_verificacao_id }}
              className="obra-btn-claro w-full"
            >
              Abrir a FVS de verificação
            </Link>
          ) : (
            <>
              <p className="text-sm text-obra-suave">
                Depois do reparo, verifique o serviço com uma FVS no mesmo local, com o modelo
                recomendado para a atividade.
              </p>
              <Link to="/fvs/nova" search={{ chamado: c.id }} className="obra-btn w-full">
                Abrir FVS de verificação
              </Link>
            </>
          )}
        </section>
      )}

      <LinhaDoTempo
        eventos={eventos}
        nomePessoa={nomePessoa}
        onComentar={async (t, publico) => {
          await comentar(c.id, t, { publico });
          await recarregarEventos();
        }}
      />

      {podeEditar && (
        <LinkCliente
          c={c}
          onRenovado={(novo) => {
            setC(novo);
            setAviso("Novo link criado. O link anterior não funciona mais.");
          }}
        />
      )}

      {podeGerir &&
        (c.parecer === "procedente" || c.parecer === "parcial") &&
        c.causa === "execucao" && <CobrancaEmpreiteiro c={c} />}

      <VerNoModelo
        empreendimentoId={c.empreendimento_id}
        localId={c.local_id}
        tipo="at"
        refId={c.id}
      />

      <section className="obra-card space-y-3 p-4" aria-labelledby="t-pdf">
        <h2 id="t-pdf" className="font-extrabold text-obra-grafite">
          Documentos (PDF)
        </h2>
        {(["abertura", "laudo", "conclusao"] as TipoPdfAt[])
          .filter(
            (t) =>
              t === "abertura" ||
              (t === "laudo"
                ? !!(c.vistoriado_em || c.parecer)
                : c.status === "aguardando_aceite" || c.status === "concluido"),
          )
          .map((t) => (
            <div key={t} className="space-y-1">
              <p className="text-sm font-bold text-obra-grafite">
                {t === "laudo" && (c.parecer === "improcedente" || c.status === "improcedente")
                  ? "Laudo de vistoria e carta de improcedência"
                  : TITULO_PDF_AT[t]}
              </p>
              <AcoesPdf
                nome={nomeArquivoAt(t, c.numero)}
                titulo={`${TITULO_PDF_AT[t]} — ${numeroAt(c.numero)}`}
                gerar={() =>
                  gerarPdfAt(t, {
                    empresa: perfil.empresaNome,
                    empreendimento: nomeEmp,
                    local: nomeLocal,
                    chamado: c,
                    responsavel,
                    empreiteiro,
                    fotos: fotos.map((f) => ({ fase: f.fase, url: f.url })),
                    emissao: hojeLocal(),
                  })
                }
              />
            </div>
          ))}
      </section>

      {c.dados_legado && <Legado dados={c.dados_legado as Record<string, unknown>} />}

      {podeEditar && !fechado && <EditarDados c={c} salvar={salvar} />}

      {podeGerir && (
        <button
          type="button"
          className="obra-btn-claro w-full text-obra-nc"
          onClick={async () => {
            if (
              !window.confirm(
                `Apagar o chamado ${numeroAt(c.numero)}? Fotos e histórico também serão apagados.`,
              )
            )
              return;
            try {
              await apagarChamado(c.id, fotos);
              navigate({ to: "/at" });
            } catch {
              setErro("Não foi possível apagar o chamado.");
            }
          }}
        >
          <Trash2 className="h-5 w-5" aria-hidden /> Apagar chamado
        </button>
      )}
    </div>
  );
}

function Cabecalho({
  c,
  nomeLocal,
  responsavel,
  regras,
  feriados,
}: {
  c: Chamado;
  nomeLocal: string;
  responsavel: string;
  regras: RegraSla[];
  feriados: ReadonlySet<string>;
}) {
  const selo = seloSla(c, regras, new Date(), feriados);
  const prazo = prazoAtual(c, regras, feriados);
  return (
    <section className="obra-card space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-obra-suave">
            {numeroAt(c.numero)} · aberto em {dataHora(c.aberto_em)}
          </p>
          <p className="flex items-center gap-1.5 text-lg font-extrabold text-obra-grafite">
            <MapPin className="h-5 w-5 shrink-0 text-obra-dourado-texto" aria-hidden /> {nomeLocal}
          </p>
          <p className="text-sm text-obra-grafite">{c.sistema_nome || "Sistema não informado"}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Etiqueta tom={TOM_STATUS_AT[c.status]}>{ROTULO_STATUS_AT[c.status]}</Etiqueta>
          <span className="text-xs font-bold text-obra-grafite">
            Prioridade {ROTULO_PRIORIDADE[c.prioridade].toLowerCase()}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {selo && <SeloSla selo={selo} />}
        {prazo && (
          <span className="inline-flex items-center gap-1 rounded-full bg-obra-fundo px-3 py-1 font-bold text-obra-grafite">
            <Clock className="h-3.5 w-3.5" aria-hidden />{" "}
            {prazo.tipo === "atendimento" ? "1º atendimento" : "Solução"} até{" "}
            {dataHora(prazo.ate.toISOString())}
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full bg-obra-fundo px-3 py-1 font-bold text-obra-grafite">
          {diasEmAberto(c)} {diasEmAberto(c) === 1 ? "dia" : "dias"}{" "}
          {encerrado(c.status) ? "até o encerramento" : "em aberto"}
        </span>
        <Garantia c={c} />
      </div>
      <p className="whitespace-pre-wrap text-sm text-obra-grafite">{c.descricao}</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="flex items-start gap-2">
          <User className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
          <div>
            <dt className="sr-only">Solicitante</dt>
            <dd className="font-bold text-obra-grafite">
              {c.solicitante_nome || "—"}{" "}
              <span className="font-normal text-obra-suave">
                ({ROTULO_RELACAO[c.solicitante_relacao as Relacao]})
              </span>
            </dd>
            {c.solicitante_telefone && (
              <dd>
                <a
                  href={`tel:${c.solicitante_telefone.replace(/[^\d+]/g, "")}`}
                  className="obra-link inline-flex min-h-11 items-center gap-1"
                >
                  <Phone className="h-4 w-4" aria-hidden /> {c.solicitante_telefone}
                </a>
              </dd>
            )}
            {c.solicitante_email && <dd className="text-obra-suave">{c.solicitante_email}</dd>}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
          <div>
            <dt className="text-obra-suave">Responsável</dt>
            <dd className="font-bold text-obra-grafite">{responsavel || "A definir"}</dd>
            {c.visita_agendada_para && (
              <dd className="text-obra-grafite">Visita: {dataHora(c.visita_agendada_para)}</dd>
            )}
          </div>
        </div>
      </dl>
      {c.justificativa && encerrado(c.status) && (
        <p className="rounded-2xl bg-obra-fundo p-3 text-sm text-obra-grafite">
          <strong>Justificativa:</strong> {c.justificativa}
        </p>
      )}
    </section>
  );
}

function Garantia({ c }: { c: Chamado }) {
  if (c.garantia === "dentro")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-obra-ok-fundo px-3 py-1 font-bold text-obra-ok">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Garantia até {dataBr(c.garantia_ate)}
      </span>
    );
  if (c.garantia === "fora")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-obra-nc-fundo px-3 py-1 font-bold text-obra-nc">
        <ShieldX className="h-3.5 w-3.5" aria-hidden /> Fora da garantia
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-obra-bege px-3 py-1 font-bold text-obra-grafite">
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Garantia a verificar
    </span>
  );
}

// ───────────── próximos passos ─────────────

function ProximosPassos({
  c,
  areaComum,
  atividades,
  pessoas,
  empreiteiros,
  salvar,
  onComentar,
}: {
  c: Chamado;
  areaComum: boolean;
  atividades: string[];
  pessoas: Pessoa[];
  empreiteiros: { id: string; nome: string }[];
  salvar: (campos: CamposChamado, msg: string) => Promise<boolean>;
  onComentar: (t: string) => Promise<void>;
}) {
  const [passo, setPasso] = useState<StatusAt | null>(null);
  const proximos = proximosStatus(c.status);
  const principais = proximos.filter((s) => s !== "cancelado" && s !== "improcedente");
  const encerrar = proximos.filter((s) => s === "cancelado" || s === "improcedente");
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-passos">
      <h2 id="t-passos" className="font-extrabold text-obra-grafite">
        Próximo passo
      </h2>
      {!passo ? (
        <>
          <div className="grid gap-2">
            {principais.map((s) => (
              <button
                key={s}
                type="button"
                className="obra-btn min-h-14 w-full text-base"
                onClick={() => setPasso(s)}
              >
                {rotuloAcao(c.status, s)}
              </button>
            ))}
          </div>
          {encerrar.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {encerrar.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="obra-btn-claro text-sm"
                  onClick={() => setPasso(s)}
                >
                  {s === "cancelado" ? "Cancelar" : "Improcedente"}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <FormPasso
          c={c}
          areaComum={areaComum}
          atividades={atividades}
          para={passo}
          pessoas={pessoas}
          empreiteiros={empreiteiros}
          onVoltar={() => setPasso(null)}
          onSalvar={async (campos, comentario) => {
            const ok = await salvar({ ...campos, status: passo }, `${ROTULO_STATUS_AT[passo]}.`);
            if (ok) {
              if (comentario) await onComentar(comentario);
              setPasso(null);
            }
          }}
        />
      )}
    </section>
  );
}

function FormPasso({
  c,
  areaComum,
  atividades,
  para,
  pessoas,
  empreiteiros,
  onVoltar,
  onSalvar,
}: {
  c: Chamado;
  areaComum: boolean;
  atividades: string[];
  para: StatusAt;
  pessoas: Pessoa[];
  empreiteiros: { id: string; nome: string }[];
  onVoltar: () => void;
  onSalvar: (campos: CamposChamado, comentario?: string) => Promise<void>;
}) {
  const [v, setV] = useState({
    prioridade: c.prioridade,
    responsavel_id: c.responsavel_id ?? "",
    garantia: c.garantia,
    visita: paraInput(c.visita_agendada_para),
    parecer: (c.parecer ?? "") as Parecer | "",
    causa: (c.causa ?? "") as Causa | "",
    parecer_texto: c.parecer_texto,
    codigo_sequencia: c.codigo_sequencia,
    execucao_por: (c.execucao_por ?? "propria") as "propria" | "empreiteiro",
    empreiteiro_id: c.empreiteiro_id ?? "",
    solucao: c.solucao,
    checklist: ((c.checklist as unknown as OrderCheck[]) ?? []).length
      ? (c.checklist as unknown as OrderCheck[])
      : [{ text: "", result: null }],
    justificativa: c.justificativa,
    aceite_nome: c.aceite_nome || c.solicitante_nome,
    aceite_assinatura: c.aceite_assinatura,
    tecnico_nome: c.tecnico_nome,
    tecnico_assinatura: c.tecnico_assinatura,
    motivo: "",
  });
  const [ocupado, setOcupado] = useState(false);
  const mudar = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) =>
    setV((s) => ({ ...s, [k]: x }));

  const campos = (): CamposChamado => {
    switch (para) {
      case "triagem":
        return {
          prioridade: v.prioridade,
          responsavel_id: v.responsavel_id || null,
          garantia: v.garantia,
        };
      case "visita_agendada":
        return {
          visita_agendada_para: v.visita ? new Date(v.visita).toISOString() : null,
          responsavel_id: v.responsavel_id || null,
        };
      case "vistoriado":
        return {
          parecer: v.parecer || null,
          causa: v.causa || null,
          parecer_texto: v.parecer_texto,
          codigo_sequencia: v.codigo_sequencia,
          tecnico_nome: v.tecnico_nome,
          tecnico_assinatura: v.tecnico_assinatura,
        };
      case "em_execucao":
        return c.status === "aguardando_aceite"
          ? {}
          : {
              execucao_por: v.execucao_por,
              empreiteiro_id: v.execucao_por === "empreiteiro" ? v.empreiteiro_id || null : null,
            };
      case "aguardando_aceite":
        return {
          solucao: v.solucao,
          checklist: v.checklist.filter((i) => i.text.trim()) as unknown as NonNullable<Json>,
        };
      case "concluido":
        return {
          aceite_nome: v.aceite_nome,
          aceite_assinatura: v.aceite_assinatura,
          tecnico_nome: v.tecnico_nome,
          tecnico_assinatura: v.tecnico_assinatura,
        };
      case "cancelado":
      case "improcedente":
        return { justificativa: v.justificativa };
      default:
        return {};
    }
  };
  const falta = faltaParaIr(c.status, para, {
    visita_agendada_para: v.visita || null,
    parecer: v.parecer || (c.parecer as Parecer | null),
    justificativa: v.justificativa,
    aceite_assinatura: v.aceite_assinatura,
  });

  return (
    <div className="space-y-3">
      <p className="font-extrabold text-obra-grafite">{rotuloAcao(c.status, para)}</p>

      {(para === "triagem" || para === "visita_agendada") && (
        <label className="block">
          <span className="obra-label">Responsável pelo atendimento</span>
          <select
            className="field w-full"
            value={v.responsavel_id}
            onChange={(e) => mudar("responsavel_id", e.target.value)}
          >
            <option value="">A definir</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      {para === "triagem" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="obra-label">Prioridade</span>
            <select
              className="field w-full"
              value={v.prioridade}
              onChange={(e) => mudar("prioridade", e.target.value as Prioridade)}
            >
              {(["urgente", "alta", "normal", "baixa"] as Prioridade[]).map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="obra-label">Garantia</span>
            <select
              className="field w-full"
              value={v.garantia}
              onChange={(e) => mudar("garantia", e.target.value)}
            >
              <option value="dentro">Dentro da garantia</option>
              <option value="fora">Fora da garantia</option>
              <option value="a_verificar">A verificar</option>
            </select>
          </label>
        </div>
      )}
      {para === "visita_agendada" && (
        <label className="block">
          <span className="obra-label">Data e hora da visita</span>
          <input
            type="datetime-local"
            className="obra-input"
            value={v.visita}
            onChange={(e) => mudar("visita", e.target.value)}
          />
        </label>
      )}
      {para === "vistoriado" && (
        <>
          <fieldset>
            <legend className="obra-label">Parecer</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {PARECERES.map((p) => (
                <label
                  key={p}
                  className={`flex min-h-12 items-center gap-2 rounded-2xl border px-3 text-sm font-bold ${v.parecer === p ? "border-obra-laranja bg-obra-bege" : "border-obra-borda"}`}
                >
                  <input
                    type="radio"
                    name="parecer"
                    checked={v.parecer === p}
                    onChange={() => mudar("parecer", p)}
                    className="h-5 w-5"
                  />
                  {ROTULO_PARECER[p]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="obra-label">Causa provável</span>
            <select
              className="field w-full"
              value={v.causa}
              onChange={(e) => mudar("causa", e.target.value as Causa)}
            >
              <option value="">Escolha…</option>
              {CAUSAS.map((x) => (
                <option key={x} value={x}>
                  {ROTULO_CAUSA[x]}
                </option>
              ))}
            </select>
          </label>
          {atividades.length > 0 && (
            <label className="block">
              <span className="obra-label">Atividade do sequenciamento (rastreabilidade)</span>
              <select
                className="field w-full"
                value={v.codigo_sequencia}
                onChange={(e) => mudar("codigo_sequencia", e.target.value)}
              >
                <option value="">Todas do sistema</option>
                {atividades.map((a) => (
                  <option key={a} value={a}>
                    {rotuloAtividade(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="obra-label">Análise técnica</span>
            <textarea
              className="obra-input min-h-24"
              value={v.parecer_texto}
              onChange={(e) => mudar("parecer_texto", e.target.value)}
            />
          </label>
          <Assinatura
            rotulo="Técnico"
            nome={v.tecnico_nome}
            img={v.tecnico_assinatura}
            onNome={(x) => mudar("tecnico_nome", x)}
            onImg={(x) => mudar("tecnico_assinatura", x)}
          />
          <p className="text-xs text-obra-suave">
            Envie as fotos da vistoria na seção Fotos (fase “durante”).
          </p>
        </>
      )}
      {para === "em_execucao" && c.status !== "aguardando_aceite" && (
        <>
          <fieldset>
            <legend className="obra-label">Quem executa</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["propria", "Equipe própria"],
                  ["empreiteiro", "Empreiteiro"],
                ] as const
              ).map(([k, l]) => (
                <label
                  key={k}
                  className={`flex min-h-12 items-center gap-2 rounded-2xl border px-3 text-sm font-bold ${v.execucao_por === k ? "border-obra-laranja bg-obra-bege" : "border-obra-borda"}`}
                >
                  <input
                    type="radio"
                    name="execucao"
                    checked={v.execucao_por === k}
                    onChange={() => mudar("execucao_por", k)}
                    className="h-5 w-5"
                  />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          {v.execucao_por === "empreiteiro" && (
            <label className="block">
              <span className="obra-label">Empreiteiro</span>
              <select
                className="field w-full"
                value={v.empreiteiro_id}
                onChange={(e) => mudar("empreiteiro_id", e.target.value)}
              >
                <option value="">Escolha…</option>
                {empreiteiros.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {para === "em_execucao" && c.status === "aguardando_aceite" && (
        <label className="block">
          <span className="obra-label">Por que o cliente não aceitou?</span>
          <textarea
            className="obra-input min-h-20"
            value={v.motivo}
            onChange={(e) => mudar("motivo", e.target.value)}
          />
        </label>
      )}
      {para === "aguardando_aceite" && (
        <>
          <label className="block">
            <span className="obra-label">Solução aplicada</span>
            <textarea
              className="obra-input min-h-24"
              value={v.solucao}
              onChange={(e) => mudar("solucao", e.target.value)}
            />
          </label>
          <Checklist itens={v.checklist} onChange={(x) => mudar("checklist", x)} />
          <p className="text-xs text-obra-suave">
            Envie as fotos do serviço pronto na seção Fotos (fase “depois”).
          </p>
        </>
      )}
      {para === "concluido" && (
        <>
          <Assinatura
            rotulo={areaComum ? "Síndico ou administradora (aceite) *" : "Cliente (aceite) *"}
            nome={v.aceite_nome}
            img={v.aceite_assinatura}
            onNome={(x) => mudar("aceite_nome", x)}
            onImg={(x) => mudar("aceite_assinatura", x)}
          />
          <Assinatura
            rotulo="Técnico"
            nome={v.tecnico_nome}
            img={v.tecnico_assinatura}
            onNome={(x) => mudar("tecnico_nome", x)}
            onImg={(x) => mudar("tecnico_assinatura", x)}
          />
        </>
      )}
      {(para === "cancelado" || para === "improcedente") && (
        <label className="block">
          <span className="obra-label">Justificativa *</span>
          <textarea
            className="obra-input min-h-24"
            value={v.justificativa}
            onChange={(e) => mudar("justificativa", e.target.value)}
            placeholder={
              para === "improcedente"
                ? "Ex.: dano causado por impacto; fora do prazo de garantia do sistema"
                : "Ex.: cliente desistiu; chamado duplicado"
            }
          />
          {para === "improcedente" && (
            <span className="mt-1 block text-xs text-obra-suave">
              Vai na carta de improcedência do laudo.
            </span>
          )}
        </label>
      )}

      {falta.length > 0 && (
        <ul className="space-y-1 text-sm text-obra-nc" role="status">
          {falta.map((x) => (
            <li key={x} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {x}
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onVoltar}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn"
          disabled={ocupado || falta.length > 0}
          onClick={async () => {
            setOcupado(true);
            await onSalvar(
              campos(),
              v.motivo.trim() ? `Aceite recusado: ${v.motivo.trim()}` : undefined,
            );
            setOcupado(false);
          }}
        >
          Confirmar
        </button>
      </div>
    </div>
  );
}

function Assinatura({
  rotulo,
  nome,
  img,
  onNome,
  onImg,
}: {
  rotulo: string;
  nome: string;
  img: string | null;
  onNome: (v: string) => void;
  onImg: (v: string | null) => void;
}) {
  return (
    <div className="space-y-2 rounded-2xl border border-obra-borda p-3">
      <p className="text-sm font-bold text-obra-grafite">Assinatura — {rotulo}</p>
      <label className="block">
        <span className="obra-label">Nome</span>
        <input className="obra-input" value={nome} onChange={(e) => onNome(e.target.value)} />
      </label>
      <SignaturePad value={img} onChange={onImg} />
    </div>
  );
}

const RESULTADOS: CheckResult[] = ["C", "A", "P"];
function Checklist({
  itens,
  onChange,
}: {
  itens: OrderCheck[];
  onChange: (x: OrderCheck[]) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="obra-label">Checklist do serviço</legend>
      {itens.map((it, k) => (
        <div key={k} className="space-y-2 rounded-2xl border border-obra-borda p-2">
          <div className="flex gap-2">
            <input
              className="obra-input flex-1"
              placeholder="Item a verificar"
              value={it.text}
              aria-label={`Item ${k + 1}`}
              onChange={(e) =>
                onChange(itens.map((x, i) => (i === k ? { ...x, text: e.target.value } : x)))
              }
            />
            <button
              type="button"
              className="obra-icone-btn"
              aria-label={`Remover item ${k + 1}`}
              onClick={() => onChange(itens.filter((_, i) => i !== k))}
            >
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div
            className="grid grid-cols-3 gap-2"
            role="group"
            aria-label={`Situação do item ${k + 1}`}
          >
            {RESULTADOS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={it.result === r}
                onClick={() => onChange(itens.map((x, i) => (i === k ? { ...x, result: r } : x)))}
                className={`flex min-h-11 items-center justify-center gap-1 rounded-xl border text-xs font-bold ${it.result === r ? "border-obra-laranja bg-obra-bege text-obra-grafite" : "border-obra-borda text-obra-suave"}`}
              >
                <OrderCheckIcon r={r} /> {checkLabel[r]}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        type="button"
        className="obra-btn-claro w-full text-sm"
        onClick={() => onChange([...itens, { text: "", result: null }])}
      >
        <Plus className="h-4 w-4" aria-hidden /> Adicionar item
      </button>
    </fieldset>
  );
}

// ───────────── vistoria e execução (registro) ─────────────

function Vistoria({ c }: { c: Chamado }) {
  return (
    <section className="obra-card space-y-2 p-4" aria-labelledby="t-vist">
      <h2 id="t-vist" className="font-extrabold text-obra-grafite">
        Vistoria
      </h2>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <Campo r="Vistoriado em" v={dataHora(c.vistoriado_em)} />
        <Campo r="Parecer" v={c.parecer ? ROTULO_PARECER[c.parecer as Parecer] : "—"} />
        <Campo r="Causa provável" v={c.causa ? ROTULO_CAUSA[c.causa as Causa] : "—"} />
        <Campo
          r="Atividade"
          v={c.codigo_sequencia ? rotuloAtividade(c.codigo_sequencia) : "Todas do sistema"}
        />
      </dl>
      {c.parecer_texto && (
        <p className="whitespace-pre-wrap text-sm text-obra-grafite">{c.parecer_texto}</p>
      )}
    </section>
  );
}

function Execucao({ c, empreiteiro }: { c: Chamado; empreiteiro: string }) {
  const itens = ((c.checklist as unknown as OrderCheck[]) ?? []).filter((i) => i.text?.trim());
  return (
    <section className="obra-card space-y-2 p-4" aria-labelledby="t-exec">
      <h2 id="t-exec" className="font-extrabold text-obra-grafite">
        Execução
      </h2>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <Campo
          r="Quem executa"
          v={
            c.execucao_por === "empreiteiro"
              ? `Empreiteiro: ${empreiteiro || "—"}`
              : c.execucao_por === "propria"
                ? "Equipe própria"
                : "—"
          }
        />
        <Campo r="Início" v={dataHora(c.execucao_inicio)} />
        {c.concluido_em && <Campo r="Concluído em" v={dataHora(c.concluido_em)} />}
      </dl>
      {c.solucao && <p className="whitespace-pre-wrap text-sm text-obra-grafite">{c.solucao}</p>}
      {itens.length > 0 && (
        <ul className="space-y-1 text-sm">
          {itens.map((i, k) => (
            <li key={k} className="flex items-center gap-2">
              {i.result ? <OrderCheckIcon r={i.result} /> : <span className="w-5" />}
              <span className="text-obra-grafite">{i.text}</span>
              <span className="text-xs text-obra-suave">
                {i.result ? checkLabel[i.result] : "sem resposta"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const Campo = ({ r, v }: { r: string; v: ReactNode }) => (
  <div>
    <dt className="text-xs font-bold text-obra-suave">{r}</dt>
    <dd className="text-obra-grafite">{v}</dd>
  </div>
);

// ───────────── rastreabilidade ─────────────

function Rastreio({ c, atividadesDoSistema }: { c: Chamado; atividadesDoSistema: string[] }) {
  const [dados, setDados] = useState<{ fvs: FvsDoLocal[]; tarefas: TarefaDoLocal[] } | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    rastreabilidade(c.local_id)
      .then(setDados)
      .catch(() => setErro(true));
  }, [c.local_id]);
  const codigos = useMemo(
    () => (c.codigo_sequencia ? [c.codigo_sequencia] : atividadesDoSistema),
    [c.codigo_sequencia, atividadesDoSistema],
  );
  const fvs = useMemo(
    () => (dados ? ligadosAsAtividades(dados.fvs, (f) => f.codigos, codigos) : null),
    [dados, codigos],
  );
  const tarefas = useMemo(
    () => (dados ? ligadosAsAtividades(dados.tarefas, (t) => [t.codigo], codigos) : null),
    [dados, codigos],
  );
  const empreiteirosResp = [
    ...new Set(
      [
        ...(fvs?.ligados ?? []).map((f) => f.empreiteiro),
        ...(tarefas?.ligados ?? []).map((t) => t.empreiteiro),
      ].filter(Boolean),
    ),
  ];

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-rast">
      <h2 id="t-rast" className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <History className="h-5 w-5" aria-hidden /> Rastreabilidade
      </h2>
      <p className="text-xs text-obra-suave">
        {fvs?.filtrado
          ? `FVS e tarefas deste local ligadas a ${c.codigo_sequencia ? rotuloAtividade(c.codigo_sequencia) : `atividades de ${c.sistema_nome}`}.`
          : "FVS e tarefas deste local (escolha o sistema ou a atividade para filtrar)."}
      </p>
      {erro && <p className="text-sm text-obra-nc">Não foi possível carregar a rastreabilidade.</p>}
      {!dados && !erro && <p className="text-sm text-obra-suave">Carregando…</p>}
      {dados && (
        <>
          {empreiteirosResp.length > 0 && (
            <p className="text-sm text-obra-grafite">
              <strong>Empreiteiro{empreiteirosResp.length > 1 ? "s" : ""} que executou:</strong>{" "}
              {empreiteirosResp.join(", ")}
            </p>
          )}
          <div className="space-y-1">
            <p className="text-sm font-bold text-obra-grafite">FVS ({fvs!.ligados.length})</p>
            {fvs!.ligados.length === 0 ? (
              <p className="text-sm text-obra-suave">Nenhuma FVS encontrada.</p>
            ) : (
              <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
                {fvs!.ligados.slice(0, 8).map((f) => (
                  <li key={f.id}>
                    <Link
                      to="/fvs/$id"
                      params={{ id: f.id }}
                      className="flex min-h-12 flex-col justify-center px-3 py-2 text-sm hover:bg-obra-fundo"
                    >
                      <span className="font-bold text-obra-grafite">
                        FVS #{String(f.numero).padStart(4, "0")} · {f.modelo}
                      </span>
                      <span className="text-xs text-obra-suave">
                        {dataBr(f.data)} · {f.status === "concluida" ? "concluída" : f.status}
                        {f.empreiteiro ? ` · ${f.empreiteiro}` : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-obra-grafite">
              Tarefas do Last Planner ({tarefas!.ligados.length})
            </p>
            {tarefas!.ligados.length === 0 ? (
              <p className="text-sm text-obra-suave">Nenhuma tarefa encontrada.</p>
            ) : (
              <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda">
                {tarefas!.ligados.slice(0, 8).map((t) => (
                  <li key={t.id} className="px-3 py-2 text-sm">
                    <span className="block font-bold text-obra-grafite">{t.nome}</span>
                    <span className="block text-xs text-obra-suave">
                      {dataBr(t.inicio)} a {dataBr(t.termino)} ·{" "}
                      {t.concluidaEm
                        ? `concluída em ${dataBr(t.concluidaEm.slice(0, 10))}`
                        : `${Math.round(t.executado)}% executado`}
                      {t.empreiteiro ? ` · ${t.empreiteiro}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ───────────── fotos ─────────────

function Fotos({
  fotos,
  podeApagar,
  onAdicionar,
  onRemover,
}: {
  fotos: FotoAt[];
  podeApagar: (f: FotoAt) => boolean;
  onAdicionar: (fase: FaseFoto, arqs: File[]) => Promise<void>;
  onRemover: (f: FotoAt) => Promise<void>;
}) {
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-fotos">
      <h2 id="t-fotos" className="font-extrabold text-obra-grafite">
        Fotos
      </h2>
      {FASES.map((fase) => {
        const daFase = fotos.filter((f) => f.fase === fase);
        return (
          <CampoFotos
            key={fase}
            rotulo={`${ROTULO_FASE[fase]} (${daFase.length})`}
            fotos={daFase.map((f) => ({ id: f.id, src: f.url }))}
            onAdicionar={(arqs) => onAdicionar(fase, arqs)}
            onRemover={async (id) => {
              const f = daFase.find((x) => x.id === id);
              if (f && podeApagar(f)) await onRemover(f);
            }}
          />
        );
      })}
    </section>
  );
}

// ───────────── custos (só gerência) ─────────────

interface Material {
  descricao: string;
  valor: number;
}
function CustosChamado({ chamadoId }: { chamadoId: string }) {
  const [c, setC] = useState<{
    material: string;
    mao_de_obra: string;
    empreiteiro: string;
    observacao: string;
    materiais: Material[];
  } | null>(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    lerCustos(chamadoId)
      .then((x: Custos | null) =>
        setC({
          material: x ? String(x.material).replace(".", ",") : "",
          mao_de_obra: x ? String(x.mao_de_obra).replace(".", ",") : "",
          empreiteiro: x ? String(x.empreiteiro).replace(".", ",") : "",
          observacao: x?.observacao ?? "",
          materiais: ((x?.materiais as unknown as Material[]) ?? []).filter(
            (m) => m && typeof m.descricao === "string",
          ),
        }),
      )
      .catch(() => setMsg("Não foi possível carregar os custos."));
  }, [chamadoId]);
  if (!c) return null;
  const num = (s: string) => {
    const n = lerNumero(s);
    return n === null || Number.isNaN(n) || n < 0 ? 0 : n;
  };
  const somaMateriais = c.materiais.reduce((s, m) => s + centavos(m.valor || 0), 0n);
  const material = c.materiais.length ? somaMateriais : centavos(num(c.material));
  const total = material + centavos(num(c.mao_de_obra)) + centavos(num(c.empreiteiro));
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-custos">
      <h2 id="t-custos" className="font-extrabold text-obra-grafite">
        Custos do reparo{" "}
        <span className="text-xs font-normal text-obra-suave">(só admin e engenheiro veem)</span>
      </h2>
      <div className="space-y-2">
        <span className="obra-label">Materiais</span>
        {c.materiais.map((m, k) => (
          <div key={k} className="grid grid-cols-[1fr_7rem_auto] gap-2">
            <input
              className="obra-input"
              aria-label={`Material ${k + 1}`}
              value={m.descricao}
              onChange={(e) =>
                setC({
                  ...c,
                  materiais: c.materiais.map((x, i) =>
                    i === k ? { ...x, descricao: e.target.value } : x,
                  ),
                })
              }
            />
            <input
              className="obra-input text-right tabular-nums"
              inputMode="decimal"
              aria-label={`Valor do material ${k + 1}`}
              defaultValue={m.valor ? String(m.valor).replace(".", ",") : ""}
              onChange={(e) =>
                setC({
                  ...c,
                  materiais: c.materiais.map((x, i) =>
                    i === k ? { ...x, valor: num(e.target.value) } : x,
                  ),
                })
              }
            />
            <button
              type="button"
              className="obra-icone-btn"
              aria-label={`Remover material ${k + 1}`}
              onClick={() => setC({ ...c, materiais: c.materiais.filter((_, i) => i !== k) })}
            >
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="obra-btn-claro w-full text-sm"
          onClick={() => setC({ ...c, materiais: [...c.materiais, { descricao: "", valor: 0 }] })}
        >
          <Plus className="h-4 w-4" aria-hidden /> Adicionar material
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {!c.materiais.length && (
          <label className="block">
            <span className="obra-label">Material (R$)</span>
            <input
              className="obra-input text-right tabular-nums"
              inputMode="decimal"
              value={c.material}
              onChange={(e) => setC({ ...c, material: e.target.value })}
            />
          </label>
        )}
        <label className="block">
          <span className="obra-label">Mão de obra (R$)</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="decimal"
            value={c.mao_de_obra}
            onChange={(e) => setC({ ...c, mao_de_obra: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Empreiteiro (R$)</span>
          <input
            className="obra-input text-right tabular-nums"
            inputMode="decimal"
            value={c.empreiteiro}
            onChange={(e) => setC({ ...c, empreiteiro: e.target.value })}
          />
        </label>
      </div>
      <p className="text-sm font-extrabold text-obra-grafite">Total: {reais(total)}</p>
      {msg && <p className="obra-aviso">{msg}</p>}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setMsg("");
          try {
            await salvarCustos(chamadoId, {
              material: Number(material) / 100,
              mao_de_obra: Number(centavos(num(c.mao_de_obra))) / 100,
              empreiteiro: Number(centavos(num(c.empreiteiro))) / 100,
              observacao: c.observacao,
              materiais: c.materiais.filter((m) =>
                m.descricao.trim(),
              ) as unknown as Custos["materiais"],
            });
            setMsg("Custos salvos.");
          } catch {
            setMsg("Não foi possível salvar os custos.");
          } finally {
            setOcupado(false);
          }
        }}
      >
        Salvar custos
      </button>
    </section>
  );
}

// ───────────── linha do tempo ─────────────

function LinhaDoTempo({
  eventos,
  nomePessoa,
  onComentar,
}: {
  eventos: Evento[];
  nomePessoa: (id: string | null) => string;
  onComentar: (t: string, publico: boolean) => Promise<void>;
}) {
  const [texto, setTexto] = useState("");
  const [publico, setPublico] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-tempo">
      <h2 id="t-tempo" className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <CalendarClock className="h-5 w-5" aria-hidden /> Linha do tempo
      </h2>
      {eventos.length === 0 ? (
        <p className="text-sm text-obra-suave">Nenhum registro ainda.</p>
      ) : (
        <ol className="space-y-3 border-l-2 border-obra-borda pl-4">
          {[...eventos].reverse().map((e) => (
            <li key={e.id} className="relative">
              <span
                className={`absolute -left-[1.4rem] top-1 h-3 w-3 rounded-full ${e.tipo === "status" ? "bg-obra-laranja" : "bg-obra-neutro"}`}
                aria-hidden
              />
              <p className="text-xs text-obra-suave">
                {dataHora(e.created_at)} · {nomePessoa(e.autor_id) || "Sistema"}
              </p>
              {e.tipo === "status" ? (
                <p className="text-sm font-bold text-obra-grafite">
                  {e.status_de ? `${ROTULO_STATUS_AT[e.status_de as StatusAt]} → ` : ""}
                  {ROTULO_STATUS_AT[e.status_para as StatusAt]}
                </p>
              ) : (
                <p className="flex items-start gap-1.5 text-sm text-obra-grafite">
                  <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
                  <span className="whitespace-pre-wrap">{e.comentario}</span>
                </p>
              )}
              {e.tipo !== "status" && e.publico && (
                <span className="mt-0.5 inline-block rounded-full bg-obra-bege px-2 py-0.5 text-[11px] font-bold text-obra-laranja-texto">
                  Visível ao cliente
                </span>
              )}
              {e.tipo === "status" && e.comentario && (
                <p className="text-sm text-obra-grafite">{e.comentario}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      <label className="block">
        <span className="obra-label">Comentário</span>
        <textarea
          className="obra-input min-h-20"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: cliente ligou para remarcar"
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-obra-grafite">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={publico}
          onChange={(e) => setPublico(e.target.checked)}
        />
        Visível ao cliente no link de acompanhamento
      </label>
      <button
        type="button"
        className="obra-btn-claro w-full"
        disabled={!texto.trim() || ocupado}
        onClick={async () => {
          setOcupado(true);
          try {
            await onComentar(texto.trim(), publico);
            setTexto("");
            setPublico(false);
          } finally {
            setOcupado(false);
          }
        }}
      >
        <MessageSquare className="h-5 w-5" aria-hidden /> Comentar
      </button>
    </section>
  );
}

// ───────────── OS antiga e edição dos dados ─────────────

function Legado({ dados }: { dados: Record<string, unknown> }) {
  const fotos = Array.isArray(dados["photos"])
    ? (dados["photos"] as string[]).filter((f) => typeof f === "string")
    : [];
  const valor = typeof dados["value"] === "string" ? dados["value"] : "";
  const numero = typeof dados["numeroNoAparelho"] === "number" ? dados["numeroNoAparelho"] : null;
  return (
    <details className="obra-card p-4">
      <summary className="min-h-11 cursor-pointer font-extrabold text-obra-grafite">
        Dados da OS original
      </summary>
      <div className="mt-2 space-y-2 text-sm text-obra-grafite">
        <p>Este chamado veio de uma Ordem de Serviço do módulo antigo.</p>
        {valor && <p>Valor informado na OS: R$ {valor}</p>}
        {numero !== null && <p>Número no aparelho: {numero}</p>}
        {fotos.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {fotos.map((f, k) => (
              <img
                key={k}
                src={f}
                alt={`Foto ${k + 1} da OS original`}
                className="aspect-square w-full rounded-xl object-cover"
              />
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function EditarDados({
  c,
  salvar,
}: {
  c: Chamado;
  salvar: (campos: CamposChamado, msg: string) => Promise<boolean>;
}) {
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState({
    solicitante_nome: c.solicitante_nome,
    solicitante_telefone: c.solicitante_telefone,
    solicitante_email: c.solicitante_email,
    descricao: c.descricao,
  });
  if (!aberto)
    return (
      <button type="button" className="obra-btn-claro w-full" onClick={() => setAberto(true)}>
        Editar dados do solicitante e descrição
      </button>
    );
  return (
    <section className="obra-card space-y-3 p-4">
      <h2 className="font-extrabold text-obra-grafite">Editar dados</h2>
      {(
        [
          ["solicitante_nome", "Nome do solicitante"],
          ["solicitante_telefone", "Telefone"],
          ["solicitante_email", "E-mail"],
        ] as const
      ).map(([k, l]) => (
        <label key={k} className="block">
          <span className="obra-label">{l}</span>
          <input
            className="obra-input"
            value={v[k]}
            onChange={(e) => setV({ ...v, [k]: e.target.value })}
          />
        </label>
      ))}
      <label className="block">
        <span className="obra-label">Descrição</span>
        <textarea
          className="obra-input min-h-24"
          value={v.descricao}
          onChange={(e) => setV({ ...v, descricao: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={() => setAberto(false)}>
          Voltar
        </button>
        <button
          type="button"
          className="obra-btn"
          onClick={async () => {
            if (await salvar(v, "Dados salvos.")) setAberto(false);
          }}
        >
          Salvar
        </button>
      </div>
    </section>
  );
}

// ───────────── link do cliente (só acompanhamento) ─────────────

function LinkCliente({ c, onRenovado }: { c: Chamado; onRenovado: (c: Chamado) => void }) {
  const [msg, setMsg] = useState("");
  const link = linkDoCliente(c.token_publico);
  const texto = `Acompanhe o seu chamado ${numeroAt(c.numero)} de assistência técnica: ${link}`;
  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-link">
      <h2 id="t-link" className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Link2 className="h-5 w-5" aria-hidden /> Link de acompanhamento do cliente
      </h2>
      <p className="text-sm text-obra-suave">
        O cliente vê o andamento, as datas e os comentários marcados como visíveis, sem login. Não
        mostra custos, contatos nem comentários internos.
      </p>
      <p className="break-all rounded-2xl bg-obra-fundo p-3 text-xs text-obra-grafite">{link}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn text-sm"
          onClick={async () => {
            setMsg("");
            try {
              if (navigator.share)
                await navigator.share({ title: numeroAt(c.numero), text: texto });
              else {
                await navigator.clipboard.writeText(texto);
                setMsg("Mensagem com o link copiada.");
              }
            } catch {
              /* o usuário fechou o compartilhamento */
            }
          }}
        >
          <Share2 className="h-4 w-4" aria-hidden /> Enviar ao cliente
        </button>
        <button
          type="button"
          className="obra-btn-claro text-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setMsg("Link copiado.");
            } catch {
              setMsg("Não foi possível copiar. Selecione o link acima.");
            }
          }}
        >
          <Copy className="h-4 w-4" aria-hidden /> Copiar link
        </button>
      </div>
      <button
        type="button"
        className="obra-btn-claro w-full text-sm"
        onClick={async () => {
          if (
            !window.confirm("Criar um novo link? O link já enviado ao cliente deixa de funcionar.")
          )
            return;
          try {
            onRenovado(await renovarLinkDoCliente(c.id));
          } catch {
            setMsg("Não foi possível criar um novo link.");
          }
        }}
      >
        <RefreshCw className="h-4 w-4" aria-hidden /> Trocar o link (invalida o anterior)
      </button>
      {msg && (
        <p role="status" className="text-sm text-obra-grafite">
          {msg}
        </p>
      )}
    </section>
  );
}

// ───────────── cobrança do reparo ao empreiteiro (só admin e engenheiro) ─────────────

const ROTULO_COBRANCA: Record<string, string> = {
  proposta: "Proposta (aguardando aprovação)",
  aprovada: "Aprovada: será descontada na próxima medição do contrato",
  descontada: "Descontada na medição",
  cancelada: "Cancelada",
};

function CobrancaEmpreiteiro({ c }: { c: Chamado }) {
  const [cob, setCob] = useState<Cobranca | null | undefined>(undefined);
  const [contratos, setContratos] = useState<ContratoResumo[]>([]);
  const [contratoId, setContratoId] = useState("");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const recarregar = useCallback(() => lerCobranca(c.id).then(setCob), [c.id]);
  useEffect(() => {
    recarregar().catch(() => setCob(null));
    listarContratos(c.empreendimento_id)
      .then((l) => {
        const validos = l.filter((x) => x.status === "vigente" || x.status === "encerrado");
        const doEmpreiteiro = c.empreiteiro_id
          ? validos.filter((x) => x.empreiteiro_id === c.empreiteiro_id)
          : [];
        const lista = doEmpreiteiro.length ? doEmpreiteiro : validos;
        setContratos(lista);
        if (lista.length === 1) setContratoId(lista[0]!.id);
      })
      .catch(() => undefined);
    lerCustos(c.id)
      .then((k) => {
        if (!k) return;
        const total = centavos(k.material) + centavos(k.mao_de_obra) + centavos(k.empreiteiro);
        if (total > 0n) setValor((Number(total) / 100).toFixed(2).replace(".", ","));
      })
      .catch(() => undefined);
    setDescricao(c.sistema_nome ? `reparo de ${c.sistema_nome.toLowerCase()}` : "reparo");
  }, [c.id, c.empreendimento_id, c.empreiteiro_id, c.sistema_nome, recarregar]);

  const acao = async (fn: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    setMsg("");
    try {
      await fn();
      await recarregar();
      setMsg(ok);
    } catch (e) {
      setMsg(
        e instanceof Error && /Só|precisa|Valor|não muda|Use/i.test(e.message)
          ? e.message
          : "Não foi possível salvar.",
      );
    } finally {
      setOcupado(false);
    }
  };
  const n = lerNumero(valor);
  const contrato = contratos.find((x) => x.id === (cob?.contrato_id ?? contratoId));

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-cobranca">
      <h2 id="t-cobranca" className="font-extrabold text-obra-grafite">
        Cobrança do reparo ao empreiteiro
      </h2>
      <p className="text-sm text-obra-suave">
        Chamado procedente por falha de execução: o custo do reparo pode ser descontado na próxima
        medição do contrato do empreiteiro, depois de aprovado.
      </p>
      {cob === undefined ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : cob === null ? (
        contratos.length === 0 ? (
          <p className="text-sm text-obra-grafite">
            Nenhum contrato vigente ou encerrado neste empreendimento para descontar.
          </p>
        ) : (
          <>
            <label className="block">
              <span className="obra-label">Contrato</span>
              <select
                className="field w-full"
                value={contratoId}
                onChange={(e) => setContratoId(e.target.value)}
              >
                <option value="">Escolha…</option>
                {contratos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.numero} · {x.empreiteiro}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-[8rem_1fr] gap-2">
              <label className="block">
                <span className="obra-label">Valor (R$)</span>
                <input
                  className="obra-input text-right tabular-nums"
                  inputMode="decimal"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="obra-label">Descrição no boletim</span>
                <input
                  className="obra-input"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              className="obra-btn w-full"
              disabled={ocupado || !contratoId || n === null || !(n > 0)}
              onClick={() =>
                void acao(
                  () =>
                    proporCobranca({
                      empreendimento_id: c.empreendimento_id,
                      chamado_id: c.id,
                      contrato_id: contratoId,
                      valor: Number(centavos(n!)) / 100,
                      descricao: descricao.trim(),
                    }),
                  "Cobrança proposta. Falta aprovar.",
                )
              }
            >
              Propor cobrança
            </button>
          </>
        )
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-obra-grafite">
            <strong>{reais(centavos(cob.valor))}</strong> ·{" "}
            {contrato ? `${contrato.numero} · ${contrato.empreiteiro}` : "contrato"}
            {cob.descricao ? ` · ${cob.descricao}` : ""}
          </p>
          <p
            className={`text-sm font-bold ${cob.status === "cancelada" ? "text-obra-suave" : "text-obra-laranja-texto"}`}
          >
            {ROTULO_COBRANCA[cob.status]}
          </p>
          {cob.status === "descontada" && cob.medicao_id && (
            <Link
              to="/orcamento/medicoes/$id"
              params={{ id: cob.medicao_id }}
              className="obra-link text-sm"
            >
              Abrir o boletim de medição
            </Link>
          )}
          {cob.status === "proposta" && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={ocupado}
                onClick={() =>
                  void acao(
                    () => atualizarCobranca(cob.id, { status: "aprovada" }),
                    "Cobrança aprovada.",
                  )
                }
              >
                Aprovar
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm text-obra-nc"
                disabled={ocupado}
                onClick={() =>
                  window.confirm("Apagar a proposta de cobrança?") &&
                  void acao(() => apagarCobranca(cob.id), "Proposta apagada.")
                }
              >
                Apagar
              </button>
            </div>
          )}
          {cob.status === "aprovada" && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                disabled={ocupado}
                onClick={() =>
                  void acao(
                    () => atualizarCobranca(cob.id, { status: "proposta" }),
                    "Voltou para proposta.",
                  )
                }
              >
                Voltar a proposta
              </button>
              <button
                type="button"
                className="obra-btn-claro text-sm text-obra-nc"
                disabled={ocupado}
                onClick={() =>
                  window.confirm("Cancelar a cobrança? Não dá para desfazer.") &&
                  void acao(
                    () => atualizarCobranca(cob.id, { status: "cancelada" }),
                    "Cobrança cancelada.",
                  )
                }
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      )}
      {msg && (
        <p role="status" className="text-sm text-obra-grafite">
          {msg}
        </p>
      )}
    </section>
  );
}
