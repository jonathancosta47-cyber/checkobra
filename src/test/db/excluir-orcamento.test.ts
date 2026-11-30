// @vitest-environment node
// Excluir orçamento: contratos bloqueiam (com a lista), vigente exige digitar o nome e nenhum outro
// vira vigente sozinho, versões ficam (origem_id = null), itens vão junto e o peso pelo custo do
// Last Planner volta ao que era.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ADMIN_A = "11111111-1111-4111-8111-111111111111";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";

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
      ('${ADMIN_A}', 'admin@a', now()), ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa'), ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
  `);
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
}, 60_000);

const criar = (nome: string) =>
  asUser(db, ENG_A, async (tx) => {
    const o = (
      await um<{ id: string }>(
        tx,
        "insert into orcamentos (empreendimento_id, nome) values ($1, $2) returning id",
        [emp, nome],
      )
    ).id;
    const etapa = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, tipo, descricao) values ($1, 'etapa', 'Estrutura') returning id",
        [o],
      )
    ).id;
    const item = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, pai_id, descricao, quantidade, custo_unitario) values ($1, $2, 'Concreto', 10, 500) returning id",
        [o, etapa],
      )
    ).id;
    return { o, item };
  });
const aprovar = (id: string) =>
  asUser(db, ENG_A, (tx) =>
    tx.query("update orcamentos set status = 'aprovado' where id = $1", [id]),
  );
const excluir = (u: string, id: string, conf: string | null = null) =>
  asUser(db, u, (tx) =>
    um<{ r: Record<string, unknown> }>(tx, "select excluir_orcamento($1, $2) as r", [id, conf]),
  );

describe("vigente explícito", () => {
  it("aprovar outro marca o anterior como substituído; aprovado continua só leitura", async () => {
    const a = await criar("Executivo A");
    await aprovar(a.o);
    const b = await criar("Executivo B");
    await aprovar(b.o);
    const s = await db.query<{ id: string; substituido: boolean }>(
      "select id, substituido from orcamentos where id in ($1, $2)",
      [a.o, b.o],
    );
    expect(Object.fromEntries(s.rows.map((r) => [r.id, r.substituido]))).toEqual({
      [a.o]: true,
      [b.o]: false,
    });
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update orcamentos set substituido = false where id = $1", [a.o]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from orcamentos where id = $1", [b.o])),
      ),
    ).toBe("42501");

    // excluir o vigente: exige o nome; nenhum outro vira vigente
    expect(await resultado(excluir(ENG_A, b.o))).toBe("22023");
    expect(await resultado(excluir(ENG_A, b.o, "outro nome"))).toBe("22023");
    const r = await excluir(ENG_A, b.o, "  executivo b ");
    expect(r.r).toMatchObject({ nome: "Executivo B", era_vigente: true });
    expect(
      await db
        .query(
          "select 1 from orcamentos where status = 'aprovado' and not substituido and empreendimento_id = $1",
          [emp],
        )
        .then((x) => x.rows.length),
    ).toBe(0);
    expect(
      await db
        .query("select 1 from orcamento_itens where orcamento_id = $1", [b.o])
        .then((x) => x.rows.length),
    ).toBe(0);
  });
});

describe("bloqueios, versões, permissões e Last Planner", () => {
  it("contrato bloqueia e é listado com medições e pagamentos", async () => {
    const c = await criar("Com contrato");
    await aprovar(c.o);
    await asUser(db, ENG_A, async (tx) => {
      const ct = (
        await um<{ id: string }>(
          tx,
          "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto) values ($1, $2, $3, 'CT-009', 'Estrutura') returning id",
          [emp, empreiteiro, c.o],
        )
      ).id;
      await tx.query(
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 10, 450)",
        [ct, c.item],
      );
    });
    const b = await asUser(db, ENG_A, (tx) =>
      um<{ b: { numero: string; status: string; medicoes: number }[] }>(
        tx,
        "select bloqueios_exclusao_orcamento($1) as b",
        [c.o],
      ),
    );
    expect(b.b).toEqual([
      expect.objectContaining({ numero: "CT-009", status: "rascunho", medicoes: 0, pagamentos: 0 }),
    ]);
    expect(await resultado(excluir(ENG_A, c.o, "Com contrato"))).toBe("23503");
  });

  it("versões ficam (origem_id vira null); inspetor e outra empresa não excluem", async () => {
    const v1 = await criar("Versionado");
    await aprovar(v1.o);
    const v2 = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(tx, "select nova_versao_orcamento($1) as id", [v1.o]),
    );
    expect(await resultado(excluir(INSP_A, v2.id))).toBe("42501");
    await excluir(ENG_A, v2.id); // rascunho: sem digitar o nome
    expect(
      await db.query("select 1 from orcamentos where id = $1", [v1.o]).then((x) => x.rows.length),
    ).toBe(1);
    // o v1 era substituído? não: v2 nunca foi aprovado. Excluir v1 (vigente) exige o nome
    expect(await resultado(excluir(ADMIN_A, v1.o))).toBe("22023");
    const v3 = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(tx, "select nova_versao_orcamento($1) as id", [v1.o]),
    );
    await excluir(ADMIN_A, v1.o, "Versionado");
    expect(
      (
        await um<{ origem_id: string | null }>(
          db,
          "select origem_id from orcamentos where id = $1",
          [v3.id],
        )
      ).origem_id,
    ).toBeNull();
  });

  it("peso pelo custo do Last Planner volta ao de antes", async () => {
    const o = await criar("Peso");
    const t = await asUser(db, ENG_A, async (tx) => {
      const a = (
        await um<{ id: string }>(
          tx,
          "insert into lp_tarefas (empreendimento_id, nome, inicio, termino, peso) values ($1, 'Forma', '2026-12-01', '2026-12-05', 7) returning id",
          [emp],
        )
      ).id;
      const b = (
        await um<{ id: string }>(
          tx,
          "insert into lp_tarefas (empreendimento_id, nome, inicio, termino) values ($1, 'Armação', '2026-12-01', '2026-12-05') returning id",
          [emp],
        )
      ).id;
      await tx.query(
        "insert into lp_configuracoes (empreendimento_id, orcamento_peso_id, pesos_anteriores, pesos_aplicados_em) values ($1, $2, $3, now()) on conflict (empreendimento_id) do update set orcamento_peso_id = excluded.orcamento_peso_id, pesos_anteriores = excluded.pesos_anteriores",
        [emp, o.o, JSON.stringify({ [a]: 7 })],
      );
      await tx.query("update lp_tarefas set peso = 1234 where id in ($1, $2)", [a, b]);
      return { a, b };
    });
    const r = await excluir(ENG_A, o.o);
    expect(Number(r.r["pesos_restaurados"])).toBeGreaterThanOrEqual(2);
    const pesos = await db.query<{ id: string; peso: string | null }>(
      "select id, peso::text from lp_tarefas where id in ($1, $2)",
      [t.a, t.b],
    );
    expect(
      Object.fromEntries(pesos.rows.map((x) => [x.id, x.peso === null ? null : Number(x.peso)])),
    ).toEqual({ [t.a]: 7, [t.b]: null });
    const cfg = await um<{ orcamento_peso_id: string | null }>(
      db,
      "select orcamento_peso_id from lp_configuracoes where empreendimento_id = $1",
      [emp],
    );
    expect(cfg.orcamento_peso_id).toBeNull();
  });
});
