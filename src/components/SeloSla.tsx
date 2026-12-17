// Selo de SLA com ícone e texto (nunca só cor): no prazo, vence hoje ou vencido.
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { ROTULO_SELO_SLA, type SeloSla as Selo } from "@/lib/assistencia";

export function SeloSla({ selo }: { selo: Selo }) {
  const Icone = selo === "vencido" ? AlertTriangle : selo === "vence_hoje" ? Clock : CheckCircle2;
  const cor =
    selo === "vencido"
      ? "bg-obra-nc-fundo text-obra-nc"
      : selo === "vence_hoje"
        ? "bg-obra-alerta-fundo text-obra-alerta"
        : "bg-obra-ok-fundo text-obra-ok";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${cor}`}
    >
      <Icone className="h-3.5 w-3.5" aria-hidden /> {ROTULO_SELO_SLA[selo]}
    </span>
  );
}
