import { useState } from "react";
import { Download, FileText, Share2, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { Pilulas } from "@/components/modulos";
import type { Empreendimento, Local } from "@/lib/empreendimentos";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import type { Planejamento } from "@/lib/last-planner-store";
import { dataBr, dataCurta, somarDias } from "@/lib/last-planner";
import {
  inicioDaSemanaEscolhida,
  montarPlanoSemanal,
  nomeArquivoPlano,
  type EscolhaSemana,
} from "@/lib/plano-semanal";
import { baixarArquivo, compartilharArquivo, podeCompartilharArquivo } from "@/lib/pdf";

const ESCOLHAS: { v: EscolhaSemana; l: string }[] = [
  { v: "esta", l: "Esta semana" },
  { v: "proxima", l: "Próxima semana" },
  { v: "data", l: "Escolher data" },
];

// Botão "Plano semanal (PDF)": escolhe a semana (sempre de segunda a domingo) e baixa ou compartilha.
export function PlanoSemanalPdf({
  emp,
  dados,
  locais,
  hoje,
}: {
  emp: Empreendimento;
  dados: Planejamento;
  locais: Local[];
  hoje: string;
}) {
  const perfil = usePerfil();
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<EscolhaSemana>("esta");
  const [data, setData] = useState(hoje);
  const [ocupado, setOcupado] = useState<"" | "baixar" | "compartilhar">("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const inicio = inicioDaSemanaEscolhida(escolha, hoje, data);
  const nome = nomeArquivoPlano(emp.nome, inicio);

  const gerar = async () => {
    const empreiteiros = await listarEmpreiteiros().catch(() => []);
    const plano = montarPlanoSemanal({ ...dados, locais, empreiteiros }, inicio, hoje);
    const { gerarPdfPlanoSemanal } = await import("@/lib/plano-semanal-pdf");
    return gerarPdfPlanoSemanal(plano, {
      empresa: perfil.empresaNome,
      empreendimento: emp.nome,
      emissao: hoje,
    });
  };

  const executar = async (qual: "baixar" | "compartilhar") => {
    setOcupado(qual);
    setErro("");
    setAviso("");
    try {
      const pdf = await gerar();
      if (qual === "baixar") {
        baixarArquivo(pdf, nome);
        setAviso("PDF baixado.");
      } else {
        const r = await compartilharArquivo(pdf, nome, `Plano semanal — ${emp.nome}`);
        if (r === "baixado") setAviso("Este aparelho não compartilha arquivos; o PDF foi baixado.");
      }
    } catch {
      setErro("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setOcupado("");
    }
  };

  if (!aberto)
    return (
      <button
        type="button"
        className="obra-btn-claro w-full text-sm"
        onClick={() => setAberto(true)}
        aria-expanded={false}
      >
        <FileText className="h-5 w-5" aria-hidden /> Plano semanal (PDF)
      </button>
    );

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Plano semanal em PDF">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold text-obra-grafite">Plano semanal (PDF)</h2>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Fechar"
          onClick={() => setAberto(false)}
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <Pilulas label="Semana do plano" opcoes={ESCOLHAS} valor={escolha} onChange={setEscolha} />
      {escolha === "data" && (
        <label className="block">
          <span className="obra-label">Qualquer dia da semana</span>
          <input
            type="date"
            className="obra-input"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </label>
      )}
      <p className="text-sm text-obra-suave" aria-live="polite">
        Semana de{" "}
        <strong className="text-obra-grafite">
          {dataCurta(inicio)} a {dataBr(somarDias(inicio, 6))}
        </strong>{" "}
        (segunda a domingo)
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="obra-btn text-sm"
          disabled={!!ocupado}
          onClick={() => executar("baixar")}
        >
          <Download className="h-5 w-5" aria-hidden />{" "}
          {ocupado === "baixar" ? "Gerando…" : "Baixar PDF"}
        </button>
        <button
          type="button"
          className="obra-btn-claro text-sm"
          disabled={!!ocupado}
          onClick={() => executar("compartilhar")}
          title={
            podeCompartilharArquivo()
              ? "Compartilhar pelo celular"
              : "Neste aparelho, o PDF é baixado"
          }
        >
          <Share2 className="h-5 w-5" aria-hidden />{" "}
          {ocupado === "compartilhar" ? "Gerando…" : "Compartilhar"}
        </button>
      </div>
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
    </section>
  );
}
