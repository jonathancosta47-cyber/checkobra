// @vitest-environment node
import { expect, it } from "vitest";
import { aplicarMigrations, createSupabaseDb } from "./supabase-stub";
it("preenche substituido com aprovados já existentes", async () => {
  const db = await createSupabaseDb({ ate: "20261206000100" });
  const emp = (await db.query<{ id: string }>("select id from empreendimentos limit 1")).rows[0]!
    .id;
  await db.exec(`insert into orcamentos (empresa_id, empreendimento_id, nome, versao) select empresa_id, id, 'A', 1 from empreendimentos where id = '${emp}';
    insert into orcamentos (empresa_id, empreendimento_id, nome, versao) select empresa_id, id, 'A', 2 from empreendimentos where id = '${emp}';
`);
  // cada aprovação numa transação (o banco grava aprovado_em = now())
  await db.exec("update orcamentos set status = 'aprovado' where versao = 1");
  await new Promise((r) => setTimeout(r, 20));
  await db.exec("update orcamentos set status = 'aprovado' where versao = 2");
  await aplicarMigrations(db, { desde: "20261206000100" });
  const r = await db.query<{ versao: number; substituido: boolean }>(
    "select versao, substituido from orcamentos order by versao",
  );
  expect(r.rows).toEqual([
    { versao: 1, substituido: true },
    { versao: 2, substituido: false },
  ]);
}, 60_000);
