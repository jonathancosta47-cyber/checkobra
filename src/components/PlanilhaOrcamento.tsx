import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Search, X, Pencil } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import {
  etapasDaArvore,
  filtrarArvore,
  linhasVisiveis,
  ROTULO_FONTE,
  type Fonte,
  type No,
  type Totais,
} from "@/lib/orcamento";
import { percentual, quantidade, reais, valor2 } from "@/lib/moeda";
import {
  lerCampo,
  type Alteracao,
  type CampoEditavel,
  type Pendentes,
} from "@/lib/orcamento-planilha";
import { atividade } from "@/lib/sequenciamento";

type Coluna = "custoUnit" | "precoUnit" | "percentual" | "atividade";
const COLUNAS: { v: Coluna; l: string }[] = [
  { v: "custoUnit", l: "Custo unit." },
  { v: "precoUnit", l: "Preço c/ BDI" },
  { v: "percentual", l: "% do total" },
  { v: "atividade", l: "Atividade" },
];
const CHAVE_COLUNAS = "checkobra:orcamento:colunas";
const lerColunas = (): Set<Coluna> => {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_COLUNAS) ?? "null");
    if (Array.isArray(v)) return new Set(v as Coluna[]);
  } catch {
    /* sem armazenamento: padrão */
  }
  return new Set<Coluna>(["custoUnit", "precoUnit", "percentual"]);
};

const ehEtapa = (n: No) => n.item.tipo === "etapa" || n.filhos.length > 0;
const nomeAtividade = (c: string) => (c ? (atividade(c)?.nome ?? c) : "—");
const ESPACO = String.fromCharCode(160);

