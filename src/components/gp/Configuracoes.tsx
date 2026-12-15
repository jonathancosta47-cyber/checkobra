// Configurações da Gestão de Pessoas: regras do ponto (tolerância, noturno, extras, intervalo,
// interjornada, fora da cerca, foto, offline, fechamento, banco de horas, retenção, termo de
// ciência), escalas, e da obra atual: CNOs, cerca virtual, horário do canteiro, fuso e totens.
import { useCallback, useEffect, useState } from "react";
import { Crosshair, MapPin, Plus, Trash2 } from "lucide-react";
import { Pilulas } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import {
  cargaSemanal,
  cnoFormatoValido,
  fmtMin,
  mascararCno,
  soDigitos,
  type DiaEscala,
  type Escala,
} from "@/lib/ponto";
import {
  coordenadasObra,
  apagarCerca,
  apagarCno,
  lerObraGp,
  listarCercas,
  listarCnos,
  listarEscalas,
  listarTotens,
  salvarCerca,
  salvarCno,
  salvarConfigGp,
  salvarInpi,
  salvarEscala,
  salvarObraGp,
  salvarTotem,
  type CercaRow,
  type CnoRow,
  type ConfigGp,
  type ObraGpRow,
  type TotemRow,
} from "@/lib/gp-store";
import { ehRh, SemObra } from "./comum";

