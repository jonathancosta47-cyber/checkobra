// Peças visuais da Gestão de Suprimentos: face do cartão (prioridade, itens, data necessária,
// linha de lead time, responsável e fornecedor) e selo de situação.
import { Package, Paperclip, MessageSquare, Truck } from "lucide-react";
import { Avatar } from "@/components/projetos/comum";
import { Etiqueta } from "@/components/modulos";
import { dataCurta, hojeLocal } from "@/lib/last-planner";
import {
  linhaLeadTime,
  numeroSup,
  ROTULO_SITUACAO,
  rotuloPrioridadeSup,
  situacao,
  textoLinhaLeadTime,
  TOM_SITUACAO,
} from "@/lib/suprimentos";
import type { Demanda } from "@/lib/suprimentos-store";

export interface ContextoSup {
  pessoas: Map<string, string>;
  obras: Map<string, string>;
  canceladas: ReadonlySet<string>;
  mostrarObra: boolean;
  hoje?: string;
}

const CLASSE_PRIORIDADE: Record<string, string> = {
  urgente: "bg-obra-nc text-white",
  alta: "bg-obra-nc-fundo text-obra-nc",
  media: "bg-obra-fundo text-obra-suave",
  baixa: "bg-obra-fundo text-obra-suave",
};

const COR_LINHA = {
  verde: "bg-obra-ok",
  ambar: "bg-obra-laranja",
  vermelho: "bg-obra-nc",
} as const;
const TEXTO_LINHA = {
  verde: "text-obra-ok",
  ambar: "text-obra-laranja-texto",
  vermelho: "text-obra-nc",
} as const;

export function SeloSituacao({ d, ctx }: { d: Demanda; ctx: ContextoSup }) {
  const s = situacao(d, ctx.hoje ?? hojeLocal(), ctx.canceladas.has(d.lista_id));
  return <Etiqueta tom={TOM_SITUACAO[s]}>{ROTULO_SITUACAO[s]}</Etiqueta>;
}

// Barra curta de hoje até a data limite do pedido (verde/âmbar/vermelho).
export function LinhaLeadTime({ d, hoje }: { d: Demanda; hoje: string }) {
  const l = linhaLeadTime(d, hoje);
  if (!l) return null;
  return (
    <div className="space-y-0.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
        <div
          className={`h-full rounded-full ${COR_LINHA[l.cor]}`}
          style={{ width: `${l.cor === "vermelho" ? 100 : Math.max(6, l.fracao * 100)}%` }}
        />
      </div>
      <p className={`text-[11px] font-bold ${TEXTO_LINHA[l.cor]}`}>
        {textoLinhaLeadTime(l.dias)}
        {d.data_limite_pedido && ` · até ${dataCurta(d.data_limite_pedido)}`}
      </p>
    </div>
  );
}

export function CartaoSup({ d, ctx }: { d: Demanda; ctx: ContextoSup }) {
  const hoje = ctx.hoje ?? hojeLocal();
  const resp = d.responsavel_id ? ctx.pessoas.get(d.responsavel_id) : undefined;
  const s = situacao(d, hoje, ctx.canceladas.has(d.lista_id));
  const alerta = s === "pedido_atrasado" || s === "entrega_atrasada" || s === "pedir_hoje";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-obra-suave">
        <span>{numeroSup(d.numero)}</span>
        {ctx.mostrarObra && (
          <span className="min-w-0 truncate">· {ctx.obras.get(d.empreendimento_id) ?? ""}</span>
        )}
        <span
          className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 ${CLASSE_PRIORIDADE[d.prioridade] ?? ""}`}
        >
          {rotuloPrioridadeSup(d.prioridade)}
        </span>
      </div>
      <p className="text-sm font-bold leading-snug text-obra-grafite">{d.titulo}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-obra-suave">
        <span className="inline-flex items-center gap-0.5">
          <Package className="h-3.5 w-3.5" aria-hidden /> {d.itens}{" "}
          {d.itens === 1 ? "item" : "itens"}
        </span>
        {d.data_necessaria && <span>Obra: {dataCurta(d.data_necessaria)}</span>}
        {d.data_prevista_entrega && !d.data_entrega_real && (
          <span className="inline-flex items-center gap-0.5">
            <Truck className="h-3.5 w-3.5" aria-hidden /> {dataCurta(d.data_prevista_entrega)}
          </span>
        )}
        {!!d.comentarios && (
          <span className="inline-flex items-center gap-0.5">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden /> {d.comentarios}
          </span>
        )}
        {!!d.anexos && (
          <span className="inline-flex items-center gap-0.5">
            <Paperclip className="h-3.5 w-3.5" aria-hidden /> {d.anexos}
          </span>
        )}
      </div>
      <LinhaLeadTime d={d} hoje={hoje} />
      {(alerta && !linhaLeadTime(d, hoje)) || s === "entregue_com_atraso" ? (
        <p className="text-[11px] font-bold text-obra-nc">{ROTULO_SITUACAO[s]}</p>
      ) : null}
      {(resp || d.fornecedor) && (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[11px] text-obra-suave">
            {d.fornecedor ? `Fornecedor: ${d.fornecedor}` : ""}
          </span>
          {resp && <Avatar nome={resp} pequeno />}
        </div>
      )}
    </div>
  );
}
