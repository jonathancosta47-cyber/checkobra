// Anexo em PDF de um cartão do Kanban no visualizador (só leitura: as marcações ficam nos
// documentos com revisão, na aba Documentos).
import { useEffect, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { abrirAnexoPdf, baixarOriginal } from "@/lib/pdf-projetos-store";
import { VisualizadorPdf } from "./VisualizadorPdf";
import { ALTURA_VISUALIZADOR } from "./TelaDocumentoPdf";

export default function TelaAnexoPdf({ id }: { id: string }) {
  const router = useRouter();
  const [dados, setDados] = useState<Awaited<ReturnType<typeof abrirAnexoPdf>> | undefined>(
    undefined,
  );
  useEffect(() => {
    abrirAnexoPdf(id)
      .then(setDados)
      .catch(() => setDados(null));
  }, [id]);
  if (dados === undefined)
    return (
      <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        Carregando o anexo…
      </p>
    );
  if (!dados)
    return (
      <div className="obra-card relative z-10 -mt-7 space-y-3 p-5 text-center">
        <p className="font-bold text-obra-texto">Anexo não encontrado ou não é PDF.</p>
        <Link to="/projetos" className="obra-btn-claro">
          Voltar a Projetos
        </Link>
      </div>
    );
  return (
    <div className="relative z-10 -mt-7" style={{ height: ALTURA_VISUALIZADOR, minHeight: 420 }}>
      <VisualizadorPdf
        key={dados.anexo.id}
        url={dados.url}
        arquivo={dados.anexo.caminho}
        chaveEscala={`anexo:${dados.anexo.id}`}
        titulo={dados.anexo.nome}
        subtitulo="Anexo do cartão · só leitura"
        voltar={
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-obra-sobre-verde hover:bg-obra-verde-claro"
            aria-label="Voltar"
            onClick={() => router.history.back()}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
        }
        onBaixar={() =>
          void baixarOriginal(dados.anexo.caminho, dados.anexo.nome).then((u) => {
            window.location.href = u;
          })
        }
      />
    </div>
  );
}
