import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { usePerfil } from "@/components/PerfilContext";
import { lerConfigRdo, salvarConfigRdo } from "@/lib/diario-store";
import { CONFIG_RDO_PADRAO, type ConfigRdo } from "@/lib/diario-integracoes";
import { FRENTES } from "@/lib/sequenciamento";
import { lerNumero } from "@/lib/importar-cronograma";

export const Route = createFileRoute("/configuracoes/diario")({
  head: () => ({ meta: [{ title: "Diário de obra — Configurações — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7 space-y-4">
        <SoGerencia texto="Só admin e engenheiro configuram o Diário de obra.">
          <Config />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function Config() {
  const perfil = usePerfil();
  const [cfg, setCfg] = useState<ConfigRdo | null>(null);
  const [mm, setMm] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    lerConfigRdo()
      .then((c) => {
        setCfg(c);
        setMm(String(c.regra.chuvaMm).replace(".", ","));
      })
      .catch(() => setMsg({ tipo: "erro", texto: "Não foi possível carregar a configuração." }));
  }, []);
  if (!cfg)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        {msg?.texto ?? "Carregando…"}
      </p>
    );

  const alternar = (id: string) =>
    setCfg({
      ...cfg,
      frentesExternas: cfg.frentesExternas.includes(id)
        ? cfg.frentesExternas.filter((x) => x !== id)
        : [...cfg.frentesExternas, id],
    });
  const salvar = async () => {
    const n = lerNumero(mm);
    if (n === null || Number.isNaN(n) || n < 0.1 || n > 200)
      return setMsg({ tipo: "erro", texto: "Chuva: informe de 0,1 a 200 mm." });
    setOcupado(true);
    setMsg(null);
    try {
      await salvarConfigRdo(perfil.empresaId, { ...cfg, regra: { ...cfg.regra, chuvaMm: n } });
      setMsg({ tipo: "ok", texto: "Configuração salva." });
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível salvar. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <section className="obra-card space-y-3 p-4" aria-label="Regra de dia impraticável">
        <h2 className="font-extrabold text-obra-grafite">Sugestão de turno impraticável</h2>
        <p className="text-sm text-obra-suave">
          No RDO, o clima automático sugere “impraticável” para o turno com chuva acima do limite ou
          tempestade. Quem preenche sempre pode mudar.
        </p>
        <label className="obra-label">
          Chuva no turno a partir de (mm)
          <input
            className="obra-input mt-1"
            inputMode="decimal"
            value={mm}
            onChange={(e) => setMm(e.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 font-bold text-obra-grafite">
          <input
            type="checkbox"
            className="h-6 w-6 accent-obra-laranja"
            checked={cfg.regra.tempestade}
            onChange={(e) =>
              setCfg({ ...cfg, regra: { ...cfg.regra, tempestade: e.target.checked } })
            }
          />
          Tempestade sempre torna o turno impraticável
        </label>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Agenda e Tarefas no RDO">
        <h2 className="font-extrabold text-obra-grafite">Agenda e Tarefas no RDO</h2>
        <label className="flex min-h-11 items-center gap-3 text-obra-grafite">
          <input
            type="checkbox"
            className="h-6 w-6 accent-obra-laranja"
            checked={cfg.agendaTarefas}
            onChange={(e) => setCfg({ ...cfg, agendaTarefas: e.target.checked })}
          />
          Mostrar no RDO os compromissos do dia (visitas, vistorias, reuniões) e as tarefas da obra
          concluídas
        </label>
      </section>

      <section className="obra-card space-y-3 p-4" aria-label="Frentes externas">
        <h2 className="font-extrabold text-obra-grafite">Frentes expostas ao tempo</h2>
        <p className="text-sm text-obra-suave">
          Tarefas do Planejar nestas frentes recebem alerta quando há chuva prevista nos dias delas.
        </p>
        <ul className="space-y-1">
          {FRENTES.map((f) => (
            <li key={f.id}>
              <label className="flex min-h-11 items-center gap-3 text-obra-grafite">
                <input
                  type="checkbox"
                  className="h-6 w-6 accent-obra-laranja"
                  checked={cfg.frentesExternas.includes(f.id)}
                  onChange={() => alternar(f.id)}
                />
                {f.nome}
              </label>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="obra-link text-sm"
          onClick={() => setCfg({ ...cfg, frentesExternas: CONFIG_RDO_PADRAO.frentesExternas })}
        >
          Voltar à lista padrão
        </button>
      </section>

      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "obra-aviso"}
        >
          {msg.texto}
        </p>
      )}
      <button type="button" className="obra-btn w-full" disabled={ocupado} onClick={salvar}>
        {ocupado ? "Salvando…" : "Salvar"}
      </button>
    </>
  );
}
