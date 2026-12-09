-- Vínculo automático cronograma × tarefas e Gestão à Vista.
-- O cronograma (Gantt/importação) e as tarefas do Last Planner são as mesmas lp_tarefas: o
-- "vínculo" é a identidade da linha. Esta migration acrescenta:
--  • lp_tarefas.uid_externo: UID do MS Project (reimportar casa a mesma linha e não perde avanços);
--  • lp_tarefas.torre / pavimento / atividade_chave: chaves normalizadas calculadas no app
--    (src/lib/vinculo-cronograma.ts); chave_manual = corrigidas à mão (o "Revincular" não mexe);
--  • lp_tarefas.fora_do_cronograma_em: o item sumiu numa reimportação (a tarefa fica, sem vínculo);
--  • lp_vinculo_regras: de/para de nomes de atividade e textos de pavimento, por obra;
--  • lp_vincular(item, tarefa): funde uma tarefa do Prazo num item do cronograma;
--  • gv_links + gv_dados(token): link de TV só leitura da Gestão à Vista;
--  • módulo "gestao_vista" no catálogo (liberado nos planos que já têm o Last Planner).

-- ───────────── chaves do vínculo nas tarefas ─────────────

alter table public.lp_tarefas
  add column uid_externo text check (uid_externo is null or length(uid_externo) between 1 and 64),
  add column torre text not null default '',
  add column pavimento text not null default '',
  add column atividade_chave text not null default '',
  add column chave_manual boolean not null default false,
  add column fora_do_cronograma_em timestamptz;
create unique index lp_tarefas_uid_externo on public.lp_tarefas (empreendimento_id, uid_externo)
  where uid_externo is not null;
create index lp_tarefas_chave_vinculo on public.lp_tarefas (empreendimento_id, torre, pavimento, atividade_chave)
  where atividade_chave <> '';

-- quem não é admin/engenheiro continua sem mexer na programação (agora também no vínculo)
create or replace function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso, new.codigo_sequencia, new.origem, new.importacao_id, new.pai_id, new.ordem_eap, new.tipo, new.duracao_dias, new.uid_externo, new.torre, new.pavimento, new.atividade_chave, new.chave_manual, new.fora_do_cronograma_em)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso, old.codigo_sequencia, old.origem, old.importacao_id, old.pai_id, old.ordem_eap, old.tipo, old.duracao_dias, old.uid_externo, old.torre, old.pavimento, old.atividade_chave, old.chave_manual, old.fora_do_cronograma_em) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;

-- ───────────── regras de de/para ─────────────

create table public.lp_vinculo_regras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  tipo text not null check (tipo in ('atividade', 'pavimento')),
  de text not null check (length(trim(de)) between 1 and 200), -- texto normalizado (sem acento, minúsculo)
  para text not null check (length(trim(para)) between 1 and 200),
  criada_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (empreendimento_id, tipo, de),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);

-- ───────────── links de TV ─────────────

create table public.gv_links (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  torre text not null default '',
  nome text not null default '' check (length(nome) <= 80),
  token text not null default public.novo_token_publico() unique check (length(token) >= 32),
  expira_em timestamptz,
  revogado_em timestamptz,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index gv_links_emp on public.gv_links (empresa_id, empreendimento_id);

-- ───────────── RLS ─────────────

revoke all on public.lp_vinculo_regras, public.gv_links from anon, authenticated;
grant select, insert, update, delete on public.lp_vinculo_regras, public.gv_links to authenticated;
grant all on public.lp_vinculo_regras, public.gv_links to service_role;
alter table public.lp_vinculo_regras enable row level security;
alter table public.gv_links enable row level security;

-- regras: quem vê a obra lê; admin/engenheiro grava (igual às lp_*)
create policy lp_vinculo_regras_ver on public.lp_vinculo_regras for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_vinculo_regras_gravar on public.lp_vinculo_regras for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id));