type Secao = "obra" | "regras" | "escalas";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function Configuracoes({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const [secao, setSecao] = useState<Secao>("obra");
  return (
    <div className="space-y-3">
      <div className="obra-card p-3">
        <Pilulas
          label="Configurações"
          opcoes={[
            { v: "obra" as const, l: "Obra: CNO, cerca e totem" },
            ...(ehRh(perfil.papel)
              ? [
                  { v: "regras" as const, l: "Regras do ponto" },
                  { v: "escalas" as const, l: "Escalas" },
                ]
              : []),
          ]}
          valor={secao}
          onChange={setSecao}
        />
      </div>
      {secao === "obra" ? <Obra /> : secao === "regras" ? <Regras cfg={cfg} /> : <Escalas />}
    </div>
  );
}

// ───────────── regras ─────────────

function Regras({ cfg: inicial }: { cfg: ConfigGp }) {
  const [c, setC] = useState(inicial);
  const [ok, setOk] = useState("");
  const [erro, setErro] = useState("");
  const salvar = (campos: Partial<ConfigGp>) =>
    void salvarConfigGp(campos)
      .then(() => {
        setOk("Salvo.");
        setTimeout(() => setOk(""), 1500);
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível salvar."));
  const num = (k: keyof ConfigGp, rotulo: string, ajuda = "") => (
    <label className="obra-label">
      {rotulo}
      <input
        className="obra-input mt-1"
        inputMode="numeric"
        value={String(c[k] ?? "")}
        onChange={(e) => setC({ ...c, [k]: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })}
        onBlur={() => salvar({ [k]: c[k] } as Partial<ConfigGp>)}
      />
      {ajuda && <span className="mt-1 block text-[11px] font-normal text-obra-suave">{ajuda}</span>}
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-obra-bege p-3 text-xs text-obra-grafite">
        Estes valores são parâmetros: confira com o RH, o jurídico e a convenção coletiva da
        categoria. O app não decide a regra trabalhista.
      </p>
      {ok && <p className="text-sm font-bold text-obra-ok">{ok}</p>}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <section className="obra-card space-y-3 p-4">
        <h3 className="font-extrabold text-obra-grafite">Jornada</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {num(
            "tolerancia_marcacao_min",
            "Tolerância por marcação (min)",
            "CLT art. 58 §1º: até 5 min",
          )}
          {num("tolerancia_diaria_min", "Tolerância no dia (min)", "CLT art. 58 §1º: até 10 min")}
          {num("intervalo_minimo_min", "Intervalo mínimo (min)", "Jornada acima de 6 h")}
          {num("interjornada_min_h", "Interjornada mínima (h)", "CLT art. 66: 11 h")}
          {num("extra_pct_util", "Extra em dia útil (%)")}
          {num("extra_pct_folga", "Extra em folga/feriado (%)")}
          {num("adicional_noturno_pct", "Adicional noturno (%)")}
          <label className="obra-label">
            Noturno das
            <input
              type="time"
              className="obra-input mt-1"
              value={c.noturno_inicio.slice(0, 5)}
              onChange={(e) => setC({ ...c, noturno_inicio: e.target.value })}
              onBlur={() => salvar({ noturno_inicio: c.noturno_inicio })}
            />
          </label>
          <label className="obra-label">
            às
            <input
              type="time"
              className="obra-input mt-1"
              value={c.noturno_fim.slice(0, 5)}
              onChange={(e) => setC({ ...c, noturno_fim: e.target.value })}
              onBlur={() => salvar({ noturno_fim: c.noturno_fim })}
            />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={c.hora_noturna_reduzida}
            onChange={(e) => {
              setC({ ...c, hora_noturna_reduzida: e.target.checked });
              salvar({ hora_noturna_reduzida: e.target.checked });
            }}
          />
          Hora noturna reduzida (52'30", CLT art. 73 §1º)
        </label>
      </section>
      <section className="obra-card space-y-3 p-4">
        <h3 className="font-extrabold text-obra-grafite">Marcação</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="obra-label">
            Fora da área da obra
            <select
              className="obra-input mt-1"
              value={c.fora_da_cerca}
              onChange={(e) => {
                setC({ ...c, fora_da_cerca: e.target.value });
                salvar({ fora_da_cerca: e.target.value });
              }}
            >
              <option value="permitir">Permitir com justificativa</option>
              <option value="bloquear">Bloquear</option>
            </select>
          </label>
          <label className="obra-label">
            Foto na marcação
            <select
              className="obra-input mt-1"
              value={c.foto}
              onChange={(e) => {
                setC({ ...c, foto: e.target.value });
                salvar({ foto: e.target.value });
              }}
            >
              <option value="opcional">Opcional (sem reconhecimento facial)</option>
              <option value="desligada">Desligada</option>
            </select>
          </label>
          {num("offline_max_horas", "Aceitar marcação offline até (h)")}
          {num("dia_fechamento", "Dia do fechamento", "20 = período de 21 a 20; 31 = mês civil")}
        </div>
      </section>
      <section className="obra-card space-y-3 p-4">
        <h3 className="font-extrabold text-obra-grafite">Banco de horas e dados</h3>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={c.banco_horas}
            onChange={(e) => {
              setC({ ...c, banco_horas: e.target.checked });
              salvar({ banco_horas: e.target.checked });
            }}
          />
          Usar banco de horas (só com acordo individual ou coletivo)
        </label>
        <div className="grid grid-cols-2 gap-3">
          {c.banco_horas &&
            num(
              "banco_horas_meses",
              "Compensar em até (meses)",
              "CLT art. 59: 6 meses no acordo individual",
            )}
          {num(
            "retencao_meses",
            "Guardar os registros por (meses)",
            "Mínimo 60; confirme o prazo com o jurídico",
          )}
        </div>
      </section>
      <section className="obra-card space-y-2 p-4">
        <h3 className="font-extrabold text-obra-grafite">Registro do programa (REP-P)</h3>
        <p className="text-xs text-obra-suave">
          Número de registro do programa no INPI (só números). Vai no cabeçalho e no nome do AFD e
          no registro de REPs do AEJ. Sem ele, os arquivos saem só como prévia.
        </p>
        <input
          className="obra-input w-60"
          inputMode="numeric"
          aria-label="Registro no INPI"
          maxLength={17}
          value={c.rep_inpi ?? ""}
          onChange={(e) => setC({ ...c, rep_inpi: e.target.value.replace(/\D/g, "").slice(0, 17) })}
          onBlur={() =>
            void salvarInpi(c.rep_inpi ?? "")
              .then(() => setOk("Salvo."))
              .catch((e: unknown) =>
                setErro(e instanceof Error ? e.message : "Não foi possível salvar."),
              )
          }
        />
      </section>
      <section className="obra-card space-y-2 p-4">
        <h3 className="font-extrabold text-obra-grafite">Termo de ciência (LGPD)</h3>
        <p className="text-xs text-obra-suave">
          O trabalhador aceita antes da primeira marcação. Mudou o texto? Aumente a versão e todos
          aceitam de novo.
        </p>
        <textarea
          className="obra-input min-h-32 text-sm"
          value={c.termo_texto}
          onChange={(e) => setC({ ...c, termo_texto: e.target.value })}
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3"
            onClick={() => salvar({ termo_texto: c.termo_texto })}
          >
            Salvar texto
          </button>
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3"
            onClick={() => {
              if (window.confirm("Publicar nova versão? Todos aceitam de novo antes de marcar.")) {
                setC({ ...c, termo_versao: c.termo_versao + 1 });
                salvar({ termo_texto: c.termo_texto, termo_versao: c.termo_versao + 1 });
              }
            }}
          >
            Nova versão (atual: {c.termo_versao})
          </button>
        </div>
      </section>
    </div>
  );
}

// ───────────── escalas ─────────────

function Escalas() {
  const [lista, setLista] = useState<Awaited<ReturnType<typeof listarEscalas>>>([]);
  const [edit, setEdit] = useState<{ id: string | null; nome: string; escala: Escala } | null>(
    null,
  );
  const [erro, setErro] = useState("");
  const carregar = useCallback(
    () =>
      listarEscalas()
        .then(setLista)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const salvar = async () => {
    if (!edit?.nome.trim()) return setErro("Nome da escala?");
    try {
      await salvarEscala(edit.id, edit.nome, edit.escala);
      setEdit(null);
      setErro("");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };
  const diaDe = (dow: number): DiaEscala | undefined =>
    edit?.escala.tipo === "semanal" ? edit.escala.dias.find((d) => d.dow === dow) : undefined;
  const mudarDia = (dow: number, d: DiaEscala | null) =>
    setEdit((e) =>
      e && e.escala.tipo === "semanal"
        ? {
            ...e,
            escala: {
              ...e.escala,
              dias: [...e.escala.dias.filter((x) => x.dow !== dow), ...(d ? [d] : [])].sort(
                (a, b) => a.dow - b.dow,
              ),
            },
          }
        : e,
    );
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="obra-btn-claro min-h-11 px-3"
        onClick={() => setEdit({ id: null, nome: "", escala: { tipo: "semanal", dias: [] } })}
      >
        <Plus className="h-4 w-4" aria-hidden /> Escala personalizada
      </button>
      {edit && (
        <div className="obra-card space-y-2 border-obra-laranja p-3">
          <label className="obra-label">
            Nome
            <input
              className="obra-input mt-1"
              value={edit.nome}
              onChange={(e) => setEdit({ ...edit, nome: e.target.value })}
            />
          </label>
          <Pilulas
            label="Tipo"
            opcoes={[
              { v: "semanal" as const, l: "Semanal" },
              { v: "12x36" as const, l: "12x36" },
            ]}
            valor={edit.escala.tipo}
            onChange={(t) =>
              setEdit({
                ...edit,
                escala:
                  t === "semanal"
                    ? { tipo: "semanal", dias: [] }
                    : {
                        tipo: "12x36",
                        inicio_ciclo: new Date().toISOString().slice(0, 10),
                        entrada: "07:00",
                        saida: "19:00",
                        intervalo_min: 60,
                      },
              })
            }
          />
          {edit.escala.tipo === "semanal" ? (
            <ul className="space-y-1">
              {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                const d = diaDe(dow);
                return (
                  <li
                    key={dow}
                    className="grid grid-cols-[4rem_1fr_1fr_5rem] items-center gap-2 text-sm"
                  >
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={!!d}
                        onChange={(e) =>
                          mudarDia(
                            dow,
                            e.target.checked
                              ? { dow, entrada: "07:00", saida: "17:00", intervalo_min: 60 }
                              : null,
                          )
                        }
                      />
                      {DIAS[dow]}
                    </label>
                    <input
                      type="time"
                      aria-label={`Entrada ${DIAS[dow]}`}
                      className="obra-input"
                      disabled={!d}
                      value={d?.entrada ?? ""}
                      onChange={(e) => d && mudarDia(dow, { ...d, entrada: e.target.value })}
                    />
                    <input
                      type="time"
                      aria-label={`Saída ${DIAS[dow]}`}
                      className="obra-input"
                      disabled={!d}
                      value={d?.saida ?? ""}
                      onChange={(e) => d && mudarDia(dow, { ...d, saida: e.target.value })}
                    />
                    <input
                      className="obra-input"
                      aria-label={`Intervalo ${DIAS[dow]} (min)`}
                      inputMode="numeric"
                      disabled={!d}
                      value={d ? String(d.intervalo_min) : ""}
                      onChange={(e) =>
                        d &&
                        mudarDia(dow, {
                          ...d,
                          intervalo_min: Number(soDigitos(e.target.value)) || 0,
                        })
                      }
                    />
                  </li>
                );
              })}
              <li className="text-xs text-obra-suave">
                Total semanal: {fmtMin(cargaSemanal(edit.escala) ?? 0)} (entrada, saída e intervalo
                em minutos)
              </li>
            </ul>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Primeiro dia de trabalho do ciclo
                <input
                  type="date"
                  className="obra-input mt-1"
                  value={edit.escala.inicio_ciclo}
                  onChange={(e) =>
                    edit.escala.tipo === "12x36" &&
                    setEdit({ ...edit, escala: { ...edit.escala, inicio_ciclo: e.target.value } })
                  }
                />
              </label>
              <label className="obra-label">
                Intervalo (min)
                <input
                  className="obra-input mt-1"
                  inputMode="numeric"
                  value={String(edit.escala.intervalo_min)}
                  onChange={(e) =>
                    edit.escala.tipo === "12x36" &&
                    setEdit({
                      ...edit,
                      escala: {
                        ...edit.escala,
                        intervalo_min: Number(soDigitos(e.target.value)) || 0,
                      },
                    })
                  }
                />
              </label>
              <label className="obra-label">
                Entrada
                <input
                  type="time"
                  className="obra-input mt-1"
                  value={edit.escala.entrada}
                  onChange={(e) =>
                    edit.escala.tipo === "12x36" &&
                    setEdit({ ...edit, escala: { ...edit.escala, entrada: e.target.value } })
                  }
                />
              </label>
              <label className="obra-label">
                Saída
                <input
                  type="time"
                  className="obra-input mt-1"
                  value={edit.escala.saida}
                  onChange={(e) =>
                    edit.escala.tipo === "12x36" &&
                    setEdit({ ...edit, escala: { ...edit.escala, saida: e.target.value } })
                  }
                />
              </label>
            </div>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="obra-btn min-h-11 flex-1"
              onClick={() => void salvar()}
            >
              Salvar escala
            </button>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              onClick={() => setEdit(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {lista.map((e) => (
          <li key={e.id} className="obra-card flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-obra-grafite">{e.nome}</span>
              <span className="text-xs text-obra-suave">
                {e.regra.tipo === "12x36"
                  ? `12x36 · ${e.regra.entrada}–${e.regra.saida}`
                  : `${fmtMin(cargaSemanal(e.regra) ?? 0)} por semana`}
                {!e.ativa && " · inativa"}
              </span>
            </span>
            <button
              type="button"
              className="obra-link min-h-11"
              onClick={() => setEdit({ id: e.id, nome: e.nome, escala: e.regra })}
            >
              Editar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────── obra: CNO, cerca, horário e totens ─────────────

function Obra() {
  const { atual } = useEmpreendimentos();
  const [cnos, setCnos] = useState<CnoRow[]>([]);
  const [cercas, setCercas] = useState<CercaRow[]>([]);
  const [totens, setTotens] = useState<TotemRow[]>([]);
  const [obra, setObra] = useState<
    Pick<ObraGpRow, "abertura" | "fechamento" | "fuso" | "cno_padrao_id">
  >({
    abertura: "06:30",
    fechamento: "18:00",
    fuso: "America/Sao_Paulo",
    cno_padrao_id: null,
  });
  const [novoCno, setNovoCno] = useState("");
  const [descCno, setDescCno] = useState("");
  const [cerca, setCerca] = useState<{
    id: string | null;
    tipo: "circulo" | "poligono";
    lat: string;
    lng: string;
    raio: string;
    pontos: { lat: number; lng: number }[];
    cno: string;
    nome: string;
  } | null>(null);
  const [ok, setOk] = useState("");
  const [erro, setErro] = useState("");
  const id = atual?.id ?? null;
  const [centro, setCentro] = useState<{ lat: number; lng: number } | null>(null);
  const carregar = useCallback(async () => {
    if (!id) return;
    coordenadasObra(id)
      .then(setCentro)
      .catch(() => setCentro(null));
    const [c, k, t, o] = await Promise.all([
      listarCnos(),
      listarCercas(id),
      listarTotens(),
      lerObraGp(id),
    ]);
    setCnos(c.filter((x) => x.empreendimento_id === id));
    setCercas(k);
    setTotens(t.filter((x) => x.empreendimento_id === id));
    if (o) setObra(o);
  }, [id]);
  useEffect(() => {
    void carregar().catch((e: unknown) =>
      setErro(e instanceof Error ? e.message : "Erro ao carregar."),
    );
  }, [carregar]);
  if (!atual || !id) return <SemObra />;
  const fazer = (p: Promise<unknown>, msg = "Salvo.") =>
    p
      .then(async () => {
        setErro("");
        setOk(msg);
        setTimeout(() => setOk(""), 1500);
        await carregar();
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível salvar."));
  const minhaPosicao = (f: (p: { lat: number; lng: number; precisao: number }) => void) =>
    navigator.geolocation.getCurrentPosition(
      (p) => f({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
      () => setErro("Não foi possível ler a localização deste aparelho."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  const salvarC = () => {
    if (!cerca) return;
    const lat = Number(cerca.lat.replace(",", "."));
    const lng = Number(cerca.lng.replace(",", "."));
    const raio = Number(cerca.raio);
    if (
      cerca.tipo === "circulo" &&
      (!Number.isFinite(lat) || !Number.isFinite(lng) || !(raio >= 10))
    )
      return setErro("Informe o centro (latitude e longitude) e o raio (mínimo 10 m).");
    if (cerca.tipo === "poligono" && cerca.pontos.length < 3)
      return setErro("O polígono precisa de pelo menos 3 pontos.");
    void fazer(
      salvarCerca(cerca.id, {
        empreendimento_id: id,
        cno_id: cerca.cno || null,
        nome: cerca.nome.trim(),
        tipo: cerca.tipo,
        lat: cerca.tipo === "circulo" ? lat : null,
        lng: cerca.tipo === "circulo" ? lng : null,
        raio_m: cerca.tipo === "circulo" ? Math.round(raio) : null,
        poligono: cerca.tipo === "poligono" ? cerca.pontos : [],
        ativa: true,
      }),
      "Cerca salva.",
    ).then(() => setCerca(null));
  };
  return (
    <div className="space-y-3">
      {ok && <p className="text-sm font-bold text-obra-ok">{ok}</p>}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <section className="obra-card space-y-2 p-4" aria-label="CNO">
        <h3 className="font-extrabold text-obra-grafite">CNO da obra</h3>
        <p className="text-xs text-obra-suave">
          Cadastro Nacional de Obras (12 dígitos). Uma obra pode ter mais de um (etapas, blocos).
        </p>
        <ul className="divide-y divide-obra-borda text-sm">
          {cnos.map((c) => (
            <li key={c.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <b className="tabular-nums">{mascararCno(c.cno)}</b> {c.descricao}
              </span>
              <button
                type="button"
                className="obra-icone-btn"
                aria-label={`Apagar CNO ${mascararCno(c.cno)}`}
                onClick={() => window.confirm("Apagar este CNO?") && void fazer(apagarCno(c.id))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-[10rem_1fr_auto] gap-2">
          <input
            className="obra-input tabular-nums"
            aria-label="CNO"
            inputMode="numeric"
            placeholder="00.000.00000/00"
            value={novoCno}
            onChange={(e) => setNovoCno(mascararCno(e.target.value))}
          />
          <input
            className="obra-input"
            aria-label="Descrição"
            placeholder="Ex.: Torre A"
            value={descCno}
            onChange={(e) => setDescCno(e.target.value)}
          />
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3"
            disabled={!cnoFormatoValido(novoCno)}
            onClick={() =>
              void fazer(
                salvarCno(null, {
                  empreendimento_id: id,
                  cno: soDigitos(novoCno),
                  descricao: descCno.trim(),
                  ativo: true,
                }),
              ).then(() => {
                setNovoCno("");
                setDescCno("");
              })
            }
          >
            <Plus className="h-4 w-4" aria-hidden /> CNO
          </button>
        </div>
        {novoCno && !cnoFormatoValido(novoCno) && (
          <p className="text-xs text-obra-nc">O CNO tem 12 dígitos.</p>
        )}
      </section>

      <section className="obra-card space-y-2 p-4" aria-label="Cerca virtual">
        <h3 className="font-extrabold text-obra-grafite">Cerca virtual</h3>
        <p className="text-xs text-obra-suave">
          Área onde a marcação conta como “dentro da obra” e define o CNO. Círculo (centro + raio)
          ou polígono (caminhe pelo perímetro e adicione os cantos com o celular).
        </p>
        <ul className="divide-y divide-obra-borda text-sm">
          {cercas.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
              <MapPin className="h-4 w-4 shrink-0 text-obra-suave" aria-hidden />
              <span className="min-w-0 flex-1">
                {c.nome || "Cerca"} ·{" "}
                {c.tipo === "circulo"
                  ? `raio ${c.raio_m} m`
                  : `${(c.poligono as unknown[]).length} pontos`}
                {c.cno_id
                  ? ` · CNO ${mascararCno(cnos.find((x) => x.id === c.cno_id)?.cno ?? "")}`
                  : ""}
              </span>
              {c.tipo === "circulo" && (
                <a
                  className="obra-link min-h-11 leading-[2.75rem]"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://www.google.com/maps?q=${c.lat},${c.lng}`}
                >
                  Ver no mapa
                </a>
              )}
              <button
                type="button"
                className="obra-icone-btn"
                aria-label="Apagar cerca"
                onClick={() =>
                  window.confirm("Apagar esta cerca?") && void fazer(apagarCerca(c.id))
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {!cerca ? (
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3"
            onClick={() =>
              setCerca({
                id: null,
                tipo: "circulo",
                lat: centro ? String(centro.lat) : "",
                lng: centro ? String(centro.lng) : "",
                raio: "150",
                pontos: [],
                cno: cnos[0]?.id ?? "",
                nome: "",
              })
            }
          >
            <Plus className="h-4 w-4" aria-hidden /> Cerca
          </button>
        ) : (
          <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
            <Pilulas
              label="Tipo da cerca"
              opcoes={[
                { v: "circulo" as const, l: "Círculo" },
                { v: "poligono" as const, l: "Polígono" },
              ]}
              valor={cerca.tipo}
              onChange={(t) => setCerca({ ...cerca, tipo: t })}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="obra-label">
                Nome
                <input
                  className="obra-input mt-1"
                  value={cerca.nome}
                  placeholder="Canteiro"
                  onChange={(e) => setCerca({ ...cerca, nome: e.target.value })}
                />
              </label>
              <label className="obra-label">
                CNO desta área
                <select
                  className="obra-input mt-1"
                  value={cerca.cno}
                  onChange={(e) => setCerca({ ...cerca, cno: e.target.value })}
                >
                  <option value="">CNO padrão da obra</option>
                  {cnos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {mascararCno(c.cno)} {c.descricao}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {cerca.tipo === "circulo" ? (
              <div className="grid grid-cols-3 gap-2">
                <label className="obra-label">
                  Latitude
                  <input
                    className="obra-input mt-1"
                    inputMode="decimal"
                    value={cerca.lat}
                    onChange={(e) => setCerca({ ...cerca, lat: e.target.value })}
                  />
                </label>
                <label className="obra-label">
                  Longitude
                  <input
                    className="obra-input mt-1"
                    inputMode="decimal"
                    value={cerca.lng}
                    onChange={(e) => setCerca({ ...cerca, lng: e.target.value })}
                  />
                </label>
                <label className="obra-label">
                  Raio (m)
                  <input
                    className="obra-input mt-1"
                    inputMode="numeric"
                    value={cerca.raio}
                    onChange={(e) => setCerca({ ...cerca, raio: soDigitos(e.target.value) })}
                  />
                </label>
                <button
                  type="button"
                  className="obra-btn-claro col-span-3 min-h-11 px-3 text-sm"
                  onClick={() =>
                    minhaPosicao((p) =>
                      setCerca((c) => c && { ...c, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }),
                    )
                  }
                >
                  <Crosshair className="h-4 w-4" aria-hidden /> Usar minha posição como centro
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm">{cerca.pontos.length} ponto(s) no polígono</p>
                <button
                  type="button"
                  className="obra-btn-claro min-h-11 w-full px-3 text-sm"
                  onClick={() =>
                    minhaPosicao((p) => {
                      if (p.precisao > 30)
                        setErro(
                          `GPS impreciso agora (±${Math.round(p.precisao)} m): espere um pouco e tente de novo.`,
                        );
                      else
                        setCerca(
                          (c) =>
                            c && {
                              ...c,
                              pontos: [
                                ...c.pontos,
                                { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) },
                              ],
                            },
                        );
                    })
                  }
                >
                  <Crosshair className="h-4 w-4" aria-hidden /> Adicionar canto aqui
                </button>
                {cerca.pontos.length > 0 && (
                  <button
                    type="button"
                    className="obra-link min-h-11 text-sm"
                    onClick={() => setCerca({ ...cerca, pontos: cerca.pontos.slice(0, -1) })}
                  >
                    Desfazer o último
                  </button>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" className="obra-btn min-h-11 flex-1" onClick={salvarC}>
                Salvar cerca
              </button>
              <button
                type="button"
                className="obra-btn-claro min-h-11 px-3"
                onClick={() => setCerca(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="obra-card space-y-2 p-4" aria-label="Horário do canteiro">
        <h3 className="font-extrabold text-obra-grafite">Canteiro</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="obra-label">
            Abre
            <input
              type="time"
              className="obra-input mt-1"
              value={obra.abertura.slice(0, 5)}
              onChange={(e) => setObra({ ...obra, abertura: e.target.value })}
            />
          </label>
          <label className="obra-label">
            Fecha
            <input
              type="time"
              className="obra-input mt-1"
              value={obra.fechamento.slice(0, 5)}
              onChange={(e) => setObra({ ...obra, fechamento: e.target.value })}
            />
          </label>
          <label className="obra-label">
            Fuso
            <select
              className="obra-input mt-1"
              value={obra.fuso}
              onChange={(e) => setObra({ ...obra, fuso: e.target.value })}
            >
              {[
                "America/Sao_Paulo",
                "America/Manaus",
                "America/Cuiaba",
                "America/Porto_Velho",
                "America/Rio_Branco",
                "America/Noronha",
              ].map((f) => (
                <option key={f} value={f}>
                  {f.replace("America/", "").replace("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="obra-label">
            CNO padrão
            <select
              className="obra-input mt-1"
              value={obra.cno_padrao_id ?? ""}
              onChange={(e) => setObra({ ...obra, cno_padrao_id: e.target.value || null })}
            >
              <option value="">—</option>
              {cnos.map((c) => (
                <option key={c.id} value={c.id}>
                  {mascararCno(c.cno)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-obra-suave">
          Feriados: os nacionais e os locais/paralisações do calendário do Cronograma desta obra.
        </p>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3"
          onClick={() => void fazer(salvarObraGp({ empreendimento_id: id, ...obra }))}
        >
          Salvar canteiro
        </button>
      </section>

      <section className="obra-card space-y-2 p-4" aria-label="Totens">
        <h3 className="font-extrabold text-obra-grafite">Totens da portaria</h3>
        <p className="text-xs text-obra-suave">
          Tablet na portaria: o próprio marca com matrícula + PIN ou QR do crachá; o terceiro
          registra entrada e saída. Quem opera precisa do papel Portaria (ou gestor/RH/segurança).
        </p>
        <ul className="divide-y divide-obra-borda text-sm">
          {totens.map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                {t.nome}
                {!t.ativo && " · inativo"}
              </span>
              <button
                type="button"
                className="obra-link min-h-11"
                onClick={() => void fazer(salvarTotem(t.id, { ...t, ativo: !t.ativo }))}
              >
                {t.ativo ? "Desativar" : "Ativar"}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="obra-btn-claro min-h-11 px-3"
          onClick={() => {
            const nome = window.prompt("Nome do totem", "Portaria");
            if (nome?.trim())
              void fazer(
                salvarTotem(null, {
                  empreendimento_id: id,
                  cno_id: obra.cno_padrao_id,
                  nome: nome.trim(),
                  ativo: true,
                }),
              );
          }}
        >
          <Plus className="h-4 w-4" aria-hidden /> Totem
        </button>
      </section>
    </div>
  );
}
