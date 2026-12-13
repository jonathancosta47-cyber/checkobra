// @vitest-environment node
// Segurança do Trabalho no banco: modelos semeados, sigilo do CPF e do ASO, situação do
// trabalhador, PT com equipe validada e assinaturas, inspeção com nota e aprovação, paralisação
// grave e iminente com restrição "Segurança" no Prazo, ações com verificação, ocorrência e arquivos.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createSupabaseDb, pgErrorCode } from "./supabase-stub";

const EMPRESA_A = "a0000000-0000-4000-8000-000000000001";
const ENG = "22222222-2222-4222-8222-222222222222";
const TST = "33333333-3333-4333-8333-333333333333";
const ALMOX = "77777777-7777-4777-8777-777777777777";
const FORA = "66666666-6666-4666-8666-666666666666";

let db: PGlite;
let emp = "";
let pav = "";
let tarefa = "";
let empreiteiro = "";
const um = async <T>(tx: Transaction | PGlite, sql: string, p: unknown[] = []) =>
  (await tx.query<T>(sql, p)).rows[0]!;
const q = <T = Record<string, unknown>>(u: string, sql: string, p: unknown[] = []) =>
  asUser(db, u, (tx) => tx.query<T>(sql, p));
const erro = async (p: Promise<unknown>) => (await pgErrorCode(p)) ?? "ok";

async function trabalhador(nome: string, funcao: string, docs: [string, string | null][]) {
  const t = (
    await asUser(db, TST, (tx) =>
      um<{ id: string }>(
        tx,
        "insert into sst_trabalhadores (nome, funcao, empreiteiro_id) values ($1, $2, $3) returning id",
        [nome, funcao, empreiteiro],
      ),
    )
  ).id;
  await q(
    TST,
    "insert into sst_trabalhador_obras (trabalhador_id, empreendimento_id) values ($1, $2)",
    [t, emp],
  );
  for (const [tipo, validade] of docs)
    await q(
      TST,
      "insert into sst_docs_trabalhador (trabalhador_id, tipo, emissao, validade) values ($1, $2, '2024-01-10', $3)",
      [t, tipo, validade],
    );
  return t;
}

