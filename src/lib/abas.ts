// Abas das telas unificadas (Qualidade e Projetos): quais aparecem pelo plano e qual abrir
// (a pedida na URL, senão a última usada, senão a primeira liberada). Lembra a última no navegador.

export interface Aba<T extends string> {
  v: T;
  l: string;
  modulo: string;
}

export const ABAS_QUALIDADE: Aba<"vistorias" | "fvs">[] = [
  { v: "vistorias", l: "Vistorias", modulo: "vistorias" },
  { v: "fvs", l: "FVS", modulo: "fvs" },
];
export const ABAS_PROJETOS: Aba<
  "quadros" | "documentos" | "modelos" | "revisoes" | "disciplinas"
>[] = [
  { v: "quadros", l: "Quadros", modulo: "projetos" },
  { v: "documentos", l: "Documentos", modulo: "projetos" },
  { v: "modelos", l: "Modelos BIM", modulo: "bim" },
  { v: "revisoes", l: "Revisões", modulo: "projetos" },
  { v: "disciplinas", l: "Disciplinas", modulo: "projetos" },
];

export const abasLiberadas = <T extends string>(abas: Aba<T>[], liberado: (m: string) => boolean) =>
  abas.filter((a) => liberado(a.modulo));

export function abaInicial<T extends string>(
  liberadas: Aba<T>[],
  pedida: string | undefined,
  ultima: string | null,
): T | null {
  const ok = (v: string | null | undefined) => !!v && liberadas.some((a) => a.v === v);
  if (ok(pedida)) return pedida as T;
  if (ok(ultima)) return ultima as T;
  return liberadas[0]?.v ?? null;
}

export function lerUltimaAba(chave: string): string | null {
  try {
    return localStorage.getItem(`checkobra:aba:${chave}`);
  } catch {
    return null;
  }
}
export function gravarUltimaAba(chave: string, valor: string) {
  try {
    localStorage.setItem(`checkobra:aba:${chave}`, valor);
  } catch {
    /* modo privado ou sem armazenamento: só não lembra */
  }
}
