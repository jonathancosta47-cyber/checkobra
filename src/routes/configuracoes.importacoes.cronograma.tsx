import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Download, FileUp, Link2, Undo2 } from "lucide-react";
import { Etiqueta, Pagina, Pilulas } from "@/components/modulos";
import { SoGerencia } from "@/components/AcessoConfig";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { caminhoDoLocal, filhosDe, nomeDoCaminho, type Local } from "@/lib/empreendimentos";
import { listarLocais } from "@/lib/empreendimentos-store";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { ATIVIDADES, FRENTES, atividade } from "@/lib/sequenciamento";
import { dataBr, hojeLocal, menor } from "@/lib/last-planner";
import { baixarArquivo } from "@/lib/pdf";
import {
  apagarCronogramaAntigo,
  desfazerImportacao,
  importarTarefas,
  previaCronogramaAntigo,
} from "@/lib/importacao-store";
import type { CronogramaAntigo } from "@/lib/vinculo-cronograma";
import { caminhos, listarRegras, revincular } from "@/lib/vinculo-store";
import { extrairChaves, regrasDe } from "@/lib/vinculo-cronograma";
import {
  CAMPOS,
  decodificarTexto,
  faltaObrigatoria,
  lerCsv,
  lerMsProject,
  resumosParaGravar,
  type ResumoMsp,
  linhasDaTabela,
  MODELO_CSV,
  montarPrevia,
  normalizar,
  resumoPrevia,
  sugerirMapa,
  tabelaDaPlanilha,
  tipoDoArquivo,
  type Celula,
  type Formato,
  type LinhaLida,
  type LinhaPrevia,
  type Mapa,
  type Marcos,
  type Tabela,
} from "@/lib/importar-cronograma";

