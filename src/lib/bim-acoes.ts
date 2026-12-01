// Visualizador IFC — ações a partir do modelo (só lógica): texto do elemento para anotar no
// chamado, parâmetro "isolar" dos links "Ver no modelo 3D" e escolha do modelo a abrir.
import { rotuloCategoria } from "./bim";

export function descricaoDoElemento(e: {
  categoria: string;
  nome: string;
  globalId: string;
  pavimento?: string | null;
}) {
  const partes = [`Elemento do modelo 3D: ${rotuloCategoria(e.categoria)}`];
  if (e.nome.trim()) partes[0] += ` "${e.nome.trim()}"`;
  if (e.pavimento) partes.push(`pavimento ${e.pavimento}`);
  partes.push(`GlobalId ${e.globalId}`);
  return partes.join(" · ");
}

// ?isolar= do visualizador: "guid:<g1>,<g2>" (elementos) ou "pav:<local do pavimento>".
export type Isolar = { tipo: "guid"; guids: string[] } | { tipo: "pav"; localId: string };

export const paramIsolar = (i: Isolar) =>
  i.tipo === "guid" ? `guid:${i.guids.slice(0, 60).join(",")}` : `pav:${i.localId}`;

export function lerIsolar(s: string | undefined): Isolar | null {
  if (!s) return null;
  const [tipo, resto = ""] = [s.slice(0, s.indexOf(":")), s.slice(s.indexOf(":") + 1)];
  if (tipo === "guid") {
    const guids = resto
      .split(",")
      .map((g) => g.trim())
      .filter((g) => /^[0-9A-Za-z_$]{22}$/.test(g));
    return guids.length ? { tipo: "guid", guids } : null;
  }
  if (tipo === "pav" && /^[0-9a-f-]{36}$/i.test(resto)) return { tipo: "pav", localId: resto };
  return null;
}

// Modelo a abrir para um registro: o do vínculo manual; senão a revisão pronta mais nova que tem o
// pavimento ligado (de preferência a disciplina do registro: arquitetura antes das demais).
export function modeloParaAbrir(
  modelos: {
    id: string;
    grupo_id: string;
    status: string;
    disciplina: string;
    created_at: string;
  }[],
  pavimentos: { modelo_id: string; local_id: string | null }[],
  pavimento: string | null,
  vinculos: { modelo_id: string; global_id: string }[],
): { modeloId: string; isolar: Isolar } | null {
  const prontos = modelos.filter((m) => m.status === "pronto");
  const atuais = new Map<string, (typeof prontos)[number]>();
  for (const m of prontos) {
    const a = atuais.get(m.grupo_id);
    if (!a || m.created_at > a.created_at) atuais.set(m.grupo_id, m);
  }
  const vinc = vinculos.find((v) => prontos.some((m) => m.id === v.modelo_id));
  if (vinc)
    return {
      modeloId: vinc.modelo_id,
      isolar: {
        tipo: "guid",
        guids: vinculos.filter((v) => v.modelo_id === vinc.modelo_id).map((v) => v.global_id),
      },
    };
  if (!pavimento) return null;
  const candidatos = [...atuais.values()]
    .filter((m) => pavimentos.some((p) => p.modelo_id === m.id && p.local_id === pavimento))
    .sort(
      (a, b) => Number(b.disciplina === "arquitetura") - Number(a.disciplina === "arquitetura"),
    );
  return candidatos[0]
    ? { modeloId: candidatos[0].id, isolar: { tipo: "pav", localId: pavimento } }
    : null;
}
