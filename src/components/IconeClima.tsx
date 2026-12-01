import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  CloudSun,
  HelpCircle,
  Snowflake,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { tempoDoCodigo, type IconeClima as Tipo } from "@/lib/clima";

const ICONES: Record<Tipo, LucideIcon> = {
  sol: Sun,
  sol_nuvem: CloudSun,
  nuvem: Cloud,
  neblina: CloudFog,
  garoa: CloudDrizzle,
  chuva: CloudRain,
  chuva_forte: CloudRainWind,
  tempestade: CloudLightning,
  neve: Snowflake,
  desconhecido: HelpCircle,
};

// Ícone do tempo pelo código WMO, sempre com o texto (para leitor de tela ou ao lado).
export function IconeClima({
  codigo,
  className = "h-5 w-5",
  comTexto = false,
}: {
  codigo: number | null;
  className?: string;
  comTexto?: boolean;
}) {
  const t = tempoDoCodigo(codigo);
  const I = ICONES[t.icone];
  return comTexto ? (
    <span className="inline-flex items-center gap-1">
      <I className={className} aria-hidden /> {t.texto}
    </span>
  ) : (
    <I className={className} role="img" aria-label={t.texto} />
  );
}
