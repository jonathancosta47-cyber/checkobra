import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Empreendimento } from "@/lib/empreendimentos";
import { criarOrcamento } from "@/lib/orcamento-store";
import { listarReferencias, type Referencia } from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { validarOrcamento } from "@/lib/orcamento";

// Novo orçamento: nome, referência SINAPI e BDI. Cria como rascunho e abre a planilha.
export function NovoOrcamento({ emp }: { emp: Empreendimento }) {
  const navigate = useNavigate();
  const [nome, setNome] = useState("Orçamento");
  const [bdi, setBdi] = useState("25");
  const [refs, setRefs] = useState<Referencia[]>([]);
  const [refId, setRefId] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    listarReferencias()
      .then((l) => {
        setRefs(l);
        setRefId(l[0]?.id ?? "");
      })
      .catch(() => setRefs([]));
  }, []);

  const criar = async () => {
    const e = validarOrcamento({ nome, bdi });
    if (e) return setErro(e);
    setOcupado(true);
    setErro("");
    try {
      const o = await criarOrcamento({
        empreendimentoId: emp.id,
        nome,
        referenciaId: refId || null,
        bdi: Number(bdi.replace(",", ".")) || 0,
      });
      void navigate({ to: "/orcamento/$id", params: { id: o.id } });
    } catch (err) {
      setErro(
        err instanceof Error && /duplicate|unique/i.test(err.message)
          ? "Já existe um orçamento com esse nome neste empreendimento."
          : "Não foi possível criar o orçamento.",
      );
      setOcupado(false);
    }
  };

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Novo orçamento">
      <p className="text-sm text-obra-suave">
        Novo orçamento em <strong className="text-obra-grafite">{emp.nome}</strong>. Ele começa como
        rascunho; para trazer uma planilha pronta, use Configurações › Importações.
      </p>
      <label className="block">
        <span className="obra-label">Nome</span>
        <input className="obra-input" value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="block">
        <span className="obra-label">Referência SINAPI</span>
        <select className="field w-full" value={refId} onChange={(e) => setRefId(e.target.value)}>
          <option value="">Sem referência (só itens próprios)</option>
          {refs.map((r) => (
            <option key={r.id} value={r.id}>
              {rotuloReferencia(r)}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="obra-label">BDI (%)</span>
        <input
          className="obra-input"
          inputMode="decimal"
          value={bdi}
          onChange={(e) => setBdi(e.target.value)}
        />
      </label>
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
        {ocupado ? "Criando…" : "Criar e abrir"}
      </button>
    </section>
  );
}
