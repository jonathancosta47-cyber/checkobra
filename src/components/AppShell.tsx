import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Building2,
  Calculator,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  Home,
  LogOut,
  Plus,
  NotebookPen,
  Settings,
  ShieldCheck,
  SquareKanban,
  ListTodo,
  ShoppingCart,
  X,
  type LucideIcon,
  HardHat,
} from "lucide-react";
import { signOut, type FieldSession } from "@/lib/field-auth";
import {
  destinoDoMais,
  CONTRATO,
  emContratos,
  emOrcamento,
  itensDaBarra,
  emPlanejamento,
  emDiario,
  emQualidade,
  DIARIO,
  moduloDaRota,
  MODULOS,
  ORCAMENTO,
  PLANEJAMENTO,
  PROJETOS,
  TAREFAS,
  SUPRIMENTOS,
} from "@/lib/modules";
import { ICONE_MODULO } from "@/components/modulos";
import { SequenciamentoProvider } from "@/components/SequenciamentoContext";
import { DIREITA, ESQUERDA, itemAtivo, type ItemBarra } from "@/components/barra-itens";
import { usePendenciasQualidade } from "@/components/pendencias-qualidade";
import { PerfilValor, SemEmpresa, usePerfil, usePerfilCarregado } from "@/components/PerfilContext";
import { gerencia } from "@/lib/fvs-db";
import { modulosDaRota } from "@/lib/assinatura";
import { souMaster } from "@/lib/assinatura-store";
import {
  AssinaturaProvider,
  FaixaAssinatura,
  ModuloBloqueado,
} from "@/components/AssinaturaContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import {
  EmpreendimentoProvider,
  EscolherEmpreendimento,
  useEmpreendimentos,
} from "@/components/EmpreendimentoContext";
import { SinoNotificacoes } from "@/components/tarefas/SinoNotificacoes";

// Títulos do cabeçalho por rota (só apresentação).
const TITULOS: [prefixo: string, titulo: string][] = [
  ["/at/novo", "Novo chamado"],
  ["/at/", "Chamado de AT"],
  ["/at", "Assistência Técnica"],
  ["/vistorias/nova", "Vistoria de entrega"],
  ["/vistorias/", "Vistoria de entrega"],
  ["/vistorias", "Vistorias de entrega"],
  ["/fvs/nova", "Ficha FVS"],
  ["/fvs/", "Ficha FVS"],
  ["/fvs", "FVS"],
  ["/planejamento/nova", "Nova tarefa"],
  ["/planejamento/sequencia", "Sequenciamento"],
  ["/planejamento/vinculos", "Vínculos do cronograma"],
  ["/planejamento/", "Tarefa"],
  ["/planejamento", "Prazo"],
  ["/gestao-vista", "Gestão à Vista"],
  ["/relatorios", "Relatórios"],
  ["/projetos/documentos/", "Documento"],
  ["/projetos/anexo/", "Anexo em PDF"],
  ["/projetos/", "Quadro de projetos"],
  ["/projetos", "Projetos"],
  ["/tarefas", "Agenda e Tarefas"],
  ["/qualidade", "Qualidade"],
  ["/suprimentos", "Gestão de Suprimentos"],
  ["/seguranca", "Segurança do Trabalho"],
  ["/pessoas", "Gestão de Pessoas"],
  ["/configuracoes/seguranca", "Segurança"],
  ["/configuracoes/suprimentos", "Suprimentos"],
  ["/configuracoes/assinatura", "Assinatura"],
  ["/bim/", "Modelo 3D"],
  ["/bim", "Modelos 3D"],
  ["/diario/", "RDO"],
  ["/diario", "RDO"],
  ["/orcamento/novo", "Novo orçamento"],
  ["/orcamento/contratos/novo", "Novo contrato"],
  ["/orcamento/contratos/", "Contrato"],
  ["/orcamento/medicoes/", "Boletim de medição"],
  ["/orcamento/", "Orçamento"],
  ["/orcamento", "Custo"],
  ["/configuracoes/modelos/novo", "Novo modelo de FVS"],
  ["/configuracoes/modelos/", "Modelo de FVS"],
  ["/configuracoes/modelos", "Modelos de FVS"],
  ["/configuracoes/empreiteiros", "Empreiteiros"],
  ["/configuracoes/empresa", "Empresa"],
  ["/configuracoes/assistencia", "Assistência técnica"],
  ["/configuracoes/diario", "Diário de obra"],
  ["/configuracoes/causas", "Causas de atraso"],
  ["/configuracoes/bim", "BIM"],
  ["/configuracoes/padrao", "Modelos padrão"],
  ["/configuracoes/importacoes/cronograma", "Importar cronograma"],
  ["/configuracoes/importacoes/sinapi", "Importar base SINAPI"],
  ["/configuracoes/importacoes/orcamento", "Importar orçamento"],
  ["/configuracoes/importacoes", "Importações"],
  ["/configuracoes/sinapi", "Base SINAPI"],
  ["/configuracoes/insumos", "Insumos e composições"],
  ["/configuracoes/sequenciamento", "Sequenciamento executivo"],
  ["/sequenciamento/", "Atividade"],
  ["/configuracoes", "Configurações"],
  ["/empreendimentos/novo", "Novo empreendimento"],
];
// Rotas /empreendimentos/<id>/estrutura e /empreendimentos/<id>
const TITULO_EMPREENDIMENTO = (p: string) =>
  p.endsWith("/estrutura")
    ? "Estrutura"
    : p.endsWith("/modelos")
      ? "Modelos BIM"
      : "Empreendimento";
