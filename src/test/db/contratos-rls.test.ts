// @vitest-environment node
// Contratos de empreiteiros e aditivos: só admin e engenheiro; contrato só com orçamento aprovado;
// itens só do orçamento do contrato; fora do rascunho, itens só mudam por aditivo.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const EMPRESA_B = "b0000000-0000-4000-8000-000000000002";
const ADMIN_A = "11111111-1111-4111-8111-111111111111";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const count = async (tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  Number(
    (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n,
  );
const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let empreiteiro = "";
let orcAprovado = "";
let orcRascunho = "";
let itemA = ""; // item do orçamento aprovado
let itemB = "";
let etapa = "";
let itemRascunho = ""; // item de outro orçamento (rascunho)

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ADMIN_A}', 'admin@a', now()), ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()),
      ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa'), ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'), ('${ADMIN_B}', '${EMPRESA_B}', 'Admin B', 'admin_empresa');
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
  await asUser(db, ENG_A, async (tx) => {
    const o = await um<{ id: string }>(
      tx,
      "insert into orcamentos (empreendimento_id, nome) values ($1, 'Executivo') returning id",
      [emp],
    );
    orcAprovado = o.id;
    etapa = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, tipo, descricao) values ($1, 'etapa', 'Alvenaria') returning id",
        [orcAprovado],
      )
    ).id;
    itemA = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, pai_id, descricao, quantidade, custo_unitario) values ($1, $2, 'Alvenaria de vedação', 100, 75.89) returning id",
        [orcAprovado, etapa],
      )
    ).id;
    itemB = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, pai_id, descricao, quantidade, custo_unitario) values ($1, $2, 'Verga', 10, 42) returning id",
        [orcAprovado, etapa],
      )
    ).id;
    await tx.query("update orcamentos set status = 'aprovado' where id = $1", [orcAprovado]);
    orcRascunho = (
      await um<{ id: string }>(
        tx,
        "insert into orcamentos (empreendimento_id, nome) values ($1, 'Estudo') returning id",
        [emp],
      )
    ).id;
    itemRascunho = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, descricao, quantidade) values ($1, 'X', 1) returning id",
        [orcRascunho],
      )
    ).id;
  });
}, 60_000);

const novoContrato = (u: string, numero: string, orc = orcAprovado) =>
  asUser(db, u, (tx) =>
    um<{ id: string }>(
      tx,
      "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto) values ($1, $2, $3, $4, 'Alvenaria das torres') returning id",
      [emp, empreiteiro, orc, numero],
    ),
  );

describe("contratos", () => {
  it("só com orçamento aprovado do empreendimento", async () => {
    expect(await resultado(novoContrato(ENG_A, "CT-900", orcRascunho))).toBe("23514");
    expect(await resultado(novoContrato(ENG_A, "CT-001"))).toBe("ok");
    expect(await resultado(novoContrato(ENG_A, "CT-001"))).toBe("23505"); // número único no empreendimento
  });

  it("só admin e engenheiro da empresa; inspetor e outra empresa não veem", async () => {
    expect(await asUser(db, ADMIN_A, (tx) => count(tx, "select * from contratos"))).toBe(1);
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from contratos"))).toBe(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select * from contratos"))).toBe(0);
    // barrado (a regra do contrato roda antes do RLS: ele nem enxerga o orçamento)
    expect(await resultado(novoContrato(INSP_A, "CT-901"))).not.toBe("ok");
  });

  it("itens: só itens (não etapas) do orçamento do contrato; quantidade > 0 no rascunho", async () => {
    const c = (await novoContrato(ENG_A, "CT-002")).id;
    const inserir = (item: string, q = 50, p = 70) =>
      resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, $3, $4)",
            [c, item, q, p],
          ),
        ),
      );
    expect(await inserir(etapa)).toBe("23514");
    expect(await inserir(itemRascunho)).toBe("23514");
    expect(await inserir(itemA, 0)).toBe("23514");
    expect(await inserir(itemA, 50.1234567, 70)).toBe("ok");
    const q = await um<{ q: string }>(
      db,
      "select quantidade::text as q from contrato_itens where contrato_id = $1",
      [c],
    );
    expect(q.q).toBe("50.1234567");
  });

  it("status: rascunho → vigente (com item) → encerrado; fora do rascunho itens e dados travam", async () => {
    const c = (await novoContrato(ENG_A, "CT-003")).id;
    // sem itens não ativa
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set status = 'vigente' where id = $1", [c]),
        ),
      ),
    ).toBe("23514");
    await asUser(db, ENG_A, (tx) =>
      tx.query(
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 40, 70)",
        [c, itemA],
      ),
    );
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set status = 'vigente' where id = $1", [c]),
        ),
      ),
    ).toBe("ok");
    const at = await um<{ ativado_em: string | null }>(
      db,
      "select ativado_em from contratos where id = $1",
      [c],
    );
    expect(at.ativado_em).not.toBeNull();
    // itens e dados travados
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contrato_itens set quantidade = 99 where contrato_id = $1", [c]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set retencao_percentual = 10 where id = $1", [c]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set observacoes = 'ok' where id = $1", [c]),
        ),
      ),
    ).toBe("ok");
    // não apaga, não volta a rascunho
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from contratos where id = $1", [c])),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set status = 'rascunho' where id = $1", [c]),
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set status = 'encerrado' where id = $1", [c]),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contratos set status = 'cancelado' where id = $1", [c]),
        ),
      ),
    ).toBe("42501");
  });
});

