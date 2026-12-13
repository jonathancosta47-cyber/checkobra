// Aba Cotações (Equalizações) de /suprimentos: Cotações (lista e detalhe com convites, propostas,
// mapa de equalização e aprovação por alçada), Caixa de entrada (requisições recebidas; nova cotação
// juntando várias) e Fornecedores. Suprimentos e admin conduzem; o engenheiro vê os pedidos das
// suas obras e aprova na alçada; os demais acompanham pela demanda.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { dataBr } from "@/lib/last-planner";
import {
  listarFornecedores,
  listarPedidos,
  numeroPedido,
  rotuloCotacao,
  TOM_STATUS_PEDIDO,
  type Fornecedor,
  type ResumoPedido,
  type StatusPedido,
} from "@/lib/cotacoes-store";
import { RequisicoesCotacao } from "./RequisicoesCotacao";
import { FornecedoresCotacao } from "./FornecedoresCotacao";
import { DetalhePedidoCotacao } from "./DetalhePedido";

export type SecaoCotacoes = "pedidos" | "requisicoes" | "fornecedores";

export function AbaCotacoes({
  secao,
  pedido,
  onNavegar,
}: {
  secao: SecaoCotacoes;
  pedido: string | null;
  onNavegar: (s: { secao?: SecaoCotacoes; pedido?: string | null }) => void;
}) {
  const perfil = usePerfil();
  const { lista } = useEmpreendimentos();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [pedidos, setPedidos] = useState<ResumoPedido[] | null>(null);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  const [erro, setErro] = useState("");
  const obras = useMemo(() => new Map((lista ?? []).map((e) => [e.id, e.nome])), [lista]);

  const recarregar = useCallback(async () => {
    try {
      const [p, f] = await Promise.all([listarPedidos(), listarFornecedores()]);
      setPedidos(p);
      setFornecedores(f);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as cotações.");
      setPedidos([]);
    }
  }, []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  if (pedido)
    return (
      <DetalhePedidoCotacao
        id={pedido}
        obras={obras}
        fornecedores={fornecedores}
        onFornecedores={setFornecedores}
        onVoltar={() => {
          onNavegar({ secao: "pedidos", pedido: null });
          void recarregar();
        }}
      />
    );

  const visiveis = (pedidos ?? []).filter(
    (p) => filtro === "todos" || !["emitido", "cancelado"].includes(p.status),
  );
  return (
    <div className="space-y-3">
      <div className="obra-card p-3">
        <Pilulas
          label="Seção de cotações"
          opcoes={[
            { v: "pedidos" as const, l: "Cotações" },
            { v: "requisicoes" as const, l: "Caixa de entrada" },
            { v: "fornecedores" as const, l: "Fornecedores" },
          ]}
          valor={secao}
          onChange={(s) => onNavegar({ secao: s, pedido: null })}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {secao === "requisicoes" && (
        <RequisicoesCotacao
          obras={obras}
          gestor={gestor}
          onCriado={(id) => {
            void recarregar();
            onNavegar({ secao: "pedidos", pedido: id });
          }}
        />
      )}
      {secao === "fornecedores" && (
        <FornecedoresCotacao
          lista={fornecedores}
          onMudou={setFornecedores}
          podeEditar={gestor || perfil.papel === "engenheiro"}
        />
      )}
      {secao === "pedidos" && (
        <>
          <div className="obra-card flex flex-wrap items-center justify-between gap-2 p-3">
            <Pilulas
              label="Cotações"
              opcoes={[
                { v: "abertos" as const, l: "Em andamento" },
                { v: "todos" as const, l: "Todos" },
              ]}
              valor={filtro}
              onChange={setFiltro}
            />
            {gestor && (
              <button
                type="button"
                className="obra-btn min-h-12"
                onClick={() => onNavegar({ secao: "requisicoes" })}
              >
                <Plus className="h-5 w-5" aria-hidden /> Nova cotação
              </button>
            )}
          </div>
          {pedidos === null ? (
            <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
          ) : !visiveis.length ? (
            <p className="obra-card p-4 text-sm text-obra-suave">
              Nenhuma cotação {filtro === "abertos" ? "em andamento" : ""}.
              {gestor ? " Na Caixa de entrada, escolha as requisições e crie a cotação." : ""}
            </p>
          ) : (
            <ul className="space-y-2">
              {visiveis.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="obra-card block w-full space-y-1 p-3 text-left"
                    onClick={() => onNavegar({ pedido: p.id })}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-obra-suave">
                          {numeroPedido(p.numero)}
                        </span>
                        <span className="block font-bold text-obra-grafite">{p.titulo}</span>
                      </span>
                      <Etiqueta tom={TOM_STATUS_PEDIDO[p.status as StatusPedido] ?? "aberta"}>
                        {rotuloCotacao(p.status, p.recebidas)}
                      </Etiqueta>
                    </span>
                    <span className="block text-xs text-obra-suave">
                      {p.itens} {p.itens === 1 ? "item" : "itens"} · {p.recebidas}/{p.propostas}{" "}
                      propostas
                      {p.prazo_propostas ? ` · propostas até ${dataBr(p.prazo_propostas)}` : ""}
                      {p.recebidas < 3 && ["em_cotacao", "em_equalizacao"].includes(p.status)
                        ? ` · faltam ${3 - p.recebidas}`
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
