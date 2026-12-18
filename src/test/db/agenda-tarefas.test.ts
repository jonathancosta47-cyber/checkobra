// @vitest-environment node
// Agenda e Tarefas: quadro da equipe só para membros e gerência, quadro pessoal privado, tarefa
// privada, histórico e notificações por trigger, convite externo respondido só pelo token.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG_A = "22222222-2222-4222-8222-222222222222"; // gerência
const INSP_A = "33333333-3333-4333-8333-333333333333"; // membro da equipe
const FORA_A = "55555555-5555-4555-8555-555555555555"; // mesma empresa, fora da equipe
const ADMIN_B = "44444444-4444-4444-8444-444444444444"; // outra empresa

const um = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0]!;
const resultado = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

let db: PGlite;
let emp = "";
const q = <T = Record<string, unknown>>(u: string | null, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const conta = async (u: string | null, sql: string, p: unknown[] = []) =>
  (await q(u, sql, p)).rows.length;

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${ENG_A}', 'eng@a', now()), ('${INSP_A}', 'insp@a', now()), ('${FORA_A}', 'fora@a', now()),
      ('${ADMIN_B}', 'admin@b', now());
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG_A}', '${EMPRESA_A}', 'Eng A', 'engenheiro'), ('${INSP_A}', '${EMPRESA_A}', 'Insp A', 'inspetor'),
      ('${FORA_A}', '${EMPRESA_A}', 'Fora A', 'inspetor');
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
  for (const p of [INSP_A, FORA_A])
    await db.query(
      "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3)",
      [EMPRESA_A, emp, p],
    );
  // o módulo precisa estar no plano das empresas de teste
  await db.query(
    "insert into plano_modulos (plano_id, modulo_chave) select distinct plano_id, 'tarefas' from plano_modulos on conflict do nothing",
  );
}, 60_000);

let equipe = "";
let quadroEquipe = "";
let listaEquipe = "";
describe("relações para a API (embutir nas consultas)", () => {
  it("as tabelas que a tela embute têm chave estrangeira direta", async () => {
    // o PostgREST só embute por FK: tar_tarefas → tar_quadros/tar_listas, tar_eventos → tar_atas…
    const pares = (
      await db.query<{ de: string; para: string }>(`
        select c.conrelid::regclass::text as de, c.confrelid::regclass::text as para
          from pg_constraint c where c.contype = 'f' and c.conrelid::regclass::text like 'tar_%'`)
    ).rows.map((r) => `${r.de}>${r.para}`);
    for (const p of [
      "tar_tarefas>tar_quadros",
      "tar_tarefas>tar_listas",
      "tar_checklist>tar_tarefas",
      "tar_comentarios>tar_tarefas",
      "tar_anexos>tar_tarefas",
      "tar_atas>tar_eventos",
      "tar_ata_itens>tar_atas",
      "tar_evento_participantes>tar_eventos",
      "tar_equipe_membros>tar_equipes",
    ])
      expect(pares, p).toContain(p);
  });
});

