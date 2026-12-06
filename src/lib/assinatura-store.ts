// Plataforma SaaS no Supabase: assinatura da empresa logada (minha_assinatura) e o painel do
// administrador master. Toda escrita do painel passa pela RLS (só o master) ou por funções que
// começam com "if not eh_admin_master() then raise".
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Assinatura, Excecao, ModuloCatalogo, RegrasModulos } from "./assinatura";

type Tabelas = Database["public"]["Tables"];
export type PlanoRow = Tabelas["planos"]["Row"];
export type AssinaturaRow = Tabelas["assinaturas"]["Row"];
export type EmpresaModuloRow = Tabelas["empresa_modulos"]["Row"];
export type EmpresaLimitesRow = Tabelas["empresa_limites"]["Row"];
export type ModuloRow = Tabelas["modulos"]["Row"];
export type ConfigPlataforma = Tabelas["plataforma_config"]["Row"];
export type AuditoriaRow = Tabelas["plataforma_auditoria"]["Row"];

const falhou = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export interface Limites {
  usuarios: number | null;
  empreendimentos: number | null;
  armazenamento_gb: number | null;
  modelos_bim: number | null;
}
export interface Uso {
  usuarios: number;
  convites_pendentes: number;
  empreendimentos: number;
  modelos_bim: number;
  armazenamento_bytes: number;
}

export interface DadosAssinatura {
  assinatura: (Assinatura & { observacoes?: string; ciclo?: string; inicio?: string }) | null;
  plano: PlanoRow | null;
  plano_modulos: string[];
  excecoes: (Excecao & { motivo: string })[];
  catalogo: ModuloCatalogo[];
  limites: Limites;
  uso: Uso;
  config: {
    carencia_dias: number;
    email_comercial: string;
    whatsapp_comercial: string;
    hoje: string;
  };
  liberados: string[];
  pode_escrever: boolean;
}

export async function carregarMinhaAssinatura(): Promise<DadosAssinatura | null> {
  const { data, error } = await supabase.rpc("minha_assinatura");
  falhou(error);
  return (data as unknown as DadosAssinatura | null) ?? null;
}

export const regrasDe = (d: DadosAssinatura): RegrasModulos => ({
  catalogo: d.catalogo,
  planoModulos: d.plano_modulos,
  excecoes: d.excecoes,
  assinatura: d.assinatura,
  carenciaDias: d.config.carencia_dias,
  hoje: d.config.hoje,
});

export async function souMaster(): Promise<boolean> {
  const { data, error } = await supabase.rpc("eh_admin_master");
  if (error) return false;
  return data === true;
}

// ───────────── painel master ─────────────

export interface ResumoPlataforma {
  por_status: Record<string, number>;
  testes_vencendo: number;
  inadimplentes: number;
  mrr: number;
  empresas: number;
}
export async function resumoPlataforma(): Promise<ResumoPlataforma> {
  const { data, error } = await supabase.rpc("admin_resumo");
  falhou(error);
  return data as unknown as ResumoPlataforma;
}

export type Assinante = Database["public"]["Functions"]["admin_empresas"]["Returns"][number];
export async function listarAssinantes(): Promise<Assinante[]> {
  const { data, error } = await supabase.rpc("admin_empresas");
  falhou(error);
  return data ?? [];
}

export async function usoDaEmpresa(empresaId: string): Promise<Uso & { limites: Limites }> {
  const { data, error } = await supabase.rpc("admin_uso", { p_empresa: empresaId });
  falhou(error);
  return data as unknown as Uso & { limites: Limites };
}

export type UsuarioEmpresa = Database["public"]["Functions"]["admin_usuarios"]["Returns"][number];
export async function usuariosDaEmpresa(empresaId: string): Promise<UsuarioEmpresa[]> {
  const { data, error } = await supabase.rpc("admin_usuarios", { p_empresa: empresaId });
  falhou(error);
  return data ?? [];
}

export async function criarAssinante(p: {
  nome: string;
  cnpj: string;
  emailAdmin: string;
  planoId: string;
  diasTeste: number;
}): Promise<string> {
  const { data, error } = await supabase.rpc("admin_criar_empresa", {
    p_nome: p.nome,
    p_cnpj: p.cnpj,
    p_email_admin: p.emailAdmin,
    p_plano: p.planoId,
    p_dias_teste: p.diasTeste,
  });
  falhou(error);
  return data as string;
}

export async function lerAssinatura(empresaId: string): Promise<AssinaturaRow | null> {
  const { data, error } = await supabase
    .from("assinaturas")
    .select("*")
    .eq("empresa_id", empresaId)
    .maybeSingle();
  falhou(error);
  return data;
}

export async function atualizarAssinatura(
  empresaId: string,
  campos: Partial<Omit<AssinaturaRow, "id" | "empresa_id" | "created_at" | "updated_at">>,
) {
  const { error } = await supabase.from("assinaturas").update(campos).eq("empresa_id", empresaId);
  falhou(error);
}

export async function listarPlanos(): Promise<PlanoRow[]> {
  const { data, error } = await supabase.from("planos").select("*").order("ordem").order("nome");
  falhou(error);
  return (data ?? []).map((p) => ({
    ...p,
    preco_mensal: p.preco_mensal == null ? null : Number(p.preco_mensal),
    preco_anual: p.preco_anual == null ? null : Number(p.preco_anual),
    armazenamento_gb: p.armazenamento_gb == null ? null : Number(p.armazenamento_gb),
  }));
}

