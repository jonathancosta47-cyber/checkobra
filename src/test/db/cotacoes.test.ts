// @vitest-environment node
// Cotação e Equalização: CPF/CNPJ, empreiteiro vira fornecedor, RLS de preços por obra/papel,
// regra dos 3 fornecedores (e a exceção com admin), alçadas, link do fornecedor (lê e grava só a
// própria proposta, expira e é revogado) e emissão da OC (material) e do contrato (mão de obra).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333"; // solicitante, membro da obra
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
const SUP_A = "55555555-5555-4555-8555-555555555555";
const INSP_FORA = "66666666-6666-4666-8666-666666666666"; // sem acesso à obra
const ADMIN_A = "88888888-8888-4888-8888-888888888888";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";
const q = <T = Record<string, unknown>>(u: string | null, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));

let db: PGlite;
let emp = "";
let pedido = "";
let itemMat = "";
let itemMo = "";
let orcItem = "";
const forn: string[] = [];
const prop: string[] = [];
let token = "";
let demandaId = "";

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${ADMIN_B}', 'admin@b', now()),
      ('${SUP_A}', 'sup@a', now()), ('${INSP_FORA}', 'fora@a', now()), ('${ADMIN_A}', 'adm@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'),
      ('${SUP_A}', '${EMPRESA_A}', 'Compras A', 'suprimentos'), ('${INSP_FORA}', '${EMPRESA_A}', 'Fora', 'inspetor'),
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa');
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
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
  await asUser(db, SUP_A, (tx) => tx.query("select sup_preparar()"));
  // orçamento aprovado com um item de mão de obra (para o contrato)
  const orc = (
    await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into orcamentos (empreendimento_id, nome) values ($1, 'Executivo') returning id",
        [emp],
      ),
    )
  ).id;
  orcItem = (
    await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into orcamento_itens (orcamento_id, descricao, unidade, quantidade, custo_unitario) values ($1, 'Assentamento de piso', 'm²', 500, 30) returning id",
        [orc],
      ),
    )
  ).id;
  await asUser(db, ENG_A, (tx) =>
    tx.query("update orcamentos set status = 'aprovado' where id = $1", [orc]),
  );
}, 60_000);

describe("cadastro de fornecedores", () => {
  it("valida os dígitos de CPF e CNPJ", async () => {
    const v = await um<Record<string, boolean>>(
      db,
      "select documento_valido('11222333000181') a, documento_valido('11222333000182') b, documento_valido('52998224725') c, documento_valido('11111111111') d",
    );
    expect(v).toEqual({ a: true, b: false, c: true, d: false });
    expect(
      await resultado(
        q(
          SUP_A,
          "insert into fornecedores (razao_social, documento) values ('X', '11222333000182')",
        ),
      ),
    ).toBe("23514");
  });

  it("empreiteiro novo vira fornecedor de mão de obra (sem duplicar pelo CNPJ)", async () => {
    await q(
      SUP_A,
      "insert into fornecedores (razao_social, documento, tipo) values ('Pisos SA', '11222333000181', 'material')",
    );
    await q(
      ENG_A,
      "insert into empreiteiros (nome, cnpj) values ('Pisos SA Empreiteira', '11222333000181')",
    );
    const f = await db.query<{ tipo: string; ligado: boolean }>(
      "select tipo, empreiteiro_id is not null as ligado from fornecedores where documento = '11222333000181'",
    );
    expect(f.rows).toEqual([{ tipo: "ambos", ligado: true }]);
    await q(ENG_A, "insert into empreiteiros (nome) values ('Gesseiro João')");
    expect(
      (
        await db.query(
          "select 1 from fornecedores where razao_social = 'Gesseiro João' and tipo = 'mao_de_obra'",
        )
      ).rows,
    ).toHaveLength(1);
  });
});

