// @vitest-environment node
// Pagamentos: parcelas só de medição aprovada e até o líquido; devolução da retenção só com o
// contrato encerrado e até o retido; pago exige data e só o admin estorna; cancelado é final.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ADMIN_A = "11111111-1111-4111-8111-111111111111";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ENG2_A = "66666666-6666-4666-8666-666666666666";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const count = async (tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  Number(
    (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n,
  );
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let contrato = "";
let medicaoAprovada = "";
let medicaoRascunho = "";

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ADMIN_A}', 'admin@a', now()), ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()),
      ('${ENG2_A}', 'eng2@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa'), ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'), ('${ENG2_A}', '${EMPRESA_A}', 'Eng 2', 'engenheiro');
  `);
  emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  const empreiteiro = (
    await um<{ id: string }>(db, "select id from empreiteiros where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  await asUser(db, ENG_A, async (tx) => {
    const orc = (
      await um<{ id: string }>(
        tx,
        "insert into orcamentos (empreendimento_id, nome) values ($1, 'Executivo') returning id",
        [emp],
      )
    ).id;
    const a = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, descricao, quantidade, custo_unitario) values ($1, 'Alvenaria', 100, 75) returning id",
        [orc],
      )
    ).id;
    const b = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, descricao, quantidade, custo_unitario) values ($1, 'Verga', 10, 40) returning id",
        [orc],
      )
    ).id;
    await tx.query("update orcamentos set status = 'aprovado' where id = $1", [orc]);
    contrato = (
      await um<{ id: string }>(
        tx,
        "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto, retencao_percentual) values ($1, $2, $3, 'CT-001', 'Alvenaria', 5) returning id",
        [emp, empreiteiro, orc],
      )
    ).id;
    const ca = (
      await um<{ id: string }>(
        tx,
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 100, 70) returning id",
        [contrato, a],
      )
    ).id;
    const cb = (
      await um<{ id: string }>(
        tx,
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 10, 40.33) returning id",
        [contrato, b],
      )
    ).id;
    await tx.query("update contratos set status = 'vigente' where id = $1", [contrato]);
    medicaoAprovada = (
      await um<{ id: string }>(
        tx,
        "insert into medicoes (empreendimento_id, contrato_id, numero, periodo_inicio, periodo_fim, descontos) values ($1, $2, 1, '2026-06-01', '2026-06-30', 100) returning id",
        [emp, contrato],
      )
    ).id;
    await tx.query(
      "insert into medicao_itens (medicao_id, contrato_item_id, quantidade) values ($1, $2, 15.5), ($1, $3, 1)",
      [medicaoAprovada, ca, cb],
    );
    await tx.query("update medicoes set status = 'enviada' where id = $1", [medicaoAprovada]);
  });
  await asUser(db, ENG2_A, (tx) =>
    tx.query("update medicoes set status = 'aprovada' where id = $1", [medicaoAprovada]),
  );
  medicaoRascunho = await asUser(db, ENG_A, async (tx) => {
    const m = (
      await um<{ id: string }>(
        tx,
        "insert into medicoes (empreendimento_id, contrato_id, numero, periodo_inicio, periodo_fim) values ($1, $2, 2, '2026-07-01', '2026-07-31') returning id",
        [emp, contrato],
      )
    ).id;
    return m;
  });
}, 60_000);

const parcela = (
  u: string,
  valor: number,
  extra: Partial<{ medicao: string | null; tipo: string; parcela: number }> = {},
) =>
  asUser(db, u, (tx) =>
    um<{ id: string }>(
      tx,
      "insert into pagamentos (empreendimento_id, contrato_id, medicao_id, tipo, parcela, vencimento, valor) values ($1, $2, $3, $4, $5, '2026-07-30', $6) returning id",
      [
        emp,
        contrato,
        extra.medicao === undefined ? medicaoAprovada : extra.medicao,
        extra.tipo ?? "medicao",
        extra.parcela ?? 1,
        valor,
      ],
    ),
  );

describe("líquido e retido calculados no banco (mesmo arredondamento da tela)", () => {
  it("bruto 1.125,33; retenção 56,27; descontos 100,00; líquido 969,06", async () => {
    // 15,5 × 70 = 1.085,00; 1 × 40,33 = 40,33; retenção 1.125,33 × 5% = 56,2665 → 56,27
    const l = await asUser(db, ENG_A, (tx) =>
      um<{ v: string }>(tx, "select liquido_da_medicao($1)::text as v", [medicaoAprovada]),
    );
    expect(l.v).toBe("969.06");
    const r = await asUser(db, ENG_A, (tx) =>
      um<{ v: string }>(tx, "select retido_do_contrato($1)::text as v", [contrato]),
    );
    expect(r.v).toBe("56.27");
  });
});

describe("parcelas da medição", () => {
  it("só de medição aprovada; até o líquido; inspetor não vê", async () => {
    expect(await resultado(parcela(ENG_A, 100, { medicao: medicaoRascunho }))).toBe("23514");
    expect(await resultado(parcela(ENG_A, 500))).toBe("ok");
    expect(await resultado(parcela(ENG_A, 469.07, { parcela: 2 }))).toBe("23514"); // 969,07 > 969,06
    expect(await resultado(parcela(ENG_A, 469.06, { parcela: 2 }))).toBe("ok");
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from pagamentos"))).toBe(0);
    expect(await resultado(parcela(INSP_A, 1))).not.toBe("ok");
  });

  it("pagar exige data; pago trava valores; só o admin estorna; cancelado libera o valor e é final", async () => {
    const p = (await um<{ id: string }>(db, "select id from pagamentos where parcela = 1 limit 1"))
      .id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set status = 'pago' where id = $1", [p]),
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set status = 'pago', pago_em = '2026-07-29' where id = $1", [
            p,
          ]),
        ),
      ),
    ).toBe("ok");
    const pago = await um<{ v: string }>(
      db,
      "select valor_pago::text as v from pagamentos where id = $1",
      [p],
    );
    expect(pago.v).toBe("500.00");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("update pagamentos set valor = 400 where id = $1", [p])),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set comprovante_caminho = 'x' where id = $1", [p]),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set status = 'programado' where id = $1", [p]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query("update pagamentos set status = 'programado' where id = $1", [p]),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from pagamentos where id = $1", [p])),
      ),
    ).toBe("ok");

    const p2 = (await um<{ id: string }>(db, "select id from pagamentos where parcela = 2 limit 1"))
      .id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set status = 'cancelado' where id = $1", [p2]),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update pagamentos set status = 'programado' where id = $1", [p2]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from pagamentos where id = $1", [p2])),
      ),
    ).toBe("42501");
    // cancelada não conta: dá para programar o líquido inteiro de novo
    expect(await resultado(parcela(ENG_A, 969.06, { parcela: 3 }))).toBe("ok");
  });
});

describe("devolução da retenção", () => {
  it("só com o contrato encerrado e até o retido", async () => {
    expect(await resultado(parcela(ENG_A, 10, { medicao: null, tipo: "retencao" }))).toBe("23514");
    await asUser(db, ENG_A, (tx) =>
      tx.query("delete from medicoes where id = $1", [medicaoRascunho]),
    );
    await asUser(db, ENG_A, (tx) =>
      tx.query("update contratos set status = 'encerrado' where id = $1", [contrato]),
    );
    expect(await resultado(parcela(ENG_A, 56.28, { medicao: null, tipo: "retencao" }))).toBe(
      "23514",
    );
    expect(await resultado(parcela(ENG_A, 56.27, { medicao: null, tipo: "retencao" }))).toBe("ok");
    // tipo e medição precisam combinar
    expect(await resultado(parcela(ENG_A, 1, { medicao: medicaoAprovada, tipo: "retencao" }))).toBe(
      "23514",
    );
  });
});
