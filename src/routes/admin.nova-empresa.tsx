// Painel master › Nova empresa: cria o assinante (nome, CNPJ, plano, dias de teste) e o convite
// para o admin da empresa, que entra pelo fluxo de convite que já existe (cadastro com o mesmo
// e-mail → o convite é aceito no 1º acesso).
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Secao } from "@/components/admin/comum";
import {
  criarAssinante,
  lerConfigPlataforma,
  listarPlanos,
  type PlanoRow,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/nova-empresa")({
  head: () => ({ meta: [{ title: "Nova empresa — Painel master" }] }),
  component: NovaEmpresa,
});

function NovaEmpresa() {
  const navigate = useNavigate();
  const [planos, setPlanos] = useState<PlanoRow[]>([]);
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [email, setEmail] = useState("");
  const [plano, setPlano] = useState("");
  const [dias, setDias] = useState("14");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    Promise.all([listarPlanos(), lerConfigPlataforma()])
      .then(([p, c]) => {
        const ativos = p.filter((x) => x.ativo);
        setPlanos(ativos);
        setPlano(c.plano_padrao_id ?? ativos[0]?.id ?? "");
        setDias(String(c.dias_teste_padrao));
      })
      .catch(() => undefined);
  }, []);
  const criar = async () => {
    if (!nome.trim()) return setErro("Informe o nome da empresa.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setErro("Informe o e-mail do admin da empresa.");
    if (!plano) return setErro("Escolha o plano.");
    setSalvando(true);
    setErro("");
    try {
      const id = await criarAssinante({
        nome,
        cnpj,
        emailAdmin: email,
        planoId: plano,
        diasTeste: Number(dias) || 0,
      });
      void navigate({ to: "/admin/assinantes/$empresaId", params: { empresaId: id } });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar.");
      setSalvando(false);
    }
  };
  return (
    <Secao titulo="Nova empresa assinante">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="obra-label">
          Nome da empresa
          <input
            className="obra-input mt-1"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        <label className="obra-label">
          CNPJ (opcional)
          <input
            className="obra-input mt-1"
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
          />
        </label>
        <label className="obra-label">
          E-mail do admin da empresa
          <input
            type="email"
            className="obra-input mt-1"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="obra-label">
          Plano
          <select
            className="obra-input mt-1"
            value={plano}
            onChange={(e) => setPlano(e.target.value)}
          >
            {planos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          Dias de teste (0 = já ativa)
          <input
            className="obra-input mt-1"
            inputMode="numeric"
            value={dias}
            onChange={(e) => setDias(e.target.value.replace(/\D/g, ""))}
          />
        </label>
      </div>
      <p className="text-xs text-obra-suave">
        O convite fica registrado para esse e-mail. Avise a pessoa para criar a conta no CheckObra
        com o mesmo e-mail: no primeiro acesso ela entra direto como admin da empresa.
      </p>
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={salvando}
        onClick={() => void criar()}
      >
        {salvando ? "Criando…" : "Criar empresa e convite"}
      </button>
    </Secao>
  );
}