describe("pedido, propostas e regra dos 3", () => {
  it("monta o pedido a partir da requisição e convida 3 fornecedores", async () => {
    const lista = await um<{ id: string; quadro_id: string }>(
      db,
      "select id, quadro_id from sup_listas where etapa = 'nova' and empresa_id = $1",
      [EMPRESA_A],
    );
    demandaId = (
      await asUser(db, INSP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_demandas (empreendimento_id, quadro_id, lista_id, titulo) values ($1, $2, $3, 'Piso 3º pav') returning id",
          [emp, lista.quadro_id, lista.id],
        ),
      )
    ).id;
    const di = (
      await asUser(db, INSP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_demanda_itens (demanda_id, descricao, unidade, quantidade) values ($1, 'Porcelanato 60x60', 'm²', 100) returning id",
          [demandaId],
        ),
      )
    ).id;
    // só suprimentos/admin criam pedidos
    expect(await resultado(q(ENG_A, "insert into sup_pedidos (titulo) values ('x')"))).toBe(
      "42501",
    );
    pedido = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedidos (titulo, tipo) values ('Piso', 'material_e_mao_de_obra') returning id",
        ),
      )
    ).id;
    await q(SUP_A, "insert into sup_pedido_requisicoes (pedido_id, demanda_id) values ($1, $2)", [
      pedido,
      demandaId,
    ]);
    itemMat = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, unidade, quantidade, preco_referencia, origens) values ($1, $2, 'Porcelanato 60x60', 'm²', 100, 80, array[$3::uuid]) returning id",
          [pedido, emp, di],
        ),
      )
    ).id;
    await q(
      SUP_A,
      "insert into sup_cotacao_item_origens (item_id, demanda_item_id, quantidade) values ($1, $2, 100)",
      [itemMat, di],
    );
    expect(
      (
        await um<{ status: string }>(db, "select status from sup_demandas where id = $1", [
          demandaId,
        ])
      ).status,
    ).toBe("em_cotacao");
    itemMo = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, tipo_linha, descricao, unidade, quantidade, orcamento_item_id) values ($1, $2, 'mao_de_obra', 'Assentamento', 'm²', 100, $3) returning id",
          [pedido, emp, orcItem],
        ),
      )
    ).id;
    for (const nome of ["Casa do Piso", "Cerâmica Sul", "Revest Norte"]) {
      const f = (
        await asUser(db, SUP_A, (tx) =>
          um<{ id: string }>(
            tx,
            "insert into fornecedores (razao_social, tipo) values ($1, 'ambos') returning id",
            [nome],
          ),
        )
      ).id;
      forn.push(f);
      prop.push(
        (
          await asUser(db, SUP_A, (tx) =>
            um<{ id: string }>(
              tx,
              "insert into sup_propostas (pedido_id, fornecedor_id) values ($1, $2) returning id",
              [pedido, f],
            ),
          )
        ).id,
      );
    }
    await q(SUP_A, "update sup_pedidos set status = 'em_cotacao' where id = $1", [pedido]);
    // duas propostas lançadas pelo comprador
    for (const [k, mat, mo] of [
      [0, 75, 30],
      [1, 70, 28],
    ] as const) {
      await q(
        SUP_A,
        "insert into sup_proposta_precos (proposta_id, item_id, valor_unitario) values ($1, $2, $3), ($1, $4, $5)",
        [prop[k], itemMat, mat, itemMo, mo],
      );
      await q(SUP_A, "update sup_propostas set status = 'recebida' where id = $1", [prop[k]]);
    }
  });

  it("preços: o solicitante vê só a situação; quem não vê a obra e outra empresa não veem nada", async () => {
    expect(
      (await q(INSP_A, "select status from sup_pedidos where id = $1", [pedido])).rows,
    ).toHaveLength(1);
    expect((await q(INSP_A, "select 1 from sup_pedido_itens")).rows).toHaveLength(0);
    expect((await q(INSP_A, "select 1 from sup_proposta_precos")).rows).toHaveLength(0);
    expect((await q(INSP_FORA, "select 1 from sup_pedidos")).rows).toHaveLength(0);
    expect((await q(INSP_FORA, "select 1 from sup_proposta_precos")).rows).toHaveLength(0);
    expect((await q(ADMIN_B, "select 1 from sup_proposta_precos")).rows).toHaveLength(0);
    expect((await q(ENG_A, "select 1 from sup_proposta_precos")).rows).toHaveLength(4);
    // engenheiro vê mas não altera
    expect(
      (await q(ENG_A, "update sup_proposta_precos set valor_unitario = 1 returning id")).rows,
    ).toHaveLength(0);
  });

  it("com 2 propostas não conclui; exceção exige justificativa", async () => {
    const venc = JSON.stringify({ [itemMat]: prop[1], [itemMo]: prop[1] });
    expect(
      await resultado(
        q(SUP_A, "select sup_enviar_equalizacao($1, 'global', $2::jsonb, 9800, 8000)", [
          pedido,
          venc,
        ]),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          SUP_A,
          "select sup_enviar_equalizacao($1, 'global', $2::jsonb, 9800, 8000, '', 'urgencia', 'curta')",
          [pedido, venc],
        ),
      ),
    ).toBe("23514");
  });
});

