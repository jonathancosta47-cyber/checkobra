-- Diário de Obra — parte 4: configuração por empresa.
--  • frentes_externas: frentes do sequenciamento expostas ao tempo (alerta de chuva no Planejar).
--  • regra de praticável: chuva no turno (mm) e tempestade.
-- Sem linha = padrão (as 6 frentes abaixo, 5 mm, tempestade conta). Lê quem é da empresa; altera
-- admin/engenheiro.

create table public.rdo_configuracoes (
  empresa_id uuid primary key default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  frentes_externas text[] not null default array['fachada', 'cobertura', 'areas_descobertas', 'area_externa', 'floreiras', 'sacadas'],
  chuva_impraticavel_mm numeric(5, 1) not null default 5 check (chuva_impraticavel_mm between 0.1 and 200),
  tempestade_impraticavel boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger rdo_configuracoes_updated before update on public.rdo_configuracoes
  for each row execute function public.tocar_updated_at();

revoke all on public.rdo_configuracoes from anon, authenticated;
grant select, insert, update on public.rdo_configuracoes to authenticated;
grant all on public.rdo_configuracoes to service_role;
alter table public.rdo_configuracoes enable row level security;

create policy rdo_configuracoes_ver on public.rdo_configuracoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy rdo_configuracoes_criar on public.rdo_configuracoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy rdo_configuracoes_alterar on public.rdo_configuracoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()));
