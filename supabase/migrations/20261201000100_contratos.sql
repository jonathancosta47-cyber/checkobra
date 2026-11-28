-- Orçamento e Medições — fase 2: contratos de empreiteiros e aditivos.
--  • contratos: empreiteiro × itens do orçamento APROVADO do empreendimento, com retenção, datas e
--    status (rascunho → vigente → encerrado; rascunho/vigente → cancelado).
--  • contrato_itens: quantidade e preço contratados de cada item do orçamento (preço livre, negociado).
--  • contrato_aditivos / contrato_aditivo_itens: mudanças de quantidade ou preço (ou itens novos) num
--    contrato vigente. Aplicar o aditivo atualiza contrato_itens e guarda os valores anteriores.
-- Só admin e engenheiro da empresa, nos empreendimentos que enxergam (igual ao orçamento).
-- Valores em numeric: quantidades com 7 casas, preços com 2. Totais calculados em src/lib/contratos.ts.

create table public.contratos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  empreiteiro_id uuid not null,
  orcamento_id uuid not null,
  numero text not null check (length(trim(numero)) > 0),
  objeto text not null check (length(trim(objeto)) > 0),
  retencao_percentual numeric(5, 2) not null default 5 check (retencao_percentual between 0 and 100),
  inicio date,
  termino date,
  status text not null default 'rascunho' check (status in ('rascunho', 'vigente', 'encerrado', 'cancelado')),
  observacoes text not null default '',
  ativado_em timestamptz,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (termino is null or inicio is null or termino >= inicio),
  unique (empresa_id, id),
  unique (empreendimento_id, numero),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete restrict,
  foreign key (empresa_id, orcamento_id) references public.orcamentos (empresa_id, id) on delete restrict
);
create index contratos_empreendimento on public.contratos (empresa_id, empreendimento_id, created_at desc);
create trigger contratos_updated before update on public.contratos
  for each row execute function public.tocar_updated_at();

create table public.contrato_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  contrato_id uuid not null,
  orcamento_item_id uuid not null references public.orcamento_itens (id) on delete restrict,
  quantidade numeric(20, 7) not null check (quantidade >= 0), -- 0 só por aditivo (item retirado)
  preco_unitario numeric(18, 2) not null check (preco_unitario >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contrato_id, orcamento_item_id),
  foreign key (empresa_id, contrato_id) references public.contratos (empresa_id, id) on delete cascade
);
create index contrato_itens_item on public.contrato_itens (orcamento_item_id);
create trigger contrato_itens_updated before update on public.contrato_itens
  for each row execute function public.tocar_updated_at();

create table public.contrato_aditivos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  contrato_id uuid not null,
  numero integer not null check (numero >= 1),
  data date not null default current_date,
  motivo text not null check (length(trim(motivo)) > 0),
  novo_termino date, -- prorrogação de prazo (opcional)
  status text not null default 'rascunho' check (status in ('rascunho', 'aplicado')),
  aplicado_em timestamptz,
  aplicado_por uuid references auth.users (id) on delete set null,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (contrato_id, numero),
  foreign key (empresa_id, contrato_id) references public.contratos (empresa_id, id) on delete cascade
);

create table public.contrato_aditivo_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  aditivo_id uuid not null,
  orcamento_item_id uuid not null references public.orcamento_itens (id) on delete restrict,
  quantidade_nova numeric(20, 7) not null check (quantidade_nova >= 0),
  preco_novo numeric(18, 2) not null check (preco_novo >= 0),
  quantidade_anterior numeric(20, 7), -- preenchidos ao aplicar (null = item novo no contrato)
  preco_anterior numeric(18, 2),
  unique (aditivo_id, orcamento_item_id),
  foreign key (empresa_id, aditivo_id) references public.contrato_aditivos (empresa_id, id) on delete cascade
);

revoke all on public.contratos, public.contrato_itens, public.contrato_aditivos, public.contrato_aditivo_itens
  from anon, authenticated;
grant select, insert, update, delete on public.contratos, public.contrato_itens, public.contrato_aditivos,
  public.contrato_aditivo_itens to authenticated;
grant all on public.contratos, public.contrato_itens, public.contrato_aditivos, public.contrato_aditivo_itens
  to service_role;
alter table public.contratos enable row level security;
alter table public.contrato_itens enable row level security;
alter table public.contrato_aditivos enable row level security;
alter table public.contrato_aditivo_itens enable row level security;

