// @vitest-environment node
// Sequenciamento da empresa: grava a cópia inteira, não deixa atividade sumir (só desativar),
// recusa antecessora inexistente e ciclo; inspetor só lê; outra empresa não vê.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";
import { ATIVIDADES, FRENTES } from "@/lib/sequenciamento-padrao";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";
const count = async (tx: Transaction | PGlite, sql: string) => (await tx.query(sql)).rows.length;

let db: PGlite;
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
}, 60_000);

const F = [
  { id: "infraestrutura", nome: "Infraestrutura", ordem: 1 },
  { id: "apartamento", nome: "Apartamento", ordem: 2, por_pavimento: true },
];
const A = [
  {
    codigo: "inf.fundacoes",
    frente: "infraestrutura",
    nome: "Fundações",
    ordem: 1,
    depende: [],
    dias: 10,
  },
  {
    codigo: "ap.estrutura",
    frente: "apartamento",
    nome: "Estrutura",
    ordem: 1,
    depende: ["inf.fundacoes"],
    dias: 7,
  },
  {
    codigo: "ap.alvenaria",
    frente: "apartamento",
    nome: "Alvenaria",
    ordem: 2,
    depende: ["ap.estrutura"],
    dias: 5,
  },
];
const salvar = (u: string, f: unknown, a: unknown) =>
  asUser(db, u, (tx) =>
    tx.query("select salvar_sequenciamento($1, $2)", [JSON.stringify(f), JSON.stringify(a)]),
  );

describe("sequenciamento da empresa", () => {
  it("grava a cópia; inspetor lê mas não grava; outra empresa não vê", async () => {
    expect(await resultado(salvar(INSP_A, F, A))).toBe("42501");
    expect(await resultado(salvar(ENG_A, F, A))).toBe("ok");
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select 1 from seq_atividades"))).toBe(3);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select 1 from seq_atividades"))).toBe(0);
  });
  it("atividade não some (só desativa); renomear, reordenar e incluir com código novo", async () => {
    expect(await resultado(salvar(ENG_A, F, A.slice(0, 2)))).toBe("23514");
    const novo = [
      ...A.map((a) => (a.codigo === "ap.alvenaria" ? { ...a, ativo: false } : a)),
      {
        codigo: "ap.n-k3x9",
        frente: "apartamento",
        nome: "Alvenaria estrutural",
        ordem: 3,
        depende: ["ap.estrutura"],
        dias: 6,
      },
    ];
    expect(await resultado(salvar(ENG_A, F, novo))).toBe("ok");
    const r = await db.query<{ codigo: string; ativo: boolean }>(
      "select codigo, ativo from seq_atividades order by codigo",
    );
    expect(r.rows).toEqual([
      { codigo: "ap.alvenaria", ativo: false },
      { codigo: "ap.estrutura", ativo: true },
      { codigo: "ap.n-k3x9", ativo: true },
      { codigo: "inf.fundacoes", ativo: true },
    ]);
  });
  it("recusa antecessora inexistente e ciclo", async () => {
    const base = (
      await db.query<Record<string, unknown>>(
        "select codigo, frente, nome, ordem, depende, dias, nota, ativo from seq_atividades",
      )
    ).rows;
    const semAntecessora = base.map((a) =>
      a["codigo"] === "ap.estrutura" ? { ...a, depende: ["xx.nao-existe"] } : a,
    );
    expect(await resultado(salvar(ENG_A, F, semAntecessora))).toBe("23514");
    const ciclo = base.map((a) =>
      a["codigo"] === "inf.fundacoes" ? { ...a, depende: ["ap.n-k3x9"] } : a,
    );
    expect(await resultado(salvar(ENG_A, F, ciclo))).toBe("23514");
    expect(await resultado(salvar(ENG_A, F, base))).toBe("ok");
  });
  it("o padrão TH inteiro grava (cópia inicial da empresa) e volta igual", async () => {
    const f = FRENTES.map((x, k) => ({
      id: x.id,
      nome: x.nome,
      descricao: x.descricao,
      por_pavimento: x.porPavimento,
      ordem: k + 1,
    }));
    // as atividades já gravadas da empresa entram desativadas (não podem sumir)
    const atuais = (
      await db.query<{ codigo: string; frente: string; nome: string }>(
        "select codigo, frente, nome from seq_atividades",
      )
    ).rows;
    const padrao = ATIVIDADES.map((a, k) => ({
      codigo: a.codigo,
      frente: a.frente,
      nome: a.nome,
      ordem: k + 1,
      depende: a.depende.filter((d) => d !== "inicio"),
      dias: a.dias,
      nota: a.nota ?? "",
    }));
    const extras = atuais
      .filter((x) => !padrao.some((p) => p.codigo === x.codigo))
      .map((x, k) => ({
        ...x,
        frente: f.some((y) => y.id === x.frente) ? x.frente : f[0]!.id,
        ordem: 9000 + k,
        depende: [],
        ativo: false,
      }));
    const t0 = Date.now();
    expect(await resultado(salvar(ENG_A, f, [...padrao, ...extras]))).toBe("ok");
    expect(Date.now() - t0).toBeLessThan(20_000);
    const n = (
      await db.query<{ n: number }>("select count(*)::int as n from seq_atividades where ativo")
    ).rows[0]!.n;
    expect(n).toBe(padrao.length);
  }, 60_000);
});