beforeAll(async () => {
  db = await createSupabaseDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${ENG}', 'eng@a'), ('${TST}', 'tst@a'), ('${ALMOX}', 'almox@a'),
      ('${FORA}', 'fora@a');
    insert into public.perfis (id, empresa_id, nome, papel) values
      ('${ENG}', '${EMPRESA_A}', 'Eng', 'engenheiro'), ('${TST}', '${EMPRESA_A}', 'Técnico', 'tecnico_seguranca'),
      ('${ALMOX}', '${EMPRESA_A}', 'Almox', 'almoxarife'), ('${FORA}', '${EMPRESA_A}', 'Fora', 'inspetor');
  `);
  emp = (
    await um<{ id: string }>(
      db,
      "select id from empreendimentos where empresa_id = $1 order by nome limit 1",
      [EMPRESA_A],
    )
  ).id;
  await db.query(
    "insert into empreendimento_membros (empresa_id, empreendimento_id, perfil_id) values ($1, $2, $3), ($1, $2, $4)",
    [EMPRESA_A, emp, ALMOX, TST],
  );
  pav = (
    await um<{ id: string }>(
      db,
      "select id from locais where empreendimento_id = $1 and tipo = 'pavimento' limit 1",
      [emp],
    )
  ).id;
  tarefa = (
    await um<{ id: string }>(
      db,
      `insert into lp_tarefas (empresa_id, empreendimento_id, local_id, nome, inicio, termino)
       values ($1, $2, $3, 'Laje', current_date - 2, current_date + 5) returning id`,
      [EMPRESA_A, emp, pav],
    )
  ).id;
  empreiteiro = (
    await um<{ id: string }>(db, "select id from empreiteiros where empresa_id = $1 limit 1", [
      EMPRESA_A,
    ])
  ).id;
  await q(TST, "select sst_preparar()");
  await q(TST, "select sst_preparar()"); // segunda vez não duplica
}, 60_000);

describe("modelos e cadastros", () => {
  it("semeia os 15 temas com referência da NR em cada item, uma vez só", async () => {
    const m = await um<{ n: number; itens: number; sem_ref: number }>(
      db,
      `select count(distinct m.id)::int as n, count(i.id)::int as itens,
              count(i.id) filter (where i.referencia_nr = '')::int as sem_ref
         from sst_modelos m join sst_modelo_itens i on i.modelo_id = m.id where m.empresa_id = $1`,
      [EMPRESA_A],
    );
    expect(m.n).toBe(15);
    expect(m.itens).toBeGreaterThan(70);
    expect(m.sem_ref).toBe(0);
    expect((await q(ALMOX, "select 1 from sst_temas_dds")).rows.length).toBe(15);
    // só a gestão SST edita modelos
    expect(await erro(q(ENG, "insert into sst_modelos (tema, nome) values ('x', 'y')"))).toBe(
      "42501",
    );
  });
});

describe("trabalhadores: sigilo e situação", () => {
  let apto = "";
  let vencido = "";
  it("situação pela função: NR-35 vencida bloqueia o montador", async () => {
    apto = await trabalhador("Ana", "Montador de andaime", [
      ["aso_periodico", "2027-12-01"],
      ["nr18_admissional", "2028-01-01"],
      ["nr06", null],
      ["integracao", null],
      ["nr35", "2028-01-01"],
    ]);
    vencido = await trabalhador("Beto", "Montador de andaime", [
      ["aso_periodico", "2027-12-01"],
      ["nr18_admissional", "2028-01-01"],
      ["nr06", null],
      ["integracao", null],
      ["nr35", "2025-01-01"],
    ]);
    const sem = await trabalhador("Caio", "Servente", []);
    const r = await q<{ trabalhador_id: string; situacao: string; motivos: string[] }>(
      ALMOX,
      "select * from sst_situacoes($1)",
      [[apto, vencido, sem]],
    );
    const s = new Map(r.rows.map((x) => [x.trabalhador_id, x]));
    expect(s.get(apto)!.situacao).toBe("apto");
    expect(s.get(vencido)!.situacao).toBe("bloqueado");
    expect(s.get(vencido)!.motivos).toContain("NR-35 vencido");
    expect(s.get(sem)!.situacao).toBe("pendente");
  });
  it("ASO e CPF só para a gestão SST; quem não é da obra não vê o trabalhador", async () => {
    await q(
      TST,
      "insert into sst_trabalhador_sigilo (trabalhador_id, cpf) values ($1, '52998224725')",
      [apto],
    );
    expect(
      (await q(TST, "select 1 from sst_docs_trabalhador where tipo like 'aso%'")).rows.length,
    ).toBe(2);
    expect(
      (await q(ALMOX, "select 1 from sst_docs_trabalhador where tipo like 'aso%'")).rows,
    ).toHaveLength(0);
    expect(
      (await q(ALMOX, "select 1 from sst_docs_trabalhador where tipo = 'nr35'")).rows.length,
    ).toBe(2);
    expect((await q(ALMOX, "select 1 from sst_trabalhador_sigilo")).rows).toHaveLength(0);
    expect((await q(ENG, "select 1 from sst_trabalhador_sigilo")).rows).toHaveLength(0);
    expect((await q(FORA, "select 1 from sst_trabalhadores")).rows).toHaveLength(0);
    expect((await q(ALMOX, "select 1 from sst_trabalhadores")).rows.length).toBe(3);
    // o almoxarife não cadastra trabalhador nem documento
    expect(await erro(q(ALMOX, "insert into sst_trabalhadores (nome) values ('x')"))).toBe("42501");
  });

  it("PT de altura: bloqueado não entra; emitir exige checklist e assinaturas; só a SST emite", async () => {
    const ins = `insert into sst_pts (empreendimento_id, tipo, servico, inicio, fim, checklist)
                 values ($1, 'altura', 'Montagem de andaime', now(), now() + interval '8 hours',
                         '[{"texto":"Ancoragem inspecionada","ok":false}]') returning id`;
    expect(await erro(q(ENG, ins, [emp]))).toBe("42501");
    const pt = (await asUser(db, TST, (tx) => um<{ id: string }>(tx, ins, [emp]))).id;
    expect(
      await erro(
        q(TST, "insert into sst_pt_equipe (pt_id, trabalhador_id) values ($1, $2)", [pt, vencido]),
      ),
    ).toBe("23514");
    await q(TST, "insert into sst_pt_equipe (pt_id, trabalhador_id) values ($1, $2)", [pt, apto]);
    expect(await erro(q(TST, "update sst_pts set status = 'emitida' where id = $1", [pt]))).toBe(
      "23514",
    );
    await q(
      TST,
      `update sst_pts set checklist = '[{"texto":"Ancoragem inspecionada","ok":true}]' where id = $1`,
      [pt],
    );
    expect(await erro(q(TST, "update sst_pts set status = 'emitida' where id = $1", [pt]))).toBe(
      "23514",
    );
    const ass = JSON.stringify({
      emitente: { nome: "Téc", imagem: "data:" },
      executante: { nome: "Ana", imagem: "data:" },
      responsavel: { nome: "Eng", imagem: "data:" },
    });
    await q(TST, "update sst_pts set assinaturas = $2::jsonb, status = 'emitida' where id = $1", [
      pt,
      ass,
    ]);
    expect(
      (await um<{ s: string }>(db, "select status as s from sst_pts where id = $1", [pt])).s,
    ).toBe("emitida");
    expect(await erro(q(TST, "update sst_pts set servico = 'outro' where id = $1", [pt]))).toBe(
      "22023",
    );
    await q(TST, "update sst_pts set status = 'encerrada', encerramento = 'Ok' where id = $1", [
      pt,
    ]);
  });
});

describe("inspeção, paralisação e ações", () => {
  let insp = "";
  let grave = "";
  it("engenheiro inspeciona e conclui (nota calculada); só a SST aprova", async () => {
    insp = (
      await asUser(db, ENG, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sst_inspecoes (empreendimento_id, tema, modelo_nome, local_id, inspetor_id) values ($1, 'altura', 'Trabalho em altura', $2, $3) returning id",
          [emp, pav, ENG],
        ),
      )
    ).id;
    for (const [k, r, g] of [
      [1, "C", null],
      [2, "C", null],
      [3, "NC", "grave_iminente"],
      [4, "NA", null],
    ] as const)
      await q(
        ENG,
        "insert into sst_respostas (inspecao_id, ordem, texto, referencia_nr, resultado, gravidade) values ($1, $2, $3, 'NR-35', $4, $5)",
        [insp, k, `Item ${k}`, r, g],
      );
    grave = (
      await um<{ id: string }>(
        db,
        "select id from sst_respostas where inspecao_id = $1 and resultado = 'NC'",
        [insp],
      )
    ).id;
    await q(ENG, "update sst_inspecoes set status = 'concluida' where id = $1", [insp]);
    expect(
      (
        await um<{ n: string }>(db, "select nota::text as n from sst_inspecoes where id = $1", [
          insp,
        ])
      ).n,
    ).toBe("66.7");
    // concluída: o engenheiro não mexe mais; não aprova
    expect(
      await erro(q(ENG, "update sst_inspecoes set status = 'aprovada' where id = $1", [insp])),
    ).toBe("ok");
    expect(
      (await um<{ s: string }>(db, "select status as s from sst_inspecoes where id = $1", [insp]))
        .s,
    ).toBe("concluida");
    await q(TST, "update sst_inspecoes set status = 'aprovada' where id = $1", [insp]);
    expect(
      (await um<{ s: string }>(db, "select status as s from sst_inspecoes where id = $1", [insp]))
        .s,
    ).toBe("aprovada");
  });
  it("grave e iminente: paralisação abre restrição Segurança na tarefa do pavimento; a SST libera", async () => {
    const p = (
      await asUser(db, ENG, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sst_paralisacoes (empreendimento_id, inspecao_id, resposta_id, local_id, descricao) values ($1, $2, $3, $4, 'Sem guarda-corpo') returning id",
          [emp, insp, grave, pav],
        ),
      )
    ).id;
    const r = await um<{ tipo: string; concluida_em: string | null; tarefa_id: string }>(
      db,
      "select tipo, concluida_em, tarefa_id from lp_restricoes where sst_paralisacao_id = $1",
      [p],
    );
    expect(r).toMatchObject({ tipo: "seguranca", concluida_em: null, tarefa_id: tarefa });
    expect(
      await erro(q(ENG, "update sst_paralisacoes set liberada_em = now() where id = $1", [p])),
    ).toBe("ok");
    expect(
      (
        await um<{ l: string | null }>(
          db,
          "select liberada_em as l from sst_paralisacoes where id = $1",
          [p],
        )
      ).l,
    ).toBeNull();
    await q(TST, "update sst_paralisacoes set liberada_em = now() where id = $1", [p]);
    expect(
      (
        await um<{ c: string | null }>(
          db,
          "select concluida_em as c from lp_restricoes where sst_paralisacao_id = $1",
          [p],
        )
      ).c,
    ).not.toBeNull();
  });
  it("ação: correção exige foto; só a SST verifica", async () => {
    const a = (
      await asUser(db, ENG, (tx) =>
        um<{ id: string }>(
          tx,
          "insert into sst_acoes (empreendimento_id, origem, resposta_id, descricao, empreiteiro_id, prazo) values ($1, 'inspecao', $2, 'Instalar guarda-corpo', $3, current_date) returning id",
          [emp, grave, empreiteiro],
        ),
      )
    ).id;
    expect(
      await erro(
        q(ENG, "update sst_acoes set status = 'aguardando_verificacao' where id = $1", [a]),
      ),
    ).toBe("23514");
    await q(
      ENG,
      "update sst_acoes set status = 'aguardando_verificacao', correcao_fotos = '{x.jpg}' where id = $1",
      [a],
    );
    expect(await erro(q(ENG, "update sst_acoes set status = 'concluida' where id = $1", [a]))).toBe(
      "42501",
    );
    await q(TST, "update sst_acoes set status = 'concluida' where id = $1", [a]);
    expect(
      (
        await um<{ v: string | null }>(
          db,
          "select verificada_por::text as v from sst_acoes where id = $1",
          [a],
        )
      ).v,
    ).toBe(TST);
  });
});

describe("ocorrência e arquivos", () => {
  it("qualquer um da obra registra; acidente só encerra com causa raiz e pela SST", async () => {
    const o = (
      await asUser(db, ALMOX, (tx) =>
        um<{ id: string; numero: number }>(
          tx,
          "insert into sst_ocorrencias (empreendimento_id, tipo, descricao, registrado_por) values ($1, 'acidente_sem_afastamento', 'Corte na mão', $2) returning id, numero",
          [emp, ALMOX],
        ),
      )
    ).id;
    expect(
      await erro(q(TST, "update sst_ocorrencias set status = 'encerrada' where id = $1", [o])),
    ).toBe("23514");
    await q(
      TST,
      `update sst_ocorrencias set investigacao = '{"causa_raiz":"Luva inadequada"}' where id = $1`,
      [o],
    );
    expect(
      await erro(q(ENG, "update sst_ocorrencias set status = 'encerrada' where id = $1", [o])),
    ).toBe("42501");
    await q(TST, "update sst_ocorrencias set status = 'encerrada' where id = $1", [o]);
    expect(
      await erro(q(ALMOX, "update sst_ocorrencias set descricao = 'x' where id = $1", [o])),
    ).toBe("ok");
    expect(
      (await um<{ d: string }>(db, "select descricao as d from sst_ocorrencias where id = $1", [o]))
        .d,
    ).toBe("Corte na mão");
  });
  it("bucket sst: pasta saude só para a SST; outra empresa nunca", async () => {
    const ok = async (u: string, nome: string) =>
      (
        await asUser(db, u, (tx) =>
          um<{ v: boolean }>(tx, "select public.sst_pode_arquivo($1, true) as v", [nome]),
        )
      ).v;
    expect(await ok(TST, `${EMPRESA_A}/${emp}/saude/aso.pdf`)).toBe(true);
    expect(await ok(ALMOX, `${EMPRESA_A}/${emp}/saude/aso.pdf`)).toBe(false);
    expect(await ok(ALMOX, `${EMPRESA_A}/${emp}/dds/foto.jpg`)).toBe(true);
    expect(await ok(TST, `b0000000-0000-4000-8000-000000000002/${emp}/x.jpg`)).toBe(false);
  });
});

describe("indicadores e Modo TV", () => {
  it("indicadores agregados para quem vê a obra; TV sem login pelo token; revogado não abre", async () => {
    const ind = (
      await asUser(db, ALMOX, (tx) =>
        um<{ i: Record<string, unknown> }>(tx, "select sst_indicadores($1) as i", [emp]),
      )
    ).i;
    expect(ind["acoes_abertas"]).toBe(0);
    expect(ind["paralisacoes"]).toBe(0);
    expect(ind["bloqueados"]).toBe(1);
    expect(Number(ind["conformidade_30d"])).toBe(66.7);
    expect(typeof ind["dias_sem_acidente"]).toBe("number");
    expect(
      (
        await asUser(db, FORA, (tx) =>
          um<{ i: unknown }>(tx, "select sst_indicadores($1) as i", [emp]),
        )
      ).i,
    ).toBeNull();
    // só a gestão SST cria o link
    expect(
      await erro(q(ALMOX, "insert into sst_tv_links (empreendimento_id) values ($1)", [emp])),
    ).toBe("42501");
    const l = await asUser(db, TST, (tx) =>
      um<{ id: string; token: string }>(
        tx,
        "insert into sst_tv_links (empreendimento_id, nome) values ($1, 'Portaria') returning id, token",
        [emp],
      ),
    );
    const tv = (
      await asUser(db, null, (tx) =>
        um<{ d: { nome: string; indicadores: Record<string, unknown> } }>(
          tx,
          "select sst_tv_dados($1) as d",
          [l.token],
        ),
      )
    ).d;
    expect(tv.nome).toBe("Portaria");
    expect(tv.indicadores["bloqueados"]).toBe(1);
    expect(JSON.stringify(tv)).not.toContain("Beto");
    await q(TST, "update sst_tv_links set revogado_em = now() where id = $1", [l.id]);
    expect(
      (
        await asUser(db, null, (tx) =>
          um<{ d: unknown }>(tx, "select sst_tv_dados($1) as d", [l.token]),
        )
      ).d,
    ).toBeNull();
  });
});
