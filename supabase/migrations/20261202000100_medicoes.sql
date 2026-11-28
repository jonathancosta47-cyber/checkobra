-- Orçamento e Medições — fase 3: boletins de medição dos contratos.
--  • medicoes: boletim por contrato e período (rascunho → enviada → aprovada | rejeitada;
--    rejeitada volta a rascunho). Só uma medição aberta por contrato.
--  • medicao_itens: quantidade medida NO PERÍODO de cada item do contrato (+ sugestão do Last
--    Planner e justificativa quando o acumulado passa do contratado).
--  • medicao_anexos: fotos e documentos (Storage, bucket "medicoes",
--    caminho <empresa>/<empreendimento>/<medicao>/<arquivo>).
-- Decisões: aprova o admin da empresa ou um engenheiro diferente de quem enviou; medir acima do
-- contratado é permitido com justificativa; FVS só informativa (não bloqueia).
-- Só admin e engenheiro, nos empreendimentos que enxergam. Valores calculados em src/lib/medicoes.ts.

create table public.medicoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  contrato_id uuid not null,
  numero integer not null check (numero >= 1),
  periodo_inicio date not null,
  periodo_fim date not null,
  status text not null default 'rascunho' check (status in ('rascunho', 'enviada', 'aprovada', 'rejeitada')),
  descontos numeric(18, 2) not null default 0 check (descontos >= 0),
  descricao_descontos text not null default '',
  observacoes text not null default '',
  enviada_em timestamptz,
  enviada_por uuid references auth.users (id) on delete set null,
  aprovada_em timestamptz,
  aprovada_por uuid references auth.users (id) on delete set null,
  motivo_rejeicao text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (periodo_fim >= periodo_inicio),
  unique (empresa_id, id),
  unique (contrato_id, numero),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, contrato_id) references public.contratos (empresa_id, id) on delete restrict
);
create index medicoes_contrato on public.medicoes (empresa_id, contrato_id, numero);
create index medicoes_empreendimento on public.medicoes (empresa_id, empreendimento_id, periodo_fim desc);
create trigger medicoes_updated before update on public.medicoes
  for each row execute function public.tocar_updated_at();

create table public.medicao_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  medicao_id uuid not null,
  contrato_item_id uuid not null references public.contrato_itens (id) on delete restrict,
  quantidade numeric(20, 7) not null default 0 check (quantidade >= 0), -- medida no período
  quantidade_sugerida numeric(20, 7), -- pelo % executado do Last Planner (para comparar)
  justificativa text not null default '', -- obrigatória quando o acumulado passa do contratado
  observacao text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (medicao_id, contrato_item_id),
  foreign key (empresa_id, medicao_id) references public.medicoes (empresa_id, id) on delete cascade
);
create trigger medicao_itens_updated before update on public.medicao_itens
  for each row execute function public.tocar_updated_at();

create table public.medicao_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  medicao_id uuid not null,
  medicao_item_id uuid references public.medicao_itens (id) on delete cascade, -- null = da medição inteira
  caminho text not null unique,
  tipo text not null default 'foto' check (tipo in ('foto', 'documento')),
  nome text not null default '',
  legenda text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, medicao_id) references public.medicoes (empresa_id, id) on delete cascade
);

revoke all on public.medicoes, public.medicao_itens, public.medicao_anexos from anon, authenticated;
grant select, insert, update, delete on public.medicoes, public.medicao_itens, public.medicao_anexos to authenticated;
grant all on public.medicoes, public.medicao_itens, public.medicao_anexos to service_role;
alter table public.medicoes enable row level security;
alter table public.medicao_itens enable row level security;
alter table public.medicao_anexos enable row level security;

create policy medicoes_gerencia on public.medicoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));
create policy medicao_itens_gerencia on public.medicao_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.medicoes m where m.id = medicao_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.medicoes m where m.id = medicao_id));
create policy medicao_anexos_gerencia on public.medicao_anexos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and exists (select 1 from public.medicoes m where m.id = medicao_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and exists (select 1 from public.medicoes m where m.id = medicao_id));

-- ───────────── regras da medição ─────────────

-- Quantidade já aprovada de um item do contrato antes da medição de número p_numero.
create function public.medido_aprovado_antes(p_contrato_item uuid, p_numero integer) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(mi.quantidade), 0)
    from public.medicao_itens mi
    join public.medicoes m on m.id = mi.medicao_id
   where mi.contrato_item_id = p_contrato_item and m.status = 'aprovada' and m.numero < p_numero
$$;

