import { useState } from "react";
import { FileText } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { AcoesPdf } from "@/components/AcoesPdf";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarLocais } from "@/lib/empreendimentos-store";
import { caminhoDoLocal, nomeDoCaminho, type Empreendimento } from "@/lib/empreendimentos";
import {
  inicioDaObra,
  lerDiarioPorId,
  listarDiarios,
  type DiarioCompleto,
} from "@/lib/diario-store";
import { fimDoMes, hojeLocal, rotuloMes } from "@/lib/last-planner";
import type { ContextoPdfRdo, RdoParaPdf } from "@/lib/diario-pdf";
import { quadradoJpeg } from "@/lib/imagens";

// Foto do Storage (link temporário) em JPEG quadrado (recorte central, sem esticar) para o PDF;
// sem internet ou imagem ilegível, segue sem a foto.
async function paraDataUrl(url: string): Promise<string | null> {
  try {
    return await quadradoJpeg(await (await fetch(url)).blob());
  } catch {
    return null;
  }
}

async function prepararRdo(c: DiarioCompleto): Promise<RdoParaPdf> {
  const fotos = await Promise.all(
    c.fotos.map(async (f) => ({ data: await paraDataUrl(f.url), legenda: f.legenda })),
  );
  const { estoqueDoDiaDaObra } = await import("@/lib/estoque-store");
  const estoqueDia = await estoqueDoDiaDaObra(c.diario.empreendimento_id, c.diario.data).catch(
    () => [],
  );
  // Agenda e Tarefas (se ligado em Configurações › Diário de obra e o módulo estiver no plano)
  const agendaDia = await (async () => {
    const { lerConfigRdo } = await import("@/lib/diario-store");
    if (!(await lerConfigRdo().catch(() => null))?.agendaTarefas) return undefined;
    const [{ agendaDoDiaDaObra, listarPessoas }, { agendaParaRdo }] = await Promise.all([
      import("@/lib/tarefas-store"),
      import("@/lib/tarefas"),
    ]);
    const [d, ps] = await Promise.all([
      agendaDoDiaDaObra(c.diario.empreendimento_id, c.diario.data),
      listarPessoas().catch(() => []),
    ]);
    return agendaParaRdo(d.eventos, d.concluidas, (id) => ps.find((p) => p.id === id)?.nome ?? "");
  })().catch(() => undefined);
  return {
    ...c,
    fotosData: fotos.filter((f): f is { data: string; legenda: string } => !!f.data),
    estoqueDia,
    ...(agendaDia ? { agendaDia } : {}),
  };
}

async function contexto(emp: Empreendimento, empresa: string): Promise<ContextoPdfRdo> {
  const [emps, locais, inicio] = await Promise.all([
    listarEmpreiteiros().catch(() => []),
    listarLocais([emp.id]).catch(() => []),
    inicioDaObra(emp.id).catch(() => null),
  ]);
  return {
    empresa,
    empreendimento: emp.nome,
    endereco: emp.endereco ?? "",
    inicioObra: inicio,
    emissao: hojeLocal(),
    nomeEmpreiteiro: (id) => emps.find((e) => e.id === id)?.nome ?? "Empreiteiro",
    nomeLocal: (id) => nomeDoCaminho(caminhoDoLocal(locais, id)) || "—",
  };
}

// PDF de um RDO (na tela do dia).
export function PdfDoRdo({
  empreendimento,
  diario,
}: {
  empreendimento: Empreendimento;
  diario: DiarioCompleto;
}) {
  const perfil = usePerfil();
  const gerar = async () => {
    const { gerarPdfRdo } = await import("@/lib/diario-pdf");
    const atual = (await lerDiarioPorId(diario.diario.id)) ?? diario;
    return gerarPdfRdo(
      [await prepararRdo(atual)],
      await contexto(empreendimento, perfil.empresaNome),
    );
  };
  return (
    <AcoesPdf
      nome={`RDO ${empreendimento.nome} ${diario.diario.data}.pdf`.replace(/[\\/:*?"<>|]/g, "")}
      titulo={`RDO nº ${diario.diario.numero} — ${empreendimento.nome}`}
      gerar={gerar}
    />
  );
}

// PDF do mês (no calendário): resumo + todos os RDOs do mês.
export function BaixarPdfPeriodo({
  empreendimento,
  mes,
}: {
  empreendimento: Empreendimento;
  mes: string;
}) {
  const perfil = usePerfil();
  const [aberto, setAberto] = useState(false);
  const gerar = async () => {
    const { gerarPdfRdo } = await import("@/lib/diario-pdf");
    const lista = await listarDiarios(empreendimento.id, mes, fimDoMes(mes));
    const completos = (await Promise.all(lista.map((d) => lerDiarioPorId(d.id)))).filter(
      (x): x is DiarioCompleto => !!x,
    );
    const rdos = await Promise.all(completos.map(prepararRdo));
    return gerarPdfRdo(rdos, await contexto(empreendimento, perfil.empresaNome), mes);
  };
  if (!aberto)
    return (
      <button
        type="button"
        className="obra-btn-claro w-full text-sm"
        onClick={() => setAberto(true)}
      >
        <FileText className="h-5 w-5" aria-hidden /> PDF do mês ({rotuloMes(mes)})
      </button>
    );
  return (
    <AcoesPdf
      nome={`RDO ${empreendimento.nome} ${mes.slice(0, 7)}.pdf`.replace(/[\\/:*?"<>|]/g, "")}
      titulo={`Diário de obra ${rotuloMes(mes)} — ${empreendimento.nome}`}
      gerar={gerar}
      rotuloGerar="Gerar PDF do mês"
    />
  );
}
