// Campos da proposta: condições (data, validade, prazo, pagamento, frete CIF/FOB, impostos,
// desconto, observações) e o valor unitário de cada item (marca, outra quantidade, "não cotou";
// mão de obra: unidade de serviço, escopo incluso/excluso, encargos, equipamentos e material).
// Usado pelo comprador e pela página pública do fornecedor.
import { reais } from "@/lib/moeda";
import { lerNumero } from "@/lib/importar-cronograma";
import type { PrecoForm, PropostaForm } from "./proposta-form";

export interface ItemDoForm {
  id: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  especificacao: string;
  tipo_linha: "material" | "mao_de_obra";
}

const SIM_NAO = (v: boolean | null) => (v === null ? "" : v ? "sim" : "nao");

export function CamposProposta({
  itens,
  f,
  onChange,
  desabilitado = false,
}: {
  itens: ItemDoForm[];
  f: PropostaForm;
  onChange: (f: PropostaForm) => void;
  desabilitado?: boolean;
}) {
  const set = (d: Partial<PropostaForm>) => onChange({ ...f, ...d });
  const setPreco = (id: string, d: Partial<PrecoForm>) =>
    onChange({ ...f, precos: { ...f.precos, [id]: { ...f.precos[id]!, ...d } } });
  const total = itens.reduce((s, i) => {
    const p = f.precos[i.id];
    if (!p || p.nao_cotou) return s;
    const v = lerNumero(p.valor) ?? 0;
    const q = lerNumero(p.quantidade) ?? i.quantidade;
    return s + v * q;
  }, 0);
  return (
    <fieldset disabled={desabilitado} className="space-y-4">
      <div className="space-y-2">
        <h4 className="font-extrabold text-obra-grafite">Preços por item</h4>
        <ul className="space-y-2">
          {itens.map((i) => {
            const p = f.precos[i.id]!;
            const mo = i.tipo_linha === "mao_de_obra";
            const v = lerNumero(p.valor);
            const q = lerNumero(p.quantidade) ?? i.quantidade;
            return (
              <li key={i.id} className="space-y-2 rounded-2xl bg-obra-fundo p-3">
                <p className="text-sm">
                  <strong className="text-obra-grafite">{i.descricao}</strong>{" "}
                  <span className="text-obra-suave">
                    {i.quantidade.toLocaleString("pt-BR")} {i.unidade}
                    {mo ? " · mão de obra" : ""}
                  </span>
                  {i.especificacao && (
                    <span className="block text-xs text-obra-suave">{i.especificacao}</span>
                  )}
                </p>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={p.nao_cotou}
                    onChange={(e) => setPreco(i.id, { nao_cotou: e.target.checked })}
                  />
                  Não cota este item
                </label>
                {!p.nao_cotou && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="block">
                      <span className="obra-label">Valor unitário (R$)</span>
                      <input
                        className="obra-input h-12 text-lg"
                        inputMode="decimal"
                        value={p.valor}
                        onChange={(e) => setPreco(i.id, { valor: e.target.value })}
                      />
                    </label>
                    <label className="block">
                      <span className="obra-label">Quantidade (se outra)</span>
                      <input
                        className="obra-input h-12"
                        inputMode="decimal"
                        placeholder={i.quantidade.toLocaleString("pt-BR")}
                        value={p.quantidade}
                        onChange={(e) => setPreco(i.id, { quantidade: e.target.value })}
                      />
                    </label>
                    <label className="block">
                      <span className="obra-label">
                        {mo ? "Unidade de serviço" : "Marca / modelo"}
                      </span>
                      {mo ? (
                        <select
                          className="field h-12 w-full"
                          value={p.unidade_servico}
                          onChange={(e) => setPreco(i.id, { unidade_servico: e.target.value })}
                        >
                          <option value="">{i.unidade || "—"}</option>
                          {["m²", "m³", "m", "h", "dia", "un", "verba"].map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="obra-input h-12"
                          value={p.marca}
                          onChange={(e) => setPreco(i.id, { marca: e.target.value })}
                        />
                      )}
                    </label>
                    <p className="self-end pb-3 text-right text-sm font-bold tabular-nums text-obra-grafite">
                      {v !== null ? reais(v * q) : "—"}
                    </p>
                  </div>
                )}
                {!p.nao_cotou && mo && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="obra-label">Escopo incluso</span>
                      <input
                        className="obra-input"
                        value={p.escopo_incluso}
                        onChange={(e) => setPreco(i.id, { escopo_incluso: e.target.value })}
                      />
                    </label>
                    <label className="block">
                      <span className="obra-label">Escopo excluso</span>
                      <input
                        className="obra-input"
                        value={p.escopo_excluso}
                        onChange={(e) => setPreco(i.id, { escopo_excluso: e.target.value })}
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                      {(
                        [
                          ["encargos_inclusos", "Encargos"],
                          ["equipamentos_inclusos", "Equipamentos"],
                          ["material_incluso", "Material"],
                        ] as const
                      ).map(([k, l]) => (
                        <label key={k} className="block">
                          <span className="obra-label">{l} incluso?</span>
                          <select
                            className="field w-full"
                            value={SIM_NAO(p[k])}
                            onChange={(e) =>
                              setPreco(i.id, {
                                [k]: e.target.value === "" ? null : e.target.value === "sim",
                              })
                            }
                          >
                            <option value="">—</option>
                            <option value="sim">Sim</option>
                            <option value="nao">Não</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                {!p.nao_cotou && (
                  <input
                    className="obra-input text-sm"
                    placeholder="Observação do item"
                    aria-label={`Observação de ${i.descricao}`}
                    value={p.observacao}
                    onChange={(e) => setPreco(i.id, { observacao: e.target.value })}
                  />
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-right text-sm text-obra-suave">
          Soma dos itens: <strong className="text-obra-grafite">{reais(total)}</strong>
        </p>
      </div>

      <div className="space-y-2">
        <h4 className="font-extrabold text-obra-grafite">Condições</h4>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="block">
            <span className="obra-label">Data da proposta</span>
            <input
              className="obra-input"
              type="date"
              value={f.data_proposta}
              onChange={(e) => set({ data_proposta: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">Válida até</span>
            <input
              className="obra-input"
              type="date"
              value={f.validade}
              onChange={(e) => set({ validade: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">Prazo de entrega/execução (dias)</span>
            <input
              className="obra-input"
              inputMode="numeric"
              value={f.prazo_dias}
              onChange={(e) => set({ prazo_dias: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">Pagamento</span>
            <input
              className="obra-input"
              placeholder="ex.: 28 dias boleto"
              value={f.condicao_pagamento}
              onChange={(e) => set({ condicao_pagamento: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="obra-label">Frete</span>
            <select
              className="field w-full"
              value={f.frete_tipo}
              onChange={(e) => set({ frete_tipo: e.target.value as "CIF" | "FOB" })}
            >
              <option value="CIF">CIF (incluso, entrega na obra)</option>
              <option value="FOB">FOB (cobrado à parte)</option>
            </select>
          </label>
          {f.frete_tipo === "FOB" && (
            <label className="block">
              <span className="obra-label">Valor do frete (R$)</span>
              <input
                className="obra-input"
                inputMode="decimal"
                value={f.frete_valor}
                onChange={(e) => set({ frete_valor: e.target.value })}
              />
            </label>
          )}
          <label className="block">
            <span className="obra-label">Desconto global (R$)</span>
            <input
              className="obra-input"
              inputMode="decimal"
              value={f.desconto}
              onChange={(e) => set({ desconto: e.target.value })}
            />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={f.impostos_inclusos}
            onChange={(e) => set({ impostos_inclusos: e.target.checked })}
          />
          Impostos inclusos nos preços
        </label>
        {!f.impostos_inclusos && (
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["icms_pct", "ICMS % (material)"],
                ["ipi_pct", "IPI % (material)"],
                ["iss_pct", "ISS % (mão de obra)"],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="block">
                <span className="obra-label">{l}</span>
                <input
                  className="obra-input"
                  inputMode="decimal"
                  value={f[k]}
                  onChange={(e) => set({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
        <label className="block">
          <span className="obra-label">Observações</span>
          <textarea
            className="obra-input min-h-20"
            value={f.observacoes}
            onChange={(e) => set({ observacoes: e.target.value })}
          />
        </label>
      </div>
    </fieldset>
  );
}
