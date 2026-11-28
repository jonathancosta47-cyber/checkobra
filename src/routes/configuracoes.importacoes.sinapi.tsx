import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ExternalLink, FileUp } from "lucide-react";
import { Pagina, Pilulas } from "@/components/modulos";
import { SoSuperAdmin } from "@/components/AcessoConfig";
import {
  LINK_SINAPI,
  mesParaData,
  ROTULO_CAMPO,
  UFS,
  type CampoSinapi,
  type ResultadoSinapi,
  type Uf,
} from "@/lib/sinapi";
import type { PedidoSinapi, RespostaSinapi } from "@/lib/sinapi.worker";
import {
  importarReferencia,
  referenciasExistentes,
  type ResultadoImportacao,
} from "@/lib/sinapi-store";

export const Route = createFileRoute("/configuracoes/importacoes/sinapi")({
  head: () => ({ meta: [{ title: "Base SINAPI — CheckObra" }] }),
  component: Page,
});

function Page() {
  return (
    <Pagina>
      <div className="relative z-10 -mt-7">
        <SoSuperAdmin texto="Só o super admin do CheckObra importa a base SINAPI (ela é compartilhada por todas as empresas).">
          <Importador />
        </SoSuperAdmin>
      </div>
    </Pagina>
  );
}

const mesAnterior = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const ROTULO_TIPO = { insumos: "Insumos", composicoes: "Composições", analitico: "Analítico" };
const fmt = (n: number) => n.toLocaleString("pt-BR");

