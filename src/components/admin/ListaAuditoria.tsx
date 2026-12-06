// Lista da auditoria da plataforma: tabela, ação, quando e o que mudou (antes → depois).
import { dataHora } from "./formato";
import type { AuditoriaRow } from "@/lib/assinatura-store";

export function ListaAuditoria({ itens }: { itens: AuditoriaRow[] }) {
  if (!itens.length) return <p className="text-sm text-obra-suave">Sem alterações registradas.</p>;
  return (
    <ul className="divide-y divide-obra-borda text-sm">
      {itens.map((a) => (
        <li key={a.id} className="py-2">
          <p className="text-obra-grafite">
            <b>{a.tabela}</b> · {a.acao} · <span className="text-obra-suave">{dataHora(a.em)}</span>
          </p>
          <ResumoMudanca antes={a.antes} depois={a.depois} />
        </li>
      ))}
    </ul>
  );
}

function ResumoMudanca({ antes, depois }: { antes: unknown; depois: unknown }) {
  const a = (antes ?? {}) as Record<string, unknown>;
  const d = (depois ?? {}) as Record<string, unknown>;
  const chaves = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter(
    (k) =>
      !["updated_at", "created_at", "id"].includes(k) &&
      JSON.stringify(a[k]) !== JSON.stringify(d[k]),
  );
  if (!chaves.length) return null;
  return (
    <p className="text-xs text-obra-suave">
      {chaves
        .slice(0, 6)
        .map(
          (k) =>
            `${k}: ${a[k] === undefined ? "—" : String(a[k])} → ${d[k] === undefined ? "—" : String(d[k])}`,
        )
        .join(" · ")}
    </p>
  );
}
