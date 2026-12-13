// Detalhe da cotação: Itens (tipo material/mão de obra, quantidade, especificação,
// referência e ligação com o orçamento para o contrato), Propostas (convidar fornecedores sugeridos
// pela categoria/tipo, lançar a proposta, link do fornecedor por e-mail ou WhatsApp, desclassificar,
// ajuste de escopo), Mapa de equalização (concluir, aprovar, emitir) e Histórico.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Copy,
  Link2,
  Mail,
  MessageCircle,
  Paperclip,
  Plus,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Etiqueta, Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { reais } from "@/lib/moeda";
import { lerNumero } from "@/lib/importar-cronograma";
import { faltamPropostas, totaisDaProposta } from "@/lib/equalizacao";
import {
  anexarProposta,
  apagarAjuste,
  apagarItemPedido,
  apagarProposta,
  atualizarPedido,
  carregarPedido,
  convidar,
  criarLink,
  desclassificar,
  enviarConvite,
  incluirAjuste,
  itensDoOrcamentoVigente,
  nomeFornecedor,
  numeroPedido,
  propostaEq,
  reclassificar,
  revogarLink,
  rotuloCotacao,
  salvarItemPedido,
  salvarProposta,
  TOM_STATUS_PEDIDO,
  urlAnexo,
  urlDaProposta,
  type DetalhePedido,
  type Fornecedor,
  type ItemOrcamentoRef,
  type StatusPedido,
} from "@/lib/cotacoes-store";
import { CamposProposta } from "./CamposProposta";
import { formDaProposta, lerFormProposta, type PropostaForm } from "./proposta-form";
import { MapaEqualizacao } from "./MapaEqualizacao";

type Aba = "itens" | "propostas" | "mapa" | "historico";

