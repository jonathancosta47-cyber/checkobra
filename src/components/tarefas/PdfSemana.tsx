// "PDF da semana": escolher a semana e o recorte (a obra, uma equipe ou uma pessoa) e gerar o PDF
// com agenda, tarefas, reuniões e indicadores. Baixa, compartilha ou envia por e-mail; a gerência
// agenda o envio automático (resumo por e-mail com o link para o PDF).
import { useEffect, useState } from "react";
import { CalendarClock, FileDown, Mail, Share2, Trash2, X } from "lucide-react";
import { gerencia } from "@/lib/fvs-db";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import { inicioDaSemana, somarDias } from "@/lib/last-planner";
import { baixarArquivo, compartilharArquivo } from "@/lib/pdf";
import { instante } from "@/lib/agenda";
import { decisoesDaAta, lerAssuntos } from "@/lib/atas";
import { montarSemana, nomeArquivoSemana, type TarefaSemana } from "@/lib/semana-tarefas";
import { agoraLocal } from "@/lib/tarefas";
import {
  alterarEnvioPdf,
  apagarEnvioPdf,
  criarEnvioPdf,
  enviarPdfSemanaEmail,
  listarEnviosPdf,
  paraBase64,
  type EnvioPdfRow,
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
  const [ocupado, setOcupado] = useState<"" | "baixar" | "compartilhar" | "email">("");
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

  const [para, setPara] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [aviso, setAviso] = useState("");
  const [envios, setEnvios] = useState<EnvioPdfRow[] | null>(null);
  const [diaAuto, setDiaAuto] = useState(5);
  const [horaAuto, setHoraAuto] = useState(17);
  const [paraAuto, setParaAuto] = useState("");
  useEffect(() => {
    if (!gerencia(perfil.papel)) return;
    void listarEnviosPdf()
      .then(setEnvios)
      .catch(() => setEnvios([]));
  }, [perfil.papel]);
  const mudarEnvio = async (p: Promise<unknown>) => {
    setErro("");
    try {
      await p;
      setEnvios(await listarEnviosPdf());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar o envio.");
    }
  };
  const enviarEmail = async () => {
    setOcupado("email");
    setErro("");
    setAviso("");
    try {
      const blob = await gerar();
      const r = await enviarPdfSemanaEmail({
        pdf: await paraBase64(blob),
        emails: emailsValidos(para),
        rotulo,
        inicio: semana,
        fim: somarDias(semana, 6),
        mensagem,
      });
      setAviso(
        r.configurado === false
          ? "O envio de e-mail ainda não está configurado (Resend). Baixe o PDF e envie por outro meio."
          : "PDF enviado por e-mail.",
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setOcupado("");
    }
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
        <details className="rounded-2xl bg-obra-fundo p-3">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold text-obra-grafite">
            <Mail className="h-4 w-4" aria-hidden /> Enviar por e-mail
          </summary>
          <div className="mt-2 space-y-2">
            <label className="obra-label text-sm">
              Para (e-mails separados por vírgula)
              <input
                className="obra-input mt-1"
                type="email"
                multiple
                value={para}
                placeholder="diretoria@empresa.com.br, cliente@…"
                onChange={(e) => setPara(e.target.value)}
              />
            </label>
            <label className="obra-label text-sm">
              Mensagem (opcional)
              <textarea
                className="obra-input mt-1 min-h-16"
                value={mensagem}
                maxLength={2000}
                onChange={(e) => setMensagem(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="obra-btn min-h-11 w-full"
              disabled={!!ocupado || !emailsValidos(para).length}
              onClick={() => void enviarEmail()}
            >
              {ocupado === "email" ? "Enviando…" : "Gerar e enviar o PDF"}
            </button>
          </div>
        </details>
        {gerencia(perfil.papel) && (
          <details className="rounded-2xl bg-obra-fundo p-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold text-obra-grafite">
              <CalendarClock className="h-4 w-4" aria-hidden /> Envio automático
            </summary>
            <div className="mt-2 space-y-2">
              {(envios ?? []).length > 0 && (
                <ul className="space-y-1 text-sm">
                  {(envios ?? []).map((e) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl bg-obra-card p-2"
                    >
                      <span className="min-w-0 flex-1">
                        <b>{e.rotulo}</b> · toda {DIAS[e.dia_semana]} às {e.hora}h
                        <span className="block truncate text-xs text-obra-suave">
                          {e.destinatarios.join(", ")}
                        </span>
                      </span>
                      <label className="flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          checked={e.ativo}
                          onChange={(x) =>
                            void mudarEnvio(alterarEnvioPdf(e.id, { ativo: x.target.checked }))
                          }
                        />
                        ativo
                      </label>
                      <button
                        type="button"
                        className="obra-icone-btn"
                        aria-label={`Excluir o envio de ${e.rotulo}`}
                        onClick={() => void mudarEnvio(apagarEnvioPdf(e.id))}
                      >
                        <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-obra-suave">
                Novo envio de “{rotulo}”: um resumo da semana por e-mail (concluídas, atrasadas e
                próxima semana) com o botão para abrir o PDF completo no app.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  className="obra-input"
                  aria-label="Dia da semana"
                  value={diaAuto}
                  onChange={(e) => setDiaAuto(Number(e.target.value))}
                >
                  {DIAS.map((d, i) => (
                    <option key={d} value={i}>
                      Toda {d}
                    </option>
                  ))}
                </select>
                <select
                  className="obra-input"
                  aria-label="Hora"
                  value={horaAuto}
                  onChange={(e) => setHoraAuto(Number(e.target.value))}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      às {h}h
                    </option>
                  ))}
                </select>
              </div>
              <input
                className="obra-input"
                aria-label="Destinatários do envio automático"
                placeholder="E-mails (separados por vírgula)"
                value={paraAuto}
                onChange={(e) => setParaAuto(e.target.value)}
              />
              <button
                type="button"
                className="obra-btn-claro min-h-11 w-full"
                disabled={!emailsValidos(paraAuto).length}
                onClick={() =>
                  void mudarEnvio(
                    criarEnvioPdf({
                      recorte_tipo: recorte.tipo,
                      recorte_id: recorte.tipo === "obra" ? emp.id : recorte.id,
                      rotulo,
                      dia_semana: diaAuto,
                      hora: horaAuto,
                      destinatarios: emailsValidos(paraAuto),
                    }),
                  ).then(() => setParaAuto(""))
                }
              >
                Agendar envio
              </button>
            </div>
          </details>
        )}
        {aviso && (
          <p role="status" className="obra-aviso">
            {aviso}
          </p>
        )}
      </div>
    </div>
  );
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const emailsValidos = (t: string) =>
  [...new Set(t.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()))].filter((x) =>
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x),
  );
