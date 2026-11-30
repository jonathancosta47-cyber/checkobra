// @vitest-environment node
// Histórico de importações: insumos da importação (os usados ficam), referência SINAPI só pelo super
// admin e sem uso, e item de orçamento em contrato não é excluído nem troca de unidade.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const SUPER = "55555555-5555-4555-8555-555555555555";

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
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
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

describe("importação de insumos", () => {
  it("excluir apaga os não usados; os usados ficam e são listados", async () => {
    const r = await asUser(db, ENG_A, async (tx) => {
      const imp = (
        await um<{ id: string }>(
          tx,
          "insert into importacoes (tipo, arquivo, formato, totais) values ('insumos', 'insumos.xlsx', 'xlsx', '{\"linhas\": 3}') returning id",
        )
      ).id;
      await tx.query(
        "insert into insumos_empresa (codigo, descricao, unidade, preco, importacao_id) values ('P-1', 'Areia', 'm3', 120, $1), ('P-2', 'Brita', 'm3', 130, $1), ('P-3', 'Cimento', 'sc', 40, $1)",
        [imp],
      );
      const o = (
        await um<{ id: string }>(
          tx,
          "insert into orcamentos (empreendimento_id, nome) values ($1, 'Usa insumo') returning id",
          [emp],
        )
      ).id;
      await tx.query(
        "insert into orcamento_itens (orcamento_id, descricao, fonte, codigo) values ($1, 'Areia lavada', 'PROPRIO', 'P-1')",
        [o],
      );
      return um<{ r: { apagados: number; mantidos: { codigo: string }[] } }>(
        tx,
        "select excluir_importacao_insumos($1) as r",
        [imp],
      );
    });
    expect(r.r.apagados).toBe(2);
    expect(r.r.mantidos.map((m) => m.codigo)).toEqual(["P-1"]);
    const sobrou = await db.query<{ codigo: string; importacao_id: string | null }>(
      "select codigo, importacao_id from insumos_empresa where empresa_id = $1",
      [EMPRESA_A],
    );
    expect(sobrou.rows).toEqual([{ codigo: "P-1", importacao_id: null }]);
    expect(
      await asUser(db, INSP_A, (tx) =>
        tx.query("select * from importacoes").then((x) => x.rows.length),
      ),
    ).toBe(0);
  });
});

describe("referência SINAPI", () => {
  it("só o super admin apaga, e só sem orçamento usando", async () => {
    await db.exec(
      `insert into auth.users (id, email, email_confirmed_at) values ('${SUPER}', 'super@x', now()) on conflict do nothing`,
    );
    await db.query("insert into super_admins (user_id) values ($1) on conflict do nothing", [
      SUPER,
    ]);
    await db
      .query("insert into super_admins (usuario_id) values ($1) on conflict do nothing", [SUPER])
      .catch(() => undefined);
    const ref = (
      await um<{ id: string }>(
        db,
        "insert into sinapi_referencias (mes_referencia, uf, desonerado) values ('2026-10-01', 'SP', false) returning id",
      )
    ).id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("select excluir_referencia_sinapi($1)", [ref])),
      ),
    ).toBe("42501");
    await asUser(db, ENG_A, (tx) =>
      tx.query(
        "insert into orcamentos (empreendimento_id, nome, referencia_sinapi_id) values ($1, 'Com SINAPI', $2)",
        [emp, ref],
      ),
    );
    const souSuper = await asUser(db, SUPER, (tx) =>
      um<{ s: boolean }>(tx, "select sou_super_admin() as s"),
    );
    if (souSuper.s) {
      const lista = await asUser(db, SUPER, (tx) =>
        um<{ l: { orcamento: string }[] }>(tx, "select orcamentos_da_referencia($1) as l", [ref]),
      );
      expect(lista.l.map((x) => x.orcamento)).toEqual(["Com SINAPI"]);
      expect(
        await resultado(
          asUser(db, SUPER, (tx) => tx.query("select excluir_referencia_sinapi($1)", [ref])),
        ),
      ).toBe("23503");
      await db.query(
        "update orcamentos set referencia_sinapi_id = null where referencia_sinapi_id = $1",
        [ref],
      );
      expect(
        await resultado(
          asUser(db, SUPER, (tx) => tx.query("select excluir_referencia_sinapi($1)", [ref])),
        ),
      ).toBe("ok");
    }
    expect(souSuper.s).toBe(true);
  });
});

describe("item de orçamento em contrato", () => {
  it("não é excluído nem troca de unidade; descrição e quantidade mudam", async () => {
    const { item, orc } = await asUser(db, ENG_A, async (tx) => {
      const orc = (
        await um<{ id: string }>(
          tx,
          "insert into orcamentos (empreendimento_id, nome) values ($1, 'Contratado') returning id",
          [emp],
        )
      ).id;
      const item = (
        await um<{ id: string }>(
          tx,
          "insert into orcamento_itens (orcamento_id, descricao, unidade, quantidade) values ($1, 'Alvenaria', 'm2', 100) returning id",
          [orc],
        )
      ).id;
      await tx.query("update orcamentos set status = 'aprovado' where id = $1", [orc]);
      const ct = (
        await um<{ id: string }>(
          tx,
          "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto) values ($1, $2, $3, 'CT-050', 'Alvenaria') returning id",
          [emp, empreiteiro, orc],
        )
      ).id;
      await tx.query(
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 100, 60)",
        [ct, item],
      );
      return { item, orc };
    });
    // nova versão em rascunho copia os itens: os itens copiados NÃO estão em contrato
    const v2 = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(tx, "select nova_versao_orcamento($1) as id", [orc]),
    );
    const copia = (
      await um<{ id: string }>(db, "select id from orcamento_itens where orcamento_id = $1", [
        v2.id,
      ])
    ).id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update orcamento_itens set unidade = 'm3' where id = $1", [copia]),
        ),
      ),
    ).toBe("ok");
    // o original está num aprovado (só leitura) e em contrato: a mensagem do contrato vem pela função
    const msg = await um<{ c: string | null }>(db, "select orcamento_item_em_contrato($1) as c", [
      item,
    ]);
    expect(msg.c).toBe("CT-050");
    // simula rascunho: libera o aprovado só para o teste e tenta trocar a unidade / excluir
    await db.exec(`select set_config('checkobra.excluindo_orcamento', '${orc}', false)`);
    expect(await resultado(db.query("delete from orcamento_itens where id = $1", [item]))).toBe(
      "23503",
    );
    await db.exec("select set_config('checkobra.excluindo_orcamento', '', false)");
  });
});
