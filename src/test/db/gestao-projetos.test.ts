// @vitest-environment node
// Gestão de Projetos: criação do quadro (listas + disciplinas padrão), RLS por papel, conclusão e
// histórico pelos triggers, rebalanceamento, revisões substituídas e arquivos no bucket "projetos".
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
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
}, 60_000);

const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const criarQuadro = (u: string, nome: string, modelo = "padrao") =>
  asUser(db, u, (tx) =>
    um<{ id: string }>(tx, "select proj_criar_quadro($1, $2, '', $3) as id", [emp, nome, modelo]),
  );
const listas = async (quadro: string) =>
  (
    await db.query<{ id: string; nome: string; conclusao: boolean }>(
      "select id, nome, conclusao from proj_listas where quadro_id = $1 order by ordem",
      [quadro],
    )
  ).rows;
const novoCartao = (u: string, quadro: string, lista: string, titulo = "Cartão", ordem = 1024) =>
  asUser(db, u, (tx) =>
    um<{ id: string; concluido_em: string | null }>(
      tx,
      `insert into proj_cartoes (empreendimento_id, quadro_id, lista_id, titulo, ordem)
       values ($1, $2, $3, $4, $5) returning id, concluido_em`,
      [emp, quadro, lista, titulo, ordem],
    ),
  );

let quadro = "";
describe("quadros", () => {
  it("engenheiro cria com as listas padrão e as disciplinas; inspetor não cria", async () => {
    expect(await resultado(criarQuadro(INSP_A, "Proibido"))).toBe("42501");
    quadro = (await criarQuadro(ENG_A, "Projetos executivos")).id;
    const ls = await listas(quadro);
    expect(ls.map((l) => l.nome)).toEqual([
      "A fazer",
      "Em andamento",
      "Em revisão",
      "Aguardando cliente/projetista",
      "Concluído",
    ]);
    expect(ls.map((l) => l.conclusao)).toEqual([false, false, false, false, true]);
    const ds = await db.query("select nome from proj_disciplinas where empreendimento_id = $1", [
      emp,
    ]);
    expect(ds.rows).toHaveLength(10);
  });

  it("modelo Compatibilização; disciplinas não duplicam no 2º quadro", async () => {
    const c = (await criarQuadro(ENG_A, "Compatibilização", "compatibilizacao")).id;
    expect((await listas(c)).map((l) => l.nome)).toEqual([
      "Aberto",
      "Em análise",
      "Em correção",
      "Validação",
      "Resolvido",
    ]);
    const n = await um<{ n: number }>(
      db,
      "select count(*)::int as n from proj_disciplinas where empreendimento_id = $1",
      [emp],
    );
    expect(n.n).toBe(10);
    expect(await resultado(criarQuadro(ENG_A, "X", "outro"))).toBe("22023");
  });

  it("inspetor (membro) vê; outra empresa não vê; inspetor não mexe em listas", async () => {
    expect((await q(INSP_A, "select 1 from proj_quadros")).rows.length).toBe(2);
    expect((await q(ADMIN_B, "select 1 from proj_quadros")).rows).toHaveLength(0);
    expect((await q(ADMIN_B, "select 1 from proj_disciplinas")).rows).toHaveLength(0);
    const l = (await listas(quadro))[0]!;
    const r = await q(INSP_A, "update proj_listas set nome = 'x' where id = $1 returning id", [
      l.id,
    ]);
    expect(r.rows).toHaveLength(0);
  });
});