describe("link do fornecedor", () => {
  it("lê e grava só a própria proposta; não vê preço de referência", async () => {
    token = (
      await asUser(db, SUP_A, (tx) =>
        um<{ t: string }>(tx, "select sup_criar_link($1) as t", [prop[2]]),
      )
    ).t;
    expect(token.length).toBeGreaterThanOrEqual(48);
    const r = (
      await asUser(db, null, (tx) =>
        um<{ r: Record<string, unknown> }>(tx, "select sup_link_ler($1) as r", [token]),
      )
    ).r;
    expect(r["fornecedor"]).toBe("Revest Norte");
    expect(JSON.stringify(r)).not.toContain("preco_referencia");
    // anônimo não lê tabelas
    expect(await resultado(q(null, "select * from sup_proposta_precos"))).toBe("42501");
    // item de outro pedido é recusado
    const outro = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(tx, "insert into sup_pedidos (titulo) values ('Outro') returning id"),
      )
    ).id;
    const itemOutro = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, quantidade) values ($1, $2, 'X', 1) returning id",
          [outro, emp],
        ),
      )
    ).id;
    expect(
      await resultado(
        q(null, "select sup_link_salvar($1, $2::jsonb)", [
          token,
          JSON.stringify({ precos: [{ item_id: itemOutro, valor_unitario: 1 }] }),
        ]),
      ),
    ).toBe("22023");
    // grava: não cotou a mão de obra, frete FOB
    await q(null, "select sup_link_salvar($1, $2::jsonb)", [
      token,
      JSON.stringify({
        frete_tipo: "FOB",
        frete_valor: 300,
        prazo_dias: 10,
        precos: [
          { item_id: itemMat, valor_unitario: 72 },
          { item_id: itemMo, nao_cotou: true },
        ],
      }),
    ]);
    const p = await um<{ status: string; lancado_por: string; frete_tipo: string }>(
      db,
      "select status, lancado_por, frete_tipo from sup_propostas where id = $1",
      [prop[2]],
    );
    expect(p).toEqual({ status: "recebida", lancado_por: "fornecedor", frete_tipo: "FOB" });
  });

  it("revogado ou vencido não abre", async () => {
    await q(SUP_A, "select sup_revogar_link($1)", [prop[2]]);
    const r = (
      await asUser(db, null, (tx) =>
        um<{ r: { erro?: string } }>(tx, "select sup_link_ler($1) as r", [token]),
      )
    ).r;
    expect(r.erro).toMatch(/inválido|vencido/);
    const t2 = (
      await asUser(db, SUP_A, (tx) =>
        um<{ t: string }>(tx, "select sup_criar_link($1) as t", [prop[2]]),
      )
    ).t;
    await db.query(
      "update sup_cotacao_links set expira_em = now() - interval '1 minute' where token = $1",
      [t2],
    );
    expect(await resultado(q(null, "select sup_link_salvar($1, '{}'::jsonb)", [t2]))).toBe("42501");
    // engenheiro não gera link
    expect(await resultado(q(ENG_A, "select sup_criar_link($1)", [prop[2]]))).toBe("42501");
  });
});

