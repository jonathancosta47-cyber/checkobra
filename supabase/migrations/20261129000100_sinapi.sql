-- Base SINAPI (Caixa) e insumos próprios da empresa, para o módulo de orçamento.
--  • sinapi_*: base pública e compartilhada, importada do relatório mensal (XLSX) da Caixa.
--    Uma "referência" = mês + UF + desonerado/não desonerado. Todos os usuários logados leem;
--    só o super admin importa e apaga (reimportar substitui a referência inteira).
--  • insumos_empresa: insumos e composições próprios (cotações) que não estão no SINAPI.
--    Só a própria empresa, e só admin e engenheiro (orçamento é sensível).
-- Valores em numeric (nunca float): preços com 2 casas, coeficientes com 7.

create extension if not exists pg_trgm with schema extensions;

-- ───────────────────────── referências ─────────────────────────

create table public.sinapi_referencias (
  id uuid primary key default gen_random_uuid(),
  mes_referencia date not null check (extract(day from mes_referencia) = 1),
  uf char(2) not null check (uf ~ '^[A-Z]{2}$'),
  desonerado boolean not null,
  arquivo text not null default '',
  importado_por uuid default auth.uid() references auth.users (id) on delete set null,
  importado_em timestamptz not null default now(),
  total_insumos integer not null default 0,
  total_composicoes integer not null default 0,
  total_itens integer not null default 0,
  unique (mes_referencia, uf, desonerado)
);

create table public.sinapi_insumos (
  id bigint generated always as identity primary key,
  referencia_id uuid not null references public.sinapi_referencias (id) on delete cascade,
  codigo text not null,
  descricao text not null,
  unidade text not null default '',
  classe text not null default '', -- material, mão de obra, equipamento, serviço...
  origem_preco text not null default '', -- C, CR, AS...
  preco numeric(18, 2),
  unique (referencia_id, codigo)
);
create index sinapi_insumos_busca on public.sinapi_insumos
  using gin (descricao extensions.gin_trgm_ops);

create table public.sinapi_composicoes (
  id bigint generated always as identity primary key,
  referencia_id uuid not null references public.sinapi_referencias (id) on delete cascade,
  codigo text not null,
  descricao text not null,
  unidade text not null default '',
  grupo text not null default '',
  custo_total numeric(18, 2),
  custo_mao_obra numeric(18, 2),
  custo_material numeric(18, 2),
  custo_equipamento numeric(18, 2),
  unique (referencia_id, codigo)
);
create index sinapi_composicoes_busca on public.sinapi_composicoes
  using gin (descricao extensions.gin_trgm_ops);

-- analítico: o que entra em cada composição (insumos e outras composições) e em que quantidade
create table public.sinapi_composicao_itens (
  id bigint generated always as identity primary key,
  referencia_id uuid not null references public.sinapi_referencias (id) on delete cascade,
  composicao_codigo text not null,
  tipo text not null check (tipo in ('insumo', 'composicao')),
  item_codigo text not null,
  coeficiente numeric(20, 7) not null,
  custo_unitario numeric(18, 2)
);
create index sinapi_composicao_itens_comp on public.sinapi_composicao_itens (referencia_id, composicao_codigo);

revoke all on public.sinapi_referencias, public.sinapi_insumos, public.sinapi_composicoes,
  public.sinapi_composicao_itens from anon, authenticated;
grant select, insert, update, delete on public.sinapi_referencias, public.sinapi_insumos,
  public.sinapi_composicoes, public.sinapi_composicao_itens to authenticated;
grant all on public.sinapi_referencias, public.sinapi_insumos, public.sinapi_composicoes,
  public.sinapi_composicao_itens to service_role;
alter table public.sinapi_referencias enable row level security;
alter table public.sinapi_insumos enable row level security;
alter table public.sinapi_composicoes enable row level security;
alter table public.sinapi_composicao_itens enable row level security;

-- todos os usuários logados leem; só o super admin escreve
create policy sinapi_referencias_ler on public.sinapi_referencias for select to authenticated using (true);
create policy sinapi_referencias_escrever on public.sinapi_referencias for all to authenticated
  using ((select public.sou_super_admin())) with check ((select public.sou_super_admin()));
create policy sinapi_insumos_ler on public.sinapi_insumos for select to authenticated using (true);
create policy sinapi_insumos_escrever on public.sinapi_insumos for all to authenticated
  using ((select public.sou_super_admin())) with check ((select public.sou_super_admin()));
create policy sinapi_composicoes_ler on public.sinapi_composicoes for select to authenticated using (true);
create policy sinapi_composicoes_escrever on public.sinapi_composicoes for all to authenticated
  using ((select public.sou_super_admin())) with check ((select public.sou_super_admin()));
create policy sinapi_itens_ler on public.sinapi_composicao_itens for select to authenticated using (true);
create policy sinapi_itens_escrever on public.sinapi_composicao_itens for all to authenticated
  using ((select public.sou_super_admin())) with check ((select public.sou_super_admin()));

-- ───────────────────────── insumos e composições da empresa ─────────────────────────

create table public.insumos_empresa (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tipo text not null default 'insumo' check (tipo in ('insumo', 'composicao')),
  codigo text not null check (length(trim(codigo)) > 0),
  descricao text not null check (length(trim(descricao)) > 0),
  unidade text not null default '',
  classe text not null default '',
  preco numeric(18, 2) check (preco is null or preco >= 0),
  fonte text not null default 'PROPRIO' check (fonte in ('PROPRIO', 'COTACAO')),
  observacao text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, codigo)
);
create index insumos_empresa_busca on public.insumos_empresa
  using gin (descricao extensions.gin_trgm_ops);
create trigger insumos_empresa_updated before update on public.insumos_empresa
  for each row execute function public.tocar_updated_at();

revoke all on public.insumos_empresa from anon, authenticated;
grant select, insert, update, delete on public.insumos_empresa to authenticated;
grant all on public.insumos_empresa to service_role;
alter table public.insumos_empresa enable row level security;
create policy insumos_empresa_gerencia on public.insumos_empresa for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
