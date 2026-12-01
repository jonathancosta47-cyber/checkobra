// @vitest-environment node
// Modelos BIM: revisões agrupadas, RLS (vê quem enxerga o empreendimento; envia/altera/apaga só
// admin/engenheiro) e arquivos no bucket modelos-bim pelo caminho do modelo.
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
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
}, 60_000);

const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, (tx) => tx.query(sql, p));
const novo = (u: string, extra = "", vals: unknown[] = []) =>
  asUser(db, u, (tx) =>
    um<{ id: string; grupo_id: string }>(
      tx,
      `insert into bim_modelos (empreendimento_id, nome, disciplina, revisao, tamanho${extra ? ", grupo_id" : ""})
       values ($1, 'Arquitetura', 'arquitetura', $2, 1000${extra ? ", $3" : ""}) returning id, grupo_id`,
      [emp, ...vals],
    ),
  );

describe("modelos BIM", () => {
  it("engenheiro envia; inspetor não envia mas vê; outra empresa não vê", async () => {
    expect(await resultado(novo(INSP_A, "", ["R00"]))).toBe("42501");
    const m = await novo(ENG_A, "", ["R00"]);
    expect(m.grupo_id).toBe(m.id);
    expect((await q(INSP_A, "select 1 from bim_modelos")).rows).toHaveLength(1);
    expect((await q(ADMIN_B, "select 1 from bim_modelos")).rows).toHaveLength(0);
  });

  it("nova revisão no mesmo grupo; revisão repetida não; pronto exige o .frag", async () => {
    const r0 = await um<{ id: string }>(db, "select id from bim_modelos where revisao = 'R00'");
    const r1 = await novo(ENG_A, "g", ["R01", r0.id]);
    expect(r1.grupo_id).toBe(r0.id);
    expect(await resultado(novo(ENG_A, "g", ["R01", r0.id]))).toBe("23505");
    expect(
      await resultado(q(ENG_A, "update bim_modelos set status = 'pronto' where id = $1", [r1.id])),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          ENG_A,
          "update bim_modelos set status = 'pronto', arquivo_frag_path = 'x.frag', schema_ifc = 'IFC4' where id = $1",
          [r1.id],
        ),
      ),
    ).toBe("ok");
    expect((await q(INSP_A, "update bim_modelos set nome = 'x' returning 1")).rows).toHaveLength(0);
    expect(
      await resultado(q(ENG_A, "update bim_modelos set grupo_id = id where id = $1", [r1.id])),
    ).toBe("42501");
  });

  it("arquivos: engenheiro envia no caminho do modelo; inspetor só baixa; caminho de outro modelo não", async () => {
    const { id } = await um<{ id: string }>(db, "select id from bim_modelos where revisao = 'R00'");
    const caminho = `${EMPRESA_A}/${emp}/${id}/modelo.ifc`;
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into storage.objects (bucket_id, name, owner_id) values ('modelos-bim', $1, $2)",
          [caminho, INSP_A],
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into storage.objects (bucket_id, name, owner_id) values ('modelos-bim', $1, $2)",
          [caminho, ENG_A],
        ),
      ),
    ).toBe("ok");
    expect(
      (await q(INSP_A, "select 1 from storage.objects where bucket_id = 'modelos-bim'")).rows,
    ).toHaveLength(1);
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into storage.objects (bucket_id, name, owner_id) values ('modelos-bim', $1, $2)",
          [`${EMPRESA_A}/${emp}/${crypto.randomUUID()}/x.ifc`, ENG_A],
        ),
      ),
    ).toBe("42501");
    expect(
      (await q(ADMIN_B, "select 1 from storage.objects where bucket_id = 'modelos-bim'")).rows,
    ).toHaveLength(0);
  });

  it("apagar só admin/engenheiro", async () => {
    expect((await q(INSP_A, "delete from bim_modelos returning 1")).rows).toHaveLength(0);
    expect(
      (await q(ENG_A, "delete from bim_modelos where revisao = 'R01' returning 1")).rows,
    ).toHaveLength(1);
  });
});

describe("BIM: criação como o app faz", () => {
  it("1ª revisão com id e grupo_id iguais (gerados no app); grupo aleatório é recusado", async () => {
    const id = crypto.randomUUID();
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into bim_modelos (id, empreendimento_id, grupo_id, nome, revisao, enviado_por) values ($1, $2, $1, 'App', 'R00', $3)",
          [id, emp, ENG_A],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into bim_modelos (empreendimento_id, grupo_id, nome, revisao, enviado_por) values ($1, $2, 'App2', 'R00', $3)",
          [emp, crypto.randomUUID(), ENG_A],
        ),
      ),
    ).toBe("23503");
  });
});

describe("BIM: pavimentos, mapa e vínculos", () => {
  it("pavimentos: engenheiro grava; inspetor só lê; outra empresa não vê", async () => {
    const m = await novo(ENG_A, "", ["R10"]);
    const local = (
      await um<{ id: string }>(db, "select id from locais where empreendimento_id = $1 limit 1", [
        emp,
      ])
    ).id;
    const sql =
      "insert into bim_pavimentos (modelo_id, storey_local_id, nome_ifc, elevacao, local_id) values ($1, 479, 'Térreo', 0, $2)";
    expect(await resultado(q(INSP_A, sql, [m.id, local]))).toBe("42501");
    expect(await resultado(q(ENG_A, sql, [m.id, local]))).toBe("ok");
    expect(await resultado(q(ENG_A, sql, [m.id, local]))).toBe("23505");
    expect((await q(INSP_A, "select 1 from bim_pavimentos")).rows).toHaveLength(1);
    expect((await q(ADMIN_B, "select 1 from bim_pavimentos")).rows).toHaveLength(0);
  });
  it("mapa de categorias: só admin/engenheiro alteram; categoria no formato IFC", async () => {
    const sql =
      "insert into bim_mapa_categorias (categoria_ifc, palavras, atividade_codigo) values ($1, '', 'ap.alvenaria')";
    expect(await resultado(q(INSP_A, sql, ["IFCWALL"]))).toBe("42501");
    expect(await resultado(q(ENG_A, sql, ["parede"]))).toBe("23514");
    expect(await resultado(q(ENG_A, sql, ["IFCWALL"]))).toBe("ok");
    expect((await q(INSP_A, "select 1 from bim_mapa_categorias")).rows).toHaveLength(1);
  });
  it("vínculos: quem vê cria; apaga quem criou ou engenheiro", async () => {
    const m = await um<{ id: string }>(db, "select id from bim_modelos where revisao = 'R10'");
    const ref = crypto.randomUUID();
    const sql =
      "insert into bim_vinculos (modelo_id, global_id, tipo, ref_id) values ($1, '2O2Fr$t4X7Zf8NOew3FLOH', 'at', $2)";
    expect(await resultado(q(INSP_A, sql, [m.id, ref]))).toBe("ok");
    expect(await resultado(q(INSP_A, sql, [m.id, ref]))).toBe("23505");
    expect((await q(ADMIN_B, "select 1 from bim_vinculos")).rows).toHaveLength(0);
    expect((await q(ENG_A, "delete from bim_vinculos returning 1")).rows).toHaveLength(1);
  });
});