describe("aditivos", () => {
  it("só em contrato vigente; aplicar muda os itens, guarda os anteriores e prorroga", async () => {
    const c = (await novoContrato(ENG_A, "CT-004")).id;
    await asUser(db, ENG_A, async (tx) => {
      await tx.query(
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 40, 70)",
        [c, itemA],
      );
    });
    // rascunho não aceita aditivo
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into contrato_aditivos (contrato_id, numero, motivo) values ($1, 1, 'x')",
            [c],
          ),
        ),
      ),
    ).toBe("23514");
    await asUser(db, ENG_A, (tx) =>
      tx
        .query(
          "update contratos set status = 'vigente', termino = '2026-12-31', inicio = '2026-06-01' where id = $1",
          [c],
        )
        .catch(() => tx.query("update contratos set status = 'vigente' where id = $1", [c])),
    );
    const a = await asUser(db, ENG_A, async (tx) => {
      const ad = await um<{ id: string }>(
        tx,
        "insert into contrato_aditivos (contrato_id, numero, motivo, novo_termino) values ($1, 1, 'Acréscimo de área', '2027-03-31') returning id",
        [c],
      );
      await tx.query(
        "insert into contrato_aditivo_itens (aditivo_id, orcamento_item_id, quantidade_nova, preco_novo) values ($1, $2, 55, 72.5)",
        [ad.id, itemA],
      );
      await tx.query(
        "insert into contrato_aditivo_itens (aditivo_id, orcamento_item_id, quantidade_nova, preco_novo) values ($1, $2, 10, 40)",
        [ad.id, itemB],
      );
      return ad.id;
    });
    // linha com etapa é recusada
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into contrato_aditivo_itens (aditivo_id, orcamento_item_id, quantidade_nova, preco_novo) values ($1, $2, 1, 1)",
            [a, etapa],
          ),
        ),
      ),
    ).toBe("23514");
    // inspetor não aplica
    expect(
      await resultado(asUser(db, INSP_A, (tx) => tx.query("select aplicar_aditivo($1)", [a]))),
    ).not.toBe("ok");
    expect(
      await resultado(asUser(db, ENG_A, (tx) => tx.query("select aplicar_aditivo($1)", [a]))),
    ).toBe("ok");

    const itens = await db.query<{ item: string; q: string; p: string }>(
      "select orcamento_item_id as item, quantidade::text as q, preco_unitario::text as p from contrato_itens where contrato_id = $1 order by quantidade desc",
      [c],
    );
    expect(itens.rows).toEqual([
      { item: itemA, q: "55.0000000", p: "72.50" },
      { item: itemB, q: "10.0000000", p: "40.00" },
    ]);
    const linhas = await db.query<{ item: string; qa: string | null; pa: string | null }>(
      "select orcamento_item_id as item, quantidade_anterior::text as qa, preco_anterior::text as pa from contrato_aditivo_itens where aditivo_id = $1 order by quantidade_nova desc",
      [a],
    );
    expect(linhas.rows).toEqual([
      { item: itemA, qa: "40.0000000", pa: "70.00" },
      { item: itemB, qa: null, pa: null }, // item novo no contrato
    ]);
    const ct = await um<{ termino: string }>(
      db,
      "select termino::text as termino from contratos where id = $1",
      [c],
    );
    expect(ct.termino).toBe("2027-03-31");
    // aplicado: só leitura, não reaplica
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contrato_aditivos set motivo = 'y' where id = $1", [a]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(asUser(db, ENG_A, (tx) => tx.query("select aplicar_aditivo($1)", [a]))),
    ).toBe("23514");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("delete from contrato_aditivo_itens where aditivo_id = $1", [a]),
        ),
      ),
    ).toBe("42501");
    // e os itens continuam travados fora do aditivo
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update contrato_itens set quantidade = 1 where contrato_id = $1", [c]),
        ),
      ),
    ).toBe("42501");
  });

  it("o orçamento usado por um contrato não pode ser apagado", async () => {
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query("delete from orcamentos where id = $1", [orcAprovado]),
        ),
      ),
    ).not.toBe("ok");
  });
});