export function tituloDaRota(pathname: string) {
  const p = pathname.replace(/\/+$/, "") || "/";
  const hit = TITULOS.find(([pre]) =>
    pre.endsWith("/") ? p.startsWith(pre) : p === pre || p.startsWith(pre + "/"),
  );
  if (hit) return hit[1];
  if (p.startsWith("/empreendimentos/")) return TITULO_EMPREENDIMENTO(p);
  return p === "/" ? "Empreendimentos" : "CheckObra";
}

// Moldura das páginas logadas: cabeçalho laranja + barra de navegação inferior.
// Carrega a empresa (perfil) uma vez para o app inteiro: sem empresa, todas as abas
// mostram "Criar empresa / Tenho convite". Nada disso aparece na impressão/PDF (no-print).
export function AppShell({ session, children }: { session: FieldSession; children: ReactNode }) {
  const { pathname } = useLocation();
  const { perfil, carregando, erro, recarregar } = usePerfilCarregado();
  const titulo = tituloDaRota(pathname);
  const [master, setMaster] = useState(false);
  useEffect(() => {
    void souMaster().then(setMaster);
  }, [session.userId]);

  if (perfil)
    return (
      <PerfilValor perfil={perfil}>
        <AssinaturaProvider>
          <EmpreendimentoProvider>
            <SequenciamentoProvider>
              <Moldura
                pathname={pathname}
                cabecalho={
                  <>
                    <FaixaAssinatura />
                    <AppHeader
                      title={titulo}
                      subtitulo={perfil.empresaNome}
                      seletor={<SeletorEmpreendimento />}
                      configuracoes={gerencia(perfil.papel)}
                      master={master}
                      sino={<SinoNotificacoes />}
                    />
                  </>
                }
              >
                <ConteudoDoPlano pathname={pathname} empresa={perfil.empresaNome}>
                  {children}
                </ConteudoDoPlano>
              </Moldura>
            </SequenciamentoProvider>
          </EmpreendimentoProvider>
        </AssinaturaProvider>
      </PerfilValor>
    );
  return (
    <Moldura
      pathname={pathname}
      semNav
      cabecalho={<AppHeader title="CheckObra" subtitulo={session.email} master={master} />}
    >
      <main className="mx-auto w-full max-w-3xl px-4 pb-6">
        <div className="relative z-10 -mt-7">
          {carregando ? (
            <p role="status" className="obra-card p-5 text-center text-obra-suave">
              Carregando…
            </p>
          ) : erro ? (
            <div className="obra-card space-y-3 p-5 text-center">
              <p role="alert" className="obra-alerta-erro">
                Não foi possível carregar sua empresa. Verifique a internet.
              </p>
              <button type="button" className="obra-btn w-full" onClick={recarregar}>
                Tentar de novo
              </button>
            </div>
          ) : (
            <SemEmpresa onPronto={recarregar} />
          )}
        </div>
      </main>
    </Moldura>
  );
}

