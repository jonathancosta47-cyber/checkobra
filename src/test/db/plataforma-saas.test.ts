// @vitest-environment node
// Plataforma SaaS: o master libera módulos por plano/exceção; o banco bloqueia leitura e escrita de
// módulo não contratado, deixa só leitura quando a assinatura é suspensa, aplica limites e audita.
// Um usuário comum não lê a assinatura de outra empresa, não vira master e não mexe nas exceções.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
const MASTER = "77777777-7777-4777-8777-777777777777"; // dono da plataforma, sem empresa

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";
const erro = async (p: Promise<unknown>) => {
  try {
    await p;
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

let db: PGlite;
let empresaB = "";
let emp = "";
const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${ADMIN_B}', 'admin@b', now()), ('${MASTER}', 'master@plataforma', now());
    insert into public.perfis (id, empresa_id, nome, papel) values ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro');
    insert into public.plataforma_admins (user_id) values ('${MASTER}');
  `);
  empresaB = (
    await um<{ id: string }>(db, "select id from empresas where id <> $1 limit 1", [EMPRESA_A])
  ).id;
  await db.query(
    "insert into perfis (id, empresa_id, nome, papel) values ($1, $2, 'Admin B', 'admin_empresa')",
    [ADMIN_B, empresaB],
  );
  emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
}, 60_000);

const meusModulos = async (u: string) =>
  (await q<{ m: string }>(u, "select meus_modulos() as m")).rows.map((r) => r.m);
const criarQuadroSup = (u: string) => q(u, "select sup_preparar()");
const novaDemanda = async (u: string) => {
  const l = await um<{ id: string; quadro_id: string }>(
    db,
    "select l.id, l.quadro_id from sup_listas l join sup_quadros q on q.id = l.quadro_id where q.empresa_id = $1 order by l.ordem limit 1",
    [EMPRESA_A],
  );
  return q(
    u,
    "insert into sup_demandas (empreendimento_id, quadro_id, lista_id, titulo) values ($1, $2, $3, 'Aço') returning id",
    [emp, l.quadro_id, l.id],
  );
};

describe("seed e autocadastro", () => {
  it("empresas existentes têm assinatura; a nova ganha teste no plano padrão", async () => {
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int n from empresas e left join assinaturas a on a.empresa_id = e.id where a.id is null",
    );
    expect(n.n).toBe(0);
    const nova = await um<{ id: string }>(
      db,
      "insert into empresas (nome) values ('Nova Ltda') returning id",
    );
    const a = await um<{ status: string; plano: string; dias: number }>(
      db,
      "select a.status, p.nome plano, (a.fim_teste - sup_hoje()) dias from assinaturas a join planos p on p.id = a.plano_id where a.empresa_id = $1",
      [nova.id],
    );
    expect(a).toEqual({ status: "teste", plano: "Construtora", dias: 14 });
    const cat = await um<{ n: number; essenciais: number }>(
      db,
      "select count(*)::int n, count(*) filter (where essencial)::int essenciais from modulos",
    );
    expect(cat).toEqual({ n: 24, essenciais: 4 }); // + gestao_vista, estoque, os 3 de suprimentos, sst, gestao_pessoas e tarefas
  });
});

describe("segurança", () => {
  it("usuário comum não lê assinatura de outra empresa nem a auditoria", async () => {
    expect((await q(ENG_A, "select empresa_id from assinaturas")).rows).toEqual([
      { empresa_id: EMPRESA_A },
    ]);
    expect((await q(ENG_A, "select 1 from plataforma_auditoria")).rows).toHaveLength(0);
    expect((await q(MASTER, "select 1 from assinaturas")).rows.length).toBeGreaterThanOrEqual(2);
  });

  it("ninguém se torna master pelo app nem mexe em exceções, planos ou assinatura", async () => {
    expect(
      await resultado(q(ENG_A, "insert into plataforma_admins (user_id) values ($1)", [ENG_A])),
    ).toBe("42501");
    expect(
      await resultado(q(MASTER, "insert into plataforma_admins (user_id) values ($1)", [ENG_A])),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into empresa_modulos (empresa_id, modulo_chave, liberado) values ($1, 'bim', true)",
          [EMPRESA_A],
        ),
      ),
    ).toBe("42501");
    const up = await q(
      ENG_A,
      "update assinaturas set status = 'ativa', plano_id = plano_id returning id",
    );
    expect(up.rows).toHaveLength(0);
    expect(await resultado(q(ENG_A, "update planos set preco_mensal = 1 returning id"))).toBe("ok");
    expect((await q(ENG_A, "update planos set preco_mensal = 1 returning id")).rows).toHaveLength(
      0,
    );
    expect(await resultado(q(ENG_A, "select admin_resumo()"))).toBe("42501");
    expect(await resultado(q(ENG_A, "select * from admin_usuarios($1)", [EMPRESA_A]))).toBe(
      "42501",
    );
    expect(await resultado(q(ENG_A, "select modulo_liberado($1, 'bim')", [empresaB]))).toBe(
      "42501",
    );
    // o master não vê os dados das obras
    expect((await q(MASTER, "select 1 from empreendimentos")).rows).toHaveLength(0);
    expect((await q(MASTER, "select 1 from empresas")).rows.length).toBeGreaterThanOrEqual(2);
  });
});

describe("plano sem Suprimentos, extra até uma data e suspensão", () => {
  let plano = "";
  it("o master cria um plano sem Suprimentos e coloca a empresa nele", async () => {
    await criarQuadroSup(ENG_A); // o quadro existe antes de trocar de plano
    expect((await novaDemanda(ENG_A)).rows).toHaveLength(1);
    plano = (
      await q<{ id: string }>(
        MASTER,
        "insert into planos (nome, max_empreendimentos) values ('Sem compras', 1) returning id",
      )
    ).rows[0]!.id;
    await q(
      MASTER,
      "insert into plano_modulos (plano_id, modulo_chave) select $1, chave from modulos where not essencial and chave <> 'suprimentos'",
      [plano],
    );
    await q(MASTER, "update assinaturas set plano_id = $2 where empresa_id = $1", [
      EMPRESA_A,
      plano,
    ]);
    expect(await meusModulos(ENG_A)).not.toContain("suprimentos");
    expect(await meusModulos(ENG_A)).toContain("inicio");
  });

  it("módulo fora do plano: não lê nem grava (RLS)", async () => {
    expect((await q(ENG_A, "select 1 from sup_demandas")).rows).toHaveLength(0);
    expect(await resultado(novaDemanda(ENG_A))).toBe("42501");
    expect((await q(ENG_A, "select 1 from lp_tarefas")).rows.length).toBeGreaterThanOrEqual(0);
  });

  it("extra até uma data libera; data vencida não", async () => {
    await q(
      MASTER,
      "insert into empresa_modulos (empresa_id, modulo_chave, liberado, valido_ate, motivo) values ($1, 'suprimentos', true, sup_hoje() + 10, 'teste do módulo')",
      [EMPRESA_A],
    );
    expect(await meusModulos(ENG_A)).toContain("suprimentos");
    expect((await q(ENG_A, "select 1 from sup_demandas")).rows).toHaveLength(1);
    expect((await novaDemanda(ENG_A)).rows).toHaveLength(1);
    await q(
      MASTER,
      "update empresa_modulos set valido_ate = sup_hoje() - 1 where empresa_id = $1",
      [EMPRESA_A],
    );
    expect(await meusModulos(ENG_A)).not.toContain("suprimentos");
    await q(MASTER, "update empresa_modulos set valido_ate = null where empresa_id = $1", [
      EMPRESA_A,
    ]);
  });

  it("bloqueio explícito tira um módulo do plano", async () => {
    await q(
      MASTER,
      "insert into empresa_modulos (empresa_id, modulo_chave, liberado, motivo) values ($1, 'bim', false, 'bloqueado')",
      [EMPRESA_A],
    );
    expect(await meusModulos(ENG_A)).not.toContain("bim");
    await q(MASTER, "delete from empresa_modulos where empresa_id = $1 and modulo_chave = 'bim'", [
      EMPRESA_A,
    ]);
  });

  it("suspensa: lê o que era contratado, não grava nem apaga; reativar volta", async () => {
    await q(MASTER, "update assinaturas set status = 'suspensa' where empresa_id = $1", [
      EMPRESA_A,
    ]);
    expect((await q(ENG_A, "select 1 from sup_demandas")).rows.length).toBeGreaterThan(0);
    expect(await resultado(novaDemanda(ENG_A))).toBe("42501");
    expect((await q(ENG_A, "delete from sup_demandas returning id")).rows).toHaveLength(0);
    expect(
      (await q(ENG_A, "update empreendimentos set nome = nome returning id")).rows,
    ).toHaveLength(0);
    expect(await resultado(q(ENG_A, "insert into empreendimentos (nome) values ('X')"))).toBe(
      "42501",
    );
    const ms = await meusModulos(ENG_A);
    expect(ms).toContain("inicio");
    expect(ms).not.toContain("fvs");
    const mi = (await q<{ j: { pode_escrever: boolean } }>(ENG_A, "select minha_assinatura() j"))
      .rows[0]!.j;
    expect(mi.pode_escrever).toBe(false);
    await q(MASTER, "update assinaturas set status = 'ativa' where empresa_id = $1", [EMPRESA_A]);
    expect((await novaDemanda(ENG_A)).rows).toHaveLength(1);
  });

  it("inadimplente: dentro da carência grava; depois fica só leitura; teste vencido também", async () => {
    await q(
      MASTER,
      "update assinaturas set status = 'inadimplente', vence_em = sup_hoje() - 3 where empresa_id = $1",
      [EMPRESA_A],
    );
    expect((await novaDemanda(ENG_A)).rows).toHaveLength(1);
    await q(MASTER, "update assinaturas set vence_em = sup_hoje() - 30 where empresa_id = $1", [
      EMPRESA_A,
    ]);
    expect(await resultado(novaDemanda(ENG_A))).toBe("42501");
    await q(
      MASTER,
      "update assinaturas set status = 'teste', fim_teste = sup_hoje() - 1 where empresa_id = $1",
      [EMPRESA_A],
    );
    expect(await resultado(novaDemanda(ENG_A))).toBe("42501");
    await q(
      MASTER,
      "update assinaturas set status = 'ativa', vence_em = null, fim_teste = null where empresa_id = $1",
      [EMPRESA_A],
    );
  });

  it("módulo desligado na plataforma some para todos", async () => {
    await q(MASTER, "update modulos set ativo_na_plataforma = false where chave = 'projetos'");
    expect(await meusModulos(ENG_A)).not.toContain("projetos");
    await q(MASTER, "update modulos set ativo_na_plataforma = true where chave = 'projetos'");
  });
});

describe("limites e auditoria", () => {
  it("limite de empreendimentos com mensagem clara; exceção amplia", async () => {
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int n from empreendimentos where empresa_id = $1",
      [EMPRESA_A],
    );
    expect(n.n).toBeGreaterThanOrEqual(1); // o plano "Sem compras" permite 1
    expect(await erro(q(ENG_A, "insert into empreendimentos (nome) values ('Torre nova')"))).toBe(
      "Seu plano permite 1 empreendimentos. Fale com o administrador para ampliar.",
    );
    await q(
      MASTER,
      "insert into empresa_limites (empresa_id, max_empreendimentos) values ($1, -1)",
      [EMPRESA_A],
    );
    expect(
      await resultado(q(ENG_A, "insert into empreendimentos (nome) values ('Torre nova')")),
    ).toBe("ok");
  });

  it("limite de usuários nos convites", async () => {
    await q(MASTER, "update empresa_limites set max_usuarios = 1 where empresa_id = $1", [
      EMPRESA_A,
    ]);
    const adm = "88888888-8888-4888-8888-888888888888";
    await db.query("insert into auth.users (id, email) values ($1, 'adm@a')", [adm]);
    await db
      .query(
        "insert into perfis (id, empresa_id, nome, papel) values ($1, $2, 'Adm A', 'admin_empresa')",
        [adm, EMPRESA_A],
      )
      .catch(() => null);
    expect(
      await erro(
        q(
          adm,
          "insert into convites (empresa_id, email, papel) values ($1, 'x@a.com', 'inspetor')",
          [EMPRESA_A],
        ),
      ),
    ).toMatch(/Seu plano permite 1 usuários/);
  });

  it("auditoria registra quem alterou, antes e depois", async () => {
    const r = await q<{ tabela: string; acao: string; usuario_id: string }>(
      MASTER,
      "select tabela, acao, usuario_id from plataforma_auditoria where empresa_id = $1 and tabela = 'assinaturas' order by em",
      [EMPRESA_A],
    );
    expect(r.rows.length).toBeGreaterThanOrEqual(4);
    expect(r.rows.filter((x) => x.acao === "update").every((x) => x.usuario_id === MASTER)).toBe(
      true,
    );
  });

  it("master cria empresa com teste e convite para o admin", async () => {
    const planoId = (await um<{ id: string }>(db, "select id from planos where nome = 'Essencial'"))
      .id;
    const id = (
      await q<{ id: string }>(
        MASTER,
        "select admin_criar_empresa('Construtora Nova', '12.345.678/0001-90', 'Dono@Nova.com', $1, 30) id",
        [planoId],
      )
    ).rows[0]!.id;
    const a = await um<{ status: string; plano_id: string; dias: number }>(
      db,
      "select status, plano_id, fim_teste - sup_hoje() dias from assinaturas where empresa_id = $1",
      [id],
    );
    expect(a).toEqual({ status: "teste", plano_id: planoId, dias: 30 });
    const c = await um<{ email: string; papel: string }>(
      db,
      "select email, papel from convites where empresa_id = $1",
      [id],
    );
    expect(c).toEqual({ email: "dono@nova.com", papel: "admin_empresa" });
    expect(
      await resultado(q(ENG_A, "select admin_criar_empresa('X', '', 'x@y.com', $1, 0)", [planoId])),
    ).toBe("42501");
    const resumo = (
      await q<{ r: { empresas: number; testes_vencendo: number } }>(
        MASTER,
        "select admin_resumo() r",
      )
    ).rows[0]!.r;
    expect(resumo.empresas).toBeGreaterThanOrEqual(3);
  });
});