export const Route = createFileRoute("/configuracoes/importacoes/cronograma")({
  head: () => ({ meta: [{ title: "Importar cronograma — CheckObra" }] }),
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

type Etapa = "arquivo" | "colunas" | "locais" | "atividades" | "previa" | "resultado";
const ETAPAS: { v: Etapa; l: string }[] = [
  { v: "arquivo", l: "Arquivo" },
  { v: "colunas", l: "Colunas" },
  { v: "locais", l: "Locais" },
  { v: "atividades", l: "Atividades" },
  { v: "previa", l: "Prévia" },
];
const POR_PAGINA = 30;
const GERAL = "__geral__"; // "Empreendimento todo"
const AVULSA = "__avulsa__";

// deixa o navegador desenhar antes de um trabalho maior (ler arquivo, montar prévia)
const respirar = () => new Promise<void>((r) => setTimeout(r, 0));

// Locais na ordem da estrutura (torre › pavimento › unidade), com o caminho completo.
function opcoesDeLocais(locais: Local[]) {
  const lista: { id: string; rotulo: string }[] = [];
  const visitar = (pai: string | null) => {
    for (const l of filhosDe(locais, pai)) {
      lista.push({ id: l.id, rotulo: nomeDoCaminho(caminhoDoLocal(locais, l.id)) });
      visitar(l.id);
    }
  };
  visitar(null);
  return lista;
}

const chaveAtividade = (l: Pick<LinhaLida, "tarefa" | "agrupador">) =>
  `${normalizar(l.agrupador)}|${normalizar(l.tarefa)}`;

interface Arquivo {
  nome: string;
  formato: Formato;
  tabela: Tabela | null; // planilha
  xml: string | null;
}

function Importador() {
  const { lista, atual } = useEmpreendimentos();
  const empreendimentos = lista ?? [];
  const [empId, setEmpId] = useState(atual?.id ?? "");
  const [etapa, setEtapa] = useState<Etapa>("arquivo");
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [marcos, setMarcos] = useState<Marcos>("marco");
  const [manterEap, setManterEap] = useState(true);
  const [estrutura, setEstrutura] = useState<ResumoMsp[]>([]);
  const [mapa, setMapa] = useState<Mapa | null>(null);
  const [locais, setLocais] = useState<Local[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<{ id: string; nome: string }[]>([]);
  const [previa, setPrevia] = useState<LinhaPrevia[] | null>(null);
  const [locaisEscolhidos, setLocaisEscolhidos] = useState<Record<string, string>>({});
  const [atividadesEscolhidas, setAtividadesEscolhidas] = useState<Record<string, string>>({});
  const [modo, setModo] = useState<"adicionar" | "atualizar" | "substituir">("atualizar");
  const [antigo, setAntigo] = useState<CronogramaAntigo | null>(null);
  // ao escolher "Substituir", conta o que vai sair para o aviso
  useEffect(() => {
    if (modo !== "substituir" || !empId) return;
    setAntigo(null);
    previaCronogramaAntigo(empId)
      .then(setAntigo)
      .catch(() => setAntigo(null));
  }, [modo, empId]);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [resultado, setResultado] = useState<{
    importacaoId: string;
    importadas: number;
    comErro: number;
    erroEnvio: string | null;
    desfeita: boolean;
    atualizadas: number;
    porUid: number;
    porChave: number;
    foraDoCronograma: number;
    fundidas: number;
    semChave: number;
    apagadas: number | null; // "Substituir": tarefas do cronograma antigo que saíram
  } | null>(null);

  const emp = empreendimentos.find((e) => e.id === empId) ?? null;

  useEffect(() => {
    if (!empId) return;
    listarLocais([empId])
      .then(setLocais)
      .catch(() => setLocais([]));
  }, [empId]);
  useEffect(() => {
    listarEmpreiteiros()
      .then((l) => setEmpreiteiros(l.filter((e) => e.ativo)))
      .catch(() => setEmpreiteiros([]));
  }, []);

  const recomecar = () => {
    setArquivo(null);
    setMapa(null);
    setPrevia(null);
    setLocaisEscolhidos({});
    setAtividadesEscolhidas({});
    setResultado(null);
    setErro("");
    setAviso("");
    setEtapa("arquivo");
  };

  // 1. ler o arquivo
  const escolherArquivo = async (f: File | undefined) => {
    if (!f) return;
    setErro("");
    setAviso("");
    const tipo = tipoDoArquivo(f.name);
    if (tipo === "mpp") {
      setErro(
        'O arquivo .mpp do MS Project não pode ser lido no navegador. No Project, abra o cronograma e use Arquivo › Salvar como › tipo "Formato XML (*.xml)". Depois escolha aqui o arquivo .xml.',
      );
      return;
    }
    if (tipo === "desconhecido") {
      setErro("Escolha um arquivo .xml (MS Project), .csv ou .xlsx.");
      return;
    }
    setOcupado("Lendo o arquivo…");
    await respirar();
    try {
      if (tipo === "xlsx") {
        const { readSheet } = await import("read-excel-file/browser");
        const dados = (await readSheet(f)) as Celula[][];
        const tabela = tabelaDaPlanilha(dados);
        setArquivo({ nome: f.name, formato: "xlsx", tabela, xml: null });
        setMapa(sugerirMapa(tabela.cabecalho));
      } else {
        const texto = decodificarTexto(new Uint8Array(await f.arrayBuffer()));
        if (tipo === "xml") {
          lerMsProject(texto, marcos); // confere se é um XML do Project
          setArquivo({ nome: f.name, formato: "xml", tabela: null, xml: texto });
          setMapa(null);
        } else {
          const tabela = lerCsv(texto);
          setArquivo({ nome: f.name, formato: "csv", tabela, xml: null });
          setMapa(sugerirMapa(tabela.cabecalho));
        }
      }
    } catch (e) {
      setArquivo(null);
      setErro(
        e instanceof Error && /MS Project|XML/.test(e.message)
          ? e.message
          : "Não foi possível ler o arquivo. Confira se ele não está aberto em outro programa ou corrompido.",
      );
    } finally {
      setOcupado("");
    }
  };

  // linhas lidas (planilha mapeada ou XML) → prévia com locais, atividades e erros
  const montar = async () => {
    if (!arquivo) return;
    setOcupado("Preparando a prévia…");
    await respirar();
    try {
      let linhas: LinhaLida[];
      if (arquivo.xml) {
        const r = lerMsProject(arquivo.xml, marcos);
        linhas = r.linhas;
        setEstrutura(r.estrutura);
        if (r.marcos) {
          const pl = r.marcos > 1 ? "s" : "";
          const como =
            marcos === "ignorar"
              ? `ignorado${pl}`
              : marcos === "marco"
                ? `importado${pl} como marco${pl}`
                : `importado${pl} como tarefa de 1 dia`;
          setAviso(`${r.marcos} ${r.marcos === 1 ? "marco" : "marcos"} (duração zero) ${como}.`);
        }
      } else {
        linhas = linhasDaTabela(arquivo.tabela!, mapa!);
        setEstrutura([]);
      }
      if (!linhas.length) {
        setErro("O arquivo não tem tarefas para importar.");
        return;
      }
      const p = montarPrevia(linhas, locais, empreiteiros);
      setPrevia(p);
      setLocaisEscolhidos({});
      setAtividadesEscolhidas({});
      setEtapa(p.some((l) => l.local) ? "locais" : "atividades");
    } finally {
      setOcupado("");
    }
  };

  // prévia final, com as escolhas de local e atividade aplicadas
  const final = useMemo(() => {
    if (!previa) return [];
    return previa.map((l) => {
      const loc = locaisEscolhidos[normalizar(l.local)];
      const atv = atividadesEscolhidas[chaveAtividade(l)];
      return {
        ...l,
        localId: loc === undefined ? l.localId : loc === GERAL ? null : loc,
        localCasado: loc !== undefined || l.localCasado,
        codigoSequencia: atv === undefined ? l.codigoSequencia : atv === AVULSA ? "" : atv,
      };
    });
  }, [previa, locaisEscolhidos, atividadesEscolhidas]);
  const resumo = resumoPrevia(final);

  const importar = async () => {
    if (!emp || !arquivo) return;
    const validas = final.filter((l) => !l.erros.length);
    if (
      modo === "substituir" &&
      !window.confirm(
        `Apagar o cronograma atual de ${emp.nome} e importar este arquivo no lugar?${
          antigo
            ? `

Saem ${antigo.tarefas} tarefas e ${antigo.resumos} resumos${antigo.comAvanco ? `; ${antigo.comAvanco} têm avanços, que também serão apagados` : ""}.`
            : ""
        }

Tarefas criadas à mão ou pelo sequenciamento que não são do cronograma ficam. Não dá para desfazer.`,
      )
    )
      return;
    setErro("");
    try {
      const hoje = hojeLocal();
      let apagadas: number | null = null;
      if (modo === "substituir") {
        setOcupado("Apagando o cronograma antigo…");
        apagadas = (await apagarCronogramaAntigo(emp.id)).tarefas;
      }
      // chaves do vínculo (torre, pavimento, atividade): local → nome → EAP do arquivo
      const regras = regrasDe(await listarRegras(emp.id));
      const caminho = caminhos(locais);
      const resumoPorChave = new Map(estrutura.map((r) => [r.chave, r]));
      const ancestrais = (l: (typeof validas)[number]) => {
        const nomes: string[] = [];
        for (let c = l.paiChave ?? null; c && nomes.length < 8;) {
          const r = resumoPorChave.get(c);
          if (!r) break;
          nomes.push(r.nome);
          c = r.paiChave;
        }
        return nomes.length ? nomes : [l.pacote, l.agrupador].filter(Boolean);
      };
      setOcupado(`Gravando 0 de ${validas.length}…`);
      const r = await importarTarefas({
        empreendimentoId: emp.id,
        arquivo: arquivo.nome,
        formato: arquivo.formato,
        total: final.length,
        ...(manterEap && estrutura.length
          ? {
              resumos: resumosParaGravar(
                estrutura,
                validas.map((l) => ({
                  paiChave: l.paiChave,
                  inicio: l.inicio!,
                  termino: l.termino!,
                })),
              ),
            }
          : {}),
        modo: modo === "substituir" ? "adicionar" : modo,
        tarefas: validas.map((l) => {
          const executado = Math.max(0, Math.min(100, Math.round(l.executado ?? 0)));
          const ch = extrairChaves(
            {
              nome: l.tarefa,
              codigoSequencia: l.codigoSequencia,
              local: l.localId ? caminho(l.localId) : [],
              localTexto: l.local,
              ancestrais: ancestrais(l),
            },
            ATIVIDADES,
            regras,
          );
          return {
            torre: ch.torre,
            pavimento: ch.pavimento,
            atividade: ch.atividade,
            agrupador: l.agrupador,
            pacote: l.pacote,
            nome: l.tarefa,
            inicio: l.inicio!,
            termino: l.termino!,
            executado,
            concluidaEm: executado >= 100 ? menor(l.termino!, hoje) : null,
            peso: l.peso,
            localId: l.localId,
            localTexto: l.local,
            empreiteiroId: l.empreiteiroId,
            // atividade já vinculada à sequência nesta obra (regra lembrada) vira o código
            codigoSequencia: l.codigoSequencia || (atividade(ch.atividade) ? ch.atividade : ""),
            chave: l.chave,
            predecessoras: l.predecessoras,
            ...(manterEap ? { paiChave: l.paiChave, ordem: l.ordem } : {}),
            marco: !!l.marco,
          };
        }),
        aoAvancar: (n) => setOcupado(`Gravando ${n} de ${validas.length}…`),
      });
      // vínculo automático: funde tarefas do Prazo que repetem itens do cronograma
      setOcupado("Vinculando com as tarefas do Prazo…");
      const v = await revincular(emp.id, ATIVIDADES).catch(() => null);
      setResultado({
        importacaoId: r.importacaoId,
        importadas: r.importadas,
        comErro: final.length - r.importadas - r.atualizadas,
        erroEnvio: r.erro,
        desfeita: false,
        atualizadas: r.atualizadas,
        porUid: r.porUid,
        porChave: r.porChave,
        foraDoCronograma: r.foraDoCronograma,
        fundidas: v?.fundidas ?? 0,
        semChave: v?.semChave ?? 0,
        apagadas,
      });
      setEtapa("resultado");
    } catch {
      setErro("Não foi possível importar. Verifique a internet e tente de novo.");
    } finally {
      setOcupado("");
    }
  };

  const desfazer = async () => {
    if (!resultado) return;
    setOcupado("Desfazendo…");
    setErro("");
    try {
      await desfazerImportacao(resultado.importacaoId);
      setResultado({ ...resultado, desfeita: true });
    } catch {
      setErro("Não foi possível desfazer. Tente de novo.");
    } finally {
      setOcupado("");
    }
  };

  const etapasVisiveis = ETAPAS.filter(
    (e) => e.v !== "colunas" || !arquivo || arquivo.formato !== "xml",
  );
  const indice = etapasVisiveis.findIndex((e) => e.v === etapa);

  return (
    <div className="space-y-4">
      {etapa !== "resultado" && (
        <ol className="obra-card flex gap-1 overflow-x-auto p-2" aria-label="Etapas da importação">
          {etapasVisiveis.map((e, i) => (
            <li
              key={e.v}
              aria-current={e.v === etapa ? "step" : undefined}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold ${
                e.v === etapa
                  ? "bg-obra-laranja text-obra-grafite"
                  : i < indice
                    ? "text-obra-ok"
                    : "text-obra-suave"
              }`}
            >
              {i < indice ? <Check className="h-4 w-4" aria-hidden /> : <span>{i + 1}.</span>}
              {e.l}
            </li>
          ))}
        </ol>
      )}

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
      {aviso && !ocupado && etapa !== "arquivo" && etapa !== "resultado" && (
        <p className="obra-aviso">{aviso}</p>
      )}

      {etapa === "arquivo" && (
        <section className="obra-card space-y-4 p-4">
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

          <div className="space-y-2">
            <span className="obra-label">Arquivo do cronograma</span>
            <label
              className={`obra-btn w-full cursor-pointer ${!empId || ocupado ? "pointer-events-none opacity-60" : ""}`}
            >
              <FileUp className="h-5 w-5" aria-hidden />{" "}
              {arquivo ? "Trocar arquivo" : "Escolher arquivo (.xml, .csv ou .xlsx)"}
              <input
                type="file"
                accept=".xml,.csv,.txt,.xlsx,.mpp"
                className="sr-only"
                disabled={!empId || !!ocupado}
                onChange={(e) => {
                  void escolherArquivo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {!empId && <p className="text-sm text-obra-suave">Escolha antes o empreendimento.</p>}
            {arquivo && (
              <p className="flex items-center gap-2 text-sm text-obra-grafite">
                <Check className="h-4 w-4 text-obra-ok" aria-hidden />
                <strong className="truncate">{arquivo.nome}</strong>
                <span className="text-obra-suave">
                  {arquivo.formato === "xml"
                    ? "MS Project"
                    : `${arquivo.tabela!.linhas.length} linhas`}
                </span>
              </p>
            )}
          </div>

          {arquivo?.formato === "xml" && (
            <div className="space-y-2">
              <span className="obra-label">Marcos (tarefas de duração zero)</span>
              <Pilulas
                label="Marcos"
                opcoes={[
                  { v: "marco" as const, l: "Importar como marco" },
                  { v: "um_dia" as const, l: "Tarefa de 1 dia" },
                  { v: "ignorar" as const, l: "Ignorar" },
                ]}
                valor={marcos}
                onChange={setMarcos}
              />
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={manterEap}
                  onChange={(e) => setManterEap(e.target.checked)}
                />
                <span>
                  <b>Manter a EAP do Project</b>
                  <span className="block text-obra-suave">
                    As tarefas-resumo viram resumos no Cronograma, com as tarefas abaixo delas.
                  </span>
                </span>
              </label>
            </div>
          )}

          <details className="rounded-2xl bg-obra-fundo p-3 text-sm text-obra-grafite">
            <summary className="min-h-11 cursor-pointer content-center font-bold">
              Como preparar o arquivo
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-obra-suave">
              <li>
                <strong>MS Project:</strong> Arquivo › Salvar como › “Formato XML (*.xml)”. As
                tarefas-resumo viram o agrupador e o pacote; só as tarefas de baixo entram.
              </li>
              <li>
                <strong>Planilha:</strong> uma linha por tarefa, com cabeçalho na primeira linha.
                Datas como 02/03/2026 ou 2026-03-02. CSV com ponto e vírgula ou vírgula.
              </li>
            </ul>
          </details>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() =>
                baixarArquivo(
                  // BOM no início para o Excel abrir os acentos certos
                  new Blob([String.fromCharCode(0xfeff) + MODELO_CSV], {
                    type: "text/csv;charset=utf-8",
                  }),
                  "modelo-cronograma-checkobra.csv",
                )
              }
            >
              <Download className="h-5 w-5" aria-hidden /> Baixar modelo de planilha
            </button>
            <button
              type="button"
              className="obra-btn text-sm"
              disabled={!arquivo || !emp || !!ocupado}
              onClick={() => (arquivo?.formato === "xml" ? void montar() : setEtapa("colunas"))}
            >
              Continuar
            </button>
          </div>
        </section>
      )}

      {etapa === "colunas" && arquivo?.tabela && mapa && (
        <EtapaColunas
          tabela={arquivo.tabela}
          mapa={mapa}
          onMapa={setMapa}
          onVoltar={() => setEtapa("arquivo")}
          onContinuar={() => void montar()}
          ocupado={!!ocupado}
        />
      )}

      {etapa === "locais" && previa && (
        <EtapaLocais
          previa={previa}
          locais={locais}
          escolhidos={locaisEscolhidos}
          onEscolher={(k, v) => setLocaisEscolhidos((m) => ({ ...m, [k]: v }))}
          onVoltar={() => setEtapa(arquivo?.formato === "xml" ? "arquivo" : "colunas")}
          onContinuar={() => setEtapa("atividades")}
        />
      )}

      {etapa === "atividades" && previa && (
        <EtapaAtividades
          linhas={final}
          escolhidas={atividadesEscolhidas}
          onEscolher={(k, v) => setAtividadesEscolhidas((m) => ({ ...m, [k]: v }))}
          onVoltar={() =>
            setEtapa(
              previa.some((l) => l.local)
                ? "locais"
                : arquivo?.formato === "xml"
                  ? "arquivo"
                  : "colunas",
            )
          }
          onContinuar={() => setEtapa("previa")}
        />
      )}

      {etapa === "previa" && previa && (
        <section className="space-y-3">
          <div className="obra-card grid grid-cols-3 gap-2 p-4 text-center">
            <Contador valor={resumo.total} rotulo="linhas" />
            <Contador valor={resumo.validas} rotulo="vão entrar" tom="ok" />
            <Contador
              valor={resumo.comErro}
              rotulo="com erro"
              tom={resumo.comErro ? "nc" : undefined}
            />
          </div>
          <TabelaPrevia linhas={final} locais={locais} />
          <div className="obra-card space-y-3 p-4">
            <span className="obra-label">Como importar</span>
            <div className="space-y-2">
              {(
                [
                  [
                    "atualizar",
                    "Atualizar o cronograma (casa com as tarefas que já existem e mantém os avanços)",
                  ],
                  ["substituir", "Substituir: apagar o cronograma antigo e importar este no lugar"],
                  ["adicionar", "Adicionar tudo como tarefas novas"],
                ] as const
              ).map(([v, l]) => (
                <label
                  key={v}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-obra-borda px-3"
                >
                  <input
                    type="radio"
                    name="modo"
                    className="h-5 w-5 accent-[var(--obra-laranja-forte)]"
                    checked={modo === v}
                    onChange={() => setModo(v)}
                  />
                  <span className="text-sm font-bold text-obra-grafite">{l}</span>
                </label>
              ))}
              {modo === "substituir" ? (
                <p role="alert" className="obra-alerta-erro text-sm">
                  {antigo
                    ? antigo.tarefas + antigo.resumos
                      ? `Saem ${antigo.tarefas} tarefas e ${antigo.resumos} resumos do cronograma atual (inclusive as obsoletas)${antigo.comAvanco ? `; ${antigo.comAvanco} têm avanços, que também serão apagados` : ""}. `
                      : "Esta obra ainda não tem cronograma importado. "
                    : "Contando o cronograma atual… "}
                  Tarefas criadas à mão ou pelo sequenciamento que não são do cronograma ficam; FVS
                  ligadas ficam sem a ligação. Não dá para desfazer.
                </p>
              ) : modo === "atualizar" ? (
                <p className="text-xs text-obra-suave">
                  Nada é apagado: casa primeiro pelo Id (UID) do MS Project e depois por torre +
                  pavimento + atividade. O que sumiu do arquivo fica marcado &quot;fora do
                  cronograma&quot;. Para tirar as obsoletas, use &quot;Substituir&quot;.
                </p>
              ) : (
                <p className="text-xs text-obra-suave">
                  Tudo entra como tarefa nova, sem casar com as que já existem.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="obra-btn-claro text-sm"
                onClick={() => setEtapa("atividades")}
                disabled={!!ocupado}
              >
                Voltar
              </button>
              <button
                type="button"
                className="obra-btn text-sm"
                disabled={!resumo.validas || !!ocupado}
                onClick={() => void importar()}
              >
                Importar {resumo.validas} {resumo.validas === 1 ? "tarefa" : "tarefas"}
              </button>
            </div>
          </div>
        </section>
      )}

      {etapa === "resultado" && resultado && (
        <section className="obra-card space-y-4 p-5 text-center">
          <span
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${resultado.desfeita ? "bg-obra-bege" : "bg-obra-ok-fundo"}`}
          >
            {resultado.desfeita ? (
              <Undo2 className="h-7 w-7 text-obra-laranja-texto" aria-hidden />
            ) : (
              <Check className="h-7 w-7 text-obra-ok" aria-hidden />
            )}
          </span>
          {resultado.desfeita ? (
            <p className="text-lg font-extrabold text-obra-grafite">Importação desfeita</p>
          ) : (
            <>
              <p className="text-lg font-extrabold text-obra-grafite">
                {resultado.importadas}{" "}
                {resultado.importadas === 1 ? "tarefa nova" : "tarefas novas"}
                {resultado.atualizadas ? ` · ${resultado.atualizadas} atualizadas` : ""}
              </p>
              <ul className="space-y-0.5 text-sm text-obra-suave">
                {resultado.apagadas !== null && (
                  <li>
                    Cronograma antigo apagado ({resultado.apagadas}{" "}
                    {resultado.apagadas === 1 ? "tarefa" : "tarefas"}).
                  </li>
                )}
                {resultado.atualizadas > 0 && (
                  <li>
                    Casadas com as que já existiam: {resultado.porUid} pelo Id do Project,{" "}
                    {resultado.porChave} por pavimento + atividade (avanços mantidos).
                  </li>
                )}
                {resultado.fundidas > 0 && (
                  <li>{resultado.fundidas} tarefas do Prazo vinculadas aos itens do cronograma.</li>
                )}
                {resultado.foraDoCronograma > 0 && (
                  <li>{resultado.foraDoCronograma} sumiram do arquivo e ficaram sem vínculo.</li>
                )}
                {resultado.semChave > 0 && (
                  <li>
                    {resultado.semChave} sem pavimento ou atividade reconhecidos (corrija em
                    Vínculos).
                  </li>
                )}
              </ul>
              <p className="text-sm text-obra-suave">
                {resultado.comErro} {resultado.comErro === 1 ? "linha ficou" : "linhas ficaram"} de
                fora{resultado.comErro ? " (com erro)" : ""}.
              </p>
            </>
          )}
          {resultado.erroEnvio && !resultado.desfeita && (
            <p role="alert" className="obra-alerta-erro text-left">
              O envio parou no meio: {resultado.erroEnvio}. As tarefas que já entraram podem ser
              desfeitas abaixo.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {!resultado.desfeita && (
              <button
                type="button"
                className="obra-btn-claro text-sm"
                disabled={!!ocupado}
                onClick={() => void desfazer()}
              >
                <Undo2 className="h-5 w-5" aria-hidden />{" "}
                {resultado.atualizadas ? "Apagar só as tarefas novas" : "Desfazer esta importação"}
              </button>
            )}
            <Link to="/planejamento" search={{ aba: "cronograma" }} className="obra-btn text-sm">
              Ver no Cronograma
            </Link>
            <Link to="/planejamento/vinculos" className="obra-btn-claro text-sm">
              <Link2 className="h-5 w-5" aria-hidden /> Ver vínculos
            </Link>
            <button type="button" className="obra-btn-claro text-sm" onClick={recomecar}>
              Importar outro arquivo
            </button>
          </div>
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

function Navegacao({
  onVoltar,
  onContinuar,
  podeContinuar = true,
}: {
  onVoltar: () => void;
  onContinuar: () => void;
  podeContinuar?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="obra-btn-claro text-sm" onClick={onVoltar}>
        Voltar
      </button>
      <button
        type="button"
        className="obra-btn text-sm"
        disabled={!podeContinuar}
        onClick={onContinuar}
      >
        Continuar
      </button>
    </div>
  );
}

// 2. mapear as colunas da planilha
function EtapaColunas({
  tabela,
  mapa,
  onMapa,
  onVoltar,
  onContinuar,
  ocupado,
}: {
  tabela: Tabela;
  mapa: Mapa;
  onMapa: (m: Mapa) => void;
  onVoltar: () => void;
  onContinuar: () => void;
  ocupado: boolean;
}) {
  const faltam = faltaObrigatoria(mapa);
  const exemplo = (i: number | null) => {
    if (i === null) return "";
    const v = tabela.linhas.find((l) => l[i] !== null && String(l[i]).trim() !== "")?.[i];
    return v instanceof Date ? dataBr(v.toISOString().slice(0, 10)) : v == null ? "" : String(v);
  };
  return (
    <section className="obra-card space-y-4 p-4">
      <p className="text-sm text-obra-suave">
        Diga qual coluna da planilha corresponde a cada campo. Já sugerimos pelos nomes do
        cabeçalho.
      </p>
      <div className="space-y-3">
        {CAMPOS.map((c) => (
          <label key={c.campo} className="block">
            <span className="obra-label">
              {c.rotulo}
              {c.obrigatorio && " *"}
            </span>
            <select
              className="field w-full"
              value={mapa[c.campo] ?? ""}
              onChange={(e) =>
                onMapa({
                  ...mapa,
                  [c.campo]: e.target.value === "" ? null : Number(e.target.value),
                })
              }
            >
              <option value="">— não usar —</option>
              {tabela.cabecalho.map((h, i) => (
                <option key={i} value={i}>
                  {h || `Coluna ${i + 1}`}
                </option>
              ))}
            </select>
            {mapa[c.campo] !== null && (
              <span className="mt-1 block truncate text-xs text-obra-suave">
                Ex.: {exemplo(mapa[c.campo]) || "(vazio)"}
              </span>
            )}
          </label>
        ))}
      </div>
      {faltam.length > 0 && (
        <p role="alert" className="obra-alerta-erro">
          Escolha a coluna de: {faltam.join(", ")}.
        </p>
      )}
      <Navegacao
        onVoltar={onVoltar}
        onContinuar={onContinuar}
        podeContinuar={!faltam.length && !ocupado}
      />
    </section>
  );
}

// 3. casar os locais (um por texto diferente que aparece no arquivo)
function EtapaLocais({
  previa,
  locais,
  escolhidos,
  onEscolher,
  onVoltar,
  onContinuar,
}: {
  previa: LinhaPrevia[];
  locais: Local[];
  escolhidos: Record<string, string>;
  onEscolher: (chave: string, valor: string) => void;
  onVoltar: () => void;
  onContinuar: () => void;
}) {
  const opcoes = useMemo(() => opcoesDeLocais(locais), [locais]);
  const grupos = useMemo(() => {
    const m = new Map<string, { texto: string; localId: string | null; qtd: number }>();
    for (const l of previa) {
      if (!l.local) continue;
      const k = normalizar(l.local);
      const g = m.get(k);
      if (g) g.qtd++;
      else m.set(k, { texto: l.local, localId: l.localId, qtd: 1 });
    }
    // os não reconhecidos primeiro
    return [...m.entries()].sort(
      (a, b) =>
        Number(a[1].localId !== null) - Number(b[1].localId !== null) ||
        a[1].texto.localeCompare(b[1].texto, "pt-BR", { numeric: true }),
    );
  }, [previa]);
  const naoCasados = grupos.filter(
    ([k, g]) => g.localId === null && escolhidos[k] === undefined,
  ).length;
  return (
    <section className="obra-card space-y-4 p-4">
      <p className="text-sm text-obra-suave">
        Reconhecemos os locais pelo nome (“5º pav”, “5 PAV” e “Pavimento 5” = “5º pavimento”). O que
        não for reconhecido fica como <strong>Empreendimento todo</strong>, ou escolha na lista.
      </p>
      {naoCasados > 0 && (
        <p className="flex items-center gap-2 text-sm font-bold text-obra-nc">
          <AlertTriangle className="h-4 w-4" aria-hidden /> {naoCasados}{" "}
          {naoCasados === 1 ? "local não reconhecido" : "locais não reconhecidos"}
        </p>
      )}
      <ul className="space-y-3">
        {grupos.map(([k, g]) => {
          const valor = escolhidos[k] ?? g.localId ?? GERAL;
          return (
            <li key={k} className="space-y-1">
              <label className="block">
                <span className="flex items-center justify-between gap-2 text-sm">
                  <strong className="truncate text-obra-grafite">“{g.texto}”</strong>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-obra-suave">
                    {g.qtd} {g.qtd === 1 ? "linha" : "linhas"}
                    {g.localId === null && escolhidos[k] === undefined && (
                      <Etiqueta tom="nc">Não reconhecido</Etiqueta>
                    )}
                  </span>
                </span>
                <select
                  className="field mt-1 w-full"
                  value={valor}
                  onChange={(e) => onEscolher(k, e.target.value)}
                >
                  <option value={GERAL}>Empreendimento todo</option>
                  {opcoes.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.rotulo}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>
      <Navegacao onVoltar={onVoltar} onContinuar={onContinuar} />
    </section>
  );
}

// 4. atividade do sequenciamento (uma escolha por tarefa com o mesmo nome e agrupador)
function EtapaAtividades({
  linhas,
  escolhidas,
  onEscolher,
  onVoltar,
  onContinuar,
}: {
  linhas: LinhaPrevia[];
  escolhidas: Record<string, string>;
  onEscolher: (chave: string, valor: string) => void;
  onVoltar: () => void;
  onContinuar: () => void;
}) {
  const [pagina, setPagina] = useState(0);
  const grupos = useMemo(() => {
    const m = new Map<string, { tarefa: string; agrupador: string; codigo: string; qtd: number }>();
    for (const l of linhas) {
      if (!l.tarefa) continue;
      const k = chaveAtividade(l);
      const g = m.get(k);
      if (g) g.qtd++;
      else
        m.set(k, { tarefa: l.tarefa, agrupador: l.agrupador, codigo: l.codigoSequencia, qtd: 1 });
    }
    return [...m.entries()];
  }, [linhas]);
  const paginas = Math.max(1, Math.ceil(grupos.length / POR_PAGINA));
  const visiveis = grupos.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const sugeridas = grupos.filter(([, g]) => g.codigo).length;
  return (
    <section className="obra-card space-y-4 p-4">
      <p className="text-sm text-obra-suave">
        Ligar a tarefa a uma atividade do sequenciamento executivo traz as antecessoras e a FVS
        recomendada. Sugerimos pelo nome; troque ou deixe “Avulsa”.
      </p>
      <p className="text-sm font-bold text-obra-grafite">
        {sugeridas} de {grupos.length} tarefas com atividade sugerida
      </p>
      <ul className="space-y-3">
        {visiveis.map(([k, g]) => (
          <li key={k}>
            <label className="block">
              <span className="block text-sm">
                <strong className="text-obra-grafite">{g.tarefa}</strong>
                <span className="text-xs text-obra-suave">
                  {g.agrupador && ` · ${g.agrupador}`} · {g.qtd} {g.qtd === 1 ? "linha" : "linhas"}
                </span>
              </span>
              <select
                className="field mt-1 w-full"
                value={escolhidas[k] ?? (g.codigo || AVULSA)}
                onChange={(e) => onEscolher(k, e.target.value)}
              >
                <option value={AVULSA}>Avulsa (sem atividade)</option>
                {FRENTES.map((f) => (
                  <optgroup key={f.id} label={f.nome}>
                    {ATIVIDADES.filter((a) => a.frente === f.id).map((a) => (
                      <option key={a.codigo} value={a.codigo}>
                        {a.nome}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      {paginas > 1 && <Paginacao pagina={pagina} paginas={paginas} onPagina={setPagina} />}
      <Navegacao onVoltar={onVoltar} onContinuar={onContinuar} />
    </section>
  );
}

function Paginacao({
  pagina,
  paginas,
  onPagina,
}: {
  pagina: number;
  paginas: number;
  onPagina: (p: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        className="obra-btn-claro text-sm"
        disabled={pagina === 0}
        onClick={() => onPagina(pagina - 1)}
      >
        Anterior
      </button>
      <span className="text-sm text-obra-suave">
        Página {pagina + 1} de {paginas}
      </span>
      <button
        type="button"
        className="obra-btn-claro text-sm"
        disabled={pagina >= paginas - 1}
        onClick={() => onPagina(pagina + 1)}
      >
        Próxima
      </button>
    </div>
  );
}

// 5. prévia: uma linha por tarefa, com erros e o que vai ser gravado
function TabelaPrevia({ linhas, locais }: { linhas: LinhaPrevia[]; locais: Local[] }) {
  const [filtro, setFiltro] = useState<"todas" | "erro" | "ok">("todas");
  const [pagina, setPagina] = useState(0);
  const nomesLocais = useMemo(
    () => new Map(locais.map((l) => [l.id, nomeDoCaminho(caminhoDoLocal(locais, l.id))])),
    [locais],
  );
  const filtradas = linhas.filter(
    (l) => filtro === "todas" || (filtro === "erro" ? l.erros.length > 0 : l.erros.length === 0),
  );
  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = filtradas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  return (
    <div className="obra-card space-y-3 p-4">
      <Pilulas
        label="Filtrar linhas"
        opcoes={[
          { v: "todas" as const, l: "Todas" },
          { v: "erro" as const, l: "Com erro" },
          { v: "ok" as const, l: "Sem erro" },
        ]}
        valor={filtro}
        onChange={(v) => {
          setFiltro(v);
          setPagina(0);
        }}
      />
      {visiveis.length === 0 ? (
        <p className="py-4 text-center text-sm text-obra-suave">Nenhuma linha neste filtro.</p>
      ) : (
        <ul className="divide-y divide-obra-borda">
          {visiveis.map((l) => (
            <li key={l.numero} className="space-y-1 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-obra-laranja-texto">
                    {[l.agrupador, l.pacote].filter(Boolean).join(" › ") || "Sem agrupador"}
                  </p>
                  <p className="font-bold text-obra-grafite">{l.tarefa || "(sem nome)"}</p>
                </div>
                <span className="shrink-0 text-xs text-obra-suave">linha {l.numero}</span>
              </div>
              <p className="text-sm text-obra-suave">
                {l.inicio ? dataBr(l.inicio) : l.inicioTexto || "—"} a{" "}
                {l.termino ? dataBr(l.termino) : l.terminoTexto || "—"}
                {l.executado !== null &&
                  !Number.isNaN(l.executado) &&
                  ` · ${Math.round(l.executado)}%`}
              </p>
              <p className="text-xs text-obra-suave">
                {l.localId ? nomesLocais.get(l.localId) : "Empreendimento todo"}
                {" · "}
                {l.codigoSequencia ? (atividade(l.codigoSequencia)?.nome ?? "Avulsa") : "Avulsa"}
              </p>
              {l.erros.length > 0 && (
                <p className="flex items-start gap-1.5 text-sm font-bold text-obra-nc">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {l.erros.join(" · ")} — não entra
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {paginas > 1 && <Paginacao pagina={pag} paginas={paginas} onPagina={setPagina} />}
    </div>
  );
}
