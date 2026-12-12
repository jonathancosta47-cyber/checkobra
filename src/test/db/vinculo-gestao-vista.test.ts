// @vitest-environment node
// Vínculo cronograma × tarefas (uid_externo, chaves, lp_vincular, regras) e links de TV da
// Gestão à Vista (gv_links + gv_dados).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";

const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
  `);
  emp = (
    await db.query<{ id: string }>("select id from empreendimentos where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).rows[0]!.id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
}, 60_000);

const q = <T = Record<string, unknown>>(u: string | null, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const tarefa = async (nome: string, extra: Record<string, unknown> = {}) => {
  const campos = {
    empreendimento_id: emp,
    nome,
    inicio: "2026-12-01",
    termino: "2026-12-05",
    ...extra,
  };
  const cols = Object.keys(campos);
  return (
    await q<{ id: string }>(
      ENG_A,
      `insert into lp_tarefas (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
      Object.values(campos),
    )
  ).rows[0]!.id;
};

describe("chaves do vínculo", () => {
  it("UID do MS Project é único por obra", async () => {
    await tarefa("Alvenaria 1º pav", { uid_externo: "u-1", origem: "importacao" });
    expect(await resultado(tarefa("Outra", { uid_externo: "u-1" }))).toBe("23505");
  });

  it("inspetor não muda pavimento/atividade nem o UID", async () => {
    const id = await tarefa("Reboco", { pavimento: "pav:2", atividade_chave: "reboco" });
    expect(
      await resultado(q(INSP_A, "update lp_tarefas set pavimento = 'pav:3' where id = $1", [id])),
    ).toBe("42501");
    expect(
      await resultado(q(ENG_A, "update lp_tarefas set pavimento = 'pav:3' where id = $1", [id])),
    ).toBe("ok");
  });

  it("regras: engenheiro grava, inspetor só lê; sem repetir o mesmo 'de'", async () => {
    const ins =
      "insert into lp_vinculo_regras (empreendimento_id, tipo, de, para) values ($1, $2, $3, $4)";
    expect(await resultado(q(ENG_A, ins, [emp, "atividade", "alv vedacao", "ap.alvenaria"]))).toBe(
      "ok",
    );
    expect(await resultado(q(INSP_A, ins, [emp, "pavimento", "12 pav", "pav:12"]))).toBe("42501");
    expect(await resultado(q(ENG_A, ins, [emp, "atividade", "alv vedacao", "x"]))).toBe("23505");
    expect((await q(INSP_A, "select * from lp_vinculo_regras")).rows).toHaveLength(1);
  });
});

describe("lp_vincular", () => {
  it("a tarefa do Prazo assume UID, datas, EAP e dependências do item; o item some", async () => {
    const resumo = await tarefa("Torre A", { tipo: "resumo", uid_externo: "r-1" });
    const item = await tarefa("Contrapiso 3º pav", {
      uid_externo: "u-10",
      origem: "importacao",
      inicio: "2027-01-10",
      termino: "2027-01-20",
      pai_id: resumo,
      ordem_eap: 7,
      pavimento: "pav:3",
      atividade_chave: "contrapiso",
    });
    const outro = await tarefa("Piso 3º pav", { uid_externo: "u-11", origem: "importacao" });
    await q(
      ENG_A,
      "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id) values ($1, $2, $3)",
      [emp, item, outro],
    );
    const t = await tarefa("Contrapiso - 3º pavimento");
    await q(
      ENG_A,
      "insert into lp_avancos (empreendimento_id, tarefa_id, data, executado) values ($1, $2, '2026-12-02', 30)",
      [emp, t],
    );
    expect(await resultado(q(ENG_A, "select lp_vincular($1, $2)", [item, t]))).toBe("ok");
    const r = (
      await db.query<Record<string, unknown>>(
        "select uid_externo, inicio::text, termino::text, pai_id, ordem_eap::int, pavimento, atividade_chave from lp_tarefas where id = $1",
        [t],
      )
    ).rows[0];
    expect(r).toEqual({
      uid_externo: "u-10",
      inicio: "2027-01-10",
      termino: "2027-01-20",
      pai_id: resumo,
      ordem_eap: 7,
      pavimento: "pav:3",
      atividade_chave: "contrapiso",
    });
    expect((await db.query("select 1 from lp_tarefas where id = $1", [item])).rows).toHaveLength(0);
    expect(
      (
        await db.query(
          "select 1 from lp_dependencias where antecessora_id = $1 and sucessora_id = $2",
          [t, outro],
        )
      ).rows,
    ).toHaveLength(1);
    // os avanços continuam na tarefa
    expect(
      (await db.query("select 1 from lp_avancos where tarefa_id = $1", [t])).rows,
    ).toHaveLength(1);
  });

  it("não funde item com avanços, resumo, nem pelo inspetor", async () => {
    const item = await tarefa("Item", { uid_externo: "u-20" });
    const t = await tarefa("Tarefa");
    expect(await resultado(q(INSP_A, "select lp_vincular($1, $2)", [item, t]))).not.toBe("ok");
    await q(
      ENG_A,
      "insert into lp_avancos (empreendimento_id, tarefa_id, data, executado) values ($1, $2, '2026-12-02', 10)",
      [emp, item],
    );
    expect(await resultado(q(ENG_A, "select lp_vincular($1, $2)", [item, t]))).toBe("22023");
  });
});

