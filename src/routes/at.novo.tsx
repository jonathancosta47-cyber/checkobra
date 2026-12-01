import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, MapPin, Repeat, ShieldCheck, ShieldX } from "lucide-react";
import { Pagina, Pilulas } from "@/components/modulos";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import { usePerfil } from "@/components/PerfilContext";
import { SeletorLocal } from "@/components/SeletorLocal";
import { CampoFotos } from "@/components/CampoFotos";
import { SignaturePad } from "@/components/SignaturePad";
import { listarLocais } from "@/lib/empreendimentos-store";
import {
  caminhoDoLocal,
  nomeDoCaminho,
  type Empreendimento,
  type Local,
} from "@/lib/empreendimentos";
import {
  chamadosDaUnidade,
  criarChamado,
  entregaDaUnidade,
  lerEntregaAreasComuns,
  listarPrazosDoEmpreendimento,
  type AjustePrazo,
  enviarFotoAt,
  listarSistemas,
  type ChamadoResumo,
  type SistemaAt,
} from "@/lib/assistencia-store";
import {
  anterioresDaUnidade,
  calcularGarantia,
  entregaParaGarantia,
  prazoDoSistema,
  numeroAt,
  PRIORIDADES,
  ROTULO_CANAL,
  ROTULO_PRIORIDADE,
  ROTULO_RELACAO,
  ROTULO_STATUS_AT,
  type Canal,
  type Prioridade,
  type Relacao,
  type StatusAt,
} from "@/lib/assistencia";
import { dataBr, hojeLocal } from "@/lib/last-planner";

export const Route = createFileRoute("/at/novo")({
  head: () => ({
    meta: [
      { title: "Novo chamado — Assistência Técnica" },
      { name: "description", content: "Abrir um chamado de assistência técnica pós-obra." },
      { property: "og:title", content: "Novo chamado — Assistência Técnica" },
    ],
  }),
  // links antigos de edição da OS (/at/novo?id=...) abrem o chamado copiado
  // ?local=&atividade=&elemento= vem do visualizador 3D (elemento selecionado no modelo)
  validateSearch: (
    s: Record<string, unknown>,
  ): { id?: string; local?: string; atividade?: string; elemento?: string } => ({
    ...(typeof s["id"] === "string" ? { id: s["id"] } : {}),
    ...(typeof s["local"] === "string" ? { local: s["local"] } : {}),
    ...(typeof s["atividade"] === "string" ? { atividade: s["atividade"] } : {}),
    ...(typeof s["elemento"] === "string" ? { elemento: s["elemento"].slice(0, 400) } : {}),
  }),
  beforeLoad: ({ search }) => {
    if (search.id) throw redirect({ to: "/at/$id", params: { id: search.id }, replace: true });
  },
  component: Page,
});

function Page() {
  return (
    <Pagina className="pt-5">
      <ComEmpreendimento>{(emp) => <NovoChamado key={emp.id} emp={emp} />}</ComEmpreendimento>
    </Pagina>
  );
}

const CANAIS: Canal[] = ["telefone", "whatsapp", "email", "presencial", "app"];
const RELACOES: Relacao[] = ["proprietario", "morador", "sindico", "administradora", "outro"];

