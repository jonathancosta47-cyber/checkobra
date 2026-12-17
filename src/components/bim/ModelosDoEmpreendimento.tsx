import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState, Fragment } from "react";
import {
  Box,
  Building2,
  ChevronDown,
  Download,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Etiqueta, Pagina } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { EnvioModelo } from "@/components/bim/EnvioModelo";
import { PavimentosModelo } from "@/components/bim/PavimentosModelo";
import { converterEEnviar, type Progresso } from "@/lib/bim-envio";
import { gerencia } from "@/lib/fvs-db";
import {
  apagarModelo,
  baixarArquivo,
  listarModelos,
  urlParaBaixar,
  type ModeloBim,
} from "@/lib/bim-store";
import { descompactar, estaCompactado } from "@/lib/bim-compactacao";
import { baixarArquivo as baixarBlob } from "@/lib/pdf";
import {
  agruparRevisoes,
  formatarTamanho,
  progressoTotal,
  proximaRevisao,
  rotuloDisciplina,
  ROTULO_FASE,
  ROTULO_STATUS_MODELO,
  type StatusModelo,
} from "@/lib/bim";
import { dataBr } from "@/lib/last-planner";

const TOM: Record<StatusModelo, "ok" | "andamento" | "nc" | "aberta"> = {
  pronto: "ok",
  convertendo: "andamento",
  enviando: "aberta",
  erro: "nc",
};

