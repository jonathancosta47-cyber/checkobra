import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Building,
  ChevronRight,
  ClipboardList,
  Database,
  FileBarChart,
  FileUp,
  Globe,
  HardHat,
  ListOrdered,
  Package,
  Headset,
  type LucideIcon,
  NotebookPen,
  CircleAlert,
  Box,
  ShoppingCart,
  CreditCard,
} from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { moduloDaRota } from "@/lib/assinatura";
import { Pagina } from "@/components/modulos";
import { SoGerencia, useSuperAdmin } from "@/components/AcessoConfig";

export const Route = createFileRoute("/configuracoes/")({
  head: () => ({ meta: [{ title: "Configurações — CheckObra" }] }),
  component: Page,
});

type Opcao = {
  to:
    | "/configuracoes/empresa"
    | "/configuracoes/modelos"
    | "/configuracoes/empreiteiros"
    | "/configuracoes/importacoes"
    | "/configuracoes/sinapi"
    | "/configuracoes/insumos"
    | "/configuracoes/sequenciamento"
    | "/configuracoes/assistencia"
    | "/configuracoes/diario"
    | "/configuracoes/causas"
    | "/configuracoes/bim"
    | "/configuracoes/suprimentos"
    | "/configuracoes/assinatura"
    | "/relatorios"
    | "/configuracoes/padrao";
  titulo: string;
  desc: string;
  Icone: LucideIcon;
};
const OPCOES: Opcao[] = [
  {
    to: "/configuracoes/modelos",
    titulo: "Modelos de FVS",
    desc: "Itens de verificação, critérios e versões",
    Icone: ClipboardList,
  },
  {
    to: "/configuracoes/empreiteiros",
    titulo: "Empreiteiros",
    desc: "Quem executa os serviços da obra",
    Icone: HardHat,
  },
  {
    to: "/configuracoes/assistencia",
    titulo: "Assistência técnica",
    desc: "Sistemas, prazos de garantia e SLA dos chamados",
    Icone: Headset,
  },
  {
    to: "/configuracoes/bim",
    titulo: "BIM",
    desc: "Categorias IFC → atividades do sequenciamento (cores do modelo 3D)",
    Icone: Box,
  },
  {
    to: "/configuracoes/causas",
    titulo: "Causas de atraso",
    desc: "Opções de causa da reunião semanal e do painel do Planejar",
    Icone: CircleAlert,
  },
  {
    to: "/configuracoes/diario",
    titulo: "Diário de obra",
    desc: "Regra de dia impraticável e frentes com alerta de chuva",
    Icone: NotebookPen,
  },
  {
    to: "/configuracoes/suprimentos",
    titulo: "Suprimentos",
    desc: "Lead times de compra, folga, avisos por e-mail e compradores",
    Icone: ShoppingCart,
  },
  {
    to: "/configuracoes/sequenciamento",
    titulo: "Sequenciamento executivo",
    desc: "Frentes e atividades que organizam orçamento, Planejar e FVS",
    Icone: ListOrdered,
  },
  {
    to: "/configuracoes/insumos",
    titulo: "Insumos e composições",
    desc: "Insumos próprios, composições com custo calculado e importação de listas",
    Icone: Package,
  },
  {
    to: "/configuracoes/sinapi",
    titulo: "Base SINAPI",
    desc: "Consultar insumos e composições; insumos da empresa",
    Icone: Database,
  },
  {
    to: "/configuracoes/importacoes",
    titulo: "Importações",
    desc: "Trazer cronograma do MS Project ou de planilha",
    Icone: FileUp,
  },
  {
    to: "/relatorios",
    titulo: "Relatórios",
    desc: "Indicadores e relatórios de AT, vistorias e FVS",
    Icone: FileBarChart,
  },
  {
    to: "/configuracoes/empresa",
    titulo: "Empresa",
    desc: "Nome, dados e logos dos relatórios",
    Icone: Building,
  },
];

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia>
          <Opcoes />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function Opcoes() {
  const superAdmin = useSuperAdmin();
  const perfil = usePerfil();
  const { liberado } = useAssinatura();
  // só as configurações dos módulos do plano; a Assinatura, para o admin da empresa
  const doPlano: Opcao[] = [
    ...(perfil.papel === "admin_empresa"
      ? [
          {
            to: "/configuracoes/assinatura" as const,
            titulo: "Assinatura",
            desc: "Plano, módulos incluídos, vencimento e uso dos limites",
            Icone: CreditCard,
          },
        ]
      : []),
    ...OPCOES.filter((o) => {
      const m = moduloDaRota(o.to);
      return !m || liberado(m);
    }),
  ];
  const lista = superAdmin
    ? [
        ...doPlano,
        {
          to: "/configuracoes/padrao" as const,
          titulo: "Modelos padrão (super admin)",
          desc: "Publicar modelos para todas as empresas",
          Icone: Globe,
        },
      ]
    : doPlano;
  return (
    <ul className="obra-card divide-y divide-obra-borda overflow-hidden">
      {lista.map(({ to, titulo, desc, Icone }) => (
        <li key={to}>
          <Link
            to={to}
            className="flex min-h-18 items-center gap-3 px-4 py-4 transition hover:bg-obra-fundo"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-obra-marca text-obra-dourado-claro">
              <Icone className="h-6 w-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold text-obra-grafite">{titulo}</span>
              <span className="block truncate text-sm text-obra-suave">{desc}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
