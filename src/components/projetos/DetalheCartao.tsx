// Detalhe do cartão: painel lateral no computador, tela cheia no celular. Edita os campos, mover de
// lista (alternativa ao arrastar), checklist, comentários com @menção, anexos (fotos do celular
// inclusive), histórico de movimentação e vínculos (planejamento, modelo BIM, local).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Archive,
  AtSign,
  Box,
  CalendarRange,
  Camera,
  CheckSquare,
  FileText,
  History,
  MessageSquare,
  Paperclip,
  Trash2,
  X,
} from "lucide-react";
import {
  completarMencao,
  extrairMencoes,
  normalizarEtiquetas,
  porOrdem,
  PRIORIDADES,
  sugerirPessoas,
  termoDeMencao,
  TIPOS,
  type Pessoa,
} from "@/lib/projetos";
import {
  anexar,
  apagarAnexo,
  apagarCartao,
  apagarComentario,
  apagarItemChecklist,
  atualizarCartao,
  carregarDetalhe,
  comentar,
  criarItemChecklist,
  marcarItemChecklist,
  opcoesDeVinculo,
  urlParaBaixar,
  urlsDosArquivos,
  type CamposCartao,
  type Cartao,
  type CartaoRow,
  type DetalheCartao as Detalhe,
  type DisciplinaRow,
  type Lista,
  type OpcoesVinculo,
} from "@/lib/projetos-store";
import { paramIsolar } from "@/lib/bim-acoes";
import { ehPdf } from "@/lib/pdf-projetos";
import { formatarTamanho } from "@/lib/bim";
import { usePerfil } from "@/components/PerfilContext";
import { Avatar, EtiquetaCor, SeloPrazo } from "./comum";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export function DetalheCartao({
  cartao,
  listas,
  disciplinas,
  pessoas,
  podeGerenciar,
  onFechar,
  onMudou,
  onMover,
  onApagado,
}: {
  cartao: Cartao;
  listas: Lista[];
  disciplinas: DisciplinaRow[];
  pessoas: Pessoa[];
  podeGerenciar: boolean;
  onFechar: () => void;
  onMudou: (c: Partial<Cartao> & { id: string }) => void;
  onMover: (cartaoId: string, listaId: string) => void;
  onApagado: (id: string) => void;
}) {
  const perfil = usePerfil();
  const [form, setForm] = useState(() => paraForm(cartao));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState(false);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesVinculo | null>(null);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const painel = useRef<HTMLDivElement>(null);
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p.nome])), [pessoas]);
  const nomeLista = (id: string | null) => listas.find((l) => l.id === id)?.nome ?? "";

  useEffect(() => setForm(paraForm(cartao)), [cartao]);
  useEffect(() => {
    carregarDetalhe(cartao.id)
      .then(setDetalhe)
      .catch(() => setErro("Não foi possível carregar o checklist e os comentários."));
  }, [cartao.id]);
  useEffect(() => {
    opcoesDeVinculo(cartao.empreendimento_id)
      .then(setOpcoes)
      .catch(() => setOpcoes({ tarefas: [], modelos: [], locais: [] }));
  }, [cartao.empreendimento_id]);
  useEffect(() => {
    painel.current?.focus();
    const esc = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  const salvar = async () => {
    if (!form.titulo.trim()) return setErro("Dê um título ao cartão.");
    setSalvando(true);
    setErro("");
    try {
      const campos: CamposCartao = {
        titulo: form.titulo.trim(),
        descricao: form.descricao,
        tipo: form.tipo,
        prioridade: form.prioridade,
        disciplina_id: form.disciplina_id || null,
        responsavel_id: form.responsavel_id || null,
        prazo: form.prazo || null,
        etiquetas: normalizarEtiquetas(form.etiquetas),
        tarefa_id: form.tarefa_id || null,
        codigo_sequencia: form.codigo_sequencia.trim(),
        modelo_bim_id: form.modelo_bim_id || null,
        ifc_guid: form.ifc_guid.trim(),
        local_id: form.local_id || null,
      };
      const r = await atualizarCartao(cartao.id, campos);
      onMudou(r);
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };

  const arquivar = async () => {
    try {
      await atualizarCartao(cartao.id, { arquivado: true });
      onApagado(cartao.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível arquivar.");
    }
  };
  const apagar = async () => {
    try {
      await apagarCartao(cartao.id);
      onApagado(cartao.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível apagar.");
    }
  };

  const tarefa = opcoes?.tarefas.find((t) => t.id === form.tarefa_id);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div
      className="no-print fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-label={cartao.titulo}
    >
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar o cartão"
        onClick={onFechar}
      />
      <div
        ref={painel}
        tabIndex={-1}
        className="absolute inset-0 overflow-y-auto bg-obra-card outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[30rem] sm:shadow-obra"
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-obra-suave">
            {nomeLista(cartao.lista_id)}
          </p>
          <SeloPrazo c={cartao} />
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="space-y-5 p-4 pb-24">
          <label className="obra-label">
            Título
            <textarea
              className="obra-input mt-1 min-h-14 text-base font-bold"
              value={form.titulo}
              maxLength={200}
              onChange={(e) => set("titulo", e.target.value)}
            />
          </label>

          <label className="obra-label">
            Lista
            <select
              className="obra-input mt-1"
              value={cartao.lista_id}
              onChange={(e) => onMover(cartao.id, e.target.value)}
            >
              {[...listas].sort(porOrdem).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                  {l.conclusao ? " (concluído)" : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="obra-label">
              Tipo
              <select
                className="obra-input mt-1"
                value={form.tipo}
                onChange={(e) => set("tipo", e.target.value)}
              >
                {TIPOS.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.l}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Prioridade
              <select
                className="obra-input mt-1"
                value={form.prioridade}
                onChange={(e) => set("prioridade", e.target.value)}
              >
                {PRIORIDADES.map((p) => (
                  <option key={p.v} value={p.v}>
                    {p.l}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Disciplina
              <select
                className="obra-input mt-1"
                value={form.disciplina_id}
                onChange={(e) => set("disciplina_id", e.target.value)}
              >
                <option value="">—</option>
                {disciplinas.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Prazo
              <input
                type="date"
                className="obra-input mt-1"
                value={form.prazo}
                onChange={(e) => set("prazo", e.target.value)}
              />
            </label>
          </div>
          <label className="obra-label">
            Responsável
            <select
              className="obra-input mt-1"
              value={form.responsavel_id}
              onChange={(e) => set("responsavel_id", e.target.value)}
            >
              <option value="">Sem responsável</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label className="obra-label">
              Etiquetas (separe por vírgula)
              <input
                className="obra-input mt-1"
                value={form.etiquetas}
                placeholder="Ex.: shaft, interferência"
                onChange={(e) => set("etiquetas", e.target.value)}
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-1">
              {normalizarEtiquetas(form.etiquetas).map((e) => (
                <EtiquetaCor key={e} nome={e} />
              ))}
            </div>
          </div>
          <label className="obra-label">
            Descrição
            <textarea
              className="obra-input mt-1 min-h-24"
              value={form.descricao}
              onChange={(e) => set("descricao", e.target.value)}
            />
          </label>

          <fieldset className="space-y-3 rounded-2xl border border-obra-borda p-3">
            <legend className="px-1 text-sm font-extrabold text-obra-grafite">Vínculos</legend>
            <label className="obra-label">
              Tarefa do planejamento
              <select
                className="obra-input mt-1"
                value={form.tarefa_id}
                onChange={(e) => {
                  const t = opcoes?.tarefas.find((x) => x.id === e.target.value);
                  setForm((f) => ({
                    ...f,
                    tarefa_id: e.target.value,
                    codigo_sequencia: f.codigo_sequencia || t?.codigo_sequencia || "",
                  }));
                }}
              >
                <option value="">—</option>
                {opcoes?.tarefas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="obra-label">
              Código do sequenciamento
              <input
                className="obra-input mt-1"
                value={form.codigo_sequencia}
                placeholder="Ex.: ap.alvenaria"
                onChange={(e) => set("codigo_sequencia", e.target.value)}
              />
            </label>
            <label className="obra-label">
              Local
              <select
                className="obra-input mt-1"
                value={form.local_id}
                onChange={(e) => set("local_id", e.target.value)}
              >
                <option value="">—</option>
                {opcoes?.locais.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="obra-label">
                Modelo BIM
                <select
                  className="obra-input mt-1"
                  value={form.modelo_bim_id}
                  onChange={(e) => set("modelo_bim_id", e.target.value)}
                >
                  <option value="">—</option>
                  {opcoes?.modelos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} {m.revisao}
                    </option>
                  ))}
                </select>
              </label>
              <label className="obra-label">
                Elemento (GlobalId)
                <input
                  className="obra-input mt-1 font-mono text-xs"
                  value={form.ifc_guid}
                  maxLength={64}
                  onChange={(e) => set("ifc_guid", e.target.value)}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {cartao.tarefa_id && (
                <Link
                  to="/planejamento/$id"
                  params={{ id: cartao.tarefa_id }}
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                >
                  <CalendarRange className="h-4 w-4" aria-hidden /> Ver tarefa no planejamento
                </Link>
              )}
              {cartao.modelo_bim_id && (
                <Link
                  to="/bim/$modeloId"
                  params={{ modeloId: cartao.modelo_bim_id }}
                  search={
                    cartao.ifc_guid
                      ? { isolar: paramIsolar({ tipo: "guid", guids: [cartao.ifc_guid] }) }
                      : {}
                  }
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                >
                  <Box className="h-4 w-4" aria-hidden /> Abrir no modelo BIM
                </Link>
              )}
              {cartao.pdf_revisao_id && (
                <Link
                  to="/projetos/documentos/$id"
                  params={{ id: cartao.pdf_revisao_id }}
                  search={{
                    ...(cartao.pdf_pagina ? { pagina: cartao.pdf_pagina } : {}),
                    ...(cartao.pdf_marcacao_id ? { marcacao: cartao.pdf_marcacao_id } : {}),
                  }}
                  className="obra-btn-claro min-h-11 px-3 text-sm"
                >
                  <FileText className="h-4 w-4" aria-hidden /> Abrir no PDF
                  {cartao.pdf_pagina ? ` (p. ${cartao.pdf_pagina})` : ""}
                </Link>
              )}
            </div>
            {tarefa && !cartao.tarefa_id && (
              <p className="text-xs text-obra-suave">Salve para ligar o cartão à tarefa.</p>
            )}
          </fieldset>

          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-obra-borda bg-obra-card px-4 py-3">
            <button
              type="button"
              className="obra-btn flex-1"
              disabled={salvando}
              onClick={() => void salvar()}
            >
              {salvando ? "Salvando…" : ok ? "Salvo ✓" : "Salvar alterações"}
            </button>
          </div>

          <Checklist
            cartaoId={cartao.id}
            itens={detalhe?.checklist ?? null}
            usuario={perfil.id}
            onMudou={(itens) => {
              setDetalhe((d) => (d ? { ...d, checklist: itens } : d));
              onMudou({
                id: cartao.id,
                checklist: { feitos: itens.filter((i) => i.feito).length, total: itens.length },
              });
            }}
          />

          <Anexos
            cartao={cartao}
            anexos={detalhe?.anexos ?? null}
            usuario={perfil.id}
            onMudou={(anexos) => {
              setDetalhe((d) => (d ? { ...d, anexos } : d));
              onMudou({ id: cartao.id, anexos: anexos.length });
            }}
          />

          <Comentarios
            cartaoId={cartao.id}
            comentarios={detalhe?.comentarios ?? null}
            pessoas={pessoas}
            nomes={nomes}
            usuario={perfil.id}
            podeGerenciar={podeGerenciar}
            onMudou={(comentarios) => {
              setDetalhe((d) => (d ? { ...d, comentarios } : d));
              onMudou({ id: cartao.id, comentarios: comentarios.length });
            }}
          />

          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
              <History className="h-5 w-5" aria-hidden /> Histórico
            </h3>
            {!detalhe ? (
              <p className="text-sm text-obra-suave">Carregando…</p>
            ) : (
              <ol className="space-y-1 text-sm text-obra-suave">
                {[...detalhe.historico].reverse().map((h) => (
                  <li key={h.id}>
                    <span className="font-semibold text-obra-grafite">
                      {(h.usuario_id && nomes.get(h.usuario_id)) || "Alguém"}
                    </span>{" "}
                    {h.de_lista_id
                      ? `moveu de “${h.de_nome}” para “${h.para_nome}”`
                      : `criou em “${h.para_nome}”`}{" "}
                    · {dataHora(h.em)}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <div className="flex flex-wrap gap-2 border-t border-obra-borda pt-4">
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() => void arquivar()}
            >
              <Archive className="h-4 w-4" aria-hidden /> Arquivar
            </button>
            {podeGerenciar &&
              (confirmarApagar ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    className="obra-btn min-h-11 bg-obra-nc px-3 text-sm text-white"
                    onClick={() => void apagar()}
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    onClick={() => setConfirmarApagar(false)}
                  >
                    Cancelar
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
                  onClick={() => setConfirmarApagar(true)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Apagar
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface Form {
  titulo: string;
  descricao: string;
  tipo: string;
  prioridade: string;
  disciplina_id: string;
  responsavel_id: string;
  prazo: string;
  etiquetas: string;
  tarefa_id: string;
  codigo_sequencia: string;
  modelo_bim_id: string;
  ifc_guid: string;
  local_id: string;
}
const paraForm = (c: CartaoRow): Form => ({
  titulo: c.titulo,
  descricao: c.descricao,
  tipo: c.tipo,
  prioridade: c.prioridade,
  disciplina_id: c.disciplina_id ?? "",
  responsavel_id: c.responsavel_id ?? "",
  prazo: c.prazo ?? "",
  etiquetas: c.etiquetas.join(", "),
  tarefa_id: c.tarefa_id ?? "",
  codigo_sequencia: c.codigo_sequencia,
  modelo_bim_id: c.modelo_bim_id ?? "",
  ifc_guid: c.ifc_guid,
  local_id: c.local_id ?? "",
});

function Checklist({
  cartaoId,
  itens,
  usuario,
  onMudou,
}: {
  cartaoId: string;
  itens: Detalhe["checklist"] | null;
  usuario: string;
  onMudou: (itens: Detalhe["checklist"]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const lista = itens ?? [];
  const feitos = lista.filter((i) => i.feito).length;
  const adicionar = async () => {
    if (!texto.trim()) return;
    try {
      const novo = await criarItemChecklist(
        cartaoId,
        texto,
        (lista.at(-1)?.ordem ?? 0) + 1,
        usuario,
      );
      onMudou([...lista, novo]);
      setTexto("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível adicionar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <CheckSquare className="h-5 w-5" aria-hidden /> Checklist
        {lista.length > 0 && (
          <span className="text-sm font-bold text-obra-suave">
            {feitos}/{lista.length}
          </span>
        )}
      </h3>
      {lista.length > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-obra-fundo" aria-hidden>
          <div
            className="h-full bg-obra-ok"
            style={{ width: `${Math.round((feitos / lista.length) * 100)}%` }}
          />
        </div>
      )}
      <ul className="space-y-1">
        {lista.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <label className="flex min-h-11 flex-1 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={i.feito}
                onChange={(e) => {
                  const feito = e.target.checked;
                  onMudou(lista.map((x) => (x.id === i.id ? { ...x, feito } : x)));
                  marcarItemChecklist(i.id, feito).catch(() => {
                    setErro("Não foi possível marcar.");
                    onMudou(lista);
                  });
                }}
              />
              <span className={i.feito ? "text-obra-suave line-through" : "text-obra-grafite"}>
                {i.texto}
              </span>
            </label>
            <button
              type="button"
              className="obra-icone-btn"
              aria-label={`Apagar item ${i.texto}`}
              onClick={() =>
                void apagarItemChecklist(i.id)
                  .then(() => onMudou(lista.filter((x) => x.id !== i.id)))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                  )
              }
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          className="obra-input"
          placeholder="Novo item"
          aria-label="Novo item do checklist"
          value={texto}
          maxLength={300}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void adicionar()}
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          onClick={() => void adicionar()}
        >
          Adicionar
        </button>
      </div>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

function Anexos({
  cartao,
  anexos,
  usuario,
  onMudou,
}: {
  cartao: Cartao;
  anexos: Detalhe["anexos"] | null;
  usuario: string;
  onMudou: (a: Detalhe["anexos"]) => void;
}) {
  const navigate = useNavigate();
  const entrada = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const lista = useMemo(() => anexos ?? [], [anexos]);
  useEffect(() => {
    const fotos = lista.filter((a) => a.tipo_mime.startsWith("image/")).map((a) => a.caminho);
    if (fotos.length) void urlsDosArquivos(fotos).then(setUrls);
  }, [lista]);
  const enviar = async (arquivos: FileList | null) => {
    if (!arquivos?.length) return;
    setEnviando(true);
    setErro("");
    let atual = lista;
    try {
      for (const f of Array.from(arquivos)) {
        if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name}: o limite é 50 MB por anexo.`);
        const a = await anexar(cartao, f, usuario);
        atual = [...atual, a];
        onMudou(atual);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível anexar.");
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
      if (camera.current) camera.current.value = "";
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <Paperclip className="h-5 w-5" aria-hidden /> Anexos
      </h3>
      <ul className="grid grid-cols-3 gap-2">
        {lista.map((a) => (
          <li key={a.id} className="relative overflow-hidden rounded-xl border border-obra-borda">
            <button
              type="button"
              className="block w-full text-left"
              onClick={() =>
                ehPdf(a.nome, a.tipo_mime)
                  ? void navigate({ to: "/projetos/anexo/$id", params: { id: a.id } })
                  : void urlParaBaixar(a.caminho, a.nome).then((u) => window.open(u, "_blank"))
              }
            >
              {a.tipo_mime.startsWith("image/") && urls[a.caminho] ? (
                <img src={urls[a.caminho]} alt={a.nome} className="h-20 w-full object-cover" />
              ) : (
                <span className="flex h-20 items-center justify-center bg-obra-fundo text-xs font-bold text-obra-suave">
                  {a.nome.split(".").pop()?.toUpperCase()}
                </span>
              )}
              <span className="block truncate px-1 py-0.5 text-[11px] text-obra-suave">
                {a.nome} · {formatarTamanho(a.tamanho)}
              </span>
            </button>
            <button
              type="button"
              className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-obra-card/90"
              aria-label={`Apagar anexo ${a.nome}`}
              onClick={() =>
                void apagarAnexo(a)
                  .then(() => onMudou(lista.filter((x) => x.id !== a.id)))
                  .catch((e: unknown) =>
                    setErro(e instanceof Error ? e.message : "Não foi possível apagar."),
                  )
              }
            >
              <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <input
        ref={entrada}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void enviar(e.target.files)}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void enviar(e.target.files)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => entrada.current?.click()}
        >
          <Paperclip className="h-4 w-4" aria-hidden /> {enviando ? "Enviando…" : "Anexar arquivo"}
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 flex-1 text-sm"
          disabled={enviando}
          onClick={() => camera.current?.click()}
        >
          <Camera className="h-4 w-4" aria-hidden /> Tirar foto
        </button>
      </div>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

function Comentarios({
  cartaoId,
  comentarios,
  pessoas,
  nomes,
  usuario,
  podeGerenciar,
  onMudou,
}: {
  cartaoId: string;
  comentarios: Detalhe["comentarios"] | null;
  pessoas: Pessoa[];
  nomes: Map<string, string>;
  usuario: string;
  podeGerenciar: boolean;
  onMudou: (c: Detalhe["comentarios"]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [cursor, setCursor] = useState(0);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const lista = comentarios ?? [];
  const termo = termoDeMencao(texto.slice(0, cursor));
  const sugestoes = termo !== null ? sugerirPessoas(termo, pessoas) : [];
  const escolher = (nome: string) => {
    const antes = completarMencao(texto.slice(0, cursor), nome);
    const novo = antes + texto.slice(cursor);
    setTexto(novo);
    setCursor(antes.length);
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(antes.length, antes.length);
    });
  };
  const enviar = async () => {
    if (!texto.trim()) return;
    try {
      const c = await comentar(cartaoId, texto, extrairMencoes(texto, pessoas), usuario);
      onMudou([...lista, c]);
      setTexto("");
      setCursor(0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível comentar.");
    }
  };
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <MessageSquare className="h-5 w-5" aria-hidden /> Comentários
      </h3>
      <ol className="space-y-3">
        {lista.map((c) => {
          const autor = (c.autor_id && nomes.get(c.autor_id)) || "Alguém";
          return (
            <li key={c.id} className="flex gap-2">
              <Avatar nome={autor} />
              <div className="min-w-0 flex-1 rounded-xl bg-obra-fundo p-2">
                <p className="text-xs text-obra-suave">
                  <span className="font-bold text-obra-grafite">{autor}</span> ·{" "}
                  {dataHora(c.created_at)}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-obra-grafite">
                  <TextoComMencoes
                    texto={c.texto}
                    pessoas={pessoas.filter((p) => c.mencoes.includes(p.id))}
                  />
                </p>
                {(c.autor_id === usuario || podeGerenciar) && (
                  <button
                    type="button"
                    className="mt-1 text-xs font-bold text-obra-nc"
                    onClick={() =>
                      void apagarComentario(c.id)
                        .then(() => onMudou(lista.filter((x) => x.id !== c.id)))
                        .catch(() => setErro("Não foi possível apagar."))
                    }
                  >
                    Apagar
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="relative">
        <textarea
          ref={campo}
          className="obra-input min-h-20"
          placeholder="Escreva um comentário. Use @ para mencionar alguém."
          aria-label="Novo comentário"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setCursor(e.target.selectionStart);
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
        />
        {sugestoes.length > 0 && (
          <ul
            className="absolute inset-x-0 bottom-full z-10 mb-1 rounded-xl border border-obra-borda bg-obra-card p-1 shadow-obra"
            aria-label="Sugestões de menção"
          >
            {sugestoes.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-obra-fundo"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(p.nome)}
                >
                  <AtSign className="h-4 w-4 text-obra-suave" aria-hidden /> {p.nome}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="obra-btn-claro min-h-11 w-full text-sm"
        disabled={!texto.trim()}
        onClick={() => void enviar()}
      >
        Comentar
      </button>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
    </section>
  );
}

// Destaca "@Nome" das pessoas mencionadas.
function TextoComMencoes({ texto, pessoas }: { texto: string; pessoas: Pessoa[] }) {
  if (!pessoas.length) return <>{texto}</>;
  const nomes = pessoas.map((p) => p.nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const partes = texto.split(new RegExp(`(@(?:${nomes.join("|")}))`, "gi"));
  return (
    <>
      {partes.map((p, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="text-obra-info">
            {p}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  );
}
