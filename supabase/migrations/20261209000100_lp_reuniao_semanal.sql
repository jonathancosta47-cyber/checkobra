-- Planejar: reunião semanal.
--  • lp_causas: causas de não cumprimento da empresa (sem linhas = lista padrão do app). Admin/
--    engenheiro inclui, renomeia e desativa; renomear atualiza as tarefas que já usam a causa.
--  • lp_tarefas: responsável pelo atraso (empreiteiro, usuário da empresa ou nome escrito) e ação
--    corretiva. Como a causa, pode ser preenchido por quem lança avanço.
--  • lp_reunioes: ata da reunião (uma por empreendimento e semana): data, participantes e
--    observações.

create table public.lp_causas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 60),
  ordem integer not null default 0,
  ativo boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index lp_causas_nome on public.lp_causas (empresa_id, lower(trim(nome)));
create trigger lp_causas_updated before update on public.lp_causas
  for each row execute function public.tocar_updated_at();

alter table public.lp_tarefas
  add column responsavel_empreiteiro_id uuid,
  add column responsavel_usuario_id uuid references auth.users (id) on delete set null,
  add column responsavel_nome text not null default '',
  add column acao_corretiva text not null default '',
  add constraint lp_tarefas_responsavel_um check (num_nonnulls(responsavel_empreiteiro_id, responsavel_usuario_id) <= 1),
  add constraint lp_tarefas_responsavel_empreiteiro foreign key (empresa_id, responsavel_empreiteiro_id)
    references public.empreiteiros (empresa_id, id) on delete set null (responsavel_empreiteiro_id);

create table public.lp_reunioes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  semana_inicio date not null check (extract(isodow from semana_inicio) = 1), -- segunda-feira
  realizada_em date not null default current_date,
  participantes text not null default '',
  observacoes text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empreendimento_id, semana_inicio),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create trigger lp_reunioes_updated before update on public.lp_reunioes
  for each row execute function public.tocar_updated_at();

-- Renomear causa: atualiza as tarefas da empresa que usam o nome antigo (o painel de causas segue certo).
create function public.renomear_lp_causa(p_id uuid, p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_antigo text;
begin
  if not public.tem_papel('admin_empresa', 'engenheiro') then
    raise exception 'Só admin ou engenheiro alteram as causas' using errcode = '42501';
  end if;
  select nome into v_antigo from public.lp_causas where id = p_id and empresa_id = public.minha_empresa_id();
  if v_antigo is null then
    raise exception 'Causa não encontrada' using errcode = 'P0002';
  end if;
  update public.lp_causas set nome = trim(p_nome) where id = p_id;
  update public.lp_tarefas set causa_nao_cumprimento = trim(p_nome)
   where empresa_id = public.minha_empresa_id() and causa_nao_cumprimento = v_antigo;
end $$;
revoke execute on function public.renomear_lp_causa(uuid, text) from public, anon;
grant execute on function public.renomear_lp_causa(uuid, text) to authenticated;

revoke all on public.lp_causas, public.lp_reunioes from anon, authenticated;
grant select, insert, update on public.lp_causas to authenticated;
grant select, insert, update, delete on public.lp_reunioes to authenticated;
grant all on public.lp_causas, public.lp_reunioes to service_role;
alter table public.lp_causas enable row level security;
alter table public.lp_reunioes enable row level security;

create policy lp_causas_ver on public.lp_causas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy lp_causas_criar on public.lp_causas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy lp_causas_alterar on public.lp_causas for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()));

create policy lp_reunioes_ver on public.lp_reunioes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_reunioes_criar on public.lp_reunioes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_reunioes_editar on public.lp_reunioes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_reunioes_apagar on public.lp_reunioes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
