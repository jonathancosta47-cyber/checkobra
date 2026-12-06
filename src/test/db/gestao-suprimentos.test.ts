// @vitest-environment node
// Gestão de Suprimentos: preparo do módulo (config, lead times, quadro e listas), RLS por papel
// (obra × suprimentos), regras das etapas (pedido, entrega, conclusão), histórico, cotação escolhida,
// restrição automática no Last Planner e bucket "suprimentos".
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
const SUP_A = "55555555-5555-4555-8555-555555555555";
const INSP_FORA = "66666666-6666-4666-8666-666666666666"; // inspetor sem acesso ao empreendimento

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let quadro = "";
const lista: Record<string, string> = {};

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${ADMIN_B}', 'admin@b', now()),
      ('${SUP_A}', 'sup@a', now()), ('${INSP_FORA}', 'fora@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'),
      ('${SUP_A}', '${EMPRESA_A}', 'Compras A', 'suprimentos'), ('${INSP_FORA}', '${EMPRESA_A}', 'Fora', 'inspetor');
  `);
  const b = (
    await db.query<{ id: string }>("select id from empresas where id <> $1 limit 1", [EMPRESA_A])
  ).rows[0]!.id;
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
}, 60_000);

const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const novaDemanda = (u: string, extra: Record<string, unknown> = {}) => {
  const campos = { titulo: "Aço CA-50", lista_id: lista["nova"], ...extra };
  const cols = Object.keys(campos);
  return asUser(db, u, (tx) =>
    um<{ id: string; numero: number; data_pedido: string | null }>(
      tx,
      `insert into sup_demandas (empreendimento_id, quadro_id, ${cols.join(", ")})
       values ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(", ")}) returning id, numero, data_pedido`,
      [emp, quadro, ...Object.values(campos)],
    ),
  );
};

describe("preparo do módulo", () => {
  it("cria configuração, 9 lead times, o quadro e as 7 listas uma vez só", async () => {
    quadro = (
      await asUser(db, INSP_A, (tx) => um<{ id: string }>(tx, "select sup_preparar() as id"))
    ).id;
    const de2 = (
      await asUser(db, SUP_A, (tx) => um<{ id: string }>(tx, "select sup_preparar() as id"))
    ).id;
    expect(de2).toBe(quadro);
    const ls = await db.query<{ id: string; nome: string; etapa: string; conclusao: boolean }>(
      "select id, nome, etapa, conclusao from sup_listas where quadro_id = $1 order by ordem",
      [quadro],
    );
    expect(ls.rows.map((l) => l.nome)).toEqual([
      "Nova demanda",
      "Em cotação",
      "Aguardando aprovação",
      "Pedido emitido",
      "Em trânsito",
      "Entregue",
      "Cancelada",
    ]);
    expect(ls.rows.filter((l) => l.conclusao).map((l) => l.etapa)).toEqual(["entregue"]);
    for (const l of ls.rows) lista[l.etapa] = l.id;
    const lt = await um<{ n: number; aco: number }>(
      db,
      "select count(*)::int as n, max(total) filter (where categoria = 'Aço') as aco from sup_lead_times where empresa_id = $1",
      [EMPRESA_A],
    );
    expect(lt).toEqual({ n: 9, aco: 15 });
  });

  it("lead times: suprimentos altera; obra não; outra empresa não vê", async () => {
    const r = await q(INSP_A, "update sup_lead_times set prazo_entrega = 1 returning id");
    expect(r.rows).toHaveLength(0);
    const s = await q(
      SUP_A,
      "update sup_lead_times set prazo_entrega = 12 where categoria = 'Aço' returning total",
    );
    expect(s.rows).toEqual([{ total: 17 }]);
    expect((await q(ADMIN_B, "select 1 from sup_lead_times")).rows).toHaveLength(0);
  });
});

describe("demandas", () => {
  it("obra cria (número sequencial); quem não vê o empreendimento não cria", async () => {
    const a = await novaDemanda(INSP_A);
    const b = await novaDemanda(ENG_A, { titulo: "Concreto" });
    expect(b.numero).toBe(a.numero + 1);
    expect(await resultado(novaDemanda(INSP_FORA))).toBe("42501");
    expect((await q(INSP_FORA, "select 1 from sup_demandas")).rows).toHaveLength(0);
    expect((await q(SUP_A, "select 1 from sup_demandas")).rows).toHaveLength(2);
    expect((await q(ADMIN_B, "select 1 from sup_demandas")).rows).toHaveLength(0);
  });

  it("obra não move nem emite pedido; suprimentos move e as datas acompanham a etapa", async () => {
    const d = await novaDemanda(INSP_A, { titulo: "Esquadrias" });
    expect(
      await resultado(
        q(INSP_A, "update sup_demandas set lista_id = $2 where id = $1", [d.id, lista["pedido"]]),
      ),
    ).toBe("42501");
    // a obra ainda edita a descrição da própria demanda
    const ed = await q(
      INSP_A,
      "update sup_demandas set descricao = 'x' where id = $1 returning id",
      [d.id],
    );
    expect(ed.rows).toHaveLength(1);
    const p = await q<{ data_pedido: string | null; concluido_em: string | null }>(
      SUP_A,
      "update sup_demandas set lista_id = $2 where id = $1 returning data_pedido, concluido_em",
      [d.id, lista["pedido"]],
    );
    expect(p.rows[0]!.data_pedido).not.toBeNull();
    expect(p.rows[0]!.concluido_em).toBeNull();
    const e = await q<{ data_entrega_real: string | null; concluido_em: string | null }>(
      SUP_A,
      "update sup_demandas set lista_id = $2 where id = $1 returning data_entrega_real, concluido_em",
      [d.id, lista["entregue"]],
    );
    expect(e.rows[0]!.data_entrega_real).not.toBeNull();
    expect(e.rows[0]!.concluido_em).not.toBeNull();
    const volta = await q<{ data_entrega_real: string | null; concluido_em: string | null }>(
      SUP_A,
      "update sup_demandas set lista_id = $2 where id = $1 returning data_entrega_real, concluido_em",
      [d.id, lista["transito"]],
    );
    expect(volta.rows[0]).toEqual({ data_entrega_real: null, concluido_em: null });
    const h = await q(SUP_A, "select de_nome, para_nome from sup_historico where demanda_id = $1", [
      d.id,
    ]);
    expect(h.rows).toHaveLength(4);
    expect(
      (await q(INSP_A, "delete from sup_demandas where id = $1 returning id", [d.id])).rows,
    ).toHaveLength(0);
  });

  it("itens: obra adiciona na sua demanda; cotação só suprimentos; escolher leva à demanda", async () => {
    const d = await novaDemanda(INSP_A, { titulo: "Cerâmica" });
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into sup_demanda_itens (demanda_id, descricao, unidade, quantidade) values ($1, 'Porcelanato', 'm2', 120)",
          [d.id],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(INSP_A, "insert into sup_cotacoes (demanda_id, fornecedor, valor) values ($1, 'X', 10)", [
          d.id,
        ]),
      ),
    ).toBe("42501");
    const c1 = (
      await q<{ id: string }>(
        SUP_A,
        "insert into sup_cotacoes (demanda_id, fornecedor, valor, escolhida) values ($1, 'Loja A', 9000, true) returning id",
        [d.id],
      )
    ).rows[0]!;
    await q(
      SUP_A,
      "insert into sup_cotacoes (demanda_id, fornecedor, valor, escolhida) values ($1, 'Loja B', 8500, true)",
      [d.id],
    );
    const a = await um<{ escolhida: boolean }>(
      db,
      "select escolhida from sup_cotacoes where id = $1",
      [c1.id],
    );
    expect(a.escolhida).toBe(false);
    const dm = await um<{ fornecedor: string; valor_comprado: string }>(
      db,
      "select fornecedor, valor_comprado::text from sup_demandas where id = $1",
      [d.id],
    );
    expect(dm).toEqual({ fornecedor: "Loja B", valor_comprado: "8500.00" });
    expect(
      (await q(INSP_A, "select 1 from sup_cotacoes where demanda_id = $1", [d.id])).rows,
    ).toHaveLength(2);
    expect(
      await resultado(
        q(INSP_A, "insert into sup_envios_email (empresa_id, status) values ($1, 'enviado')", [
          EMPRESA_A,
        ]),
      ),
    ).toBe("42501");
  });
});

describe("restrição automática no Last Planner", () => {
  it("pedido atrasado abre restrição Material; entregue conclui", async () => {
    const tarefa = (
      await q<{ id: string }>(
        ENG_A,
        "insert into lp_tarefas (empreendimento_id, nome, inicio, termino) values ($1, 'Alvenaria 3º pav', current_date, current_date + 5) returning id",
        [emp],
      )
    ).rows[0]!;
    const d = await novaDemanda(INSP_A, {
      titulo: "Blocos",
      tarefa_id: tarefa.id,
      data_limite_pedido: "2020-01-01",
    });
    const n = await asUser(db, INSP_A, (tx) =>
      um<{ n: number }>(tx, "select sup_sincronizar_restricoes() as n"),
    );
    expect(n.n).toBe(1);
    const r = await um<{ tipo: string; descricao: string; concluida_em: string | null }>(
      db,
      "select tipo, descricao, concluida_em from lp_restricoes where sup_demanda_id = $1",
      [d.id],
    );
    expect(r.tipo).toBe("material");
    expect(r.descricao).toMatch(/SUP-\d{4}: Blocos \(pedido atrasado\)/);
    expect(r.concluida_em).toBeNull();
    await q(SUP_A, "update sup_demandas set lista_id = $2 where id = $1", [
      d.id,
      lista["entregue"],
    ]);
    await asUser(db, SUP_A, (tx) => tx.query("select sup_sincronizar_restricoes()"));
    const r2 = await um<{ concluida_em: string | null }>(
      db,
      "select concluida_em from lp_restricoes where sup_demanda_id = $1",
      [d.id],
    );
    expect(r2.concluida_em).not.toBeNull();
    expect(
      await resultado(q(INSP_A, "select sup_sincronizar_restricoes_empresa($1)", [EMPRESA_A])),
    ).toBe("42501");
  });
});

describe("arquivos e empreendimentos", () => {
  it("comprador vê os empreendimentos; bucket por obra", async () => {
    expect((await q(SUP_A, "select 1 from empreendimentos")).rows.length).toBeGreaterThan(0);
    expect((await q(INSP_FORA, "select 1 from empreendimentos")).rows).toHaveLength(0);
    const ins = (u: string, nome: string) =>
      q(u, "insert into storage.objects (bucket_id, name) values ('suprimentos', $1)", [nome]);
    expect(await resultado(ins(SUP_A, `${EMPRESA_A}/${emp}/d/nf.pdf`))).toBe("ok");
    expect(await resultado(ins(INSP_A, `${EMPRESA_A}/${emp}/d/foto.jpg`))).toBe("ok");
    expect(await resultado(ins(INSP_FORA, `${EMPRESA_A}/${emp}/d/x.jpg`))).toBe("42501");
    expect(await resultado(ins(ADMIN_B, `${EMPRESA_A}/${emp}/d/y.jpg`))).toBe("42501");
  });
});