function Importador() {
  const [mes, setMes] = useState(mesAnterior);
  const [ufs, setUfs] = useState<Uf[]>([]);
  const [desonerado, setDesonerado] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [lido, setLido] = useState<{ resultado: ResultadoSinapi; totalIgnoradas: number } | null>(
    null,
  );
  const [etapa, setEtapa] = useState("");
  const [progresso, setProgresso] = useState<{ feito: number; total: number; uf: string } | null>(
    null,
  );
  const [erro, setErro] = useState("");
  const [feitos, setFeitos] = useState<ResultadoImportacao[] | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const alternarUf = (u: Uf) => {
    setUfs((l) => (l.includes(u) ? l.filter((x) => x !== u) : [...l, u].sort()));
    setLido(null);
  };

  const ler = () => {
    if (!arquivo || !ufs.length) return;
    setErro("");
    setLido(null);
    setFeitos(null);
    worker.current?.terminate();
    const w = new Worker(new URL("../lib/sinapi.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    setEtapa("Começando…");
    w.onmessage = (e: MessageEvent<RespostaSinapi>) => {
      const m = e.data;
      if (m.tipo === "progresso") setEtapa(m.etapa);
      else {
        setEtapa("");
        w.terminate();
        if (m.tipo === "erro") setErro(m.mensagem);
        else setLido({ resultado: m.resultado, totalIgnoradas: m.totalIgnoradas });
      }
    };
    w.onerror = () => {
      setEtapa("");
      setErro("Não foi possível ler o arquivo neste navegador.");
    };
    const pedido: PedidoSinapi = { arquivo, ufs, desonerado };
    w.postMessage(pedido);
  };

  const importar = async () => {
    const data = mesParaData(mes);
    if (!lido || !data || !arquivo) return;
    setErro("");
    try {
      const existentes = await referenciasExistentes(
        data,
        lido.resultado.referencias.map((r) => r.uf),
        desonerado,
      );
      if (
        existentes.length &&
        !window.confirm(
          `Já existe a referência ${mes.slice(5)}/${mes.slice(0, 4)} ${desonerado ? "desonerada" : "não desonerada"} para ${existentes.map((r) => r.uf).join(", ")}. Substituir?`,
        )
      )
        return;
      const resultados: ResultadoImportacao[] = [];
      for (const ref of lido.resultado.referencias) {
        setProgresso({ feito: 0, total: 1, uf: ref.uf });
        resultados.push(
          await importarReferencia({ mes: data, desonerado, arquivo: arquivo.name }, ref, (f, t) =>
            setProgresso({ feito: f, total: t, uf: ref.uf }),
          ),
        );
      }
      setFeitos(resultados);
    } catch (e) {
      setErro(
        `A importação falhou e foi desfeita${e instanceof Error ? `: ${e.message}` : ""}. Tente de novo.`,
      );
    } finally {
      setProgresso(null);
    }
  };

  const r = lido?.resultado;
  const pct = progresso ? Math.round((progresso.feito / Math.max(1, progresso.total)) * 100) : 0;

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Como conseguir o arquivo</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-obra-suave">
          <li>
            Abra o site da Caixa:{" "}
            <a
              href={LINK_SINAPI}
              target="_blank"
              rel="noreferrer"
              className="obra-link inline-flex items-center gap-1"
            >
              www.caixa.gov.br/sinapi <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
            .
          </li>
          <li>Em “Downloads” / “Relatórios mensais”, escolha o mês de referência.</li>
          <li>
            Baixe o arquivo do formato <strong>XLSX</strong> (vem em .zip) e descompacte.
          </li>
          <li>
            Escolha aqui o arquivo <strong>SINAPI_Referência_AAAA_MM.xlsx</strong> (ele traz
            insumos, composições e o analítico de todas as UF).
          </li>
        </ol>
      </section>

      <section className="obra-card space-y-4 p-4">
        <label className="block">
          <span className="obra-label">Mês de referência</span>
          <input
            type="month"
            className="obra-input"
            value={mes}
            onChange={(e) => {
              setMes(e.target.value);
              setFeitos(null);
            }}
          />
        </label>
        <div>
          <span className="obra-label">Regime</span>
          <Pilulas
            label="Regime"
            opcoes={[
              { v: "nao" as const, l: "Não desonerado" },
              { v: "sim" as const, l: "Desonerado" },
            ]}
            valor={desonerado ? "sim" : "nao"}
            onChange={(v) => {
              setDesonerado(v === "sim");
              setLido(null);
            }}
          />
        </div>
        <fieldset>
          <legend className="obra-label">UF (uma ou várias)</legend>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
            {UFS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={ufs.includes(u)}
                onClick={() => alternarUf(u)}
                className={`min-h-11 rounded-xl border text-sm font-bold ${ufs.includes(u) ? "border-obra-laranja bg-obra-laranja text-obra-grafite" : "border-obra-borda bg-obra-card text-obra-suave"}`}
              >
                {u}
              </button>
            ))}
          </div>
        </fieldset>
        <label
          className={`obra-btn-claro w-full cursor-pointer ${etapa ? "pointer-events-none opacity-60" : ""}`}
        >
          <FileUp className="h-5 w-5" aria-hidden />
          {arquivo ? arquivo.name : "Escolher o XLSX do SINAPI"}
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              setLido(null);
              setFeitos(null);
              e.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          className="obra-btn w-full"
          disabled={!arquivo || !ufs.length || !!etapa || !!progresso}
          onClick={ler}
        >
          {etapa ? "Lendo…" : "Ler o arquivo"}
        </button>
        {!ufs.length && <p className="text-sm text-obra-suave">Escolha pelo menos uma UF.</p>}
      </section>

      {etapa && (
        <p role="status" className="obra-aviso">
          {etapa}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      {r && !feitos && (
        <>
          <section className="obra-card space-y-3 p-4" aria-label="Mapeamento detectado">
            <h2 className="font-extrabold text-obra-grafite">Confira o que foi encontrado</h2>
            <ul className="space-y-3">
              {r.abas.map((a) => (
                <li key={a.nome} className="rounded-2xl border border-obra-borda p-3">
                  <p className="flex items-center justify-between gap-2">
                    <strong className="text-obra-grafite">{a.nome}</strong>
                    <span
                      className={`text-xs font-bold ${a.motivo ? "text-obra-suave" : "text-obra-ok"}`}
                    >
                      {a.motivo ? "Ignorada" : a.tipo ? ROTULO_TIPO[a.tipo] : ""}
                    </span>
                  </p>
                  {a.motivo && <p className="text-xs text-obra-suave">{a.motivo}</p>}
                  {a.mapa && !a.motivo && (
                    <div className="mt-2 space-y-1 text-xs">
                      <p className="text-obra-suave">
                        Cabeçalho na linha {a.mapa.linhaCabecalho + 1}
                        {Object.keys(a.mapa.ufs).length > 0 &&
                          ` · UF em colunas: ${Object.keys(a.mapa.ufs).join(", ")}`}
                      </p>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                        {(Object.keys(a.mapa.colunas) as CampoSinapi[]).map((c, k) => (
                          <div key={c} className="contents">
                            <dt className="font-bold text-obra-grafite">{ROTULO_CAMPO[c]}</dt>
                            <dd className="truncate text-obra-suave">
                              “{a.mapa!.cabecalhos[c]}”{" "}
                              {a.exemplo?.[k] ? `· ex.: ${a.exemplo[k]}` : ""}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      {a.mapa.faltando.length > 0 && (
                        <p className="font-bold text-obra-nc">
                          Não achei: {a.mapa.faltando.join(", ")}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="obra-card space-y-3 p-4">
            <h2 className="font-extrabold text-obra-grafite">O que vai ser importado</h2>
            {r.avisos.map((a) => (
              <p key={a} className="flex items-start gap-2 text-sm font-bold text-obra-nc">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {a}
              </p>
            ))}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-obra-suave">
                    <th className="py-1 pr-3">UF</th>
                    <th className="py-1 pr-3 text-right">Insumos</th>
                    <th className="py-1 pr-3 text-right">Composições</th>
                    <th className="py-1 text-right">Itens analíticos</th>
                  </tr>
                </thead>
                <tbody>
                  {r.referencias.map((x) => (
                    <tr key={x.uf} className="border-t border-obra-borda">
                      <td className="py-1.5 pr-3 font-bold">{x.uf}</td>
                      <td className="py-1.5 pr-3 text-right">{fmt(x.insumos.length)}</td>
                      <td className="py-1.5 pr-3 text-right">{fmt(x.composicoes.length)}</td>
                      <td className="py-1.5 text-right">{fmt(x.itens.length)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {lido.totalIgnoradas > 0 && (
              <details className="text-sm">
                <summary className="min-h-11 cursor-pointer content-center font-bold text-obra-grafite">
                  {fmt(lido.totalIgnoradas)} linhas ignoradas (ver motivos)
                </summary>
                <ul className="max-h-64 space-y-0.5 overflow-y-auto text-xs text-obra-suave">
                  {r.ignoradas.map((i) => (
                    <li key={`${i.aba}-${i.linha}`}>
                      {i.aba}, linha {i.linha}: {i.motivo}
                    </li>
                  ))}
                  {lido.totalIgnoradas > r.ignoradas.length && (
                    <li>… e mais {fmt(lido.totalIgnoradas - r.ignoradas.length)}.</li>
                  )}
                </ul>
              </details>
            )}
            {progresso && (
              <div role="status" aria-live="polite" className="space-y-1">
                <p className="text-sm font-bold text-obra-grafite">
                  Enviando {progresso.uf}: {fmt(progresso.feito)} de {fmt(progresso.total)} linhas
                </p>
                <div className="h-2.5 overflow-hidden rounded-full bg-obra-bege">
                  <div
                    className="h-full bg-obra-laranja transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              className="obra-btn w-full"
              disabled={!r.referencias.length || !!progresso || !mesParaData(mes)}
              onClick={() => void importar()}
            >
              Importar {mes.slice(5)}/{mes.slice(0, 4)} ·{" "}
              {desonerado ? "desonerado" : "não desonerado"}
            </button>
          </section>
        </>
      )}

      {feitos && (
        <section className="obra-card space-y-3 p-5" aria-label="Resultado">
          <p className="flex items-center gap-2 text-lg font-extrabold text-obra-grafite">
            <Check className="h-6 w-6 text-obra-ok" aria-hidden /> Base SINAPI importada
          </p>
          <ul className="space-y-1 text-sm">
            {feitos.map((f) => (
              <li key={f.uf}>
                <strong>{f.uf}:</strong> {fmt(f.insumos)} insumos, {fmt(f.composicoes)} composições,{" "}
                {fmt(f.itens)} itens analíticos
              </li>
            ))}
          </ul>
          {lido && lido.totalIgnoradas > 0 && (
            <p className="text-sm text-obra-suave">
              {fmt(lido.totalIgnoradas)} linhas ignoradas (títulos, totais e linhas sem código).
            </p>
          )}
          <Link to="/configuracoes/sinapi" className="obra-btn w-full">
            Consultar a base
          </Link>
        </section>
      )}
    </div>
  );
}
