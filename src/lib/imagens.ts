// Imagens: reduzir no aparelho antes de guardar ou enviar (usado por OS, Vistoria, FVS e empreendimentos).

// Reduz a imagem para no máximo `max` px no maior lado e devolve como data URL (JPEG 70%).
export function compressImage(file: File, max = 1200, type = "image/jpeg"): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = img.width * scale;
        c.height = img.height * scale;
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, 0.7));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// data URL → Blob (para enviar ao Storage).
export async function dataUrlParaBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

// Imagem já comprimida, pronta para enviar.
export async function comprimirParaEnvio(file: File, max = 1600): Promise<Blob> {
  return dataUrlParaBlob(await compressImage(file, max));
}

// Recorte central quadrado (como a miniatura da tela): a imagem preenche o quadrado sem esticar.
// Cálculo puro, em pixels da imagem de origem.
export function recorteQuadrado(largura: number, altura: number) {
  const lado = Math.min(largura, altura);
  return { sx: (largura - lado) / 2, sy: (altura - lado) / 2, lado };
}

// Imagem (Blob) → JPEG quadrado em data URL, recortado no centro, com até `max` px de lado.
// Para fotos de relatório em PDF, que ficam sempre do mesmo tamanho e sem distorção.
export function quadradoJpeg(imagem: Blob, max = 900, qualidade = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(imagem);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return reject(new Error("Imagem vazia."));
      const { sx, sy, lado } = recorteQuadrado(w, h);
      const saida = Math.min(max, lado);
      const c = document.createElement("canvas");
      c.width = saida;
      c.height = saida;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff"; // PNG com transparência não fica preto no JPEG
      ctx.fillRect(0, 0, saida, saida);
      ctx.drawImage(img, sx, sy, lado, lado, 0, 0, saida, saida);
      resolve(c.toDataURL("image/jpeg", qualidade));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem."));
    };
    img.src = url;
  });
}
