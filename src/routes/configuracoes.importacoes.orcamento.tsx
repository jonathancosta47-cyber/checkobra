import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Download, FileUp } from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import {
  decodificarTexto,
  lerCsv,
  lerNumero,
  tipoDoArquivo,
  type Celula,
} from "@/lib/importar-cronograma";
import {
  CAMPOS_ORC,
  casarComSinapi,
  conferirTotal,
  custoFinal,
  encontrarCabecalhoOrc,
  faltandoOrc,
  lerLinhasOrc,
  montarItens,
  MODELO_ORCAMENTO_CSV,
  resumoImportacao,
  sugerirMapaOrc,
  type LinhaPreviaOrc,
  type MapaOrc,
} from "@/lib/importar-orcamento";
import { baseSinapiDosCodigos, criarItens, criarOrcamento } from "@/lib/orcamento-store";
import { registrarImportacao } from "@/lib/importacao-store";
import { listarReferencias, type Referencia } from "@/lib/sinapi-store";
import { rotuloReferencia } from "@/lib/sinapi";
import { baixarArquivo } from "@/lib/pdf";
import { quantidade, reais } from "@/lib/moeda";

export const Route = createFileRoute("/configuracoes/importacoes/orcamento")({
  head: () => ({ meta: [{ title: "Importar planilha orçamentária — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoGerencia>
          <Importador />
        </SoGerencia>
      </div>
    </Pagina>
  );
}

type Etapa = "arquivo" | "colunas" | "previa" | "resultado";
interface Aba {
  nome: string;
  dados: Celula[][];
}
const POR_PAGINA = 40;
const respirar = () => new Promise<void>((r) => setTimeout(r, 0));

function Importador() {
  const { lista, atual } = useEmpreendimentos();
  const empreendimentos = lista ?? [];
  const [empId, setEmpId] = useState(atual?.id ?? "");
  const [nome, setNome] = useState("");
  const [bdi, setBdi] = useState("25");
  const [refs, setRefs] = useState<Referencia[]>([]);
  const [refId, setRefId] = useState("");
  const [arquivo, setArquivo] = useState<{
    nome: string;
    formato: "xlsx" | "csv";
    abas: Aba[];
  } | null>(null);
  const [abaIdx, setAbaIdx] = useState(0);
  const [cabecalho, setCabecalho] = useState(-1);
  const [mapa, setMapa] = useState<MapaOrc | null>(null);
  const [etapa, setEtapa] = useState<Etapa>("arquivo");
  const [linhas, setLinhas] = useState<LinhaPreviaOrc[] | null>(null);
  const [usar, setUsar] = useState<Record<number, boolean>>({}); // linha → usar SINAPI
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<{ id: string; itens: number; comErro: number } | null>(
    null,
  );

  useEffect(() => {
    listarReferencias()
      .then((l) => {
        setRefs(l);
        setRefId((r) => r || l[0]?.id || "");
      })
      .catch(() => setRefs([]));
  }, []);

  const aba = arquivo?.abas[abaIdx];
  const bdiNum = (() => {
    const n = lerNumero(bdi);
    return n === null || Number.isNaN(n) ? 0 : n;
  })();

  const escolherAba = (i: number, abas = arquivo?.abas) => {
    setAbaIdx(i);
    const dados = abas?.[i]?.dados ?? [];
    const h = encontrarCabecalhoOrc(dados);
    setCabecalho(h);
    setMapa(sugerirMapaOrc((dados[Math.max(0, h)] ?? []).map((c) => String(c ?? ""))));
  };

  const escolherArquivo = async (f: File | undefined) => {
    if (!f) return;
    setErro("");
    const tipo = tipoDoArquivo(f.name);
    if (tipo !== "xlsx" && tipo !== "csv") return setErro("Escolha um arquivo .xlsx ou .csv.");
    setOcupado("Lendo o arquivo…");
    await respirar();
    try {
      let abas: Aba[];
      if (tipo === "xlsx") {
        const { default: lerXlsx } = await import("read-excel-file/browser");
        abas = (await lerXlsx(f)).map((s) => ({ nome: s.sheet, dados: s.data as Celula[][] }));
      } else {
        const t = lerCsv(decodificarTexto(new Uint8Array(await f.arrayBuffer())));
        abas = [{ nome: f.name, dados: [t.cabecalho, ...t.linhas] }];
      }
      setArquivo({ nome: f.name, formato: tipo, abas });
      if (!nome) setNome(f.name.replace(/\.(xlsx|csv)$/i, ""));
      // a aba com cabeçalho reconhecido primeiro
      const i = Math.max(
        0,
        abas.findIndex((a) => encontrarCabecalhoOrc(a.dados) >= 0),
      );
      escolherAba(i, abas);
    } catch {
      setArquivo(null);
      setErro("Não foi possível ler o arquivo. Confira se ele não está aberto em outro programa.");
    } finally {
      setOcupado("");
    }
  };

  const montarPrevia = async () => {
    if (!aba || !mapa || cabecalho < 0) return;
    setOcupado("Lendo as linhas e buscando no SINAPI…");
    setErro("");
    await respirar();
    try {
      const lida = lerLinhasOrc(aba.dados, cabecalho, mapa);
      const codigos = lida.linhas
        .filter((l) => l.fonte === "SINAPI" && l.codigo)
        .map((l) => l.codigo);
      const base = refId && codigos.length ? await baseSinapiDosCodigos(refId, codigos) : new Map();
      const casadas = casarComSinapi(lida.linhas, base);
      if (!refId)
        for (const l of casadas)
          if (l.fonte === "SINAPI")
            l.avisos.push("Sem referência SINAPI escolhida: o custo da planilha é mantido");
      setLinhas(casadas);
      setUsar({});
      setEtapa("previa");
    } catch {
      setErro("Não foi possível montar a prévia. Verifique a internet.");
    } finally {
      setOcupado("");
    }
  };

  const lida = useMemo(
    () => (aba && mapa && cabecalho >= 0 ? lerLinhasOrc(aba.dados, cabecalho, mapa) : null),
    [aba, mapa, cabecalho],
  );
  const itensNovos = useMemo(() => {
    if (!linhas) return [];
    let k = 0;
    return montarItens(linhas, {
      usarSinapi: (l) => usar[l.linha] ?? false,
      bdi: bdiNum,
      novoId: () => `tmp-${++k}`,
    });
  }, [linhas, usar, bdiNum]);
  const conferencia = lida && linhas ? conferirTotal(lida, itensNovos, bdiNum) : null;
  const resumo = linhas ? resumoImportacao(linhas) : null;

  const importar = async () => {
    if (!linhas || !empId || !arquivo) return;
    setOcupado("Criando o orçamento…");
    setErro("");
    try {
      const orc = await criarOrcamento({
        empreendimentoId: empId,
        nome: nome.trim() || arquivo.nome,
        referenciaId: refId || null,
        bdi: bdiNum,
      });
      const itens = montarItens(linhas, {
        usarSinapi: (l) => usar[l.linha] ?? false,
        bdi: bdiNum,
        novoId: () => crypto.randomUUID(),
      });
      setOcupado(`Gravando ${itens.length} linhas…`);
      await criarItens(orc.id, itens);
      // registro no Histórico de importações (sem ele a importação continua valendo)
      await registrarImportacao({
        tipo: "orcamento",
        arquivo: arquivo.nome,
        formato: arquivo.formato,
        totais: { linhas: itens.length, "com erro": linhas.filter((l) => l.erros.length).length },
        empreendimentoId: empId,
        orcamentoId: orc.id,
      }).catch(() => undefined);
      setResultado({
        id: orc.id,
        itens: itens.length,
        comErro: linhas.filter((l) => l.erros.length).length,
      });
      setEtapa("resultado");
    } catch (e) {
      setErro(
        e instanceof Error && /duplicate|unique/i.test(e.message)
          ? "Já existe um orçamento com esse nome neste empreendimento. Troque o nome."
          : "Não foi possível importar. Verifique a internet e tente de novo.",
      );
    } finally {
      setOcupado("");
    }
  };

  return (
    <div className="space-y-4">
      {ocupado && (
        <p role="status" className="obra-aviso">
          {ocupado}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      {etapa === "arquivo" && (
        <section className="obra-card space-y-3 p-4">
          <label className="block">
            <span className="obra-label">Empreendimento</span>
            <select
              className="field w-full"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
            >
              <option value="">Escolha o empreendimento</option>
              {empreendimentos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="obra-label">Nome do orçamento</span>
            <input
              className="obra-input"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Orçamento executivo"
            />
          </label>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <label className="block">
              <span className="obra-label">Referência SINAPI</span>
              <select
                className="field w-full"
                value={refId}
                onChange={(e) => setRefId(e.target.value)}
              >
                <option value="">Sem referência</option>
                {refs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {rotuloReferencia(r)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="obra-label">BDI (%)</span>
              <input
                className="obra-input"
                inputMode="decimal"
                value={bdi}
                onChange={(e) => setBdi(e.target.value)}
              />
            </label>
          </div>
          <label
            className={`obra-btn-claro w-full cursor-pointer ${!empId || ocupado ? "pointer-events-none opacity-60" : ""}`}
          >
            <FileUp className="h-5 w-5" aria-hidden />{" "}
            {arquivo ? arquivo.nome : "Escolher planilha (.xlsx ou .csv)"}
            <input
              type="file"
              accept=".xlsx,.csv,.txt"
              className="sr-only"
              disabled={!empId || !!ocupado}
              onChange={(e) => {
                void escolherArquivo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {arquivo && arquivo.abas.length > 1 && (
            <label className="block">
              <span className="obra-label">Aba</span>
              <select
                className="field w-full"
                value={abaIdx}
                onChange={(e) => escolherAba(Number(e.target.value))}
              >
                {arquivo.abas.map((a, i) => (
                  <option key={a.nome} value={i}>
                    {a.nome}
                    {encontrarCabecalhoOrc(a.dados) >= 0 ? "" : " (sem cabeçalho reconhecido)"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() =>
                baixarArquivo(
                  new Blob([String.fromCharCode(0xfeff) + MODELO_ORCAMENTO_CSV], {
                    type: "text/csv;charset=utf-8",
                  }),
                  "modelo-orcamento-checkobra.csv",
                )
              }
            >
              <Download className="h-5 w-5" aria-hidden /> Baixar modelo
            </button>
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!arquivo || !empId}
              onClick={() => setEtapa("colunas")}
            >
              Continuar
            </button>
          </div>
        </section>
      )}

      {etapa === "colunas" && aba && mapa && (
        <section className="obra-card space-y-3 p-4">
          <p className="text-sm text-obra-suave">
            {cabecalho >= 0 ? (
              <>
                Cabeçalho encontrado na linha <strong>{cabecalho + 1}</strong> da aba “{aba.nome}”.
                Confira as colunas:
              </>
            ) : (
              "Não achei a linha de cabeçalho. Informe em qual linha ela está."
            )}
          </p>
          <label className="block w-40">
            <span className="obra-label">Linha do cabeçalho</span>
            <input
              className="obra-input"
              inputMode="numeric"
              value={cabecalho >= 0 ? cabecalho + 1 : ""}
              onChange={(e) => {
                const n = Number(e.target.value) - 1;
                if (!Number.isFinite(n) || n < 0) return setCabecalho(-1);
                setCabecalho(n);
                setMapa(sugerirMapaOrc((aba.dados[n] ?? []).map((c) => String(c ?? ""))));
              }}
            />
          </label>
          {cabecalho >= 0 &&
            CAMPOS_ORC.map((c) => (
              <label key={c.campo} className="block">
                <span className="obra-label">
                  {c.rotulo}
                  {c.obrigatorio && " *"}
                </span>
                <select
                  className="field w-full"
                  value={mapa[c.campo] ?? ""}
                  onChange={(e) =>
                    setMapa({
                      ...mapa,
                      [c.campo]: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="">— não usar —</option>
                  {(aba.dados[cabecalho] ?? []).map((h, i) => (
                    <option key={i} value={i}>
                      {String(h ?? "") || `Coluna ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          {faltandoOrc(mapa).length > 0 && (
            <p role="alert" className="obra-alerta-erro">
              Escolha a coluna de: {faltandoOrc(mapa).join(", ")}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() => setEtapa("arquivo")}
            >
              Voltar
            </button>
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={cabecalho < 0 || faltandoOrc(mapa).length > 0 || !!ocupado}
              onClick={() => void montarPrevia()}
            >
              Continuar
            </button>
          </div>
        </section>
      )}

      {etapa === "previa" && linhas && resumo && (
        <>
          <section className="obra-card grid grid-cols-3 gap-2 p-4 text-center">
            <Contador valor={resumo.etapas} rotulo="etapas" />
            <Contador valor={resumo.itens} rotulo="itens" tom="ok" />
            <Contador
              valor={resumo.comErro}
              rotulo="com erro"
              tom={resumo.comErro ? "nc" : undefined}
            />
          </section>

          {conferencia && (
            <section className="obra-card space-y-1 p-4 text-sm" aria-label="Conferência do total">
              <h2 className="font-extrabold text-obra-grafite">Conferência do total</h2>
              <p>
                Calculado (com BDI {bdi}%): <strong>{reais(conferencia.calculado)}</strong> · custo{" "}
                {reais(conferencia.custo)}
              </p>
              <p>
                Total da planilha:{" "}
                {conferencia.planilha === null ? (
                  "não encontrado"
                ) : (
                  <strong>{reais(conferencia.planilha)}</strong>
                )}
              </p>
              {conferencia.diferenca !== null && (
                <p
                  className={`font-extrabold ${Math.abs(conferencia.diferenca) < 0.01 ? "text-obra-ok" : "text-obra-nc"}`}
                >
                  {Math.abs(conferencia.diferenca) < 0.01
                    ? "Os totais batem."
                    : `Diferença de ${reais(conferencia.diferenca)} (calculado − planilha). Confira o BDI, as linhas com erro e as escolhas de custo abaixo.`}
                </p>
              )}
            </section>
          )}

          {resumo.divergentes > 0 && (
            <section className="obra-card space-y-3 p-4" aria-label="Custos diferentes do SINAPI">
              <h2 className="font-extrabold text-obra-grafite">
                {resumo.divergentes}{" "}
                {resumo.divergentes === 1 ? "custo diferente" : "custos diferentes"} do SINAPI
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  onClick={() =>
                    setUsar(
                      Object.fromEntries(
                        linhas.filter((l) => l.divergente).map((l) => [l.linha, false]),
                      ),
                    )
                  }
                >
                  Manter a planilha em todos
                </button>
                <button
                  type="button"
                  className="obra-btn-claro text-sm"
                  onClick={() =>
                    setUsar(
                      Object.fromEntries(
                        linhas.filter((l) => l.divergente).map((l) => [l.linha, true]),
                      ),
                    )
                  }
                >
                  Usar o SINAPI em todos
                </button>
              </div>
              <ul className="max-h-80 divide-y divide-obra-borda overflow-y-auto">
                {linhas
                  .filter((l) => l.divergente && !l.erros.length)
                  .map((l) => (
                    <li key={l.linha} className="space-y-1 py-2 text-sm">
                      <p className="font-bold text-obra-grafite">
                        {l.numero} · {l.codigo} — {l.descricao}
                      </p>
                      <Pilulas
                        label={`Custo da linha ${l.linha}`}
                        opcoes={[
                          { v: "planilha" as const, l: `Planilha ${reais(l.custo)}` },
                          { v: "sinapi" as const, l: `SINAPI ${reais(l.sinapi?.custo ?? null)}` },
                        ]}
                        valor={usar[l.linha] ? "sinapi" : "planilha"}
                        onChange={(v) => setUsar((u) => ({ ...u, [l.linha]: v === "sinapi" }))}
                      />
                    </li>
                  ))}
              </ul>
            </section>
          )}

          <PreviaLinhas linhas={linhas} usar={usar} bdi={bdiNum} />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() => setEtapa("colunas")}
            >
              Voltar
            </button>
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!itensNovos.length || !!ocupado}
              onClick={() => void importar()}
            >
              Importar como orçamento novo
            </button>
          </div>
        </>
      )}

      {etapa === "resultado" && resultado && (
        <section className="obra-card space-y-3 p-5 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-obra-ok-fundo">
            <Check className="h-7 w-7 text-obra-ok" aria-hidden />
          </span>
          <p className="text-lg font-extrabold text-obra-grafite">Orçamento importado (rascunho)</p>
          <p className="text-sm text-obra-suave">
            {resultado.itens} linhas importadas
            {resultado.comErro ? ` · ${resultado.comErro} com erro ficaram de fora` : ""}.
          </p>
          <Link to="/orcamento/$id" params={{ id: resultado.id }} className="obra-btn w-full">
            Abrir o orçamento
          </Link>
        </section>
      )}
    </div>
  );
}

function Contador({
  valor,
  rotulo,
  tom,
}: {
  valor: number;
  rotulo: string;
  tom?: "ok" | "nc" | undefined;
}) {
  return (
    <div>
      <p
        className={`text-2xl font-extrabold ${tom === "ok" ? "text-obra-ok" : tom === "nc" ? "text-obra-nc" : "text-obra-grafite"}`}
      >
        {valor}
      </p>
      <p className="text-xs font-bold text-obra-suave">{rotulo}</p>
    </div>
  );
}

function PreviaLinhas({
  linhas,
  usar,
  bdi,
}: {
  linhas: LinhaPreviaOrc[];
  usar: Record<number, boolean>;
  bdi: number;
}) {
  const [filtro, setFiltro] = useState<"todas" | "erro" | "aviso">("todas");
  const [pagina, setPagina] = useState(0);
  const lista = linhas.filter((l) =>
    filtro === "todas" ? true : filtro === "erro" ? l.erros.length > 0 : l.avisos.length > 0,
  );
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Prévia das linhas">
      <Pilulas
        label="Filtrar linhas"
        opcoes={[
          { v: "todas" as const, l: "Todas" },
          { v: "erro" as const, l: "Com erro" },
          { v: "aviso" as const, l: "Com aviso" },
        ]}
        valor={filtro}
        onChange={(v) => {
          setFiltro(v);
          setPagina(0);
        }}
      />
      <ul className="divide-y divide-obra-borda">
        {lista.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA).map((l) => (
          <li
            key={l.linha}
            className="space-y-0.5 py-2 text-sm"
            style={{ paddingLeft: Math.min(4, (l.numero?.split(".").length ?? 1) - 1) * 12 }}
          >
            <p className="flex items-start justify-between gap-2">
              <span
                className={
                  l.tipo === "etapa" ? "font-extrabold text-obra-grafite" : "text-obra-grafite"
                }
              >
                {l.numero ?? "—"} {l.descricao || "(sem descrição)"}
              </span>
              <span className="shrink-0 text-xs text-obra-suave">linha {l.linha}</span>
            </p>
            {l.tipo === "item" && (
              <p className="text-xs text-obra-suave">
                <Etiqueta tom={l.fonte === "SINAPI" ? "andamento" : "aberta"}>{l.fonte}</Etiqueta>{" "}
                {l.codigo} · {l.quantidade === null ? "—" : quantidade(l.quantidade, 4)} {l.unidade}{" "}
                × {reais(custoFinal(l, usar[l.linha] ?? false, bdi))}
              </p>
            )}
            {l.erros.length > 0 && (
              <p className="flex items-start gap-1 font-bold text-obra-nc">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{" "}
                {l.erros.join(" · ")} — não entra
              </p>
            )}
            {l.avisos.map((a) => (
              <p key={a} className="text-xs font-bold text-obra-laranja-texto">
                {a}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {paginas > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={pag === 0}
            onClick={() => setPagina(pag - 1)}
          >
            Anterior
          </button>
          <span className="text-sm text-obra-suave">
            Página {pag + 1} de {paginas}
          </span>
          <button
            type="button"
            className="obra-btn-claro text-sm"
            disabled={pag >= paginas - 1}
            onClick={() => setPagina(pag + 1)}
          >
            Próxima
          </button>
        </div>
      )}
    </section>
  );
}
