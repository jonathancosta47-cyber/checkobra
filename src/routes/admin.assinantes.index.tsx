// Painel master › Assinantes: lista com busca e filtros (plano, situação).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import { dataBr } from "@/lib/last-planner";
import {
  ROTULO_STATUS_ASSINATURA,
  STATUS_ASSINATURA,
  TOM_STATUS_ASSINATURA as TOM_STATUS,
  type StatusAssinatura,
} from "@/lib/assinatura";
import {
  listarAssinantes,
  listarPlanos,
  type Assinante,
  type PlanoRow,
} from "@/lib/assinatura-store";
import { semAcento } from "@/lib/projetos";

export const Route = createFileRoute("/admin/assinantes/")({
  head: () => ({ meta: [{ title: "Assinantes — Painel master" }] }),
  component: Assinantes,
});

function Assinantes() {
  const [lista, setLista] = useState<Assinante[] | null>(null);
  const [planos, setPlanos] = useState<PlanoRow[]>([]);
  const [q, setQ] = useState("");
  const [plano, setPlano] = useState("");
  const [status, setStatus] = useState("");
  const [erro, setErro] = useState("");
  useEffect(() => {
    Promise.all([listarAssinantes(), listarPlanos()])
      .then(([a, p]) => {
        setLista(a);
        setPlanos(p);
      })
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  }, []);
  const termo = semAcento(q.trim());
  const filtrada = (lista ?? []).filter(
    (a) =>
      (!plano || a.plano_id === plano) &&
      (!status || a.status === status) &&
      (!termo || semAcento(`${a.nome} ${a.cnpj}`).includes(termo)),
  );
  return (
    <div className="space-y-3">
      <div className="obra-card flex flex-wrap gap-2 p-3">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Buscar</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-obra-suave"
            aria-hidden
          />
          <input
            className="field w-full pl-9 text-sm"
            placeholder="Nome ou CNPJ"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          aria-label="Plano"
          className="field text-sm"
          value={plano}
          onChange={(e) => setPlano(e.target.value)}
        >
          <option value="">Todos os planos</option>
          {planos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <select
          aria-label="Situação"
          className="field text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todas as situações</option>
          {STATUS_ASSINATURA.map((s) => (
            <option key={s} value={s}>
              {ROTULO_STATUS_ASSINATURA[s]}
            </option>
          ))}
        </select>
        <Link to="/admin/nova-empresa" className="obra-btn min-h-12 px-4">
          <Plus className="h-5 w-5" aria-hidden /> Nova empresa
        </Link>
      </div>
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      {lista === null && !erro && (
        <p role="status" className="text-center text-obra-suave">
          Carregando…
        </p>
      )}
      {lista && (
        <div className="obra-card overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="border-b border-obra-borda text-xs uppercase text-obra-suave">
              <tr>
                <th className="p-3">Empresa</th>
                <th className="p-3">Plano</th>
                <th className="p-3">Situação</th>
                <th className="p-3">Teste / vencimento</th>
                <th className="p-3 text-right">Usuários</th>
                <th className="p-3 text-right">Empreend.</th>
              </tr>
            </thead>
            <tbody>
              {filtrada.map((a) => (
                <tr key={a.id} className="border-b border-obra-borda last:border-0">
                  <td className="p-0">
                    <Link
                      to="/admin/assinantes/$empresaId"
                      params={{ empresaId: a.id }}
                      className="block min-h-11 p-3 font-bold text-obra-grafite hover:text-obra-laranja-texto"
                    >
                      {a.nome}
                      {a.cnpj && (
                        <span className="block text-xs font-normal text-obra-suave">{a.cnpj}</span>
                      )}
                    </Link>
                  </td>
                  <td className="p-3">{a.plano ?? "—"}</td>
                  <td className="p-3">
                    {a.status && (
                      <Etiqueta tom={TOM_STATUS[a.status as StatusAssinatura] ?? "aberta"}>
                        {ROTULO_STATUS_ASSINATURA[a.status as StatusAssinatura] ?? a.status}
                      </Etiqueta>
                    )}
                  </td>
                  <td className="p-3">
                    {a.status === "teste"
                      ? `teste até ${dataBr(a.fim_teste)}`
                      : a.vence_em
                        ? `vence ${dataBr(a.vence_em)}`
                        : "—"}
                  </td>
                  <td className="p-3 text-right tabular-nums">{a.usuarios}</td>
                  <td className="p-3 text-right tabular-nums">{a.empreendimentos}</td>
                </tr>
              ))}
              {!filtrada.length && (
                <tr>
                  <td colSpan={6} className="p-5 text-center text-obra-suave">
                    Nenhum assinante.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
