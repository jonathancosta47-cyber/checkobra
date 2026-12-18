// "+ Compromisso": título, tipo, dia e horário (ou dia inteiro), local, obra e convidados internos.
// Avisa quando um convidado já tem compromisso no horário.
import { useEffect, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  avisoDoEnvio,
  criarCompromisso,
  enviarConvites,
  ocupados,
  type EventoRow,
  type Pessoa,
} from "@/lib/tarefas-store";

export const TIPOS_EVENTO = [
  { v: "compromisso", l: "Compromisso" },
  { v: "reuniao", l: "Reunião" },
  { v: "visita", l: "Visita" },
  { v: "vistoria", l: "Vistoria" },
  { v: "prazo", l: "Prazo" },
  { v: "lembrete", l: "Lembrete" },
] as const;

const iso = (data: string, hora: string) => new Date(`${data}T${hora}:00`).toISOString();

export function NovoCompromisso({
  emp,
  pessoas,
  eu,
  hoje,
  inicial,
  onCancelar,
  onCriado,
}: {
  emp: Empreendimento;
  pessoas: Pessoa[];
  eu: string;
  hoje: string;
  inicial?: { titulo?: string; tipo?: string };
  onCancelar: () => void;
  onCriado: (e: EventoRow, aviso?: string) => void;
}) {
  const [titulo, setTitulo] = useState(inicial?.titulo ?? "");
  const [tipo, setTipo] = useState<string>(inicial?.tipo ?? "compromisso");
  const [data, setData] = useState(hoje);
  const [diaInteiro, setDiaInteiro] = useState(false);
  const [ini, setIni] = useState("09:00");
  const [fim, setFim] = useState("10:00");
  const [local, setLocal] = useState("");
  const [daObra, setDaObra] = useState(true);
  const [convidados, setConvidados] = useState<string[]>([]);
  const [conflitos, setConflitos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const inicioIso = diaInteiro ? iso(data, "00:00") : iso(data, ini);
  const fimIso = diaInteiro ? iso(data, "23:59") : iso(data, fim);
  useEffect(() => {
    const quem = [eu, ...convidados];
    if (!data || (!diaInteiro && fim <= ini)) return setConflitos([]);
    let vivo = true;
    void ocupados(quem, inicioIso, fimIso)
      .then((r) => vivo && setConflitos([...new Set(r.map((x) => x.perfil_id))]))
      .catch(() => vivo && setConflitos([]));
    return () => {
      vivo = false;
    };
  }, [eu, convidados, inicioIso, fimIso, data, diaInteiro, ini, fim]);

  const criar = async () => {
    if (!titulo.trim()) return setErro("Dê um título ao compromisso.");
    if (!diaInteiro && fim <= ini) return setErro("O fim é antes do início.");
    setOcupado(true);
    setErro("");
    try {
      const e = await criarCompromisso({
        titulo,
        tipo,
        inicio: inicioIso,
        fim: fimIso,
        dia_inteiro: diaInteiro,
        local,
        empreendimento_id: daObra ? emp.id : null,
        organizador_id: eu,
        participantes: convidados,
      });
      let aviso = "";
      if (convidados.length)
        aviso = await enviarConvites(e.id, "novo")
          .then((r) => avisoDoEnvio(r, "Convite enviado"))
          .catch(
            (x: unknown) =>
              `Criado, mas o convite por e-mail falhou: ${x instanceof Error ? x.message : ""}`,
          );
      onCriado(e, aviso);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível criar.");
      setOcupado(false);
    }
  };
  const nome = (id: string) =>
    id === eu ? "Você" : (pessoas.find((p) => p.id === id)?.nome ?? "");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Novo compromisso"
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onCancelar()}
    >
      <div className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">Novo compromisso</h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onCancelar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <label className="obra-label">
          Título
          <input
            className="obra-input mt-1"
            value={titulo}
            maxLength={200}
            autoFocus
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="obra-label">
            Tipo
            <select
              className="obra-input mt-1"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
            >
              {TIPOS_EVENTO.map((t) => (
                <option key={t.v} value={t.v}>
                  {t.l}
                </option>
              ))}
            </select>
          </label>
          <label className="obra-label">
            Dia
            <input
              type="date"
              className="obra-input mt-1"
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={diaInteiro}
            onChange={(e) => setDiaInteiro(e.target.checked)}
          />
          Dia inteiro
        </label>
        {!diaInteiro && (
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Início
              <input
                type="time"
                className="obra-input mt-1"
                value={ini}
                onChange={(e) => setIni(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Fim
              <input
                type="time"
                className="obra-input mt-1"
                value={fim}
                onChange={(e) => setFim(e.target.value)}
              />
            </label>
          </div>
        )}
        <label className="obra-label">
          Local (obra, sala, endereço ou link)
          <input
            className="obra-input mt-1"
            value={local}
            maxLength={300}
            onChange={(e) => setLocal(e.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={daObra}
            onChange={(e) => setDaObra(e.target.checked)}
          />
          Aparece na agenda da obra {emp.nome}
        </label>
        <fieldset>
          <legend className="obra-label">Convidados</legend>
          <div className="mt-1 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
            {pessoas
              .filter((p) => p.id !== eu)
              .map((p) => {
                const on = convidados.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    className={`min-h-9 rounded-full border px-3 text-xs font-bold ${
                      on
                        ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
                        : "border-obra-borda text-obra-suave"
                    }`}
                    onClick={() =>
                      setConvidados(
                        on ? convidados.filter((x) => x !== p.id) : [...convidados, p.id],
                      )
                    }
                  >
                    {p.nome}
                  </button>
                );
              })}
          </div>
        </fieldset>
        {conflitos.length > 0 && (
          <p className="obra-aviso flex items-start gap-2 text-sm" role="status">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Já têm compromisso nesse horário: {conflitos.map(nome).join(", ")}.
          </p>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="obra-btn min-h-12 w-full"
          disabled={ocupado || !titulo.trim()}
          onClick={() => void criar()}
        >
          {ocupado ? "Criando…" : "Criar compromisso"}
        </button>
      </div>
    </div>
  );
}