describe("equipes e quadros", () => {
  it("a gerência cria a equipe e o quadro; o inspetor não cria quadro de obra", async () => {
    equipe = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into tar_equipes (nome) values ('Suprimentos') returning id",
        ),
      )
    ).id;
    await q(ENG_A, "insert into tar_equipe_membros (equipe_id, perfil_id) values ($1, $2)", [
      equipe,
      INSP_A,
    ]);
    quadroEquipe = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(tx, "select tar_criar_quadro('equipe', 'Compras', null, $1) as id", [
          equipe,
        ]),
      )
    ).id;
    const ls = (
      await db.query<{ id: string; nome: string; conclusao: boolean }>(
        "select id, nome, conclusao from tar_listas where quadro_id = $1 order by ordem",
        [quadroEquipe],
      )
    ).rows;
    expect(ls.map((l) => l.nome)).toEqual([
      "A fazer",
      "Em andamento",
      "Aguardando terceiros",
      "Em revisão",
      "Concluído",
    ]);
    expect(ls.at(-1)!.conclusao).toBe(true);
    listaEquipe = ls[0]!.id;
    expect(
      await resultado(
        asUser(db, INSP_A, (tx) => tx.query("select tar_criar_quadro('obra', 'X', $1)", [emp])),
      ),
    ).toBe("42501");
  });

  it("quem está fora da equipe não vê o quadro nem as tarefas da equipe", async () => {
    await q(
      INSP_A,
      "insert into tar_tarefas (quadro_id, lista_id, titulo) values ($1, $2, 'Cotar aço')",
      [quadroEquipe, listaEquipe],
    );
    expect(await conta(INSP_A, "select id from tar_quadros where id = $1", [quadroEquipe])).toBe(1);
    expect(await conta(ENG_A, "select id from tar_quadros where id = $1", [quadroEquipe])).toBe(1);
    expect(await conta(FORA_A, "select id from tar_quadros where id = $1", [quadroEquipe])).toBe(0);
    expect(
      await conta(FORA_A, "select id from tar_tarefas where quadro_id = $1", [quadroEquipe]),
    ).toBe(0);
    expect(await conta(ADMIN_B, "select id from tar_equipes")).toBe(0);
    // fora da equipe não cria tarefa no quadro dela
    expect(
      await resultado(
        q(FORA_A, "insert into tar_tarefas (quadro_id, lista_id, titulo) values ($1, $2, 'X')", [
          quadroEquipe,
          listaEquipe,
        ]),
      ),
    ).toBe("42501");
  });

  it("mas o responsável vê a tarefa mesmo fora do quadro (Minhas tarefas)", async () => {
    const t = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into tar_tarefas (quadro_id, lista_id, titulo, responsavel_id) values ($1, $2, 'Aprovar pedido', $3) returning id",
        [quadroEquipe, listaEquipe, FORA_A],
      ),
    );
    expect(await conta(FORA_A, "select id from tar_tarefas where id = $1", [t.id])).toBe(1);
    expect(await conta(FORA_A, "select id from tar_quadros where id = $1", [quadroEquipe])).toBe(0);
  });
});

describe("quadro pessoal e tarefa privada", () => {
  it("o quadro pessoal é só do dono", async () => {
    const meu = (
      await asUser(db, INSP_A, (tx) => um<{ id: string }>(tx, "select tar_meu_quadro() as id"))
    ).id;
    // chamar de novo devolve o mesmo
    expect(
      (await asUser(db, INSP_A, (tx) => um<{ id: string }>(tx, "select tar_meu_quadro() as id")))
        .id,
    ).toBe(meu);
    const lista = (
      await um<{ id: string }>(
        db,
        "select id from tar_listas where quadro_id = $1 order by ordem",
        [meu],
      )
    ).id;
    await q(
      INSP_A,
      "insert into tar_tarefas (quadro_id, lista_id, titulo) values ($1, $2, 'Ligar para o banco')",
      [meu, lista],
    );
    expect(await conta(INSP_A, "select id from tar_tarefas where quadro_id = $1", [meu])).toBe(1);
    expect(await conta(ENG_A, "select id from tar_quadros where id = $1", [meu])).toBe(0);
    expect(await conta(ENG_A, "select id from tar_tarefas where quadro_id = $1", [meu])).toBe(0);
  });

  it("tarefa privada no quadro da obra: só quem criou, o responsável e os seguidores", async () => {
    const quadroObra = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(tx, "select tar_criar_quadro('obra', 'Obra', $1) as id", [emp]),
      )
    ).id;
    const lista = (
      await um<{ id: string }>(
        db,
        "select id from tar_listas where quadro_id = $1 order by ordem",
        [quadroObra],
      )
    ).id;
    await q(
      ENG_A,
      "insert into tar_tarefas (quadro_id, lista_id, titulo) values ($1, $2, 'Pública')",
      [quadroObra, lista],
    );
    await q(
      ENG_A,
      "insert into tar_tarefas (quadro_id, lista_id, titulo, privada, seguidores) values ($1, $2, 'Privada', true, $3)",
      [quadroObra, lista, [INSP_A]],
    );
    const titulos = async (u: string) =>
      (
        await q<{ titulo: string }>(
          u,
          "select titulo from tar_tarefas where quadro_id = $1 order by titulo",
          [quadroObra],
        )
      ).rows.map((r) => r.titulo);
    expect(await titulos(ENG_A)).toEqual(["Privada", "Pública"]);
    expect(await titulos(INSP_A)).toEqual(["Privada", "Pública"]); // seguidor
    expect(await titulos(FORA_A)).toEqual(["Pública"]);
  });
});