-- links de TV: só a gerência vê, cria e revoga (o token é segredo)
create policy gv_links_gerencia on public.gv_links for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id));

-- plataforma SaaS
create policy plat_ler on public.lp_vinculo_regras as restrictive for select to authenticated using ((select public.meu_modulo_contratado('planejamento')));
create policy plat_inserir on public.lp_vinculo_regras as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo('planejamento')));
create policy plat_alterar on public.lp_vinculo_regras as restrictive for update to authenticated using ((select public.posso_gravar_modulo('planejamento'))) with check ((select public.posso_gravar_modulo('planejamento')));
create policy plat_apagar on public.lp_vinculo_regras as restrictive for delete to authenticated using ((select public.posso_gravar_modulo('planejamento')));
create policy plat_ler on public.gv_links as restrictive for select to authenticated using ((select public.meu_modulo_contratado('gestao_vista')));
create policy plat_inserir on public.gv_links as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo('gestao_vista')));
create policy plat_alterar on public.gv_links as restrictive for update to authenticated using ((select public.posso_gravar_modulo('gestao_vista'))) with check ((select public.posso_gravar_modulo('gestao_vista')));
create policy plat_apagar on public.gv_links as restrictive for delete to authenticated using ((select public.posso_gravar_modulo('gestao_vista')));

-- ───────────── fundir tarefa do Prazo num item do cronograma ─────────────

-- A tarefa (com a execução: avanços, restrições, FVS...) assume o lugar do item: UID, datas, EAP
-- e dependências. O item, que precisa estar sem execução, é apagado. Roda com os direitos de quem
-- chama (RLS e o trigger de campos valem: só admin/engenheiro).
create function public.lp_vincular(p_item uuid, p_tarefa uuid) returns void
language plpgsql set search_path = '' as $$
declare
  i public.lp_tarefas;
  t public.lp_tarefas;
begin
  select * into i from public.lp_tarefas where id = p_item for update;
  select * into t from public.lp_tarefas where id = p_tarefa for update;
  if i.id is null or t.id is null then
    raise exception 'Tarefa não encontrada' using errcode = 'P0002';
  end if;
  if i.id = t.id or i.empreendimento_id <> t.empreendimento_id then
    raise exception 'O item e a tarefa precisam ser da mesma obra' using errcode = '22023';
  end if;
  if i.tipo = 'resumo' or t.tipo = 'resumo' then
    raise exception 'Tarefa-resumo não se vincula' using errcode = '22023';
  end if;
  if t.uid_externo is not null and t.fora_do_cronograma_em is null then
    raise exception 'A tarefa já está vinculada a outro item do cronograma' using errcode = '22023';
  end if;
  if exists (select 1 from public.lp_avancos a where a.tarefa_id = i.id) then
    raise exception 'O item do cronograma já tem avanços: vincule a partir dele' using errcode = '22023';
  end if;

  -- dependências do item passam para a tarefa (sem duplicar nem criar laço consigo mesma)
  update public.lp_dependencias d set antecessora_id = t.id
   where d.antecessora_id = i.id and d.sucessora_id <> t.id
     and not exists (select 1 from public.lp_dependencias x where x.antecessora_id = t.id and x.sucessora_id = d.sucessora_id);
  update public.lp_dependencias d set sucessora_id = t.id
   where d.sucessora_id = i.id and d.antecessora_id <> t.id
     and not exists (select 1 from public.lp_dependencias x where x.sucessora_id = t.id and x.antecessora_id = d.antecessora_id);
  -- linha de base do item vale para a tarefa
  update public.lp_linha_base_tarefas b set tarefa_id = t.id
   where b.tarefa_id = i.id
     and not exists (select 1 from public.lp_linha_base_tarefas x where x.linha_base_id = b.linha_base_id and x.tarefa_id = t.id);

  delete from public.lp_tarefas where id = i.id; -- libera o UID (índice único)
  update public.lp_tarefas set
    uid_externo = i.uid_externo,
    inicio = i.inicio,
    termino = i.termino,
    duracao_dias = i.duracao_dias,
    pai_id = i.pai_id,
    ordem_eap = i.ordem_eap,
    tipo = i.tipo,
    importacao_id = coalesce(i.importacao_id, t.importacao_id),
    torre = case when t.chave_manual then t.torre else i.torre end,
    pavimento = case when t.chave_manual then t.pavimento else i.pavimento end,
    atividade_chave = case when t.chave_manual then t.atividade_chave else i.atividade_chave end,
    fora_do_cronograma_em = null
  where id = t.id;