export function DetalhePedidoCotacao({
  id,
  obras,
  fornecedores,
  onFornecedores,
  onVoltar,
}: {
  id: string;
  obras: Map<string, string>;
  fornecedores: Fornecedor[];
  onFornecedores: (l: Fornecedor[]) => void;
  onVoltar: () => void;
}) {
  const perfil = usePerfil();
  const gestor = perfil.papel === "admin_empresa" || perfil.papel === "suprimentos";
  const [d, setD] = useState<DetalhePedido | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>("propostas");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const recarregar = useCallback(async () => {
    try {
      setD(await carregarPedido(id));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a cotação.");
      setD(null);
    }
  }, [id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  void onFornecedores;

  if (d === undefined)
    return <p className="obra-card p-4 text-center text-obra-suave">Carregando…</p>;
  if (!d)
    return (
      <div className="space-y-3">
        <button type="button" className="obra-btn-claro" onClick={onVoltar}>
          <ArrowLeft className="h-5 w-5" aria-hidden /> Voltar
        </button>
        <p role="alert" className="obra-alerta-erro">
          {erro || "Cotação não encontrada."}
        </p>
      </div>
    );

  const p = d.pedido;
  const status = p.status as StatusPedido;
  const editavel = gestor && ["rascunho", "em_cotacao", "em_equalizacao"].includes(status);
  const props = d.propostas.map((x) => propostaEq(x, d.fornecedores));
  const falta = faltamPropostas(props);
  const rodar = async (fn: () => Promise<unknown>, ok: string) => {
    setErro("");
    setAviso("");
    try {
      await fn();
      await recarregar();
      if (ok) setAviso(ok);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível.");
    }
  };

  return (
    <div className="space-y-3">
      <section className="obra-card space-y-3 p-4">
        <div className="flex items-start gap-2">
          <button
            type="button"
            className="obra-icone-btn shrink-0"
            aria-label="Voltar às cotações"
            onClick={onVoltar}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-obra-suave">{numeroPedido(p.numero)}</p>
            <h2 className="text-lg font-extrabold text-obra-grafite">{p.titulo}</h2>
            <p className="text-sm text-obra-suave">
              {[...new Set(d.itens.map((i) => obras.get(i.empreendimento_id) ?? ""))]
                .filter(Boolean)
                .join(", ")}
              {p.prazo_propostas ? ` · propostas até ${dataBr(p.prazo_propostas)}` : ""}
            </p>
          </div>
          <Etiqueta tom={TOM_STATUS_PEDIDO[status] ?? "aberta"}>
            {rotuloCotacao(status, props.filter((x) => x.status === "recebida").length)}
          </Etiqueta>
        </div>
        <p className="text-sm">
          <strong>{props.filter((x) => x.status === "recebida").length}</strong> de {props.length}{" "}
          propostas recebidas
          {falta > 0 && ["em_cotacao", "em_equalizacao", "rascunho"].includes(status) && (
            <span className="font-bold text-obra-nc"> · faltam {falta} para equalizar</span>
          )}
        </p>
        {gestor && (
          <div className="flex flex-wrap gap-2">
            {status === "rascunho" && (
              <button
                type="button"
                className="obra-btn text-sm"
                onClick={() =>
                  void rodar(
                    () => atualizarPedido(p.id, { status: "em_cotacao" }),
                    "Cotação aberta aos fornecedores.",
                  )
                }
              >
                Abrir cotação
              </button>
            )}
            {status === "em_cotacao" && (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() =>
                  void rodar(async () => {
                    await atualizarPedido(p.id, { status: "em_equalizacao" });
                    setAba("mapa");
                  }, "Cotação em equalização.")
                }
              >
                Passar para equalização
              </button>
            )}
            {!["emitido", "cancelado"].includes(status) && (
              <button
                type="button"
                className="obra-btn-claro text-sm text-obra-nc"
                onClick={() => {
                  const m = window.prompt("Motivo do cancelamento");
                  if (m?.trim())
                    void rodar(
                      () =>
                        atualizarPedido(p.id, {
                          status: "cancelado",
                          motivo_cancelamento: m.trim(),
                        }),
                      "Cotação cancelada.",
                    );
                }}
              >
                Cancelar cotação
              </button>
            )}
          </div>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className="obra-aviso">
            {aviso}
          </p>
        )}
      </section>

      <div className="obra-card p-2">
        <Pilulas
          label="Seção da cotação"
          opcoes={[
            { v: "propostas" as const, l: `Propostas (${props.length})` },
            { v: "mapa" as const, l: "Mapa de equalização" },
            { v: "itens" as const, l: `Itens (${d.itens.length})` },
            { v: "historico" as const, l: "Histórico" },
          ]}
          valor={aba}
          onChange={setAba}
        />
      </div>

      {aba === "itens" && <Itens d={d} obras={obras} editavel={editavel} rodar={rodar} />}
      {aba === "propostas" && (
        <Propostas
          d={d}
          fornecedores={fornecedores}
          editavel={editavel}
          gestor={gestor}
          rodar={rodar}
        />
      )}
      {aba === "mapa" && <MapaEqualizacao d={d} obras={obras} onMudou={recarregar} />}
      {aba === "historico" && (
        <section className="obra-card p-4">
          <ul className="divide-y divide-obra-borda text-sm">
            {d.historico.map((h) => (
              <li key={h.id} className="py-2">
                <p className="font-bold text-obra-grafite">{h.evento}</p>
                <p className="text-xs text-obra-suave">
                  {new Date(h.em).toLocaleString("pt-BR", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                  {h.detalhe ? ` · ${h.detalhe}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Rodar = (fn: () => Promise<unknown>, ok: string) => Promise<void>;

// ───────────── itens ─────────────

function Itens({
  d,
  obras,
  editavel,
  rodar,
}: {
  d: DetalhePedido;
  obras: Map<string, string>;
  editavel: boolean;
  rodar: Rodar;
}) {
  const [orc, setOrc] = useState<ItemOrcamentoRef[]>([]);
  const [novo, setNovo] = useState({
    descricao: "",
    quantidade: "",
    unidade: "",
    tipo: "material",
  });
  const empPadrao = d.itens[0]?.empreendimento_id ?? "";
  useEffect(() => {
    itensDoOrcamentoVigente([...new Set(d.itens.map((i) => i.empreendimento_id))])
      .then(setOrc)
      .catch(() => setOrc([]));
  }, [d.itens]);
  return (
    <section className="space-y-2">
      <ul className="space-y-2">
        {d.itens.map((i) => (
          <li key={i.id} className="obra-card space-y-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 text-sm">
                <strong className="text-obra-grafite">{i.descricao}</strong>{" "}
                <span className="text-obra-suave">
                  · {i.quantidade.toLocaleString("pt-BR")} {i.unidade} ·{" "}
                  {obras.get(i.empreendimento_id) ?? ""}
                </span>
                {i.especificacao && (
                  <span className="block text-xs text-obra-suave">{i.especificacao}</span>
                )}
              </p>
              {editavel && (
                <button
                  type="button"
                  className="obra-icone-btn shrink-0"
                  aria-label={`Tirar ${i.descricao}`}
                  onClick={() =>
                    window.confirm(`Tirar "${i.descricao}" da cotação?`) &&
                    void rodar(() => apagarItemPedido(i.id), "")
                  }
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            <fieldset disabled={!editavel} className="grid gap-2 sm:grid-cols-4">
              <label className="block">
                <span className="obra-label">Tipo</span>
                <select
                  className="field w-full"
                  value={i.tipo_linha}
                  onChange={(e) =>
                    void rodar(
                      () =>
                        salvarItemPedido(i.id, d.pedido.id, {
                          tipo_linha: e.target.value as "material",
                        }),
                      "",
                    )
                  }
                >
                  <option value="material">Material</option>
                  <option value="mao_de_obra">Mão de obra</option>
                </select>
              </label>
              <label className="block">
                <span className="obra-label">Quantidade</span>
                <input
                  className="obra-input"
                  inputMode="decimal"
                  defaultValue={String(i.quantidade).replace(".", ",")}
                  onBlur={(e) => {
                    const q = lerNumero(e.target.value);
                    if (q && q > 0 && q !== i.quantidade)
                      void rodar(() => salvarItemPedido(i.id, d.pedido.id, { quantidade: q }), "");
                  }}
                />
              </label>
              <label className="block">
                <span className="obra-label">Referência (R$/{i.unidade || "un"})</span>
                <input
                  className="obra-input"
                  inputMode="decimal"
                  defaultValue={
                    i.preco_referencia === null ? "" : String(i.preco_referencia).replace(".", ",")
                  }
                  onBlur={(e) => {
                    const v = e.target.value.trim() ? lerNumero(e.target.value) : null;
                    if (v !== i.preco_referencia)
                      void rodar(
                        () =>
                          salvarItemPedido(i.id, d.pedido.id, {
                            preco_referencia: v,
                            referencia_fonte: v === null ? "" : "manual",
                          }),
                        "",
                      );
                  }}
                />
              </label>
              <label className="block">
                <span className="obra-label">Especificação</span>
                <input
                  className="obra-input"
                  defaultValue={i.especificacao}
                  onBlur={(e) =>
                    e.target.value !== i.especificacao &&
                    void rodar(
                      () => salvarItemPedido(i.id, d.pedido.id, { especificacao: e.target.value }),
                      "",
                    )
                  }
                />
              </label>
              {i.tipo_linha === "mao_de_obra" && (
                <label className="block sm:col-span-4">
                  <span className="obra-label">Item do orçamento (base do contrato)</span>
                  <select
                    className="field w-full"
                    value={i.orcamento_item_id ?? ""}
                    onChange={(e) =>
                      void rodar(
                        () =>
                          salvarItemPedido(i.id, d.pedido.id, {
                            orcamento_item_id: e.target.value || null,
                          }),
                        "",
                      )
                    }
                  >
                    <option value="">— ligue a um item do orçamento vigente da obra —</option>
                    {orc
                      .filter((o) => o.empreendimento_id === i.empreendimento_id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.codigo ? `${o.codigo} · ` : ""}
                          {o.descricao} ({o.unidade})
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </fieldset>
          </li>
        ))}
      </ul>
      {editavel && empPadrao && (
        <form
          className="obra-card grid gap-2 p-3 sm:grid-cols-[1fr_6rem_5rem_9rem_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const q = lerNumero(novo.quantidade);
            if (!novo.descricao.trim() || !q || q <= 0) return;
            void rodar(
              () =>
                salvarItemPedido(null, d.pedido.id, {
                  descricao: novo.descricao.trim(),
                  quantidade: q,
                  unidade: novo.unidade.trim(),
                  tipo_linha: novo.tipo as "material",
                  empreendimento_id: empPadrao,
                  ordem: d.itens.length + 1,
                }),
              "Item incluído.",
            ).then(() => setNovo({ descricao: "", quantidade: "", unidade: "", tipo: novo.tipo }));
          }}
        >
          <input
            className="obra-input"
            placeholder="Novo item"
            aria-label="Descrição do novo item"
            value={novo.descricao}
            onChange={(e) => setNovo({ ...novo, descricao: e.target.value })}
          />
          <input
            className="obra-input"
            placeholder="Qtd."
            inputMode="decimal"
            aria-label="Quantidade"
            value={novo.quantidade}
            onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })}
          />
          <input
            className="obra-input"
            placeholder="Un."
            aria-label="Unidade"
            value={novo.unidade}
            onChange={(e) => setNovo({ ...novo, unidade: e.target.value })}
          />
          <select
            className="field"
            aria-label="Tipo"
            value={novo.tipo}
            onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}
          >
            <option value="material">Material</option>
            <option value="mao_de_obra">Mão de obra</option>
          </select>
          <button type="submit" className="obra-btn">
            <Plus className="h-5 w-5" aria-hidden /> Incluir
          </button>
        </form>
      )}
    </section>
  );
}

// ───────────── propostas ─────────────

function Propostas({
  d,
  fornecedores,
  editavel,
  gestor,
  rodar,
}: {
  d: DetalhePedido;
  fornecedores: Fornecedor[];
  editavel: boolean;
  gestor: boolean;
  rodar: Rodar;
}) {
  const [convidando, setConvidando] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const convidados = new Set(d.propostas.map((p) => p.fornecedor_id));
  const tipos = new Set(d.itens.map((i) => i.tipo_linha));
  const props = d.propostas.map((x) => propostaEq(x, d.fornecedores));
  const itensEq = d.itens.map((i) => ({ ...i, tipo_linha: i.tipo_linha }));
  // sugestão: ativos, do tipo certo, primeiro os da categoria das requisições
  const sugeridos = useMemo(
    () =>
      fornecedores
        .filter(
          (f) =>
            f.ativo &&
            !convidados.has(f.id) &&
            (f.tipo === "ambos" || tipos.has(f.tipo as "material" | "mao_de_obra")),
        )
        .sort(
          (a, b) =>
            b.categorias.length - a.categorias.length ||
            a.razao_social.localeCompare(b.razao_social, "pt-BR"),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fornecedores, d.propostas, d.itens],
  );
  return (
    <section className="space-y-2">
      {editavel && (
        <div className="obra-card p-3">
          {convidando ? (
            <Convidar
              sugeridos={sugeridos}
              onFechar={() => setConvidando(false)}
              onConvidar={(ids) =>
                void rodar(async () => {
                  await convidar(d.pedido.id, ids);
                  setConvidando(false);
                }, `${ids.length} fornecedor(es) convidado(s). Gere o link de cada um para enviar.`)
              }
            />
          ) : (
            <button
              type="button"
              className="obra-btn min-h-12 w-full"
              onClick={() => setConvidando(true)}
            >
              <UserPlus className="h-5 w-5" aria-hidden /> Convidar fornecedores
            </button>
          )}
        </div>
      )}
      {!d.propostas.length && (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhum fornecedor convidado ainda.</p>
      )}
      <ul className="space-y-2">
        {d.propostas.map((pr) => {
          const f = d.fornecedores.get(pr.fornecedor_id);
          const t = totaisDaProposta(
            props.find((x) => x.id === pr.id)!,
            itensEq,
            props,
          );
          const link = d.links.find(
            (l) => l.proposta_id === pr.id && !l.revogado && new Date(l.expira_em) > new Date(),
          );
          return (
            <li key={pr.id} className="obra-card space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-obra-grafite">{nomeFornecedor(f)}</p>
                  <p className="text-xs text-obra-suave">
                    {[f?.email, f?.telefone].filter(Boolean).join(" · ") || "sem contato"}
                    {pr.status === "recebida" && pr.lancado_por === "fornecedor"
                      ? " · enviada pelo link"
                      : ""}
                  </p>
                </div>
                <Etiqueta
                  tom={
                    pr.status === "recebida"
                      ? "ok"
                      : pr.status === "desclassificada"
                        ? "nc"
                        : "aberta"
                  }
                >
                  {pr.status === "recebida"
                    ? "Proposta recebida"
                    : pr.status === "desclassificada"
                      ? "Desclassificada"
                      : "Convidado"}
                </Etiqueta>
              </div>
              {pr.status === "recebida" && (
                <p className="text-sm">
                  Total equalizado <strong>{reais(t.totalEqualizado)}</strong>
                  {t.naoCotados ? ` · ${t.naoCotados} item(ns) não cotado(s)` : ""}
                  {pr.prazo_dias !== null ? ` · prazo ${pr.prazo_dias} d` : ""}
                  {pr.frete_tipo === "FOB"
                    ? ` · frete FOB ${reais(Number(pr.frete_valor))}`
                    : " · CIF"}
                </p>
              )}
              {pr.status === "desclassificada" && (
                <p className="text-xs text-obra-nc">Motivo: {pr.motivo_desclassificacao}</p>
              )}
              {pr.anexo_path && (
                <AnexoLink caminho={pr.anexo_path} nome={pr.anexo_nome || "Anexo da proposta"} />
              )}
              {gestor && link && (
                <p className="break-all rounded-xl bg-obra-fundo p-2 text-xs">
                  Link válido até {new Date(link.expira_em).toLocaleDateString("pt-BR")}:{" "}
                  {urlDaProposta(link.token)}
                </p>
              )}
              {editavel && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 text-sm"
                    onClick={() => setAberta(aberta === pr.id ? null : pr.id)}
                  >
                    {pr.status === "recebida" ? "Ver/corrigir proposta" : "Lançar proposta"}
                  </button>
                  <BotoesLink
                    propostaId={pr.id}
                    fornecedor={f}
                    token={link?.token ?? null}
                    titulo={d.pedido.titulo}
                    rodar={rodar}
                  />
                  {pr.status === "desclassificada" ? (
                    <button
                      type="button"
                      className="obra-link min-h-11 text-sm"
                      onClick={() =>
                        void rodar(() => reclassificar(pr.id), "Proposta reclassificada.")
                      }
                    >
                      Reclassificar
                    </button>
                  ) : pr.status === "recebida" ? (
                    <button
                      type="button"
                      className="obra-link min-h-11 text-sm text-obra-nc"
                      onClick={() => {
                        const m = window.prompt("Motivo da desclassificação");
                        if (m?.trim())
                          void rodar(
                            () => desclassificar(pr.id, m.trim()),
                            "Proposta desclassificada.",
                          );
                      }}
                    >
                      Desclassificar
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="obra-link min-h-11 text-sm"
                      onClick={() =>
                        window.confirm("Tirar este convite?") &&
                        void rodar(() => apagarProposta(pr.id), "Convite retirado.")
                      }
                    >
                      Tirar convite
                    </button>
                  )}
                </div>
              )}
              {aberta === pr.id && (
                <LancarProposta
                  d={d}
                  propostaId={pr.id}
                  editavel={editavel}
                  onFechar={() => setAberta(null)}
                  rodar={rodar}
                />
              )}
              {pr.status === "recebida" && d.itens.some((i) => i.tipo_linha === "mao_de_obra") && (
                <Ajustes d={d} propostaId={pr.id} editavel={editavel} rodar={rodar} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AnexoLink({ caminho, nome }: { caminho: string; nome: string }) {
  return (
    <button
      type="button"
      className="obra-link inline-flex min-h-11 items-center gap-1 text-sm"
      onClick={() =>
        urlAnexo(caminho)
          .then((u) => u && window.open(u, "_blank", "noopener"))
          .catch(() => undefined)
      }
    >
      <Paperclip className="h-4 w-4" aria-hidden /> {nome}
    </button>
  );
}

function Convidar({
  sugeridos,
  onFechar,
  onConvidar,
}: {
  sugeridos: Fornecedor[];
  onFechar: () => void;
  onConvidar: (ids: string[]) => void;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const lista = sugeridos.filter(
    (f) =>
      !t ||
      f.razao_social.toLowerCase().includes(t) ||
      f.nome_fantasia.toLowerCase().includes(t) ||
      f.categorias.some((c) => c.toLowerCase().includes(t)),
  );
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input
          className="obra-input flex-1"
          placeholder="Buscar fornecedor ou categoria"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar fornecedor"
        />
        <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {!lista.length ? (
        <p className="text-sm text-obra-suave">
          Nenhum fornecedor ativo para este tipo. Cadastre em Fornecedores.
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-obra-borda overflow-auto">
          {lista.map((f) => (
            <li key={f.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={marcados.has(f.id)}
                  onChange={() =>
                    setMarcados((m) => {
                      const n = new Set(m);
                      if (n.has(f.id)) n.delete(f.id);
                      else n.add(f.id);
                      return n;
                    })
                  }
                />
                <span className="min-w-0">
                  <span className="block font-bold text-obra-grafite">
                    {f.nome_fantasia || f.razao_social}
                  </span>
                  <span className="block text-xs text-obra-suave">
                    {[f.categorias.join(", "), f.email || "sem e-mail"].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="obra-btn min-h-12 w-full"
        disabled={!marcados.size}
        onClick={() => onConvidar([...marcados])}
      >
        Convidar {marcados.size || ""}
      </button>
    </div>
  );
}

function BotoesLink({
  propostaId,
  fornecedor,
  token,
  titulo,
  rodar,
}: {
  propostaId: string;
  fornecedor: Fornecedor | undefined;
  token: string | null;
  titulo: string;
  rodar: Rodar;
}) {
  const [msg, setMsg] = useState("");
  const url = token ? urlDaProposta(token) : "";
  const texto = `Olá! Pedimos sua proposta para "${titulo}". Preencha por este link (sem cadastro): ${url}`;
  const tel = (fornecedor?.telefone ?? "").replace(/\D/g, "");
  if (!token)
    return (
      <button
        type="button"
        className="obra-btn-claro min-h-11 text-sm"
        onClick={() => void rodar(() => criarLink(propostaId), "Link gerado.")}
      >
        <Link2 className="h-4 w-4" aria-hidden /> Gerar link
      </button>
    );
  return (
    <>
      <button
        type="button"
        className="obra-btn-claro min-h-11 text-sm"
        onClick={() =>
          navigator.clipboard
            .writeText(url)
            .then(() => setMsg("Link copiado."))
            .catch(() => setMsg(url))
        }
      >
        <Copy className="h-4 w-4" aria-hidden /> Copiar link
      </button>
      <a
        className="obra-btn-claro min-h-11 text-sm"
        href={`https://wa.me/${tel.length >= 10 ? (tel.length <= 11 ? `55${tel}` : tel) : ""}?text=${encodeURIComponent(texto)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
      </a>
      {fornecedor?.email && (
        <button
          type="button"
          className="obra-btn-claro min-h-11 text-sm"
          onClick={() =>
            void rodar(
              () => enviarConvite(propostaId, url),
              `Convite enviado para ${fornecedor.email}.`,
            )
          }
        >
          <Mail className="h-4 w-4" aria-hidden /> Enviar convite por e-mail
        </button>
      )}
      <button
        type="button"
        className="obra-link min-h-11 text-sm"
        onClick={() => void rodar(() => revogarLink(propostaId), "Link revogado.")}
      >
        Revogar link
      </button>
      {msg && <span className="self-center text-xs text-obra-suave">{msg}</span>}
    </>
  );
}

function LancarProposta({
  d,
  propostaId,
  editavel,
  onFechar,
  rodar,
}: {
  d: DetalhePedido;
  propostaId: string;
  editavel: boolean;
  onFechar: () => void;
  rodar: Rodar;
}) {
  const perfil = usePerfil();
  const pr = d.propostas.find((x) => x.id === propostaId)!;
  const [f, setF] = useState<PropostaForm>(() =>
    formDaProposta(
      pr as unknown as Record<string, unknown>,
      pr.precos as unknown as (Record<string, unknown> & { item_id: string })[],
      d.itens,
      hojeLocal(),
    ),
  );
  const [anexo, setAnexo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const salvar = async () => {
    const r = lerFormProposta(f, d.itens);
    if (!r.ok) return setErro(r.erro);
    setErro("");
    await rodar(async () => {
      const caminho = anexo
        ? await anexarProposta(perfil.empresaId, d.itens[0]!.empreendimento_id, d.pedido.id, anexo)
        : null;
      await salvarProposta(
        propostaId,
        {
          ...(r.proposta as object),
          ...(caminho ? { anexo_path: caminho, anexo_nome: anexo!.name.slice(0, 200) } : {}),
        },
        r.precos as never,
      );
      onFechar();
    }, "Proposta salva.");
  };
  return (
    <div className="space-y-3 rounded-2xl border-2 border-obra-laranja p-3">
      <CamposProposta itens={d.itens} f={f} onChange={setF} desabilitado={!editavel} />
      <label className="block">
        <span className="obra-label">Anexo da proposta (PDF ou foto)</span>
        <input
          type="file"
          accept="application/pdf,image/*"
          className="block min-h-11 w-full text-sm"
          onChange={(e) => setAnexo(e.target.files?.[0] ?? null)}
        />
      </label>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="obra-btn-claro" onClick={onFechar}>
          Fechar
        </button>
        {editavel && (
          <button type="button" className="obra-btn" onClick={() => void salvar()}>
            Salvar proposta
          </button>
        )}
      </div>
    </div>
  );
}

function Ajustes({
  d,
  propostaId,
  editavel,
  rodar,
}: {
  d: DetalhePedido;
  propostaId: string;
  editavel: boolean;
  rodar: Rodar;
}) {
  const perfil = usePerfil();
  const pr = d.propostas.find((x) => x.id === propostaId)!;
  const [valor, setValor] = useState("");
  const [just, setJust] = useState("");
  const [aberto, setAberto] = useState(false);
  if (!pr.ajustes.length && !editavel) return null;
  return (
    <div className="space-y-1 rounded-2xl bg-obra-fundo p-3 text-sm">
      <p className="font-bold text-obra-grafite">Ajuste de escopo (mão de obra)</p>
      {pr.ajustes.map((a) => (
        <p key={a.id} className="flex items-center justify-between gap-2">
          <span>
            {Number(a.valor) > 0 ? "+" : ""}
            {reais(Number(a.valor))} · {a.justificativa}
          </span>
          {editavel && (
            <button
              type="button"
              className="obra-icone-btn"
              aria-label="Apagar ajuste"
              onClick={() => void rodar(() => apagarAjuste(a.id), "")}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          )}
        </p>
      ))}
      {editavel &&
        (aberto ? (
          <form
            className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const v = lerNumero(valor);
              if (!v || just.trim().length < 3) return;
              void rodar(
                () => incluirAjuste(propostaId, v, just.trim(), perfil.id),
                "Ajuste incluído.",
              ).then(() => {
                setValor("");
                setJust("");
                setAberto(false);
              });
            }}
          >
            <input
              className="obra-input"
              inputMode="decimal"
              placeholder="± R$"
              aria-label="Valor do ajuste"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
            <input
              className="obra-input"
              placeholder="Justificativa (ex.: sem encargos)"
              aria-label="Justificativa"
              value={just}
              onChange={(e) => setJust(e.target.value)}
            />
            <button type="submit" className="obra-btn">
              Incluir
            </button>
          </form>
        ) : (
          <button type="button" className="obra-link min-h-11" onClick={() => setAberto(true)}>
            Ajustar diferença de escopo (encargos, equipamento, material)
          </button>
        ))}
    </div>
  );
}
