// Cor, barra e ícone de cada status da Gestão à Vista (o status nunca é só cor).
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleAlert,
  Clock,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { StatusGV } from "@/lib/gestao-vista";

export const ESTILO_STATUS: Record<StatusGV, { classe: string; barra: string; Icone: LucideIcon }> =
  {
    concluido: {
      classe: "bg-obra-ok-fundo text-obra-ok",
      barra: "bg-obra-ok",
      Icone: CheckCircle2,
    },
    em_dia: { classe: "bg-obra-info-fundo text-obra-info", barra: "bg-obra-info", Icone: Clock },
    alerta: {
      classe: "bg-obra-bege text-obra-laranja-texto",
      barra: "bg-obra-laranja-forte",
      Icone: AlertTriangle,
    },
    atrasado: { classe: "bg-obra-nc-fundo text-obra-nc", barra: "bg-obra-nc", Icone: XCircle },
    vencido: {
      classe: "border-2 border-dashed border-obra-nc bg-obra-card text-obra-nc",
      barra: "bg-obra-nc",
      Icone: CircleAlert,
    },
    futuro: { classe: "bg-obra-card text-obra-suave", barra: "bg-obra-neutro", Icone: Circle },
  };
