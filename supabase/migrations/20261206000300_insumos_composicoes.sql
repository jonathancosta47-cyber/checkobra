-- Orçamento — parte 3: cadastro de insumos e composições próprias da empresa.
--  • insumos_empresa ganha categoria (material, mão de obra, equipamento, serviço), data do preço,
--    ativo, grupo e a referência SINAPI usada pelas composições.
--  • composicao_itens_empresa: itens de uma composição própria (insumo SINAPI, composição SINAPI ou
--    insumo/composição própria) com coeficiente. O banco recusa ciclos (composição dentro dela mesma).
--  • Insumo em uso (em orçamento ou em composição) não pode ser apagado: desative.
-- O custo é calculado no app (src/lib/composicoes.ts), não gravado.

alter table public.insumos_empresa
  add column categoria text not null default 'material'
    check (categoria in ('material', 'mao_de_obra', 'equipamento', 'servico')),
  add column data_preco date,
  add column ativo boolean not null default true,
  add column grupo text not null default '',
  add column referencia_sinapi_id uuid references public.sinapi_referencias (id) on delete set null,
  add constraint insumos_empresa_empresa_id unique (empresa_id, id);

-- categoria dos que já existiam, pela classe digitada
update public.insumos_empresa set categoria = case
  when lower(classe) ~ 'm[aã]o de obra|^mo$' then 'mao_de_obra'
  when lower(classe) ~ 'equipament' then 'equipamento'
  when lower(classe) ~ 'servi' then 'servico'
  else 'material' end;

create table public.composicao_itens_empresa (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  composicao_id uuid not null,
  ordem integer not null default 0,
  origem text not null check (origem in ('sinapi_insumo', 'sinapi_composicao', 'proprio')),
  sinapi_codigo text not null default '',
  proprio_id uuid,
  coeficiente numeric(20, 7) not null check (coeficiente > 0),
  check ((origem = 'proprio') = (proprio_id is not null)),
  check (origem = 'proprio' or length(trim(sinapi_codigo)) > 0),
  foreign key (empresa_id, composicao_id) references public.insumos_empresa (empresa_id, id) on delete cascade,
  foreign key (empresa_id, proprio_id) references public.insumos_empresa (empresa_id, id) on delete restrict
);
create index composicao_itens_empresa_comp on public.composicao_itens_empresa (composicao_id, ordem);
create index composicao_itens_empresa_proprio on public.composicao_itens_empresa (proprio_id) where proprio_id is not null;

revoke all on public.composicao_itens_empresa from anon, authenticated;
grant select, insert, update, delete on public.composicao_itens_empresa to authenticated;
grant all on public.composicao_itens_empresa to service_role;
alter table public.composicao_itens_empresa enable row level security;
create policy composicao_itens_empresa_gerencia on public.composicao_itens_empresa for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- Regras: o dono é composição; sem ciclo (a composição não pode aparecer dentro do que ela usa).
create function public.composicao_itens_empresa_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_tipo text;
  v_ciclo boolean;
begin
  select tipo into v_tipo from public.insumos_empresa where id = new.composicao_id;
  if v_tipo is distinct from 'composicao' then
    raise exception 'Itens só em composição' using errcode = '23514';
  end if;
  if new.origem = 'proprio' then
    if new.proprio_id = new.composicao_id then
      raise exception 'A composição não pode conter a si mesma' using errcode = '23514';
    end if;
    with recursive desce as (
      select ci.proprio_id as id from public.composicao_itens_empresa ci
       where ci.composicao_id = new.proprio_id and ci.proprio_id is not null
      union
      select ci.proprio_id from public.composicao_itens_empresa ci join desce d on ci.composicao_id = d.id
       where ci.proprio_id is not null
    )
    select exists (select 1 from desce where id = new.composicao_id) into v_ciclo;
    if v_ciclo then
      raise exception 'Ciclo: a composição escolhida já usa esta composição' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger composicao_itens_empresa_regras before insert or update on public.composicao_itens_empresa
  for each row execute function public.composicao_itens_empresa_regras();
revoke execute on function public.composicao_itens_empresa_regras() from public, anon, authenticated;

-- "Em uso" passa a contar também as composições próprias.
create or replace function public.insumo_em_uso(p_empresa uuid, p_codigo text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.orcamento_itens oi
                  where oi.empresa_id = p_empresa and oi.fonte in ('PROPRIO', 'COTACAO') and oi.codigo = p_codigo)
      or exists (select 1 from public.composicao_itens_empresa ci
                   join public.insumos_empresa i on i.id = ci.proprio_id
                  where ci.empresa_id = p_empresa and i.codigo = p_codigo)
$$;

-- Onde o insumo é usado (para a tela explicar por que não apaga).
create function public.usos_do_insumo(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'orcamentos', coalesce((select jsonb_agg(distinct o.nome || ' v' || o.versao)
                              from public.insumos_empresa i
                              join public.orcamento_itens oi on oi.empresa_id = i.empresa_id
                                   and oi.fonte in ('PROPRIO', 'COTACAO') and oi.codigo = i.codigo
                              join public.orcamentos o on o.id = oi.orcamento_id
                             where i.id = p_id), '[]'::jsonb),
    'composicoes', coalesce((select jsonb_agg(distinct c.codigo || ' ' || c.descricao)
                               from public.composicao_itens_empresa ci
                               join public.insumos_empresa c on c.id = ci.composicao_id
                              where ci.proprio_id = p_id), '[]'::jsonb))
$$;
revoke execute on function public.usos_do_insumo(uuid) from public, anon;
grant execute on function public.usos_do_insumo(uuid) to authenticated;

create function public.insumos_empresa_apagar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.insumo_em_uso(old.empresa_id, old.codigo) then
    raise exception 'Insumo em uso em orçamento ou composição: desative em vez de apagar' using errcode = '23503';
  end if;
  return old;
end $$;
create trigger insumos_empresa_apagar before delete on public.insumos_empresa
  for each row execute function public.insumos_empresa_apagar();
revoke execute on function public.insumos_empresa_apagar() from public, anon, authenticated;

-- a importação de insumos apaga só os não usados (a trava acima continua valendo)
