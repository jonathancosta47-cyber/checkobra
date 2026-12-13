// @vitest-environment node
// Estoque: almoxarifado padrão, permissões (quem movimenta, ninguém grava saldo nem edita o livro
// razão), custo médio, saldo negativo, FEFO (lote vencido não sai), estorno, transferência entre
// obras (em trânsito → recebida), inventário com sobra e falta, recebimento de demanda, reposição
// automática sem duplicar e requisição atendida.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ALMOX_A = "77777777-7777-4777-8777-777777777777";
const SUP_A = "55555555-5555-4555-8555-555555555555";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let emp2 = "";
let almox = "";
let almox2 = "";
let cimento = ""; // controla validade
let areia = "";

const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const mov = (u: string, p: Record<string, unknown>) =>
  asUser(db, u, (tx) =>
    um<{
      r: { ids: string[]; saldo: number; negativo: boolean; demanda_reposicao: string | null };
    }>(tx, "select registrar_movimento($1::jsonb) as r", [
      JSON.stringify({ almoxarifado_id: almox, ...p }),
    ]),
  ).then((x) => x.r);
const saldo = async (item: string, a = almox) =>
  (
    await db.query<{ quantidade: string; custo_medio: string }>(
      "select quantidade, custo_medio from est_saldos where almoxarifado_id = $1 and item_id = $2",
      [a, item],
    )
  ).rows[0];
