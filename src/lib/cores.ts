// Paleta da marca em HEX/RGB para onde as variáveis CSS não chegam: PDFs (jsPDF), Three.js (BIM),
// páginas estáticas e e-mails. Os componentes usam as classes/tokens obra-* de src/styles.css.
// Mantenha os dois lugares iguais (o teste src/test/cores.test.ts confere o contraste dos pares).
export const MARCA = {
  verde: "#173D32", // PANTONE 5535 C — cabeçalho, barra inferior, menus
  verdeClaro: "#24503F",
  bordo: "#702B32", // PANTONE 7421 C — ações, links, item ativo
  bordoEscuro: "#4F1E23",
  dourado: "#B69A58", // PANTONE 7555 C — só destaque (nunca fundo de texto pequeno branco)
  douradoTexto: "#8A6F32", // dourado para texto sobre o branco
  douradoClaro: "#E3CD95", // texto ativo sobre o verde
  fundo: "#F7F4EE",
  superficie: "#FFFFFF",
  borda: "#E2DACB",
  coluna: "#ECE6DA",
  texto: "#1F2A24",
  textoSuave: "#5E5A50",
  sobreVerdeInativo: "#D5DED9",
} as const;

// Status: cores próprias, nunca as da marca (o bordô não pode parecer "atrasado").
export const STATUS = {
  ok: "#15803D",
  info: "#1D4ED8",
  alerta: "#B45309",
  erro: "#B91C1C",
  neutro: "#6B7280",
  vazio: "#D9D2C7", // sem dado (preenchimento claro, sempre com rótulo)
} as const;

export type Rgb = [number, number, number];
export function rgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Luminância relativa e razão de contraste (WCAG 2.x).
function luminancia(hex: string) {
  const [r, g, b] = rgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contraste(a: string, b: string) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
