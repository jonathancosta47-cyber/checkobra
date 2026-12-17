// @vitest-environment node
// Visualizador de PDF: marcações sobre uma revisão (RLS por papel e empresa, autor fixo, página
// fixa), apontamento ligado à marcação e à página, e limpeza ao apagar a marcação/revisão.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const ENG2_A = "25555555-5555-4555-8555-555555555555";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";
const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));

let db: PGlite;
let emp = "";
let rev = "";
const PONTOS = JSON.stringify([
  [10, 20],
  [110, 80],
]);

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${ENG2_A}', 'eng2@a', now()), ('${INSP_A}', 'insp@a', now()),
      ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${ENG2_A}', '${EMPRESA_A}', 'Eng 2', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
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
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
  rev = (
    await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        `insert into proj_revisoes (empreendimento_id, codigo, revisao, arquivo_nome, paginas, miniatura_path)
         values ($1, 'ARQ-001', 'R00', 'ARQ-001_R00.pdf', 3, 'x/y/miniaturas/a.jpg') returning id`,
        [emp],
      ),
    )
  ).id;
}, 60_000);

const marcar = (u: string, pagina = 1, tipo = "nuvem", autor = u) =>
  asUser(db, u, (tx) =>
    um<{ id: string; empresa_id: string }>(
      tx,
      `insert into proj_pdf_marcacoes (empreendimento_id, revisao_id, pagina, tipo, pontos, texto, autor_id)
       values ($1, $2, $3, $4, $5::jsonb, 'Ver cota', $6) returning id, empresa_id`,
      [emp, rev, pagina, tipo, PONTOS, autor],
    ),
  );

describe("marcações no PDF", () => {
  let m1 = "";
  it("engenheiro marca; inspetor (membro) vê mas não marca; outra empresa não vê", async () => {
    const m = await marcar(ENG_A, 2);
    m1 = m.id;
    expect(m.empresa_id).toBe(EMPRESA_A);
    expect(await resultado(marcar(INSP_A))).toBe("42501");
    expect((await q(INSP_A, "select id from proj_pdf_marcacoes")).rows).toHaveLength(1);
    expect((await q(ADMIN_B, "select id from proj_pdf_marcacoes")).rows).toHaveLength(0);
  });

  it("ninguém grava em nome de outro autor; tipo e pontos são conferidos", async () => {
    expect(await resultado(marcar(ENG_A, 1, "nuvem", ENG2_A))).toBe("42501");
    expect(await resultado(marcar(ENG_A, 1, "circulo"))).toBe("23514");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into proj_pdf_marcacoes (empreendimento_id, revisao_id, pagina, tipo, pontos) values ($1, $2, 1, 'seta', '{}'::jsonb)",
          [emp, rev],
        ),
      ),
    ).toBe("23514");
  });

  it("muda o texto e a cor, mas não a página nem o autor", async () => {
    await q(
      ENG_A,
      "update proj_pdf_marcacoes set texto = 'Corrigir', cor = '#1D4ED8' where id = $1",
      [m1],
    );
    const r = await um<{ texto: string; cor: string }>(
      db,
      "select texto, cor from proj_pdf_marcacoes where id = $1",
      [m1],
    );
    expect(r).toEqual({ texto: "Corrigir", cor: "#1D4ED8" });
    expect(
      await resultado(q(ENG_A, "update proj_pdf_marcacoes set pagina = 3 where id = $1", [m1])),
    ).toBe("P0001");
    // inspetor não altera (a linha nem aparece para update)
    const n = await q(
      INSP_A,
      "update proj_pdf_marcacoes set texto = 'x' where id = $1 returning id",
      [m1],
    );
    expect(n.rows).toHaveLength(0);
  });

  it("apontamento guarda a revisão, a página e a marcação; apagar a marcação solta o vínculo", async () => {
    const quadro = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "select proj_criar_quadro($1, 'Compat', '', 'compatibilizacao') as id",
          [emp],
        ),
      )
    ).id;
    const lista = (
      await um<{ id: string }>(
        db,
        "select id from proj_listas where quadro_id = $1 order by ordem",
        [quadro],
      )
    ).id;
    const c = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        `insert into proj_cartoes (empreendimento_id, quadro_id, lista_id, titulo, tipo, pdf_revisao_id, pdf_pagina, pdf_marcacao_id)
         values ($1, $2, $3, 'ARQ-001 R00 · p. 2', 'apontamento', $4, 2, $5) returning id`,
        [emp, quadro, lista, rev, m1],
      ),
    );
    // marcação de outro autor: engenheiro 2 apaga (gerência), inspetor não
    const del = await q(INSP_A, "delete from proj_pdf_marcacoes where id = $1 returning id", [m1]);
    expect(del.rows).toHaveLength(0);
    await q(ENG2_A, "delete from proj_pdf_marcacoes where id = $1", [m1]);
    const k = await um<{ pdf_marcacao_id: string | null; pdf_revisao_id: string | null }>(
      db,
      "select pdf_marcacao_id, pdf_revisao_id from proj_cartoes where id = $1",
      [c.id],
    );
    expect(k).toEqual({ pdf_marcacao_id: null, pdf_revisao_id: rev });
  });

  it("revisão de outro empreendimento/empresa não serve de vínculo; apagar a revisão leva as marcações", async () => {
    const outra = await marcar(ENG_A, 1);
    expect(
      await resultado(
        q(
          ADMIN_B,
          `insert into proj_pdf_marcacoes (empreendimento_id, revisao_id, pagina, tipo, pontos)
           values ($1, $2, 1, 'seta', $3::jsonb)`,
          [emp, rev, PONTOS],
        ),
      ),
    ).not.toBe("ok");
    await q(ENG_A, "delete from proj_revisoes where id = $1", [rev]);
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int as n from proj_pdf_marcacoes where id = $1",
      [outra.id],
    );
    expect(n.n).toBe(0);
  });
});
