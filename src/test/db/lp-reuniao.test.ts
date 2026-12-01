// @vitest-environment node
// Reunião semanal do Planejar: causas da empresa (renomear atualiza as tarefas), responsável e ação
// na tarefa (inclusive por quem só lança avanço) e ata da reunião.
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
let tarefa = "";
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
  tarefa = await asUser(
    db,
    ENG_A,
    async (tx) =>
      (
        await um<{ id: string }>(
          tx,
          "insert into lp_tarefas (empreendimento_id, nome, inicio, termino, causa_nao_cumprimento) values ($1, 'Reboco', '2026-11-23', '2026-11-27', 'Material') returning id",
          [emp],
        )
      ).id,
  );
}, 60_000);

const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, (tx) => tx.query(sql, p));

describe("reunião semanal", () => {
  it("causas: admin/engenheiro cadastram; nome único; inspetor só lê; outra empresa não vê", async () => {
    expect(
      await resultado(
        q(ENG_A, "insert into lp_causas (nome, ordem) values ('Material', 1), ('Chuva', 2)"),
      ),
    ).toBe("ok");
    expect(await resultado(q(ENG_A, "insert into lp_causas (nome) values (' material ')"))).toBe(
      "23505",
    );
    expect(await resultado(q(INSP_A, "insert into lp_causas (nome) values ('Projeto')"))).toBe(
      "42501",
    );
    expect((await q(INSP_A, "select 1 from lp_causas")).rows).toHaveLength(2);
    expect((await q(ADMIN_B, "select 1 from lp_causas")).rows).toHaveLength(0);
  });

  it("renomear causa atualiza as tarefas; só admin/engenheiro", async () => {
    const { id } = await um<{ id: string }>(db, "select id from lp_causas where nome = 'Material'");
    expect(
      await resultado(q(INSP_A, "select renomear_lp_causa($1, 'Falta de material')", [id])),
    ).toBe("42501");
    expect(
      await resultado(q(ENG_A, "select renomear_lp_causa($1, 'Falta de material')", [id])),
    ).toBe("ok");
    const t = await um<{ causa_nao_cumprimento: string }>(
      db,
      "select causa_nao_cumprimento from lp_tarefas where id = $1",
      [tarefa],
    );
    expect(t.causa_nao_cumprimento).toBe("Falta de material");
  });

  it("responsável e ação: inspetor preenche; um tipo de responsável por vez", async () => {
    expect(
      await resultado(
        q(
          INSP_A,
          "update lp_tarefas set responsavel_empreiteiro_id = $2, acao_corretiva = 'Reforçar equipe' where id = $1",
          [tarefa, empreiteiro],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(INSP_A, "update lp_tarefas set responsavel_usuario_id = $2 where id = $1", [
          tarefa,
          ENG_A,
        ]),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          INSP_A,
          "update lp_tarefas set responsavel_empreiteiro_id = null, responsavel_usuario_id = $2 where id = $1",
          [tarefa, ENG_A],
        ),
      ),
    ).toBe("ok");
    // continua sem poder mexer na programação
    expect(
      await resultado(
        q(INSP_A, "update lp_tarefas set termino = '2026-11-30' where id = $1", [tarefa]),
      ),
    ).toBe("42501");
  });

  it("ata: uma por semana (segunda-feira); quem vê o empreendimento registra; apagar só admin/engenheiro", async () => {
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into lp_reunioes (empreendimento_id, semana_inicio, participantes) values ($1, '2026-11-25', 'x')",
          [emp],
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into lp_reunioes (empreendimento_id, semana_inicio, participantes) values ($1, '2026-11-23', 'Eng, mestre')",
          [emp],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_reunioes (empreendimento_id, semana_inicio) values ($1, '2026-11-23')",
          [emp],
        ),
      ),
    ).toBe("23505");
    expect((await q(ADMIN_B, "select 1 from lp_reunioes")).rows).toHaveLength(0);
    expect((await q(INSP_A, "delete from lp_reunioes returning 1")).rows).toHaveLength(0);
    expect((await q(ENG_A, "delete from lp_reunioes returning 1")).rows).toHaveLength(1);
  });
});
