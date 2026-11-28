// @vitest-environment node
// Medições (boletins): fluxo rascunho → enviada → aprovada/rejeitada; aprova o admin ou outro
// engenheiro; acima do contratado só com justificativa; uma medição aberta por contrato.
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
let ciA = ""; // item do contrato: 100 unidades
let ciB = ""; // item do contrato: 10 unidades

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
        "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto) values ($1, $2, $3, 'CT-001', 'Alvenaria') returning id",
        [emp, empreiteiro, orc],
      )
    ).id;
    ciA = (
      await um<{ id: string }>(
        tx,
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 100, 70) returning id",
        [contrato, a],
      )
    ).id;
    ciB = (
      await um<{ id: string }>(
        tx,
        "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 10, 40) returning id",
        [contrato, b],
      )
    ).id;
  });
}, 60_000);

const novaMedicao = (u: string, numero: number, cont = contrato) =>
  asUser(db, u, (tx) =>
    um<{ id: string }>(
      tx,
      "insert into medicoes (empreendimento_id, contrato_id, numero, periodo_inicio, periodo_fim) values ($1, $2, $3, '2026-06-01', '2026-06-30') returning id",
      [emp, cont, numero],
    ),
  );
const status = (u: string, m: string, s: string, extra = "") =>
  resultado(
    asUser(db, u, (tx) =>
      tx.query(`update medicoes set status = '${s}'${extra} where id = $1`, [m]),
    ),
  );

describe("medições", () => {
  it("só contrato vigente", async () => {
    expect(await resultado(novaMedicao(ENG_A, 1))).toBe("23514"); // contrato ainda em rascunho
    await asUser(db, ENG_A, (tx) =>
      tx.query("update contratos set status = 'vigente' where id = $1", [contrato]),
    );
  });

  it("fluxo: itens só do contrato; enviar exige quantidade; quem enviou não aprova; outro engenheiro aprova", async () => {
    const m = (await novaMedicao(ENG_A, 1)).id;
    // uma medição aberta por contrato
    expect(await resultado(novaMedicao(ENG_A, 2))).toBe("23514");
    // sem quantidade não envia
    expect(await status(ENG_A, m, "enviada")).toBe("23514");
    await asUser(db, ENG_A, (tx) =>
      tx.query(
        "insert into medicao_itens (medicao_id, contrato_item_id, quantidade, quantidade_sugerida) values ($1, $2, 40.1234567, 38)",
        [m, ciA],
      ),
    );
    expect(await status(ENG_A, m, "enviada")).toBe("ok");
    const e = await um<{ enviada_por: string }>(
      db,
      "select enviada_por from medicoes where id = $1",
      [m],
    );
    expect(e.enviada_por).toBe(ENG_A);
    // enviada: itens travados
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update medicao_itens set quantidade = 1 where medicao_id = $1", [m]),
        ),
      ),
    ).toBe("42501");
    // quem enviou não aprova; inspetor não vê
    expect(await status(ENG_A, m, "aprovada")).toBe("42501");
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select * from medicoes"))).toBe(0);
    // rejeitar exige motivo; outro engenheiro rejeita
    expect(await status(ENG2_A, m, "rejeitada")).toBe("23514");
    expect(await status(ENG2_A, m, "rejeitada", ", motivo_rejeicao = 'Quantidade alta'")).toBe(
      "ok",
    );
    // volta para rascunho, corrige e reenvia; o engenheiro 2 aprova
    expect(await status(ENG_A, m, "rascunho")).toBe("ok");
    await asUser(db, ENG_A, (tx) =>
      tx.query("update medicao_itens set quantidade = 40 where medicao_id = $1", [m]),
    );
    expect(await status(ENG_A, m, "enviada")).toBe("ok");
    expect(await status(ENG2_A, m, "aprovada")).toBe("ok");
    const a = await um<{ aprovada_por: string; q: string }>(
      db,
      "select aprovada_por, (select quantidade::text from medicao_itens where medicao_id = m.id) as q from medicoes m where id = $1",
      [m],
    );
    expect(a).toEqual({ aprovada_por: ENG2_A, q: "40.0000000" });
    // aprovada: só leitura, não apaga
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query("update medicoes set observacoes = 'x' where id = $1", [m]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) => tx.query("delete from medicoes where id = $1", [m])),
      ),
    ).toBe("42501");
  });

  it("acima do contratado só com justificativa (pelo acumulado aprovado); o admin aprova a própria", async () => {
    const m = (await novaMedicao(ADMIN_A, 2)).id;
    // já há 40 aprovados; 70 agora = 110 > 100 contratados
    await asUser(db, ADMIN_A, (tx) =>
      tx.query(
        "insert into medicao_itens (medicao_id, contrato_item_id, quantidade) values ($1, $2, 70)",
        [m, ciA],
      ),
    );
    expect(await status(ADMIN_A, m, "enviada")).toBe("23514");
    await asUser(db, ADMIN_A, (tx) =>
      tx.query(
        "update medicao_itens set justificativa = 'Área a mais no térreo (aditivo em andamento)' where medicao_id = $1",
        [m],
      ),
    );
    expect(await status(ADMIN_A, m, "enviada")).toBe("ok");
    expect(await status(ADMIN_A, m, "aprovada")).toBe("ok");
  });

  it("item de outro contrato é recusado", async () => {
    const m = (await novaMedicao(ENG_A, 3)).id;
    const outro = "00000000-0000-4000-8000-000000000000"; // não é item deste contrato
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into medicao_itens (medicao_id, contrato_item_id, quantidade) values ($1, $2, 1)",
            [m, outro],
          ),
        ),
      ),
    ).not.toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into medicao_itens (medicao_id, contrato_item_id, quantidade) values ($1, $2, 1)",
            [m, ciB],
          ),
        ),
      ),
    ).toBe("ok");
    // rascunho pode ser apagado
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from medicoes where id = $1", [m])),
      ),
    ).toBe("ok");
  });

  it("anexos na pasta da medição; aprovada não aceita anexo novo", async () => {
    const aprovada = (
      await um<{ id: string }>(db, "select id from medicoes where status = 'aprovada' limit 1")
    ).id;
    const m = (await novaMedicao(ENG_A, 3)).id;
    const caminho = (id: string) => `${EMPRESA_A}/${emp}/${id}/foto.jpg`;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("insert into medicao_anexos (medicao_id, caminho) values ($1, $2)", [
            m,
            caminho(m),
          ]),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("insert into medicao_anexos (medicao_id, caminho) values ($1, $2)", [
            m,
            "outra/pasta/x.jpg",
          ]),
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("insert into medicao_anexos (medicao_id, caminho) values ($1, $2)", [
            aprovada,
            caminho(aprovada),
          ]),
        ),
      ),
    ).toBe("42501");
  });
});
