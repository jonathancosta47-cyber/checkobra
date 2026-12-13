// Configurações › Suprimentos: lead times por categoria/insumo, folga padrão, dias corridos ou
// úteis, avisos automáticos por e-mail, e-mail do setor (cópia em todos os envios) e quem tem o
// papel Suprimentos (comprador). Altera admin e suprimentos; o engenheiro consulta.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { PAPEL_ROTULO } from "@/lib/fvs-db";
import {
  apagarLeadTime,
  definirPapelSuprimentos,
  lerConfigSup,
  listarLeadTimes,
  listarPessoasSup,
  salvarConfigSup,
  salvarLeadTime,
  type CamposLeadTime,
  type ConfigSup,
  type LeadTimeRow,
  type Pessoa,
} from "@/lib/suprimentos-store";

export const Route = createFileRoute("/configuracoes/suprimentos")({
  head: () => ({ meta: [{ title: "Suprimentos — Configurações — CheckObra" }] }),
  component: () => (
    <Pagina>
      <TelaConfigSup />
    </Pagina>
  ),
});

function TelaConfigSup() {
  const perfil = usePerfil();
  const pode = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [cfg, setCfg] = useState<ConfigSup | null>(null);
  const [lts, setLts] = useState<LeadTimeRow[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const carregar = () =>
    Promise.all([lerConfigSup(), listarLeadTimes(), listarPessoasSup()])
      .then(([c, l, p]) => {
        setCfg(c);
        setLts(l);
        setPessoas(p);
      })
      .catch(() => setErro("Não foi possível carregar as configurações."));
  useEffect(() => {
    void carregar();
  }, []);

  const salvarCfg = async (campos: Partial<ConfigSup>) => {
    if (!cfg) return;
    setCfg({ ...cfg, ...campos });
    try {
      await salvarConfigSup(campos);
      setOk("Salvo.");
      setTimeout(() => setOk(""), 1500);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };

  if (!cfg)
    return (
      <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        {erro || "Carregando…"}
      </p>
    );
  return (
    <div className="relative z-10 -mt-7 space-y-4">
      <div className="obra-card flex items-center gap-2 p-3">
        <Link
          to="/suprimentos"
          className="obra-icone-btn"
          aria-label="Voltar à Gestão de Suprimentos"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Link>
        <p className="flex-1 text-sm text-obra-suave">
          {pode
            ? "Regras da Gestão de Suprimentos da empresa."
            : "Só admin e suprimentos alteram estas regras."}
        </p>
        {ok && <span className="text-sm font-bold text-obra-ok">{ok}</span>}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Prazos</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="obra-label">
            Folga antes da tarefa (dias)
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.folga_dias}
              onChange={(e) =>
                setCfg({ ...cfg, folga_dias: Number(e.target.value.replace(/\D/g, "") || 0) })
              }
              onBlur={() => void salvarCfg({ folga_dias: Math.min(60, cfg.folga_dias) })}
            />
          </label>
          <label className="obra-label">
            Lead time padrão (dias)
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.lead_time_padrao}
              onChange={(e) =>
                setCfg({ ...cfg, lead_time_padrao: Number(e.target.value.replace(/\D/g, "") || 0) })
              }
              onBlur={() =>
                void salvarCfg({ lead_time_padrao: Math.min(365, cfg.lead_time_padrao) })
              }
            />
          </label>
        </div>
        <fieldset className="space-y-1">
          <legend className="obra-label">Data limite do pedido em</legend>
          {[
            { v: false, l: "Dias corridos" },
            { v: true, l: "Dias úteis (sem sábado, domingo e feriados cadastrados na AT)" },
          ].map((o) => (
            <label key={String(o.v)} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                className="h-5 w-5"
                name="dias"
                disabled={!pode}
                checked={cfg.dias_uteis === o.v}
                onChange={() => void salvarCfg({ dias_uteis: o.v })}
              />
              {o.l}
            </label>
          ))}
        </fieldset>
      </section>

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Requisições e pedidos avulsos</h2>
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5"
            disabled={!pode}
            checked={cfg.aprovacao_obra_acima != null}
            onChange={(e) => void salvarCfg({ aprovacao_obra_acima: e.target.checked ? 0 : null })}
          />
          <span>
            O engenheiro da obra aprova a requisição antes de ir para suprimentos
            <span className="block text-xs text-obra-suave">
              Requisições feitas pelo próprio engenheiro ou pelo admin seguem direto.
            </span>
          </span>
        </label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {cfg.aprovacao_obra_acima != null && (
            <label className="obra-label">
              Aprovar quando o valor estimado passar de R$
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                disabled={!pode}
                value={cfg.aprovacao_obra_acima}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    aprovacao_obra_acima: Number(e.target.value.replace(/\D/g, "") || 0),
                  })
                }
                onBlur={() => void salvarCfg({ aprovacao_obra_acima: cfg.aprovacao_obra_acima })}
              />
            </label>
          )}
          <label className="obra-label">
            Pedido avulso (emergência) até R$
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.limite_pedido_avulso}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  limite_pedido_avulso: Number(e.target.value.replace(/\D/g, "") || 0),
                })
              }
              onBlur={() => void salvarCfg({ limite_pedido_avulso: cfg.limite_pedido_avulso })}
            />
          </label>
        </div>
        <p className="text-xs text-obra-suave">
          Com o valor em R$ 0, toda requisição passa pelo engenheiro. O pedido avulso dispensa a
          cotação, com justificativa, até o limite.
        </p>
      </section>

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Cotações: alçadas de aprovação</h2>
        <p className="text-sm text-obra-suave">
          Quem aprova a equalização pelo valor da compra. Acima do limite do engenheiro, e nas
          exceções aos 3 fornecedores, aprova o admin da empresa.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="obra-label">
            Comprador (suprimentos) até R$
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.alcada_comprador}
              onChange={(e) =>
                setCfg({ ...cfg, alcada_comprador: Number(e.target.value.replace(/\D/g, "") || 0) })
              }
              onBlur={() =>
                void salvarCfg({
                  alcada_comprador: Math.min(cfg.alcada_comprador, cfg.alcada_engenheiro),
                })
              }
            />
          </label>
          <label className="obra-label">
            Engenheiro da obra até R$
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.alcada_engenheiro}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  alcada_engenheiro: Number(e.target.value.replace(/\D/g, "") || 0),
                })
              }
              onBlur={() =>
                void salvarCfg({
                  alcada_engenheiro: Math.max(cfg.alcada_comprador, cfg.alcada_engenheiro),
                })
              }
            />
          </label>
          <label className="obra-label">
            Link do fornecedor vale (dias)
            <input
              className="obra-input mt-1"
              inputMode="numeric"
              disabled={!pode}
              value={cfg.validade_link_dias}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  validade_link_dias: Number(e.target.value.replace(/\D/g, "") || 0),
                })
              }
              onBlur={() =>
                void salvarCfg({
                  validade_link_dias: Math.min(90, Math.max(1, cfg.validade_link_dias)),
                })
              }
            />
          </label>
        </div>
      </section>

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Avisos por e-mail</h2>
        {(
          [
            [
              "aviso_diario",
              "Aviso diário às 7h ao responsável: pedidos que vencem em até 3 dias e entregas atrasadas",
            ],
            ["aviso_pedido_emitido", "Avisar o solicitante quando o pedido for emitido"],
            ["aviso_entregue", "Avisar o solicitante quando a demanda for entregue"],
          ] as const
        ).map(([k, l]) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              disabled={!pode}
              checked={cfg[k]}
              onChange={(e) => void salvarCfg({ [k]: e.target.checked })}
            />
            {l}
          </label>
        ))}
        <label className="obra-label">
          E-mail do setor de suprimentos (cópia em todos os envios)
          <input
            type="email"
            className="obra-input mt-1"
            disabled={!pode}
            value={cfg.email_setor}
            placeholder="compras@empresa.com.br"
            onChange={(e) => setCfg({ ...cfg, email_setor: e.target.value })}
            onBlur={() => {
              const v = cfg.email_setor.trim().toLowerCase();
              if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
                return setErro("E-mail do setor inválido.");
              setErro("");
              void salvarCfg({ email_setor: v });
            }}
          />
        </label>
      </section>

      <LeadTimes lista={lts} pode={pode} onMudou={() => void carregar()} />

      {perfil.papel === "admin_empresa" && (
        <section className="obra-card space-y-2 p-4">
          <h2 className="font-extrabold text-obra-grafite">Compradores (papel Suprimentos)</h2>
          <p className="text-xs text-obra-suave">
            Quem tem o papel Suprimentos vê as demandas de todas as obras, move os cartões, cota e
            emite pedidos. Só inspetores podem virar compradores aqui (admin e engenheiro continuam
            como estão).
          </p>
          <ul className="divide-y divide-obra-borda">
            {pessoas.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center gap-2 py-1 text-sm">
                <span className="min-w-0 flex-1 truncate text-obra-grafite">
                  {p.nome || "(sem nome)"}
                </span>
                <span className="text-xs text-obra-suave">
                  {PAPEL_ROTULO[p.papel as keyof typeof PAPEL_ROTULO] ?? p.papel}
                </span>
                {(p.papel === "inspetor" || p.papel === "suprimentos") && p.id !== perfil.id && (
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-xs"
                    onClick={() =>
                      void definirPapelSuprimentos(p.id, p.papel !== "suprimentos")
                        .then(carregar)
                        .catch((e: unknown) =>
                          setErro(e instanceof Error ? e.message : "Não foi possível alterar."),
                        )
                    }
                  >
                    {p.papel === "suprimentos" ? "Tirar de compras" : "Tornar comprador"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const vazio: CamposLeadTime = {
  categoria: "",
  insumo_codigo: "",
  insumo_descricao: "",
  palavras: "",
  prazo_cotacao: 0,
  prazo_aprovacao: 0,
  prazo_entrega: 0,
};

function LeadTimes({
  lista,
  pode,
  onMudou,
}: {
  lista: LeadTimeRow[];
  pode: boolean;
  onMudou: () => void;
}) {
  const [editando, setEditando] = useState<(CamposLeadTime & { id?: string }) | null>(null);
  const [erro, setErro] = useState("");
  const categorias = [...new Set(lista.filter((l) => !l.insumo_codigo).map((l) => l.categoria))];
  const salvar = async () => {
    if (!editando?.categoria.trim()) return setErro("Informe a categoria.");
    try {
      await salvarLeadTime({
        ...editando,
        categoria: editando.categoria.trim(),
        insumo_codigo: editando.insumo_codigo.trim(),
      });
      setEditando(null);
      setErro("");
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  const n = (k: "prazo_cotacao" | "prazo_aprovacao" | "prazo_entrega", rotulo: string) => (
    <label className="obra-label">
      {rotulo}
      <input
        className="obra-input mt-1"
        inputMode="numeric"
        value={editando![k]}
        onChange={(e) =>
          setEditando({ ...editando!, [k]: Number(e.target.value.replace(/\D/g, "") || 0) })
        }
      />
    </label>
  );
  return (
    <section className="obra-card space-y-3 p-4">
      <h2 className="font-extrabold text-obra-grafite">Lead times de compra (dias)</h2>
      <p className="text-xs text-obra-suave">
        Total = cotação + aprovação + entrega do fornecedor. A linha de um insumo específico
        (código) vale no lugar da categoria. As palavras-chave sugerem a categoria pela descrição do
        insumo.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="text-xs text-obra-suave">
            <tr>
              <th className="py-1">Categoria / insumo</th>
              <th className="py-1 text-right">Cotação</th>
              <th className="py-1 text-right">Aprovação</th>
              <th className="py-1 text-right">Entrega</th>
              <th className="py-1 text-right">Total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((l) => (
              <tr key={l.id} className="border-t border-obra-borda">
                <td className="py-2">
                  <span className="block font-bold text-obra-grafite">{l.categoria}</span>
                  {l.insumo_codigo && (
                    <span className="block text-xs text-obra-suave">
                      Insumo {l.insumo_codigo} {l.insumo_descricao}
                    </span>
                  )}
                </td>
                <td className="py-2 text-right">{l.prazo_cotacao}</td>
                <td className="py-2 text-right">{l.prazo_aprovacao}</td>
                <td className="py-2 text-right">{l.prazo_entrega}</td>
                <td className="py-2 text-right font-extrabold">{l.total}</td>
                <td className="py-2 text-right">
                  {pode && (
                    <span className="flex justify-end gap-1">
                      <button
                        type="button"
                        className="obra-btn-claro min-h-11 px-2 text-xs"
                        onClick={() =>
                          setEditando({
                            id: l.id,
                            categoria: l.categoria,
                            insumo_codigo: l.insumo_codigo,
                            insumo_descricao: l.insumo_descricao,
                            palavras: l.palavras,
                            prazo_cotacao: l.prazo_cotacao,
                            prazo_aprovacao: l.prazo_aprovacao,
                            prazo_entrega: l.prazo_entrega,
                          })
                        }
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label={`Apagar ${l.categoria} ${l.insumo_codigo}`}
                        onClick={() => void apagarLeadTime(l.id).then(onMudou)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pode &&
        (editando ? (
          <div className="space-y-3 rounded-xl bg-obra-fundo p-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="obra-label">
                Categoria
                <input
                  className="obra-input mt-1"
                  list="sup-categorias"
                  value={editando.categoria}
                  onChange={(e) => setEditando({ ...editando, categoria: e.target.value })}
                />
                <datalist id="sup-categorias">
                  {categorias.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label className="obra-label">
                Código do insumo (opcional)
                <input
                  className="obra-input mt-1"
                  value={editando.insumo_codigo}
                  onChange={(e) => setEditando({ ...editando, insumo_codigo: e.target.value })}
                />
              </label>
            </div>
            {editando.insumo_codigo.trim() ? (
              <label className="obra-label">
                Descrição do insumo
                <input
                  className="obra-input mt-1"
                  value={editando.insumo_descricao}
                  onChange={(e) => setEditando({ ...editando, insumo_descricao: e.target.value })}
                />
              </label>
            ) : (
              <label className="obra-label">
                Palavras-chave (separe por |)
                <input
                  className="obra-input mt-1"
                  value={editando.palavras}
                  placeholder="aço|vergalhão|ca-50"
                  onChange={(e) => setEditando({ ...editando, palavras: e.target.value })}
                />
              </label>
            )}
            <div className="grid grid-cols-3 gap-3">
              {n("prazo_cotacao", "Cotação")}
              {n("prazo_aprovacao", "Aprovação")}
              {n("prazo_entrega", "Entrega")}
            </div>
            <p className="text-sm font-bold text-obra-grafite">
              Total: {editando.prazo_cotacao + editando.prazo_aprovacao + editando.prazo_entrega}{" "}
              dias
            </p>
            {erro && <p className="text-xs text-obra-nc">{erro}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                className="obra-btn min-h-11 flex-1"
                onClick={() => void salvar()}
              >
                Salvar
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3"
                onClick={() => setEditando(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="obra-btn-claro w-full"
            onClick={() => setEditando({ ...vazio })}
          >
            <Plus className="h-5 w-5" aria-hidden /> Novo lead time
          </button>
        ))}
    </section>
  );
}
