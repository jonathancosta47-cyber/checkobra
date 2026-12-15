// Totem do canteiro (tablet na portaria): a pessoa se identifica pelo QR do crachá ou por matrícula +
// PIN. Funcionário próprio marca o ponto; terceiro registra entrada/saída no canteiro, e a entrada
// só é liberada se estiver apto no SST (ASO, treinamentos e integração). Sem biometria.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Delete,
  LogIn,
  LogOut,
  Maximize,
  QrCode,
  XCircle,
} from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { LeitorCodigo } from "@/components/estoque/LeitorCodigo";
import { trabalhadorDoQr } from "@/lib/sst";
import {
  listarTotens,
  marcarTotem,
  ultimoAcesso,
  vinculoDe,
  enviarFotoPonto,
  type RespostaTotem,
  type TotemRow,
} from "@/lib/gp-store";
import { dataHoraBr } from "@/lib/gp-pdf";
import { SemObra } from "./comum";

type Estado =
  | { fase: "inicio" }
  | { fase: "pin" }
  | { fase: "terceiro"; id: string; nome: string; sugerido: "entrada" | "saida" }
  | {
      fase: "termo";
      ident: { trabalhador_id?: string; matricula?: string; pin?: string };
      nome: string;
      texto: string;
    }
  | { fase: "resultado"; r: RespostaTotem }
  | { fase: "erro"; msg: string };