describe("Gestão à Vista: link de TV", () => {
  it("só a gerência cria; o token abre os dados sem login; revogado/vencido não abre", async () => {
    await tarefa("Alvenaria 5º pav", { pavimento: "pav:5", atividade_chave: "ap.alvenaria" });
    expect(
      await resultado(q(INSP_A, "insert into gv_links (empreendimento_id) values ($1)", [emp])),
    ).toBe("42501");
    const link = (
      await q<{ id: string; token: string }>(
        ENG_A,
        "insert into gv_links (empreendimento_id, nome) values ($1, 'TV do canteiro') returning id, token",
        [emp],
      )
    ).rows[0]!;
    expect((await q(INSP_A, "select * from gv_links")).rows).toHaveLength(0);
    const ler = async (token: string) =>
      (await q<{ d: Record<string, unknown> | null }>(null, "select gv_dados($1) d", [token]))
        .rows[0]!.d;
    const d = await ler(link.token);
    expect(d?.["nome"]).toBe("TV do canteiro");
    const itens = d?.["itens"] as { pavimento: string; atividade_chave: string }[];
    expect(itens.some((i) => i.pavimento === "pav:5" && i.atividade_chave === "ap.alvenaria")).toBe(
      true,
    );
    // anônimo não lê as tabelas direto
    expect(await resultado(q(null, "select * from lp_tarefas"))).toBe("42501");
    expect(await ler("x".repeat(64))).toBeNull();
    await q(ENG_A, "update gv_links set expira_em = now() - interval '1 day' where id = $1", [
      link.id,
    ]);
    expect(await ler(link.token)).toBeNull();
    await q(ENG_A, "update gv_links set expira_em = null, revogado_em = now() where id = $1", [
      link.id,
    ]);
    expect(await ler(link.token)).toBeNull();
  });

  it("módulo gestao_vista no catálogo e nos planos com o Last Planner", async () => {
    const r = (
      await db.query<{ n: number }>(
        "select count(*)::int n from plano_modulos where modulo_chave = 'gestao_vista'",
      )
    ).rows[0]!;
    const lp = (
      await db.query<{ n: number }>(
        "select count(*)::int n from plano_modulos where modulo_chave = 'planejamento'",
      )
    ).rows[0]!;
    expect(r.n).toBe(lp.n);
  });
});

describe("reimportação (upsert por id, como o importarTarefas faz)", () => {
  it("atualiza datas e EAP da mesma linha, sem duplicar e sem perder avanços", async () => {
    const id = await tarefa("Forro 7º pav", {
      uid_externo: "u-70",
      origem: "importacao",
      pavimento: "pav:7",
      atividade_chave: "forro",
    });
    await q(
      ENG_A,
      "insert into lp_avancos (empreendimento_id, tarefa_id, data, executado) values ($1, $2, '2026-12-03', 40)",
      [emp, id],
    );
    await q(ENG_A, "update lp_tarefas set executado = 40 where id = $1", [id]);
    const antes = (
      await db.query<{ n: number }>(
        "select count(*)::int n from lp_tarefas where empreendimento_id = $1",
        [emp],
      )
    ).rows[0]!.n;
    const upsert = `insert into lp_tarefas (id, empreendimento_id, nome, uid_externo, inicio, termino, ordem_eap, fora_do_cronograma_em)
      values ($1, $2, 'Forro 7º pav', 'u-70', '2027-02-01', '2027-02-10', 12, null)
      on conflict (id) do update set inicio = excluded.inicio, termino = excluded.termino,
        ordem_eap = excluded.ordem_eap, uid_externo = excluded.uid_externo,
        fora_do_cronograma_em = excluded.fora_do_cronograma_em`;
    expect(await resultado(q(ENG_A, upsert, [id, emp]))).toBe("ok");
    const r = (
      await db.query<{ inicio: string; executado: number; n: number }>(
        "select inicio::text, executado::int, (select count(*)::int from lp_avancos where tarefa_id = $1) n from lp_tarefas where id = $1",
        [id],
      )
    ).rows[0];
    expect(r).toEqual({ inicio: "2027-02-01", executado: 40, n: 1 });
    const depois = (
      await db.query<{ n: number }>(
        "select count(*)::int n from lp_tarefas where empreendimento_id = $1",
        [emp],
      )
    ).rows[0]!.n;
    expect(depois).toBe(antes);
    // item que sumiu do arquivo: fica, marcado sem vínculo
    await q(
      ENG_A,
      "update lp_tarefas set fora_do_cronograma_em = now(), pai_id = null where id = $1",
      [id],
    );
    expect(
      (
        await db.query(
          "select 1 from lp_tarefas where id = $1 and fora_do_cronograma_em is not null",
          [id],
        )
      ).rows,
    ).toHaveLength(1);
  });
});

