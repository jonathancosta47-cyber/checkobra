// Formulário completo do evento (nova reunião e edição de qualquer compromisso): título, tipo,
// modelo de reunião, dia e horário (ou dia inteiro), local, link, obra, pauta, repetição semanal,
// lembretes e convidados internos (pessoas e equipes) e externos (nome + e-mail). Avisa conflito
// de horário dos convidados internos.
import { useEffect, useMemo, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import type { Empreendimento } from "@/lib/empreendimentos";
import { dataEmBrasilia, lerRecorrencia } from "@/lib/tarefas";
import { horaEmBrasilia, instante } from "@/lib/agenda";
import { MODELOS_REUNIAO, modelo, type ModeloReuniao } from "@/lib/atas";
import {
  adicionarParticipantes,
  atualizarEvento,
  avisoDoEnvio,
  enviarConvites,
  criarEvento,
  ocupados,
  removerParticipante,
  type Equipe,
  type EventoComParticipantes,
  type EventoRow,
  type NovoParticipante,
  type Pessoa,
} from "@/lib/tarefas-store";
import { TIPOS_EVENTO } from "./NovoCompromisso";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const LEMBRETES = [
  { v: 10, l: "10 min" },
  { v: 30, l: "30 min" },
  { v: 60, l: "1 h" },
  { v: 1440, l: "1 dia" },
];
const emailValido = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());

