// Itens da barra inferior (fora do AppShell para o fast refresh e para os testes).
// Início · RDO · Prazo | + | Custo · Qualidade · Projetos. Os rótulos são curtos (até 9 letras)
// para caber a 360 px; as URLs e as chaves de módulo das assinaturas não mudam.
// A AT e Suprimentos ficam na tela de início e no menu do "+".
import {
  CalendarClock,
  CircleDollarSign,
  Home,
  Layers,
  NotebookPen,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type ItemBarra = {
  to: "/" | "/diario" | "/planejamento" | "/orcamento" | "/qualidade" | "/projetos";
  label: string;
  icon: LucideIcon;
  soGerencia?: boolean; // só admin e engenheiro (o inspetor não vê)
  modulos?: string[]; // aparece se algum destes módulos estiver liberado no plano
  ativoEm?: string[]; // outras rotas em que o item fica destacado
  contador?: "qualidade"; // número de pendências no ícone
};

export const ESQUERDA: ItemBarra[] = [
  { to: "/", label: "Início", icon: Home },
  { to: "/diario", label: "RDO", icon: NotebookPen, modulos: ["diario_obra"] },
  { to: "/planejamento", label: "Prazo", icon: CalendarClock, modulos: ["planejamento"] },
];
export const DIREITA: ItemBarra[] = [
  {
    to: "/orcamento",
    label: "Custo",
    icon: CircleDollarSign,
    soGerencia: true,
    modulos: ["orcamento", "medicoes"],
  },
  {
    to: "/qualidade",
    label: "Qualidade",
    icon: ShieldCheck,
    modulos: ["vistorias", "fvs"],
    ativoEm: ["/vistorias", "/fvs", "/entregas"],
    contador: "qualidade",
  },
  {
    to: "/projetos",
    label: "Projetos",
    icon: Layers,
    modulos: ["projetos", "bim"],
    ativoEm: ["/bim"],
  },
];

// Item destacado: "/" só na própria Início; os demais na rota e nas subrotas (e em ativoEm).
export function itemAtivo(pathname: string, i: Pick<ItemBarra, "to" | "ativoEm">) {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (i.to === "/") return p === "/";
  const em = (base: string) => p === base || p.startsWith(base + "/");
  return (
    em(i.to) ||
    (i.ativoEm ?? []).some(em) ||
    (/^\/empreendimentos\/[^/]+\/modelos$/.test(p) && i.to === "/projetos")
  );
}
