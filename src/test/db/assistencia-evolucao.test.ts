// @vitest-environment node
// AT — evolução: portal (token e chamado_publico para visitante), comentários públicos, cobrança
// do reparo ao empreiteiro (proposta → aprovada → descontada na medição), feriados, prazo por
// empreendimento e entrega das áreas comuns.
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
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let unidade = "";
let empreiteiro = "";
let contrato = "";
let medicao = "";
let chamado = "";
let token = "";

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
  unidade = (
    await um<{ id: string }>(
      db,
      "select id from locais where empreendimento_id = $1 and tipo = 'unidade' limit 1",
      [emp],
    )
  ).id;
  empreiteiro = (
    await um<{ id: string }>(db, "select id from empreiteiros where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  await asUser(db, ENG_A, async (tx) => {
    const orc = (
      await um<{ id: string }>(
        tx,
        "insert into orcamentos (empreendimento_id, nome) values ($1, 'Exec') returning id",
        [emp],
      )
    ).id;
    const item = (
      await um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, descricao, quantidade, custo_unitario) values ($1, 'Imperm.', 100, 50) returning id",
        [orc],
      )
    ).id;
    await tx.query("update orcamentos set status = 'aprovado' where id = $1", [orc]);
    contrato = (
      await um<{ id: string }>(
        tx,
        "insert into contratos (empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto) values ($1, $2, $3, 'CT-001', 'Impermeabilização') returning id",
        [emp, empreiteiro, orc],
      )
    ).id;
    await tx.query(
      "insert into contrato_itens (contrato_id, orcamento_item_id, quantidade, preco_unitario) values ($1, $2, 100, 45)",
      [contrato, item],
    );
    await tx.query("update contratos set status = 'vigente' where id = $1", [contrato]);
    medicao = (
      await um<{ id: string }>(
        tx,
        "insert into medicoes (empreendimento_id, contrato_id, numero, periodo_inicio, periodo_fim, descontos, descricao_descontos) values ($1, $2, 1, '2026-12-01', '2026-12-31', 10, 'Limpeza') returning id",
        [emp, contrato],
      )
    ).id;
    const c = await um<{ id: string; token_publico: string }>(
      tx,
      "insert into at_chamados (empreendimento_id, local_id, solicitante_nome, solicitante_telefone, descricao, sistema_nome) values ($1, $2, 'Maria', '11 9999', 'Infiltração', 'Impermeabilização') returning id, token_publico",
      [emp, unidade],
    );
    chamado = c.id;
    token = c.token_publico;
    await tx.query("insert into at_custos (chamado_id, mao_de_obra) values ($1, 900)", [chamado]);
    await tx.query(
      "insert into at_eventos (chamado_id, comentario) values ($1, 'Interno: empreiteiro vai contestar')",
      [chamado],
    );
    await tx.query(
      "insert into at_eventos (chamado_id, comentario, publico) values ($1, 'Visita confirmada para terça', true)",
      [chamado],
    );
    await tx.query("update at_chamados set status = 'triagem' where id = $1", [chamado]);
  });
}, 60_000);

describe("portal: só acompanhamento, pelo token", () => {
  it("visitante vê o resumo pelo token; sem custos, contatos nem comentários internos", async () => {
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const r = await asUser(db, null, (tx) =>
      um<{ j: Record<string, unknown> }>(tx, "select chamado_publico($1) as j", [token]),
    );
    expect(r.j).toMatchObject({
      status: "triagem",
      sistema: "Impermeabilização",
      descricao: "Infiltração",
    });
    expect(String(r.j["local"])).toContain("›");
    const texto = JSON.stringify(r.j);
    expect(texto).not.toContain("11 9999");
    expect(texto).not.toContain("900");
    expect(texto).not.toContain("Interno");
    expect(texto).toContain("Visita confirmada");
    const ev = r.j["eventos"] as { tipo: string }[];
    expect(ev.map((e) => e.tipo)).toEqual(["comentario", "status"]);
  });
  it("token errado ou curto devolve nada; visitante não lê as tabelas", async () => {
    const r = await asUser(db, null, (tx) =>
      um<{ j: unknown }>(tx, "select chamado_publico($1) as j", ["x".repeat(64)]),
    );
    expect(r.j).toBeNull();
    const curto = await asUser(db, null, (tx) =>
      um<{ j: unknown }>(tx, "select chamado_publico('') as j"),
    );
    expect(curto.j).toBeNull();
    expect(await resultado(asUser(db, null, (tx) => tx.query("select * from at_chamados")))).toBe(
      "42501",
    );
  });
  it("renovar o link invalida o anterior", async () => {
    await asUser(db, ENG_A, (tx) =>
      tx.query("update at_chamados set token_publico = novo_token_publico() where id = $1", [
        chamado,
      ]),
    );
    const r = await asUser(db, null, (tx) =>
      um<{ j: unknown }>(tx, "select chamado_publico($1) as j", [token]),
    );
    expect(r.j).toBeNull();
  });
});