// embutido: sem o deslocamento sobre o cabeçalho (abaixo das abas); moldura: com a própria <Pagina>
export function ModelosDoEmpreendimento({
  id,
  embutido = false,
  moldura = true,
}: {
  id: string;
  embutido?: boolean;
  moldura?: boolean;
}) {
  const perfil = usePerfil();
  const { lista } = useEmpreendimentos();
  const emp = lista?.find((e) => e.id === id) ?? null;
  const pode = gerencia(perfil.papel);
  const [modelos, setModelos] = useState<ModeloBim[] | null>(null);
  const [erro, setErro] = useState("");
  const [conferir, setConferir] = useState<string | null>(null);
  const [envio, setEnvio] = useState<null | {
    revisaoDe?: { grupoId: string; nome: string; disciplina: string; proxima: string };
  }>(null);

  const carregar = useCallback(
    () =>
      listarModelos(id)
        .then(setModelos)
        .catch(() => setErro("Não foi possível carregar os modelos. Verifique a internet.")),
    [id],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const grupos = agruparRevisoes(modelos ?? []);
  const prontos = (modelos ?? []).filter((m) => m.status === "pronto");

  const Moldura = moldura ? Pagina : Fragment;
  return (
    <Moldura>
      <div className={`relative z-10 space-y-4 ${embutido ? "" : "-mt-7"}`}>
        <div className="obra-card p-4">
          <p className="text-xs font-bold text-obra-suave">Empreendimento</p>
          <p className="font-extrabold text-obra-grafite">{emp?.nome ?? "…"}</p>
          <p className="mt-1 text-sm text-obra-suave">
            Modelos IFC por disciplina e revisão. O visualizador abre o modelo convertido (mais
            leve, bom para o celular).
          </p>
        </div>
        {grupos.filter((g) => g.atual.status === "pronto").length > 1 && (
          <Link to="/bim" search={{ empreendimento: id }} className="obra-btn-claro w-full">
            <Layers className="h-5 w-5" aria-hidden /> Ver os modelos juntos (
            {grupos.filter((g) => g.atual.status === "pronto").length})
          </Link>
        )}
        {pode && !envio && (
          <button type="button" className="obra-btn w-full" onClick={() => setEnvio({})}>
            <Plus className="h-5 w-5" aria-hidden /> Enviar IFC
          </button>
        )}
        {envio && (
          <EnvioModelo
            empreendimentoId={id}
            {...(envio.revisaoDe ? { revisaoDe: envio.revisaoDe } : {})}
            onCancelar={() => {
              setEnvio(null);
              void carregar();
            }}
            onFim={async () => {
              setEnvio(null);
              const lista = await listarModelos(id).catch(() => null);
              if (lista) {
                setModelos(lista);
                setConferir(lista[0]?.id ?? null); // abre a conferência dos pavimentos do recém-enviado
              }
            }}
          />
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        {modelos === null ? (
          <p role="status" className="obra-card p-4 text-center text-obra-suave">
            Carregando…
          </p>
        ) : grupos.length === 0 ? (
          <div className="obra-card space-y-2 p-6 text-center">
            <Box className="mx-auto h-10 w-10 text-obra-dourado-texto" aria-hidden />
            <p className="font-bold text-obra-grafite">Nenhum modelo ainda</p>
            <p className="text-sm text-obra-suave">
              {pode
                ? "Envie o IFC de arquitetura, estrutura ou instalações."
                : "Peça ao engenheiro para enviar os modelos IFC."}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {grupos.map((g) => (
              <CartaoModelo
                key={g.atual.grupo_id}
                atual={g.atual}
                anteriores={g.anteriores}
                pode={pode}
                conferir={conferir === g.atual.id}
                onNovaRevisao={() =>
                  setEnvio({
                    revisaoDe: {
                      grupoId: g.atual.grupo_id,
                      nome: g.atual.nome,
                      disciplina: g.atual.disciplina,
                      proxima: proximaRevisao([g.atual, ...g.anteriores].map((x) => x.revisao)),
                    },
                  })
                }
                onMudou={() => void carregar()}
              />
            ))}
          </ul>
        )}
        {prontos.length === 0 && grupos.length > 0 && (
          <p className="text-center text-xs text-obra-suave">
            Os modelos ficam disponíveis no visualizador quando a conversão termina.
          </p>
        )}
      </div>
    </Moldura>
  );
}

function LinhaRevisao({
  m,
  pode,
  onMudou,
  principal = false,
  pavimentosAbertos = false,
}: {
  m: ModeloBim;
  pode: boolean;
  onMudou: () => void;
  principal?: boolean;
  pavimentosAbertos?: boolean;
}) {
  const [prog, setProg] = useState<Progresso | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [verPavs, setVerPavs] = useState(pavimentosAbertos);
  const [erro, setErro] = useState("");
  const status = m.status as StatusModelo;
  const ocupado = !!prog && prog.fase !== "erro" && prog.fase !== "pronto";

  const [preparando, setPreparando] = useState(false);
  // o IFC fica compactado no Supabase: baixa, descompacta e entrega o .ifc original
  const baixar = async () => {
    if (!m.arquivo_ifc_path) return;
    const nome = `${m.nome} ${m.revisao}.ifc`.replace(/[\\/:*?"<>|]/g, "");
    try {
      if (!estaCompactado(m.arquivo_ifc_path)) {
        window.location.href = await urlParaBaixar(m.arquivo_ifc_path, nome);
        return;
      }
      setPreparando(true);
      const ifc = await descompactar(await baixarArquivo(m.arquivo_ifc_path));
      baixarBlob(
        new Blob([ifc as Uint8Array<ArrayBuffer>], { type: "application/octet-stream" }),
        nome,
      );
    } catch {
      setErro("Não foi possível baixar o IFC.");
    } finally {
      setPreparando(false);
    }
  };

  return (
    <div className={principal ? "space-y-2" : "space-y-2 rounded-xl bg-obra-fundo p-3"}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-extrabold text-obra-grafite">{m.revisao}</span>
        <Etiqueta tom={TOM[status] ?? "aberta"}>
          {ROTULO_STATUS_MODELO[status] ?? m.status}
        </Etiqueta>
        {!m.arquivo_ifc_path && status !== "enviando" && (
          <Etiqueta tom="aberta">IFC original não guardado</Etiqueta>
        )}
        <span className="text-xs text-obra-suave">
          {dataBr(m.created_at.slice(0, 10))} · IFC {formatarTamanho(m.tamanho)}
          {m.tamanho_frag ? ` · visualização ${formatarTamanho(m.tamanho_frag)}` : ""}
          {m.schema_ifc ? ` · ${m.schema_ifc}` : ""}
        </span>
      </div>
      {status === "erro" && m.mensagem_erro && !prog && (
        <p className="text-xs text-obra-nc">Erro: {m.mensagem_erro}</p>
      )}
      {(status === "enviando" || status === "convertendo") && !prog && (
        <p className="text-xs text-obra-suave">
          {status === "enviando"
            ? "O envio não terminou. Apague e envie de novo."
            : "A conversão não terminou (a tela foi fechada?). Toque em “Converter de novo”."}
        </p>
      )}
      {prog && (
        <div role="status" className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-obra-grafite">
            <span>{prog.fase === "erro" ? "Falhou" : ROTULO_FASE[prog.fase]}</span>
            <span>{prog.fase !== "erro" && `${progressoTotal(prog.fase, prog.fracao)}%`}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-obra-card">
            <div
              className="h-full bg-obra-destaque-forte"
              style={{ width: `${progressoTotal(prog.fase, prog.fracao)}%` }}
            />
          </div>
          {prog.mensagem && <p className="text-xs text-obra-suave">{prog.mensagem}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "pronto" && (
          <Link
            to="/bim/$modeloId"
            params={{ modeloId: m.id }}
            className="obra-btn min-h-11 px-4 text-sm"
          >
            <Box className="h-4 w-4" aria-hidden /> Abrir 3D
          </Link>
        )}
        {pode && (status === "erro" || status === "convertendo") && m.arquivo_ifc_path && (
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            disabled={ocupado}
            onClick={async () => {
              try {
                await converterEEnviar(m, null, setProg);
              } catch {
                /* o erro fica na linha */
              }
              onMudou();
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden />{" "}
            {status === "erro" ? "Tentar de novo" : "Converter de novo"}
          </button>
        )}
        {pode && principal && status === "pronto" && (
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            aria-expanded={verPavs}
            onClick={() => setVerPavs(!verPavs)}
          >
            <Building2 className="h-4 w-4" aria-hidden /> Pavimentos
          </button>
        )}
        {m.arquivo_ifc_path && (
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            disabled={preparando}
            onClick={() => void baixar()}
          >
            <Download className="h-4 w-4" aria-hidden /> {preparando ? "Preparando…" : "IFC"}
          </button>
        )}
        {pode &&
          (confirmar ? (
            <>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm text-obra-nc"
                onClick={async () => {
                  try {
                    await apagarModelo(m);
                    onMudou();
                  } catch {
                    setErro("Não foi possível apagar.");
                  }
                }}
              >
                Apagar de vez
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3 text-sm"
                onClick={() => setConfirmar(false)}
              >
                Cancelar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="obra-icone-btn text-obra-nc"
              aria-label={`Apagar a revisão ${m.revisao}`}
              disabled={ocupado}
              onClick={() => setConfirmar(true)}
            >
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          ))}
      </div>
      {verPavs && <PavimentosModelo modelo={m} onFechar={() => setVerPavs(false)} />}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </div>
  );
}

function CartaoModelo({
  atual,
  anteriores,
  pode,
  conferir,
  onNovaRevisao,
  onMudou,
}: {
  atual: ModeloBim;
  anteriores: ModeloBim[];
  pode: boolean;
  conferir: boolean;
  onNovaRevisao: () => void;
  onMudou: () => void;
}) {
  const [verAnteriores, setVerAnteriores] = useState(false);
  return (
    <li className="obra-card space-y-3 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obra-bege">
          <Box className="h-6 w-6 text-obra-dourado-texto" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-obra-suave">
            {rotuloDisciplina(atual.disciplina)}
          </p>
          <p className="font-extrabold text-obra-grafite">{atual.nome}</p>
        </div>
      </div>
      <LinhaRevisao
        m={atual}
        pode={pode}
        onMudou={onMudou}
        principal
        pavimentosAbertos={conferir}
      />
      {pode && (
        <button type="button" className="obra-link text-sm" onClick={onNovaRevisao}>
          + Enviar nova revisão
        </button>
      )}
      {anteriores.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            className="flex min-h-11 items-center gap-1 text-sm font-bold text-obra-grafite"
            aria-expanded={verAnteriores}
            onClick={() => setVerAnteriores(!verAnteriores)}
          >
            <ChevronDown
              className={`h-4 w-4 transition ${verAnteriores ? "rotate-180" : ""}`}
              aria-hidden
            />
            Revisões anteriores ({anteriores.length})
          </button>
          {verAnteriores &&
            anteriores.map((m) => <LinhaRevisao key={m.id} m={m} pode={pode} onMudou={onMudou} />)}
        </div>
      )}
    </li>
  );
}
