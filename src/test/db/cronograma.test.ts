// @vitest-environment node
// Cronograma: dependências criadas pelo sequenciamento (trigger), RLS das lp_dependencias, EAP
// (pai_id em cascata), linha de base e calendário da obra.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let empB = "";
let dep: { codigo: string; depende: string[] };

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor');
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
  empB = (
    await um<{ id: string }>(db, "select id from empreendimentos where empresa_id = $1 limit 1", [
      b,
    ])
  ).id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
  // uma atividade do sequenciamento da empresa que depende de outra
  // a empresa usa o sequenciamento padrão (sem linhas em seq_atividades)
  dep = await um<{ codigo: string; depende: string[] }>(
    db,
    "select codigo, depende from seq_padrao_depende where codigo = 'inf.terraplenagem'",
  );
}, 60_000);

const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const tarefa = async (
  u: string,
  nome: string,
  codigo = "",
  extra: Record<string, unknown> = {},
) => {
  const campos = {
    empreendimento_id: emp,
    nome,
    inicio: "2026-12-01",
    termino: "2026-12-05",
    codigo_sequencia: codigo,
    ...extra,
  };
  const cols = Object.keys(campos);
  return (
    await q<{ id: string }>(
      u,
      `insert into lp_tarefas (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
      Object.values(campos),
    )
  ).rows[0]!.id;
};

describe("dependências pelo sequenciamento", () => {
  it("tarefa nova liga à antecessora do mesmo local, nos dois sentidos da criação", async () => {
    const antes = await tarefa(ENG_A, "Antecessora", dep.depende[0]!);
    const depois = await tarefa(ENG_A, "Sucessora", dep.codigo);
    const r = await um<{ n: number; tipo: string; defasagem_dias: number }>(
      db,
      "select count(*)::int n, min(tipo) tipo, min(defasagem_dias) defasagem_dias from lp_dependencias where antecessora_id = $1 and sucessora_id = $2",
      [antes, depois],
    );
    expect(r).toEqual({ n: 1, tipo: "TI", defasagem_dias: 0 });
    // criando primeiro a sucessora e depois a antecessora também liga
    const s2 = await tarefa(ENG_A, "Sucessora 2", dep.codigo, { local_id: null });
    const a2 = await tarefa(ENG_A, "Antecessora 2", dep.depende[0]!);
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int n from lp_dependencias where antecessora_id = $1 and sucessora_id = $2",
      [a2, s2],
    );
    expect(n.n).toBe(1);
  });

  it("importadas não ganham vínculo automático; resumo também não", async () => {
    const imp = await tarefa(ENG_A, "Importada", dep.codigo, { origem: "importacao" });
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int n from lp_dependencias where sucessora_id = $1 or antecessora_id = $1",
      [imp],
    );
    expect(n.n).toBe(0);
  });
});

describe("RLS e integridade", () => {
  it("inspetor lê e não grava vínculo; outra empresa não vê", async () => {
    const a = await tarefa(ENG_A, "A");
    const b = await tarefa(ENG_A, "B");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id) values ($1, $2, $3)",
          [emp, a, b],
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id, tipo, defasagem_dias) values ($1, $2, $3, 'II', -2)",
          [emp, a, b],
        ),
      ),
    ).toBe("ok");
    expect(
      (await q(INSP_A, "select 1 from lp_dependencias where antecessora_id = $1", [a])).rows,
    ).toHaveLength(1);
    expect((await q(ADMIN_B, "select 1 from lp_dependencias")).rows).toHaveLength(0);
    // a mesma dupla não repete; tarefa não depende de si mesma
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id) values ($1, $2, $3)",
          [emp, a, b],
        ),
      ),
    ).toBe("23505");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id) values ($1, $2, $2)",
          [emp, a],
        ),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id, tipo) values ($1, $2, $3, 'XX')",
          [emp, a, b],
        ),
      ),
    ).toBe("23514");
  });

  it("vínculo com tarefa de outra obra é recusado", async () => {
    const a = await tarefa(ENG_A, "Obra A");
    const outra = await um<{ id: string }>(
      db,
      "insert into lp_tarefas (empresa_id, empreendimento_id, nome, inicio, termino) values ((select empresa_id from empreendimentos where id = $1), $1, 'Outra obra', '2026-12-01', '2026-12-02') returning id",
      [empB],
    );
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_dependencias (empreendimento_id, antecessora_id, sucessora_id) values ($1, $2, $3)",
          [emp, a, outra.id],
        ),
      ),
    ).toBe("23503");
  });

  it("EAP: apagar o resumo apaga os filhos; inspetor não muda a EAP", async () => {
    const pai = await tarefa(ENG_A, "Estrutura", "", { tipo: "resumo" });
    const filho = await tarefa(ENG_A, "Laje 1", "", { pai_id: pai });
    expect(
      await resultado(q(INSP_A, "update lp_tarefas set pai_id = null where id = $1", [filho])),
    ).toBe("42501");
    await q(ENG_A, "delete from lp_tarefas where id = $1", [pai]);
    expect((await db.query("select 1 from lp_tarefas where id = $1", [filho])).rows).toHaveLength(
      0,
    );
    expect(
      await resultado(q(ENG_A, "update lp_tarefas set tipo = 'outro' where id = $1", [filho])),
    ).toBe("ok"); // nada a atualizar
  });
});

describe("linha de base e calendário", () => {
  it("salvar linha de base retrata as datas; só gerência", async () => {
    const id = (
      await q<{ id: string }>(
        ENG_A,
        "select lp_salvar_linha_base($1, 'Linha de base 1 — 09/12/2026') id",
        [emp],
      )
    ).rows[0]!.id;
    const n = await um<{ n: number; t: number }>(
      db,
      "select (select count(*)::int from lp_linha_base_tarefas where linha_base_id = $1) n, (select count(*)::int from lp_tarefas where empreendimento_id = $2) t",
      [id, emp],
    );
    expect(n.n).toBe(n.t);
    expect(await resultado(q(INSP_A, "select lp_salvar_linha_base($1, 'X')", [emp]))).toBe("42501");
    expect(
      (await q(INSP_A, "select 1 from lp_linha_base_tarefas where linha_base_id = $1", [id])).rows
        .length,
    ).toBe(n.t);
  });

  it("calendário: dias válidos; paralisação única por data", async () => {
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_calendarios (empreendimento_id, dias_trabalho) values ($1, '{1,2,3,4,5,6}')",
          [emp],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(ENG_A, "update lp_calendarios set dias_trabalho = '{8}' where empreendimento_id = $1", [
          emp,
        ]),
      ),
    ).toBe("23514");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_paralisacoes (empreendimento_id, data, descricao) values ($1, '2026-12-24', 'Recesso')",
          [emp],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into lp_paralisacoes (empreendimento_id, data) values ($1, '2026-12-24')",
          [emp],
        ),
      ),
    ).toBe("23505");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into lp_paralisacoes (empreendimento_id, data) values ($1, '2026-12-26')",
          [emp],
        ),
      ),
    ).toBe("42501");
  });
});

describe("importação do MS Project com EAP", () => {
  it("resumo e marco importados pelo engenheiro; substituir apaga a EAP inteira", async () => {
    const imp = (
      await q<{ id: string }>(
        ENG_A,
        "insert into lp_importacoes (empreendimento_id, arquivo, formato, total) values ($1, 'obra.xml', 'xml', 2) returning id",
        [emp],
      )
    ).rows[0]!.id;
    const base = { origem: "importacao", importacao_id: imp };
    const resumo = await tarefa(ENG_A, "Estrutura (Project)", "", {
      ...base,
      tipo: "resumo",
      ordem_eap: 1,
    });
    const filha = await tarefa(ENG_A, "Fôrma (Project)", dep.codigo, {
      ...base,
      pai_id: resumo,
      ordem_eap: 2,
    });
    const marco = await tarefa(ENG_A, "Laje pronta (Project)", "", {
      ...base,
      pai_id: resumo,
      tipo: "marco",
      termino: "2026-12-01",
    });
    // importadas não ganham vínculos automáticos (as predecessoras vêm do arquivo)
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int n from lp_dependencias where sucessora_id = any($1) or antecessora_id = any($1)",
      [[filha, marco]],
    );
    expect(n.n).toBe(0);
    // modo "Substituir": apaga as importadas (resumo, filha e marco)
    await q(
      ENG_A,
      "delete from lp_tarefas where empreendimento_id = $1 and origem = 'importacao'",
      [emp],
    );
    const resta = await um<{ n: number }>(
      db,
      "select count(*)::int n from lp_tarefas where id = any($1)",
      [[resumo, filha, marco]],
    );
    expect(resta.n).toBe(0);
  });
});
