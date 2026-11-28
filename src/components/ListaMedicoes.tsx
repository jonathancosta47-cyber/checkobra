import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, ClipboardList, Plus } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import type { Empreendimento } from "@/lib/empreendimentos";
import { listarContratos, type ContratoResumo } from "@/lib/contratos-store";
import { criarMedicao, listarMedicoes, type MedicaoResumo } from "@/lib/medicoes-store";
import {
  periodoSugerido,
  proximoNumeroMedicao,
  ROTULO_STATUS_MEDICAO,
  TOM_STATUS_MEDICAO,
  type StatusMedicao,
} from "@/lib/medicoes";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";

// Aba Medições do módulo: boletins dos contratos vigentes do empreendimento.
export function ListaMedicoes({ emp }: { emp: Empreendimento }) {
  const navigate = useNavigate();
  const [medicoes, setMedicoes] = useState<MedicaoResumo[] | null>(null);
  const [contratos, setContratos] = useState<ContratoResumo[]>([]);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");

  useEffect(() => {
    Promise.all([listarMedicoes(emp.id), listarContratos(emp.id)])
      .then(([m, c]) => {
        setMedicoes(m);
        setContratos(c);
      })
      .catch(() => setErro("Não foi possível carregar as medições. Verifique a internet."));
  }, [emp.id]);

  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!medicoes)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando medições…
      </p>
    );

  const vigentes = contratos.filter((c) => c.status === "vigente");
  const aberta = (contratoId: string) =>
    medicoes.find((m) => m.contrato_id === contratoId && m.status !== "aprovada");

  const nova = async (c: ContratoResumo) => {
    setOcupado(c.id);
    setErro("");
    try {
      const doContrato = medicoes.filter((m) => m.contrato_id === c.id);
      const ultima = doContrato
        .filter((m) => m.status === "aprovada")
        .sort((a, b) => b.numero - a.numero)[0];
      const p = periodoSugerido(ultima?.periodo_fim ?? null, c.inicio, hojeLocal());
      const m = await criarMedicao({
        empreendimentoId: emp.id,
        contratoId: c.id,
        numero: proximoNumeroMedicao(doContrato),
        inicio: p.inicio,
        fim: p.fim,
      });
      void navigate({ to: "/orcamento/medicoes/$id", params: { id: m.id } });
    } catch {
      setErro("Não foi possível criar a medição.");
      setOcupado("");
    }
  };

  return (
    <div className="space-y-4">
      {vigentes.length === 0 ? (
        <div className="obra-card space-y-2 p-5 text-center">
          <p className="font-extrabold text-obra-grafite">Nenhum contrato vigente</p>
          <p className="text-sm text-obra-suave">
            As medições são feitas sobre contratos vigentes. Crie e ative um contrato na aba
            Contratos.
          </p>
        </div>
      ) : (
        <section className="space-y-2" aria-label="Contratos vigentes">
          <h2 className="text-sm font-extrabold text-obra-grafite">Contratos vigentes</h2>
          <ul className="space-y-2">
            {vigentes.map((c) => {
              const a = aberta(c.id);
              return (
                <li key={c.id} className="obra-card flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-obra-grafite">
                      {c.numero} · {c.empreiteiro}
                    </p>
                    <p className="truncate text-xs text-obra-suave">{c.objeto}</p>
                  </div>
                  {a ? (
                    <Link
                      to="/orcamento/medicoes/$id"
                      params={{ id: a.id }}
                      className="obra-btn-claro text-sm"
                    >
                      Abrir medição {a.numero} (
                      {ROTULO_STATUS_MEDICAO[a.status as StatusMedicao].toLowerCase()})
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="obra-btn text-sm"
                      disabled={!!ocupado}
                      onClick={() => void nova(c)}
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                      {ocupado === c.id ? "Criando…" : "Nova medição"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {medicoes.length === 0 ? (
        <div className="obra-card space-y-2 px-6 py-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
            <ClipboardList className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">Nenhuma medição ainda</p>
          <p className="text-sm text-obra-suave">
            O boletim registra o que o empreiteiro executou no período, item a item, com retenção e
            valor líquido. Depois de aprovado, vira base para os pagamentos.
          </p>
        </div>
      ) : (
        <section className="space-y-2" aria-label="Medições">
          <h2 className="text-sm font-extrabold text-obra-grafite">Boletins</h2>
          <ul className="space-y-2">
            {medicoes.map((m) => (
              <li key={m.id}>
                <Link
                  to="/orcamento/medicoes/$id"
                  params={{ id: m.id }}
                  className="obra-card flex min-h-16 items-center gap-3 p-3 transition active:scale-[0.99]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-obra-grafite">
                        Medição {m.numero} · {m.contratoNumero}
                      </span>
                      <Etiqueta tom={TOM_STATUS_MEDICAO[m.status as StatusMedicao]}>
                        {ROTULO_STATUS_MEDICAO[m.status as StatusMedicao]}
                      </Etiqueta>
                    </p>
                    <p className="truncate text-sm text-obra-grafite">{m.empreiteiro}</p>
                    <p className="text-xs text-obra-suave">
                      {dataBr(m.periodo_inicio)} a {dataBr(m.periodo_fim)}
                    </p>
                  </div>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs text-obra-suave">bruto</span>
                    <span className="block font-extrabold text-obra-grafite tabular-nums">
                      {reais(m.bruto)}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
