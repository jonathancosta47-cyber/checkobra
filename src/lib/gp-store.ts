// Gestão de Pessoas no Supabase: configuração, escalas, CNOs, cercas e horário da obra, pessoas
// (extensão dos trabalhadores do SST), PIN e login do trabalhador, totens, termo de ciência.
// Marcações e acessos só entram pelas funções do banco (gp_marcar / gp_marcar_totem).
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import type { Cerca, Escala } from "./ponto";
import { sha256Hex } from "./ponto";

type Tabelas = Database["public"]["Tables"];
// rep_inpi: migration 20261224000500 (tipar quando os tipos forem regenerados)
export type ConfigGp = Tabelas["gp_config"]["Row"] & { rep_inpi?: string };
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
  campos: Partial<
    Omit<ConfigGp, "empresa_id" | "updated_at" | "ponto_oficial_liberado" | "rep_inpi">
  >,
) {
  const cfg = await lerConfigGp();
  if (!cfg) throw new Error("Abra a Gestão de Pessoas uma vez antes de configurar.");
  const { error } = await supabase
    .from("gp_config")
    .update(campos)
    .eq("empresa_id", cfg.empresa_id);
  falhou(error);
}
export async function salvarInpi(inpi: string) {
  const cfg = await lerConfigGp();
  if (!cfg) throw new Error("Abra a Gestão de Pessoas uma vez antes de configurar.");
  const { error } = await supabase
    .from("gp_config")
    .update({ rep_inpi: inpi.replace(/\D/g, "") } as never)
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

// ───────────── marcação (celular) ─────────────

export type MarcacaoRow = Tabelas["gp_marcacoes"]["Row"];
export interface DadosMarcacao {
  lat: number | null;
  lng: number | null;
  precisao: number | null;
  tipo: string;
  justificativa: string;
  dispositivo: string;
  foto_path?: string | null;
  offline_em?: string; // hora do aparelho (fila offline)
}
const msgBanco = (m: string) => m.replace(/^.*?ERROR:\s*/i, "");
export async function marcar(d: DadosMarcacao): Promise<MarcacaoRow> {
  const { data, error } = await supabase.rpc("gp_marcar", { p: d as unknown as NonNullable<Json> });
  if (error) throw Object.assign(new Error(msgBanco(error.message)), { codigo: error.code });
  return data as unknown as MarcacaoRow;
}
export async function marcacoesDaPessoa(
  pessoaId: string,
  desde: string,
  ate?: string,
): Promise<MarcacaoRow[]> {
  let q = supabase
    .from("gp_marcacoes")
    .select("*")
    .eq("pessoa_id", pessoaId)
    .gte("data_hora", desde)
    .order("nsr");
  if (ate) q = q.lt("data_hora", ate);
  const { data, error } = await q;
  falhou(error);
  return data ?? [];
}
export async function enviarFotoPonto(
  empresaId: string,
  pessoaId: string,
  arquivo: File,
): Promise<string> {
  const { comprimirParaEnvio } = await import("./imagens");
  const corpo = await comprimirParaEnvio(arquivo, 1024);
  const caminho = `${empresaId}/ponto/${pessoaId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from("sst")
    .upload(caminho, corpo, { contentType: "image/jpeg" });
  falhou(error);
  return caminho;
}
export interface Comprovante {
  empresa: string;
  cnpj: string | null;
  trabalhador: string;
  cpf: string | null;
  matricula: string | null;
  obra: string | null;
  cno: string | null;
  nsr: number;
  data_hora: string;
  recebida_em: string;
  offline: boolean;
  origem: string;
  tipo: string;
  dentro_cerca: boolean | null;
  lat: number | null;
  lng: number | null;
  precisao_m: number | null;
  justificativa: string;
  hash: string;
  hash_anterior: string;
  oficial: boolean;
}
export async function comprovante(marcacaoId: string): Promise<Comprovante | null> {
  // TODO: tipar quando a migration 20261224000300 estiver aplicada e os tipos regenerados
  const rpc = supabase.rpc as unknown as (
    f: string,
    a: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc.call(supabase, "gp_comprovante", { p_marcacao: marcacaoId });
  falhou(error);
  return (data as unknown as Comprovante | null) ?? null;
}

// Fila offline no aparelho: a marcação feita sem internet guarda a hora do aparelho e vai quando
// a conexão voltar (o banco marca "coletada offline" e registra também a hora da chegada).
export interface ItemFila extends DadosMarcacao {
  id: string;
  offline_em: string;
  erro?: string;
}
const chaveFila = (perfilId: string) => `checkobra:ponto:fila:${perfilId}`;
export function lerFila(perfilId: string): ItemFila[] {
  try {
    return JSON.parse(localStorage.getItem(chaveFila(perfilId)) ?? "[]") as ItemFila[];
  } catch {
    return [];
  }
}
const gravarFila = (perfilId: string, f: ItemFila[]) =>
  localStorage.setItem(chaveFila(perfilId), JSON.stringify(f));
export function enfileirar(perfilId: string, d: DadosMarcacao): ItemFila {
  const item: ItemFila = {
    ...d,
    foto_path: null,
    id: crypto.randomUUID(),
    offline_em: new Date().toISOString(),
  };
  gravarFila(perfilId, [...lerFila(perfilId), item]);
  return item;
}
// Envia na ordem; para no primeiro erro de rede; erro do banco fica no item (para o RH tratar).
export async function sincronizarFila(
  perfilId: string,
): Promise<{ enviados: number; pendentes: number }> {
  let fila = lerFila(perfilId);
  let enviados = 0;
  for (const item of [...fila]) {
    if (item.erro) continue;
    try {
      const { id: _i, erro: _e, ...d } = item;
      await marcar(d);
      enviados++;
      fila = fila.filter((x) => x.id !== item.id);
    } catch (e) {
      const codigo = (e as { codigo?: string }).codigo;
      if (!codigo) break; // sem rede: tenta depois
      fila = fila.map((x) =>
        x.id === item.id ? { ...x, erro: e instanceof Error ? e.message : String(e) } : x,
      );
    }
    gravarFila(perfilId, fila);
  }
  gravarFila(perfilId, fila);
  return { enviados, pendentes: fila.length };
}
export const descartarDaFila = (perfilId: string, id: string) =>
  gravarFila(
    perfilId,
    lerFila(perfilId).filter((x) => x.id !== id),
  );

// ───────────── totem ─────────────

export type RespostaTotem =
  | {
      acao: "ponto";
      permitido: true;
      nome: string;
      nsr: number;
      data_hora: string;
      hash: string;
      id: string;
    }
  | {
      acao: "acesso";
      tipo: "entrada" | "saida";
      permitido: boolean;
      motivo: string;
      nome: string;
      data_hora: string;
      id: string;
    }
  | { acao: "termo"; nome: string; texto: string };
export async function marcarTotem(p: {
  totem_id: string;
  trabalhador_id?: string;
  matricula?: string;
  pin?: string;
  tipo?: "entrada" | "saida";
  foto_path?: string | null;
  aceite_termo?: boolean;
}): Promise<RespostaTotem> {
  const { data, error } = await supabase.rpc("gp_marcar_totem", {
    p: p as unknown as NonNullable<Json>,
  });
  if (error) throw new Error(msgBanco(error.message));
  return data as unknown as RespostaTotem;
}
// último acesso de hoje da pessoa na obra (para sugerir entrada ou saída)
export async function ultimoAcesso(pessoaId: string, empreendimentoId: string, desde: string) {
  const { data, error } = await supabase
    .from("gp_acessos")
    .select("tipo, permitido, data_hora")
    .eq("pessoa_id", pessoaId)
    .eq("empreendimento_id", empreendimentoId)
    .gte("data_hora", desde)
    .order("data_hora", { ascending: false })
    .limit(1)
    .maybeSingle();
  falhou(error);
  return data;
}
export async function vinculoDe(
  trabalhadorId: string,
): Promise<{ vinculo: string; nome: string } | null> {
  const { data, error } = await supabase
    .from("gp_pessoas")
    .select("vinculo, sst_trabalhadores(nome)")
    .eq("trabalhador_id", trabalhadorId)
    .maybeSingle();
  falhou(error);
  if (!data) return null;
  return {
    vinculo: data.vinculo,
    nome: (data.sst_trabalhadores as unknown as { nome: string } | null)?.nome ?? "",
  };
}

// ───────────── espelho: tratamentos, feriados, fechamento, banco de horas ─────────────

export type TratamentoRow = Tabelas["gp_tratamentos"]["Row"];
export type FechamentoRow = Tabelas["gp_fechamentos"]["Row"];
export type BancoRow = Tabelas["gp_banco_horas"]["Row"];

export async function tratamentosDaPessoa(
  pessoaId: string,
  inicio: string,
  fim: string,
): Promise<TratamentoRow[]> {
  const { data, error } = await supabase
    .from("gp_tratamentos")
    .select("*")
    .eq("pessoa_id", pessoaId)
    .gte("data", inicio)
    .lte("data", fim)
    .order("created_at");
  falhou(error);
  return data ?? [];
}
export async function tratar(
  d: Pick<TratamentoRow, "pessoa_id" | "data" | "tipo" | "motivo"> &
    Partial<
      Pick<TratamentoRow, "marcacao_id" | "data_hora" | "minutos" | "categoria" | "tratamento_id">
    >,
  autorId: string,
) {
  const { error } = await supabase.from("gp_tratamentos").insert({ ...d, autor_id: autorId });
  if (error) throw new Error(error.message.replace(/^.*?ERROR:\s*/i, ""));
}
// Feriados: nacionais (calculados) + dias sem expediente do calendário do Cronograma da obra
// (feriados locais e paralisações): no ponto, dia sem jornada prevista (não gera falta).
export async function feriadosDaObra(
  empreendimentoId: string | null,
  anos: number[],
): Promise<Set<string>> {
  const { feriadosNacionais } = await import("./assistencia");
  const r = new Set(anos.flatMap((a) => feriadosNacionais(a).map((f) => f.data)));
  if (empreendimentoId) {
    const { data } = await supabase
      .from("lp_paralisacoes")
      .select("data")
      .eq("empreendimento_id", empreendimentoId);
    for (const x of data ?? []) r.add(x.data);
  }
  return r;
}
export async function fechamentosDoPeriodo(inicio: string): Promise<FechamentoRow[]> {
  const { data, error } = await supabase.from("gp_fechamentos").select("*").eq("inicio", inicio);
  falhou(error);
  return data ?? [];
}
export async function abrirFechamentos(pessoas: string[], inicio: string, fim: string) {
  if (!pessoas.length) return;
  const { error } = await supabase.from("gp_fechamentos").upsert(
    pessoas.map((pessoa_id) => ({ pessoa_id, inicio, fim })),
    { onConflict: "pessoa_id,inicio", ignoreDuplicates: true },
  );
  falhou(error);
}
export async function mudarFechamento(
  id: string,
  status: string,
  motivo = "",
  totais: unknown = null,
) {
  const { error } = await supabase.rpc("gp_mudar_fechamento", {
    p_id: id,
    p_status: status,
    p_motivo: motivo,
    ...(totais ? { p_totais: totais as NonNullable<Json> } : {}),
  });
  if (error) throw new Error(error.message.replace(/^.*?ERROR:\s*/i, ""));
}
export async function historicoFechamento(id: string) {
  const { data, error } = await supabase
    .from("gp_fechamento_historico")
    .select("*")
    .eq("fechamento_id", id)
    .order("em");
  falhou(error);
  return data ?? [];
}
export async function bancoDaPessoa(pessoaId: string): Promise<BancoRow[]> {
  const { data, error } = await supabase
    .from("gp_banco_horas")
    .select("*")
    .eq("pessoa_id", pessoaId)
    .order("competencia");
  falhou(error);
  return data ?? [];
}
export async function lancarBanco(
  d: Pick<
    BancoRow,
    "pessoa_id" | "competencia" | "minutos" | "vencimento" | "motivo" | "fechamento_id"
  >,
) {
  const { error } = await supabase.from("gp_banco_horas").insert(d);
  falhou(error);
}
// próprios ativos das obras que a pessoa vê, com escala
export async function propriosComEscala() {
  const { data, error } = await supabase
    .from("gp_pessoas")
    .select(
      "trabalhador_id, matricula, escala_id, situacao, cno_padrao_id, sst_trabalhadores(nome, funcao, sst_trabalhador_obras(empreendimento_id))",
    )
    .eq("vinculo", "proprio");
  falhou(error);
  return (data ?? []).map((p) => {
    const t = p.sst_trabalhadores as unknown as {
      nome: string;
      funcao: string;
      sst_trabalhador_obras: { empreendimento_id: string }[] | null;
    } | null;
    return {
      id: p.trabalhador_id,
      nome: t?.nome ?? "",
      funcao: t?.funcao ?? "",
      matricula: p.matricula,
      escala_id: p.escala_id,
      situacao: p.situacao,
      cno_padrao_id: p.cno_padrao_id,
      obras: (t?.sst_trabalhador_obras ?? []).map((o) => o.empreendimento_id),
    };
  });
}

// ───────────── efetivo e alocação ─────────────

// (funções novas: tipar quando a migration 20261224000400 estiver aplicada e os tipos regenerados)
const rpcSolto = (fn: string, args: Record<string, unknown>) =>
  (
    supabase.rpc as unknown as (
      f: string,
      a: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>
  ).call(supabase, fn, args);

export interface LinhaEfetivoGp {
  vinculo: "proprio" | "terceiro";
  empreiteiro_id: string | null;
  empresa: string;
  funcao: string;
  quantidade: number;
}
// efetivo agregado do dia (sem nomes) — para o RDO e quem só acompanha
export async function efetivoAgregado(
  empreendimentoId: string,
  data: string,
): Promise<LinhaEfetivoGp[] | null> {
  const { data: r, error } = await rpcSolto("gp_efetivo_do_dia", {
    p_emp: empreendimentoId,
    p_data: data,
  });
  falhou(error);
  return (r as LinhaEfetivoGp[] | null) ?? null;
}
export async function pessoasDiaPorEmpresa(empreendimentoId: string, inicio: string, fim: string) {
  const { data, error } = await rpcSolto("gp_pessoas_dia", {
    p_emp: empreendimentoId,
    p_inicio: inicio,
    p_fim: fim,
  });
  falhou(error);
  return ((data as { empreiteiro_id: string | null; pessoas_dia: number }[] | null) ?? []).map(
    (x) => ({
      ...x,
      pessoas_dia: Number(x.pessoas_dia),
    }),
  );
}
export type AcessoRow = Tabelas["gp_acessos"]["Row"];
export async function marcacoesDaObra(
  empreendimentoId: string,
  desde: string,
  ate: string,
): Promise<MarcacaoRow[]> {
  const { data, error } = await supabase
    .from("gp_marcacoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .gte("data_hora", desde)
    .lt("data_hora", ate)
    .order("data_hora");
  falhou(error);
  return data ?? [];
}
export async function acessosDaObra(
  empreendimentoId: string,
  desde: string,
  ate: string,
): Promise<AcessoRow[]> {
  const { data, error } = await supabase
    .from("gp_acessos")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .gte("data_hora", desde)
    .lt("data_hora", ate)
    .order("data_hora");
  falhou(error);
  return data ?? [];
}
export type AlocacaoRow = Tabelas["gp_alocacoes"]["Row"];
export async function alocacoesDaObra(
  empreendimentoId: string,
  inicio: string,
  fim: string,
): Promise<AlocacaoRow[]> {
  const { data, error } = await supabase
    .from("gp_alocacoes")
    .select("*")
    .eq("empreendimento_id", empreendimentoId)
    .gte("data", inicio)
    .lte("data", fim);
  falhou(error);
  return data ?? [];
}
export async function alocar(
  d: Pick<
    AlocacaoRow,
    | "pessoa_id"
    | "data"
    | "empreendimento_id"
    | "cno_id"
    | "tarefa_id"
    | "codigo_sequencia"
    | "minutos"
    | "motivo"
  >,
) {
  const { error } = await supabase.from("gp_alocacoes").insert(d);
  falhou(error);
}
export async function apagarAlocacao(id: string) {
  const { error } = await supabase.from("gp_alocacoes").delete().eq("id", id);
  falhou(error);
}
// pessoas das obras (nome, função, empresa, vínculo) para o efetivo
export async function pessoasDaObra(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("sst_trabalhador_obras")
    .select("trabalhador_id, sst_trabalhadores(nome, funcao, empreiteiro_id, gp_pessoas(vinculo))")
    .eq("empreendimento_id", empreendimentoId);
  falhou(error);
  return (data ?? []).map((x) => {
    const t = x.sst_trabalhadores as unknown as {
      nome: string;
      funcao: string;
      empreiteiro_id: string | null;
      gp_pessoas: { vinculo: string } | { vinculo: string }[] | null;
    } | null;
    const g = Array.isArray(t?.gp_pessoas) ? t?.gp_pessoas[0] : t?.gp_pessoas;
    return {
      id: x.trabalhador_id,
      nome: t?.nome ?? "",
      funcao: t?.funcao ?? "",
      empreiteiro_id: t?.empreiteiro_id ?? null,
      vinculo: (g?.vinculo ?? (t?.empreiteiro_id ? "terceiro" : "proprio")) as
        "proprio" | "terceiro",
    };
  });
}
// tarefas do Prazo da obra (para classificar horas por serviço)
export async function tarefasDaObra(empreendimentoId: string) {
  const { data, error } = await supabase
    .from("lp_tarefas")
    .select("id, nome, codigo_sequencia, inicio, termino")
    .eq("empreendimento_id", empreendimentoId)
    .order("inicio");
  falhou(error);
  return data ?? [];
}

// ───────────── arquivos fiscais (AFD/AEJ) e folha ─────────────

export async function dadosEmpregador(): Promise<{ nome: string; cnpj: string }> {
  const { data, error } = await supabase.from("empresas").select("nome, cnpj").limit(1).single();
  falhou(error);
  return { nome: data?.nome ?? "", cnpj: data?.cnpj ?? "" };
}
// CPF dos próprios (só o RH lê o sigilo)
export async function cpfsDasPessoas(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from("sst_trabalhador_sigilo")
    .select("trabalhador_id, cpf")
    .in("trabalhador_id", ids);
  falhou(error);
  return new Map((data ?? []).map((x) => [x.trabalhador_id, x.cpf ?? ""]));
}
export interface LinhaAfdDb {
  nsr: number;
  tipo: number;
  data_hora: string;
  gravado_em: string;
  cpf: string;
  nome: string;
  operacao: string;
  origem: string;
  offline: boolean;
  fuso: string;
}
// todos os registros do REP desde o NSR 1 até `ate` (em páginas de 1000)
export async function registrosAfd(ate: string): Promise<LinhaAfdDb[]> {
  const rpc = supabase.rpc as unknown as (
    f: string,
    a: Record<string, unknown>,
  ) => {
    range: (
      de: number,
      ate: number,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  const r: LinhaAfdDb[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await rpc
      .call(supabase, "gp_afd_registros", { p_ate: ate })
      .range(de, de + 999);
    falhou(error);
    const pag = (data as LinhaAfdDb[] | null) ?? [];
    r.push(...pag.map((x) => ({ ...x, nsr: Number(x.nsr), tipo: Number(x.tipo) })));
    if (pag.length < 1000) return r;
  }
}