export function Totem() {
  const { atual } = useEmpreendimentos();
  const [totens, setTotens] = useState<TotemRow[]>([]);
  const [totem, setTotem] = useState<TotemRow | null>(null);
  useEffect(() => {
    listarTotens()
      .then((t) => setTotens(t.filter((x) => x.ativo)))
      .catch(() => undefined);
  }, []);
  if (!atual) return <SemObra />;
  const daObra = totens.filter((t) => t.empreendimento_id === atual.id);
  if (totem) return <Quiosque totem={totem} onSair={() => setTotem(null)} />;
  return (
    <section className="obra-card space-y-2 p-4" aria-label="Totem">
      <h3 className="font-extrabold text-obra-grafite">Modo totem da portaria</h3>
      <p className="text-sm text-obra-suave">
        Deixe este aparelho na portaria. Funcionários próprios marcam o ponto com o crachá ou
        matrícula + PIN; terceiros registram entrada e saída (com a checagem do SST).
      </p>
      {!daObra.length ? (
        <p className="text-sm text-obra-suave">
          Nenhum totem nesta obra. Cadastre em Configurações › Obra.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {daObra.map((t) => (
            <button
              key={t.id}
              type="button"
              className="obra-btn min-h-12 px-4"
              onClick={() => setTotem(t)}
            >
              Abrir {t.nome}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Quiosque({ totem, onSair }: { totem: TotemRow; onSair: () => void }) {
  const perfil = usePerfil();
  const [estado, setEstado] = useState<Estado>({ fase: "inicio" });
  const [lendo, setLendo] = useState(false);
  const [matricula, setMatricula] = useState("");
  const [pin, setPin] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const volta = useRef<number>(0);
  const reiniciar = useCallback(() => {
    setEstado({ fase: "inicio" });
    setMatricula("");
    setPin("");
    setFoto(null);
  }, []);
  useEffect(() => {
    window.clearTimeout(volta.current);
    if (estado.fase === "resultado" || estado.fase === "erro")
      volta.current = window.setTimeout(reiniciar, 6000);
    return () => window.clearTimeout(volta.current);
  }, [estado, reiniciar]);

  const enviar = async (
    ident: { trabalhador_id?: string; matricula?: string; pin?: string },
    extra: { tipo?: "entrada" | "saida"; aceite_termo?: boolean } = {},
  ) => {
    setOcupado(true);
    try {
      const foto_path =
        foto && ident.trabalhador_id
          ? await enviarFotoPonto(perfil.empresaId, ident.trabalhador_id, foto).catch(() => null)
          : null;
      const r = await marcarTotem({ totem_id: totem.id, ...ident, ...extra, foto_path });
      if (r.acao === "termo") setEstado({ fase: "termo", ident, nome: r.nome, texto: r.texto });
      else setEstado({ fase: "resultado", r });
    } catch (e) {
      setEstado({
        fase: "erro",
        msg: e instanceof Error ? e.message : "Não foi possível registrar.",
      });
    } finally {
      setOcupado(false);
    }
  };
  const porQr = async (codigo: string) => {
    setLendo(false);
    const id = trabalhadorDoQr(codigo);
    if (!id) return setEstado({ fase: "erro", msg: "Crachá não reconhecido." });
    try {
      const v = await vinculoDe(id);
      if (v?.vinculo === "proprio") return void enviar({ trabalhador_id: id });
      const desde = new Date(Date.now() - 16 * 3600e3).toISOString();
      const u = await ultimoAcesso(id, totem.empreendimento_id, desde);
      setEstado({
        fase: "terceiro",
        id,
        nome: v?.nome ?? "",
        sugerido: u && u.permitido && u.tipo === "entrada" ? "saida" : "entrada",
      });
    } catch (e) {
      setEstado({ fase: "erro", msg: e instanceof Error ? e.message : "Erro ao identificar." });
    }
  };
  const tecla = (k: string) => {
    if (k === "<") return setPin((p) => p.slice(0, -1));
    setPin((p) => (p.length < 8 ? p + k : p));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-obra-grafite p-4 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Totem ${totem.nome}`}
    >
      <header className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-lg font-bold">{totem.nome}</p>
        <button
          type="button"
          className="rounded-xl bg-white/10 p-3"
          aria-label="Tela cheia"
          onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
        >
          <Maximize className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          className="rounded-xl bg-white/10 px-3 py-2 text-sm"
          onClick={() => window.confirm("Sair do modo totem?") && onSair()}
        >
          Sair
        </button>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        {estado.fase === "inicio" && (
          <>
            <p className="text-3xl font-extrabold">Toque para registrar</p>
            <div className="grid w-full max-w-xl gap-4 sm:grid-cols-2">
              <button
                type="button"
                className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-3xl bg-obra-laranja text-2xl font-extrabold text-obra-grafite"
                onClick={() => setLendo(true)}
              >
                <QrCode className="h-14 w-14" aria-hidden /> Crachá (QR)
              </button>
              <button
                type="button"
                className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-3xl bg-white/15 text-2xl font-extrabold"
                onClick={() => setEstado({ fase: "pin" })}
              >
                <span className="text-5xl" aria-hidden>
                  123
                </span>
                Matrícula e PIN
              </button>
            </div>
            <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl bg-white/10 px-4 text-base">
              <Camera className="h-5 w-5" aria-hidden /> {foto ? "Foto pronta" : "Foto (opcional)"}
              <input
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
              />
            </label>
          </>
        )}
        {estado.fase === "pin" && (
          <div className="w-full max-w-sm space-y-3">
            <input
              className="w-full rounded-2xl bg-white p-4 text-center text-2xl text-obra-grafite"
              placeholder="Matrícula"
              aria-label="Matrícula"
              value={matricula}
              onChange={(e) => setMatricula(e.target.value)}
            />
            <p className="text-4xl tracking-[0.5em]" aria-label={`PIN com ${pin.length} dígitos`}>
              {"•".repeat(pin.length) || "PIN"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "<"].map((k) =>
                k ? (
                  <button
                    key={k}
                    type="button"
                    className="min-h-16 rounded-2xl bg-white/15 text-3xl font-bold"
                    aria-label={k === "<" ? "Apagar" : k}
                    onClick={() => tecla(k)}
                  >
                    {k === "<" ? <Delete className="mx-auto h-7 w-7" aria-hidden /> : k}
                  </button>
                ) : (
                  <span key="vazio" />
                ),
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="min-h-14 rounded-2xl bg-white/15 text-lg"
                onClick={reiniciar}
              >
                Voltar
              </button>
              <button
                type="button"
                className="min-h-14 rounded-2xl bg-obra-laranja text-lg font-extrabold text-obra-grafite"
                disabled={ocupado || !matricula.trim() || pin.length < 4}
                onClick={() => void enviar({ matricula: matricula.trim(), pin })}
              >
                Confirmar
              </button>
            </div>
          </div>
        )}
        {estado.fase === "terceiro" && (
          <div className="w-full max-w-xl space-y-4">
            <p className="text-3xl font-extrabold">{estado.nome}</p>
            <p className="text-lg opacity-80">Acesso ao canteiro</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {(["entrada", "saida"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={ocupado}
                  className={`flex min-h-32 items-center justify-center gap-3 rounded-3xl text-3xl font-extrabold ${
                    estado.sugerido === t ? "bg-obra-laranja text-obra-grafite" : "bg-white/15"
                  }`}
                  onClick={() => void enviar({ trabalhador_id: estado.id }, { tipo: t })}
                >
                  {t === "entrada" ? (
                    <LogIn className="h-10 w-10" aria-hidden />
                  ) : (
                    <LogOut className="h-10 w-10" aria-hidden />
                  )}
                  {t === "entrada" ? "Entrada" : "Saída"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="min-h-12 rounded-xl bg-white/10 px-4"
              onClick={reiniciar}
            >
              Cancelar
            </button>
          </div>
        )}
        {estado.fase === "termo" && (
          <div className="w-full max-w-2xl space-y-4 text-left">
            <p className="text-2xl font-extrabold">{estado.nome}, antes da primeira marcação:</p>
            <p className="max-h-[40vh] overflow-y-auto whitespace-pre-line rounded-2xl bg-white/10 p-4 text-lg">
              {estado.texto}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="min-h-14 rounded-2xl bg-white/15 text-lg"
                onClick={reiniciar}
              >
                Voltar
              </button>
              <button
                type="button"
                className="min-h-14 rounded-2xl bg-obra-laranja text-lg font-extrabold text-obra-grafite"
                onClick={() => void enviar(estado.ident, { aceite_termo: true })}
              >
                Li e estou ciente
              </button>
            </div>
          </div>
        )}
        {estado.fase === "resultado" && estado.r.acao !== "termo" && (
          <div
            className={`w-full max-w-2xl space-y-3 rounded-3xl p-8 ${estado.r.permitido ? "bg-obra-ok" : "bg-obra-nc"}`}
            role="status"
          >
            {estado.r.permitido ? (
              <CheckCircle2 className="mx-auto h-20 w-20" aria-hidden />
            ) : (
              <XCircle className="mx-auto h-20 w-20" aria-hidden />
            )}
            <p className="text-3xl font-extrabold">{estado.r.nome}</p>
            {estado.r.acao === "ponto" ? (
              <>
                <p className="text-2xl">Ponto registrado · {dataHoraBr(estado.r.data_hora)}</p>
                <p className="text-lg opacity-90">
                  NSR {estado.r.nsr} · o comprovante fica no Espelho de ponto
                </p>
              </>
            ) : estado.r.permitido ? (
              <p className="text-2xl">
                {estado.r.tipo === "entrada" ? "Entrada liberada" : "Saída registrada"} ·{" "}
                {dataHoraBr(estado.r.data_hora)}
              </p>
            ) : (
              <>
                <p className="text-2xl font-bold">{estado.r.motivo}</p>
                <p className="text-lg">
                  Procure o técnico de segurança. A tentativa ficou registrada.
                </p>
              </>
            )}
          </div>
        )}
        {estado.fase === "erro" && (
          <div className="w-full max-w-2xl space-y-3 rounded-3xl bg-obra-nc p-8" role="alert">
            <XCircle className="mx-auto h-20 w-20" aria-hidden />
            <p className="text-2xl font-bold">{estado.msg}</p>
            <button
              type="button"
              className="min-h-12 rounded-xl bg-white/20 px-4"
              onClick={reiniciar}
            >
              Tentar de novo
            </button>
          </div>
        )}
      </main>
      {lendo && <LeitorCodigo onFechar={() => setLendo(false)} onLer={(c) => void porQr(c)} />}
    </div>
  );
}
