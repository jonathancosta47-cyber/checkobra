// "PDF da semana": escolher a semana e o recorte (a obra, uma equipe ou uma pessoa) e gerar o PDF
// com agenda, tarefas, reuniões e indicadores. Baixa ou compartilha (o envio por e-mail e o
// agendamento entram com os e-mails).
import { useState } from "react";
import { FileDown, Share2, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { inicioDaSemana, somarDias } from "@/lib/last-planner";
import { baixarArquivo, compartilharArquivo } from "@/lib/pdf";
import { instante } from "@/lib/agenda";
import { decisoesDaAta, lerAssuntos } from "@/lib/atas";
import { montarSemana, nomeArquivoSemana, type TarefaSemana } from "@/lib/semana-tarefas";
import { agoraLocal } from "@/lib/tarefas";
import {
  atasDoPeriodo,
  eventosDaAgenda,
  tarefasParaSemana,
  type Equipe,
  type Pessoa,
} from "@/lib/tarefas-store";

type Recorte = { tipo: "obra" } | { tipo: "equipe"; id: string } | { tipo: "pessoa"; id: string };

export function PdfSemana({
  emp,
  pessoas,
  equipes,
  onFechar,
}: {
  emp: Empreendimento;
  pessoas: Pessoa[];
  equipes: Equipe[];
  onFechar: () => void;
}) {
  const perfil = usePerfil();
  const agora = agoraLocal();
  const [semana, setSemana] = useState(inicioDaSemana(agora.data));
  const [recorte, setRecorte] = useState<Recorte>({ tipo: "obra" });
  const [ocupado, setOcupado] = useState<"" | "baixar" | "compartilhar">("");
  const [erro, setErro] = useState("");
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "";
  const nomeEquipe = (id: string | null) => equipes.find((e) => e.id === id)?.nome ?? "";
  const rotulo =
    recorte.tipo === "obra"
      ? `Obra: ${emp.nome}`
      : recorte.tipo === "equipe"
        ? `Equipe ${nomeEquipe(recorte.id)}`
        : nome(recorte.id);

  const gerar = async () => {
    const fim = somarDias(semana, 6);
    const [tarefas, eventos, atas] = await Promise.all([
      tarefasParaSemana(instante(semana, "00:00")),
      eventosDaAgenda(instante(semana, "00:00"), instante(fim, "23:59")),
      atasDoPeriodo(instante(semana, "00:00"), instante(fim, "23:59")),
    ]);
    const membros =
      recorte.tipo === "equipe"
        ? new Set(equipes.find((e) => e.id === recorte.id)?.membros ?? [])
        : null;
    const daTarefa = (t: (typeof tarefas)[number]) =>
      recorte.tipo === "obra"
        ? t.empreendimento_id === emp.id
        : recorte.tipo === "equipe"
          ? t.equipe_id === recorte.id || (!!t.responsavel_id && !!membros?.has(t.responsavel_id))
          : t.responsavel_id === recorte.id;
    const doEvento = (e: (typeof eventos)[number]) =>
      recorte.tipo === "obra"
        ? e.empreendimento_id === emp.id
        : recorte.tipo === "equipe"
          ? e.participantes.some(
              (p) => p.equipe_id === recorte.id || (!!p.perfil_id && !!membros?.has(p.perfil_id)),
            ) ||
            (!!e.organizador_id && !!membros?.has(e.organizador_id))
          : e.organizador_id === recorte.id ||
            e.participantes.some((p) => p.perfil_id === recorte.id);
    const ids = new Set(eventos.filter(doEvento).map((e) => e.id));
    const dados = montarSemana(
      semana,
      {
        tarefas: tarefas.filter(daTarefa).map((t): TarefaSemana => ({
          ...t,
          responsavel: nome(t.responsavel_id),
          equipe: nomeEquipe(t.equipe_id),
          quadro: t.quadro,
        })),
        eventos: eventos.filter(doEvento),
        reunioes: atas
          .filter(
            (r) => ids.has(r.id) || (recorte.tipo === "obra" && r.empreendimento_id === emp.id),
          )
          .map((r) => {
            const a = Array.isArray(r.tar_atas) ? r.tar_atas[0] : r.tar_atas;
            return {
              titulo: r.titulo,
              inicio: r.inicio,
              status: a?.status ?? "",
              decisoes: a ? decisoesDaAta(lerAssuntos(a.assuntos)) : [],
              itens: (a?.tar_ata_itens ?? []).map((i) => ({
                descricao: i.descricao,
                responsavel: nome(i.responsavel_id),
                prazo: i.prazo,
              })),
            };
          }),
      },
      agora,
    );
    const { gerarPdfSemana } = await import("@/lib/tarefas-pdf");
    return gerarPdfSemana(dados, {
      empresa: perfil.empresaNome,
      recorte: rotulo,
      emissao: agora.data,
    });
  };

  const executar = async (qual: "baixar" | "compartilhar") => {
    setOcupado(qual);
    setErro("");
    try {
      const blob = await gerar();
      const arquivo = nomeArquivoSemana(rotulo, semana);
      if (qual === "baixar") baixarArquivo(blob, arquivo);
      else await compartilharArquivo(blob, arquivo, `Semana — ${rotulo}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
    } finally {
      setOcupado("");
    }
  };

  const valor = recorte.tipo === "obra" ? "obra" : `${recorte.tipo}:${recorte.id}`;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="PDF da semana"
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onFechar()}
    >
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">PDF da semana</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <label className="obra-label">
          Semana (qualquer dia dela)
          <input
            type="date"
            className="obra-input mt-1"
            value={semana}
            onChange={(e) => e.target.value && setSemana(inicioDaSemana(e.target.value))}
          />
        </label>
        <p className="-mt-2 text-xs text-obra-suave">
          De {semana.slice(8, 10)}/{semana.slice(5, 7)} a {somarDias(semana, 6).slice(8, 10)}/
          {somarDias(semana, 6).slice(5, 7)}
        </p>
        <label className="obra-label">
          De quem
          <select
            className="obra-input mt-1"
            value={valor}
            onChange={(e) => {
              const [tipo, id] = e.target.value.split(":");
              setRecorte(
                tipo === "equipe"
                  ? { tipo, id: id! }
                  : tipo === "pessoa"
                    ? { tipo, id: id! }
                    : { tipo: "obra" },
              );
            }}
          >
            <option value="obra">A obra ({emp.nome})</option>
            <optgroup label="Equipes">
              {equipes.map((e) => (
                <option key={e.id} value={`equipe:${e.id}`}>
                  {e.nome}
                </option>
              ))}
            </optgroup>
            <optgroup label="Pessoas">
              {pessoas.map((p) => (
                <option key={p.id} value={`pessoa:${p.id}`}>
                  {p.nome}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="obra-btn min-h-12"
            disabled={!!ocupado}
            onClick={() => void executar("baixar")}
          >
            <FileDown className="h-5 w-5" aria-hidden />{" "}
            {ocupado === "baixar" ? "Gerando…" : "Baixar"}
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-12"
            disabled={!!ocupado}
            onClick={() => void executar("compartilhar")}
          >
            <Share2 className="h-5 w-5" aria-hidden />{" "}
            {ocupado === "compartilhar" ? "Gerando…" : "Compartilhar"}
          </button>
        </div>
        <p className="text-xs text-obra-suave">
          Envio por e-mail e envio automático (ex.: toda sexta às 17h) entram com a etapa dos
          e-mails.
        </p>
      </div>
    </div>
  );
}