describe("cobrança do reparo ao empreiteiro", () => {
  const propor = (u: string, valor = 900) =>
    asUser(db, u, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into at_cobrancas (empreendimento_id, chamado_id, contrato_id, valor, descricao) values ($1, $2, $3, $4, 'troca da manta') returning id",
        [emp, chamado, contrato, valor],
      ),
    );

  it("só chamado procedente por falha de execução; inspetor não acessa", async () => {
    expect(await resultado(propor(ENG_A))).toBe("23514"); // ainda sem parecer
    await asUser(db, ENG_A, (tx) =>
      tx.query(
        "update at_chamados set status = 'vistoriado', parecer = 'procedente', causa = 'execucao' where id = $1",
        [chamado],
      ),
    );
    expect(await resultado(propor(INSP_A))).not.toBe("ok");
    expect(await resultado(propor(ENG_A))).toBe("ok");
  });

  it("aprovar, descontar na medição em rascunho e remover", async () => {
    const id = (
      await um<{ id: string }>(db, "select id from at_cobrancas where chamado_id = $1", [chamado])
    ).id;
    // não desconta proposta, nem muda para descontada direto
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("select descontar_cobranca($1, $2)", [id, medicao])),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            `update at_cobrancas set status = 'descontada', medicao_id = '${medicao}' where id = $1`,
            [id],
          ),
        ),
      ),
    ).toBe("42501");
    await asUser(db, ENG2_A, (tx) =>
      tx.query("update at_cobrancas set status = 'aprovada' where id = $1", [id]),
    );
    const ap = await um<{ aprovada_por: string; aprovada_em: string | null }>(
      db,
      "select aprovada_por, aprovada_em from at_cobrancas where id = $1",
      [id],
    );
    expect(ap.aprovada_por).toBe(ENG2_A);
    expect(ap.aprovada_em).toBeTruthy();
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("update at_cobrancas set valor = 1 where id = $1", [id]),
        ),
      ),
    ).toBe("42501");

    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("select descontar_cobranca($1, $2)", [id, medicao])),
      ),
    ).toBe("ok");
    let m = await um<{ descontos: string; descricao_descontos: string }>(
      db,
      "select descontos::text, descricao_descontos from medicoes where id = $1",
      [medicao],
    );
    const n = (
      await um<{ numero: number }>(db, "select numero from at_chamados where id = $1", [chamado])
    ).numero;
    expect(m.descontos).toBe("910.00");
    expect(m.descricao_descontos).toBe(`Limpeza; AT #${n}: troca da manta`);
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("delete from at_cobrancas where id = $1", [id])),
      ),
    ).toBe("42501");

    expect(
      await resultado(
        asUser(db, ENG_A, (tx) => tx.query("select remover_cobranca_da_medicao($1)", [id])),
      ),
    ).toBe("ok");
    m = await um(db, "select descontos::text, descricao_descontos from medicoes where id = $1", [
      medicao,
    ]);
    expect(m).toEqual({ descontos: "10.00", descricao_descontos: "Limpeza" });
    expect(
      (await um<{ status: string }>(db, "select status from at_cobrancas where id = $1", [id]))
        .status,
    ).toBe("aprovada");
  });
});

describe("feriados, prazo por empreendimento e entrega das áreas comuns", () => {
  it("gerência configura; inspetor só lê", async () => {
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into at_feriados (data, nome) values ('2026-01-25', 'Aniversário da cidade')",
          ),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query("insert into at_feriados (data, nome) values ('2026-07-09', 'x')"),
        ),
      ),
    ).toBe("42501");
    const sist = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into at_sistemas (nome, prazo_anos) values ('Impermeabilização', 5) returning id",
        ),
      )
    ).id;
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into at_prazos_empreendimento (empreendimento_id, sistema_id, prazo_anos) values ($1, $2, 10)",
            [emp, sist],
          ),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query("update empreendimentos set entrega_areas_comuns = '2024-03-01' where id = $1", [
            emp,
          ]),
        ),
      ),
    ).toBe("ok");
    expect(
      (
        await um<{ d: string }>(
          db,
          "select entrega_areas_comuns::text as d from empreendimentos where id = $1",
          [emp],
        )
      ).d,
    ).toBe("2024-03-01");
  });
});