export function FormEvento({
  emp,
  evento,
  pessoas,
  equipes,
  eu,
  hoje,
  reuniao,
  onCancelar,
  onSalvo,
}: {
  emp: Empreendimento;
  evento: EventoComParticipantes | null; // null = novo
  pessoas: Pessoa[];
  equipes: Equipe[];
  eu: string;
  hoje: string;
  reuniao?: boolean; // novo: já começa como reunião (aba Reuniões)
  onCancelar: () => void;
  onSalvo: (e: EventoRow, aviso?: string) => void; // aviso: resultado do envio dos convites
}) {
  const rec = lerRecorrencia(evento?.recorrencia);
  const [titulo, setTitulo] = useState(evento?.titulo ?? "");
  const [tipo, setTipo] = useState(evento?.tipo ?? (reuniao ? "reuniao" : "compromisso"));
  const [modeloR, setModeloR] = useState<string>(
    evento?.modelo_reuniao ?? (reuniao ? "obra_semanal" : ""),
  );
  const [dia, setDia] = useState(evento ? dataEmBrasilia(evento.inicio) : hoje);
  const [diaInteiro, setDiaInteiro] = useState(evento?.dia_inteiro ?? false);
  const [ini, setIni] = useState(evento ? horaEmBrasilia(evento.inicio) : "08:00");
  const [fim, setFim] = useState(evento ? horaEmBrasilia(evento.fim) : "09:00");
  const [local, setLocal] = useState(evento?.local ?? "");
  const [link, setLink] = useState(evento?.link ?? "");
  const [pauta, setPauta] = useState(
    evento?.pauta ?? (reuniao ? (modelo("obra_semanal")?.pauta.join("\n") ?? "") : ""),
  );
  const [daObra, setDaObra] = useState(evento ? !!evento.empreendimento_id : true);
  const [repete, setRepete] = useState(!!rec);
  const [diasRep, setDiasRep] = useState<number[]>(rec?.dias_semana ?? []);
  const [ateRep, setAteRep] = useState(rec?.ate ?? "");
  const [lembretes, setLembretes] = useState<number[]>(evento?.lembretes ?? [1440, 30]);
  const atuais = evento?.participantes ?? [];
  const [pessoasSel, setPessoasSel] = useState<string[]>(
    atuais.filter((p) => p.perfil_id).map((p) => p.perfil_id!),
  );
  const [equipesSel, setEquipesSel] = useState<string[]>(
    atuais.filter((p) => p.equipe_id).map((p) => p.equipe_id!),
  );
  const [externos, setExternos] = useState<{ id?: string; nome: string; email: string }[]>(
    atuais
      .filter((p) => !p.perfil_id && !p.equipe_id)
      .map((p) => ({ id: p.id, nome: p.nome, email: p.email })),
  );
  const [novoExt, setNovoExt] = useState({ nome: "", email: "" });
  const [conflitos, setConflitos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const inicioIso = diaInteiro ? instante(dia, "00:00") : instante(dia, ini);
  const fimIso = diaInteiro ? instante(dia, "23:59") : instante(dia, fim);
  const quem = useMemo(() => {
    const s = new Set([eu, ...pessoasSel]);
    for (const e of equipes) if (equipesSel.includes(e.id)) for (const m of e.membros) s.add(m);
    return [...s];
  }, [eu, pessoasSel, equipesSel, equipes]);
  useEffect(() => {
    if (!dia || (!diaInteiro && fim <= ini)) return setConflitos([]);
    let vivo = true;
    void ocupados(quem, inicioIso, fimIso)
      .then((r) => {
        if (!vivo) return;
        // o próprio evento (em edição) não conta como conflito
        const proprio = evento
          ? r.filter((x) => !(x.inicio === evento.inicio && x.fim === evento.fim))
          : r;
        setConflitos([...new Set(proprio.map((x) => x.perfil_id))]);
      })
      .catch(() => vivo && setConflitos([]));
    return () => {
      vivo = false;
    };
  }, [quem, inicioIso, fimIso, dia, diaInteiro, ini, fim, evento]);

  const trocarModelo = (v: string) => {
    setModeloR(v);
    const m = modelo(v);
    if (!m) return;
    if (!titulo.trim() || MODELOS_REUNIAO.some((x) => x.titulo === titulo)) setTitulo(m.titulo);
    if (!pauta.trim() || MODELOS_REUNIAO.some((x) => x.pauta.join("\n") === pauta))
      setPauta(m.pauta.join("\n"));
  };

  const adicionarExterno = () => {
    if (!novoExt.nome.trim() || !emailValido(novoExt.email))
      return setErro("Informe o nome e um e-mail válido.");
    if (externos.some((x) => x.email.toLowerCase() === novoExt.email.trim().toLowerCase()))
      return setErro("Esse e-mail já foi convidado.");
    setExternos([...externos, { nome: novoExt.nome.trim(), email: novoExt.email.trim() }]);
    setNovoExt({ nome: "", email: "" });
    setErro("");
  };

  const salvar = async () => {
    if (!titulo.trim()) return setErro("Dê um título.");
    if (!diaInteiro && fim <= ini) return setErro("O fim é antes do início.");
    if (novoExt.nome.trim() || novoExt.email.trim())
      return setErro("Toque em “Adicionar” no convidado externo (ou apague os campos).");
    setOcupado(true);
    setErro("");
    try {
      const recorrencia = repete
        ? ({
            freq: "semanal",
            intervalo: 1,
            dias_semana: diasRep.length ? diasRep : [new Date(`${dia}T12:00:00Z`).getUTCDay()],
            ate: ateRep || null,
          } as unknown as Json)
        : null;
      const campos = {
        titulo: titulo.trim(),
        tipo,
        inicio: inicioIso,
        fim: fimIso,
        dia_inteiro: diaInteiro,
        local,
        link,
        pauta,
        lembretes,
        recorrencia,
        empreendimento_id: daObra ? emp.id : null,
        modelo_reuniao: tipo === "reuniao" && modeloR ? (modeloR as ModeloReuniao) : null,
      };
      let salvo: EventoRow;
      if (evento) {
        await atualizarEvento(evento.id, campos);
        salvo = { ...evento, ...campos };
      } else salvo = await criarEvento({ ...campos, organizador_id: eu });
      // convidados: tira os removidos e põe os novos
      const remover = atuais.filter(
        (p) =>
          (p.perfil_id && !pessoasSel.includes(p.perfil_id)) ||
          (p.equipe_id && !equipesSel.includes(p.equipe_id)) ||
          (!p.perfil_id && !p.equipe_id && !externos.some((x) => x.id === p.id)),
      );
      for (const p of remover) await removerParticipante(p.id);
      const novos: NovoParticipante[] = [
        ...pessoasSel
          .filter((id) => id !== eu && !atuais.some((p) => p.perfil_id === id))
          .map((perfil_id) => ({ perfil_id })),
        ...equipesSel
          .filter((id) => !atuais.some((p) => p.equipe_id === id))
          .map((equipe_id) => ({ equipe_id })),
        ...externos.filter((x) => !x.id).map((x) => ({ nome: x.nome, email: x.email })),
      ];
      const inseridos = await adicionarParticipantes(salvo.id, novos);
      // convites por e-mail (com .ics): novo → todos; mudou dia/horário/repetição → remarcado para
      // todos; só convidados novos → convite para eles
      const mudouHorario =
        !!evento &&
        (evento.inicio !== campos.inicio ||
          evento.fim !== campos.fim ||
          evento.dia_inteiro !== campos.dia_inteiro ||
          JSON.stringify(evento.recorrencia ?? null) !== JSON.stringify(campos.recorrencia));
      let aviso = "";
      try {
        if (!evento) {
          if (inseridos.length)
            aviso = avisoDoEnvio(await enviarConvites(salvo.id, "novo"), "Convite enviado");
        } else if (mudouHorario) {
          aviso = avisoDoEnvio(await enviarConvites(salvo.id, "remarcado"), "Remarcação avisada");
        } else if (inseridos.length) {
          aviso = avisoDoEnvio(
            await enviarConvites(
              salvo.id,
              "novo",
              inseridos.map((p) => p.id),
            ),
            "Convite enviado",
          );
        }
      } catch (x) {
        aviso = `Salvo, mas o convite por e-mail falhou: ${x instanceof Error ? x.message : ""}`;
      }
      onSalvo(salvo, aviso);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
      setOcupado(false);
    }
  };

  const nome = (id: string) =>
    id === eu ? "Você" : (pessoas.find((p) => p.id === id)?.nome ?? "");
  const chip = (on: boolean) =>
    `min-h-9 rounded-full border px-3 text-xs font-bold ${
      on
        ? "border-obra-marca bg-obra-marca text-obra-dourado-claro"
        : "border-obra-borda text-obra-suave"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obra-grafite/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={evento ? "Editar compromisso" : reuniao ? "Nova reunião" : "Novo compromisso"}
      onKeyDown={(e) => e.key === "Escape" && !ocupado && onCancelar()}
    >
      <div className="max-h-[94vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-obra-card p-4 sm:rounded-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 font-extrabold text-obra-grafite">
            {evento ? "Editar" : reuniao ? "Nova reunião" : "Novo compromisso"}
          </h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onCancelar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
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
          {tipo === "reuniao" && (
            <label className="obra-label">
              Modelo
              <select
                className="obra-input mt-1"
                value={modeloR}
                onChange={(e) => trocarModelo(e.target.value)}
              >
                <option value="">Sem modelo</option>
                {MODELOS_REUNIAO.map((m) => (
                  <option key={m.v} value={m.v}>
                    {m.l}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label className="obra-label">
          Título
          <input
            className="obra-input mt-1"
            value={titulo}
            maxLength={200}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="obra-label col-span-3 sm:col-span-1">
            Dia
            <input
              type="date"
              className="obra-input mt-1"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
            />
          </label>
          {!diaInteiro && (
            <>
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
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-x-4">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={diaInteiro}
              onChange={(e) => setDiaInteiro(e.target.checked)}
            />
            Dia inteiro
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={repete}
              onChange={(e) => setRepete(e.target.checked)}
            />
            Repete toda semana
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={daObra}
              onChange={(e) => setDaObra(e.target.checked)}
            />
            Agenda da obra ({emp.nome})
          </label>
        </div>
        {repete && (
          <div className="space-y-2 rounded-2xl bg-obra-fundo p-2">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Dias da semana">
              {DIAS.map((d, i) => {
                const on = diasRep.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className={chip(on)}
                    onClick={() =>
                      setDiasRep(on ? diasRep.filter((x) => x !== i) : [...diasRep, i].sort())
                    }
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <label className="obra-label text-xs">
              Até (opcional)
              <input
                type="date"
                className="obra-input mt-1"
                value={ateRep}
                onChange={(e) => setAteRep(e.target.value)}
              />
            </label>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="obra-label">
            Local
            <input
              className="obra-input mt-1"
              value={local}
              maxLength={300}
              placeholder="Obra, sala ou endereço"
              onChange={(e) => setLocal(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Link da videochamada
            <input
              className="obra-input mt-1"
              value={link}
              maxLength={500}
              inputMode="url"
              placeholder="https://"
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
        </div>
        <label className="obra-label">
          Pauta (um assunto por linha)
          <textarea
            className="obra-input mt-1 min-h-24"
            value={pauta}
            maxLength={5000}
            onChange={(e) => setPauta(e.target.value)}
          />
        </label>
        <fieldset>
          <legend className="obra-label">Lembretes</legend>
          <div className="mt-1 flex flex-wrap gap-1">
            {LEMBRETES.map((l) => {
              const on = lembretes.includes(l.v);
              return (
                <button
                  key={l.v}
                  type="button"
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() =>
                    setLembretes(
                      on
                        ? lembretes.filter((x) => x !== l.v)
                        : [...lembretes, l.v].sort((a, b) => b - a),
                    )
                  }
                >
                  {l.l} antes
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="obra-label">Convidados da empresa</legend>
          <div className="mt-1 flex max-h-28 flex-wrap gap-1 overflow-y-auto">
            {pessoas
              .filter((p) => p.id !== eu)
              .map((p) => {
                const on = pessoasSel.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    className={chip(on)}
                    onClick={() =>
                      setPessoasSel(
                        on ? pessoasSel.filter((x) => x !== p.id) : [...pessoasSel, p.id],
                      )
                    }
                  >
                    {p.nome}
                  </button>
                );
              })}
          </div>
          {equipes.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {equipes
                .filter((e) => e.ativo)
                .map((e) => {
                  const on = equipesSel.includes(e.id);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      aria-pressed={on}
                      className={chip(on)}
                      onClick={() =>
                        setEquipesSel(
                          on ? equipesSel.filter((x) => x !== e.id) : [...equipesSel, e.id],
                        )
                      }
                    >
                      Equipe {e.nome}
                    </button>
                  );
                })}
            </div>
          )}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="obra-label">Convidados de fora (recebem por e-mail)</legend>
          {externos.length > 0 && (
            <ul className="space-y-1 text-sm">
              {externos.map((x) => (
                <li key={x.email} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    {x.nome} · <span className="text-obra-suave">{x.email}</span>
                  </span>
                  <button
                    type="button"
                    className="obra-icone-btn"
                    aria-label={`Tirar ${x.nome}`}
                    onClick={() => setExternos(externos.filter((y) => y !== x))}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-1">
            <input
              className="obra-input"
              placeholder="Nome"
              aria-label="Nome do convidado de fora"
              value={novoExt.nome}
              onChange={(e) => setNovoExt({ ...novoExt, nome: e.target.value })}
            />
            <input
              className="obra-input"
              placeholder="E-mail"
              aria-label="E-mail do convidado de fora"
              type="email"
              value={novoExt.email}
              onChange={(e) => setNovoExt({ ...novoExt, email: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && adicionarExterno()}
            />
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={adicionarExterno}
            >
              Adicionar
            </button>
          </div>
        </fieldset>
        {conflitos.length > 0 && (
          <p className="obra-aviso flex items-start gap-2 text-sm" role="status">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Já têm compromisso nesse horário: {conflitos.map(nome).filter(Boolean).join(", ")}.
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
          disabled={ocupado}
          onClick={() => void salvar()}
        >
          {ocupado
            ? "Salvando…"
            : evento
              ? "Salvar alterações"
              : reuniao
                ? "Marcar reunião"
                : "Criar"}
        </button>
      </div>
    </div>
  );
}
