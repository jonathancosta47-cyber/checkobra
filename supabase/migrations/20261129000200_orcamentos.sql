-- Orçamento por empreendimento: planilha em árvore (etapas e itens), com BDI e referência SINAPI.
--  • Orçamento é sensível: só admin e engenheiro da empresa, e só nos empreendimentos que enxergam.
--  • Os totais NÃO são gravados: são calculados em src/lib/orcamento.ts.
--  • Orçamento aprovado fica só leitura (orçamento e itens). Para mudar, cria-se uma nova versão
--    com nova_versao_orcamento(), que copia os itens mantendo a hierarquia.

create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  nome text not null check (length(trim(nome)) > 0),
  versao integer not null default 1 check (versao >= 1),
  origem_id uuid references public.orcamentos (id) on delete set null, -- versão de onde veio
  status text not null default 'rascunho' check (status in ('rascunho', 'aprovado')),
  referencia_sinapi_id uuid references public.sinapi_referencias (id) on delete set null,
  bdi_percentual numeric(9, 4) not null default 0 check (bdi_percentual >= 0),
  encargos text not null default '',
  observacoes text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  aprovado_em timestamptz,
  unique (empresa_id, id),
  unique (empreendimento_id, nome, versao),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index orcamentos_empreendimento on public.orcamentos (empresa_id, empreendimento_id, created_at desc);
create trigger orcamentos_updated before update on public.orcamentos
  for each row execute function public.tocar_updated_at();

create table public.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  orcamento_id uuid not null,
  pai_id uuid references public.orcamento_itens (id) on delete cascade,
  ordem integer not null default 0,
  numero text not null default '', -- "1", "1.2", "1.2.3"
  nivel integer not null default 1 check (nivel >= 1),
  tipo text not null default 'item' check (tipo in ('etapa', 'item')),
  fonte text not null default 'PROPRIO' check (fonte in ('SINAPI', 'PROPRIO', 'COTACAO')),
  codigo text not null default '',
  descricao text not null check (length(trim(descricao)) > 0),
  unidade text not null default '',
  quantidade numeric(20, 7) not null default 0 check (quantidade >= 0),
  custo_unitario numeric(18, 2) not null default 0 check (custo_unitario >= 0),
  bdi_percentual numeric(9, 4) check (bdi_percentual is null or bdi_percentual >= 0), -- null = do orçamento
  observacao text not null default '',
  codigo_sequencia text not null default '', -- atividade do sequenciamento executivo (opcional)
  agrupador text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, orcamento_id) references public.orcamentos (empresa_id, id) on delete cascade
);
create index orcamento_itens_orcamento on public.orcamento_itens (orcamento_id, ordem);
create trigger orcamento_itens_updated before update on public.orcamento_itens
  for each row execute function public.tocar_updated_at();

revoke all on public.orcamentos, public.orcamento_itens from anon, authenticated;
grant select, insert, update, delete on public.orcamentos, public.orcamento_itens to authenticated;
grant all on public.orcamentos, public.orcamento_itens to service_role;
alter table public.orcamentos enable row level security;
alter table public.orcamento_itens enable row level security;

-- Só admin e engenheiro da empresa, nos empreendimentos que enxergam (inspetor não vê nada).
create policy orcamentos_gerencia on public.orcamentos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));
create policy orcamento_itens_gerencia on public.orcamento_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.orcamentos o where o.id = orcamento_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.orcamentos o where o.id = orcamento_id));

-- ───────────── aprovado = só leitura ─────────────

create function public.orcamento_aprovado_bloqueia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'aprovado' then
      raise exception 'Orçamento aprovado não pode ser apagado; crie uma nova versão' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.status = 'aprovado' then
    raise exception 'Orçamento aprovado é só leitura; crie uma nova versão para mudar' using errcode = '42501';
  end if;
  if new.status = 'aprovado' and old.status <> 'aprovado' then new.aprovado_em := now(); end if;
  return new;
end $$;
create trigger orcamentos_aprovado before update or delete on public.orcamentos
  for each row execute function public.orcamento_aprovado_bloqueia();
revoke execute on function public.orcamento_aprovado_bloqueia() from public, anon, authenticated;

create function public.orcamento_itens_aprovado_bloqueia() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_status text;
begin
  select status into v_status from public.orcamentos
   where id = coalesce(case when tg_op = 'DELETE' then old.orcamento_id else new.orcamento_id end, old.orcamento_id);
  if v_status = 'aprovado' then
    raise exception 'Orçamento aprovado é só leitura; crie uma nova versão para mudar' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.orcamento_id is distinct from old.orcamento_id then
    raise exception 'O item não muda de orçamento' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger orcamento_itens_aprovado before insert or update or delete on public.orcamento_itens
  for each row execute function public.orcamento_itens_aprovado_bloqueia();
revoke execute on function public.orcamento_itens_aprovado_bloqueia() from public, anon, authenticated;

-- ───────────── nova versão (copia os itens mantendo a hierarquia) ─────────────

create function public.nova_versao_orcamento(p_orcamento uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_orig public.orcamentos;
  v_novo uuid;
begin
  -- roda com as permissões de quem chama: o RLS decide se a pessoa pode ler e criar
  select * into v_orig from public.orcamentos where id = p_orcamento;
  if not found then
    raise exception 'Orçamento não encontrado' using errcode = 'P0002';
  end if;
  insert into public.orcamentos (empresa_id, empreendimento_id, nome, versao, origem_id, status,
                                 referencia_sinapi_id, bdi_percentual, encargos, observacoes)
  values (v_orig.empresa_id, v_orig.empreendimento_id, v_orig.nome,
          (select max(versao) + 1 from public.orcamentos
            where empreendimento_id = v_orig.empreendimento_id and nome = v_orig.nome),
          v_orig.id, 'rascunho', v_orig.referencia_sinapi_id, v_orig.bdi_percentual,
          v_orig.encargos, v_orig.observacoes)
  returning id into v_novo;

  with mapa as (
    select id as antigo, gen_random_uuid() as novo from public.orcamento_itens where orcamento_id = p_orcamento
  )
  insert into public.orcamento_itens (id, empresa_id, orcamento_id, pai_id, ordem, numero, nivel, tipo, fonte,
                                      codigo, descricao, unidade, quantidade, custo_unitario, bdi_percentual,
                                      observacao, codigo_sequencia, agrupador)
  select m.novo, i.empresa_id, v_novo, mp.novo, i.ordem, i.numero, i.nivel, i.tipo, i.fonte,
         i.codigo, i.descricao, i.unidade, i.quantidade, i.custo_unitario, i.bdi_percentual,
         i.observacao, i.codigo_sequencia, i.agrupador
    from public.orcamento_itens i
    join mapa m on m.antigo = i.id
    left join mapa mp on mp.antigo = i.pai_id
   where i.orcamento_id = p_orcamento;
  return v_novo;
end $$;
revoke execute on function public.nova_versao_orcamento(uuid) from public, anon;
grant execute on function public.nova_versao_orcamento(uuid) to authenticated;