describe("histórico e notificações", () => {
  it("atribuir, mudar prazo e concluir geram histórico e avisam (nunca quem fez)", async () => {
    const t = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into tar_tarefas (quadro_id, lista_id, titulo, responsavel_id) values ($1, $2, 'Contrato', $3) returning id",
        [quadroEquipe, listaEquipe, INSP_A],
      ),
    );
    await q(INSP_A, "update tar_tarefas set prazo = '2027-01-10' where id = $1", [t.id]);
    const concluido = (
      await um<{ id: string }>(db, "select id from tar_listas where quadro_id = $1 and conclusao", [
        quadroEquipe,
      ])
    ).id;
    await q(INSP_A, "update tar_tarefas set lista_id = $2 where id = $1", [t.id, concluido]);
    const hist = (
      await q<{ tipo: string }>(
        ENG_A,
        "select tipo from tar_historico where tarefa_id = $1 order by em, tipo",
        [t.id],
      )
    ).rows.map((r) => r.tipo);
    expect(hist).toEqual(expect.arrayContaining(["criada", "prazo", "lista"]));
    const notifInsp = (
      await q<{ tipo: string }>(INSP_A, "select tipo from tar_notificacoes where tarefa_id = $1", [
        t.id,
      ])
    ).rows.map((r) => r.tipo);
    expect(notifInsp).toEqual(["atribuida"]); // o prazo foi ele mesmo que mudou
    const notifEng = (
      await q<{ tipo: string }>(ENG_A, "select tipo from tar_notificacoes where tarefa_id = $1", [
        t.id,
      ])
    ).rows.map((r) => r.tipo);
    expect(notifEng).toEqual(["concluida"]); // ENG é o solicitante
    // ninguém cria notificação pela API
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into tar_notificacoes (empresa_id, perfil_id, tipo, titulo) values ($1, $2, 'mencao', 'x')",
          [EMPRESA_A, ENG_A],
        ),
      ),
    ).toBe("42501");
  });

  it("tarefa para a equipe avisa os membros; @menção avisa o mencionado", async () => {
    const t = await asUser(db, ENG_A, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into tar_tarefas (quadro_id, lista_id, titulo, equipe_id) values ($1, $2, 'Para a equipe', $3) returning id",
        [quadroEquipe, listaEquipe, equipe],
      ),
    );
    expect(
      await conta(
        INSP_A,
        "select id from tar_notificacoes where tarefa_id = $1 and tipo = 'atribuida_equipe'",
        [t.id],
      ),
    ).toBe(1);
    await q(
      INSP_A,
      "insert into tar_comentarios (tarefa_id, texto, mencoes) values ($1, '@Eng A veja', $2)",
      [t.id, [ENG_A]],
    );
    expect(
      await conta(
        ENG_A,
        "select id from tar_notificacoes where tarefa_id = $1 and tipo = 'mencao'",
        [t.id],
      ),
    ).toBe(1);
  });
});

