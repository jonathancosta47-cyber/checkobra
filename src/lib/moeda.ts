// Dinheiro e quantidades sem erro de ponto flutuante: valores em reais viram centavos (inteiros,
// BigInt) e quantidades/coeficientes viram inteiros com 7 casas. Todo arredondamento é "meio para
// cima" (0,005 → 0,01), como nas planilhas de orçamento. Só lógica.

export const ESCALA_QTD = 10_000_000n; // 7 casas

// "12,345" | 12.345 → inteiro na escala pedida, arredondando meio para cima (pelo texto decimal,
// não pelo float: 1.005 vira 101 centavos).
export function paraInteiro(v: number | string | null | undefined, casas: number): bigint {
  if (v === null || v === undefined || v === "") return 0n;
  let s = typeof v === "number" ? numeroParaTexto(v) : v.trim().replace(",", ".");
  if (!/^-?\d*(\.\d*)?$/.test(s) || s === "-" || s === ".") return 0n;
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  const [int = "0", frac = ""] = s.split(".");
  const cheio = (frac + "0".repeat(casas + 1)).slice(0, casas + 1);
  let n = BigInt((int || "0") + cheio.slice(0, casas));
  if (Number(cheio[casas]) >= 5) n += 1n;
  return neg ? -n : n;
}

// número JS sem notação científica (1e-7 → "0.0000001")
function numeroParaTexto(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
}

export const centavos = (v: number | string | null | undefined) => paraInteiro(v, 2);
export const qtd7 = (v: number | string | null | undefined) => paraInteiro(v, 7);

// divide arredondando meio para cima (para valores positivos e negativos)
export function dividir(a: bigint, b: bigint): bigint {
  if (b === 0n) return 0n;
  const neg = a < 0n !== b < 0n;
  const [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b];
  const q = (x * 2n + y) / (y * 2n);
  return neg ? -q : q;
}

// quantidade (7 casas) × preço (centavos) → centavos
export const multiplicar = (quantidade7: bigint, preco: bigint) =>
  dividir(quantidade7 * preco, ESCALA_QTD);

// preço × (1 + BDI%) → centavos. BDI com até 4 casas (ex.: 25,5432%).
export function aplicarBdi(preco: bigint, bdiPercentual: number | string | null): bigint {
  const bdi = paraInteiro(bdiPercentual ?? 0, 4); // 25,5432% → 255432
  return dividir(preco * (1_000_000n + bdi), 1_000_000n);
}

export const centavosParaNumero = (c: bigint) => Number(c) / 100;
export const qtd7ParaNumero = (q: bigint) => Number(q) / 1e7;

// ───────────── formatação ─────────────

const fmt2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function reais(v: bigint | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const c = typeof v === "bigint" ? v : centavos(v);
  return `R$ ${fmt2.format(Number(c) / 100)}`;
}

export const valor2 = (v: bigint | number | null | undefined) =>
  v === null || v === undefined ? "—" : fmt2.format(typeof v === "bigint" ? Number(v) / 100 : v);

export function quantidade(v: number | bigint | null | undefined, max = 7): string {
  if (v === null || v === undefined) return "—";
  const n = typeof v === "bigint" ? Number(v) / 1e7 : v;
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: max });
}

export const percentual = (v: number, casas = 2) =>
  `${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
