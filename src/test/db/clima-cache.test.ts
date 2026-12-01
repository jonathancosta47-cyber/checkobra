// @vitest-environment node
// Localização do empreendimento e cache do clima: coordenadas válidas (as duas ou nenhuma), UF em
// maiúsculas; cache visível só para quem enxerga o empreendimento.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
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
    await db.query<{ id: string }>("select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).rows[0]!.id;
}, 60_000);

describe("localização e cache do clima", () => {
  it("coordenadas: as duas ou nenhuma, dentro dos limites; UF com 2 letras maiúsculas", async () => {
    const upd = (sets: string) =>
      asUser(db, ENG_A, (tx) =>
        tx.query(`update empreendimentos set ${sets} where id = $1`, [emp]),
      );
    expect(await resultado(upd("latitude = -22.905560"))).toBe("23514");
    expect(await resultado(upd("latitude = -95, longitude = -47"))).toBe("23514");
    expect(await resultado(upd("uf = 'sp'"))).toBe("23514");
    expect(
      await resultado(
        upd("latitude = -22.905560, longitude = -47.060830, cidade = 'Campinas', uf = 'SP'"),
      ),
    ).toBe("ok");
  });
  it("cache: quem enxerga o empreendimento lê e grava; outra empresa não vê", async () => {
    const gravar = (u: string) =>
      asUser(db, u, (tx) =>
        tx.query(
          "insert into clima_cache (empreendimento_id, chave, tipo, latitude, longitude, dados) values ($1, 'previsao:2026-12-07T14', 'previsao', -22.9, -47.06, '[]') on conflict (empreendimento_id, chave) do update set dados = excluded.dados, obtido_em = now()",
          [emp],
        ),
      );
    expect(await resultado(gravar(ENG_A))).toBe("ok");
    expect(await resultado(gravar(ENG_A))).toBe("ok"); // atualizar a mesma chave
    expect(
      (await asUser(db, ENG_A, (tx) => tx.query("select 1 from clima_cache"))).rows,
    ).toHaveLength(1);
    expect(
      (await asUser(db, ADMIN_B, (tx) => tx.query("select 1 from clima_cache"))).rows,
    ).toHaveLength(0);
    expect(await resultado(gravar(ADMIN_B))).not.toBe("ok");
  });
});
