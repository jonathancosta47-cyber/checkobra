-- Last Planner — importação de cronograma (MS Project XML, CSV e XLSX).
-- lp_importacoes: cada importação feita (arquivo, formato, quantas linhas e quantas entraram),
--                 para listar e para "Desfazer esta importação" (apaga as tarefas dela).
-- lp_tarefas.origem: de onde veio a tarefa ('manual', 'sequencia' ou 'importacao').
-- lp_tarefas.importacao_id: a importação que criou a tarefa (só para origem = 'importacao').

create table public.lp_importacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  arquivo text not null default '',
  formato text not null check (formato in ('xml', 'csv', 'xlsx')),
  total integer not null default 0 check (total >= 0),
  importadas integer not null default 0 check (importadas >= 0),
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, empreendimento_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index lp_importacoes_empreendimento on public.lp_importacoes (empresa_id, empreendimento_id, created_at desc);

alter table public.lp_tarefas
  add column origem text not null default 'manual' check (origem in ('manual', 'sequencia', 'importacao')),
  add column importacao_id uuid;
alter table public.lp_tarefas
  add constraint lp_tarefas_importacao_fk foreign key (empresa_id, empreendimento_id, importacao_id)
    references public.lp_importacoes (empresa_id, empreendimento_id, id) on delete set null (importacao_id);
create index lp_tarefas_importacao on public.lp_tarefas (empresa_id, importacao_id) where importacao_id is not null;

-- as tarefas já geradas pelo sequenciamento executivo
update public.lp_tarefas set origem = 'sequencia' where codigo_sequencia <> '';

revoke all on public.lp_importacoes from anon, authenticated;
grant select, insert, update, delete on public.lp_importacoes to authenticated;
grant all on public.lp_importacoes to service_role;
alter table public.lp_importacoes enable row level security;

-- Mesmo padrão de lp_tarefas: vê quem enxerga o empreendimento; criar, ajustar e apagar só admin/engenheiro.
create policy lp_importacoes_ver on public.lp_importacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_importacoes_criar on public.lp_importacoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy lp_importacoes_editar on public.lp_importacoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy lp_importacoes_apagar on public.lp_importacoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- quem não é admin/engenheiro também não muda a origem da tarefa
create or replace function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso, new.codigo_sequencia, new.origem, new.importacao_id)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso, old.codigo_sequencia, old.origem, old.importacao_id) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;
