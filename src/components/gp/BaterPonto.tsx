// "Bater ponto" no celular do próprio trabalhador: botão grande com a próxima marcação sugerida.
// A data/hora é a do SERVIDOR; a localização é lida só no momento do toque (nunca rastreio
// contínuo); a foto é opcional e não tem reconhecimento facial. Fora da área pede justificativa.
// Sem internet, a marcação fica no aparelho com a hora local e vai quando a conexão voltar.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, CloudOff, FileText, MapPin, RefreshCw, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { baixarArquivo } from "@/lib/pdf";
import { agruparJornadas, proximaMarcacao, ROTULO_MARCACAO, type TipoMarcacao } from "@/lib/ponto";
import {
  aceitarTermo,
  comprovante,
  descartarDaFila,
  enfileirar,
  enviarFotoPonto,
  lerFila,
  marcacoesDaPessoa,
  marcar,
  minhaPessoa,
  sincronizarFila,
  termoAceito,
  type Comprovante,
  type ConfigGp,
  type ItemFila,
  type MarcacaoRow,
} from "@/lib/gp-store";
import { dataHoraBr, linhasComprovante } from "@/lib/gp-pdf";

type Pessoa = NonNullable<Awaited<ReturnType<typeof minhaPessoa>>>;
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });

function posicao(): Promise<{ lat: number; lng: number; precisao: number } | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((ok) =>
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    ),
  );
}
const aparelho = () => `${navigator.platform || ""} ${navigator.userAgent}`.slice(0, 200);