const dia = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${ALMOX_A}', 'almox@a', now()),
      ('${SUP_A}', 'sup@a', now()), ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'),
      ('${ALMOX_A}', '${EMPRESA_A}', 'Almox A', 'almoxarife'), ('${SUP_A}', '${EMPRESA_A}', 'Compras A', 'suprimentos');
  `);
  const b = (
    await um<{ id: string }>(db, "select id from empresas where id <> $1 limit 1", [EMPRESA_A])
  ).id;
  await db.query(
    "insert into perfis (id, empresa_id, nome, papel) values ($1, $2, 'Admin B', 'admin_empresa')",
    [ADMIN_B, b],
  );
  emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  emp2 = (
    await um<{ id: string }>(
      db,
      "insert into empreendimentos (empresa_id, nome) values ($1, 'Obra 2') returning id",
      [EMPRESA_A],
    )
  ).id;
  for (const u of [INSP_A, ALMOX_A])
    await db.query(
      "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
      [EMPRESA_A, emp, u],
    );
  await asUser(db, SUP_A, (tx) => tx.query("select sup_preparar()"));
}, 60_000);

describe("preparo e cadastros", () => {
  it("cria o almoxarifado padrão uma vez só; quem não vê a obra não prepara", async () => {
    almox = (
      await asUser(db, INSP_A, (tx) =>
        um<{ id: string }>(tx, "select est_preparar($1) as id", [emp]),
      )
    ).id;
    const de2 = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(tx, "select est_preparar($1) as id", [emp]),
      )
    ).id;
    expect(de2).toBe(almox);
    expect(
      await resultado(asUser(db, ALMOX_A, (tx) => tx.query("select est_preparar($1)", [emp2]))),
    ).toBe("42501");
    almox2 = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(tx, "select est_preparar($1) as id", [emp2]),
      )
    ).id;
    expect(almox2).not.toBe(almox);
  });

  it("itens: almoxarife cadastra, inspetor não; outra empresa não vê", async () => {
    cimento = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into est_itens (nome, unidade, categoria, controla_validade) values ('Cimento CP-II', 'sc', 'Cimento', true) returning id",
        ),
      )
    ).id;
    areia = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into est_itens (nome, unidade) values ('Areia média', 'm³') returning id",
        ),
      )
    ).id;
    expect(await resultado(q(INSP_A, "insert into est_itens (nome) values ('Brita')"))).toBe(
      "42501",
    );
    expect((await q(ADMIN_B, "select 1 from est_itens")).rows).toHaveLength(0);
  });
});

describe("movimentos e saldo", () => {
  it("custo médio ponderado nas entradas; saída pelo custo médio", async () => {
    await mov(ALMOX_A, { tipo: "entrada", item_id: areia, quantidade: 10, custo_unitario: 5 });
    await mov(ALMOX_A, { tipo: "entrada", item_id: areia, quantidade: 10, custo_unitario: 7 });
    expect(await saldo(areia)).toEqual({ quantidade: "20.0000", custo_medio: "6.0000" });
    const r = await mov(ALMOX_A, {
      tipo: "saida",
      item_id: areia,
      quantidade: 5,
      pavimento: "pav:3",
    });
    expect(Number(r.saldo)).toBe(15);
    const m = await um<{ custo_unitario: string; sinal: number }>(
      db,
      "select custo_unitario, sinal from est_movimentos where id = $1",
      [r.ids[0]],
    );
    expect(m).toEqual({ custo_unitario: "6.0000", sinal: -1 });
  });

  it("inspetor não movimenta; ninguém grava saldo nem movimento direto; livro razão não muda", async () => {
    expect(await resultado(mov(INSP_A, { tipo: "entrada", item_id: areia, quantidade: 1 }))).toBe(
      "42501",
    );
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into est_saldos (empresa_id, almoxarifado_id, item_id, quantidade) values ($1, $2, $3, 999)",
          [EMPRESA_A, almox, areia],
        ),
      ),
    ).toBe("42501");
    expect(await resultado(q(ENG_A, "update est_saldos set quantidade = 999"))).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into est_movimentos (empresa_id, almoxarifado_id, item_id, tipo, sinal, quantidade, data) values ($1, $2, $3, 'entrada', 1, 5, current_date)",
          [EMPRESA_A, almox, areia],
        ),
      ),
    ).toBe("42501");
    // nem o dono do banco edita/apaga o livro razão
    expect(await resultado(db.query("update est_movimentos set quantidade = 1"))).toBe("42501");
    expect(await resultado(db.query("delete from est_movimentos"))).toBe("42501");
  });

  it("saída acima do saldo é recusada; saídas seguidas não deixam o saldo negativo", async () => {
    expect(await resultado(mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 16 }))).toBe(
      "23514",
    );
    // as duas "ao mesmo tempo": cada chamada trava a linha do saldo; a segunda vê o saldo baixado
    await mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 10 });
    expect(await resultado(mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 10 }))).toBe(
      "23514",
    );
    expect(Number((await saldo(areia))!.quantidade)).toBe(5);
  });

  it("com a obra permitindo, a saída deixa negativo e avisa", async () => {
    await q(
      ENG_A,
      "update est_config set permite_saldo_negativo = true where empreendimento_id = $1",
      [emp],
    );
    const r = await mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 7 });
    expect(r.negativo).toBe(true);
    await mov(ALMOX_A, { tipo: "entrada", item_id: areia, quantidade: 12, custo_unitario: 8 });
    // estava negativo: o custo médio passa a ser o da entrada
    expect(await saldo(areia)).toEqual({ quantidade: "10.0000", custo_medio: "8.0000" });
    await q(
      ENG_A,
      "update est_config set permite_saldo_negativo = false where empreendimento_id = $1",
      [emp],
    );
  });

  it("ajuste exige justificativa", async () => {
    expect(
      await resultado(mov(ALMOX_A, { tipo: "ajuste_mais", item_id: areia, quantidade: 1 })),
    ).toBe("22023");
  });
});

describe("lotes (FEFO) e estorno", () => {
  it("validade obrigatória; FEFO pula o lote vencido e consome o que vence primeiro", async () => {
    expect(
      await resultado(mov(ALMOX_A, { tipo: "entrada", item_id: cimento, quantidade: 5 })),
    ).toBe("22023");
    await mov(ALMOX_A, {
      tipo: "entrada",
      item_id: cimento,
      quantidade: 5,
      custo_unitario: 30,
      lote: "A",
      validade: dia(-3),
    });
    await mov(ALMOX_A, {
      tipo: "entrada",
      item_id: cimento,
      quantidade: 5,
      custo_unitario: 30,
      lote: "C",
      validade: dia(30),
    });
    await mov(ALMOX_A, {
      tipo: "entrada",
      item_id: cimento,
      quantidade: 5,
      custo_unitario: 30,
      lote: "B",
      validade: dia(10),
    });
    const r = await mov(ALMOX_A, { tipo: "saida", item_id: cimento, quantidade: 7 });
    expect(r.ids).toHaveLength(2);
    const lotes = await db.query<{ lote: string; quantidade: string }>(
      "select lote, quantidade from est_lotes where item_id = $1 order by lote",
      [cimento],
    );
    expect(lotes.rows).toEqual([
      { lote: "A", quantidade: "5.0000" },
      { lote: "B", quantidade: "0.0000" },
      { lote: "C", quantidade: "3.0000" },
    ]);
    // só restam 3 dentro da validade
    expect(await resultado(mov(ALMOX_A, { tipo: "saida", item_id: cimento, quantidade: 4 }))).toBe(
      "23514",
    );
    // o vencido não sai nem escolhido; só por ajuste (descarte)
    expect(
      await resultado(
        mov(ALMOX_A, {
          tipo: "saida",
          item_id: cimento,
          quantidade: 1,
          lote: "A",
          validade: dia(-3),
        }),
      ),
    ).toBe("23514");
    await mov(ALMOX_A, {
      tipo: "ajuste_menos",
      item_id: cimento,
      quantidade: 5,
      lote: "A",
      validade: dia(-3),
      observacao: "Descarte: vencido",
    });
    expect(Number((await saldo(cimento))!.quantidade)).toBe(3);
  });

  it("estorno devolve ao lote, uma vez só, e precisa de motivo", async () => {
    const r = await mov(ALMOX_A, { tipo: "saida", item_id: cimento, quantidade: 2 });
    const id = r.ids[0]!;
    expect(await resultado(q(ALMOX_A, "select est_estornar($1, '')", [id]))).toBe("22023");
    await q(ALMOX_A, "select est_estornar($1, 'lançado errado')", [id]);
    expect(Number((await saldo(cimento))!.quantidade)).toBe(3);
    expect(await resultado(q(ALMOX_A, "select est_estornar($1, 'de novo')", [id]))).toBe("23505");
    const e = await um<{ tipo: string; sinal: number; lote: string }>(
      db,
      "select tipo, sinal, lote from est_movimentos where estorna_id = $1",
      [id],
    );
    expect(e).toEqual({ tipo: "estorno", sinal: 1, lote: "C" });
  });
});

describe("transferência entre obras", () => {
  let transf = "";
  it("sai da origem (em trânsito) e entra no destino ao receber, pelo mesmo custo", async () => {
    transf = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(tx, "select est_transferir($1, $2, $3::jsonb, 'para a obra 2') as id", [
          almox,
          almox2,
          JSON.stringify([{ item_id: areia, quantidade: 4 }]),
        ]),
      )
    ).id;
    expect(Number((await saldo(areia))!.quantidade)).toBe(6);
    expect(await saldo(areia, almox2)).toBeUndefined();
    expect(
      (
        await um<{ status: string }>(db, "select status from est_transferencias where id = $1", [
          transf,
        ])
      ).status,
    ).toBe("em_transito");
    // o almoxarife da obra 1 não recebe na obra 2 (não é membro dela)
    expect(await resultado(q(ALMOX_A, "select est_receber_transferencia($1)", [transf]))).toBe(
      "42501",
    );
    await q(SUP_A, "select est_receber_transferencia($1)", [transf]);
    expect(await saldo(areia, almox2)).toEqual({ quantidade: "4.0000", custo_medio: "8.0000" });
    expect(await resultado(q(SUP_A, "select est_receber_transferencia($1)", [transf]))).toBe(
      "22023",
    );
  });
});

describe("inventário", () => {
  it("contagem com sobra e falta, justificativa obrigatória, só engenheiro/admin aprovam", async () => {
    const inv = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(tx, "select est_abrir_inventario($1) as id", [almox]),
      )
    ).id;
    const itens = await db.query<{
      id: string;
      item_id: string;
      lote: string;
      quantidade_sistema: string;
    }>(
      "select id, item_id, lote, quantidade_sistema from est_inventario_itens where inventario_id = $1 order by lote",
      [inv],
    );
    expect(itens.rows.map((r) => [r.lote, Number(r.quantidade_sistema)])).toEqual([
      ["", 6],
      ["C", 3],
    ]);
    const areiaInv = itens.rows.find((r) => r.item_id === areia)!;
    const cimInv = itens.rows.find((r) => r.item_id === cimento)!;
    // a foto do sistema não muda pela tela
    expect(
      await resultado(
        q(ALMOX_A, "update est_inventario_itens set quantidade_sistema = 0 where id = $1", [
          areiaInv.id,
        ]),
      ),
    ).toBe("42501");
    expect(await resultado(q(ALMOX_A, "select est_inventario_status($1, 'contada')", [inv]))).toBe(
      "22023",
    );
    await q(ALMOX_A, "update est_inventario_itens set quantidade_contada = 8 where id = $1", [
      areiaInv.id,
    ]); // sobra 2
    await q(ALMOX_A, "update est_inventario_itens set quantidade_contada = 2 where id = $1", [
      cimInv.id,
    ]); // falta 1
    await q(ALMOX_A, "select est_inventario_status($1, 'contada')", [inv]);
    expect(await resultado(q(ENG_A, "select est_aprovar_inventario($1)", [inv]))).toBe("22023"); // sem justificativa
    // contada: não dá mais para mudar a contagem
    expect(
      (
        await q(
          ALMOX_A,
          "update est_inventario_itens set justificativa = 'x' where inventario_id = $1 returning id",
          [inv],
        )
      ).rows,
    ).toHaveLength(0);
    await q(ALMOX_A, "select est_inventario_status($1, 'aberta')", [inv]);
    await q(
      ALMOX_A,
      "update est_inventario_itens set justificativa = 'Conferido' where inventario_id = $1",
      [inv],
    );
    await q(ALMOX_A, "select est_inventario_status($1, 'contada')", [inv]);
    expect(await resultado(q(ALMOX_A, "select est_aprovar_inventario($1)", [inv]))).toBe("42501");
    await q(ENG_A, "select est_aprovar_inventario($1)", [inv]);
    expect(Number((await saldo(areia))!.quantidade)).toBe(8);
    expect(Number((await saldo(cimento))!.quantidade)).toBe(2);
    const aj = await db.query<{ tipo: string }>(
      "select tipo from est_movimentos where inventario_id = $1 order by tipo",
      [inv],
    );
    expect(aj.rows.map((r) => r.tipo)).toEqual(["ajuste_mais", "ajuste_menos"]);
  });
});

describe("integração com suprimentos", () => {
  it("recebimento da demanda: entradas e quantidade entregue", async () => {
    const lista = await um<{ id: string; quadro_id: string }>(
      db,
      "select id, quadro_id from sup_listas where etapa = 'nova' and empresa_id = $1",
      [EMPRESA_A],
    );
    const d = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_demandas (empreendimento_id, quadro_id, lista_id, titulo) values ($1, $2, $3, 'Areia') returning id",
          [emp, lista.quadro_id, lista.id],
        ),
      )
    ).id;
    const di = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_demanda_itens (demanda_id, descricao, unidade, quantidade) values ($1, 'Areia média', 'm³', 10) returning id",
          [d],
        ),
      )
    ).id;
    expect(
      await resultado(
        q(INSP_A, "select est_receber_demanda($1, $2, $3::jsonb, '123')", [
          d,
          almox,
          JSON.stringify([
            { demanda_item_id: di, item_id: areia, quantidade: 6, custo_unitario: 9 },
          ]),
        ]),
      ),
    ).toBe("42501");
    await q(ALMOX_A, "select est_receber_demanda($1, $2, $3::jsonb, 'NF 123', 'Areal')", [
      d,
      almox,
      JSON.stringify([{ demanda_item_id: di, item_id: areia, quantidade: 6, custo_unitario: 9 }]),
    ]);
    const it_ = await um<{ quantidade_entregue: string; est_item_id: string }>(
      db,
      "select quantidade_entregue, est_item_id from sup_demanda_itens where id = $1",
      [di],
    );
    expect(it_).toEqual({ quantidade_entregue: "6.0000", est_item_id: areia });
    expect(Number((await saldo(areia))!.quantidade)).toBe(14);
    // obra 2 não recebe demanda da obra 1
    expect(
      await resultado(
        q(SUP_A, "select est_receber_demanda($1, $2, $3::jsonb)", [
          d,
          almox2,
          JSON.stringify([{ item_id: areia, quantidade: 1 }]),
        ]),
      ),
    ).toBe("22023");
  });

  it("reposição automática: abaixo do ponto de pedido cria a demanda uma vez só", async () => {
    await q(ENG_A, "update est_config set reposicao = 'automatica' where empreendimento_id = $1", [
      emp,
    ]);
    // a demanda de areia do teste anterior ainda está aberta: entregue/cancela para testar a criação
    await db.query("update sup_demanda_itens set est_item_id = null");
    await q(
      ALMOX_A,
      "insert into est_parametros (item_id, almoxarifado_id, estoque_minimo, ponto_de_pedido) values ($1, $2, 4, 10)",
      [areia, almox],
    );
    const r1 = await mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 3 }); // 11: acima
    expect(r1.demanda_reposicao).toBeNull();
    const r2 = await mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 3 }); // 8: abaixo
    expect(r2.demanda_reposicao).toBeTruthy();
    const dem = await um<{ titulo: string; prioridade: string; qtd: string }>(
      db,
      "select d.titulo, d.prioridade, i.quantidade as qtd from sup_demandas d join sup_demanda_itens i on i.demanda_id = d.id where d.id = $1",
      [r2.demanda_reposicao],
    );
    expect(dem).toEqual({
      titulo: "Reposição de estoque: Areia média",
      prioridade: "media",
      qtd: "12.0000",
    });
    const r3 = await mov(ALMOX_A, { tipo: "saida", item_id: areia, quantidade: 5 }); // 3: abaixo do mínimo
    expect(r3.demanda_reposicao).toBeNull(); // já há demanda aberta
  });
});

describe("requisições", () => {
  it("a equipe pede; o almoxarife atende e gera a saída com a tarefa", async () => {
    const tarefa = (
      await um<{ id: string }>(
        db,
        "insert into lp_tarefas (empresa_id, empreendimento_id, nome, inicio, termino) values ($1, $2, 'Contrapiso', '2026-12-01', '2026-12-05') returning id",
        [EMPRESA_A, emp],
      )
    ).id;
    const req = await asUser(db, INSP_A, (tx) =>
      um<{ id: string; numero: number }>(
        tx,
        "insert into est_requisicoes (almoxarifado_id, tarefa_id, pavimento) values ($1, $2, 'pav:2') returning id, numero",
        [almox, tarefa],
      ),
    );
    const ri = (
      await asUser(db, INSP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into est_requisicao_itens (requisicao_id, item_id, quantidade) values ($1, $2, 2) returning id",
          [req.id, areia],
        ),
      )
    ).id;
    expect(
      await resultado(q(INSP_A, "select est_atender_requisicao($1, $2::jsonb)", [req.id, "[]"])),
    ).toBe("42501");
    await q(ALMOX_A, "select est_atender_requisicao($1, $2::jsonb, 'João')", [
      req.id,
      JSON.stringify([{ requisicao_item_id: ri, quantidade: 2 }]),
    ]);
    const m = await um<{ tarefa_id: string; pavimento: string; retirado_por: string }>(
      db,
      "select tarefa_id, pavimento, retirado_por from est_movimentos where requisicao_id = $1",
      [req.id],
    );
    expect(m).toEqual({ tarefa_id: tarefa, pavimento: "pav:2", retirado_por: "João" });
    expect(
      (
        await um<{ status: string }>(db, "select status from est_requisicoes where id = $1", [
          req.id,
        ])
      ).status,
    ).toBe("atendida");
  });
});

describe("exclusão em cascata", () => {
  it("apagar a obra leva o almoxarifado e o livro razão dela", async () => {
    await db.query("delete from empreendimentos where id = $1", [emp2]);
    expect(
      (await db.query("select 1 from est_movimentos where almoxarifado_id = $1", [almox2])).rows,
    ).toHaveLength(0);
  });
});
