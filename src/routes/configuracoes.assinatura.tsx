// Configurações › Assinatura (admin da empresa): plano, situação, vencimento, módulos incluídos e
// extras, uso × limites. Sem edição: só o administrador da plataforma altera.
import { createFileRoute } from "@tanstack/react-router";
import { Check, Lock, Mail, Plus } from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useAssinatura } from "@/components/assinatura-contexto";
import { dataBr } from "@/lib/last-planner";
import { formatarTamanho } from "@/lib/bim";
import {
  GB,
  linkContato,
  origemModulo,
  ROTULO_STATUS_ASSINATURA,
  usoLimite,
  type StatusAssinatura,
  type UsoLimite,
} from "@/lib/assinatura";

export const Route = createFileRoute("/configuracoes/assinatura")({
  head: () => ({ meta: [{ title: "Assinatura — CheckObra" }] }),
  component: () => (
    <Pagina>
      <TelaAssinatura />
    </Pagina>
  ),
});

const TOM: Record<StatusAssinatura, "ok" | "nc" | "andamento" | "aberta"> = {
  ativa: "ok",
  teste: "andamento",
  inadimplente: "nc",
  suspensa: "nc",
  cancelada: "aberta",
};

function TelaAssinatura() {
  const perfil = usePerfil();
  const { dados, carregando, faixa } = useAssinatura();
  if (perfil.papel !== "admin_empresa")
    return (
      <p className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        Só o admin da empresa vê a assinatura.
      </p>
    );
  if (!dados)
    return (
      <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        {carregando ? "Carregando…" : "Não foi possível carregar a assinatura."}
      </p>
    );
  const a = dados.assinatura;
  const status = (a?.status ?? "ativa") as StatusAssinatura;
  const r = {
    catalogo: dados.catalogo,
    planoModulos: dados.plano_modulos,
    excecoes: dados.excecoes,
    hoje: dados.config.hoje,
  };
  const modulos = dados.catalogo.filter((m) => m.ativo_na_plataforma && !m.essencial);
  const contato = linkContato(dados.config.email_comercial, undefined, perfil.empresaNome);
  const limites: [string, UsoLimite, (n: number) => string][] = [
    [
      "Usuários",
      usoLimite(dados.uso.usuarios + dados.uso.convites_pendentes, dados.limites.usuarios),
      String,
    ],
    [
      "Empreendimentos",
      usoLimite(dados.uso.empreendimentos, dados.limites.empreendimentos),
      String,
    ],
    ["Modelos BIM", usoLimite(dados.uso.modelos_bim, dados.limites.modelos_bim), String],
    [
      "Armazenamento",
      usoLimite(
        dados.uso.armazenamento_bytes / GB,
        dados.limites.armazenamento_gb == null ? null : Number(dados.limites.armazenamento_gb),
      ),
      (gb) => formatarTamanho(gb * GB),
    ],
  ];
  return (
    <div className="relative z-10 -mt-7 space-y-4">
      <section className="obra-card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-lg font-extrabold text-obra-grafite">
            Plano {dados.plano?.nome ?? "—"}
          </h2>
          <Etiqueta tom={TOM[status] ?? "aberta"}>
            {ROTULO_STATUS_ASSINATURA[status] ?? status}
          </Etiqueta>
        </div>
        {dados.plano?.descricao && (
          <p className="text-sm text-obra-suave">{dados.plano.descricao}</p>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {a?.status === "teste" && (
            <div>
              <dt className="text-obra-suave">Teste até</dt>
              <dd className="font-bold text-obra-grafite">{dataBr(a.fim_teste)}</dd>
            </div>
          )}
          <div>
            <dt className="text-obra-suave">Vencimento</dt>
            <dd className="font-bold text-obra-grafite">
              {a?.vence_em ? dataBr(a.vence_em) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-obra-suave">Ciclo</dt>
            <dd className="font-bold text-obra-grafite">
              {a?.ciclo === "anual" ? "Anual" : "Mensal"}
            </dd>
          </div>
          <div>
            <dt className="text-obra-suave">Desde</dt>
            <dd className="font-bold text-obra-grafite">{a?.inicio ? dataBr(a.inicio) : "—"}</dd>
          </div>
        </dl>
        {faixa && <p className="obra-alerta-erro">{faixa.texto}</p>}
        {contato && (
          <a href={contato} className="obra-btn-claro w-full">
            <Mail className="h-5 w-5" aria-hidden /> Falar com o administrador
          </a>
        )}
      </section>

      <section className="obra-card space-y-2 p-4">
        <h2 className="font-extrabold text-obra-grafite">Módulos</h2>
        <ul className="divide-y divide-obra-borda">
          {modulos.map((m) => {
            const o = origemModulo(m.chave, r);
            const extra = dados.excecoes.find((x) => x.modulo_chave === m.chave && x.liberado);
            return (
              <li key={m.chave} className="flex min-h-12 items-center gap-2 py-2 text-sm">
                {o === "plano" || o === "extra" ? (
                  <Check className="h-4 w-4 shrink-0 text-obra-ok" aria-hidden />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span
                    className={`block font-bold ${o === "plano" || o === "extra" ? "text-obra-grafite" : "text-obra-suave"}`}
                  >
                    {m.nome}
                  </span>
                  <span className="block text-xs text-obra-suave">{m.descricao}</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-obra-suave">
                  {o === "plano" ? (
                    "Incluído"
                  ) : o === "extra" ? (
                    <span className="inline-flex items-center gap-0.5 text-obra-info">
                      <Plus className="h-3 w-3" aria-hidden /> Extra
                      {extra?.valido_ate ? ` até ${dataBr(extra.valido_ate)}` : ""}
                    </span>
                  ) : o === "bloqueado" ? (
                    "Bloqueado"
                  ) : (
                    "Fora do plano"
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Uso × limites</h2>
        {limites.map(([rotulo, u, fmt]) => (
          <div key={rotulo} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-obra-grafite">{rotulo}</span>
              <span
                className={`font-bold tabular-nums ${u.excedido ? "text-obra-nc" : "text-obra-grafite"}`}
              >
                {fmt(u.uso)} {u.limite == null ? "· ilimitado" : `de ${fmt(u.limite)}`}
              </span>
            </div>
            {u.pct != null && (
              <div className="h-2 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
                <div
                  className={`h-full rounded-full ${u.excedido ? "bg-obra-nc" : u.perto ? "bg-obra-laranja" : "bg-obra-ok"}`}
                  style={{ width: `${Math.min(100, u.pct)}%` }}
                />
              </div>
            )}
          </div>
        ))}
        <p className="text-xs text-obra-suave">
          Usuários inclui os convites pendentes. Só o administrador da plataforma altera o plano e
          os limites.
        </p>
      </section>
    </div>
  );
}