describe("cartões", () => {
  it("inspetor cria e move; conclusão preenche e limpa concluido_em; histórico registra", async () => {
    const [aFazer, andamento, , , concluido] = await listas(quadro);
    const c = await novoCartao(INSP_A, quadro, aFazer!.id, "Compatibilizar shafts");
    expect(c.concluido_em).toBeNull();
    await q(INSP_A, "update proj_cartoes set lista_id = $2 where id = $1", [c.id, andamento!.id]);
    const fim = await q<{ concluido_em: string | null }>(
      INSP_A,
      "update proj_cartoes set lista_id = $2 where id = $1 returning concluido_em",
      [c.id, concluido!.id],
    );
    expect(fim.rows[0]!.concluido_em).not.toBeNull();
    // editar outro campo não mexe na conclusão
    const ed = await q<{ concluido_em: string | null }>(
      INSP_A,
      "update proj_cartoes set titulo = 'Shafts' where id = $1 returning concluido_em",
      [c.id],
    );
    expect(ed.rows[0]!.concluido_em).toEqual(fim.rows[0]!.concluido_em);
    const volta = await q<{ concluido_em: string | null }>(
      INSP_A,
      "update proj_cartoes set lista_id = $2 where id = $1 returning concluido_em",
      [c.id, andamento!.id],
    );
    expect(volta.rows[0]!.concluido_em).toBeNull();
    const h = await q<{ de_nome: string; para_nome: string; usuario_id: string }>(
      INSP_A,
      "select de_nome, para_nome, usuario_id from proj_historico where cartao_id = $1 order by em, para_nome",
      [c.id],
    );
    expect(h.rows.map((x) => `${x.de_nome}>${x.para_nome}`)).toHaveLength(4);
    expect(h.rows.every((x) => x.usuario_id === INSP_A)).toBe(true);
    expect(
      await resultado(
        q(INSP_A, "insert into proj_historico (empresa_id, cartao_id) values ($1, $2)", [
          EMPRESA_A,
          c.id,
        ]),
      ),
    ).toBe("42501");
  });

  it("lista de outro quadro é recusada; inspetor não apaga cartão; engenheiro apaga", async () => {
    const outro = (
      await db.query<{ id: string }>("select id from proj_listas where quadro_id <> $1 limit 1", [
        quadro,
      ])
    ).rows[0]!;
    expect(await resultado(novoCartao(ENG_A, quadro, outro.id))).toBe("23503");
    const l = (await listas(quadro))[0]!;
    const c = await novoCartao(INSP_A, quadro, l.id, "Apagar");
    const r = await q(INSP_A, "delete from proj_cartoes where id = $1 returning id", [c.id]);
    expect(r.rows).toHaveLength(0);
    const r2 = await q(ENG_A, "delete from proj_cartoes where id = $1 returning id", [c.id]);
    expect(r2.rows).toHaveLength(1);
  });

  it("lista que vira de conclusão conclui os cartões dela", async () => {
    const l = (await listas(quadro))[2]!;
    const c = await novoCartao(ENG_A, quadro, l.id, "Em revisão");
    await q(ENG_A, "update proj_listas set conclusao = true where id = $1", [l.id]);
    const x = await um<{ concluido_em: string | null }>(
      db,
      "select concluido_em from proj_cartoes where id = $1",
      [c.id],
    );
    expect(x.concluido_em).not.toBeNull();
    await q(ENG_A, "update proj_listas set conclusao = false where id = $1", [l.id]);
  });

  it("rebalancear renumera a lista", async () => {
    const l = (await listas(quadro))[3]!;
    await novoCartao(ENG_A, quadro, l.id, "a", 1);
    await novoCartao(ENG_A, quadro, l.id, "b", 1.0000001);
    await novoCartao(ENG_A, quadro, l.id, "c", 1.0000002);
    await q(INSP_A, "select proj_rebalancear($1)", [l.id]);
    const r = await db.query<{ titulo: string; ordem: string }>(
      "select titulo, ordem::text from proj_cartoes where lista_id = $1 order by ordem",
      [l.id],
    );
    expect(r.rows.map((x) => [x.titulo, Number(x.ordem)])).toEqual([
      ["a", 1024],
      ["b", 2048],
      ["c", 3072],
    ]);
  });

  it("comentário e checklist: autor apaga o seu; outro membro não; engenheiro sim", async () => {
    const l = (await listas(quadro))[0]!;
    const c = await novoCartao(ENG_A, quadro, l.id, "Com comentários");
    const com = (
      await q<{ id: string }>(
        INSP_A,
        "insert into proj_comentarios (cartao_id, texto, mencoes) values ($1, '@Eng A veja', $2) returning id",
        [c.id, [ENG_A]],
      )
    ).rows[0]!;
    expect(
      await resultado(
        q(ENG_A, "insert into proj_comentarios (cartao_id, texto, autor_id) values ($1, 'x', $2)", [
          c.id,
          INSP_A,
        ]),
      ),
    ).toBe("42501");
    const ed = await q(
      ENG_A,
      "update proj_comentarios set texto = 'y' where id = $1 returning id",
      [com.id],
    );
    expect(ed.rows).toHaveLength(0);
    const item = (
      await q<{ id: string }>(
        ENG_A,
        "insert into proj_checklist_itens (cartao_id, texto) values ($1, 'Conferir cotas') returning id",
        [c.id],
      )
    ).rows[0]!;
    const marcar = await q(
      INSP_A,
      "update proj_checklist_itens set feito = true where id = $1 returning id",
      [item.id],
    );
    expect(marcar.rows).toHaveLength(1);
    const apagaInsp = await q(
      INSP_A,
      "delete from proj_checklist_itens where id = $1 returning id",
      [item.id],
    );
    expect(apagaInsp.rows).toHaveLength(0);
    const apagaCom = await q(ENG_A, "delete from proj_comentarios where id = $1 returning id", [
      com.id,
    ]);
    expect(apagaCom.rows).toHaveLength(1);
    expect((await q(ADMIN_B, "select 1 from proj_checklist_itens")).rows).toHaveLength(0);
  });
});

