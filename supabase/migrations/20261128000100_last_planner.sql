-- Last Planner — planejamento de curto prazo por empreendimento.
-- lp_tarefas:    atividades programadas (agrupador › pacote › tarefa), datas, peso e % executado
-- lp_avancos:    histórico do % executado (um registro por tarefa e dia) → executado da semana/mês e curva S
-- lp_restricoes: restrições que impedem a tarefa (projeto, material, mão de obra...), com responsável e prazo
-- Mesmas regras dos outros módulos: só a própria empresa e só empreendimentos que a pessoa enxerga.

create table public.lp_tarefas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  local_id uuid,
  empreiteiro_id uuid,
  agrupador text not null default '',
  pacote text not null default '',
  nome text not null check (length(trim(nome)) > 0),
  inicio date not null,
  termino date not null,
  peso numeric check (peso is null or peso > 0), -- vazio = peso pela duração (dias)
  executado numeric not null default 0 check (executado between 0 and 100),
  concluida_em date, -- dia em que chegou a 100%
  causa_nao_cumprimento text not null default '',
  observacao text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (termino >= inicio),
  unique (empresa_id, id),
  unique (empresa_id, empreendimento_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id, local_id)
    references public.locais (empresa_id, empreendimento_id, id) on delete set null (local_id),
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index lp_tarefas_empreendimento on public.lp_tarefas (empresa_id, empreendimento_id, inicio);
create trigger lp_tarefas_updated before update on public.lp_tarefas
  for each row execute function public.tocar_updated_at();

create table public.lp_avancos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  tarefa_id uuid not null,
  data date not null default current_date,
  executado numeric not null check (executado between 0 and 100),
  registrado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tarefa_id, data),
  foreign key (empresa_id, empreendimento_id, tarefa_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete cascade
);
create index lp_avancos_empreendimento on public.lp_avancos (empresa_id, empreendimento_id, data);

create table public.lp_restricoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  tarefa_id uuid not null,
  tipo text not null default 'outro'
    check (tipo in ('projeto', 'material', 'mao_de_obra', 'equipamento', 'contratacao', 'informacao', 'aprovacao', 'outro')),
  descricao text not null check (length(trim(descricao)) > 0),
  responsavel text not null default '',
  data_limite date,
  concluida_em date,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id, tarefa_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete cascade
);
create index lp_restricoes_empreendimento on public.lp_restricoes (empresa_id, empreendimento_id, data_limite);
create trigger lp_restricoes_updated before update on public.lp_restricoes
  for each row execute function public.tocar_updated_at();

revoke all on public.lp_tarefas, public.lp_avancos, public.lp_restricoes from anon, authenticated;
grant select, insert, update, delete on public.lp_tarefas, public.lp_avancos, public.lp_restricoes to authenticated;
grant all on public.lp_tarefas, public.lp_avancos, public.lp_restricoes to service_role;
alter table public.lp_tarefas enable row level security;
alter table public.lp_avancos enable row level security;
alter table public.lp_restricoes enable row level security;

-- Tarefas: todos que enxergam o empreendimento veem e lançam avanço; admin/engenheiro programam e apagam.
create policy lp_tarefas_ver on public.lp_tarefas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_tarefas_criar on public.lp_tarefas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy lp_tarefas_editar on public.lp_tarefas for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_tarefas_apagar on public.lp_tarefas for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- Quem não é admin/engenheiro só pode mudar o avanço (executado, conclusão, causa e observação).
create function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger lp_tarefas_campos before update on public.lp_tarefas
  for each row execute function public.lp_tarefas_campos_do_campo();
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;

-- Avanços: veem e registram todos que enxergam o empreendimento (inclusive corrigir o do mesmo dia).
create policy lp_avancos_ver on public.lp_avancos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_avancos_criar on public.lp_avancos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_avancos_editar on public.lp_avancos for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_avancos_apagar on public.lp_avancos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- Restrições: todos que enxergam o empreendimento veem, criam e concluem; admin/engenheiro apagam.
create policy lp_restricoes_ver on public.lp_restricoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_restricoes_criar on public.lp_restricoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_restricoes_editar on public.lp_restricoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_restricoes_apagar on public.lp_restricoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
