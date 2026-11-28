// @vitest-environment node
// Orçamento e base SINAPI: a base é pública (todos leem, só o super admin grava); os insumos da
// empresa e os orçamentos são da empresa e só admin e engenheiro veem e editam (inspetor não).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const EMPRESA_B = "b0000000-0000-4000-8000-000000000002";
const ADMIN_A = "11111111-1111-4111-8111-111111111111";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
const SUPER = "55555555-5555-4555-8555-555555555555";

const count = async (tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  Number(
    (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n,
  );

// código do erro do Postgres, ou "ok" se passou
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let refId = "";

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ADMIN_A}', 'admin@a', now()), ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()),
      ('${ADMIN_B}', 'admin@b', now()), ('${SUPER}', 'super@checkobra', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa'), ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'), ('${ADMIN_B}', '${EMPRESA_B}', 'Admin B', 'admin_empresa'),
      ('${SUPER}', '${EMPRESA_A}', 'Super', 'inspetor');
    insert into public.super_admins (user_id) values ('${SUPER}');
  `);
  refId = await asUser(db, SUPER, async (tx) => {
    const r = await tx.query<{ id: string }>(
      "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2026-01-01', 'SP', false) returning id",
    );
    const id = r.rows[0]!.id;
    await tx.query(
      `insert into sinapi_insumos (referencia_id, codigo, descricao, unidade, preco) values ($1, '370', 'AREIA MEDIA', 'M3', 98.1)`,
      [id],
    );
    await tx.query(
      `insert into sinapi_composicoes (referencia_id, codigo, descricao, unidade, custo_total) values ($1, '87292', 'ARGAMASSA', 'M3', 480.12)`,
      [id],
    );
    await tx.query(
      `insert into sinapi_composicao_itens (referencia_id, composicao_codigo, tipo, item_codigo, coeficiente) values ($1, '87292', 'insumo', '370', 1.1234567)`,
      [id],
    );
    return id;
  });
}, 60_000);

describe("base SINAPI (pública)", () => {
  it("todos os usuários logados leem, inclusive o inspetor e outra empresa", async () => {
    for (const u of [ADMIN_A, INSP_A, ADMIN_B])
      expect(await asUser(db, u, (tx) => count(tx, "select * from sinapi_insumos"))).toBe(1);
    expect(
      await asUser(db, null, (tx) => count(tx, "select * from sinapi_insumos").catch(() => -1)),
    ).not.toBe(1);
  });

  it("coeficiente guardado com 7 casas e preço como numeric", async () => {
    const r = await asUser(db, ENG_A, (tx) =>
      tx.query<{ coeficiente: string }>("select coeficiente::text from sinapi_composicao_itens"),
    );
    expect(r.rows[0]!.coeficiente).toBe("1.1234567");
  });

  it("só o super admin importa e apaga", async () => {
    const tentar = (u: string) =>
      resultado(
        asUser(db, u, (tx) =>
          tx.query(
            "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2026-02-01', 'RJ', false)",
          ),
        ),
      );
    expect(await tentar(ADMIN_A)).toBe("42501");
    expect(await tentar(ENG_A)).toBe("42501");
    const apagou = await asUser(db, ADMIN_A, (tx) =>
      tx.query("delete from sinapi_insumos returning 1"),
    );
    expect(apagou.rows).toHaveLength(0); // o RLS não deixa apagar nada
    expect(await count(db, "select * from sinapi_insumos")).toBe(1);
    expect(await tentar(SUPER)).toBe("ok");
  });

  it("mês de referência sempre no dia 1 e um por mês/UF/regime", async () => {
    const erro = await resultado(
      asUser(db, SUPER, (tx) =>
        tx.query(
          "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2026-01-15', 'SP', false)",
        ),
      ),
    );
    expect(erro).toBe("23514");
    const dup = await resultado(
      asUser(db, SUPER, (tx) =>
        tx.query(
          "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2026-01-01', 'SP', false)",
        ),
      ),
    );
    expect(dup).toBe("23505");
  });

  it("apagar a referência apaga insumos, composições e analítico", async () => {
    const id = await asUser(db, SUPER, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2025-12-01', 'SP', true) returning id",
      );
      await tx.query(
        "insert into sinapi_insumos (referencia_id, codigo, descricao) values ($1, '1', 'X')",
        [r.rows[0]!.id],
      );
      return r.rows[0]!.id;
    });
    await asUser(db, SUPER, (tx) => tx.query("delete from sinapi_referencias where id = $1", [id]));
    expect(await count(db, "select * from sinapi_insumos where referencia_id = $1", [id])).toBe(0);
    expect(refId).not.toBe(id);
  });
});

describe("insumos da empresa", () => {
  it("admin e engenheiro da empresa criam e veem; inspetor e outra empresa não", async () => {
    await asUser(db, ENG_A, (tx) =>
      tx.query(
        "insert into insumos_empresa (codigo, descricao, unidade, preco, fonte) values ('COT-1', 'Porta pronta', 'UN', 850.00, 'COTACAO')",
      ),
    );
    expect(await asUser(db, ADMIN_A, (tx) => count(tx, "select * from insumos_empresa"))).toBe(1);
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from insumos_empresa"))).toBe(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select * from insumos_empresa"))).toBe(0);
    const insp = await resultado(
      asUser(db, INSP_A, (tx) =>
        tx.query("insert into insumos_empresa (codigo, descricao) values ('X', 'Y')"),
      ),
    );
    expect(insp).toBe("42501");
  });
});

describe("orçamentos", () => {
  let empA = "";
  let orc = "";
  beforeAll(async () => {
    empA = (
      await db.query<{ id: string }>(
        "select id from empreendimentos where empresa_id = $1 limit 1",
        [EMPRESA_A],
      )
    ).rows[0]!.id;
    orc = await asUser(db, ENG_A, async (tx) => {
      const o = await tx.query<{ id: string }>(
        "insert into orcamentos (empreendimento_id, nome, bdi_percentual, referencia_sinapi_id) values ($1, 'Obra', 25.1234, $2) returning id",
        [empA, refId],
      );
      const id = o.rows[0]!.id;
      const etapa = await tx.query<{ id: string }>(
        "insert into orcamento_itens (orcamento_id, numero, nivel, tipo, descricao, ordem) values ($1, '1', 1, 'etapa', 'Alvenaria', 1) returning id",
        [id],
      );
      await tx.query(
        `insert into orcamento_itens (orcamento_id, pai_id, numero, nivel, tipo, fonte, codigo, descricao, unidade, quantidade, custo_unitario, ordem)
         values ($1, $2, '1.1', 2, 'item', 'SINAPI', '87292', 'Argamassa', 'M3', 12.3456789, 480.12, 2)`,
        [id, etapa.rows[0]!.id],
      );
      return id;
    });
  });

  it("só admin e engenheiro da empresa veem; inspetor e outra empresa não", async () => {
    expect(await asUser(db, ADMIN_A, (tx) => count(tx, "select * from orcamento_itens"))).toBe(2);
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from orcamentos"))).toBe(0);
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from orcamento_itens"))).toBe(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select * from orcamentos"))).toBe(0);
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query("insert into orcamentos (empreendimento_id, nome) values ($1, 'X')", [empA]),
        ),
      ),
    ).toBe("42501");
  });

  it("quantidade com 7 casas e valores em numeric", async () => {
    const r = await asUser(db, ENG_A, (tx) =>
      tx.query<{ q: string; c: string }>(
        "select quantidade::text as q, custo_unitario::text as c from orcamento_itens where tipo = 'item'",
      ),
    );
    expect(r.rows[0]).toEqual({ q: "12.3456789", c: "480.12" });
  });

  it("aprovado vira só leitura; nova versão copia os itens com a hierarquia", async () => {
    await asUser(db, ENG_A, (tx) =>
      tx.query("update orcamentos set status = 'aprovado' where id = $1", [orc]),
    );
    const aprovado = await db.query<{ aprovado_em: string | null }>(
      "select aprovado_em from orcamentos where id = $1",
      [orc],
    );
    expect(aprovado.rows[0]!.aprovado_em).not.toBeNull();
    for (const sql of [
      "update orcamento_itens set quantidade = 1 where orcamento_id = $1",
      "delete from orcamento_itens where orcamento_id = $1",
      "update orcamentos set bdi_percentual = 10 where id = $1",
      "delete from orcamentos where id = $1",
    ])
      expect(await resultado(asUser(db, ADMIN_A, (tx) => tx.query(sql, [orc])))).toBe("42501");
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query("insert into orcamento_itens (orcamento_id, descricao) values ($1, 'Novo')", [
            orc,
          ]),
        ),
      ),
    ).toBe("42501");

    const nova = await asUser(db, ENG_A, (tx) =>
      tx.query<{ id: string }>("select nova_versao_orcamento($1) as id", [orc]),
    );
    const id = nova.rows[0]!.id;
    const v = await db.query<{ versao: number; status: string; origem_id: string; bdi: string }>(
      "select versao, status, origem_id, bdi_percentual::text as bdi from orcamentos where id = $1",
      [id],
    );
    expect(v.rows[0]).toEqual({ versao: 2, status: "rascunho", origem_id: orc, bdi: "25.1234" });
    const itens = await db.query<{ numero: string; pai_numero: string | null }>(
      `select i.numero, p.numero as pai_numero from orcamento_itens i
         left join orcamento_itens p on p.id = i.pai_id
        where i.orcamento_id = $1 order by i.ordem`,
      [id],
    );
    expect(itens.rows).toEqual([
      { numero: "1", pai_numero: null },
      { numero: "1.1", pai_numero: "1" },
    ]);
    // ids estáveis e nunca reaproveitados entre versões (as medições vão apontar para os itens)
    const idsDe = async (o: string) =>
      (
        await db.query<{ id: string }>("select id from orcamento_itens where orcamento_id = $1", [
          o,
        ])
      ).rows.map((r) => r.id);
    const antigos = await idsDe(orc);
    const novos = await idsDe(id);
    expect(novos).toHaveLength(antigos.length);
    expect(novos.filter((x) => antigos.includes(x))).toEqual([]);
    // a nova versão pode ser editada
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update orcamento_itens set quantidade = 2 where orcamento_id = $1", [id]),
        ),
      ),
    ).toBe("ok");
    // inspetor não cria versão
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) => tx.query("select nova_versao_orcamento($1)", [orc])),
      ),
    ).not.toBe("ok");
  });
});

describe("configuração do Last Planner (peso pelo custo)", () => {
  it("admin e engenheiro gravam; inspetor lê mas não muda; outra empresa não vê", async () => {
    const emp = (
      await db.query<{ id: string }>(
        "select id from empreendimentos where empresa_id = $1 limit 1",
        [EMPRESA_A],
      )
    ).rows[0]!.id;
    const orc = (
      await db.query<{ id: string }>(
        "select id from orcamentos where empreendimento_id = $1 limit 1",
        [emp],
      )
    ).rows[0]!.id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            `insert into lp_configuracoes (empreendimento_id, orcamento_peso_id, pesos_anteriores) values ($1, $2, '{"x": 3}')`,
            [emp, orc],
          ),
        ),
      ),
    ).toBe("ok");
    // o inspetor membro do empreendimento lê a configuração
    await db.query(
      "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
      [EMPRESA_A, emp, INSP_A],
    );
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from lp_configuracoes"))).toBe(1);
    // mas continua sem ver o orçamento
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from orcamentos"))).toBe(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select * from lp_configuracoes"))).toBe(0);
    const mudou = await asUser(db, INSP_A, (tx) =>
      tx.query("update lp_configuracoes set orcamento_peso_id = null returning 1"),
    );
    expect(mudou.rows).toHaveLength(0);
  });
});