create policy contratos_gerencia on public.contratos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));
create policy contrato_itens_gerencia on public.contrato_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.contratos c where c.id = contrato_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.contratos c where c.id = contrato_id));
create policy contrato_aditivos_gerencia on public.contrato_aditivos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.contratos c where c.id = contrato_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.contratos c where c.id = contrato_id));
create policy contrato_aditivo_itens_gerencia on public.contrato_aditivo_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.contrato_aditivos a where a.id = aditivo_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.contrato_aditivos a where a.id = aditivo_id));

-- ───────────── regras do contrato ─────────────

-- O orçamento precisa estar aprovado e ser do mesmo empreendimento. Mudanças de status permitidas:
-- rascunho → vigente | cancelado; vigente → encerrado | cancelado. Fora do rascunho, só mudam
-- status, observações e término (prorrogação). Só rascunho pode ser apagado.
create function public.contratos_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_orc public.orcamentos;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'rascunho' then
      raise exception 'Só contrato em rascunho pode ser apagado; cancele ou encerre' using errcode = '42501';
    end if;
    return old;
  end if;
  select * into v_orc from public.orcamentos where id = new.orcamento_id;
  if v_orc.status is distinct from 'aprovado' or v_orc.empreendimento_id <> new.empreendimento_id then
    raise exception 'O contrato precisa usar um orçamento aprovado do mesmo empreendimento' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('encerrado', 'cancelado') and new.status is distinct from old.status then
      raise exception 'Contrato encerrado ou cancelado não muda de status' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'rascunho' and new.status in ('vigente', 'cancelado'))
      or (old.status = 'vigente' and new.status in ('encerrado', 'cancelado'))) then
      raise exception 'Mudança de status não permitida (% → %)', old.status, new.status using errcode = '23514';
    end if;
    if old.status <> 'rascunho' and (new.empreiteiro_id, new.orcamento_id, new.numero, new.objeto,
         new.retencao_percentual, new.inicio, new.empreendimento_id)
         is distinct from (old.empreiteiro_id, old.orcamento_id, old.numero, old.objeto,
         old.retencao_percentual, old.inicio, old.empreendimento_id) then
      raise exception 'Contrato fora do rascunho: só status, observações e término mudam (use um aditivo)' using errcode = '42501';
    end if;
    if new.status = 'vigente' and old.status = 'rascunho' then
      if not exists (select 1 from public.contrato_itens where contrato_id = new.id and quantidade > 0) then
        raise exception 'Inclua pelo menos um item antes de ativar o contrato' using errcode = '23514';
      end if;
      new.ativado_em := now();
    end if;
  elsif new.status <> 'rascunho' then
    raise exception 'Contrato novo começa em rascunho' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger contratos_regras before insert or update or delete on public.contratos
  for each row execute function public.contratos_regras();
revoke execute on function public.contratos_regras() from public, anon, authenticated;

-- Itens: precisam ser itens (não etapas) do orçamento do contrato; só mudam com o contrato em
-- rascunho, ou pela aplicação de um aditivo (marca da sessão posta por aplicar_aditivo).
create function public.contrato_itens_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_contrato public.contratos;
  v_item public.orcamento_itens;
  v_ref record;
begin
  v_ref := case when tg_op = 'DELETE' then old else new end;
  select * into v_contrato from public.contratos where id = v_ref.contrato_id;
  if v_contrato.status <> 'rascunho' and coalesce(current_setting('checkobra.aplicando_aditivo', true), '') <> 'sim' then
    raise exception 'Itens de contrato fora do rascunho só mudam por aditivo' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' then
    select * into v_item from public.orcamento_itens where id = new.orcamento_item_id;
    if v_item.orcamento_id is distinct from v_contrato.orcamento_id or v_item.tipo <> 'item'
       or exists (select 1 from public.orcamento_itens f where f.pai_id = v_item.id) then
      raise exception 'O item precisa ser um item (não etapa) do orçamento do contrato' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and (new.contrato_id, new.orcamento_item_id) is distinct from (old.contrato_id, old.orcamento_item_id) then
      raise exception 'O item do contrato não muda de contrato nem de item do orçamento' using errcode = '42501';
    end if;
    if new.quantidade = 0 and v_contrato.status = 'rascunho' then
      raise exception 'Quantidade contratada precisa ser maior que zero' using errcode = '23514';
    end if;
  end if;
  return v_ref;
end $$;
create trigger contrato_itens_regras before insert or update or delete on public.contrato_itens
  for each row execute function public.contrato_itens_regras();
revoke execute on function public.contrato_itens_regras() from public, anon, authenticated;