describe("equalização, aprovação e emissão", () => {
  it("com 3 propostas conclui; a alçada define quem aprova", async () => {
    // vencedor do material: Cerâmica Sul (70); mão de obra: Cerâmica Sul (28) → 9.800
    const venc = JSON.stringify({ [itemMat]: prop[1], [itemMo]: prop[1] });
    // vencedor que não cotou o item é recusado
    expect(
      await resultado(
        q(SUP_A, "select sup_enviar_equalizacao($1, 'global', $2::jsonb, 9800, 11000)", [
          pedido,
          JSON.stringify({ [itemMat]: prop[1], [itemMo]: prop[2] }),
        ]),
      ),
    ).toBe("23514");
    // a tela não engana a alçada com um total menor
    const nivel = (
      await asUser(db, SUP_A, (tx) =>
        um<{ n: string }>(
          tx,
          "select sup_enviar_equalizacao($1, 'global', $2::jsonb, 100, 11000) as n",
          [pedido, venc],
        ),
      )
    ).n;
    expect(nivel).toBe("engenheiro");
    expect(await resultado(q(SUP_A, "select sup_decidir_equalizacao($1, true)", [pedido]))).toBe(
      "42501",
    );
    expect(await resultado(q(INSP_A, "select sup_decidir_equalizacao($1, true)", [pedido]))).toBe(
      "42501",
    );
    expect(
      await resultado(q(ENG_A, "select sup_decidir_equalizacao($1, false, '')", [pedido])),
    ).toBe("22023");
    await q(ENG_A, "select sup_decidir_equalizacao($1, true, 'ok')", [pedido]);
    expect(
      (await um<{ status: string }>(db, "select status from sup_pedidos where id = $1", [pedido]))
        .status,
    ).toBe("aprovado");
  });

  it("emite a OC do material (demanda em Pedido emitido) e o contrato da mão de obra", async () => {
    expect(await resultado(q(ENG_A, "select sup_gerar_pedidos($1)", [pedido]))).toBe("42501");
    const r = (
      await asUser(db, SUP_A, (tx) =>
        um<{ r: { ordens: unknown[]; contratos: { numero: string }[] } }>(
          tx,
          "select sup_gerar_pedidos($1) as r",
          [pedido],
        ),
      )
    ).r;
    expect(r.ordens).toHaveLength(1);
    expect(r.contratos.map((c) => c.numero)).toEqual(["CT-001"]);
    const d = await um<{ etapa: string; numero_pedido: string; valor_comprado: string }>(
      db,
      "select l.etapa, d.numero_pedido, d.valor_comprado from sup_demandas d join sup_listas l on l.id = d.lista_id where d.id = $1",
      [demandaId],
    );
    expect(d).toEqual({ etapa: "pedido", numero_pedido: "OC-0001", valor_comprado: "7000.00" });
    const ct = await um<{ status: string; qtd: string; preco: string; empreiteiro: string }>(
      db,
      `select c.status, i.quantidade::text as qtd, i.preco_unitario::text as preco, e.nome as empreiteiro
         from contratos c join contrato_itens i on i.contrato_id = c.id join empreiteiros e on e.id = c.empreiteiro_id
        where c.sup_pedido_id = $1`,
      [pedido],
    );
    expect(ct).toEqual({
      status: "rascunho",
      qtd: "100.0000000",
      preco: "28.00",
      empreiteiro: "Cerâmica Sul",
    });
    // o fornecedor virou empreiteiro sem duplicar o fornecedor
    expect(
      (await db.query("select 1 from fornecedores where razao_social = 'Cerâmica Sul'")).rows,
    ).toHaveLength(1);
    const hist = await db.query<{ evento: string }>(
      "select evento from sup_pedido_historico where pedido_id = $1 order by em",
      [pedido],
    );
    expect(hist.rows.map((h) => h.evento)).toEqual(
      expect.arrayContaining([
        "Pedido criado",
        "Fornecedor convidado",
        "Proposta recebida",
        "Aprovado",
        "Pedido de compra gerado",
        "Contrato gerado",
      ]),
    );
  });

  it("exceção aos 3 fornecedores: só o admin aprova", async () => {
    const p2 = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedidos (titulo, status) values ('Elevador', 'em_cotacao') returning id",
        ),
      )
    ).id;
    const it2 = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_pedido_itens (pedido_id, empreendimento_id, descricao, quantidade) values ($1, $2, 'Elevador', 1) returning id",
          [p2, emp],
        ),
      )
    ).id;
    const pp = (
      await asUser(db, SUP_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sup_propostas (pedido_id, fornecedor_id, status) values ($1, $2, 'recebida') returning id",
          [p2, forn[0]],
        ),
      )
    ).id;
    await q(
      SUP_A,
      "insert into sup_proposta_precos (proposta_id, item_id, valor_unitario) values ($1, $2, 3000)",
      [pp, it2],
    );
    const nivel = (
      await asUser(db, SUP_A, (tx) =>
        um<{ n: string }>(
          tx,
          "select sup_enviar_equalizacao($1, 'global', $2::jsonb, 3000, null, '', 'exclusivo', 'Único fabricante homologado do modelo') as n",
          [p2, JSON.stringify({ [it2]: pp })],
        ),
      )
    ).n;
    expect(nivel).toBe("admin");
    expect(await resultado(q(ENG_A, "select sup_decidir_equalizacao($1, true)", [p2]))).toBe(
      "42501",
    );
    await q(ADMIN_A, "select sup_decidir_equalizacao($1, true, 'exclusivo confirmado')", [p2]);
  });
});