describe("substituir o cronograma (como o apagarCronogramaAntigo faz)", () => {
  it("solta as tarefas avulsas abaixo de resumos antigos, apaga o cronograma e os avanços dele", async () => {
    const res = await tarefa("Torre B (antigo)", {
      tipo: "resumo",
      uid_externo: "s-r",
      origem: "importacao",
    });
    const item = await tarefa("Pintura 2º pav (antigo)", {
      uid_externo: "s-1",
      origem: "importacao",
      pai_id: res,
    });
    const avulsa = await tarefa("Limpeza manual", { pai_id: res });
    await q(
      ENG_A,
      "insert into lp_avancos (empreendimento_id, tarefa_id, data, executado) values ($1, $2, '2026-12-02', 20)",
      [emp, item],
    );
    // 1. solta a avulsa; 2. apaga o cronograma
    await q(ENG_A, "update lp_tarefas set pai_id = null where id = $1", [avulsa]);
    expect(
      await resultado(q(ENG_A, "delete from lp_tarefas where id = any($1::uuid[])", [[res, item]])),
    ).toBe("ok");
    const ficam = (
      await db.query<{ id: string }>("select id from lp_tarefas where id = any($1::uuid[])", [
        [res, item, avulsa],
      ])
    ).rows.map((r) => r.id);
    expect(ficam).toEqual([avulsa]);
    expect(
      (await db.query("select 1 from lp_avancos where tarefa_id = $1", [item])).rows,
    ).toHaveLength(0);
  });
});

describe("ordem das colunas da Gestão à Vista por obra", () => {
  it("só a gerência grava; o link de TV devolve a mesma ordem; precisa ser lista", async () => {
    const ins =
      "insert into lp_configuracoes (empreendimento_id, gv_ordem_colunas) values ($1, $2::jsonb) on conflict (empreendimento_id) do update set gv_ordem_colunas = excluded.gv_ordem_colunas";
    expect(await resultado(q(INSP_A, ins, [emp, '["ap.pintura-2"]']))).toBe("42501");
    expect(await resultado(q(ENG_A, ins, [emp, '{"x":1}']))).toBe("23514");
    expect(await resultado(q(ENG_A, ins, [emp, '["ap.pintura-2", "ap.estrutura"]']))).toBe("ok");
    const link = (
      await q<{ token: string }>(
        ENG_A,
        "insert into gv_links (empreendimento_id) values ($1) returning token",
        [emp],
      )
    ).rows[0]!;
    const d = (
      await q<{ d: { ordem_colunas: string[] } }>(null, "select gv_dados($1) d", [link.token])
    ).rows[0]!.d;
    expect(d.ordem_colunas).toEqual(["ap.pintura-2", "ap.estrutura"]);
  });
});

describe("texto do lote", () => {
  it("guarda o texto como veio; inspetor não altera", async () => {
    const id = await tarefa("Alvenaria", { local_texto: "10º PAV OESTE" });
    expect(
      (await db.query<{ t: string }>("select local_texto t from lp_tarefas where id = $1", [id]))
        .rows[0]!.t,
    ).toBe("10º PAV OESTE");
    expect(
      await resultado(q(INSP_A, "update lp_tarefas set local_texto = 'x' where id = $1", [id])),
    ).toBe("42501");
    expect(await resultado(tarefa("Longo", { local_texto: "x".repeat(201) }))).toBe("23514");
  });
});
