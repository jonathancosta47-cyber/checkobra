// Proposta do fornecedor, sem login, pelo link com token (vence e pode ser revogado). O banco só
// deixa ler e gravar esta cotação (sup_link_ler / sup_link_salvar); o preço de referência e as
// outras propostas não aparecem.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Paperclip } from "lucide-react";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { enviarAnexoLink, lerLink, salvarLink, type DadosLink } from "@/lib/cotacoes-store";
import { CamposProposta } from "@/components/cotacoes/CamposProposta";
import {
  formDaProposta,
  lerFormProposta,
  type PropostaForm,
} from "@/components/cotacoes/proposta-form";

export const Route = createFileRoute("/proposta/$token")({
  head: () => ({
    meta: [
      { title: "Proposta de fornecimento" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useParams();
  const [d, setD] = useState<DadosLink | null>(null);
  const [f, setF] = useState<PropostaForm | null>(null);
  const [anexo, setAnexo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [enviada, setEnviada] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    lerLink(token)
      .then((x) => {
        setD(x);
        if (!x.erro)
          setF(
            formDaProposta(
              x.proposta,
              x.itens.filter((i) => i.preco).map((i) => ({ ...i.preco!, item_id: i.id })),
              x.itens,
              hojeLocal(),
            ),
          );
      })
      .catch(() =>
        setD({ erro: "Não foi possível abrir a proposta. Verifique a internet." } as DadosLink),
      );
  }, [token]);

  const enviar = async () => {
    if (!d || !f) return;
    const r = lerFormProposta(f, d.itens);
    if (!r.ok) return setErro(r.erro);
    setErro("");
    setOcupado(true);
    try {
      const caminho = anexo ? await enviarAnexoLink(token, anexo) : null;
      await salvarLink(token, {
        ...r.proposta,
        ...(caminho ? { anexo_path: caminho, anexo_nome: anexo!.name.slice(0, 200) } : {}),
        precos: r.precos,
      });
      setEnviada(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-6">
      {!d ? (
        <p className="obra-card p-6 text-center text-obra-suave">Carregando…</p>
      ) : d.erro ? (
        <p role="alert" className="obra-card p-6 text-center font-bold text-obra-nc">
          {d.erro}
        </p>
      ) : (
        <>
          <header className="obra-card space-y-1 p-4">
            <p className="text-xs font-bold text-obra-suave">Pedido de cotação · {d.empresa}</p>
            <h1 className="text-xl font-extrabold text-obra-grafite">{d.pedido.titulo}</h1>
            <p className="text-sm text-obra-suave">
              Para: <strong className="text-obra-grafite">{d.fornecedor}</strong>
              {d.obras.length
                ? ` · Obra: ${d.obras.map((o) => [o.nome, o.cidade].filter(Boolean).join(" — ")).join("; ")}`
                : ""}
            </p>
            <p className="text-sm text-obra-suave">
              {d.pedido.prazo_propostas ? `Envie até ${dataBr(d.pedido.prazo_propostas)}. ` : ""}
              Link válido até {new Date(d.expira_em).toLocaleDateString("pt-BR")}. Você pode voltar
              e corrigir enquanto o link valer.
            </p>
            {d.pedido.observacoes && <p className="text-sm">{d.pedido.observacoes}</p>}
          </header>
          {enviada && (
            <p role="status" className="obra-aviso flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5" aria-hidden /> Proposta enviada. Obrigado! Se
              precisar, corrija e envie de novo.
            </p>
          )}
          {d.proposta.status === "recebida" && !enviada && (
            <p className="obra-aviso">
              Já recebemos uma proposta sua. Se enviar de novo, ela substitui a anterior.
            </p>
          )}
          {f && (
            <section className="obra-card space-y-4 p-4">
              <CamposProposta itens={d.itens} f={f} onChange={setF} />
              <label className="block">
                <span className="obra-label">
                  <Paperclip className="mr-1 inline h-4 w-4" aria-hidden />
                  Anexo da proposta (PDF ou foto, opcional)
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  className="block min-h-11 w-full text-sm"
                  onChange={(e) => setAnexo(e.target.files?.[0] ?? null)}
                />
                {d.proposta["anexo_nome"] ? (
                  <span className="text-xs text-obra-suave">
                    Já enviado: {String(d.proposta["anexo_nome"])}
                  </span>
                ) : null}
              </label>
              {erro && (
                <p role="alert" className="obra-alerta-erro">
                  {erro}
                </p>
              )}
              <button
                type="button"
                className="obra-btn min-h-12 w-full"
                disabled={ocupado}
                onClick={() => void enviar()}
              >
                Enviar proposta
              </button>
              <p className="text-xs text-obra-suave">
                Itens sem valor contam como “não cotado”. Os valores ficam visíveis só para a equipe
                de compras de {d.empresa}.
              </p>
            </section>
          )}
        </>
      )}
    </main>
  );
}
