import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import type { Empreiteiro } from "@/lib/configuracoes";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { vigenteDoEmpreendimento } from "@/lib/orcamento-store";
import { criarContrato, listarContratos } from "@/lib/contratos-store";
import { proximoNumero, validarContrato } from "@/lib/contratos";
import { lerNumero } from "@/lib/importar-cronograma";

export const Route = createFileRoute("/orcamento/contratos/novo")({
  head: () => ({ meta: [{ title: "Novo contrato — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto="Os contratos são acessados pelo admin da empresa ou por um engenheiro.">
          <ComEmpreendimento>{(emp) => <NovoContrato key={emp.id} emp={emp} />}</ComEmpreendimento>
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function NovoContrato({ emp }: { emp: Empreendimento }) {
  const navigate = useNavigate();
  const [vigente, setVigente] = useState<
    { id: string; nome: string; versao: number } | null | undefined
  >(undefined);
  const [empreiteiros, setEmpreiteiros] = useState<Empreiteiro[]>([]);
  const [d, setD] = useState({
    numero: "",
    objeto: "",
    empreiteiroId: "",
    retencao: "5",
    inicio: "",
    termino: "",
  });
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    Promise.all([vigenteDoEmpreendimento(emp.id), listarEmpreiteiros(), listarContratos(emp.id)])
      .then(([v, e, c]) => {
        setVigente(v);
        setEmpreiteiros(e.filter((x) => x.ativo));
        setD((x) => ({ ...x, numero: proximoNumero(c.map((k) => k.numero)) }));
      })
      .catch(() => setErro("Não foi possível carregar os dados. Verifique a internet."));
  }, [emp.id]);

  if (vigente === undefined && !erro)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando…
      </p>
    );
  if (vigente === null)
    return (
      <div className="obra-card space-y-3 p-5 text-center">
        <p className="font-extrabold text-obra-grafite">Ainda não há orçamento aprovado</p>
        <p className="text-sm text-obra-suave">
          O contrato usa os itens do orçamento aprovado vigente de {emp.nome}. Aprove um orçamento
          primeiro.
        </p>
        <Link to="/orcamento" className="obra-btn">
          Ir para o orçamento
        </Link>
      </div>
    );

  const criar = async () => {
    if (!vigente) return;
    const retencao = lerNumero(d.retencao);
    const e = validarContrato({
      ...d,
      retencao: retencao === null || Number.isNaN(retencao) ? null : retencao,
    });
    if (e) return setErro(e);
    setOcupado(true);
    setErro("");
    try {
      const c = await criarContrato({
        empreendimentoId: emp.id,
        empreiteiroId: d.empreiteiroId,
        orcamentoId: vigente.id,
        numero: d.numero,
        objeto: d.objeto,
        retencao: retencao!,
        inicio: d.inicio || null,
        termino: d.termino || null,
      });
      void navigate({ to: "/orcamento/contratos/$id", params: { id: c.id } });
    } catch (err) {
      setErro(
        err instanceof Error && /duplicate|unique/i.test(err.message)
          ? "Já existe um contrato com esse número neste empreendimento."
          : "Não foi possível criar o contrato.",
      );
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Novo contrato">
      <p className="text-sm text-obra-suave">
        Contrato em <strong className="text-obra-grafite">{emp.nome}</strong>, sobre o orçamento
        aprovado vigente{" "}
        <strong className="text-obra-grafite">
          {vigente?.nome} v{vigente?.versao}
        </strong>
        . Ele começa como rascunho: depois você escolhe os itens, quantidades e preços.
      </p>
      <label className="block">
        <span className="obra-label">Empreiteiro *</span>
        <select
          className="field w-full"
          value={d.empreiteiroId}
          onChange={(e) => setD({ ...d, empreiteiroId: e.target.value })}
        >
          <option value="">Escolha o empreiteiro</option>
          {empreiteiros.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
        {empreiteiros.length === 0 && (
          <span className="mt-1 block text-xs text-obra-suave">
            Cadastre empreiteiros em{" "}
            <Link to="/configuracoes/empreiteiros" className="obra-link">
              Configurações › Empreiteiros
            </Link>
            .
          </span>
        )}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Número *</span>
          <input
            className="obra-input"
            value={d.numero}
            onChange={(e) => setD({ ...d, numero: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Retenção (%)</span>
          <input
            className="obra-input"
            inputMode="decimal"
            value={d.retencao}
            onChange={(e) => setD({ ...d, retencao: e.target.value })}
          />
        </label>
      </div>
      <label className="block">
        <span className="obra-label">Objeto *</span>
        <input
          className="obra-input"
          placeholder="Ex.: Alvenaria e reboco das torres A e B"
          value={d.objeto}
          onChange={(e) => setD({ ...d, objeto: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="obra-label">Início</span>
          <input
            type="date"
            className="obra-input"
            value={d.inicio}
            onChange={(e) => setD({ ...d, inicio: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="obra-label">Término</span>
          <input
            type="date"
            className="obra-input"
            value={d.termino}
            min={d.inicio || undefined}
            onChange={(e) => setD({ ...d, termino: e.target.value })}
          />
        </label>
      </div>
      <p className="text-xs text-obra-suave">
        A retenção (caução) é descontada de cada medição e devolvida no fim do contrato.
      </p>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={ocupado}
        onClick={() => void criar()}
      >
        {ocupado ? "Criando…" : "Criar e escolher os itens"}
      </button>
    </section>
  );
}
