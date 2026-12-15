// @vitest-environment node
// Gestão de Pessoas no banco: marcação inviolável (ninguém altera nem apaga, nem o dono do banco),
// NSR sem repetição, hash encadeado igual ao do app, cerca e justificativa, offline, termo de
// ciência, sigilo entre trabalhadores, totem (próprio marca ponto; terceiro apto entra, inapto é
// barrado pelo SST), tratamento sem alterar a marcação e fechamento com ciência.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";
import { sha256Hex, textoHash } from "@/lib/ponto";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const RH = "31111111-1111-4111-8111-111111111111";
const TRAB = "32222222-2222-4222-8222-222222222222";
const TRAB2 = "33333333-3333-4333-8333-333333333333";
const PORT = "34444444-4444-4444-8444-444444444444";
const ENG = "35555555-5555-4555-8555-555555555555";

let db: PGlite;
let emp = "";
let cno = "";
let totem = "";
const p = { trab: "", trab2: "", terceiroApto: "", terceiroInapto: "" };
const um = async <T>(tx: Transaction | PGlite, sql: string, a: unknown[] = []) =>
  (await tx.query<T>(sql, a)).rows[0]!;
const q = <T = Record<string, unknown>>(u: string, sql: string, a: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, a));
const erro = async (x: Promise<unknown>) => (await pgErrorCode(x)) ?? "ok";
const marcar = (u: string, corpo: Record<string, unknown>) =>
  asUser(db, u, (tx) =>
    um<{ r: Record<string, unknown> }>(tx, "select gp_marcar($1::jsonb) as r", [
      JSON.stringify(corpo),
    ]),
  ).then((x) => x.r);
const DENTRO = { lat: -23.55052, lng: -46.633308, precisao: 10 };
const FORA = { lat: -23.56, lng: -46.64, precisao: 10 };

