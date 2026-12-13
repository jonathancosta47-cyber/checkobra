// Dados compartilhados pelas telas da aba Estoque (só tipos e funções pequenas, sem tela).
import type { Papel } from "@/lib/fvs-db";
import type { LeadTime } from "@/lib/suprimentos";
import type {
  Almoxarifado,
  ConfigEstoque,
  DadosSaldo,
  ItemEstoqueRow,
  LocalEstoque,
} from "@/lib/estoque-store";
import { situacoesDoItem, type SituacaoItem } from "@/lib/estoque";

export interface CtxEstoque {
  empresaId: string;
  usuarioId: string;
  papel: Papel;
  empreendimentoId: string | null; // obra atual (null = sem obra escolhida)
  almoxarifados: Almoxarifado[];
  almox: Almoxarifado | null; // o escolhido
  itens: ItemEstoqueRow[];
  itensPorId: Map<string, ItemEstoqueRow>;
  locais: LocalEstoque[];
  saldo: DadosSaldo;
  config: ConfigEstoque | null;
  obras: Map<string, string>;
  leadTimes: LeadTime[]; // de suprimentos (categorias e prazos)
  leadTimePadrao: number;
  hoje: string;
  recarregar: () => Promise<void>;
  avisar: (msg: string) => void;
}

// Mesma regra do banco (est_pode_movimentar), para esconder botões.
export function podeMovimentar(papel: Papel, almox: Almoxarifado | null) {
  if (!almox || !almox.ativo) return false;
  if (almox.empreendimento_id === null)
    return ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(papel);
  return ["admin_empresa", "engenheiro", "almoxarife"].includes(papel);
}
export const podeGerir = (papel: Papel, almox: Almoxarifado | null) =>
  podeMovimentar(papel, almox) ||
  ((papel === "suprimentos" || papel === "admin_empresa") && !!almox);
export const podeCadastrarItem = (papel: Papel) =>
  ["admin_empresa", "engenheiro", "almoxarife", "suprimentos"].includes(papel);
export const aprovaInventario = (papel: Papel) =>
  papel === "admin_empresa" || papel === "engenheiro";

export const nomeAlmox = (a: Almoxarifado, obras: Map<string, string>) =>
  a.empreendimento_id === null
    ? `${a.nome} (Central)`
    : a.padrao
      ? `${a.nome} · ${obras.get(a.empreendimento_id) ?? "obra"}`
      : `${a.nome} · ${obras.get(a.empreendimento_id) ?? "obra"}`;

export interface LinhaSaldo {
  item: ItemEstoqueRow;
  quantidade: number;
  custoMedio: number;
  valor: number;
  estoqueMinimo: number;
  pontoDePedido: number;
  localId: string | null;
  situacoes: SituacaoItem[];
  lotes: { lote: string; validade: string | null; quantidade: number }[];
  ultimaSaida: string | null;
}

// Linhas do saldo de um almoxarifado: itens com saldo, com parâmetro ou com lote.
export function linhasDoSaldo(
  ctx: Pick<CtxEstoque, "almox" | "saldo" | "itensPorId" | "hoje">,
): LinhaSaldo[] {
  const a = ctx.almox;
  if (!a) return [];
  const saldos = new Map(
    ctx.saldo.saldos.filter((s) => s.almoxarifado_id === a.id).map((s) => [s.item_id, s]),
  );
  const params = new Map(
    ctx.saldo.parametros.filter((p) => p.almoxarifado_id === a.id).map((p) => [p.item_id, p]),
  );
  const ids = new Set([...saldos.keys(), ...params.keys()]);
  const r: LinhaSaldo[] = [];
  for (const id of ids) {
    const item = ctx.itensPorId.get(id);
    if (!item) continue;
    const s = saldos.get(id);
    const p = params.get(id);
    const lotes = ctx.saldo.lotes
      .filter((l) => l.almoxarifado_id === a.id && l.item_id === id)
      .map((l) => ({ lote: l.lote, validade: l.validade, quantidade: l.quantidade }));
    const quantidade = s?.quantidade ?? 0;
    const custoMedio = s?.custo_medio ?? 0;
    r.push({
      item,
      quantidade,
      custoMedio,
      valor: Math.round(quantidade * custoMedio * 100) / 100,
      estoqueMinimo: p?.estoque_minimo ?? 0,
      pontoDePedido: p?.ponto_de_pedido ?? 0,
      localId: p?.local_id ?? null,
      lotes,
      ultimaSaida: s?.ultima_saida ?? null,
      situacoes: situacoesDoItem(
        {
          saldo: quantidade,
          estoqueMinimo: p?.estoque_minimo ?? 0,
          pontoDePedido: p?.ponto_de_pedido ?? 0,
          lotes,
          ultimaSaida: s?.ultima_saida ?? null,
          ultimaEntrada: s?.ultima_entrada ?? null,
        },
        ctx.hoje,
      ),
    });
  }
  return r.sort((x, y) => x.item.nome.localeCompare(y.item.nome, "pt-BR"));
}

export const categoriasDe = (lt: LeadTime[]) =>
  [...new Set(lt.filter((l) => !l.insumo_codigo).map((l) => l.categoria))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