-- Aditivos: só em contrato vigente; aplicado fica só leitura; as linhas usam itens do orçamento
-- do contrato.
create function public.contrato_aditivos_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_status text;
begin
  if tg_op = 'DELETE' then
    if old.status = 'aplicado' then
      raise exception 'Aditivo aplicado não pode ser apagado' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status = 'aplicado' then
    raise exception 'Aditivo aplicado é só leitura' using errcode = '42501';
  end if;
  select status into v_status from public.contratos where id = new.contrato_id;
  if tg_op = 'INSERT' and v_status <> 'vigente' then
    raise exception 'Aditivo só em contrato vigente' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger contrato_aditivos_regras before insert or update or delete on public.contrato_aditivos
  for each row execute function public.contrato_aditivos_regras();
revoke execute on function public.contrato_aditivos_regras() from public, anon, authenticated;

create function public.contrato_aditivo_itens_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_aditivo public.contrato_aditivos;
  v_item public.orcamento_itens;
  v_ref record;
begin
  v_ref := case when tg_op = 'DELETE' then old else new end;
  select * into v_aditivo from public.contrato_aditivos where id = v_ref.aditivo_id;
  if v_aditivo.status = 'aplicado' and coalesce(current_setting('checkobra.aplicando_aditivo', true), '') <> 'sim' then
    raise exception 'Aditivo aplicado é só leitura' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' then
    select * into v_item from public.orcamento_itens where id = new.orcamento_item_id;
    if v_item.orcamento_id is distinct from (select orcamento_id from public.contratos where id = v_aditivo.contrato_id)
       or v_item.tipo <> 'item' then
      raise exception 'O item precisa ser um item do orçamento do contrato' using errcode = '23514';
    end if;
  end if;
  return v_ref;
end $$;
create trigger contrato_aditivo_itens_regras before insert or update or delete on public.contrato_aditivo_itens
  for each row execute function public.contrato_aditivo_itens_regras();
revoke execute on function public.contrato_aditivo_itens_regras() from public, anon, authenticated;

-- Aplica o aditivo: grava as quantidades e preços novos nos itens do contrato (inclui itens novos),
-- guarda os anteriores nas linhas do aditivo e prorroga o término, se houver.
create function public.aplicar_aditivo(p_aditivo uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_aditivo public.contrato_aditivos;
  v_contrato public.contratos;
  l record;
begin
  -- roda com as permissões de quem chama: o RLS decide se a pessoa pode ler e escrever
  select * into v_aditivo from public.contrato_aditivos where id = p_aditivo for update;
  if not found then raise exception 'Aditivo não encontrado' using errcode = 'P0002'; end if;
  if v_aditivo.status = 'aplicado' then raise exception 'Aditivo já aplicado' using errcode = '23514'; end if;
  select * into v_contrato from public.contratos where id = v_aditivo.contrato_id;
  if v_contrato.status <> 'vigente' then raise exception 'Aditivo só em contrato vigente' using errcode = '23514'; end if;
  if not exists (select 1 from public.contrato_aditivo_itens where aditivo_id = p_aditivo) and v_aditivo.novo_termino is null then
    raise exception 'O aditivo não muda nada: inclua itens ou um novo término' using errcode = '23514';
  end if;

  perform set_config('checkobra.aplicando_aditivo', 'sim', true);
  for l in select * from public.contrato_aditivo_itens where aditivo_id = p_aditivo loop
    update public.contrato_aditivo_itens ai
       set quantidade_anterior = ci.quantidade, preco_anterior = ci.preco_unitario
      from public.contrato_itens ci
     where ai.id = l.id and ci.contrato_id = v_contrato.id and ci.orcamento_item_id = l.orcamento_item_id;
    insert into public.contrato_itens (empresa_id, contrato_id, orcamento_item_id, quantidade, preco_unitario)
    values (v_contrato.empresa_id, v_contrato.id, l.orcamento_item_id, l.quantidade_nova, l.preco_novo)
    on conflict (contrato_id, orcamento_item_id)
    do update set quantidade = excluded.quantidade, preco_unitario = excluded.preco_unitario;
  end loop;
  if v_aditivo.novo_termino is not null then
    update public.contratos set termino = v_aditivo.novo_termino where id = v_contrato.id;
  end if;
  update public.contrato_aditivos
     set status = 'aplicado', aplicado_em = now(), aplicado_por = auth.uid()
   where id = p_aditivo;
  perform set_config('checkobra.aplicando_aditivo', '', true);
end $$;
revoke execute on function public.aplicar_aditivo(uuid) from public, anon;
grant execute on function public.aplicar_aditivo(uuid) to authenticated;
