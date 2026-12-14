// Gestão de Pessoas no Supabase: configuração, escalas, CNOs, cercas e horário da obra, pessoas
// (extensão dos trabalhadores do SST), PIN e login do trabalhador, totens, termo de ciência.
// Marcações e acessos só entram pelas funções do banco (gp_marcar / gp_marcar_totem).
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import type { Cerca, Escala } from "./ponto";
import { sha256Hex } from "./ponto";

type Tabelas = Database["public"]["Tables"];
export type ConfigGp = Tabelas["gp_config"]["Row"];
export type EscalaRow = Tabelas["gp_escalas"]["Row"];
export type CnoRow = Tabelas["gp_cnos"]["Row"];
export type CercaRow = Tabelas["gp_cercas"]["Row"];
export type ObraGpRow = Tabelas["gp_obras"]["Row"];
export type PessoaGpRow = Tabelas["gp_pessoas"]["Row"];
export type TotemRow = Tabelas["gp_totens"]["Row"];

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

// ───────────── preparo e configuração ─────────────

let preparado: Promise<void> | null = null;
export function prepararGp(): Promise<void> {
  preparado ??= (async () => {
    const { error } = await supabase.rpc("gp_preparar");
    if (error) {
      preparado = null;
      throw new Error(error.message);
    }
  })();
  return preparado;
}
export async function lerConfigGp(): Promise<ConfigGp | null> {
  const { data, error } = await supabase.from("gp_config").select("*").maybeSingle();
  falhou(error);
  return data;
}
export async function salvarConfigGp(
  campos: Partial<Omit<ConfigGp, "empresa_id" | "updated_at" | "ponto_oficial_liberado">>,
) {
  const cfg = await lerConfigGp();
  if (!cfg) throw new Error("Abra a Gestão de Pessoas uma vez antes de configurar.");
  const { error } = await supabase
    .from("gp_config")
    .update(campos)
    .eq("empresa_id", cfg.empresa_id);
  falhou(error);
}
// (admin master) libera ou volta o aviso "Ponto em implantação" de uma empresa
export async function definirPontoOficial(empresaId: string, liberado: boolean) {
  const { error } = await supabase.rpc("gp_definir_ponto_oficial", {
    p_empresa: empresaId,
    p_liberado: liberado,
  });
  falhou(error);
}

// ───────────── escalas ─────────────

export async function listarEscalas(): Promise<(EscalaRow & { regra: Escala })[]> {
  const { data, error } = await supabase.from("gp_escalas").select("*").order("nome");
  falhou(error);
  return (data ?? []).map((e) => ({ ...e, regra: e.escala as unknown as Escala }));
}
export async function salvarEscala(id: string | null, nome: string, escala: Escala, ativa = true) {
  const d = { nome: nome.trim(), escala: escala as unknown as NonNullable<Json>, ativa };
  const r = id
    ? await supabase.from("gp_escalas").update(d).eq("id", id)
    : await supabase.from("gp_escalas").insert(d);
  falhou(r.error);
}

// ───────────── obras: CNO, cerca, horário ─────────────

export async function listarCnos(): Promise<CnoRow[]> {
  const { data, error } = await supabase.from("gp_cnos").select("*").order("cno");
  falhou(error);
  return data ?? [];
}
export async function salvarCno(
  id: string | null,
  d: Pick<CnoRow, "empreendimento_id" | "cno" | "descricao" | "ativo">,
) {
  const r = id
    ? await supabase.from("gp_cnos").update(d).eq("id", id)
    : await supabase.from("gp_cnos").insert(d);
  if (r.error)
    throw new Error(
      /duplicate|unique/i.test(r.error.message)
        ? "Este CNO já está cadastrado na empresa."
        : r.error.message,
    );
}
export async function apagarCno(id: string) {
  const { error } = await supabase.from("gp_cnos").delete().eq("id", id);
  falhou(error);
}

export const cercaDaLinha = (c: CercaRow): Cerca => ({
  id: c.id,
  empreendimento_id: c.empreendimento_id,
  cno_id: c.cno_id,
  tipo: c.tipo as "circulo" | "poligono",
  lat: c.lat === null ? null : Number(c.lat),
  lng: c.lng === null ? null : Number(c.lng),
  raio_m: c.raio_m,
  poligono: (c.poligono as unknown as { lat: number; lng: number }[]) ?? [],
});
export async function listarCercas(empreendimentoId?: string): Promise<CercaRow[]> {
  let q = supabase.from("gp_cercas").select("*").order("created_at");
  if (empreendimentoId) q = q.eq("empreendimento_id", empreendimentoId);
  const { data, error } = await q;
  falhou(error);
  return data ?? [];
}
export async function salvarCerca(
  id: string | null,
  d: Pick<
    CercaRow,
    "empreendimento_id" | "cno_id" | "nome" | "tipo" | "lat" | "lng" | "raio_m" | "ativa"
  > & {
    poligono: { lat: number; lng: number }[];
  },
) {
  const campos = { ...d, poligono: d.poligono as unknown as NonNullable<Json> };
  const r = id
    ? await supabase.from("gp_cercas").update(campos).eq("id", id)
    : await supabase.from("gp_cercas").insert(campos);
  falhou(r.error);
}
export async function apagarCerca(id: string) {
  const { error } = await supabase.from("gp_cercas").delete().eq("id", id);
  falhou(error);
}
export async function lerObraGp(empreendimentoId: string): Promise<ObraGpRow | null> {
  const { data, error } = await supabase
    .from("gp_obras")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  return data;
}
export async function salvarObraGp(
  d: Pick<ObraGpRow, "empreendimento_id" | "abertura" | "fechamento" | "fuso" | "cno_padrao_id">,
) {
  const { error } = await supabase.from("gp_obras").upsert(d);
  falhou(error);
}

