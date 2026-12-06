// Painel master › Plataforma: dias de teste padrão, carência de inadimplência, plano padrão do
// autocadastro e contato comercial (o "Falar com o administrador" usa o e-mail).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Secao } from "@/components/admin/comum";
import {
  lerConfigPlataforma,
  listarPlanos,
  salvarConfigPlataforma,
  type ConfigPlataforma,
  type PlanoRow,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/configuracoes")({
  head: () => ({ meta: [{ title: "Plataforma — Painel master" }] }),
  component: ConfigPlataformaTela,
});

function ConfigPlataformaTela() {
  const [c, setC] = useState<ConfigPlataforma | null>(null);
  const [planos, setPlanos] = useState<PlanoRow[]>([]);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState(false);
  useEffect(() => {
    Promise.all([lerConfigPlataforma(), listarPlanos()])
      .then(([a, p]) => {
        setC(a);
        setPlanos(p);
      })
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  }, []);
  if (!c) return <p className="text-center text-obra-suave">{erro || "Carregando…"}</p>;
  const salvar = async () => {
    setErro("");
    if (c.email_comercial && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email_comercial.trim()))
      return setErro("E-mail comercial inválido.");
    try {
      await salvarConfigPlataforma({
        dias_teste_padrao: c.dias_teste_padrao,
        carencia_dias: c.carencia_dias,
        email_comercial: c.email_comercial.trim(),
        whatsapp_comercial: c.whatsapp_comercial.trim(),
        plano_padrao_id: c.plano_padrao_id,
      });
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  return (
    <Secao titulo="Configurações da plataforma">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="obra-label">
          Dias de teste padrão (autocadastro e nova empresa)
          <input
            className="obra-input mt-1"
            inputMode="numeric"
            value={c.dias_teste_padrao}
            onChange={(e) =>
              setC({ ...c, dias_teste_padrao: Number(e.target.value.replace(/\D/g, "") || 0) })
            }
          />
        </label>
        <label className="obra-label">
          Carência de inadimplência (dias)
          <input
            className="obra-input mt-1"
            inputMode="numeric"
            value={c.carencia_dias}
            onChange={(e) =>
              setC({ ...c, carencia_dias: Number(e.target.value.replace(/\D/g, "") || 0) })
            }
          />
        </label>
        <label className="obra-label">
          Plano do autocadastro (teste)
          <select
            className="obra-input mt-1"
            value={c.plano_padrao_id ?? ""}
            onChange={(e) => setC({ ...c, plano_padrao_id: e.target.value || null })}
          >
            <option value="">—</option>
            {planos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="obra-label">
          E-mail comercial (botão "Falar com o administrador")
          <input
            type="email"
            className="obra-input mt-1"
            value={c.email_comercial}
            onChange={(e) => setC({ ...c, email_comercial: e.target.value })}
          />
        </label>
        <label className="obra-label">
          WhatsApp comercial
          <input
            className="obra-input mt-1"
            value={c.whatsapp_comercial}
            placeholder="(11) 99999-9999"
            onChange={(e) => setC({ ...c, whatsapp_comercial: e.target.value })}
          />
        </label>
      </div>
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      <button type="button" className="obra-btn w-full" onClick={() => void salvar()}>
        {ok ? "Salvo ✓" : "Salvar"}
      </button>
    </Secao>
  );
}