create function public.medicoes_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_contrato public.contratos;
  v_sem_justificativa integer;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'rascunho' then
      raise exception 'Só medição em rascunho pode ser apagada' using errcode = '42501';
    end if;
    return old;
  end if;

  select * into v_contrato from public.contratos where id = new.contrato_id;
  if v_contrato.empreendimento_id is distinct from new.empreendimento_id then
    raise exception 'A medição precisa ser do mesmo empreendimento do contrato' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if v_contrato.status <> 'vigente' then
      raise exception 'Só contrato vigente pode ser medido' using errcode = '23514';
    end if;
    if new.status <> 'rascunho' then
      raise exception 'Medição nova começa em rascunho' using errcode = '23514';
    end if;
    if exists (select 1 from public.medicoes where contrato_id = new.contrato_id and status <> 'aprovada') then
      raise exception 'Já existe uma medição em aberto neste contrato' using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.status = 'aprovada' then
    raise exception 'Medição aprovada é só leitura' using errcode = '42501';
  end if;
  if (new.contrato_id, new.numero, new.empreendimento_id) is distinct from (old.contrato_id, old.numero, old.empreendimento_id) then
    raise exception 'A medição não muda de contrato nem de número' using errcode = '42501';
  end if;
  if new.status = old.status then
    if old.status <> 'rascunho' then
      raise exception 'Só medição em rascunho pode ser editada' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status = 'rascunho' and new.status = 'enviada' then
    if not exists (select 1 from public.medicao_itens where medicao_id = new.id and quantidade > 0) then
      raise exception 'Informe a quantidade medida de pelo menos um item' using errcode = '23514';
    end if;
    -- acima do contratado: permitido, mas com justificativa
    select count(*) into v_sem_justificativa
      from public.medicao_itens mi
      join public.contrato_itens ci on ci.id = mi.contrato_item_id
     where mi.medicao_id = new.id
       and public.medido_aprovado_antes(ci.id, new.numero) + mi.quantidade > ci.quantidade
       and length(trim(mi.justificativa)) = 0;
    if v_sem_justificativa > 0 then
      raise exception 'Itens acima do contratado precisam de justificativa' using errcode = '23514';
    end if;
    new.enviada_em := now();
    new.enviada_por := auth.uid();
    new.motivo_rejeicao := '';
  elsif old.status = 'enviada' and new.status in ('aprovada', 'rejeitada') then
    -- aprova (ou rejeita) o admin da empresa ou um engenheiro diferente de quem enviou
    if not public.tem_papel('admin_empresa') and old.enviada_por = auth.uid() then
      raise exception 'Quem enviou não aprova a própria medição (só o admin da empresa)' using errcode = '42501';
    end if;
    if new.status = 'aprovada' then
      new.aprovada_em := now();
      new.aprovada_por := auth.uid();
    elsif length(trim(new.motivo_rejeicao)) = 0 then
      raise exception 'Informe o motivo da rejeição' using errcode = '23514';
    end if;
  elsif old.status = 'rejeitada' and new.status = 'rascunho' then
    null; -- volta para corrigir
  elsif old.status = 'enviada' and new.status = 'rascunho' then
    if old.enviada_por is distinct from auth.uid() and not public.tem_papel('admin_empresa') then
      raise exception 'Só quem enviou (ou o admin) pode puxar a medição de volta' using errcode = '42501';
    end if;
  else
    raise exception 'Mudança de status não permitida (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end $$;
create trigger medicoes_regras before insert or update or delete on public.medicoes
  for each row execute function public.medicoes_regras();
revoke execute on function public.medicoes_regras() from public, anon, authenticated;

-- Itens: do contrato da medição, e só com a medição em rascunho.
create function public.medicao_itens_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_medicao public.medicoes;
  v_ref record;
begin
  v_ref := case when tg_op = 'DELETE' then old else new end;
  select * into v_medicao from public.medicoes where id = v_ref.medicao_id;
  if v_medicao.status <> 'rascunho' then
    raise exception 'Itens só mudam com a medição em rascunho' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' then
    if not exists (select 1 from public.contrato_itens ci
                    where ci.id = new.contrato_item_id and ci.contrato_id = v_medicao.contrato_id) then
      raise exception 'O item precisa ser do contrato da medição' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and (new.medicao_id, new.contrato_item_id) is distinct from (old.medicao_id, old.contrato_item_id) then
      raise exception 'O item da medição não muda de medição nem de item' using errcode = '42501';
    end if;
  end if;
  return v_ref;
end $$;
create trigger medicao_itens_regras before insert or update or delete on public.medicao_itens
  for each row execute function public.medicao_itens_regras();
revoke execute on function public.medicao_itens_regras() from public, anon, authenticated;

-- Anexos: entram e saem até a aprovação; aprovada fica só leitura.
create function public.medicao_anexos_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_ref record;
begin
  v_ref := case when tg_op = 'DELETE' then old else new end;
  if (select status from public.medicoes where id = v_ref.medicao_id) = 'aprovada' then
    raise exception 'Medição aprovada é só leitura' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' then
    if new.caminho not like (new.empresa_id::text || '/' ||
         (select empreendimento_id from public.medicoes where id = new.medicao_id)::text || '/' ||
         new.medicao_id::text || '/%') then
      raise exception 'Caminho do anexo fora da pasta da medição' using errcode = '23514';
    end if;
  end if;
  return v_ref;
end $$;
create trigger medicao_anexos_regras before insert or update or delete on public.medicao_anexos
  for each row execute function public.medicao_anexos_regras();
revoke execute on function public.medicao_anexos_regras() from public, anon, authenticated;

-- ───────────── Storage ─────────────

-- caminho <empresa>/<empreendimento>/<medicao>/<arquivo> aponta para uma medição que a pessoa vê?
create function public.pode_ver_arquivo_medicao(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.medicoes m
     where m.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3])
       and m.empreendimento_id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
       and m.empresa_id = public.uuid_ou_nulo((storage.foldername(p_nome))[1])
       and m.empresa_id = public.minha_empresa_id()
       and public.tem_papel('admin_empresa', 'engenheiro')
       and public.pode_ver_empreendimento(m.empreendimento_id)
  )
$$;
create function public.pode_editar_arquivo_medicao(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.pode_ver_arquivo_medicao(p_nome)
     and exists (select 1 from public.medicoes m
                  where m.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3]) and m.status <> 'aprovada')
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('medicoes', 'medicoes', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy medicoes_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'medicoes' and public.pode_ver_arquivo_medicao(name));
create policy medicoes_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'medicoes' and public.pode_editar_arquivo_medicao(name));
create policy medicoes_arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'medicoes' and public.pode_editar_arquivo_medicao(name));
