// @vitest-environment node
// Diário de Obra: um RDO por dia e empreendimento, numeração, edição só em rascunho (também nos
// filhos), fechar e reabrir só admin/engenheiro (com validação e motivo), RLS e fotos.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let empreiteiro = "";
beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
  `);
  const b = (
    await db.query<{ id: string }>("select id from empresas where id <> $1 limit 1", [EMPRESA_A])
  ).rows[0]!.id;
  await db.query(
    "insert into perfis (id, empresa_id, nome, papel) values ($1, $2, 'Admin B', 'admin_empresa')",
    [ADMIN_B, b],
  );
  emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  empreiteiro = (
    await um<{ id: string }>(db, "select id from empreiteiros where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
}, 60_000);

const novo = (u: string, data: string) =>
  asUser(db, u, (tx) =>
    um<{ id: string; numero: number }>(
      tx,
      "insert into rdo_diarios (empreendimento_id, data) values ($1, $2) returning id, numero",
      [emp, data],
    ),
  );
const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, (tx) => tx.query(sql, p));

describe("RDO", () => {
  it("um por dia, numerado por empreendimento; inspetor cria; outra empresa não vê", async () => {
    const a = await novo(INSP_A, "2026-12-01");
    const b = await novo(ENG_A, "2026-12-02");
    expect([a.numero, b.numero]).toEqual([1, 2]);
    expect(await resultado(novo(ENG_A, "2026-12-01"))).toBe("23505");
    expect((await q(ADMIN_B, "select 1 from rdo_diarios")).rows).toHaveLength(0);
  });

  it("fechar: só admin/engenheiro, com clima confirmado e efetivo (ou justificativa)", async () => {
    const { id } = await novo(INSP_A, "2026-12-03");
    expect(
      await resultado(q(INSP_A, "update rdo_diarios set status = 'fechado' where id = $1", [id])),
    ).toBe("42501");
    expect(
      await resultado(q(ENG_A, "update rdo_diarios set status = 'fechado' where id = $1", [id])),
    ).toBe("23514"); // clima
    await q(INSP_A, `update rdo_diarios set clima = '{"confirmado": true}' where id = $1`, [id]);
    expect(
      await resultado(q(ENG_A, "update rdo_diarios set status = 'fechado' where id = $1", [id])),
    ).toBe("23514"); // efetivo
    await q(
      INSP_A,
      "insert into rdo_efetivo (diario_id, origem, empreiteiro_id, funcao, quantidade) values ($1, 'empreiteiro', $2, 'pedreiro', 4)",
      [id, empreiteiro],
    );
    expect(
      await resultado(q(ENG_A, "update rdo_diarios set status = 'fechado' where id = $1", [id])),
    ).toBe("ok");
    const f = await um<{ fechado_por: string; fechado_em: string }>(
      db,
      "select fechado_por, fechado_em from rdo_diarios where id = $1",
      [id],
    );
    expect(f.fechado_por).toBe(ENG_A);
    // dia sem efetivo, com justificativa
    const s = await novo(INSP_A, "2026-12-04");
    await q(
      INSP_A,
      `update rdo_diarios set clima = '{"confirmado": true}', justificativa_sem_efetivo = 'Chuva o dia todo, canteiro parado' where id = $1`,
      [s.id],
    );
    expect(
      await resultado(q(ENG_A, "update rdo_diarios set status = 'fechado' where id = $1", [s.id])),
    ).toBe("ok");
  });

  it("fechado é só leitura (RDO e filhos); reabrir só admin/engenheiro, com motivo registrado", async () => {
    const { id } = await um<{ id: string }>(
      db,
      "select id from rdo_diarios where data = '2026-12-03'",
    );
    expect(
      await resultado(
        q(ENG_A, "update rdo_diarios set observacoes_gerais = 'x' where id = $1", [id]),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_ocorrencias (diario_id, tipo, descricao) values ($1, 'visita', 'Fiscal')",
          [id],
        ),
      ),
    ).toBe("42501");
    expect(await resultado(q(INSP_A, "delete from rdo_efetivo where diario_id = $1", [id]))).toBe(
      "42501",
    );
    expect(
      await resultado(q(ENG_A, "update rdo_diarios set status = 'rascunho' where id = $1", [id])),
    ).toBe("42501"); // só pela função
    expect(await resultado(q(INSP_A, "select reabrir_rdo($1, 'Corrigir efetivo')", [id]))).not.toBe(
      "ok",
    );
    expect(await resultado(q(ENG_A, "select reabrir_rdo($1, 'ok')", [id]))).toBe("23514"); // motivo curto
    expect(
      await resultado(
        q(ENG_A, "select reabrir_rdo($1, 'Corrigir o efetivo do empreiteiro')", [id]),
      ),
    ).toBe("ok");
    const r = await um<{ status: string; fechado_por: string | null }>(
      db,
      "select status, fechado_por from rdo_diarios where id = $1",
      [id],
    );
    expect(r).toEqual({ status: "rascunho", fechado_por: null });
    const h = await um<{ motivo: string; reaberto_por: string }>(
      db,
      "select motivo, reaberto_por from rdo_reaberturas where diario_id = $1",
      [id],
    );
    expect(h).toEqual({ motivo: "Corrigir o efetivo do empreiteiro", reaberto_por: ENG_A });
    expect(
      await resultado(
        q(INSP_A, "update rdo_diarios set observacoes_gerais = 'corrigido' where id = $1", [id]),
      ),
    ).toBe("ok");
  });

  it("filhos: efetivo de empreiteiro exige o empreiteiro; assinatura uma por papel; fotos pelo caminho do RDO", async () => {
    const { id } = await novo(INSP_A, "2026-12-05");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_efetivo (diario_id, origem, funcao, quantidade) values ($1, 'empreiteiro', 'servente', 2)",
          [id],
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_efetivo (diario_id, funcao, quantidade, horas) values ($1, 'encarregado', 1, 8)",
          [id],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_assinaturas (diario_id, papel, nome, assinatura) values ($1, 'encarregado', 'José', 'data:x')",
          [id],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_assinaturas (diario_id, papel, nome, assinatura) values ($1, 'encarregado', 'Outro', 'data:y')",
          [id],
        ),
      ),
    ).toBe("23505");
    const caminho = `${EMPRESA_A}/${emp}/${id}/foto.jpg`;
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into storage.objects (bucket_id, name, owner_id) values ('rdo-fotos', $1, $2)",
          [caminho, INSP_A],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into storage.objects (bucket_id, name, owner_id) values ('rdo-fotos', $1, $2)",
          [`${EMPRESA_A}/${emp}/${crypto.randomUUID()}/x.jpg`, INSP_A],
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into rdo_fotos (diario_id, caminho, legenda) values ($1, $2, 'Alvenaria 3º pav')",
          [id, caminho],
        ),
      ),
    ).toBe("ok");
    expect((await q(ADMIN_B, "select 1 from rdo_fotos")).rows).toHaveLength(0);
  });

  it("apagar: só admin/engenheiro e só rascunho", async () => {
    const { id } = await novo(INSP_A, "2026-12-06");
    expect(
      (await q(INSP_A, "delete from rdo_diarios where id = $1 returning id", [id])).rows,
    ).toHaveLength(0);
    expect(
      (await q(ENG_A, "delete from rdo_diarios where id = $1 returning id", [id])).rows,
    ).toHaveLength(1);
    const fechado = await um<{ id: string }>(
      db,
      "select id from rdo_diarios where data = '2026-12-04'",
    );
    expect(await resultado(q(ENG_A, "delete from rdo_diarios where id = $1", [fechado.id]))).toBe(
      "42501",
    );
  });
});

describe("configuração do RDO", () => {
  it("padrão na criação; inspetor lê e não altera; outra empresa não vê", async () => {
    expect(
      await resultado(
        q(INSP_A, "insert into rdo_configuracoes (chuva_impraticavel_mm) values (3)"),
      ),
    ).toBe("42501");
    const c = (
      await q(
        ENG_A,
        "insert into rdo_configuracoes (chuva_impraticavel_mm) values (3) returning frentes_externas",
      )
    ).rows[0] as { frentes_externas: string[] };
    expect(c.frentes_externas).toContain("fachada");
    expect((await q(INSP_A, "select 1 from rdo_configuracoes")).rows).toHaveLength(1);
    expect(
      (await q(INSP_A, "update rdo_configuracoes set chuva_impraticavel_mm = 9 returning 1")).rows,
    ).toHaveLength(0);
    expect((await q(ADMIN_B, "select 1 from rdo_configuracoes")).rows).toHaveLength(0);
  });
});
