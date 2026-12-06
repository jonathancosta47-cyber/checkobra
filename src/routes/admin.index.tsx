// Painel master › Visão geral: assinantes por situação, testes vencendo em 7 dias, inadimplentes
// e MRR estimado (planos ativos; anual ÷ 12).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Secao } from "@/components/admin/comum";
import { moeda } from "@/components/admin/formato";
import { dataBr, hojeLocal, somarDias } from "@/lib/last-planner";
import { ROTULO_STATUS_ASSINATURA, STATUS_ASSINATURA } from "@/lib/assinatura";
import {
  listarAssinantes,
  resumoPlataforma,
  type Assinante,
  type ResumoPlataforma,
} from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "Painel master — CheckObra" }] }),
  component: VisaoGeral,
});

function VisaoGeral() {
  const [r, setR] = useState<ResumoPlataforma | null>(null);
  const [lista, setLista] = useState<Assinante[]>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    Promise.all([resumoPlataforma(), listarAssinantes()])
      .then(([a, b]) => {
        setR(a);
        setLista(b);
      })
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  }, []);
  const hoje = hojeLocal();
  const vencendo = lista.filter(
    (a) =>
      a.status === "teste" &&
      a.fim_teste &&
      a.fim_teste >= hoje &&
      a.fim_teste <= somarDias(hoje, 7),
  );
  const inad = lista.filter((a) => a.status === "inadimplente");
  if (erro) return <p className="obra-alerta-erro">{erro}</p>;
  if (!r)
    return (
      <p role="status" className="text-center text-obra-suave">
        Carregando…
      </p>
    );
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Link to="/admin/nova-empresa" className="obra-btn min-h-12 px-4">
          <Plus className="h-5 w-5" aria-hidden /> Nova empresa
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Cartao rotulo="Assinantes" valor={String(r.empresas)} />
        <Cartao rotulo="MRR estimado" valor={moeda(Number(r.mrr))} />
        <Cartao
          rotulo="Testes vencendo (7 dias)"
          valor={String(r.testes_vencendo)}
          alerta={r.testes_vencendo > 0}
        />
        <Cartao
          rotulo="Inadimplentes"
          valor={String(r.inadimplentes)}
          alerta={r.inadimplentes > 0}
        />
      </dl>
      <Secao titulo="Assinantes por situação">
        <ul className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {STATUS_ASSINATURA.map((s) => (
            <li key={s} className="rounded-xl bg-obra-fundo p-3">
              <p className="text-xs font-bold text-obra-suave">{ROTULO_STATUS_ASSINATURA[s]}</p>
              <p className="text-xl font-extrabold text-obra-grafite">{r.por_status[s] ?? 0}</p>
            </li>
          ))}
        </ul>
      </Secao>
      <div className="grid gap-4 md:grid-cols-2">
        <Secao titulo="Testes vencendo">
          <ListaCurta itens={vencendo} detalhe={(a) => `termina ${dataBr(a.fim_teste)}`} />
        </Secao>
        <Secao titulo="Inadimplentes">
          <ListaCurta itens={inad} detalhe={(a) => `venceu ${dataBr(a.vence_em)}`} />
        </Secao>
      </div>
    </div>
  );
}

function Cartao({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className="obra-card p-4">
      <dt className="text-xs font-bold text-obra-suave">{rotulo}</dt>
      <dd
        className={`text-2xl font-extrabold tabular-nums ${alerta ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function ListaCurta({ itens, detalhe }: { itens: Assinante[]; detalhe: (a: Assinante) => string }) {
  if (!itens.length) return <p className="text-sm text-obra-suave">Nenhum.</p>;
  return (
    <ul className="divide-y divide-obra-borda">
      {itens.map((a) => (
        <li key={a.id}>
          <Link
            to="/admin/assinantes/$empresaId"
            params={{ empresaId: a.id }}
            className="flex min-h-11 items-center justify-between gap-2 py-2 text-sm"
          >
            <span className="font-bold text-obra-grafite">{a.nome}</span>
            <span className="text-obra-suave">{detalhe(a)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
