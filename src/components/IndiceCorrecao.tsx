// Índice de correção do orçamento (INCC, IPCA, IGP-M…): corrige os custos unitários pelo
// percentual ou pelos números-índice (data-base → atual), no orçamento todo, numa etapa ou numa
// fonte. Mostra a prévia; ao aplicar, as mudanças ficam pendentes até "Salvar planilha".
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { calcularOrcamento, type Fonte, type ItemOrcamento } from "@/lib/orcamento";
import { corrigirCustos, notaDoIndice, percentualDoIndice } from "@/lib/orcamento-planilha";
import { reais } from "@/lib/moeda";
import { hojeLocal } from "@/lib/last-planner";

const NOMES = ["INCC-DI", "INCC-M", "SINAPI", "IPCA", "IGP-M", "CUB"];

export function IndiceCorrecao({
  itens,
  bdi,
  etapas,
  onFechar,
  onAplicar,
}: {
  itens: ItemOrcamento[]; // como estão na tela (com o que ainda não foi salvo)
  bdi: number;
  etapas: { id: string; rotulo: string }[];
  onFechar: () => void;
  onAplicar: (mudancas: { id: string; antes: number; depois: number }[], nota: string) => void;
}) {
  const [nome, setNome] = useState("INCC-DI");
  const [modo, setModo] = useState<"percentual" | "numeros">("percentual");
  const [pct, setPct] = useState("");
  const [base, setBase] = useState("");
  const [atual, setAtual] = useState("");
  const [etapaId, setEtapaId] = useState<string | null>(null);
  const [fonte, setFonte] = useState<Fonte | "todas">("todas");

  const leitura = percentualDoIndice(
    modo === "percentual" ? { modo, percentual: pct } : { modo, base, atual },
  );
  const digitou = modo === "percentual" ? !!pct.trim() : !!base.trim() && !!atual.trim();
  const mudancas = useMemo(
    () => (leitura.ok ? corrigirCustos(itens, leitura.valor, { etapaId, fonte }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itens, leitura.ok, leitura.ok ? leitura.valor : 0, etapaId, fonte],
  );
  const previa = useMemo(() => {
    if (!mudancas.length) return null;
    const novo = new Map(mudancas.map((m) => [m.id, m.depois]));
    const antes = calcularOrcamento(itens, bdi).totais;
    const depois = calcularOrcamento(
      itens.map((i) => (novo.has(i.id) ? { ...i, custo_unitario: novo.get(i.id)! } : i)),
      bdi,
    ).totais;
    return { antes, depois };
  }, [mudancas, itens, bdi]);

  const aplicar = () => {
    if (!leitura.ok || !mudancas.length) return;
    const onde = [
      etapaId ? `etapa ${etapas.find((e) => e.id === etapaId)?.rotulo ?? ""}` : "",
      fonte !== "todas" ? `fonte ${fonte}` : "",
      modo === "numeros" ? `índices ${base.trim()} → ${atual.trim()}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    onAplicar(
      mudancas,
      notaDoIndice({
        nome: nome.trim(),
        percentual: leitura.valor,
        itens: mudancas.length,
        data: hojeLocal(),
        onde,
      }),
    );
  };

  return (
    <section
      className="obra-card space-y-3 border-2 border-obra-laranja p-4"
      aria-label="Índice de correção"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-obra-grafite">Índice de correção</h2>
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <p className="text-sm text-obra-suave">
        Corrige os custos unitários (o BDI é aplicado por cima). Nada é gravado até você tocar em{" "}
        <strong>Salvar planilha</strong>; o índice usado fica anotado nas observações do orçamento.
      </p>
      <label className="block">
        <span className="obra-label">Índice</span>
        <input
          className="obra-input"
          list="indices-correcao"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <datalist id="indices-correcao">
          {NOMES.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <Pilulas
        label="Como informar"
        opcoes={[
          { v: "percentual" as const, l: "Percentual" },
          { v: "numeros" as const, l: "Números-índice" },
        ]}
        valor={modo}
        onChange={setModo}
      />
      {modo === "percentual" ? (
        <label className="block sm:max-w-xs">
          <span className="obra-label">Variação (%)</span>
          <input
            className="obra-input"
            inputMode="decimal"
            placeholder="ex.: 3,25 (ou -1,5)"
            value={pct}
            onChange={(e) => setPct(e.target.value)}
          />
        </label>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          <label className="block">
            <span className="obra-label">Índice na data-base</span>
            <input
              className="obra-input"
              inputMode="decimal"
              placeholder="ex.: 1.102,35"
              value={base}
              onChange={(e) => setBase(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="obra-label">Índice atual</span>
            <input
              className="obra-input"
              inputMode="decimal"
              placeholder="ex.: 1.138,20"
              value={atual}
              onChange={(e) => setAtual(e.target.value)}
            />
          </label>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="obra-label">Onde aplicar</span>
          <select
            className="field w-full"
            value={etapaId ?? ""}
            onChange={(e) => setEtapaId(e.target.value || null)}
          >
            <option value="">Orçamento inteiro</option>
            {etapas.map((e) => (
              <option key={e.id} value={e.id}>
                Só na etapa {e.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="obra-label">Fonte</span>
          <select
            className="field w-full"
            value={fonte}
            onChange={(e) => setFonte(e.target.value as Fonte | "todas")}
          >
            <option value="todas">Todas</option>
            <option value="SINAPI">Só SINAPI</option>
            <option value="PROPRIO">Só próprio</option>
            <option value="COTACAO">Só cotação</option>
          </select>
        </label>
      </div>
      {digitou && !leitura.ok && (
        <p role="alert" className="obra-alerta-erro">
          {leitura.erro}
        </p>
      )}
      {leitura.ok && (
        <div className="rounded-2xl bg-obra-fundo p-3 text-sm" role="status">
          <p className="font-bold text-obra-grafite">
            Correção de{" "}
            {leitura.valor.toLocaleString("pt-BR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 4,
            })}
            % em {mudancas.length} {mudancas.length === 1 ? "item" : "itens"}
          </p>
          {previa ? (
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
              <dt className="text-obra-suave">Custo</dt>
              <dd>
                {reais(previa.antes.custo)} → <strong>{reais(previa.depois.custo)}</strong>
              </dd>
              <dt className="text-obra-suave">Preço c/ BDI</dt>
              <dd>
                {reais(previa.antes.preco)} → <strong>{reais(previa.depois.preco)}</strong>
              </dd>
            </dl>
          ) : (
            <p className="text-obra-suave">Nenhum custo muda com essas escolhas.</p>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro text-sm" onClick={onFechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="obra-btn text-sm"
          disabled={!leitura.ok || !mudancas.length}
          onClick={aplicar}
        >
          Aplicar na planilha
        </button>
      </div>
    </section>
  );
}
