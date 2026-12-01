-- Visualizador IFC — parte 2: ligar o modelo à estrutura do empreendimento.
--  • bim_pavimentos: cada IfcBuildingStorey do modelo (localId, GlobalId, nome, elevação) e o
--    pavimento da estrutura do CheckObra (local_id) a que corresponde.
--  • bim_mapa_categorias: categoria IFC (+ palavras no nome/tipo) → atividade do sequenciamento,
--    por empresa (sem linhas = mapa padrão do app).
--  • bim_vinculos: vínculo manual de um elemento (GlobalId) a tarefa, FVS, chamado de AT ou item
--    do orçamento.

create table public.bim_pavimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  modelo_id uuid not null,
  storey_local_id integer not null,
  global_id text not null default '',
  nome_ifc text not null default '',
  elevacao numeric(12, 3),
  local_id uuid references public.locais (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (modelo_id, storey_local_id),
  foreign key (empresa_id, modelo_id) references public.bim_modelos (empresa_id, id) on delete cascade
);
create index bim_pavimentos_local on public.bim_pavimentos (local_id) where local_id is not null;
create trigger bim_pavimentos_updated before update on public.bim_pavimentos
  for each row execute function public.tocar_updated_at();

create table public.bim_mapa_categorias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  categoria_ifc text not null check (categoria_ifc ~ '^IFC[A-Z0-9]+$'),
  palavras text not null default '', -- "contrapiso|screed": refina pelo nome/tipo do elemento
  atividade_codigo text not null check (length(trim(atividade_codigo)) > 0),
  ordem integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (empresa_id, categoria_ifc, palavras)
);
create trigger bim_mapa_categorias_updated before update on public.bim_mapa_categorias
  for each row execute function public.tocar_updated_at();

create table public.bim_vinculos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  modelo_id uuid not null,
  global_id text not null check (length(global_id) between 1 and 64),
  tipo text not null check (tipo in ('tarefa', 'fvs', 'at', 'orcamento_item')),
  ref_id uuid not null,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (modelo_id, global_id, tipo, ref_id),
  foreign key (empresa_id, modelo_id) references public.bim_modelos (empresa_id, id) on delete cascade
);
create index bim_vinculos_ref on public.bim_vinculos (tipo, ref_id);

-- quem enxerga o empreendimento do modelo
create function public.pode_ver_modelo_bim(p_modelo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bim_modelos m
                  where m.id = p_modelo and m.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(m.empreendimento_id))
$$;

revoke all on public.bim_pavimentos, public.bim_mapa_categorias, public.bim_vinculos from anon, authenticated;
grant select, insert, update, delete on public.bim_pavimentos, public.bim_mapa_categorias, public.bim_vinculos to authenticated;
grant all on public.bim_pavimentos, public.bim_mapa_categorias, public.bim_vinculos to service_role;
alter table public.bim_pavimentos enable row level security;
alter table public.bim_mapa_categorias enable row level security;
alter table public.bim_vinculos enable row level security;

-- pavimentos: vê quem vê o modelo; grava admin/engenheiro
create policy bim_pavimentos_ver on public.bim_pavimentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_modelo_bim(modelo_id));
create policy bim_pavimentos_gravar on public.bim_pavimentos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_modelo_bim(modelo_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_modelo_bim(modelo_id));

-- mapa: lê a empresa; altera admin/engenheiro
create policy bim_mapa_ver on public.bim_mapa_categorias for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy bim_mapa_gravar on public.bim_mapa_categorias for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- vínculos: quem vê o modelo vê e cria; apaga quem criou ou admin/engenheiro
create policy bim_vinculos_ver on public.bim_vinculos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_modelo_bim(modelo_id));
create policy bim_vinculos_criar on public.bim_vinculos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.pode_ver_modelo_bim(modelo_id));
create policy bim_vinculos_apagar on public.bim_vinculos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_modelo_bim(modelo_id)
         and (criado_por = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));