// Módulo fora do plano: em vez da tela, o aviso "Este módulo não faz parte do seu plano".
function ConteudoDoPlano({
  pathname,
  empresa,
  children,
}: {
  pathname: string;
  empresa: string;
  children: ReactNode;
}) {
  const { liberado, carregando } = useAssinatura();
  const modulos = modulosDaRota(pathname);
  if (modulos && !carregando && !modulos.some((m) => liberado(m)))
    return <ModuloBloqueado modulo={modulos[0]!} empresa={empresa} />;
  return <>{children}</>;
}

function Moldura({
  pathname,
  cabecalho,
  children,
  semNav,
}: {
  pathname: string;
  cabecalho: ReactNode;
  children: ReactNode;
  semNav?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-obra-fundo">
      {cabecalho}
      <div className="obra-com-nav">{children}</div>
      {!semNav && <BottomNav pathname={pathname} />}
    </div>
  );
}

function AppHeader({
  title,
  subtitulo,
  seletor,
  configuracoes,
  master,
  sino,
}: {
  title: string;
  subtitulo: string;
  seletor?: ReactNode;
  configuracoes?: boolean;
  master?: boolean;
  sino?: ReactNode; // notificações (só com perfil e assinatura carregados)
}) {
  const [busy, setBusy] = useState(false);
  return (
    <header className="obra-cabecalho no-print relative z-0">
      <div className="mx-auto max-w-3xl px-3 pb-10 pt-3">
        <div className="flex items-center gap-2">
          {/* Configurações: só admin e engenheiro */}
          {configuracoes ? (
            <Link
              to="/configuracoes"
              className="obra-icone-btn"
              aria-label="Configurações"
              title="Configurações"
            >
              <Settings className="h-5 w-5" aria-hidden />
            </Link>
          ) : (
            <span className="w-12 shrink-0" aria-hidden />
          )}
          {/* a Início abre tocando no título/empresa (o Diário ocupa o lugar dela na barra) */}
          <Link
            to="/"
            className="min-w-0 flex-1 rounded-2xl text-center transition hover:bg-obra-verde-claro"
            aria-label={`${title} · ${subtitulo}. Ir para a Início`}
            title="Ir para a Início"
          >
            <h1 className="truncate text-lg font-extrabold leading-tight">{title}</h1>
            <p className="truncate text-xs font-semibold opacity-80">{subtitulo}</p>
          </Link>
          {master && (
            <a
              href="/admin"
              className="obra-icone-btn"
              aria-label="Painel master"
              title="Painel master"
            >
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </a>
          )}
          {sino}
          <button
            type="button"
            className="obra-icone-btn"
            aria-label={busy ? "Saindo…" : "Sair"}
            title="Sair"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              // ao sair, o AuthGate percebe e leva para /login
              await signOut().finally(() => setBusy(false));
            }}
          >
            <LogOut className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {seletor && <div className="mt-2 flex justify-center">{seletor}</div>}
      </div>
    </header>
  );
}

