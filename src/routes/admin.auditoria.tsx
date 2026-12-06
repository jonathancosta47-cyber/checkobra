// Painel master › Auditoria: tudo o que os masters alteraram (assinaturas, exceções, limites,
// planos, módulos e configuração), filtrável por empresa e tabela.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Secao } from "@/components/admin/comum";
import { ListaAuditoria } from "@/components/admin/ListaAuditoria";
import {
  listarAssinantes,
  listarAuditoria,
  type Assinante,
  type AuditoriaRow,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/auditoria")({
  head: () => ({ meta: [{ title: "Auditoria — Painel master" }] }),
  component: Auditoria,
});

const TABELAS = [
  "assinaturas",
  "empresa_modulos",
  "empresa_limites",
  "planos",
  "plano_modulos",
  "modulos",
  "plataforma_config",
];

function Auditoria() {
  const [itens, setItens] = useState<AuditoriaRow[] | null>(null);
  const [empresas, setEmpresas] = useState<Assinante[]>([]);
  const [empresa, setEmpresa] = useState("");
  const [tabela, setTabela] = useState("");
  const [erro, setErro] = useState("");
  useEffect(() => {
    listarAssinantes()
      .then(setEmpresas)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    setItens(null);
    listarAuditoria({
      ...(empresa ? { empresaId: empresa } : {}),
      ...(tabela ? { tabela } : {}),
      limite: 300,
    })
      .then(setItens)
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  }, [empresa, tabela]);
  return (
    <Secao titulo="Auditoria">
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Empresa"
          className="field text-sm"
          value={empresa}
          onChange={(e) => setEmpresa(e.target.value)}
        >
          <option value="">Todas as empresas</option>
          {empresas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
        <select
          aria-label="Tabela"
          className="field text-sm"
          value={tabela}
          onChange={(e) => setTabela(e.target.value)}
        >
          <option value="">Tudo</option>
          {TABELAS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      {itens === null ? (
        <p className="text-sm text-obra-suave">Carregando…</p>
      ) : (
        <ListaAuditoria itens={itens} />
      )}
    </Secao>
  );
}