export function BaterPonto({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const [eu, setEu] = useState<Pessoa | null | undefined>(undefined);
  const [termoOk, setTermoOk] = useState<boolean | null>(null);
  const [hoje, setHoje] = useState<MarcacaoRow[]>([]);
  const [fila, setFila] = useState<ItemFila[]>(() => lerFila(perfil.id));
  const [justificativa, setJustificativa] = useState("");
  const [pedirJust, setPedirJust] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [comp, setComp] = useState<Comprovante | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");

  const carregarHoje = useCallback(async (p: Pessoa) => {
    const desde = new Date(Date.now() - 20 * 3600e3).toISOString();
    setHoje(await marcacoesDaPessoa(p.trabalhador_id, desde));
  }, []);
  const sincronizar = useCallback(async () => {
    if (!lerFila(perfil.id).length) return;
    const r = await sincronizarFila(perfil.id);
    setFila(lerFila(perfil.id));
    if (r.enviados) setAviso(`${r.enviados} marcação(ões) guardada(s) no aparelho enviada(s).`);
  }, [perfil.id]);
  useEffect(() => {
    minhaPessoa(perfil.id)
      .then(async (p) => {
        setEu(p);
        if (p) {
          setTermoOk(await termoAceito(p.trabalhador_id, cfg.termo_versao));
          await carregarHoje(p);
          await sincronizar();
        }
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar."));
    const online = () => void sincronizar().then(() => eu && carregarHoje(eu));
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.id, cfg.termo_versao]);

  // jornada atual: marcações das últimas horas (o banco + a fila offline)
  const jornada = useMemo(() => {
    const todas = [
      ...hoje.map((m) => ({ data_hora: m.data_hora })),
      ...fila.filter((f) => !f.erro).map((f) => ({ data_hora: f.offline_em })),
    ];
    const grupos = [...agruparJornadas(todas).values()];
    const ultima = grupos.at(-1) ?? [];
    const aberta = ultima.length && Date.now() - Date.parse(ultima.at(-1)!.data_hora) < 16 * 3600e3;
    return aberta ? ultima.length : 0;
  }, [hoje, fila]);
  const prox: TipoMarcacao = proximaMarcacao(jornada);

  if (eu === undefined)
    return <p className="obra-card p-4 text-sm text-obra-suave">{erro || "Carregando…"}</p>;
  if (!eu)
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Seu login ainda não está ligado a um cadastro de funcionário próprio. Peça ao RH para ligar
        em Gestão de Pessoas › Pessoas.
      </p>
    );
  if (eu.vinculo !== "proprio" || eu.situacao !== "ativo")
    return (
      <p className="obra-card p-4 text-sm text-obra-suave">
        Só funcionário próprio ativo bate ponto por aqui.
      </p>
    );
  if (termoOk === false)
    return (
      <section className="obra-card space-y-3 p-4" aria-label="Termo de ciência">
        <h3 className="text-lg font-extrabold text-obra-grafite">Antes de bater o ponto</h3>
        <p className="whitespace-pre-line text-sm">{cfg.termo_texto}</p>
        <button
          type="button"
          className="obra-btn min-h-14 w-full text-lg"
          onClick={() =>
            void aceitarTermo(eu.trabalhador_id, cfg.termo_versao)
              .then(() => setTermoOk(true))
              .catch((e: unknown) =>
                setErro(e instanceof Error ? e.message : "Não foi possível registrar."),
              )
          }
        >
          Li e estou ciente
        </button>
        {erro && (
          <p role="alert" className="obra-alerta-erro">
            {erro}
          </p>
        )}
      </section>
    );

  const bater = async () => {
    setOcupado(true);
    setErro("");
    setAviso("");
    setComp(null);
    const pos = await posicao();
    const base = {
      lat: pos?.lat ?? null,
      lng: pos?.lng ?? null,
      precisao: pos ? Math.round(pos.precisao) : null,
      tipo: prox,
      justificativa: justificativa.trim(),
      dispositivo: aparelho(),
    };
    if (!navigator.onLine) {
      enfileirar(perfil.id, base);
      setFila(lerFila(perfil.id));
      setAviso(
        `Sem internet: ${ROTULO_MARCACAO[prox]} guardada no aparelho às ${hora(new Date().toISOString())}. Vai quando a conexão voltar.`,
      );
      setJustificativa("");
      setOcupado(false);
      return;
    }
    try {
      const foto_path = foto
        ? await enviarFotoPonto(perfil.empresaId, eu.trabalhador_id, foto)
        : null;
      const m = await marcar({ ...base, foto_path });
      setPedirJust(false);
      setJustificativa("");
      setFoto(null);
      setComp(await comprovante(m.id));
      await carregarHoje(eu);
    } catch (e) {
      const codigo = (e as { codigo?: string }).codigo;
      const msg = e instanceof Error ? e.message : String(e);
      if (!codigo) {
        enfileirar(perfil.id, base);
        setFila(lerFila(perfil.id));
        setAviso(
          "Sem conexão com o servidor: a marcação ficou guardada no aparelho e vai quando a conexão voltar.",
        );
      } else if (/justificativa/i.test(msg)) {
        setPedirJust(true);
        setErro(
          pos
            ? "Você está fora da área da obra. Escreva o motivo e toque de novo."
            : "Não foi possível ler a localização. Escreva o motivo e toque de novo.",
        );
      } else setErro(msg);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-3">
      <section className="obra-card space-y-3 p-4 text-center" aria-label="Bater ponto">
        <p className="text-sm text-obra-suave">
          {eu.nome}
          {eu.matricula ? ` · matrícula ${eu.matricula}` : ""}
        </p>
        {pedirJust && (
          <label className="obra-label block text-left">
            Justificativa (fora da área da obra)
            <textarea
              className="obra-input mt-1 min-h-16"
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
            />
          </label>
        )}
        <button
          type="button"
          className="obra-btn min-h-24 w-full text-2xl"
          disabled={ocupado || (pedirJust && justificativa.trim().length < 3)}
          onClick={() => void bater()}
        >
          {ocupado ? "Registrando…" : `Registrar ${ROTULO_MARCACAO[prox]}`}
        </button>
        <p className="flex items-center justify-center gap-1 text-xs text-obra-suave">
          <MapPin className="h-3.5 w-3.5" aria-hidden /> A localização é lida só agora, no toque. A
          hora é a do servidor.
        </p>
        {cfg.foto === "opcional" && (
          <label className="obra-btn-claro mx-auto flex min-h-11 w-fit cursor-pointer items-center gap-2 px-3 text-sm">
            <Camera className="h-4 w-4" aria-hidden />{" "}
            {foto ? "Foto pronta (trocar)" : "Foto (opcional)"}
            <input
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
        {erro && (
          <p role="alert" className="obra-alerta-erro text-left">
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className="obra-aviso text-left">
            {aviso}
          </p>
        )}
      </section>

      {comp && (
        <section className="obra-card space-y-2 border-obra-ok p-4" aria-label="Comprovante">
          <h3 className="flex items-center gap-2 font-extrabold text-obra-ok">
            <CheckCircle2 className="h-5 w-5" aria-hidden /> Marcação registrada
          </h3>
          <dl className="space-y-1 text-sm">
            {linhasComprovante(comp).map(([r, v]) => (
              <div key={r} className="grid grid-cols-[9rem_1fr] gap-2">
                <dt className="text-obra-suave">{r}</dt>
                <dd className="break-all font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            onClick={() =>
              void import("@/lib/gp-pdf")
                .then((m) => m.pdfComprovante(comp, perfil.empresaNome))
                .then((b) => baixarArquivo(b, `comprovante-nsr-${comp.nsr}.pdf`))
            }
          >
            <FileText className="h-4 w-4" aria-hidden /> Comprovante (PDF)
          </button>
          <button
            type="button"
            className="obra-link min-h-11 text-sm"
            onClick={() => setComp(null)}
          >
            Fechar
          </button>
        </section>
      )}

      {fila.length > 0 && (
        <section className="obra-card space-y-2 p-4" aria-label="Guardadas no aparelho">
          <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <CloudOff className="h-5 w-5" aria-hidden /> Guardadas no aparelho ({fila.length})
          </h3>
          <ul className="space-y-1 text-sm">
            {fila.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  {ROTULO_MARCACAO[f.tipo as TipoMarcacao] ?? f.tipo} · {dataHoraBr(f.offline_em)}
                  {f.erro && (
                    <span className="block text-xs text-obra-nc">
                      Não aceita: {f.erro}. Fale com o RH.
                    </span>
                  )}
                </span>
                {f.erro && (
                  <button
                    type="button"
                    className="obra-icone-btn"
                    aria-label="Tirar da fila"
                    onClick={() => {
                      descartarDaFila(perfil.id, f.id);
                      setFila(lerFila(perfil.id));
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            onClick={() => void sincronizar().then(() => carregarHoje(eu))}
          >
            <RefreshCw className="h-4 w-4" aria-hidden /> Enviar agora
          </button>
        </section>
      )}

      <section className="obra-card space-y-2 p-4" aria-label="Marcações recentes">
        <h3 className="font-extrabold text-obra-grafite">Marcações recentes</h3>
        {!hoje.length ? (
          <p className="text-sm text-obra-suave">Nenhuma nas últimas horas.</p>
        ) : (
          <ul className="divide-y divide-obra-borda text-sm">
            {[...hoje].reverse().map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 py-1 text-left"
                  onClick={() => void comprovante(m.id).then(setComp)}
                >
                  <b className="tabular-nums">{hora(m.data_hora)}</b>
                  <span className="min-w-0 flex-1">
                    {ROTULO_MARCACAO[m.tipo_sugerido as TipoMarcacao] ?? "Marcação"} · NSR {m.nsr}
                    {m.dentro_cerca === false && " · fora da área"}
                    {m.offline && " · offline"}
                  </span>
                  <span className="obra-link text-xs">comprovante</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