function NovoChamado({ emp }: { emp: Empreendimento }) {
  const perfil = usePerfil();
  const doModelo = Route.useSearch();
  const navigate = useNavigate();
  const [locais, setLocais] = useState<Local[] | null>(null);
  const [sistemas, setSistemas] = useState<SistemaAt[]>([]);
  const [local, setLocal] = useState<Local | null>(null);
  const [anteriores, setAnteriores] = useState<ChamadoResumo[]>([]);
  const [entregaVistoria, setEntregaVistoria] = useState<string | null>(null);
  const [entregaAreasComuns, setEntregaAreasComuns] = useState<string | null>(null);
  const [ajustes, setAjustes] = useState<AjustePrazo[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [f, setF] = useState({
    solicitante_nome: "",
    solicitante_telefone: "",
    solicitante_email: "",
    solicitante_documento: "",
    solicitante_relacao: "proprietario" as Relacao,
    canal: "telefone" as Canal,
    prioridade: "normal" as Prioridade,
    sistema_id: "",
    descricao: "",
    entrega_manual: "",
    abertura_nome: "",
  });
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [fotos, setFotos] = useState<{ id: string; src: string; arquivo: File }[]>([]);
  const mudar = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) =>
    setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    Promise.all([
      listarLocais([emp.id]),
      listarSistemas(),
      listarPrazosDoEmpreendimento(emp.id).catch(() => []),
      lerEntregaAreasComuns(emp.id).catch(() => null),
    ])
      .then(([l, s, a, ac]) => {
        setLocais(l);
        setSistemas(s.filter((x) => x.ativo));
        // vindo do modelo 3D: local (se for unidade ou área comum), sistema pela atividade e o
        // elemento (com o GlobalId) anotado na descrição
        const lm = doModelo.local ? l.find((x) => x.id === doModelo.local) : undefined;
        if (lm && (lm.tipo === "unidade" || lm.tipo === "area_comum")) setLocal(lm);
        const sist = doModelo.atividade
          ? s.find((x) => x.ativo && x.codigos_sequencia.includes(doModelo.atividade!))
          : undefined;
        if (sist || doModelo.elemento)
          setF((x) => ({
            ...x,
            ...(sist ? { sistema_id: sist.id } : {}),
            ...(doModelo.elemento ? { descricao: `${doModelo.elemento}\n` } : {}),
          }));
        setAjustes(a);
        setEntregaAreasComuns(ac);
      })
      .catch(() => setErro("Não foi possível carregar as unidades e os sistemas."));
  }, [emp.id, doModelo.local, doModelo.atividade, doModelo.elemento]);

  // ao escolher a unidade: chamados anteriores (reincidência) e data de entrega da vistoria
  useEffect(() => {
    if (!local) return;
    setAnteriores([]);
    setEntregaVistoria(null);
    chamadosDaUnidade(local.id)
      .then(setAnteriores)
      .catch(() => undefined);
    if (local.tipo === "unidade")
      entregaDaUnidade(local.id)
        .then(setEntregaVistoria)
        .catch(() => undefined);
  }, [local]);

  const sistema = sistemas.find((s) => s.id === f.sistema_id) ?? null;
  const prazo = prazoDoSistema(sistema, ajustes);
  const ajustado = !!sistema && ajustes.some((a) => a.sistema_id === sistema.id);
  const ent = entregaParaGarantia({
    tipoLocal: local?.tipo ?? "unidade",
    vistoria: entregaVistoria,
    areasComuns: entregaAreasComuns,
    manual: f.entrega_manual,
  });
  const entrega = ent.data;
  const garantia = calcularGarantia(entrega, prazo, hojeLocal());
  const reinc = useMemo(
    () =>
      local
        ? anterioresDaUnidade(anteriores, local.id, sistema?.nome ?? "")
        : { todos: [] as ChamadoResumo[], mesmoSistema: [] as ChamadoResumo[] },
    [anteriores, local, sistema],
  );
  const ultimoSolicitante = anteriores.find((c) => c.solicitante_nome.trim());
  const nomeLocal = local && locais ? nomeDoCaminho(caminhoDoLocal(locais, local.id)) : "";

  const salvar = async () => {
    if (!local) return;
    setSalvando(true);
    setErro("");
    try {
      const id = crypto.randomUUID();
      const c = await criarChamado({
        id,
        empreendimento_id: emp.id,
        local_id: local.id,
        canal: f.canal,
        prioridade: f.prioridade,
        solicitante_nome: f.solicitante_nome.trim(),
        solicitante_telefone: f.solicitante_telefone.trim(),
        solicitante_email: f.solicitante_email.trim(),
        solicitante_documento: f.solicitante_documento.trim(),
        solicitante_relacao: f.solicitante_relacao,
        descricao: f.descricao.trim(),
        sistema_id: sistema?.id ?? null,
        sistema_nome: sistema?.nome ?? "",
        data_entrega_unidade: entrega,
        // a data do empreendimento (áreas comuns) conta como informada
        data_entrega_origem: ent.origem === "vistoria" ? "vistoria" : entrega ? "manual" : null,
        garantia_prazo_anos: prazo,
        garantia_ate: garantia.ate,
        garantia: garantia.situacao,
        abertura_assinatura: assinatura,
        abertura_nome: f.abertura_nome.trim() || f.solicitante_nome.trim(),
        criado_por: perfil.id,
      });
      for (const ft of fotos)
        await enviarFotoAt({
          empresaId: perfil.empresaId,
          chamado: c,
          fase: "antes",
          arquivo: ft.arquivo,
        });
      navigate({ to: "/at/$id", params: { id: c.id }, replace: true });
    } catch {
      setErro("Não foi possível abrir o chamado. Verifique a internet e tente de novo.");
      setSalvando(false);
    }
  };

  if (!locais)
    return erro ? (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    ) : (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando…
      </p>
    );

  if (!local)
    return (
      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-obra-grafite">Onde é o problema?</h2>
        <p className="text-sm text-obra-suave">Escolha a unidade ou a área comum.</p>
        {locais.length === 0 ? (
          <p className="obra-card p-4 text-sm text-obra-grafite">
            Este empreendimento ainda não tem unidades cadastradas.{" "}
            <Link to="/empreendimentos/$id/estrutura" params={{ id: emp.id }} className="obra-link">
              Montar a estrutura
            </Link>
          </p>
        ) : (
          <SeletorLocal locais={locais} onEscolher={setLocal} aceita={["unidade", "area_comum"]} />
        )}
      </div>
    );

  const valido = f.solicitante_nome.trim() && f.descricao.trim().length >= 5;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valido) void salvar();
      }}
    >
      <section className="obra-card flex items-center gap-3 p-3">
        <MapPin className="h-5 w-5 shrink-0 text-obra-laranja-texto" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold text-obra-suave">Local do chamado</span>
          <span className="block font-extrabold text-obra-grafite">{nomeLocal}</span>
        </span>
        <button type="button" className="obra-btn-claro text-sm" onClick={() => setLocal(null)}>
          Trocar
        </button>
      </section>

      {reinc.todos.length > 0 && (
        <section
          className={`obra-card space-y-2 p-3 ${reinc.mesmoSistema.length ? "border-2 border-obra-nc" : ""}`}
          role={reinc.mesmoSistema.length ? "alert" : undefined}
        >
          {reinc.mesmoSistema.length > 0 ? (
            <p className="flex items-start gap-2 font-extrabold text-obra-nc">
              <Repeat className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              Reincidência: {reinc.mesmoSistema.length}{" "}
              {reinc.mesmoSistema.length === 1 ? "chamado anterior" : "chamados anteriores"} desta
              unidade em {sistema?.nome}.
            </p>
          ) : (
            <p className="text-sm font-bold text-obra-grafite">
              {reinc.todos.length}{" "}
              {reinc.todos.length === 1 ? "chamado anterior" : "chamados anteriores"} nesta unidade
            </p>
          )}
          <ul className="space-y-1 text-sm">
            {(reinc.mesmoSistema.length ? reinc.mesmoSistema : reinc.todos).slice(0, 4).map((c) => (
              <li key={c.id}>
                <Link to="/at/$id" params={{ id: c.id }} className="obra-link">
                  {numeroAt(c.numero)}
                </Link>{" "}
                · {dataBr(c.aberto_em.slice(0, 10))} · {c.sistema_nome || "sem sistema"} ·{" "}
                {ROTULO_STATUS_AT[c.status as StatusAt]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="obra-card space-y-3 p-4" aria-labelledby="t-solic">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="t-solic" className="font-extrabold text-obra-grafite">
            Solicitante
          </h2>
          {ultimoSolicitante && !f.solicitante_nome && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() =>
                setF((x) => ({
                  ...x,
                  solicitante_nome: ultimoSolicitante.solicitante_nome,
                  solicitante_telefone: ultimoSolicitante.solicitante_telefone,
                  solicitante_email: ultimoSolicitante.solicitante_email,
                  solicitante_documento: ultimoSolicitante.solicitante_documento,
                  solicitante_relacao: ultimoSolicitante.solicitante_relacao as Relacao,
                }))
              }
            >
              Usar {ultimoSolicitante.solicitante_nome.split(" ")[0]} (último chamado)
            </button>
          )}
        </div>
        <label className="block">
          <span className="obra-label">Nome *</span>
          <input
            className="obra-input"
            required
            value={f.solicitante_nome}
            onChange={(e) => mudar("solicitante_nome", e.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="obra-label">Telefone</span>
            <input
              className="obra-input"
              type="tel"
              inputMode="tel"
              value={f.solicitante_telefone}
              onChange={(e) => mudar("solicitante_telefone", e.target.value)}
            />
          </label>
          <label className="block">
            <span className="obra-label">E-mail</span>
            <input
              className="obra-input"
              type="email"
              value={f.solicitante_email}
              onChange={(e) => mudar("solicitante_email", e.target.value)}
            />
          </label>
          <label className="block">
            <span className="obra-label">CPF / CNPJ</span>
            <input
              className="obra-input"
              inputMode="numeric"
              value={f.solicitante_documento}
              onChange={(e) => mudar("solicitante_documento", e.target.value)}
            />
          </label>
          <label className="block">
            <span className="obra-label">Relação com o imóvel</span>
            <select
              className="field w-full"
              value={f.solicitante_relacao}
              onChange={(e) => mudar("solicitante_relacao", e.target.value as Relacao)}
            >
              {RELACOES.map((r) => (
                <option key={r} value={r}>
                  {ROTULO_RELACAO[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="obra-card space-y-3 p-4" aria-labelledby="t-prob">
        <h2 id="t-prob" className="font-extrabold text-obra-grafite">
          Problema
        </h2>
        <div>
          <span className="obra-label">Canal</span>
          <Pilulas
            label="Canal do chamado"
            opcoes={CANAIS.map((v) => ({ v, l: ROTULO_CANAL[v] }))}
            valor={f.canal}
            onChange={(v) => mudar("canal", v)}
          />
        </div>
        <div>
          <span className="obra-label">Prioridade</span>
          <Pilulas
            label="Prioridade"
            opcoes={PRIORIDADES.map((v) => ({ v, l: ROTULO_PRIORIDADE[v] }))}
            valor={f.prioridade}
            onChange={(v) => mudar("prioridade", v)}
          />
        </div>
        <label className="block">
          <span className="obra-label">Sistema</span>
          <select
            className="field w-full"
            value={f.sistema_id}
            onChange={(e) => mudar("sistema_id", e.target.value)}
          >
            <option value="">Escolha o sistema…</option>
            {sistemas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        {sistemas.length === 0 && (
          <p className="text-sm text-obra-suave">
            Nenhum sistema cadastrado.{" "}
            {perfil.papel !== "inspetor" ? (
              <Link to="/configuracoes/assistencia" className="obra-link">
                Cadastrar sistemas e prazos
              </Link>
            ) : (
              "Peça ao admin para cadastrar os sistemas e prazos de garantia."
            )}
          </p>
        )}
        <label className="block">
          <span className="obra-label">Descrição *</span>
          <textarea
            className="obra-input min-h-28"
            required
            value={f.descricao}
            onChange={(e) => mudar("descricao", e.target.value)}
            placeholder="O que acontece, onde e desde quando"
          />
        </label>
        <CampoFotos
          rotulo="Fotos (antes)"
          fotos={fotos}
          onAdicionar={async (arqs) =>
            setFotos((x) => [
              ...x,
              ...arqs.map((a) => ({
                id: crypto.randomUUID(),
                src: URL.createObjectURL(a),
                arquivo: a,
              })),
            ])
          }
          onRemover={(id) => setFotos((x) => x.filter((ft) => ft.id !== id))}
        />
      </section>

      <section className="obra-card space-y-3 p-4" aria-labelledby="t-gar">
        <h2 id="t-gar" className="font-extrabold text-obra-grafite">
          Garantia
        </h2>
        {ent.origem === "vistoria" || ent.origem === "empreendimento" ? (
          <p className="text-sm text-obra-grafite">
            {ent.origem === "vistoria" ? "Entrega da unidade" : "Entrega das áreas comuns"}:{" "}
            <strong>{dataBr(entrega)}</strong>{" "}
            {ent.origem === "vistoria"
              ? "(da vistoria de entrega)"
              : "(do cadastro do empreendimento)"}
          </p>
        ) : (
          <label className="block">
            <span className="obra-label">
              {local.tipo === "area_comum"
                ? "Data de entrega das áreas comuns"
                : "Data de entrega da unidade"}
            </span>
            <input
              type="date"
              className="obra-input"
              max={hojeLocal()}
              value={f.entrega_manual}
              onChange={(e) => mudar("entrega_manual", e.target.value)}
            />
            <span className="mt-1 block text-xs text-obra-suave">
              {local.tipo === "unidade"
                ? "Não há vistoria de entrega com data para esta unidade."
                : "Cadastre a entrega das áreas comuns em Configurações › Assistência técnica para não precisar digitar."}
            </span>
          </label>
        )}
        <p
          className={`flex items-center gap-2 rounded-2xl p-3 text-sm font-extrabold ${garantia.situacao === "dentro" ? "bg-obra-ok-fundo text-obra-ok" : garantia.situacao === "fora" ? "bg-obra-nc-fundo text-obra-nc" : "bg-obra-bege text-obra-grafite"}`}
          role="status"
        >
          {garantia.situacao === "dentro" ? (
            <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden />
          ) : garantia.situacao === "fora" ? (
            <ShieldX className="h-5 w-5 shrink-0" aria-hidden />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
          )}
          {garantia.texto}
          {sistema &&
            prazo !== null &&
            ` · ${sistema.nome}: ${String(prazo).replace(".", ",")} ${prazo === 1 ? "ano" : "anos"}${ajustado ? " (prazo deste empreendimento)" : ""}`}
        </p>
      </section>

      <section className="obra-card space-y-3 p-4" aria-labelledby="t-ass">
        <h2 id="t-ass" className="font-extrabold text-obra-grafite">
          Assinatura do solicitante <span className="font-normal text-obra-suave">(opcional)</span>
        </h2>
        <label className="block">
          <span className="obra-label">Nome de quem assina</span>
          <input
            className="obra-input"
            value={f.abertura_nome}
            placeholder={f.solicitante_nome}
            onChange={(e) => mudar("abertura_nome", e.target.value)}
          />
        </label>
        <SignaturePad value={assinatura} onChange={setAssinatura} />
      </section>

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button type="submit" className="obra-btn w-full" disabled={!valido || salvando}>
        {salvando ? "Abrindo…" : "Abrir chamado"}
      </button>
      {!valido && (
        <p className="text-center text-xs text-obra-suave">
          Preencha o nome do solicitante e a descrição.
        </p>
      )}
    </form>
  );
}