describe("agenda e convite externo", () => {
  let evento = "";
  it("convidado interno recebe o convite e responde; externo ganha token", async () => {
    evento = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into tar_eventos (empreendimento_id, titulo, tipo, inicio, fim) values ($1, 'Reunião de obra', 'reuniao', '2027-01-05 13:00Z', '2027-01-05 14:00Z') returning id",
          [emp],
        ),
      )
    ).id;
    await q(ENG_A, "insert into tar_evento_participantes (evento_id, perfil_id) values ($1, $2)", [
      evento,
      INSP_A,
    ]);
    await q(
      ENG_A,
      "insert into tar_evento_participantes (evento_id, nome, email) values ($1, 'Projetista', 'p@x.com')",
      [evento],
    );
    expect(
      await conta(
        INSP_A,
        "select id from tar_notificacoes where evento_id = $1 and tipo = 'convite'",
        [evento],
      ),
    ).toBe(1);
    await q(INSP_A, "select tar_responder_convite($1, 'aceito')", [evento]);
    expect(
      (
        await um<{ resposta: string }>(
          db,
          "select resposta from tar_evento_participantes where perfil_id = $1",
          [INSP_A],
        )
      ).resposta,
    ).toBe("aceito");
    // quem não é convidado não responde
    expect(
      await resultado(q(ADMIN_B, "select tar_responder_convite($1, 'aceito')", [evento])),
    ).toBe("42501");
  });

  it("externo só responde pelo token; ninguém lê os tokens pela API", async () => {
    const token = (
      await um<{ token: string }>(db, "select token from tar_convites_externos limit 1")
    ).token;
    expect(await resultado(q(ENG_A, "select token from tar_convites_externos"))).toBe("42501");
    expect(await resultado(q(null, "select * from tar_evento_participantes"))).toBe("42501");
    const conv = await asUser(db, null, (tx) =>
      um<{ titulo: string; nome: string }>(tx, "select * from tar_convite_por_token($1)", [token]),
    );
    expect(conv.titulo).toBe("Reunião de obra");
    expect(
      (
        await asUser(db, null, (tx) =>
          um<{ ok: boolean }>(tx, "select tar_responder_convite_externo($1, 'recusado') as ok", [
            token,
          ]),
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await asUser(db, null, (tx) =>
          um<{ ok: boolean }>(tx, "select tar_responder_convite_externo($1, 'aceito') as ok", [
            crypto.randomUUID(),
          ]),
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await um<{ resposta: string }>(
          db,
          "select resposta from tar_evento_participantes where email = 'p@x.com'",
        )
      ).resposta,
    ).toBe("recusado");
    // o organizador é avisado da resposta
    expect(
      await conta(
        ENG_A,
        "select id from tar_notificacoes where evento_id = $1 and tipo = 'resposta_convite'",
        [evento],
      ),
    ).toBe(2);
  });

  it("remarcar sobe a sequência do .ics e avisa os convidados internos", async () => {
    await q(
      ENG_A,
      "update tar_eventos set inicio = '2027-01-06 13:00Z', fim = '2027-01-06 14:00Z' where id = $1",
      [evento],
    );
    expect(
      (
        await um<{ sequencia: number }>(db, "select sequencia from tar_eventos where id = $1", [
          evento,
        ])
      ).sequencia,
    ).toBe(1);
    expect(
      await conta(
        INSP_A,
        "select id from tar_notificacoes where evento_id = $1 and tipo = 'evento_alterado'",
        [evento],
      ),
    ).toBe(1);
    // fora da obra e sem convite, não vê
    expect(await conta(ADMIN_B, "select id from tar_eventos where id = $1", [evento])).toBe(0);
  });

  it("ata em revisão e aprovada avisa os convidados (não quem mudou)", async () => {
    const ata = (
      await asUser(db, ENG_A, (tx) =>
        um<{ id: string }>(tx, "insert into tar_atas (evento_id) values ($1) returning id", [
          evento,
        ]),
      )
    ).id;
    await q(ENG_A, "update tar_atas set status = 'revisao' where id = $1", [ata]);
    await q(ENG_A, "update tar_atas set status = 'aprovada' where id = $1", [ata]);
    const tipos = (
      await q<{ tipo: string }>(
        INSP_A,
        "select tipo from tar_notificacoes where evento_id = $1 and tipo like 'ata_%' order by created_at",
        [evento],
      )
    ).rows.map((r) => r.tipo);
    expect(tipos).toEqual(["ata_revisao", "ata_aprovada"]);
    expect(
      await conta(
        ENG_A,
        "select id from tar_notificacoes where evento_id = $1 and tipo like 'ata_%'",
        [evento],
      ),
    ).toBe(0);
  });

  it("envio automático da semana: a gerência cadastra; lembretes e registros fora da API", async () => {
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into tar_envios_pdf (recorte_tipo, recorte_id, destinatarios) values ('obra', $1, '{diretoria@x.com}')",
          [emp],
        ),
      ),
    ).toBe("ok");
    expect(
      await resultado(
        q(
          INSP_A,
          "insert into tar_envios_pdf (recorte_tipo, recorte_id, destinatarios) values ('obra', $1, '{a@x.com}')",
          [emp],
        ),
      ),
    ).toBe("42501");
    expect(await resultado(q(ENG_A, "select * from tar_lembretes_enviados"))).toBe("42501");
    expect(
      await resultado(
        q(
          ENG_A,
          "insert into tar_envios_email (empresa_id, tipo, status) values ($1, 'x', 'enviado')",
          [EMPRESA_A],
        ),
      ),
    ).toBe("42501");
  });

  it("disponibilidade: mostra o horário ocupado do convidado", async () => {
    const ocup = (
      await q<{ perfil_id: string }>(
        ENG_A,
        "select * from tar_ocupados($1, '2027-01-06 13:30Z', '2027-01-06 15:00Z')",
        [[INSP_A, FORA_A]],
      )
    ).rows.map((r) => r.perfil_id);
    expect(ocup).toEqual([INSP_A]);
  });
});
