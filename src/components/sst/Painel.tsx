// Painel de SST da obra: dias sem acidente com afastamento, taxas de frequência e gravidade (NBR
// 14280, horas-homem pelo efetivo do RDO), conformidade das inspeções por tema, ações abertas e
// atrasadas, frentes paralisadas, DDS e PT, trabalhadores bloqueados, documentos vencendo; links do
// Modo TV (gestão SST) e relatórios.
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Copy, Monitor, ShieldCheck } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { dataBr } from "@/lib/last-planner";
import { DOCS_OBRA, gestorSst, situacaoDocsObra } from "@/lib/sst";
import {
  criarLinkTvSst,
  indicadoresSst,
  listarDocsObra,
  listarLinksTvSst,
  revogarLinkTvSst,
  urlTvSst,
  type IndicadoresSst,
  type LinkTvSst,
} from "@/lib/sst-store";
import { SemObra } from "./comum";
import { Relatorios } from "./Relatorios";

type Destino =
  | "/seguranca/inspecoes"
  | "/seguranca/pt"
  | "/seguranca/dds"
  | "/seguranca/ocorrencias"
  | "/seguranca/trabalhadores"
  | "/seguranca/documentos";

function Numero({
  rotulo,
  valor,
  sub,
  alerta = false,
  to,
}: {
  rotulo: string;
  valor: string;
  sub?: string;
  alerta?: boolean;
  to?: Destino;
}) {
  const corpo = (
    <>
      <dt className="text-[11px] font-bold leading-tight text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-2xl font-extrabold tabular-nums ${alerta ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
      {sub && <dd className="text-[11px] text-obra-suave">{sub}</dd>}
    </>
  );
  const cls = "block h-full rounded-xl bg-obra-fundo p-3";
  return (
    <div>
      {to ? (
        <Link to={to} className={`${cls} hover:ring-2 hover:ring-obra-laranja`}>
          {corpo}
        </Link>
      ) : (
        <div className={cls}>{corpo}</div>
      )}
    </div>
  );
}