async function pessoa(
  nome: string,
  vinculo: string,
  perfil: string | null,
  docs: [string, string | null][] = [],
) {
  const id = (
    await um<{ id: string }>(
      db,
      "insert into sst_trabalhadores (empresa_id, nome, funcao) values ($1, $2, 'Servente') returning id",
      [EMPRESA_A, nome],
    )
  ).id;
  await db.query(
    "insert into sst_trabalhador_obras (empresa_id, trabalhador_id, empreendimento_id) values ($1, $2, $3)",
    [EMPRESA_A, id, emp],
  );
  await db.query(
    "insert into gp_pessoas (empresa_id, trabalhador_id, vinculo, matricula, perfil_id, pin_hash) values ($1, $2, $3, $4, $5, $6)",
    [
      EMPRESA_A,
      id,
      vinculo,
      vinculo === "proprio" ? nome : null,
      perfil,
      vinculo === "proprio" ? await sha256Hex(id + "1234") : null,
    ],
  );
  for (const [tipo, validade] of docs)
    await db.query(
      "insert into sst_docs_trabalhador (empresa_id, trabalhador_id, tipo, emissao, validade) values ($1, $2, $3, '2025-01-10', $4)",
      [EMPRESA_A, id, tipo, validade],
    );
  return id;
}

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${RH}', 'rh@a'), ('${TRAB}', 't@a'), ('${TRAB2}', 't2@a'), ('${PORT}', 'p@a'), ('${ENG}', 'e@a');
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${RH}', '${EMPRESA_A}', 'RH', 'rh'), ('${TRAB}', '${EMPRESA_A}', 'Ana', 'trabalhador'),
      ('${TRAB2}', '${EMPRESA_A}', 'Bia', 'trabalhador'), ('${PORT}', '${EMPRESA_A}', 'Portaria', 'portaria'),
      ('${ENG}', '${EMPRESA_A}', 'Eng', 'engenheiro');
  `);
  emp = (
    await um<{ id: string }>(
      db,
      "select id from empreendimentos where empresa_id = $1 order by nome limit 1",
      [EMPRESA_A],
    )
  ).id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, PORT],
  );
  await q(RH, "select gp_preparar()");
  cno = (
    await asUser(db, RH, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into gp_cnos (empreendimento_id, cno, descricao) values ($1, '900123456789', 'Torre A') returning id",
        [emp],
      ),
    )
  ).id;
  await q(
    RH,
    "insert into gp_cercas (empreendimento_id, cno_id, tipo, lat, lng, raio_m) values ($1, $2, 'circulo', $3, $4, 100)",
    [emp, cno, DENTRO.lat, DENTRO.lng],
  );
  totem = (
    await asUser(db, RH, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into gp_totens (empreendimento_id, cno_id, nome) values ($1, $2, 'Portaria 1') returning id",
        [emp, cno],
      ),
    )
  ).id;
  p.trab = await pessoa("Ana", "proprio", TRAB);
  p.trab2 = await pessoa("Bia", "proprio", TRAB2);
  p.terceiroApto = await pessoa("Caio", "terceiro", null, [
    ["aso_periodico", "2028-01-01"],
    ["nr18_admissional", "2028-01-01"],
    ["nr06", null],
    ["integracao", null],
  ]);
  p.terceiroInapto = await pessoa("Duda", "terceiro", null, [["aso_periodico", "2025-06-01"]]);
}, 60_000);

describe("marcação pelo celular", () => {
  it("pede o termo de ciência antes da primeira marcação", async () => {
    expect(await erro(marcar(TRAB, { ...DENTRO }))).toBe("P0001");
    await q(TRAB, "insert into gp_termos (pessoa_id, versao) values ($1, 1)", [p.trab]);
    await q(TRAB2, "insert into gp_termos (pessoa_id, versao) values ($1, 1)", [p.trab2]);
    // ninguém aceita o termo por outro
    expect(
      await erro(q(TRAB2, "insert into gp_termos (pessoa_id, versao) values ($1, 2)", [p.trab])),
    ).toBe("42501");
  });
  it("dentro da cerca: hora do servidor, CNO da cerca, NSR e hash iguais ao do app", async () => {
    const r = await marcar(TRAB, {
      ...DENTRO,
      tipo: "entrada",
      data_hora: "2000-01-01T00:00:00Z",
      nsr: 999,
    });
    expect(r["dentro_cerca"]).toBe(true);
    expect(r["cno_id"]).toBe(cno);
    // NSR 1 e 2 são as inclusões (registro tipo 5) da Ana e da Bia: o NSR é um só para o AFD
    expect(r["nsr"]).toBe(3);
    expect(Math.abs(Date.parse(String(r["data_hora"])) - Date.now())).toBeLessThan(60_000);
    const h = await sha256Hex(
      textoHash({
        hash_anterior: "",
        nsr: 3,
        pessoa_id: p.trab,
        data_hora: String(r["data_hora"]),
        lat: DENTRO.lat,
        lng: DENTRO.lng,
        offline: false,
        origem: "celular",
      }),
    );
    expect(r["hash"]).toBe(h);
  });
  it("fora da cerca exige justificativa; offline guarda a hora do aparelho; offline antigo é recusado", async () => {
    expect(await erro(marcar(TRAB, { ...FORA }))).toBe("23514");
    const f = await marcar(TRAB, { ...FORA, justificativa: "Buscando material no depósito" });
    expect(f["dentro_cerca"]).toBe(false);
    const quando = new Date(Date.now() - 3600e3).toISOString();
    const o = await marcar(TRAB, { ...DENTRO, offline_em: quando });
    expect(o["offline"]).toBe(true);
    expect(Math.abs(Date.parse(String(o["data_hora"])) - Date.parse(quando))).toBeLessThan(1000);
    expect(
      await erro(
        marcar(TRAB, { ...DENTRO, offline_em: new Date(Date.now() - 100 * 3600e3).toISOString() }),
      ),
    ).toBe("22023");
  });
  it("NSR não repete com marcações ao mesmo tempo, é um só com os eventos do REP e a cadeia de hash segue o NSR", async () => {
    await Promise.all([
      marcar(TRAB, { ...DENTRO }),
      marcar(TRAB2, { ...DENTRO }),
      marcar(TRAB, { ...DENTRO }),
    ]);
    const r = await db.query<{ nsr: string; hash: string; hash_anterior: string }>(
      "select nsr::text, hash, hash_anterior from gp_marcacoes where empresa_id = $1 order by nsr",
      [EMPRESA_A],
    );
    const ev = await db.query<{ nsr: string }>(
      "select nsr::text from gp_eventos_rep where empresa_id = $1",
      [EMPRESA_A],
    );
    const nsrs = [...r.rows, ...ev.rows].map((x) => Number(x.nsr)).sort((a, b) => a - b);
    expect(nsrs).toEqual(nsrs.map((_, k) => k + 1));
    for (let k = 1; k < r.rows.length; k++)
      expect(r.rows[k]!.hash_anterior).toBe(r.rows[k - 1]!.hash);
  });
});

describe("eventos do REP (registro tipo 5 do AFD)", () => {
  it("inclusão, alteração de nome e desligamento geram eventos só para próprios; ninguém altera; só o RH vê", async () => {
    const antes = Number(
      (await um<{ n: string }>(db, "select max(ultimo)::text as n from gp_nsr")).n ?? 0,
    );
    const id = await pessoa("Edu", "proprio", null);
    await pessoa("Fábio", "terceiro", null);
    await db.query("update sst_trabalhadores set nome = 'Eduardo' where id = $1", [id]);
    await db.query("update sst_trabalhadores set funcao = 'Pedreiro' where id = $1", [id]);
    await db.query("update gp_pessoas set situacao = 'desligado' where trabalhador_id = $1", [id]);
    const ev = await db.query<{ nsr: string; operacao: string; nome: string }>(
      "select nsr::text, operacao, nome from gp_eventos_rep where pessoa_id = $1 order by gp_eventos_rep.nsr",
      [id],
    );
    expect(ev.rows.map((e) => [e.operacao, e.nome])).toEqual([
      ["I", "Edu"],
      ["A", "Eduardo"],
      ["E", "Eduardo"],
    ]);
    expect(Number(ev.rows[0]!.nsr)).toBeGreaterThan(antes);
    expect(
      await erro(q(RH, "update gp_eventos_rep set nome = 'x' where pessoa_id = $1", [id])),
    ).not.toBe("ok");
    expect(await erro(db.query("delete from gp_eventos_rep"))).toBe("42501");
    expect(
      (await q(RH, "select 1 from gp_eventos_rep where pessoa_id = $1", [id])).rows,
    ).toHaveLength(3);
    expect((await q(TRAB, "select 1 from gp_eventos_rep")).rows).toHaveLength(0);
    const afd = await q<{ tipo: number; nsr: string }>(
      RH,
      "select tipo, nsr::text from gp_afd_registros(now() + interval '1 day')",
    );
    expect(afd.rows.length).toBeGreaterThan(3);
    expect(afd.rows.map((x) => Number(x.nsr))).toEqual(afd.rows.map((_, k) => k + 1));
    expect((await q(TRAB, "select 1 from gp_afd_registros(now())")).rows).toHaveLength(0);
  });
});

describe("inviolável", () => {
  it("ninguém altera nem apaga marcação: nem RH, nem o próprio, nem o dono do banco", async () => {
    expect(await erro(q(RH, "update gp_marcacoes set data_hora = now()"))).toBe("42501");
    expect(await erro(q(RH, "delete from gp_marcacoes"))).toBe("42501");
    expect(
      await erro(
        q(
          TRAB,
          "insert into gp_marcacoes (empresa_id, nsr, pessoa_id, data_hora, origem, hash_anterior, hash) values ($1, 999, $2, now(), 'celular', '', '')",
          [EMPRESA_A, p.trab],
        ),
      ),
    ).toBe("42501");
    expect(await erro(db.query("update gp_marcacoes set justificativa = 'x'"))).toBe("42501");
    expect(await erro(db.query("delete from gp_marcacoes"))).toBe("42501");
    expect(await erro(db.query("truncate gp_marcacoes cascade"))).toBe("42501");
    expect(await erro(db.query("update gp_acessos set permitido = true"))).toBe("ok"); // nenhuma linha ainda
  });
  it("o trabalhador só vê as próprias marcações; o RH vê todas", async () => {
    const minhas = await q<{ pessoa_id: string }>(TRAB2, "select pessoa_id from gp_marcacoes");
    expect(minhas.rows.length).toBe(1);
    expect(minhas.rows.every((r) => r.pessoa_id === p.trab2)).toBe(true);
    expect((await q(RH, "select 1 from gp_marcacoes")).rows.length).toBeGreaterThan(5);
    expect((await q(TRAB2, "select 1 from sst_trabalhador_sigilo")).rows).toHaveLength(0);
  });
  it("só o admin master libera o ponto como registro oficial", async () => {
    expect(await erro(q(RH, "update gp_config set ponto_oficial_liberado = true"))).toBe("42501");
  });
});

describe("totem", () => {
  it("próprio marca ponto com matrícula e PIN; PIN errado não", async () => {
    expect(
      await erro(
        q(PORT, "select gp_marcar_totem($1::jsonb)", [
          JSON.stringify({ totem_id: totem, matricula: "Ana", pin: "0000" }),
        ]),
      ),
    ).toBe("28000");
    const r = (
      await asUser(db, PORT, (tx) =>
        um<{ r: { acao: string; nsr: number } }>(tx, "select gp_marcar_totem($1::jsonb) as r", [
          JSON.stringify({ totem_id: totem, matricula: "Ana", pin: "1234" }),
        ]),
      )
    ).r;
    expect(r.acao).toBe("ponto");
    expect(r.nsr).toBeGreaterThan(5);
    expect(
      await erro(
        q(TRAB, "select gp_marcar_totem($1::jsonb)", [
          JSON.stringify({ totem_id: totem, matricula: "Ana", pin: "1234" }),
        ]),
      ),
    ).toBe("42501");
  });
  it("terceiro apto entra; inapto é barrado com o motivo do SST; acesso não vira ponto", async () => {
    const ok = (
      await asUser(db, PORT, (tx) =>
        um<{ r: { acao: string; permitido: boolean } }>(
          tx,
          "select gp_marcar_totem($1::jsonb) as r",
          [JSON.stringify({ totem_id: totem, trabalhador_id: p.terceiroApto, tipo: "entrada" })],
        ),
      )
    ).r;
    expect(ok).toMatchObject({ acao: "acesso", permitido: true });
    const nao = (
      await asUser(db, PORT, (tx) =>
        um<{ r: { permitido: boolean; motivo: string } }>(
          tx,
          "select gp_marcar_totem($1::jsonb) as r",
          [JSON.stringify({ totem_id: totem, trabalhador_id: p.terceiroInapto, tipo: "entrada" })],
        ),
      )
    ).r;
    expect(nao.permitido).toBe(false);
    expect(nao.motivo).toContain("ASO vencido");
    expect(
      (
        await db.query("select 1 from gp_marcacoes where pessoa_id in ($1, $2)", [
          p.terceiroApto,
          p.terceiroInapto,
        ])
      ).rows,
    ).toHaveLength(0);
    expect((await q(PORT, "select 1 from gp_acessos")).rows).toHaveLength(2);
    expect(await erro(db.query("delete from gp_acessos"))).toBe("42501");
  });
});

describe("tratamento e fechamento", () => {
  it("desconsiderar não altera a marcação; o trabalhador vê o ajuste; período fechado trava", async () => {
    const m = await um<{ id: string; data_hora: string }>(
      db,
      "select id, data_hora::text from gp_marcacoes where pessoa_id = $1 order by nsr limit 1",
      [p.trab],
    );
    await q(
      ENG,
      "insert into gp_tratamentos (pessoa_id, data, tipo, marcacao_id, motivo, autor_id) values ($1, current_date, 'desconsiderar', $2, 'Marcação em duplicidade', $3)",
      [p.trab, m.id, ENG],
    );
    expect(
      (
        await um<{ d: string }>(db, "select data_hora::text as d from gp_marcacoes where id = $1", [
          m.id,
        ])
      ).d,
    ).toBe(m.data_hora);
    expect((await q(TRAB, "select 1 from gp_tratamentos")).rows).toHaveLength(1);
    expect((await q(TRAB2, "select 1 from gp_tratamentos")).rows).toHaveLength(0);
    expect(
      await erro(
        q(
          TRAB,
          "insert into gp_tratamentos (pessoa_id, data, tipo, minutos, motivo, autor_id) values ($1, current_date, 'abono', 60, 'quero', $2)",
          [p.trab, TRAB],
        ),
      ),
    ).toBe("42501");

    const f = (
      await asUser(db, RH, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into gp_fechamentos (pessoa_id, inicio, fim) values ($1, current_date - 30, current_date) returning id",
          [p.trab],
        ),
      )
    ).id;
    expect(await erro(q(TRAB, "select gp_mudar_fechamento($1, 'ciente')", [f]))).toBe("42501");
    await q(ENG, "select gp_mudar_fechamento($1, 'aprovado')", [f]);
    expect(await erro(q(TRAB, "select gp_mudar_fechamento($1, 'recusado', '')", [f]))).toBe(
      "23514",
    );
    expect(await erro(q(TRAB2, "select gp_mudar_fechamento($1, 'ciente')", [f]))).toBe("42501");
    await q(TRAB, "select gp_mudar_fechamento($1, 'ciente')", [f]);
    await q(RH, "select gp_mudar_fechamento($1, 'fechado')", [f]);
    expect(
      await erro(
        q(
          ENG,
          "insert into gp_tratamentos (pessoa_id, data, tipo, minutos, motivo, autor_id) values ($1, current_date, 'abono', 60, 'Atestado', $2)",
          [p.trab, ENG],
        ),
      ),
    ).toBe("22023");
    expect(await erro(q(RH, "select gp_mudar_fechamento($1, 'aberto', '')", [f]))).toBe("23514");
    await q(RH, "select gp_mudar_fechamento($1, 'aberto', 'Atestado entregue depois')", [f]);
    const h = await db.query<{ para: string }>(
      "select para from gp_fechamento_historico where fechamento_id = $1 order by em",
      [f],
    );
    expect(h.rows.map((x) => x.para)).toEqual(["aprovado", "ciente", "fechado", "aberto"]);
  });
});

describe("comprovante e foto da marcação", () => {
  it("comprovante com CPF só para o próprio e o RH; foto só na pasta do próprio", async () => {
    await db.query(
      "insert into sst_trabalhador_sigilo (empresa_id, trabalhador_id, cpf) values ($1, $2, '52998224725')",
      [EMPRESA_A, p.trab],
    );
    const m = await um<{ id: string }>(
      db,
      "select id from gp_marcacoes where pessoa_id = $1 order by nsr limit 1",
      [p.trab],
    );
    const meu = (
      await asUser(db, TRAB, (tx) =>
        um<{ c: Record<string, unknown> }>(tx, "select gp_comprovante($1) as c", [m.id]),
      )
    ).c;
    expect(meu).toMatchObject({ trabalhador: "Ana", cpf: "52998224725", nsr: 3, oficial: false });
    expect(
      (
        await asUser(db, TRAB2, (tx) =>
          um<{ c: unknown }>(tx, "select gp_comprovante($1) as c", [m.id]),
        )
      ).c,
    ).toBeNull();
    expect(
      (
        await asUser(db, RH, (tx) =>
          um<{ c: { cpf: string } }>(tx, "select gp_comprovante($1) as c", [m.id]),
        )
      ).c.cpf,
    ).toBe("52998224725");
    const pode = async (u: string, nome: string, gravar: boolean) =>
      (
        await asUser(db, u, (tx) =>
          um<{ v: boolean }>(tx, "select sst_pode_arquivo($1, $2) as v", [nome, gravar]),
        )
      ).v;
    expect(await pode(TRAB, `${EMPRESA_A}/ponto/${p.trab}/f.jpg`, true)).toBe(true);
    expect(await pode(TRAB2, `${EMPRESA_A}/ponto/${p.trab}/f.jpg`, false)).toBe(false);
    expect(await pode(PORT, `${EMPRESA_A}/ponto/${p.trab}/f.jpg`, true)).toBe(true);
    expect(await pode(PORT, `${EMPRESA_A}/ponto/${p.trab}/f.jpg`, false)).toBe(false);
    expect(await pode(RH, `${EMPRESA_A}/ponto/${p.trab}/f.jpg`, false)).toBe(true);
  });
});

describe("efetivo para o RDO, a medição e o SST", () => {
  it("efetivo do dia sem nomes; pessoas-dia por empresa; horas-homem do SST pelo ponto", async () => {
    const hoje = (
      await um<{ d: string }>(
        db,
        "select (now() at time zone 'America/Sao_Paulo')::date::text as d",
      )
    ).d;
    const ef = (
      await asUser(db, ENG, (tx) =>
        um<{ e: { vinculo: string; quantidade: number }[] }>(
          tx,
          "select gp_efetivo_do_dia($1, $2) as e",
          [emp, hoje],
        ),
      )
    ).e;
    const proprios = ef
      .filter((x) => x.vinculo === "proprio")
      .reduce((s, x) => s + x.quantidade, 0);
    const terceiros = ef
      .filter((x) => x.vinculo === "terceiro")
      .reduce((s, x) => s + x.quantidade, 0);
    expect(proprios).toBe(2); // Ana e Bia
    expect(terceiros).toBe(1); // só o apto entrou
    expect(JSON.stringify(ef)).not.toContain("Ana");
    const pd = await asUser(db, ENG, (tx) =>
      tx.query<{ pessoas_dia: string }>(
        "select pessoas_dia::text from gp_pessoas_dia($1, $2, $2)",
        [emp, hoje],
      ),
    );
    expect(pd.rows.reduce((s, x) => s + Number(x.pessoas_dia), 0)).toBe(3);
    await q(RH, "select sst_preparar()");
    const ind = (
      await asUser(db, RH, (tx) =>
        um<{ i: { horas_fonte: string; horas_homem_12m: number } | null }>(
          tx,
          "select sst_indicadores($1) as i",
          [emp],
        ),
      )
    ).i;
    // o RH não é da obra: sem indicadores; o engenheiro vê, com as horas do ponto
    expect(ind).toBeNull();
    const ie = (
      await asUser(db, ENG, (tx) =>
        um<{ i: { horas_fonte: string; horas_homem_12m: number } }>(
          tx,
          "select sst_indicadores($1) as i",
          [emp],
        ),
      )
    ).i;
    expect(ie.horas_fonte).toBe("ponto");
    expect(Number(ie.horas_homem_12m)).toBe(3 * 8);
  });
});