describe("revisões e arquivos", () => {
  it("aprovar uma revisão substitui a aprovada anterior do mesmo documento", async () => {
    const r0 = (
      await q<{ id: string }>(
        ENG_A,
        "insert into proj_revisoes (empreendimento_id, codigo, revisao, status) values ($1, 'ARQ-001', 'R00', 'aprovado') returning id",
        [emp],
      )
    ).rows[0]!;
    await q(
      ENG_A,
      "insert into proj_revisoes (empreendimento_id, codigo, revisao, status) values ($1, 'arq-001', 'R01', 'aprovado')",
      [emp],
    );
    const s = await um<{ status: string }>(db, "select status from proj_revisoes where id = $1", [
      r0.id,
    ]);
    expect(s.status).toBe("substituido");
    expect(
      await resultado(
        q(INSP_A, "insert into proj_revisoes (empreendimento_id, codigo) values ($1, 'ARQ-002')", [
          emp,
        ]),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into proj_revisoes (empreendimento_id, codigo, revisao) values ($1, 'ARQ-001', 'r01')",
          [emp],
        ),
      ),
    ).toBe("23505");
  });

  it("o mesmo arquivo (SHA-256) não entra duas vezes no empreendimento", async () => {
    const h = "ab".repeat(32);
    const ins = (codigo: string, hash: string) =>
      q(
        ENG_A,
        "insert into proj_revisoes (empreendimento_id, codigo, revisao, arquivo_sha256) values ($1, $2, 'R00', $3)",
        [emp, codigo, hash],
      );
    expect(await resultado(ins("HID-001", h))).toBe("ok");
    expect(await resultado(ins("HID-002", h))).toBe("23505"); // outro código, mesmo conteúdo
    expect(await resultado(ins("HID-003", "cd".repeat(32)))).toBe("ok");
    expect(await resultado(ins("HID-004", "nao-e-hash"))).toBe("23514");
    // sem impressão digital (envios antigos) não há trava pelo conteúdo
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into proj_revisoes (empreendimento_id, codigo, revisao) values ($1, 'HID-005', 'R00'), ($1, 'HID-006', 'R00')",
          [emp],
        ),
      ),
    ).toBe("ok");
  });

  it("bucket projetos: membro envia na pasta do empreendimento; outra empresa não", async () => {
    const caminho = `${EMPRESA_A}/${emp}/cartao/foto.jpg`;
    const ins = (u: string, nome: string) =>
      q(u, "insert into storage.objects (bucket_id, name) values ('projetos', $1)", [nome]);
    expect(await resultado(ins(INSP_A, caminho))).toBe("ok");
    expect(await resultado(ins(ADMIN_B, caminho.replace("foto", "b")))).toBe("42501");
    expect(await resultado(ins(INSP_A, `${EMPRESA_A}/${crypto.randomUUID()}/x/y.jpg`))).toBe(
      "42501",
    );
    expect(
      (await q(ADMIN_B, "select 1 from storage.objects where bucket_id = 'projetos'")).rows,
    ).toHaveLength(0);
  });
});