// Planilha do orçamento: busca, filtro por etapa e por fonte, etapas recolhíveis.
// Computador: tabela com cabeçalho, coluna de descrição e total geral fixos e colunas opcionais.
// Celular: lista de etapas com um card por item; tocar abre o detalhe.
export function PlanilhaOrcamento({
  raiz,
  totais,
  editavel,
  selecionado,
  onSelecionar,
  onEditar,
  pendentes,
  etapaInicial,
  marcados,
}: {
  raiz: No[];
  totais: Totais;
  editavel: boolean;
  // modo seleção: as linhas marcadas (o toque marca/desmarca em vez de abrir a edição)
  marcados?: ReadonlySet<string> | undefined;
  selecionado: string | null;
  onSelecionar: (id: string | null) => void;
  // edição direta na célula (fica pendente até "Salvar planilha")
  onEditar: (id: string, campos: Alteracao) => void;
  pendentes?: Pendentes | undefined;
  etapaInicial?: string | undefined;
}) {
  const [recolhidas, setRecolhidas] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [etapaId, setEtapaId] = useState<string | null>(etapaInicial ?? null);
  const [fonte, setFonte] = useState<Fonte | "todas">("todas");
  const [colunas, setColunas] = useState<Set<Coluna>>(() => lerColunas());
  useEffect(() => {
    if (etapaInicial) setEtapaId(etapaInicial);
  }, [etapaInicial]);

  const etapas = useMemo(() => etapasDaArvore(raiz), [raiz]);
  const filtrada = useMemo(
    () => filtrarArvore(raiz, { q, etapaId, fonte }),
    [raiz, q, etapaId, fonte],
  );
  const buscando = !!q.trim() || fonte !== "todas";
  // com busca ou filtro de fonte, tudo aberto (para ver o que achou)
  const recolhidasEfetivas = buscando ? new Set<string>() : recolhidas;
  const linhas = linhasVisiveis(filtrada, recolhidasEfetivas);
  const alternar = (id: string) =>
    setRecolhidas((r) => {
      const n = new Set(r);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarColuna = (c: Coluna) =>
    setColunas((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      try {
        localStorage.setItem(CHAVE_COLUNAS, JSON.stringify([...n]));
      } catch {
        /* só nesta visita */
      }
      return n;
    });
  const todas = (abrir: boolean) =>
    setRecolhidas(abrir ? new Set() : new Set(etapas.map((e) => e.id)));
  const filtrando = buscando || !!etapaId;

  if (!raiz.length)
    return (
      <p className="obra-card p-5 text-center text-sm text-obra-suave">
        Planilha vazia.{editavel ? " Comece adicionando uma etapa e os itens dela." : ""}
      </p>
    );

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-3 p-3">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Buscar por código ou descrição</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-obra-suave"
              aria-hidden
            />
            <input
              className="obra-input pl-9"
              placeholder="Buscar código ou descrição"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {filtrando && (
            <button
              type="button"
              className="obra-btn-claro shrink-0 text-sm"
              onClick={() => {
                setQ("");
                setEtapaId(null);
                setFonte("todas");
              }}
            >
              <X className="h-4 w-4" aria-hidden /> Limpar
            </button>
          )}
        </div>
        <label className="block md:max-w-sm">
          <span className="sr-only">Filtrar por etapa</span>
          <select
            className="field w-full"
            value={etapaId ?? ""}
            onChange={(e) => setEtapaId(e.target.value || null)}
          >
            <option value="">Todas as etapas</option>
            {etapas.map((e) => (
              <option key={e.id} value={e.id}>
                {ESPACO.repeat((e.nivel - 1) * 2)}
                {e.rotulo}
              </option>
            ))}
          </select>
        </label>
        <Pilulas
          label="Filtrar por fonte"
          opcoes={[
            { v: "todas" as const, l: "Todas as fontes" },
            { v: "SINAPI" as const, l: "SINAPI" },
            { v: "PROPRIO" as const, l: "Próprio" },
            { v: "COTACAO" as const, l: "Cotação" },
          ]}
          valor={fonte}
          onChange={setFonte}
        />
        <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-sm md:flex">
          <span className="font-bold text-obra-suave">Colunas:</span>
          {COLUNAS.map((c) => (
            <label key={c.v} className="flex min-h-11 cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--obra-laranja-forte)]"
                checked={colunas.has(c.v)}
                onChange={() => alternarColuna(c.v)}
              />
              {c.l}
            </label>
          ))}
          {!buscando && etapas.length > 0 && (
            <span className="ml-auto flex gap-3">
              <button type="button" className="obra-link min-h-11 px-1" onClick={() => todas(true)}>
                Expandir tudo
              </button>
              <button
                type="button"
                className="obra-link min-h-11 px-1"
                onClick={() => todas(false)}
              >
                Recolher tudo
              </button>
            </span>
          )}
        </div>
      </div>

      {linhas.length === 0 ? (
        <p className="obra-card p-5 text-center text-sm text-obra-suave">
          Nenhum item com esses filtros.
        </p>
      ) : (
        <>
          <TabelaComputador
            linhas={linhas}
            totais={totais}
            colunas={colunas}
            editavel={editavel}
            selecionado={selecionado}
            marcados={marcados}
            recolhidas={recolhidasEfetivas}
            onAlternar={alternar}
            onSelecionar={onSelecionar}
            onEditar={onEditar}
            pendentes={pendentes}
            filtrando={filtrando}
          />
          <ListaCelular
            raiz={filtrada}
            totais={totais}
            recolhidas={recolhidasEfetivas}
            onAlternar={alternar}
            selecionado={selecionado}
            marcados={marcados}
            editavel={editavel}
            onSelecionar={onSelecionar}
            onEditar={onEditar}
            pendentes={pendentes}
            mostrarTodas={!buscando && etapas.length > 0}
            onTodas={todas}
          />
        </>
      )}
    </div>
  );
}

type Cab = { t: string; w: number; c: string };

function TabelaComputador({
  linhas,
  totais,
  colunas,
  editavel,
  selecionado,
  marcados,
  recolhidas,
  onAlternar,
  onSelecionar,
  onEditar,
  pendentes,
  filtrando,
}: {
  linhas: No[];
  totais: Totais;
  colunas: Set<Coluna>;
  editavel: boolean;
  selecionado: string | null;
  marcados?: ReadonlySet<string> | undefined;
  recolhidas: Set<string>;
  onAlternar: (id: string) => void;
  onSelecionar: (id: string | null) => void;
  onEditar: (id: string, campos: Alteracao) => void;
  pendentes?: Pendentes | undefined;
  filtrando: boolean;
}) {
  // edição direta: o custo unitário fica sempre à vista para poder ser digitado
  const ver = (c: Coluna) => colunas.has(c) || (c === "custoUnit" && editavel);
  const celulas = editavel && !marcados;
  const mudou = (id: string, c: CampoEditavel) => pendentes?.get(id)?.[c] !== undefined;
  const cab: Cab[] = [
    { t: "Código", w: celulas ? 100 : 88, c: "" },
    { t: "Fonte", w: celulas ? 96 : 76, c: "" },
    { t: "Un.", w: celulas ? 64 : 52, c: "" },
    { t: "Qtd.", w: 108, c: "text-right" },
    ...(ver("custoUnit") ? [{ t: "Custo unit.", w: celulas ? 116 : 104, c: "text-right" }] : []),
    { t: "Custo total", w: 120, c: "text-right" },
    ...(ver("precoUnit") ? [{ t: "Preço unit. c/ BDI", w: 112, c: "text-right" }] : []),
    { t: "Preço total", w: 128, c: "text-right" },
    ...(ver("percentual") ? [{ t: "% total", w: 72, c: "text-right" }] : []),
    ...(ver("atividade") ? [{ t: "Atividade", w: 180, c: "" }] : []),
  ];
  const larguraDescricao = 360;
  const largura = larguraDescricao + cab.reduce((s, c) => s + c.w, 0);
  const td = "border-b border-obra-borda px-2 py-1.5 align-top";
  // célula fixa à esquerda (item + descrição): precisa de fundo próprio para não deixar ver o que passa por baixo
  const fixa = "sticky left-0 border-r border-obra-borda";
  const rodape = (t: string): ReactNode =>
    t === "Custo total" ? (
      valor2(totais.custo)
    ) : t === "Preço total" ? (
      valor2(totais.preco)
    ) : t === "Preço unit. c/ BDI" ? (
      <span className="text-xs font-bold opacity-80">BDI {valor2(totais.bdiValor)}</span>
    ) : t === "% total" ? (
      "100%"
    ) : (
      ""
    );

  return (
    <div className="obra-card hidden overflow-hidden p-0 md:block">
      <div className="max-h-[70vh] overflow-auto">
        <table
          className="table-fixed border-separate border-spacing-0 text-sm"
          style={{ width: largura, minWidth: "100%" }}
        >
          <colgroup>
            <col style={{ width: larguraDescricao }} />
            {cab.map((c) => (
              <col key={c.t} style={{ width: c.w }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20 text-left text-xs text-obra-grafite">
            <tr>
              <th
                scope="col"
                className={`${fixa} z-30 border-b bg-obra-bege px-2 py-2 font-extrabold`}
              >
                Item · Descrição
              </th>
              {cab.map((c) => (
                <th
                  key={c.t}
                  scope="col"
                  className={`border-b border-obra-borda bg-obra-bege px-2 py-2 font-extrabold ${c.c}`}
                >
                  {c.t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((n) => {
              const etapa = ehEtapa(n);
              const sel = marcados ? marcados.has(n.item.id) : selecionado === n.item.id;
              const fundo = sel ? "bg-obra-bege" : etapa ? "bg-obra-fundo" : "bg-obra-card";
              return (
                <tr
                  key={n.item.id}
                  onClick={() => onSelecionar(marcados || !sel ? n.item.id : null)}
                  aria-selected={sel}
                  className={`cursor-pointer ${etapa ? "font-extrabold" : ""}`}
                >
                  <td className={`${td} ${fixa} z-10 ${fundo}`}>
                    <span
                      className="flex items-start gap-1"
                      style={{ paddingLeft: (n.nivel - 1) * 12 }}
                    >
                      {marcados && (
                        <input
                          type="checkbox"
                          readOnly
                          tabIndex={-1}
                          checked={sel}
                          className="mt-1 h-4 w-4 shrink-0"
                          aria-label={`Marcar ${n.numero}`}
                        />
                      )}
                      {etapa ? (
                        <button
                          type="button"
                          className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                          aria-label={
                            recolhidas.has(n.item.id)
                              ? `Expandir ${n.numero}`
                              : `Recolher ${n.numero}`
                          }
                          aria-expanded={!recolhidas.has(n.item.id)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAlternar(n.item.id);
                          }}
                        >
                          {recolhidas.has(n.item.id) ? (
                            <ChevronRight className="h-4 w-4" aria-hidden />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden />
                          )}
                        </button>
                      ) : (
                        <span className="w-2 shrink-0" />
                      )}
                      <span className="w-12 shrink-0 tabular-nums">{n.numero}</span>
                      {celulas ? (
                        <CampoCelula
                          campo="descricao"
                          valor={n.item.descricao}
                          rotulo={`Descrição de ${n.numero}`}
                          alterado={mudou(n.item.id, "descricao")}
                          onSalvar={(v) => onEditar(n.item.id, { descricao: String(v) })}
                          className={`min-w-0 flex-1 text-left ${etapa ? "font-extrabold" : ""}`}
                        />
                      ) : (
                        <span className="min-w-0">{n.item.descricao}</span>
                      )}
                    </span>
                  </td>
                  <td className={`${td} ${fundo} font-mono text-xs ${celulas ? "px-1 py-1" : ""}`}>
                    {etapa ? (
                      ""
                    ) : celulas ? (
                      <CampoCelula
                        campo="codigo"
                        valor={n.item.codigo}
                        rotulo={`Código do item ${n.numero}`}
                        alterado={mudou(n.item.id, "codigo")}
                        onSalvar={(v) => onEditar(n.item.id, { codigo: String(v) })}
                        className="text-left font-mono text-xs"
                      />
                    ) : (
                      n.item.codigo
                    )}
                  </td>
                  <td className={`${td} ${fundo} text-xs ${celulas ? "px-1 py-1" : ""}`}>
                    {etapa ? (
                      ""
                    ) : celulas ? (
                      <select
                        className={`h-9 w-full rounded-lg border bg-obra-card px-1 text-xs ${mudou(n.item.id, "fonte") ? "border-obra-laranja bg-obra-bege" : "border-obra-borda-campo"}`}
                        aria-label={`Fonte do item ${n.numero}`}
                        value={n.item.fonte}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onEditar(n.item.id, { fonte: e.target.value as Fonte })}
                      >
                        <option value="SINAPI">SINAPI</option>
                        <option value="PROPRIO">Próprio</option>
                        <option value="COTACAO">Cotação</option>
                      </select>
                    ) : (
                      ROTULO_FONTE[n.item.fonte as Fonte]
                    )}
                  </td>
                  <td className={`${td} ${fundo} ${celulas ? "px-1 py-1" : ""}`}>
                    {etapa ? (
                      ""
                    ) : celulas ? (
                      <CampoCelula
                        campo="unidade"
                        valor={n.item.unidade}
                        rotulo={`Unidade do item ${n.numero}`}
                        alterado={mudou(n.item.id, "unidade")}
                        onSalvar={(v) => onEditar(n.item.id, { unidade: String(v) })}
                        className="text-left"
                      />
                    ) : (
                      n.item.unidade
                    )}
                  </td>
                  <td className={`${td} ${fundo} px-1 py-1 text-right`}>
                    {etapa ? (
                      ""
                    ) : celulas ? (
                      <CampoCelula
                        campo="quantidade"
                        valor={Number(n.item.quantidade)}
                        rotulo={`Quantidade do item ${n.numero}`}
                        alterado={mudou(n.item.id, "quantidade")}
                        onSalvar={(v) => onEditar(n.item.id, { quantidade: Number(v) })}
                      />
                    ) : (
                      <span className="tabular-nums">
                        {quantidade(Number(n.item.quantidade), 4)}
                      </span>
                    )}
                  </td>
                  {ver("custoUnit") && (
                    <td
                      className={`${td} ${fundo} text-right tabular-nums ${celulas ? "px-1 py-1" : ""}`}
                    >
                      {etapa ? (
                        ""
                      ) : celulas ? (
                        <CampoCelula
                          campo="custo_unitario"
                          valor={Number(n.item.custo_unitario)}
                          rotulo={`Custo unitário do item ${n.numero}`}
                          alterado={mudou(n.item.id, "custo_unitario")}
                          onSalvar={(v) => onEditar(n.item.id, { custo_unitario: Number(v) })}
                        />
                      ) : (
                        valor2(n.custoUnitario)
                      )}
                    </td>
                  )}
                  <td className={`${td} ${fundo} text-right tabular-nums`}>
                    {valor2(n.custoTotal)}
                  </td>
                  {ver("precoUnit") && (
                    <td className={`${td} ${fundo} text-right tabular-nums`}>
                      {etapa ? "" : valor2(n.precoUnitario)}
                    </td>
                  )}
                  <td className={`${td} ${fundo} text-right tabular-nums`}>
                    {valor2(n.precoTotal)}
                  </td>
                  {ver("percentual") && (
                    <td className={`${td} ${fundo} text-right tabular-nums`}>
                      {percentual(n.percentual, 1)}
                    </td>
                  )}
                  {ver("atividade") && (
                    <td className={`${td} ${fundo} text-xs font-normal`}>
                      {nomeAtividade(n.item.codigo_sequencia)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-20 text-white">
            <tr className="font-extrabold">
              <td className={`${fixa} z-30 border-r-obra-grafite bg-obra-grafite px-2 py-2`}>
                Total geral{filtrando ? " (orçamento inteiro)" : ""}
              </td>
              {cab.map((c) => (
                <td key={c.t} className="bg-obra-grafite px-2 py-2 text-right tabular-nums">
                  {rodape(c.t)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function ListaCelular({
  raiz,
  totais,
  recolhidas,
  onAlternar,
  selecionado,
  marcados,
  editavel,
  onSelecionar,
  onEditar,
  pendentes,
  mostrarTodas,
  onTodas,
}: {
  raiz: No[];
  totais: Totais;
  recolhidas: Set<string>;
  onAlternar: (id: string) => void;
  selecionado: string | null;
  marcados?: ReadonlySet<string> | undefined;
  editavel: boolean;
  onSelecionar: (id: string | null) => void;
  onEditar: (id: string, campos: Alteracao) => void;
  pendentes?: Pendentes | undefined;
  mostrarTodas: boolean;
  onTodas: (abrir: boolean) => void;
}) {
  const desenhar = (nos: No[]): ReactNode =>
    nos.map((n) => {
      if (ehEtapa(n)) {
        const aberta = !recolhidas.has(n.item.id);
        return (
          <li key={n.item.id} className={n.nivel > 1 ? "border-l-2 border-obra-borda pl-2" : ""}>
            <div className="flex items-stretch gap-1">
              <button
                type="button"
                aria-expanded={aberta}
                onClick={() => onAlternar(n.item.id)}
                className={`flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 py-2 text-left ${n.nivel === 1 ? "obra-card" : "bg-obra-fundo"} ${(marcados ? marcados.has(n.item.id) : selecionado === n.item.id) ? "ring-2 ring-obra-laranja" : ""}`}
              >
                {aberta ? (
                  <ChevronDown className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                ) : (
                  <ChevronRight className="h-5 w-5 shrink-0 text-obra-suave" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-obra-suave">
                    {n.numero} · {percentual(n.percentual, 1)} do total
                  </span>
                  <span className="block font-extrabold text-obra-grafite">{n.item.descricao}</span>
                </span>
                <span className="shrink-0 text-right font-extrabold text-obra-grafite tabular-nums">
                  {reais(n.precoTotal)}
                </span>
              </button>
              {(editavel || marcados) && (
                <button
                  type="button"
                  onClick={() => onSelecionar(n.item.id)}
                  aria-pressed={marcados ? marcados.has(n.item.id) : selecionado === n.item.id}
                  aria-label={
                    marcados ? `Marcar a etapa ${n.numero}` : `Editar a etapa ${n.numero}`
                  }
                  className="flex w-11 shrink-0 items-center justify-center rounded-2xl bg-obra-card text-obra-grafite"
                >
                  {marcados ? (
                    <input
                      type="checkbox"
                      readOnly
                      tabIndex={-1}
                      checked={marcados.has(n.item.id)}
                      className="h-5 w-5"
                      aria-hidden
                    />
                  ) : (
                    <Pencil className="h-5 w-5" aria-hidden />
                  )}
                </button>
              )}
            </div>
            {aberta && <ul className="mt-2 space-y-2">{desenhar(n.filhos)}</ul>}
          </li>
        );
      }
      const sel = marcados ? marcados.has(n.item.id) : selecionado === n.item.id;
      const celulas = editavel && !marcados;
      const alt = pendentes?.get(n.item.id);
      return (
        <li
          key={n.item.id}
          className={celulas ? `obra-card p-0 ${alt ? "ring-2 ring-obra-laranja/60" : ""}` : ""}
        >
          <button
            type="button"
            aria-pressed={sel}
            onClick={() => onSelecionar(marcados || !sel ? n.item.id : null)}
            className={`${celulas ? "rounded-2xl" : "obra-card"} block w-full space-y-1.5 p-3 text-left ${sel ? "ring-2 ring-obra-laranja" : ""}`}
          >
            <span className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-obra-suave">
                {marcados && (
                  <input
                    type="checkbox"
                    readOnly
                    tabIndex={-1}
                    checked={sel}
                    className="mr-2 h-5 w-5 align-middle"
                    aria-hidden
                  />
                )}
                {n.numero}
                {n.item.codigo && <span className="ml-1.5 font-mono">{n.item.codigo}</span>}
              </span>
              <span className="rounded-full bg-obra-bege px-2 py-0.5 font-extrabold text-obra-laranja-texto">
                {ROTULO_FONTE[n.item.fonte as Fonte]}
              </span>
            </span>
            <span className="block text-sm font-bold text-obra-grafite">{n.item.descricao}</span>
            <span className="flex items-end justify-between gap-2">
              <span className="text-xs text-obra-suave">
                {quantidade(Number(n.item.quantidade), 4)} {n.item.unidade} ×{" "}
                {reais(n.custoUnitario)}
              </span>
              <span className="text-right">
                <span className="block text-base font-extrabold text-obra-grafite tabular-nums">
                  {reais(n.precoTotal)}
                </span>
                <span className="block text-[11px] text-obra-suave">
                  custo {reais(n.custoTotal)}
                </span>
              </span>
            </span>
          </button>
          {celulas && (
            <div className="grid grid-cols-2 gap-2 border-t border-obra-borda px-3 pt-2 pb-3">
              <label className="block text-xs font-bold text-obra-suave">
                Qtd. ({n.item.unidade || "un"})
                <CampoCelula
                  campo="quantidade"
                  valor={Number(n.item.quantidade)}
                  rotulo={`Quantidade do item ${n.numero}`}
                  alterado={alt?.quantidade !== undefined}
                  onSalvar={(v) => onEditar(n.item.id, { quantidade: Number(v) })}
                  className="mt-1 h-11 text-base font-normal text-obra-grafite"
                />
              </label>
              <label className="block text-xs font-bold text-obra-suave">
                Custo unit. (R$)
                <CampoCelula
                  campo="custo_unitario"
                  valor={Number(n.item.custo_unitario)}
                  rotulo={`Custo unitário do item ${n.numero}`}
                  alterado={alt?.custo_unitario !== undefined}
                  onSalvar={(v) => onEditar(n.item.id, { custo_unitario: Number(v) })}
                  className="mt-1 h-11 text-base font-normal text-obra-grafite"
                />
              </label>
            </div>
          )}
        </li>
      );
    });

  return (
    <div className="space-y-2 md:hidden">
      <div className="obra-card flex items-center justify-between gap-2 p-3">
        <span className="text-xs font-bold text-obra-suave">Total com BDI</span>
        <span className="text-xl font-extrabold text-obra-grafite tabular-nums">
          {reais(totais.preco)}
        </span>
      </div>
      {mostrarTodas && (
        <div className="flex justify-end gap-3 text-sm">
          <button type="button" className="obra-link min-h-11 px-1" onClick={() => onTodas(true)}>
            Expandir tudo
          </button>
          <button type="button" className="obra-link min-h-11 px-1" onClick={() => onTodas(false)}>
            Recolher tudo
          </button>
        </div>
      )}
      <ul className="space-y-2">{desenhar(raiz)}</ul>
    </div>
  );
}

// Célula editada na própria linha: confirma ao sair do campo ou com Enter; Esc volta ao valor.
// Números aceitam 1.234,56 ou 1234.56 (quantidade até 7 casas; custo arredondado a centavos).
function CampoCelula({
  campo,
  valor,
  rotulo,
  alterado,
  onSalvar,
  className = "",
}: {
  campo: CampoEditavel;
  valor: string | number;
  rotulo: string;
  alterado?: boolean;
  onSalvar: (v: string | number) => void;
  className?: string;
}) {
  const numerico = campo === "quantidade" || campo === "custo_unitario";
  const formatar = (v: string | number) =>
    !numerico
      ? String(v)
      : campo === "quantidade"
        ? quantidade(Number(v)).replace(/\./g, "")
        : valor2(Number(v)).replace(/\./g, "");
  const [texto, setTexto] = useState(formatar(valor));
  const [erro, setErro] = useState("");
  useEffect(() => setTexto(formatar(valor)), [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = () => {
    const r = lerCampo(campo, texto);
    if (!r.ok) return setErro(r.erro);
    setErro("");
    if (numerico ? Number(r.valor) !== Number(valor) : r.valor !== valor) onSalvar(r.valor);
    else setTexto(formatar(valor));
  };
  return (
    <input
      className={`${/(^| )h-\d/.test(className) ? "" : "h-9 text-sm"} w-full rounded-lg border px-2 ${numerico ? "min-w-20 text-right tabular-nums" : ""} ${erro ? "border-obra-nc bg-obra-card" : alterado ? "border-obra-laranja bg-obra-bege" : "border-obra-borda-campo bg-obra-card"} ${className}`}
      inputMode={numerico ? "decimal" : undefined}
      aria-label={rotulo}
      aria-invalid={!!erro || undefined}
      title={erro || (alterado ? "Alterado — falta salvar a planilha" : undefined)}
      value={texto}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setTexto(formatar(valor));
          setErro("");
        }
      }}
    />
  );
}
