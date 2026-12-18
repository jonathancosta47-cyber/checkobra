// Aba Pendências: caixa de entrada pessoal. Anotar em um toque no celular (texto, foto ou áudio)
// e fazer a triagem: virar tarefa, virar compromisso, levar para a próxima reunião ou arquivar.
import { useEffect, useRef, useState } from "react";
import { Archive, CalendarPlus, Camera, ListPlus, Mic, Square, Trash2, Users } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  anotarPendencia,
  apagarPendencia,
  listarPendencias,
  triarPendencia,
  urlsDosArquivos,
  type PendenciaRow,
} from "@/lib/tarefas-store";

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export function TelaPendencias({
  emp,
  versao,
  focar,
  onVirarTarefa,
  onVirarCompromisso,
}: {
  emp: Empreendimento;
  versao: number;
  focar: boolean; // veio do "+ Pendência": foca o campo
  onVirarTarefa: (p: PendenciaRow) => void;
  onVirarCompromisso: (p: PendenciaRow) => void;
}) {
  const perfil = usePerfil();
  const [lista, setLista] = useState<PendenciaRow[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [gravando, setGravando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const gravador = useRef<MediaRecorder | null>(null);
  const campoFoto = useRef<HTMLInputElement>(null);
  const campoTexto = useRef<HTMLTextAreaElement>(null);

  const carregar = async () => {
    try {
      const l = await listarPendencias();
      setLista(l);
      setUrls(await urlsDosArquivos(l.flatMap((p) => [p.foto_path ?? "", p.audio_path ?? ""])));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  };
  useEffect(() => {
    void carregar();
  }, [versao]);
  useEffect(() => {
    if (focar) campoTexto.current?.focus();
  }, [focar]);

  const gravar = async () => {
    if (gravando) {
      gravador.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const partes: Blob[] = [];
      rec.ondataavailable = (e) => partes.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setAudio(new Blob(partes, { type: rec.mimeType || "audio/webm" }));
        setGravando(false);
      };
      gravador.current = rec;
      rec.start();
      setGravando(true);
    } catch {
      setErro("Não foi possível usar o microfone. Confira a permissão do navegador.");
    }
  };

  const anotar = async () => {
    if (!texto.trim() && !foto && !audio) return;
    setSalvando(true);
    setErro("");
    try {
      await anotarPendencia({
        empresaId: perfil.empresaId,
        dono: perfil.id,
        texto,
        empreendimentoId: emp.id,
        foto,
        audio,
      });
      setTexto("");
      setFoto(null);
      setAudio(null);
      setAviso("Anotado.");
      setTimeout(() => setAviso(""), 2000);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível anotar.");
    } finally {
      setSalvando(false);
    }
  };

  const mudar = async (p: PendenciaRow, status: "reuniao" | "arquivada" | "caixa") => {
    try {
      await triarPendencia(p.id, status);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mudar.");
    }
  };

  const caixa = (lista ?? []).filter((p) => p.status === "caixa");
  const reuniao = (lista ?? []).filter((p) => p.status === "reuniao");

  return (
    <div className="space-y-4">
      <section className="obra-card space-y-2 p-3" aria-label="Anotar pendência">
        <textarea
          ref={campoTexto}
          className="obra-input min-h-20 text-base"
          placeholder="Anote rápido: ligar para o fornecedor, conferir o boleto…"
          aria-label="Texto da pendência"
          value={texto}
          maxLength={1000}
          onChange={(e) => setTexto(e.target.value)}
        />
        <input
          ref={campoFoto}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="obra-btn-claro min-h-11 px-3 text-sm"
            onClick={() => campoFoto.current?.click()}
          >
            <Camera className="h-4 w-4" aria-hidden /> {foto ? "Trocar foto" : "Foto"}
          </button>
          <button
            type="button"
            className={`min-h-11 px-3 text-sm ${gravando ? "obra-btn bg-obra-nc text-white" : "obra-btn-claro"}`}
            aria-pressed={gravando}
            onClick={() => void gravar()}
          >
            {gravando ? (
              <Square className="h-4 w-4" aria-hidden />
            ) : (
              <Mic className="h-4 w-4" aria-hidden />
            )}
            {gravando ? "Parar" : audio ? "Regravar" : "Áudio"}
          </button>
          <button
            type="button"
            className="obra-btn min-h-11 flex-1 px-4"
            disabled={salvando || gravando || (!texto.trim() && !foto && !audio)}
            onClick={() => void anotar()}
          >
            {salvando ? "Anotando…" : aviso || "Anotar"}
          </button>
        </div>
        {(foto || audio) && (
          <p className="text-xs text-obra-suave">
            {foto && `Foto: ${foto.name}. `}
            {audio && "Áudio gravado."}
          </p>
        )}
      </section>

      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null && (
        <p role="status" className="obra-card p-4 text-center text-obra-suave">
          Carregando…
        </p>
      )}

      {lista && (
        <section className="space-y-2" aria-label="Caixa de entrada">
          <h2 className="px-1 font-extrabold text-obra-grafite">
            Caixa de entrada{" "}
            <span className="text-sm font-semibold text-obra-suave">({caixa.length})</span>
          </h2>
          {!caixa.length && (
            <p className="obra-card p-4 text-center text-sm text-obra-suave">Nada para triar.</p>
          )}
          <ul className="space-y-2">
            {caixa.map((p) => (
              <Item
                key={p.id}
                p={p}
                urls={urls}
                acoes={
                  <>
                    <button
                      type="button"
                      className="obra-btn min-h-11 px-3 text-sm"
                      onClick={() => onVirarTarefa(p)}
                    >
                      <ListPlus className="h-4 w-4" aria-hidden /> Virar tarefa
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3 text-sm"
                      onClick={() => onVirarCompromisso(p)}
                    >
                      <CalendarPlus className="h-4 w-4" aria-hidden /> Compromisso
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3 text-sm"
                      onClick={() => void mudar(p, "reuniao")}
                    >
                      <Users className="h-4 w-4" aria-hidden /> Próxima reunião
                    </button>
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 px-3 text-sm"
                      onClick={() => void mudar(p, "arquivada")}
                    >
                      <Archive className="h-4 w-4" aria-hidden /> Arquivar
                    </button>
                  </>
                }
                onApagar={() =>
                  void apagarPendencia(p)
                    .then(carregar)
                    .catch(() => setErro("Não foi possível apagar."))
                }
              />
            ))}
          </ul>
        </section>
      )}

      {reuniao.length > 0 && (
        <section className="space-y-2" aria-label="Para a próxima reunião">
          <h2 className="px-1 font-extrabold text-obra-grafite">
            Para a próxima reunião{" "}
            <span className="text-sm font-semibold text-obra-suave">({reuniao.length})</span>
          </h2>
          <ul className="space-y-2">
            {reuniao.map((p) => (
              <Item
                key={p.id}
                p={p}
                urls={urls}
                acoes={
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    onClick={() => void mudar(p, "caixa")}
                  >
                    Voltar para a caixa
                  </button>
                }
                onApagar={() =>
                  void apagarPendencia(p)
                    .then(carregar)
                    .catch(() => setErro("Não foi possível apagar."))
                }
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Item({
  p,
  urls,
  acoes,
  onApagar,
}: {
  p: PendenciaRow;
  urls: Record<string, string>;
  acoes: React.ReactNode;
  onApagar: () => void;
}) {
  return (
    <li className="obra-card space-y-2 p-3">
      <div className="flex items-start gap-3">
        {p.foto_path && urls[p.foto_path] && (
          <a href={urls[p.foto_path]} target="_blank" rel="noreferrer" className="shrink-0">
            <img
              src={urls[p.foto_path]}
              alt="Foto da pendência"
              className="h-16 w-16 rounded-xl object-cover"
            />
          </a>
        )}
        <div className="min-w-0 flex-1">
          {p.texto && (
            <p className="whitespace-pre-wrap break-words text-obra-grafite">{p.texto}</p>
          )}
          {p.audio_path && urls[p.audio_path] && (
            <audio controls src={urls[p.audio_path]} className="mt-1 w-full max-w-xs">
              <track kind="captions" />
            </audio>
          )}
          <p className="text-xs text-obra-suave">{quando(p.created_at)}</p>
        </div>
        <button
          type="button"
          className="obra-icone-btn"
          aria-label="Apagar pendência"
          onClick={onApagar}
        >
          <Trash2 className="h-4 w-4 text-obra-nc" aria-hidden />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">{acoes}</div>
    </li>
  );
}
