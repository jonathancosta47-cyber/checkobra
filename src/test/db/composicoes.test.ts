// @vitest-environment node
// Insumos e composições próprias: itens só em composição, sem ciclo, insumo em uso não apaga.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
  `);
  emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
}, 60_000);

const novo = (codigo: string, tipo = "insumo", categoria = "material") =>
  asUser(db, ENG_A, (tx) =>
    um<{ id: string }>(
      tx,
      "insert into insumos_empresa (codigo, descricao, unidade, tipo, categoria, preco) values ($1, $1, 'un', $2, $3, 10) returning id",
      [codigo, tipo, categoria],
    ),
  ).then((r) => r.id);
const item = (comp: string, proprio: string | null, origem = "proprio", codigo = "", coef = 1) =>
  asUser(db, ENG_A, (tx) =>
    tx.query(
      "insert into composicao_itens_empresa (composicao_id, origem, proprio_id, sinapi_codigo, coeficiente) values ($1, $2, $3, $4, $5)",
      [comp, origem, proprio, codigo, coef],
    ),
  );

describe("composições próprias", () => {
  it("itens só em composição; coeficiente > 0; SINAPI precisa de código", async () => {
    const ins = await novo("AR-1");
    const c1 = await novo("C-1", "composicao");
    expect(await resultado(item(ins, null, "sinapi_insumo", "00367"))).toBe("23514"); // dono é insumo
    expect(await resultado(item(c1, null, "sinapi_insumo", "00367"))).toBe("ok");
    expect(await resultado(item(c1, null, "sinapi_insumo", ""))).toBe("23514");
    expect(await resultado(item(c1, ins, "proprio", "", 0))).toBe("23514");
    expect(await resultado(item(c1, ins))).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) => tx.query("select * from composicao_itens_empresa")).then(
          (r) => (r as { rows: unknown[] }).rows.length,
        ),
      ),
    ).toBe("ok");
    expect(
      await asUser(db, INSP_A, (tx) =>
        tx.query("select * from composicao_itens_empresa").then((r) => r.rows.length),
      ),
    ).toBe(0);
  });

  it("recusa ciclo direto e indireto", async () => {
    const a = await novo("CA", "composicao");
    const b = await novo("CB", "composicao");
    const c = await novo("CC", "composicao");
    expect(await resultado(item(a, a))).toBe("23514");
    expect(await resultado(item(a, b))).toBe("ok"); // A usa B
    expect(await resultado(item(b, c))).toBe("ok"); // B usa C
    expect(await resultado(item(c, a))).toBe("23514"); // C usaria A: ciclo
    expect(await resultado(item(b, a))).toBe("23514");
  });

  it("insumo em uso (composição ou orçamento) não apaga; os outros sim; usos listados", async () => {
    const ins = await novo("CIM-1");
    const livre = await novo("LIVRE-1");
    const comp = await novo("C-ALV", "composicao");
    await item(comp, ins, "proprio", "", 0.25);
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from insumos_empresa where id = $1", [ins])),
      ),
    ).toBe("23503");
    const usos = await asUser(db, ENG_A, (tx) =>
      um<{ u: { composicoes: string[]; orcamentos: string[] } }>(
        tx,
        "select usos_do_insumo($1) as u",
        [ins],
      ),
    );
    expect(usos.u.composicoes).toEqual(["C-ALV C-ALV"]);
    await asUser(db, ENG_A, async (tx) => {
      const o = (
        await um<{ id: string }>(
          tx,
          "insert into orcamentos (empreendimento_id, nome) values ($1, 'Usa livre') returning id",
          [emp],
        )
      ).id;
      await tx.query(
        "insert into orcamento_itens (orcamento_id, descricao, fonte, codigo) values ($1, 'x', 'PROPRIO', 'LIVRE-1')",
        [o],
      );
    });
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from insumos_empresa where id = $1", [livre])),
      ),
    ).toBe("23503");
    const solto = await novo("SOLTO-1");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from insumos_empresa where id = $1", [solto])),
      ),
    ).toBe("ok");
    // desativar sempre pode
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update insumos_empresa set ativo = false where id = $1", [ins]),
        ),
      ),
    ).toBe("ok");
  });
});