// Botão no cabeçalho com o empreendimento atual; abre a lista para trocar.
function SeletorEmpreendimento() {
  const { atual } = useEmpreendimentos();
  const [aberto, setAberto] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setAberto(false), [pathname]);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="dialog"
        className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-extrabold ring-1 ring-obra-dourado/60 transition hover:bg-obra-verde-claro"
      >
        <Building2 className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{atual ? atual.nome : "Escolher empreendimento"}</span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
      </button>
      {aberto && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Trocar empreendimento"
        >
          <button
            type="button"
            className="absolute inset-0 bg-obra-grafite/40"
            aria-label="Fechar"
            onClick={() => setAberto(false)}
          />
          <div className="absolute inset-x-0 top-4 mx-auto max-w-lg px-3 text-left text-obra-grafite">
            <EscolherEmpreendimento
              titulo="Trocar empreendimento"
              onEscolhido={() => setAberto(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

type Item = ItemBarra;

function BottomNav({ pathname: bruto }: { pathname: string }) {
  const pathname = bruto.replace(/\/+$/, "") || "/";
  const navigate = useNavigate();
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  const barra = itensDaBarra(ESQUERDA, DIREITA, gerencia(perfil.papel), liberado);
  const [menu, setMenu] = useState(false);
  const qualidade = emQualidade(pathname);
  const destino = qualidade ? null : destinoDoMais(pathname);
  const pendencias = usePendenciasQualidade(
    barra.direita.some((i) => i.contador === "qualidade"),
    liberado,
  );
  useEffect(() => setMenu(false), [pathname]);

  const item = (i: Item) => {
    const ativo = itemAtivo(pathname, i);
    const Icon = i.icon;
    const n = i.contador === "qualidade" ? pendencias : 0;
    return (
      <Link
        key={i.to}
        to={i.to}
        aria-current={ativo ? "page" : undefined}
        aria-label={n ? `${i.label}, ${n} ${n === 1 ? "pendência" : "pendências"}` : undefined}
        className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-bold tracking-tight transition ${ativo ? "text-obra-dourado-claro" : "text-obra-sobre-verde-inativo hover:text-obra-sobre-verde"}`}
      >
        <span
          className={`relative flex h-8 w-10 items-center justify-center rounded-full ${ativo ? "bg-obra-verde-claro" : ""}`}
        >
          {ativo && (
            <span
              aria-hidden
              className="absolute -top-2 left-1/2 h-1 w-6 -translate-x-1/2 rounded-full bg-obra-destaque"
            />
          )}
          <Icon className="h-5 w-5" aria-hidden strokeWidth={ativo ? 2.5 : 2} />
          {n > 0 && (
            <span
              aria-hidden
              className="absolute -right-0.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-obra-nc px-1 text-[10px] font-extrabold leading-none text-white"
            >
              {n > 99 ? "99+" : n}
            </span>
          )}
        </span>
        <span className="max-w-full truncate">{i.label}</span>
      </Link>
    );
  };

  const modulo = moduloDaRota(pathname);
  const rotuloMais = qualidade
    ? "Novo"
    : modulo
      ? MODULOS[modulo].novoRotulo
      : emPlanejamento(pathname)
        ? PLANEJAMENTO.novoRotulo
        : emDiario(pathname)
          ? DIARIO.novoRotulo
          : emContratos(pathname)
            ? CONTRATO.novoRotulo
            : emOrcamento(pathname)
              ? ORCAMENTO.novoRotulo
              : "Novo";

  return (
    <>
      {menu &&
        (qualidade ? (
          <MenuQualidade onClose={() => setMenu(false)} />
        ) : (
          <MenuNovo onClose={() => setMenu(false)} />
        ))}
      <nav
        aria-label="Navegação principal"
        className="no-print fixed inset-x-0 bottom-0 z-40 rounded-t-3xl bg-obra-marca shadow-[0_-8px_24px_-12px_oklch(0.2725_0.0189_160.99/0.35)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {/* itens + botão central + itens: o centro tem largura fixa (84 px) para o "+" e o rótulo dele ("Novo orçamento");
            as laterais dividem o resto (6 itens: ~44,7 px cada a 360 px; o maior rótulo, "Vistorias", tem ~40 px). */}
        <div
          className="mx-auto grid max-w-lg items-end px-1 pt-1.5 pb-1.5"
          style={{ minHeight: "var(--obra-nav-altura)", gridTemplateColumns: barra.colunas }}
        >
          {barra.esquerda.map(item)}
          <div className="flex flex-col items-center">
            <button
              type="button"
              aria-label={
                destino
                  ? rotuloMais
                  : qualidade
                    ? "Nova vistoria ou nova FVS"
                    : "Criar novo: escolher módulo"
              }
              aria-haspopup={destino ? undefined : "dialog"}
              aria-expanded={destino ? undefined : menu}
              onClick={() =>
                destino
                  ? navigate({
                      to: destino as
                        | "/at/novo"
                        | "/vistorias/nova"
                        | "/fvs/nova"
                        | "/planejamento/nova"
                        | "/orcamento/novo"
                        | "/orcamento/contratos/novo"
                        | "/diario/hoje",
                    })
                  : setMenu((v) => !v)
              }
              className="-mt-9 flex h-16 w-16 items-center justify-center rounded-full bg-obra-acao text-white shadow-obra ring-4 ring-obra-marca transition hover:bg-obra-acao-forte active:scale-95"
            >
              {menu ? (
                <X className="h-8 w-8" strokeWidth={2.75} aria-hidden />
              ) : (
                <Plus className="h-8 w-8" strokeWidth={2.75} aria-hidden />
              )}
            </button>
            <span className="mt-1 max-w-full truncate text-[11px] font-bold text-obra-sobre-verde">
              {rotuloMais}
            </span>
          </div>
          {barra.direita.map(item)}
        </div>
      </nav>
    </>
  );
}

const MODULO_DO_MENU: Record<string, string> = {
  at: "assistencia_tecnica",
  rdo: "diario_obra",
  proj: "projetos",
  tar: "tarefas",
  sup: "suprimentos",
  sst: "sst",
  vistorias: "vistorias",
  fvs: "fvs",
  lp: "planejamento",
  orc: "orcamento",
};

// Menu do "+" na Início e em Relatórios: escolher o que criar.
function MenuNovo({ onClose }: { onClose: () => void }) {
  const primeiro = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    primeiro.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const { liberado } = useAssinatura();
  const onde = atual ? ` em ${atual.nome}` : "";
  const opcoes: {
    chave: string;
    to:
      | "/at/novo"
      | "/vistorias/nova"
      | "/fvs/nova"
      | "/planejamento/nova"
      | "/empreendimentos/novo"
      | "/orcamento"
      | "/projetos"
      | "/tarefas"
      | "/suprimentos"
      | "/seguranca/inspecoes"
      | "/diario/hoje";
    rotulo: string;
    desc: string;
    Icone: LucideIcon;
  }[] = [
    ...(gerencia(perfil.papel)
      ? [
          {
            chave: "emp",
            to: "/empreendimentos/novo" as const,
            rotulo: "Novo empreendimento",
            desc: "Torres, pavimentos, unidades e áreas comuns",
            Icone: Building2,
          },
        ]
      : []),
    {
      chave: "at",
      to: "/at/novo",
      rotulo: MODULOS.at.novoRotulo,
      desc: `Assistência técnica pós-obra a clientes e proprietários${onde}`,
      Icone: ICONE_MODULO.at,
    },
    {
      chave: "rdo",
      to: "/diario/hoje",
      rotulo: "RDO de hoje",
      desc: `Diário de obra: clima, efetivo e atividades${onde}`,
      Icone: NotebookPen,
    },
    {
      chave: "proj",
      to: "/projetos",
      rotulo: PROJETOS.nome,
      desc: `${PROJETOS.descricao}${onde}`,
      Icone: SquareKanban,
    },
    {
      chave: "tar",
      to: "/tarefas",
      rotulo: TAREFAS.nome,
      desc: `${TAREFAS.descricao}${onde}`,
      Icone: ListTodo,
    },
    {
      chave: "sup",
      to: "/suprimentos",
      rotulo: SUPRIMENTOS.nome,
      desc: `${SUPRIMENTOS.descricao}${onde}`,
      Icone: ShoppingCart,
    },
    {
      chave: "sst",
      to: "/seguranca/inspecoes",
      rotulo: "Inspeção de segurança",
      desc: `Segurança do Trabalho: inspeções por NR, PT, DDS e EPI${onde}`,
      Icone: HardHat,
    },
    {
      chave: "vistorias",
      to: "/vistorias/nova",
      rotulo: MODULOS.vistorias.novoRotulo,
      desc: `Entrega de unidade: cômodos e pendências${onde}`,
      Icone: ICONE_MODULO.vistorias,
    },
    {
      chave: "fvs",
      to: "/fvs/nova",
      rotulo: MODULOS.fvs.novoRotulo,
      desc: `Verificação de serviço${onde}`,
      Icone: ICONE_MODULO.fvs,
    },
    ...(gerencia(perfil.papel)
      ? [
          {
            chave: "lp",
            to: "/planejamento/nova" as const,
            rotulo: "Nova tarefa (Prazo)",
            desc: `Programação semanal${onde}`,
            Icone: CalendarRange,
          },
          {
            chave: "orc",
            to: "/orcamento" as const,
            rotulo: "Custo",
            desc: `Planilha com SINAPI e BDI${onde}`,
            Icone: Calculator,
          },
        ]
      : []),
  ];
  // só o que faz parte do plano
  const visiveis = opcoes.filter(
    (o) => !MODULO_DO_MENU[o.chave] || liberado(MODULO_DO_MENU[o.chave]!),
  );
  return (
    <div
      className="no-print fixed inset-0 z-30"
      role="dialog"
      aria-modal="true"
      aria-label="O que você quer criar?"
    >
      <button
        type="button"
        className="absolute inset-0 bg-obra-grafite/40"
        aria-label="Fechar menu"
        onClick={onClose}
      />
      <div
        className="absolute inset-x-0 mx-auto max-w-lg px-3"
        style={{ bottom: "calc(var(--obra-nav-altura) + env(safe-area-inset-bottom) + 1.25rem)" }}
      >
        <ul className="obra-card space-y-1 p-2">
          {visiveis.map((o, k) => {
            const Icone = o.Icone;
            return (
              <li key={o.chave}>
                <Link
                  ref={k === 0 ? primeiro : undefined}
                  to={o.to}
                  onClick={onClose}
                  className="flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2 transition hover:bg-obra-fundo focus:bg-obra-fundo"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-marca text-obra-dourado-claro">
                    <Icone className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-extrabold text-obra-grafite">{o.rotulo}</span>
                    <span className="block truncate text-xs text-obra-suave">{o.desc}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// "+" dentro de Qualidade: só "Nova vistoria" e "Nova FVS" (dos módulos do plano).
function MenuQualidade({ onClose }: { onClose: () => void }) {
  const { liberado } = useAssinatura();
  const primeiro = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    primeiro.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const opcoes = [
    {
      to: "/vistorias/nova" as const,
      rotulo: MODULOS.vistorias.novoRotulo,
      desc: "Entrega de unidade: cômodos e pendências",
      Icone: ICONE_MODULO.vistorias,
      modulo: "vistorias",
    },
    {
      to: "/fvs/nova" as const,
      rotulo: MODULOS.fvs.novoRotulo,
      desc: "Verificação de serviço",
      Icone: ICONE_MODULO.fvs,
      modulo: "fvs",
    },
  ].filter((o) => liberado(o.modulo));
  return (
    <div
      className="no-print fixed inset-0 z-30"
      role="dialog"
      aria-modal="true"
      aria-label="Nova vistoria ou nova FVS"
    >
      <button
        type="button"
        className="absolute inset-0 bg-obra-grafite/40"
        aria-label="Fechar menu"
        onClick={onClose}
      />
      <div
        className="absolute inset-x-0 mx-auto max-w-lg px-3"
        style={{ bottom: "calc(var(--obra-nav-altura) + env(safe-area-inset-bottom) + 1.25rem)" }}
      >
        <ul className="obra-card space-y-1 p-2">
          {opcoes.map((o, k) => {
            const Icone = o.Icone;
            return (
              <li key={o.to}>
                <Link
                  ref={k === 0 ? primeiro : undefined}
                  to={o.to}
                  onClick={onClose}
                  className="flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2 transition hover:bg-obra-fundo focus:bg-obra-fundo"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-marca text-obra-dourado-claro">
                    <Icone className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-extrabold text-obra-grafite">{o.rotulo}</span>
                    <span className="block truncate text-xs text-obra-suave">{o.desc}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
