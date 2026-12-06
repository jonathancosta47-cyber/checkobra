// Itens da barra inferior (fora do AppShell para o fast refresh e para os testes).
// Relatórios fica em Configurações (o rótulo cortava a 360 px). "Orçar" é o rótulo curto do
// módulo Orçamento e Medições. A AT (Assistência Técnica, antiga OS) fica à direita, ao lado da FVS.
// O Diário de Obra ocupa o lugar da Início, que abre tocando no nome da empresa no topo.
import {
  Building2,
  Calculator,
  CalendarRange,
  ClipboardCheck,
  Headset,
  NotebookPen,
  type LucideIcon,
} from "lucide-react";

export type ItemBarra = {
  to: "/diario" | "/at" | "/planejamento" | "/orcamento" | "/vistorias" | "/fvs";
  label: string;
  icon: LucideIcon;
  soGerencia?: boolean; // só admin e engenheiro (o inspetor não vê)
  modulos?: string[]; // aparece se algum destes módulos estiver liberado no plano
};

export const ESQUERDA: ItemBarra[] = [
  // Diário de Obra no lugar de Início; a Início abre pelo nome da empresa no cabeçalho
  { to: "/diario", label: "Diário", icon: NotebookPen, modulos: ["diario_obra"] },
  { to: "/planejamento", label: "Planejar", icon: CalendarRange, modulos: ["planejamento"] },
  {
    to: "/orcamento",
    label: "Orçar",
    icon: Calculator,
    soGerencia: true,
    modulos: ["orcamento", "medicoes"],
  },
];
export const DIREITA: ItemBarra[] = [
  { to: "/vistorias", label: "Vistorias", icon: Building2, modulos: ["vistorias"] },
  { to: "/fvs", label: "FVS", icon: ClipboardCheck, modulos: ["fvs"] },
  { to: "/at", label: "AT", icon: Headset, modulos: ["assistencia_tecnica"] },
];
