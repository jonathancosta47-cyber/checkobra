// Leitura de QR/código de barras pela câmera do celular. Usa o leitor do navegador (BarcodeDetector,
// Android/Chrome) e, onde não existe (iPhone), o @zxing/browser carregado só quando a câmera abre.
import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export function LeitorCodigo({
  onLer,
  onFechar,
}: {
  onLer: (codigo: string) => void;
  onFechar: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState("");
  const [digitado, setDigitado] = useState("");

  useEffect(() => {
    let parar = () => undefined as void;
    let vivo = true;
    const lido = (c: string) => {
      if (!vivo || !c) return;
      vivo = false;
      parar();
      onLer(c.trim());
    };
    (async () => {
      try {
        const Nativo = (window as unknown as { BarcodeDetector?: new (o?: unknown) => Detector })
          .BarcodeDetector;
        if (Nativo) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
          });
          const v = video.current!;
          v.srcObject = stream;
          await v.play();
          const det = new Nativo();
          let timer = 0;
          parar = () => {
            window.clearTimeout(timer);
            stream.getTracks().forEach((t) => t.stop());
          };
          const passo = async () => {
            if (!vivo) return;
            try {
              const r = await det.detect(v);
              if (r[0]?.rawValue) return lido(r[0].rawValue);
            } catch {
              /* quadro sem código */
            }
            timer = window.setTimeout(() => void passo(), 250);
          };
          void passo();
          return;
        }
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const leitor = new BrowserMultiFormatReader();
        const ctrl = await leitor.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          video.current!,
          (res) => {
            if (res) lido(res.getText());
          },
        );
        parar = () => ctrl.stop();
        if (!vivo) parar();
      } catch {
        setErro("Não foi possível abrir a câmera. Libere o acesso ou digite o código.");
      }
    })();
    return () => {
      vivo = false;
      parar();
    };
  }, [onLer]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ler código"
      className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 text-white"
    >
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-extrabold">
          <Camera className="h-5 w-5" aria-hidden /> Aponte para o QR ou código de barras
        </p>
        <button
          type="button"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10"
          aria-label="Fechar"
          onClick={onFechar}
        >
          <X className="h-6 w-6" aria-hidden />
        </button>
      </div>
      <video
        ref={video}
        className="my-4 w-full flex-1 rounded-2xl object-cover"
        muted
        playsInline
      />
      {erro && <p className="mb-2 rounded-xl bg-white/10 p-3 text-sm">{erro}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (digitado.trim()) onLer(digitado.trim());
        }}
      >
        <input
          className="obra-input flex-1 text-obra-grafite"
          placeholder="ou digite o código"
          value={digitado}
          onChange={(e) => setDigitado(e.target.value)}
          aria-label="Código"
        />
        <button type="submit" className="obra-btn">
          OK
        </button>
      </form>
    </div>
  );
}
