// @vitest-environment node
// AT — Assistência Técnica: cópia das OS antigas, numeração, fluxo de status validado no banco,
// linha do tempo automática, permissões (ver/criar/editar/apagar), custos só para a gerência e
// fotos no storage.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { aplicarMigrations, asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ADMIN_A = "11111111-1111-4111-8111-111111111111";
const ENG_A = "22222222-2222-4222-8222-222222222222";
const INSP_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";
const INSP2_A = "66666666-6666-4666-8666-666666666666";
const OS_COM_LOCAL = "0a000000-0000-4000-8000-0000000000a1";
const OS_SEM_LOCAL = "0a000000-0000-4000-8000-0000000000a2";
const COPIA = "20261204000200";
const APAGA_OS = "20261205000200";

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const count = async (tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  Number(
    (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n,
  );
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
let unidade = "";

beforeAll(async () => {
  // banco como estava antes da cópia, com 2 OS antigas
  db = await createSupabaseDb({ ate: COPIA });
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ADMIN_A}', 'admin@a', now()), ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()),
      ('${ADMIN_B}', 'admin@b', now()), ('${INSP2_A}', 'insp2@a', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ADMIN_A}', '${EMPRESA_A}', 'Admin A', 'admin_empresa'), ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'),
      ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'), ('${INSP2_A}', '${EMPRESA_A}', 'Insp 2', 'inspetor');
  `);
  const b = await um<{ id: string }>(db, "select id from empresas where id <> $1 limit 1", [
    EMPRESA_A,
  ]);
  await db.query(
    "insert into perfis (id, empresa_id, nome, papel) values ($1, $2, 'Admin B', 'admin_empresa')",
    [ADMIN_B, b.id],
  );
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
  // o inspetor 2 não enxerga o empreendimento (só os liberados), o inspetor 1 sim
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
    [EMPRESA_A, emp, INSP_A],
  );
  const dados = {
    client: {
      name: "Maria Souza",
      phone: "11 99999-0000",
      email: "m@x",
      document: "123",
      address: "Apto 101",
    },
    equipment: "Banheiro social",
    problem: "Infiltração no teto",
    service: "Troca do rejunte",
    technician: "Carlos",
    value: "350,00",
    photos: [],
    signature: "data:image/png;base64,AAA",
    signedBy: "Maria Souza",
    checks: [{ text: "Teste de estanqueidade", result: "C" }],
  };
  await db.query(
    `insert into ordens_servico (id, empresa_id, empreendimento_id, local_id, numero, status, dados, criado_por)
     values ($1, $2, $3, $4, 0, 'em_andamento', $5, $6)`,
    [OS_COM_LOCAL, EMPRESA_A, emp, unidade, JSON.stringify(dados), ENG_A],
  );
  await db.query(
    `insert into ordens_servico (id, empresa_id, empreendimento_id, numero, status, dados) values ($1, $2, $3, 0, 'aberta', '{}')`,
    [OS_SEM_LOCAL, EMPRESA_A, emp],
  );
  // até antes de apagar ordens_servico (a trava dessa migration é testada abaixo)
  await aplicarMigrations(db, { desde: COPIA, ate: APAGA_OS });
}, 60_000);

describe("cópia das OS antigas", () => {
  it("copia com o mesmo id e número, mapeia os campos e não apaga ordens_servico", async () => {
    expect(await count(db, "select 1 from ordens_servico")).toBe(2);
    expect(await count(db, "select 1 from at_chamados")).toBe(1); // a OS sem local fica de fora
    const c = await um<Record<string, unknown>>(db, "select * from at_chamados where id = $1", [
      OS_COM_LOCAL,
    ]);
    const os = await um<{ numero: number }>(db, "select numero from ordens_servico where id = $1", [
      OS_COM_LOCAL,
    ]);
    expect(c).toMatchObject({
      numero: os.numero,
      status: "em_execucao",
      parecer: "procedente",
      solicitante_nome: "Maria Souza",
      solicitante_telefone: "11 99999-0000",
      descricao: "Banheiro social\nInfiltração no teto",
      solucao: "Troca do rejunte",
      responsavel_nome: "Carlos",
      aceite_assinatura: "data:image/png;base64,AAA",
      aceite_nome: "Maria Souza",
      origem_os_id: OS_COM_LOCAL,
      local_id: unidade,
    });
    expect(c["checklist"]).toEqual([{ text: "Teste de estanqueidade", result: "C" }]);
    expect((c["dados_legado"] as { value: string }).value).toBe("350,00");
  });
  it("rodar de novo não duplica", async () => {
    await db.exec(
      readFileSync(
        path.join(process.cwd(), "supabase", "migrations", "20261204000200_at_copiar_os.sql"),
        "utf8",
      ),
    );
    expect(await count(db, "select 1 from at_chamados")).toBe(1);
  });
});

const novo = (u: string, extra = "") =>
  asUser(db, u, (tx) =>
    um<{ id: string; numero: number }>(
      tx,
      `insert into at_chamados (empreendimento_id, local_id, solicitante_nome, descricao${extra ? ", " + extra.split("=")[0] : ""})
       values ($1, $2, 'João', 'Porta empenada'${extra ? ", " + extra.split("=")[1] : ""}) returning id, numero`,
      [emp, unidade],
    ),
  );
const mudar = (u: string, id: string, sets: string) =>
  asUser(db, u, (tx) => tx.query(`update at_chamados set ${sets} where id = $1`, [id]));

describe("numeração e fluxo", () => {
  it("numera depois do maior número (inclusive o da OS copiada) e começa aberto", async () => {
    const maior = await um<{ n: number }>(db, "select max(numero) as n from at_chamados");
    const c = await novo(INSP_A);
    expect(c.numero).toBe(maior.n + 1);
    expect(await resultado(novo(INSP_A, "status='triagem'"))).toBe("23514");
  });

  it("valida cada passo, grava as datas e a linha do tempo", async () => {
    const { id } = await novo(ENG_A);
    expect(await resultado(mudar(ENG_A, id, "status = 'em_execucao'"))).toBe("23514"); // pulou etapas
    expect(await resultado(mudar(ENG_A, id, "status = 'triagem'"))).toBe("ok");
    expect(await resultado(mudar(ENG_A, id, "status = 'visita_agendada'"))).toBe("23514"); // sem data
    expect(
      await resultado(
        mudar(
          ENG_A,
          id,
          "status = 'visita_agendada', visita_agendada_para = now() + interval '1 day'",
        ),
      ),
    ).toBe("ok");
    expect(await resultado(mudar(ENG_A, id, "status = 'vistoriado'"))).toBe("23514"); // sem parecer
    expect(
      await resultado(
        mudar(ENG_A, id, "status = 'vistoriado', parecer = 'improcedente', causa = 'mau_uso'"),
      ),
    ).toBe("ok");
    expect(await resultado(mudar(ENG_A, id, "status = 'em_execucao'"))).toBe("23514"); // improcedente não executa
    expect(await resultado(mudar(ENG_A, id, "status = 'improcedente'"))).toBe("23514"); // sem justificativa
    expect(
      await resultado(
        mudar(ENG_A, id, "status = 'improcedente', justificativa = 'Dano por impacto na porta'"),
      ),
    ).toBe("ok");
    const c = await um<Record<string, string | null>>(
      db,
      "select triagem_em, vistoriado_em, encerrado_em from at_chamados where id = $1",
      [id],
    );
    expect(c["triagem_em"] && c["vistoriado_em"] && c["encerrado_em"]).toBeTruthy();
    const ev = await db.query<{ status_para: string; comentario: string; autor_id: string }>(
      "select status_para, comentario, autor_id from at_eventos where chamado_id = $1 order by created_at, status_para",
      [id],
    );
    expect(ev.rows.map((e) => e.status_para).sort()).toEqual([
      "improcedente",
      "triagem",
      "visita_agendada",
      "vistoriado",
    ]);
    expect(ev.rows.find((e) => e.status_para === "improcedente")!.comentario).toBe(
      "Dano por impacto na porta",
    );
    expect(ev.rows.every((e) => e.autor_id === ENG_A)).toBe(true);
    // encerrado: só o admin altera
    expect(await resultado(mudar(ENG_A, id, "descricao = 'x'"))).toBe("42501");
    expect(await resultado(mudar(ADMIN_A, id, "descricao = 'x'"))).toBe("ok");
  });

  it("execução, aceite recusado e conclusão com assinatura", async () => {
    const { id } = await novo(ENG_A);
    await mudar(ENG_A, id, "status = 'triagem'");
    await mudar(ENG_A, id, "status = 'vistoriado', parecer = 'procedente', causa = 'execucao'");
    expect(await resultado(mudar(ENG_A, id, "status = 'em_execucao'"))).toBe("ok");
    expect(await resultado(mudar(ENG_A, id, "status = 'aguardando_aceite'"))).toBe("ok");
    expect(await resultado(mudar(ENG_A, id, "status = 'em_execucao'"))).toBe("ok"); // cliente recusou
    await mudar(ENG_A, id, "status = 'aguardando_aceite'");
    expect(await resultado(mudar(ENG_A, id, "status = 'concluido'"))).toBe("23514"); // sem assinatura
    expect(
      await resultado(
        mudar(
          ENG_A,
          id,
          "status = 'concluido', aceite_assinatura = 'data:x', aceite_nome = 'João'",
        ),
      ),
    ).toBe("ok");
    const c = await um<{ concluido_em: string | null; aceite_em: string | null }>(
      db,
      "select concluido_em, aceite_em from at_chamados where id = $1",
      [id],
    );
    expect(c.concluido_em && c.aceite_em).toBeTruthy();
  });
});

describe("permissões", () => {
  it("edita quem criou, o responsável e a gerência; apaga só a gerência; outra empresa não vê", async () => {
    const { id } = await novo(INSP_A);
    expect(await resultado(mudar(INSP_A, id, "descricao = 'Porta empenada no quarto'"))).toBe("ok");
    // outro inspetor (liberado no empreendimento) não edita até virar responsável
    await db
      .query(
        "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
        [EMPRESA_A, emp, INSP2_A],
      )
      .catch(() => undefined);
    const antes = await asUser(db, INSP2_A, (tx) =>
      tx.query(`update at_chamados set descricao = 'y' where id = $1 returning id`, [id]),
    );
    expect(antes.rows).toHaveLength(0);
    await mudar(ENG_A, id, `responsavel_id = '${INSP2_A}'`);
    const depois = await asUser(db, INSP2_A, (tx) =>
      tx.query(`update at_chamados set descricao = 'y' where id = $1 returning id`, [id]),
    );
    expect(depois.rows).toHaveLength(1);
    const apagouInsp = await asUser(db, INSP_A, (tx) =>
      tx.query("delete from at_chamados where id = $1 returning id", [id]),
    );
    expect(apagouInsp.rows).toHaveLength(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select 1 from at_chamados"))).toBe(0);
    expect(await asUser(db, ADMIN_B, (tx) => count(tx, "select 1 from at_eventos"))).toBe(0);
    const apagouEng = await asUser(db, ENG_A, (tx) =>
      tx.query("delete from at_chamados where id = $1 returning id", [id]),
    );
    expect(apagouEng.rows).toHaveLength(1);
  });

  it("comentário em nome próprio; custos só para admin e engenheiro", async () => {
    const { id } = await novo(INSP_A);
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query(
            "insert into at_eventos (chamado_id, comentario) values ($1, 'Cliente ligou de novo')",
            [id],
          ),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query(
            `insert into at_eventos (chamado_id, comentario, autor_id) values ($1, 'x', '${ENG_A}')`,
            [id],
          ),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query("insert into at_custos (chamado_id, material) values ($1, 10)", [id]),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query(
            "insert into at_custos (chamado_id, material, mao_de_obra) values ($1, 120.50, 300)",
            [id],
          ),
        ),
      ),
    ).toBe("ok");
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select 1 from at_custos"))).toBe(0);
    expect(await asUser(db, ENG_A, (tx) => count(tx, "select 1 from at_custos"))).toBe(1);
  });

  it("configuração: todos leem, só a gerência altera", async () => {
    expect(
      await resultado(
        asUser(db, ENG_A, (tx) =>
          tx.query("insert into at_sistemas (nome, prazo_anos) values ('Impermeabilização', 5)"),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query("insert into at_sistemas (nome, prazo_anos) values ('Pintura', 2)"),
        ),
      ),
    ).toBe("42501");
    expect(await asUser(db, INSP_A, (tx) => count(tx, "select 1 from at_sistemas"))).toBe(1);
    expect(
      await resultado(
        asUser(db, ADMIN_A, (tx) =>
          tx.query(
            "insert into at_sla (prioridade, atendimento_valor, atendimento_unidade, solucao_valor, solucao_unidade) values ('urgente', 24, 'horas', 2, 'dias_uteis')",
          ),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) => tx.query("update at_sla set solucao_valor = 9 returning 1")),
      ),
    ).toBe("ok"); // não altera nada
    expect((await um<{ v: number }>(db, "select solucao_valor as v from at_sla")).v).toBe(2);
  });

  it("fotos: caminho do próprio chamado no bucket at-fotos", async () => {
    const { id } = await novo(INSP_A);
    const caminho = `${EMPRESA_A}/${emp}/${id}/foto.jpg`;
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query(
            "insert into storage.objects (bucket_id, name, owner_id) values ('at-fotos', $1, $2)",
            [caminho, INSP_A],
          ),
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query(
            "insert into storage.objects (bucket_id, name, owner_id) values ('at-fotos', $1, $2)",
            [`${EMPRESA_A}/${emp}/${crypto.randomUUID()}/x.jpg`, INSP_A],
          ),
        ),
      ),
    ).toBe("42501");
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) =>
          tx.query("insert into at_fotos (chamado_id, fase, caminho) values ($1, 'antes', $2)", [
            id,
            caminho,
          ]),
        ),
      ),
    ).toBe("ok");
    expect(
      await asUser(db, ADMIN_B, (tx) =>
        count(tx, "select 1 from storage.objects where bucket_id = 'at-fotos'"),
      ),
    ).toBe(0);
  });
});

describe("fim das OS antigas", () => {
  it("não apaga nada se houver OS sem cópia; com todas copiadas, apaga a tabela", async () => {
    const sql = readFileSync(
      path.join(
        process.cwd(),
        "supabase",
        "migrations",
        "20261205000200_apagar_ordens_servico.sql",
      ),
      "utf8",
    );
    // a OS sem local não foi copiada: a trava impede apagar
    expect(await pgErrorCode(db.exec(sql))).not.toBeNull();
    expect(await count(db, "select 1 from ordens_servico")).toBe(2);
    await db.query("delete from ordens_servico where id = $1", [OS_SEM_LOCAL]);
    await db.exec(sql);
    const t = await um<{ t: string | null }>(
      db,
      "select to_regclass('public.ordens_servico')::text as t",
    );
    expect(t.t).toBeNull();
    expect(await count(db, "select 1 from at_chamados where origem_os_id is not null")).toBe(1);
  });
});
