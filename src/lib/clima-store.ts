// Clima no app: chama a rota de servidor /api/clima com o login atual (a chave do provedor nunca
// vem para o navegador). Sem internet ou com o provedor fora, devolve null e o RDO segue com o
// preenchimento manual ("não obtido automaticamente").
import { supabase } from "@/integrations/supabase/client";
import type { DiaObservado, DiaPrevisao, LugarGeo } from "./clima";

export interface Obtido<T> {
  dados: T;
  obtido_em: string;
  desatualizado?: boolean;
}

async function chamar<T>(
  params: Record<string, string>,
): Promise<{ ok: true; valor: T } | { ok: false; erro: string }> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, erro: "Faça login." };
    const r = await fetch(`/api/clima?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const corpo = (await r.json().catch(() => ({}))) as { erro?: string };
    if (!r.ok) return { ok: false, erro: corpo.erro ?? "Clima não obtido automaticamente." };
    return { ok: true, valor: corpo as T };
  } catch {
    return { ok: false, erro: "Sem internet: clima não obtido automaticamente." };
  }
}

export const obterPrevisao = (empreendimentoId: string) =>
  chamar<Obtido<DiaPrevisao[]>>({ tipo: "previsao", emp: empreendimentoId });

export const obterDiaObservado = (empreendimentoId: string, data: string) =>
  chamar<Obtido<DiaObservado>>({ tipo: "dia", emp: empreendimentoId, data });

export async function geocodificar(termo: string): Promise<LugarGeo[]> {
  const r = await chamar<{ lugares: LugarGeo[] }>({ tipo: "geocodificar", q: termo });
  if (!r.ok) throw new Error(r.erro);
  return r.valor.lugares;
}

export async function salvarLocalizacao(
  empreendimentoId: string,
  l: { latitude: number | null; longitude: number | null; cidade: string; uf: string },
) {
  const { error } = await supabase
    .from("empreendimentos")
    .update({
      latitude: l.latitude === null ? null : Math.round(l.latitude * 1e6) / 1e6,
      longitude: l.longitude === null ? null : Math.round(l.longitude * 1e6) / 1e6,
      cidade: l.cidade.trim(),
      uf: l.uf.trim().toUpperCase(),
    })
    .eq("id", empreendimentoId);
  if (error) throw new Error(error.message);
}

export async function lerLocalizacao(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("empreendimentos")
    .select("latitude, longitude, cidade, uf")
    .eq("id", empreendimentoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data
    ? {
        latitude: data.latitude === null ? null : Number(data.latitude),
        longitude: data.longitude === null ? null : Number(data.longitude),
        cidade: data.cidade,
        uf: data.uf,
      }
    : null;
}