end $$;
revoke execute on function public.lp_vincular(uuid, uuid) from public, anon;
grant execute on function public.lp_vincular(uuid, uuid) to authenticated;

-- ───────────── leitura da TV pelo token ─────────────

create function public.gv_dados(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.gv_links;
  v_base uuid;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into l from public.gv_links
   where token = p_token and revogado_em is null and (expira_em is null or expira_em > now());
  if l.id is null or not public.modulo_liberado(l.empresa_id, 'gestao_vista') then return null; end if;
  select b.id into v_base from public.lp_linhas_base b
   where b.empreendimento_id = l.empreendimento_id order by b.criada_em desc limit 1;
  return jsonb_build_object(
    'empresa', (select e.nome from public.empresas e where e.id = l.empresa_id),
    'empreendimento', (select e.nome from public.empreendimentos e where e.id = l.empreendimento_id),
    'torre', l.torre,
    'nome', l.nome,
    'gerado_em', now(),
    'sequencia', coalesce((
      select jsonb_agg(jsonb_build_object('codigo', a.codigo, 'nome', a.nome, 'frente', a.frente,
                                          'ordem', coalesce(f.ordem, 0) * 1000 + a.ordem)
                       order by f.ordem, a.ordem)
        from public.seq_atividades a
        left join public.seq_frentes f on f.empresa_id = a.empresa_id and f.id = a.frente
       where a.empresa_id = l.empresa_id and a.ativo), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'nome', t.nome, 'torre', t.torre, 'pavimento', t.pavimento,
               'atividade_chave', t.atividade_chave, 'codigo_sequencia', t.codigo_sequencia,
               'inicio', t.inicio, 'termino', t.termino, 'executado', t.executado,
               'peso', t.peso, 'concluida_em', t.concluida_em, 'ordem_eap', t.ordem_eap,
               'uid_externo', t.uid_externo,
               'inicio_real', (select min(a.data) from public.lp_avancos a where a.tarefa_id = t.id and a.executado > 0),
               'base_inicio', bt.inicio, 'base_fim', bt.fim))
        from public.lp_tarefas t
        left join public.lp_linha_base_tarefas bt on bt.linha_base_id = v_base and bt.tarefa_id = t.id
       where t.empreendimento_id = l.empreendimento_id and t.tipo <> 'resumo'
         and t.fora_do_cronograma_em is null and t.atividade_chave <> '' and t.pavimento <> ''
         and (l.torre = '' or t.torre = l.torre)), '[]'::jsonb)
  );
end $$;
revoke execute on function public.gv_dados(text) from public;
grant execute on function public.gv_dados(text) to anon, authenticated;

-- ───────────── catálogo de módulos ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('gestao_vista', 'Gestão à Vista', 'Matriz atividades × pavimentos do cronograma, modo TV e link de TV', 'Obra', 33, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'gestao_vista' from public.plano_modulos where modulo_chave = 'planejamento'
  on conflict do nothing;
insert into public.empresa_modulos (empresa_id, modulo_chave, liberado, valido_ate, motivo)
  select empresa_id, 'gestao_vista', liberado, valido_ate, 'Junto com o Last Planner'
    from public.empresa_modulos where modulo_chave = 'planejamento'
  on conflict do nothing;
