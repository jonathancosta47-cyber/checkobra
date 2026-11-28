import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, FileSignature, Plus } from "lucide-react";
import { Etiqueta } from "@/components/modulos";
import type { Empreendimento } from "@/lib/empreendimentos";
import { listarContratos, type ContratoResumo } from "@/lib/contratos-store";
import { vigenteDoEmpreendimento } from "@/lib/orcamento-store";
import { ROTULO_STATUS_CONTRATO, TOM_STATUS_CONTRATO, type StatusContrato } from "@/lib/contratos";
import { reais } from "@/lib/moeda";
import { dataBr } from "@/lib/last-planner";

// Aba Contratos do módulo: contratos de empreiteiros do empreendimento.
export function ListaContratos({ emp }: { emp: Empreendimento }) {
  const [lista, setLista] = useState<ContratoResumo[] | null>(null);
  const [vigente, setVigente] = useState<
    { id: string; nome: string; versao: number } | null | undefined
  >(undefined);
  const [erro, setErro] = useState("");

  useEffect(() => {
    Promise.all([listarContratos(emp.id), vigenteDoEmpreendimento(emp.id)])
      .then(([l, v]) => {
        setLista(l);
        setVigente(v);
      })
      .catch(() => setErro("Não foi possível carregar os contratos. Verifique a internet."));
  }, [emp.id]);

  if (erro)
    return (
      <p role="alert" className="obra-alerta-erro">
        {erro}
      </p>
    );
  if (!lista || vigente === undefined)
    return (
      <p role="status" className="obra-card p-4 text-center text-obra-suave">
        Carregando contratos…
      </p>
    );

  const ativos = lista.filter((c) => c.status === "vigente");
  const totalVigente = ativos.reduce((s, c) => s + c.valor, 0n);

  return (
    <div className="space-y-4">
      {!vigente ? (
        <div className="obra-card space-y-2 p-5 text-center">
          <p className="font-extrabold text-obra-grafite">Ainda não há orçamento aprovado</p>
          <p className="text-sm text-obra-suave">
            Os contratos usam os itens do orçamento aprovado vigente. Aprove um orçamento na aba
            Orçamento para contratar empreiteiros.
          </p>
        </div>
      ) : (
        <Link to="/orcamento/contratos/novo" className="obra-btn w-full">
          <Plus className="h-5 w-5" aria-hidden /> Novo contrato
        </Link>
      )}

      {lista.length > 0 && (
        <div className="obra-card grid grid-cols-2 gap-2 p-4">
          <div>
            <p className="text-xs font-bold text-obra-suave">Contratos vigentes</p>
            <p className="text-lg font-extrabold text-obra-grafite">{ativos.length}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-obra-suave">Valor contratado (vigentes)</p>
            <p className="text-lg font-extrabold break-words text-obra-grafite tabular-nums">
              {reais(totalVigente)}
            </p>
          </div>
        </div>
      )}

      {lista.length === 0 ? (
        <div className="obra-card space-y-2 px-6 py-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-bege">
            <FileSignature className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">Nenhum contrato em {emp.nome}</p>
          <p className="text-sm text-obra-suave">
            Um contrato liga um empreiteiro aos itens do orçamento que ele vai executar, com
            quantidade, preço e retenção. É a base das medições.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {lista.map((c) => (
            <li key={c.id}>
              <Link
                to="/orcamento/contratos/$id"
                params={{ id: c.id }}
                className="obra-card flex min-h-16 items-center gap-3 p-3 transition active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-obra-grafite">{c.numero}</span>
                    <Etiqueta tom={TOM_STATUS_CONTRATO[c.status as StatusContrato]}>
                      {ROTULO_STATUS_CONTRATO[c.status as StatusContrato]}
                    </Etiqueta>
                  </p>
                  <p className="truncate text-sm font-bold text-obra-grafite">{c.empreiteiro}</p>
                  <p className="truncate text-xs text-obra-suave">
                    {c.objeto} · {c.itens} {c.itens === 1 ? "item" : "itens"}
                    {c.termino ? ` · até ${dataBr(c.termino)}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-right font-extrabold text-obra-grafite tabular-nums">
                  {reais(c.valor)}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
