// Relatórios da obra: mensal de SST (PDF), vencimentos (Excel) e situação documental por
// empreiteiro (Excel). Os relatórios de cada registro (inspeção, PT, DDS, EPI, ocorrência) ficam no
// próprio registro.
import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { hojeLocal } from "@/lib/last-planner";
import { baixarArquivo } from "@/lib/pdf";
import {
  indicadoresSst,
  listarAcoes,
  listarDds,
  listarDocsEmpreiteira,
  listarDocsObra,
  listarInspecoes,
  listarOcorrencias,
  listarPts,
  listarTrabalhadores,
} from "@/lib/sst-store";

export function Relatorios({ obra }: { obra: string }) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const [mes, setMes] = useState(hojeLocal().slice(0, 7));
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const nomeObra = atual?.nome ?? "";
  const rodar = async (qual: string, f: () => Promise<void>) => {
    setOcupado(qual);
    setErro("");
    try {
      await f();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o relatório.");
    } finally {
      setOcupado("");
    }
  };
  const mensal = () =>
    rodar("mensal", async () => {
      const [ind, ins, ac, dds, pts, oc] = await Promise.all([
        indicadoresSst(obra),
        listarInspecoes(obra),
        listarAcoes(obra),
        listarDds(obra, `${mes}-01`),
        listarPts(obra),
        listarOcorrencias(obra),
      ]);
      if (!ind) throw new Error("Sem acesso aos indicadores desta obra.");
      const doMes = (d: string | null) => !!d && d.startsWith(mes);
      const { pdfMensal } = await import("@/lib/sst-pdf");
      const blob = await pdfMensal({
        empresa: perfil.empresaNome,
        obra: nomeObra,
        mes,
        ind,
        inspecoes: ins.filter((i) => doMes(i.data) && i.status !== "rascunho"),
        acoes: ac.filter((a) => a.status === "aberta" || a.status === "aguardando_verificacao"),
        dds: dds
          .filter((d) => doMes(d.data))
          .map((d) => ({ data: d.data, tema: d.tema, presentes: d.presentes.length })),
        pts: pts.filter((p) => doMes(p.inicio.slice(0, 10)) && p.status !== "rascunho"),
        ocorrencias: oc.filter((o) => doMes(o.data)),
      });
      baixarArquivo(blob, `sst-${mes}-${nomeObra.replace(/\W+/g, "-").toLowerCase()}.pdf`);
    });
  const vencimentos = () =>
    rodar("venc", async () => {
      const [t, d, e, emps] = await Promise.all([
        listarTrabalhadores(),
        listarDocsObra(obra),
        listarDocsEmpreiteira(),
        listarEmpreiteiros(),
      ]);
      const nomeEmp = new Map(emps.map((x) => [x.id, x.nome]));
      const { xlsxVencimentos } = await import("@/lib/sst-pdf");
      const blob = await xlsxVencimentos({
        hoje: hojeLocal(),
        trabalhadores: t
          .filter((x) => x.obras.includes(obra) && x.ativo)
          .map((x) => ({
            nome: x.nome,
            empresa: x.empreiteiro_id ? (nomeEmp.get(x.empreiteiro_id) ?? "") : "Próprio",
            situacao: x.situacao,
            docs: x.docs,
          })),
        docsObra: d,
        docsEmpreiteira: e.map((x) => ({ ...x, empreiteiro: nomeEmp.get(x.empreiteiro_id) ?? "" })),
      });
      baixarArquivo(blob, `sst-vencimentos-${hojeLocal()}.xlsx`);
    });
  const situacao = () =>
    rodar("emp", async () => {
      const [t, e, emps] = await Promise.all([
        listarTrabalhadores(),
        listarDocsEmpreiteira(),
        listarEmpreiteiros(),
      ]);
      const { xlsxSituacaoEmpreiteiros } = await import("@/lib/sst-pdf");
      const blob = await xlsxSituacaoEmpreiteiros({
        hoje: hojeLocal(),
        empreiteiros: emps
          .filter((x) => x.ativo)
          .map((x) => ({
            nome: x.nome,
            docs: e.filter((d) => d.empreiteiro_id === x.id),
            trabalhadores: t.filter((w) => w.empreiteiro_id === x.id && w.ativo),
          })),
      });
      baixarArquivo(blob, `sst-empreiteiros-${hojeLocal()}.xlsx`);
    });
  return (
    <section className="obra-card space-y-2 p-4" aria-label="Relatórios">
      <h3 className="font-extrabold text-obra-grafite">Relatórios</h3>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="month"
          className="obra-input w-40"
          aria-label="Mês"
          value={mes}
          onChange={(e) => setMes(e.target.value)}
        />
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!!ocupado}
          onClick={() => void mensal()}
        >
          <FileText className="h-4 w-4" aria-hidden />{" "}
          {ocupado === "mensal" ? "Gerando…" : "Relatório mensal (PDF)"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!!ocupado}
          onClick={() => void vencimentos()}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden />{" "}
          {ocupado === "venc" ? "Gerando…" : "Vencimentos (Excel)"}
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3 text-sm"
          disabled={!!ocupado}
          onClick={() => void situacao()}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden />{" "}
          {ocupado === "emp" ? "Gerando…" : "Situação por empreiteiro (Excel)"}
        </button>
      </div>
      <p className="text-xs text-obra-suave">
        Inspeção, PT/APR, lista de presença do DDS, ficha de EPI e investigação ficam no próprio
        registro.
      </p>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}
