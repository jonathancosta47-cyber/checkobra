// Itens da barra inferior (fora do AppShell para o fast refresh e para os testes).
// Relatórios fica em Configurações (o rótulo cortava a 360 px). "Orçar" é o rótulo curto do
// módulo Orçamento e Medições. A AT (Assistência Técnica, antiga OS) fica à direita, ao lado da FVS.
import {
  Building2,
  Calculator,
  CalendarRange,
  ClipboardCheck,
  Headset,
  Home,
  type LucideIcon,
} from "lucide-react";

export type ItemBarra = {
  to: "/" | "/at" | "/planejamento" | "/orcamento" | "/vistorias" | "/fvs";
  label: string;
  icon: LucideIcon;
  soGerencia?: boolean; // só admin e engenheiro (o inspetor não vê)
};

export const ESQUERDA: ItemBarra[] = [
  { to: "/", label: "Início", icon: Home },
  { to: "/planejamento", label: "Planejar", icon: CalendarRange },
  { to: "/orcamento", label: "Orçar", icon: Calculator, soGerencia: true },
];
export const DIREITA: ItemBarra[] = [
  { to: "/vistorias", label: "Vistorias", icon: Building2 },
  { to: "/fvs", label: "FVS", icon: ClipboardCheck },
  { to: "/at", label: "AT", icon: Headset },
];
