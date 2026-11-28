import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Calculator, ChevronRight, Plus, X } from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { ComEmpreendimento } from "@/components/EmpreendimentoContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { criarOrcamento, listarOrcamentos, type OrcamentoResumo } from "@/lib/orcamento-store";
import { listarReferencias, type Referencia } from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { validarOrcamento } from "@/lib/orcamento";
import { percentual, reais } from "@/lib/moeda";

export const Route = createFileRoute("/orcamento/")({
  head: () => ({ meta: [{ title: "Orçamento — CheckObra" }] }),
  component: Page,
});

const TEXTO_SEM_ACESSO = "O orçamento é acessado pelo admin da empresa ou por um engenheiro.";

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia texto={TEXTO_SEM_ACESSO}>
          <ComEmpreendimento>{(emp) => <Lista key={emp.id} emp={emp} />}</ComEmpreendimento>
        </SoGerencia>
      </div>
    </Pagina>
  );
}

function Lista({ emp }: { emp: Empreendimento }) {
  const [lista, setLista] = useState<OrcamentoResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState(false);

  useEffect(() => {
    listarOrcamentos(emp.id)
      .then(setLista)
      .catch(() => setErro("Não foi possível carregar os orçamentos. Verifique a internet."));
  }, [emp.id]);

  return (
    <div className="space-y-4">
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {novo ? (
        <NovoOrcamento emp={emp} onFechar={() => setNovo(false)} />
      ) : (
        <button type="button" className="obra-btn w-full" onClick={() => setNovo(true)}>
          <Plus className="h-5 w-5" aria-hidden /> Novo orçamento
        </button>
      )}
      {!lista ? (
        !erro && <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>
      ) : lista.length === 0 ? (
        <div className="obra-card px-6 py-10 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
            <Calculator className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">Nenhum orçamento em {emp.nome}</p>
          <p className="mt-1 text-sm text-obra-suave">
            Crie um novo ou importe uma planilha em Configurações › Importações.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((o) => (
            <li key={o.id}>
              <Link
                to="/orcamento/$id"
                params={{ id: o.id }}
                className="obra-card flex items-center gap-3 p-4 transition active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-obra-grafite">{o.nome}</span>
                    <span className="text-xs font-bold text-obra-suave">v{o.versao}</span>
                    <Etiqueta tom={o.status === "aprovado" ? "ok" : "aberta"}>
                      {o.status === "aprovado" ? "Aprovado" : "Rascunho"}
                    </Etiqueta>
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-obra-grafite">{reais(o.preco)}</p>
                  <p className="text-xs text-obra-suave">
                    {o.itens} {o.itens === 1 ? "item" : "itens"} · custo {reais(o.custo)} · BDI{" "}
                    {percentual(Number(o.bdi_percentual))}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NovoOrcamento({ emp, onFechar }: { emp: Empreendimento; onFechar: () => void }) {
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
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-obra-grafite">Novo orçamento</h2>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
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