export function Painel() {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const [ind, setInd] = useState<IndicadoresSst | null | undefined>(undefined);
  const [docs, setDocs] = useState<{ faltando: number; vencidos: number }>({
    faltando: 0,
    vencidos: 0,
  });
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  useEffect(() => {
    if (!obra) return;
    setInd(undefined);
    indicadoresSst(obra)
      .then(setInd)
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Erro ao carregar os indicadores."),
      );
    listarDocsObra(obra)
      .then((d) => {
        const s = situacaoDocsObra(
          d.map((x) => ({ tipo: x.tipo, versao: x.versao, validade: x.validade })),
          new Date().toISOString().slice(0, 10),
        );
        setDocs({ faltando: s.faltando.length, vencidos: s.vencidos.length });
      })
      .catch(() => undefined);
  }, [obra]);
  if (!obra) return <SemObra />;
  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (ind === undefined)
    return <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>;
  if (ind === null)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Sem acesso aos indicadores desta obra.
      </p>
    );
  const n = (v: number | null, casas = 0) =>
    v === null
      ? "—"
      : v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas });
  return (
    <div className="space-y-3">
      <section
        className="obra-card flex flex-wrap items-center gap-4 p-4"
        aria-label="Dias sem acidente"
      >
        <ShieldCheck className="h-12 w-12 shrink-0 text-obra-ok" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-5xl font-extrabold tabular-nums text-obra-grafite">
            {ind.dias_sem_acidente}
          </p>
          <p className="text-sm font-bold text-obra-suave">
            dias sem acidente com afastamento
            {ind.ultimo_acidente ? ` · último em ${dataBr(ind.ultimo_acidente)}` : ""}
          </p>
        </div>
      </section>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Numero
          rotulo="Taxa de frequência (12 meses)"
          valor={n(ind.tf, 2)}
          sub={`${ind.acidentes_afastamento_12m} acidente(s) c/ afastamento · ${n(ind.horas_homem_12m)} HHT`}
          to="/seguranca/ocorrencias"
        />
        <Numero
          rotulo="Taxa de gravidade (12 meses)"
          valor={n(ind.tg)}
          sub={`${ind.dias_perdidos_12m} dia(s) perdido(s)/debitado(s)`}
          to="/seguranca/ocorrencias"
        />
        <Numero
          rotulo="Conformidade das inspeções (30 dias)"
          valor={ind.conformidade_30d === null ? "—" : `${n(ind.conformidade_30d, 1)}%`}
          sub={`${ind.inspecoes_30d} inspeção(ões)`}
          alerta={ind.conformidade_30d !== null && ind.conformidade_30d < 80}
          to="/seguranca/inspecoes"
        />
        <Numero
          rotulo="Ações abertas / atrasadas"
          valor={`${ind.acoes_abertas} / ${ind.acoes_atrasadas}`}
          alerta={ind.acoes_atrasadas > 0}
          to="/seguranca/inspecoes"
        />
        <Numero
          rotulo="Frentes paralisadas"
          valor={String(ind.paralisacoes)}
          alerta={ind.paralisacoes > 0}
          to="/seguranca/inspecoes"
        />
        <Numero
          rotulo="DDS no mês"
          valor={String(ind.dds_mes)}
          sub={`${ind.presencas_mes} participação(ões)`}
          to="/seguranca/dds"
        />
        <Numero
          rotulo="PT vigentes / emitidas no mês"
          valor={`${ind.pts_vigentes} / ${ind.pts_mes}`}
          to="/seguranca/pt"
        />
        <Numero
          rotulo="Trabalhadores bloqueados"
          valor={`${ind.bloqueados}`}
          sub={`de ${ind.trabalhadores} ativos`}
          alerta={ind.bloqueados > 0}
          to="/seguranca/trabalhadores"
        />
        <Numero
          rotulo="ASO e treinamentos vencendo (30 dias)"
          valor={String(ind.docs_vencendo_30d)}
          alerta={ind.docs_vencendo_30d > 0}
          to="/seguranca/trabalhadores"
        />
        <Numero
          rotulo="Documentos da obra faltando / vencidos"
          valor={`${docs.faltando} / ${docs.vencidos}`}
          sub={`de ${DOCS_OBRA.filter((d) => d.obrigatorio).length} obrigatórios`}
          alerta={docs.faltando + docs.vencidos > 0}
          to="/seguranca/documentos"
        />
      </dl>
      {ind.por_tema_30d.length > 0 && (
        <section className="obra-card space-y-2 p-4" aria-label="Conformidade por tema">
          <h3 className="font-extrabold text-obra-grafite">Conformidade por tema (30 dias)</h3>
          <ul className="space-y-2">
            {ind.por_tema_30d.map((t) => (
              <li key={t.tema} className="space-y-1 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{t.tema}</span>
                  <span
                    className={`font-bold tabular-nums ${t.pct < 80 ? "text-obra-nc" : "text-obra-grafite"}`}
                  >
                    {n(t.pct, 1)}%{" "}
                    <span className="font-normal text-obra-suave">({t.itens} itens)</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
                  <div
                    className={`h-full rounded-full ${t.pct < 80 ? "bg-obra-nc" : "bg-obra-ok"}`}
                    style={{ width: `${Math.max(2, t.pct)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-obra-suave">
        Taxas pela NBR 14280: frequência = acidentes com afastamento × 1.000.000 ÷ horas-homem;
        gravidade = dias perdidos e debitados × 1.000.000 ÷ horas-homem. Horas-homem pelo efetivo
        dos RDOs dos últimos 12 meses × horas por dia (Configurações › Segurança).
      </p>
      <Relatorios obra={obra} />
      {gestorSst(perfil.papel) && <LinksTv obra={obra} />}
    </div>
  );
}

function LinksTv({ obra }: { obra: string }) {
  const [links, setLinks] = useState<LinkTvSst[]>([]);
  const [nome, setNome] = useState("TV da obra");
  const [dias, setDias] = useState("30");
  const [ok, setOk] = useState("");
  const [erro, setErro] = useState("");
  const carregar = useCallback(
    () =>
      listarLinksTvSst(obra)
        .then(setLinks)
        .catch(() => undefined),
    [obra],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const ativos = links.filter(
    (l) => !l.revogado_em && (!l.expira_em || l.expira_em > new Date().toISOString()),
  );
  return (
    <section className="obra-card space-y-2 p-4" aria-label="Modo TV">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Monitor className="h-5 w-5" aria-hidden /> Modo TV
      </h3>
      <p className="text-xs text-obra-suave">
        Placar só leitura para a TV da obra, sem login. Mostra só números (nenhum nome, CPF ou dado
        de saúde). Quem tem o link vê: revogue quando não precisar mais.
      </p>
      <ul className="divide-y divide-obra-borda text-sm">
        {ativos.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              {l.nome || "TV"}{" "}
              {l.expira_em ? `· até ${dataBr(l.expira_em.slice(0, 10))}` : "· sem expiração"}
            </span>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() =>
                void navigator.clipboard.writeText(urlTvSst(l.token)).then(() => {
                  setOk("Link copiado.");
                  setTimeout(() => setOk(""), 1500);
                })
              }
            >
              <Copy className="h-4 w-4" aria-hidden /> Copiar link
            </button>
            <a
              href={urlTvSst(l.token)}
              target="_blank"
              rel="noreferrer"
              className="obra-link min-h-11 leading-[2.75rem]"
            >
              Abrir
            </a>
            <button
              type="button"
              className="obra-link min-h-11 text-obra-nc"
              onClick={() => {
                if (window.confirm("Revogar este link? A TV para de mostrar o placar."))
                  void revogarLinkTvSst(l.id).then(carregar);
              }}
            >
              Revogar
            </button>
          </li>
        ))}
      </ul>
      {ok && <p className="text-sm font-bold text-obra-ok">{ok}</p>}
      <div className="grid grid-cols-[1fr_7rem_auto] gap-2">
        <input
          className="obra-input"
          aria-label="Nome do link"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <select
          className="obra-input"
          aria-label="Validade"
          value={dias}
          onChange={(e) => setDias(e.target.value)}
        >
          <option value="7">7 dias</option>
          <option value="30">30 dias</option>
          <option value="180">6 meses</option>
          <option value="">Sem prazo</option>
        </select>
        <button
          type="button"
          className="obra-btn min-h-11 px-3"
          onClick={() =>
            void criarLinkTvSst(obra, nome, dias ? Number(dias) : null)
              .then(carregar)
              .catch((e: unknown) =>
                setErro(e instanceof Error ? e.message : "Não foi possível criar."),
              )
          }
        >
          Criar
        </button>
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}