export async function listarPlanoModulos(): Promise<{ plano_id: string; modulo_chave: string }[]> {
  const { data, error } = await supabase.from("plano_modulos").select("plano_id, modulo_chave");
  falhou(error);
  return data ?? [];
}

export type CamposPlano = Pick<
  PlanoRow,
  | "nome"
  | "descricao"
  | "preco_mensal"
  | "preco_anual"
  | "ativo"
  | "ordem"
  | "max_usuarios"
  | "max_empreendimentos"
  | "armazenamento_gb"
  | "max_modelos_bim"
>;

export async function salvarPlano(
  p: CamposPlano & { id?: string },
  modulos: string[],
): Promise<string> {
  const { id, ...campos } = p;
  let planoId = id;
  if (id) {
    const { error } = await supabase.from("planos").update(campos).eq("id", id);
    falhou(error);
  } else {
    const { data, error } = await supabase.from("planos").insert(campos).select("id").single();
    falhou(error);
    planoId = data!.id;
  }
  const atuais = (await listarPlanoModulos())
    .filter((x) => x.plano_id === planoId)
    .map((x) => x.modulo_chave);
  const tirar = atuais.filter((m) => !modulos.includes(m));
  const por = modulos.filter((m) => !atuais.includes(m));
  if (tirar.length) {
    const { error } = await supabase
      .from("plano_modulos")
      .delete()
      .eq("plano_id", planoId!)
      .in("modulo_chave", tirar);
    falhou(error);
  }
  if (por.length) {
    const { error } = await supabase
      .from("plano_modulos")
      .insert(por.map((modulo_chave) => ({ plano_id: planoId!, modulo_chave })));
    falhou(error);
  }
  return planoId!;
}

export async function assinantesNoPlano(planoId: string): Promise<number> {
  const { count, error } = await supabase
    .from("assinaturas")
    .select("id", { count: "exact", head: true })
    .eq("plano_id", planoId)
    .not("status", "eq", "cancelada");
  falhou(error);
  return count ?? 0;
}

export async function listarModulosCatalogo(): Promise<ModuloRow[]> {
  const { data, error } = await supabase.from("modulos").select("*").order("ordem");
  falhou(error);
  return data ?? [];
}

export async function atualizarModulo(chave: string, campos: Partial<Omit<ModuloRow, "chave">>) {
  const { error } = await supabase.from("modulos").update(campos).eq("chave", chave);
  falhou(error);
}

export async function excecoesDaEmpresa(empresaId: string): Promise<EmpresaModuloRow[]> {
  const { data, error } = await supabase
    .from("empresa_modulos")
    .select("*")
    .eq("empresa_id", empresaId);
  falhou(error);
  return data ?? [];
}

// Grade de módulos do assinante: "plano" apaga a exceção; "extra"/"bloqueado" gravam a exceção.
export async function definirExcecao(
  empresaId: string,
  modulo: string,
  estado: "plano" | "extra" | "bloqueado",
  validoAte: string | null,
  motivo: string,
) {
  if (estado === "plano") {
    const { error } = await supabase
      .from("empresa_modulos")
      .delete()
      .eq("empresa_id", empresaId)
      .eq("modulo_chave", modulo);
    falhou(error);
    return;
  }
  const { error } = await supabase.from("empresa_modulos").upsert(
    {
      empresa_id: empresaId,
      modulo_chave: modulo,
      liberado: estado === "extra",
      valido_ate: validoAte,
      motivo: motivo.trim(),
    },
    { onConflict: "empresa_id,modulo_chave" },
  );
  falhou(error);
}

export async function limitesDaEmpresa(empresaId: string): Promise<EmpresaLimitesRow | null> {
  const { data, error } = await supabase
    .from("empresa_limites")
    .select("*")
    .eq("empresa_id", empresaId)
    .maybeSingle();
  falhou(error);
  return data;
}

export async function salvarLimites(
  empresaId: string,
  l: Partial<Omit<EmpresaLimitesRow, "empresa_id" | "updated_at">>,
) {
  const { error } = await supabase.from("empresa_limites").upsert({ empresa_id: empresaId, ...l });
  falhou(error);
}

export async function lerConfigPlataforma(): Promise<ConfigPlataforma> {
  const { data, error } = await supabase.from("plataforma_config").select("*").single();
  falhou(error);
  return data!;
}

export async function salvarConfigPlataforma(
  campos: Partial<Omit<ConfigPlataforma, "id" | "updated_at">>,
) {
  const { error } = await supabase.from("plataforma_config").update(campos).eq("id", true);
  falhou(error);
}

export async function listarAuditoria(f: {
  empresaId?: string;
  tabela?: string;
  limite?: number;
}): Promise<AuditoriaRow[]> {
  let q = supabase
    .from("plataforma_auditoria")
    .select("*")
    .order("em", { ascending: false })
    .limit(f.limite ?? 200);
  if (f.empresaId) q = q.eq("empresa_id", f.empresaId);
  if (f.tabela) q = q.eq("tabela", f.tabela);
  const { data, error } = await q;
  falhou(error);
  return data ?? [];
}
