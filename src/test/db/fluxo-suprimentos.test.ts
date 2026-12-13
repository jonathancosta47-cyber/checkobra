// @vitest-environment node
// Fluxo de suprimentos: requisição (envio, aprovação da obra, recebida/recusada) → cotação (partes
// de várias requisições; requisição dividida em duas cotações) → pedidos de compra (um por
// fornecedor) → recebimento parcial com divergência no estoque; pedido avulso; permissões da obra;
// migração de uma demanda antiga.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { aplicarMigrations, asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const ALMOX_A = "77777777-7777-4777-8777-777777777777";
const SUP_A = "55555555-5555-4555-8555-555555555555";
const INSP_FORA = "66666666-6666-4666-8666-666666666666";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

async function prepararUsuarios(db: PGlite) {
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${ALMOX_A}', 'almox@a', now()), ('${SUP_A}', 'sup@a', now()),
      ('${INSP_FORA}', 'fora@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${ALMOX_A}', '${EMPRESA_A}', 'Almox A', 'almoxarife'),
      ('${SUP_A}', '${EMPRESA_A}', 'Compras A', 'suprimentos'), ('${INSP_FORA}', '${EMPRESA_A}', 'Fora', 'inspetor');
  `);
  const emp = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, ALMOX_A],
  );
  return emp;
}

let db: PGlite;
let emp = "";
let lista = { id: "", quadro_id: "" };
const q = <T = Record<string, unknown>>(u: string | null, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const status = async (id: string) =>
  (await um<{ status: string }>(db, "select status from sup_demandas where id = $1", [id])).status;

async function novaRequisicao(u: string, titulo: string, itens: [string, number][], extra = "") {
  const d = (
    await asUser(db, u, (tx) =>
      um<{ id: string }>(
        tx,
        `insert into sup_demandas (empreendimento_id, quadro_id, lista_id, titulo, status${extra ? ", valor_estimado" : ""})
         values ($1, $2, $3, $4, 'rascunho'${extra ? `, ${extra}` : ""}) returning id`,
        [emp, lista.quadro_id, lista.id, titulo],
      ),
    )
  ).id;
  const ids: string[] = [];
  for (const [desc, qtd] of itens)
    ids.push(
      (
        await asUser(db, u, (tx) =>
          um<{ id: string }>(
            tx,
            "insert into sup_demanda_itens (demanda_id, descricao, unidade, quantidade) values ($1, $2, 'sc', $3) returning id",
            [d, desc, qtd],
          ),
        )
      ).id,
    );
  return { d, itens: ids };
}

beforeAll(async () => {
  db = await createSupabaseDb();
  emp = await prepararUsuarios(db);
  await asUser(db, SUP_A, (tx) => tx.query("select sup_preparar()"));
  lista = await um(
    db,
    "select id, quadro_id from sup_listas where etapa = 'nova' and empresa_id = $1",
    [EMPRESA_A],
  );
}, 60_000);

describe("requisição", () => {
  it("almoxarife cria e envia; acima do valor configurado espera a obra", async () => {
    const r1 = await novaRequisicao(ALMOX_A, "Cimento", [["Cimento", 100]]);
    expect(await status(r1.d)).toBe("rascunho");
    expect(
      (await um<{ s: string }>(db, "select status as s from sup_demandas where id = $1", [r1.d])).s,
    ).toBe("rascunho");
    await asUser(db, ALMOX_A, (tx) => tx.query("select sup_req_enviar($1)", [r1.d]));
    expect(await status(r1.d)).toBe("enviada");
    await db.query("update sup_config set aprovacao_obra_acima = 1000 where empresa_id = $1", [
      EMPRESA_A,
    ]);
    const r2 = await novaRequisicao(ALMOX_A, "Aço", [["Aço CA-50", 2]], "5000");
    await asUser(db, ALMOX_A, (tx) => tx.query("select sup_req_enviar($1)", [r2.d]));
    expect(await status(r2.d)).toBe("aguardando_obra");
    // almoxarife não aprova; engenheiro aprova
    expect(await resultado(q(ALMOX_A, "select sup_req_aprovar_obra($1, true)", [r2.d]))).toBe(
      "42501",
    );
    await q(ENG_A, "select sup_req_aprovar_obra($1, true)", [r2.d]);
    expect(await status(r2.d)).toBe("enviada");
    await db.query("update sup_config set aprovacao_obra_acima = null where empresa_id = $1", [
      EMPRESA_A,
    ]);
  });

  it("suprimentos recebe ou recusa (com motivo); a obra não muda a situação direto", async () => {
    const r = await novaRequisicao(ALMOX_A, "Tinta", [["Tinta", 10]]);
    await q(ALMOX_A, "select sup_req_enviar($1)", [r.d]);
    expect(
      await resultado(
        q(ALMOX_A, "update sup_demandas set status = 'recebida' where id = $1", [r.d]),
      ),
    ).toBe("42501");
    expect(await resultado(q(SUP_A, "select sup_req_receber($1, false, '')", [r.d]))).toBe("22023");
    await q(SUP_A, "select sup_req_receber($1, false, 'Já há em estoque')", [r.d]);
    expect(await status(r.d)).toBe("recusada");
    // cancelar a própria enviada pode
    const r2 = await novaRequisicao(ALMOX_A, "Lixa", [["Lixa", 5]]);
    await q(ALMOX_A, "select sup_req_enviar($1)", [r2.d]);
    await q(ALMOX_A, "update sup_demandas set status = 'cancelada' where id = $1", [r2.d]);
    expect(await status(r2.d)).toBe("cancelada");
  });
});

describe("cotação → pedidos → recebimento", () => {
  let reqA: { d: string; itens: string[] };
  let reqB: { d: string; itens: string[] };
  let cot = "";
  let itCim = "";
  let itAre = "";
  const props: string[] = [];
  let ocs: { id: string; numero: number }[] = [];

  it("uma requisição dividida em duas cotações; não passa do pedido", async () => {
    reqA = await novaRequisicao(ALMOX_A, "Obra: cimento e areia", [
      ["Cimento CP-II", 100],
      ["Areia média", 10],
    ]);
    reqB = await novaRequisicao(ALMOX_A, "Obra: mais cimento", [["Cimento CP-II", 50]]);
    for (const r of [reqA, reqB]) {
      await q(ALMOX_A, "select sup_req_enviar($1)", [r.d]);
      await q(SUP_A, "select sup_req_receber($1, true)", [r.d]);
    }
    cot = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedidos (titulo) values ('Cimento e areia') returning id",
        ),
      )
    ).id;
    itCim = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, unidade, quantidade) values ($1, $2, 'Cimento CP-II', 'sc', 110) returning id",
          [cot, emp],
        ),
      )
    ).id;
    itAre = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, unidade, quantidade) values ($1, $2, 'Areia média', 'm³', 10) returning id",
          [cot, emp],
        ),
      )
    ).id;
    // cotação com duas requisições: 60 da A + 50 da B no mesmo item
    await q(
      SUP_A,
      "insert into sup_cotacao_item_origens (item_id, demanda_item_id, quantidade) values ($1, $2, 60), ($1, $3, 50), ($4, $5, 10)",
      [itCim, reqA.itens[0], reqB.itens[0], itAre, reqA.itens[1]],
    );
    expect(await status(reqA.d)).toBe("em_cotacao");
    // os outros 40 de cimento da A vão para outra cotação; mais que isso, não
    const cot2 = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedidos (titulo) values ('Resto do cimento') returning id",
        ),
      )
    ).id;
    const it2 = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, quantidade) values ($1, $2, 'Cimento', 41) returning id",
          [cot2, emp],
        ),
      )
    ).id;
    expect(
      await resultado(
        q(
          SUP_A,
          "insert into sup_cotacao_item_origens (item_id, demanda_item_id, quantidade) values ($1, $2, 41)",
          [it2, reqA.itens[0]],
        ),
      ),
    ).toBe("23514");
    await q(
      SUP_A,
      "insert into sup_cotacao_item_origens (item_id, demanda_item_id, quantidade) values ($1, $2, 40)",
      [it2, reqA.itens[0]],
    );
    const quant = await db.query<{ cotada: string }>(
      "select cotada::text from sup_req_quantidades($1) order by quantidade desc",
      [reqA.d],
    );
    expect(quant.rows.map((x) => Number(x.cotada))).toEqual([100, 10]);
    // cancelar a segunda cotação devolve os 40
    await q(
      SUP_A,
      "update sup_pedidos set status = 'cancelado', motivo_cancelamento = 'teste' where id = $1",
      [cot2],
    );
    const q2 = await db.query<{ cotada: string }>(
      "select cotada::text from sup_req_quantidades($1) order by quantidade desc",
      [reqA.d],
    );
    expect(q2.rows.map((x) => Number(x.cotada))).toEqual([60, 10]);
  });

  it("3 propostas, divide por item e gera dois pedidos de compra", async () => {
    await q(SUP_A, "update sup_pedidos set status = 'em_cotacao' where id = $1", [cot]);
    const precos: [number, number][] = [
      [30, 120],
      [28, 140],
      [32, 100],
    ];
    for (const [k, [cim, are]] of precos.entries()) {
      const f = (
        await asUser(db, SUP_A, (tx) =>
          um<{ id: string }>(
            tx,
            "insert into fornecedores (razao_social) values ($1) returning id",
            [`F${k}`],
          ),
        )
      ).id;
      const p = (
        await asUser(db, SUP_A, (tx) =>
          um<{ id: string }>(
            tx,
            "insert into sup_propostas (pedido_id, fornecedor_id, status, prazo_dias) values ($1, $2, 'recebida', 7) returning id",
            [cot, f],
          ),
        )
      ).id;
      props.push(p);
      await q(
        SUP_A,
        "insert into sup_proposta_precos (proposta_id, item_id, valor_unitario) values ($1, $2, $3), ($1, $4, $5)",
        [p, itCim, cim, itAre, are],
      );
    }
    const venc = JSON.stringify({ [itCim]: props[1], [itAre]: props[2] });
    await q(SUP_A, "select sup_enviar_equalizacao($1, 'por_item', $2::jsonb, 4080, null)", [
      cot,
      venc,
    ]);
    await q(SUP_A, "select sup_decidir_equalizacao($1, true, 'ok')", [cot]);
    // a obra não gera pedido
    expect(await resultado(q(ALMOX_A, "select sup_gerar_pedidos($1)", [cot]))).toBe("42501");
    const r = (
      await asUser(db, SUP_A, (tx) =>
        um<{ r: { ordens: { id: string; numero: number }[] } }>(
          tx,
          "select sup_gerar_pedidos($1) as r",
          [cot],
        ),
      )
    ).r;
    ocs = r.ordens;
    expect(ocs).toHaveLength(2);
    expect(await status(reqA.d)).toBe("em_pedido");
    expect(await status(reqB.d)).toBe("em_pedido");
    const oc = await um<{ status: string; prev: boolean }>(
      db,
      "select status, data_entrega_prevista is not null as prev from sup_ordens_compra where id = $1",
      [ocs[0]!.id],
    );
    expect(oc).toEqual({ status: "emitido", prev: true });
    // comprador muda a situação; a obra só vê
    await q(SUP_A, "select sup_pedido_status($1, 'enviado')", [ocs[0]!.id]);
    expect(
      await resultado(q(ALMOX_A, "select sup_pedido_status($1, 'confirmado')", [ocs[0]!.id])),
    ).toBe("42501");
    expect((await q(ALMOX_A, "select 1 from sup_ordens_compra")).rows).toHaveLength(2);
    expect((await q(INSP_FORA, "select 1 from sup_ordens_compra")).rows).toHaveLength(0);
    expect((await q(INSP_FORA, "select 1 from sup_oc_itens")).rows).toHaveLength(0);
    // suprimentos ajusta a entrega confirmada pelo fornecedor; a obra não
    await q(SUP_A, "select sup_pedido_editar($1, $2::jsonb)", [
      ocs[0]!.id,
      JSON.stringify({ data_entrega_prevista: "2027-01-15", local_entrega: "Portão 2" }),
    ]);
    expect(
      await um(
        db,
        "select data_entrega_prevista::text as d, local_entrega as l from sup_ordens_compra where id = $1",
        [ocs[0]!.id],
      ),
    ).toEqual({ d: "2027-01-15", l: "Portão 2" });
    expect(
      await resultado(
        q(ALMOX_A, "select sup_pedido_editar($1, $2::jsonb)", [
          ocs[0]!.id,
          JSON.stringify({ data_entrega_prevista: "2027-02-01" }),
        ]),
      ),
    ).toBe("42501");
  });

  it("recebimento parcial com divergência; entrada pelo custo do pedido; depois completa", async () => {
    const almox = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(tx, "select est_preparar($1) as id", [emp]),
      )
    ).id;
    const cim = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into est_itens (nome, unidade) values ('Cimento CP-II', 'sc') returning id",
        ),
      )
    ).id;
    const ocCim = (
      await um<{ id: string }>(
        db,
        "select o.id from sup_ordens_compra o join sup_oc_itens i on i.oc_id = o.id where i.descricao like 'Cimento%'",
      )
    ).id;
    const itOc = (
      await um<{ id: string }>(db, "select id from sup_oc_itens where oc_id = $1", [ocCim])
    ).id;
    expect(
      await resultado(
        q(INSP_FORA, "select est_receber_pedido($1, $2, '[]'::jsonb)", [ocCim, almox]),
      ),
    ).not.toBe("ok");
    const r = (
      await asUser(db, ALMOX_A, (tx) =>
        um<{ r: { divergencias: number; status: string } }>(
          tx,
          "select est_receber_pedido($1, $2, $3::jsonb, 'NF 99') as r",
          [
            ocCim,
            almox,
            JSON.stringify([
              {
                oc_item_id: itOc,
                quantidade: 100,
                item_id: cim,
                divergencia: "falta",
                quantidade_divergencia: 10,
                observacao: "faltaram 10 sacos",
              },
            ]),
          ],
        ),
      )
    ).r;
    expect(r).toMatchObject({ divergencias: 1, status: "entregue_parcial" });
    const s = await um<{ quantidade: string; custo_medio: string }>(
      db,
      "select quantidade, custo_medio from est_saldos where item_id = $1",
      [cim],
    );
    expect(s).toEqual({ quantidade: "100.0000", custo_medio: "28.0000" });
    // A pediu 60, B 50: 100 recebidos rateados (54,5 e 45,5) → parcial nas duas
    expect(await status(reqA.d)).toBe("entregue_parcial");
    expect(await status(reqB.d)).toBe("entregue_parcial");
    await asUser(db, ALMOX_A, (tx) =>
      tx.query("select est_receber_pedido($1, $2, $3::jsonb)", [
        ocCim,
        almox,
        JSON.stringify([{ oc_item_id: itOc, quantidade: 10, item_id: cim }]),
      ]),
    );
    expect(
      (
        await um<{ status: string }>(db, "select status from sup_ordens_compra where id = $1", [
          ocCim,
        ])
      ).status,
    ).toBe("entregue");
    expect(await status(reqB.d)).toBe("entregue");
    expect(await status(reqA.d)).toBe("entregue_parcial"); // a areia ainda não chegou
  });

  it("pedido avulso: com justificativa e abaixo do limite", async () => {
    const f = (
      await um<{ id: string }>(db, "select id from fornecedores where razao_social = 'F0'")
    ).id;
    const base = {
      fornecedor_id: f,
      empreendimento_id: emp,
      itens: [{ descricao: "Disco de corte", unidade: "un", quantidade: 10, valor_unitario: 15 }],
    };
    expect(
      await resultado(
        q(SUP_A, "select sup_pedido_avulso($1::jsonb)", [
          JSON.stringify({ ...base, justificativa: "" }),
        ]),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(SUP_A, "select sup_pedido_avulso($1::jsonb)", [
          JSON.stringify({
            ...base,
            justificativa: "Serra parada na obra",
            itens: [{ ...base.itens[0], valor_unitario: 1500 }],
          }),
        ]),
      ),
    ).toBe("23514");
    const r = (
      await asUser(db, SUP_A, (tx) =>
        um<{ r: { numero: number } }>(tx, "select sup_pedido_avulso($1::jsonb) as r", [
          JSON.stringify({ ...base, justificativa: "Serra parada na obra" }),
        ]),
      )
    ).r;
    expect(r.numero).toBe(ocs.length + 1);
  });
});

describe("migração de demanda antiga", () => {
  it("demanda com fornecedor e OC vira requisição + cotação + pedido, sem perder comentários", async () => {
    const velho = await createSupabaseDb({ ate: "20261220000100" });
    const db0 = db;
    db = velho;
    try {
      emp = await prepararUsuarios(velho);
      await asUser(velho, SUP_A, (tx) => tx.query("select sup_preparar()"));
      const l = await um<{ id: string; quadro_id: string }>(
        velho,
        "select id, quadro_id from sup_listas where etapa = 'transito' and empresa_id = $1",
        [EMPRESA_A],
      );
      const d = (
        await asUser(velho, ALMOX_A, (tx) =>
          um<{ id: string }>(
            tx,
            "insert into sup_demandas (empreendimento_id, quadro_id, lista_id, titulo) values ($1, $2, $3, 'Aço') returning id",
            [emp, l.quadro_id, l.id],
          ),
        )
      ).id;
      await asUser(velho, ALMOX_A, (tx) =>
        tx.query(
          "insert into sup_demanda_itens (demanda_id, descricao, unidade, quantidade, quantidade_entregue) values ($1, 'Aço CA-50', 'kg', 1000, 400)",
          [d],
        ),
      );
      await asUser(velho, ALMOX_A, (tx) =>
        tx.query(
          "insert into sup_comentarios (demanda_id, autor_id, texto) values ($1, $2, 'urgente')",
          [d, ALMOX_A],
        ),
      );
      await velho.query(
        "update sup_demandas set fornecedor = 'Gerdau', numero_pedido = '4512', valor_comprado = 6000 where id = $1",
        [d],
      );
      await aplicarMigrations(velho, { desde: "20261220000100" });
      const r = await um<{ status: string; origem: string }>(
        velho,
        "select status, origem from sup_demandas where id = $1",
        [d],
      );
      expect(r).toEqual({ status: "entregue_parcial", origem: "migracao" });
      const oc = await um<{
        status: string;
        valor: string;
        forn: string;
        rec: string;
        unit: string;
      }>(
        velho,
        `select o.status, o.valor_total::text as valor, f.razao_social as forn, i.quantidade_recebida::text as rec, i.valor_unitario::text as unit
           from sup_ordens_compra o join fornecedores f on f.id = o.fornecedor_id join sup_oc_itens i on i.oc_id = o.id`,
      );
      expect(oc).toEqual({
        status: "em_transito",
        valor: "6000.00",
        forn: "Gerdau",
        rec: "400.0000",
        unit: "6.0000",
      });
      expect(
        (await velho.query("select 1 from sup_comentarios where demanda_id = $1", [d])).rows,
      ).toHaveLength(1);
      expect(
        (await velho.query("select 1 from sup_pedidos where status = 'emitido'")).rows,
      ).toHaveLength(1);
    } finally {
      db = db0;
    }
  }, 120_000);
});