// ───────────── pessoas ─────────────

export async function listarPessoasGp(): Promise<PessoaGpRow[]> {
  const { data, error } = await supabase.from("gp_pessoas").select("*");
  falhou(error);
  return data ?? [];
}
export type DadosPessoaGp = Pick<
  PessoaGpRow,
  | "vinculo"
  | "matricula"
  | "cbo"
  | "admissao"
  | "desligamento"
  | "situacao"
  | "escala_id"
  | "cno_padrao_id"
  | "perfil_id"
>;
export async function salvarPessoaGp(trabalhadorId: string, d: DadosPessoaGp) {
  const campos = {
    ...d,
    matricula: d.vinculo === "proprio" ? d.matricula?.trim() || null : null,
    escala_id: d.vinculo === "proprio" ? d.escala_id : null,
    perfil_id: d.vinculo === "proprio" ? d.perfil_id : null,
    ...(d.vinculo === "terceiro" ? { pin_hash: null } : {}),
  };
  const { error } = await supabase
    .from("gp_pessoas")
    .upsert({ trabalhador_id: trabalhadorId, ...campos });
  if (error)
    throw new Error(
      /gp_pessoas_empresa_id_matricula_key|matricula/i.test(error.message)
        ? "Esta matrícula já é de outra pessoa."
        : /perfil_id_key|perfil_id/i.test(error.message)
          ? "Este login já está ligado a outra pessoa."
          : error.message,
    );
}
// PIN do totem (4 a 8 dígitos): guardado só o hash
export async function definirPin(trabalhadorId: string, pin: string) {
  if (!/^\d{4,8}$/.test(pin)) throw new Error("O PIN tem de 4 a 8 números.");
  const { error } = await supabase
    .from("gp_pessoas")
    .update({ pin_hash: await sha256Hex(trabalhadorId + pin) })
    .eq("trabalhador_id", trabalhadorId);
  falhou(error);
}
// perfis com o papel "trabalhador" (login para bater ponto no próprio celular)
export async function perfisTrabalhador() {
  const { data, error } = await supabase
    .from("perfis")
    .select("id, nome, papel")
    .eq("papel", "trabalhador")
    .order("nome");
  falhou(error);
  return data ?? [];
}

// ───────────── totens ─────────────

export async function listarTotens(): Promise<TotemRow[]> {
  const { data, error } = await supabase.from("gp_totens").select("*").order("nome");
  falhou(error);
  return data ?? [];
}
export async function salvarTotem(
  id: string | null,
  d: Pick<TotemRow, "empreendimento_id" | "cno_id" | "nome" | "ativo">,
) {
  const r = id
    ? await supabase.from("gp_totens").update(d).eq("id", id)
    : await supabase.from("gp_totens").insert(d);
  falhou(r.error);
}

// ───────────── eu (trabalhador logado) ─────────────

export async function minhaPessoa(
  perfilId: string,
): Promise<(PessoaGpRow & { nome: string; funcao: string }) | null> {
  const { data, error } = await supabase
    .from("gp_pessoas")
    .select("*, sst_trabalhadores(nome, funcao)")
    .eq("perfil_id", perfilId)
    .maybeSingle();
  falhou(error);
  if (!data) return null;
  const { sst_trabalhadores, ...p } = data as typeof data & {
    sst_trabalhadores: { nome: string; funcao: string } | null;
  };
  return { ...p, nome: sst_trabalhadores?.nome ?? "", funcao: sst_trabalhadores?.funcao ?? "" };
}
export async function termoAceito(pessoaId: string, versao: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("gp_termos")
    .select("versao")
    .eq("pessoa_id", pessoaId)
    .eq("versao", versao)
    .maybeSingle();
  falhou(error);
  return !!data;
}
export async function aceitarTermo(pessoaId: string, versao: number) {
  const { error } = await supabase.from("gp_termos").insert({ pessoa_id: pessoaId, versao });
  falhou(error);
}

// coordenadas da obra (cadastro do clima): centro sugerido da cerca
export async function coordenadasObra(
  empreendimentoId: string,
): Promise<{ lat: number; lng: number } | null> {
  const { data, error } = await supabase
    .from("empreendimentos")
    .select("latitude, longitude")
    .eq("id", empreendimentoId)
    .maybeSingle();
  falhou(error);
  return data?.latitude != null && data.longitude != null
    ? { lat: Number(data.latitude), lng: Number(data.longitude) }
    : null;
}
