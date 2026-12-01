-- Diário de Obra (RDO) — parte 2: banco.
--  • rdo_diarios: um por empreendimento e dia (nº sequencial por empreendimento), rascunho ou
--    fechado, clima (automático + confirmado por turno), temperaturas, expediente, observações.
--  • Filhos: efetivo, equipamentos, atividades, ocorrências, materiais recebidos, fotos (bucket
--    rdo-fotos) e assinaturas. rdo_reaberturas guarda quem reabriu e por quê.
--  • RLS: vê e cria quem enxerga o empreendimento; edita enquanto está em rascunho; fechar e
--    reabrir só admin/engenheiro. Fechado = só leitura, inclusive os filhos (protegido no banco).
--  • Fechar exige clima confirmado e efetivo (ou justificativa de dia sem efetivo).

create table public.rdo_diarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  data date not null,
  numero integer not null default 0,
  status text not null default 'rascunho' check (status in ('rascunho', 'fechado')),
  -- { automatico: DiaObservado | null, obtido_em, turnos: [{turno, condicao, chuva, praticavel, alterado}], confirmado: bool }
  clima jsonb not null default '{}'::jsonb,
  temp_min numeric(4, 1),
  temp_max numeric(4, 1),
  horario_inicio time,
  horario_fim time,
  observacoes_gerais text not null default '',
  comentario_fiscal text not null default '',
  justificativa_sem_efetivo text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  fechado_por uuid references auth.users (id) on delete set null,
  fechado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empreendimento_id, data),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index rdo_diarios_emp_data on public.rdo_diarios (empresa_id, empreendimento_id, data desc);
create trigger rdo_diarios_updated before update on public.rdo_diarios
  for each row execute function public.tocar_updated_at();

create table public.rdo_reaberturas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  reaberto_por uuid default auth.uid() references auth.users (id) on delete set null,
  motivo text not null check (length(trim(motivo)) >= 5),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create table public.rdo_efetivo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  origem text not null default 'propria' check (origem in ('propria', 'empreiteiro')),
  empreiteiro_id uuid,
  funcao text not null check (length(trim(funcao)) > 0),
  quantidade integer not null check (quantidade > 0),
  horas numeric(5, 2) check (horas is null or horas between 0 and 24),
  check ((origem = 'empreiteiro') = (empreiteiro_id is not null)),
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete restrict
);

create table public.rdo_equipamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  descricao text not null check (length(trim(descricao)) > 0),
  quantidade integer not null default 1 check (quantidade > 0),
  situacao text not null default 'operando' check (situacao in ('operando', 'parado', 'manutencao')),
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create table public.rdo_atividades (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  tarefa_id uuid references public.lp_tarefas (id) on delete set null,
  codigo_sequencia text not null default '',
  local_id uuid references public.locais (id) on delete set null,
  descricao text not null check (length(trim(descricao)) > 0),
  executou boolean not null default true,
  avanco_no_dia numeric(5, 2) check (avanco_no_dia is null or avanco_no_dia between 0 and 100),
  empreiteiro_id uuid,
  observacao text not null default '',
  ordem integer not null default 0,
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);

create table public.rdo_ocorrencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  tipo text not null check (tipo in ('acidente', 'incidente', 'paralisacao', 'visita', 'entrega', 'fiscalizacao', 'outro')),
  descricao text not null check (length(trim(descricao)) > 0),
  horario time,
  impacto text not null default '',
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create table public.rdo_materiais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  descricao text not null check (length(trim(descricao)) > 0),
  quantidade numeric(14, 3) check (quantidade is null or quantidade >= 0),
  unidade text not null default '',
  fornecedor text not null default '',
  nota_fiscal text not null default '',
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create table public.rdo_fotos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  caminho text not null unique,
  legenda text not null default '',
  atividade_id uuid references public.rdo_atividades (id) on delete set null,
  local_id uuid references public.locais (id) on delete set null,
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create table public.rdo_assinaturas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  diario_id uuid not null,
  papel text not null check (papel in ('responsavel', 'encarregado', 'fiscal')),
  nome text not null check (length(trim(nome)) > 0),
  cargo text not null default '',
  assinatura text not null, -- imagem PNG (data URL), como na OS/AT
  assinado_em timestamptz not null default now(),
  unique (diario_id, papel),
  foreign key (empresa_id, diario_id) references public.rdo_diarios (empresa_id, id) on delete cascade
);

create index rdo_efetivo_diario on public.rdo_efetivo (diario_id);
create index rdo_atividades_diario on public.rdo_atividades (diario_id, ordem);
create index rdo_atividades_tarefa on public.rdo_atividades (tarefa_id) where tarefa_id is not null;
create index rdo_fotos_diario on public.rdo_fotos (diario_id);

-- ───────────── número e regras ─────────────

create function public.numerar_rdo() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('rdo:' || new.empreendimento_id::text));
  select coalesce(max(d.numero), 0) + 1 into new.numero
    from public.rdo_diarios d where d.empreendimento_id = new.empreendimento_id;
  return new;
end $$;
create trigger rdo_diarios_numero before insert on public.rdo_diarios
  for each row execute function public.numerar_rdo();

create function public.rdo_diarios_regras() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'rascunho' then
      raise exception 'RDO novo começa em rascunho' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.status = 'fechado' then
      raise exception 'RDO fechado não pode ser apagado' using errcode = '42501';
    end if;
    return old;
  end if;
  if (new.empreendimento_id, new.data, new.numero) is distinct from (old.empreendimento_id, old.data, old.numero) then
    raise exception 'O RDO não muda de empreendimento, data nem número' using errcode = '42501';
  end if;

  if old.status = 'fechado' and new.status = 'fechado' then
    raise exception 'RDO fechado é só leitura (reabra para alterar)' using errcode = '42501';
  end if;

  if old.status = 'rascunho' and new.status = 'fechado' then
    if not public.tem_papel('admin_empresa', 'engenheiro') then
      raise exception 'Só admin ou engenheiro fecha o RDO' using errcode = '42501';
    end if;
    if coalesce((new.clima ->> 'confirmado')::boolean, false) is not true then
      raise exception 'Confirme o clima antes de fechar' using errcode = '23514';
    end if;
    if not exists (select 1 from public.rdo_efetivo e where e.diario_id = new.id)
       and length(trim(new.justificativa_sem_efetivo)) < 5 then
      raise exception 'Informe o efetivo ou justifique o dia sem efetivo' using errcode = '23514';
    end if;
    new.fechado_por := auth.uid();
    new.fechado_em := now();
  end if;

  if old.status = 'fechado' and new.status = 'rascunho' then
    if not public.tem_papel('admin_empresa', 'engenheiro') then
      raise exception 'Só admin ou engenheiro reabre o RDO' using errcode = '42501';
    end if;
    if coalesce(current_setting('checkobra.reabrindo_rdo', true), '') <> new.id::text then
      raise exception 'Use Reabrir RDO (informando o motivo)' using errcode = '42501';
    end if;
    new.fechado_por := null;
    new.fechado_em := null;
  end if;
  return new;
end $$;
create trigger rdo_diarios_regras before insert or update or delete on public.rdo_diarios
  for each row execute function public.rdo_diarios_regras();

-- Filhos: só mexe enquanto o RDO está em rascunho.
create function public.rdo_filho_em_rascunho() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_status text;
begin
  select status into v_status from public.rdo_diarios
   where id = case when tg_op = 'DELETE' then old.diario_id else new.diario_id end;
  if v_status = 'fechado' then
    raise exception 'RDO fechado é só leitura' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.diario_id is distinct from old.diario_id then
    raise exception 'O registro não muda de RDO' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['rdo_efetivo', 'rdo_equipamentos', 'rdo_atividades', 'rdo_ocorrencias', 'rdo_materiais', 'rdo_fotos', 'rdo_assinaturas'] loop
    execute format('create trigger %1$s_rascunho before insert or update or delete on public.%1$I
                      for each row execute function public.rdo_filho_em_rascunho()', t);
  end loop;
end $$;

-- Reabrir: só admin/engenheiro, com motivo; registra quem e por quê.
create function public.reabrir_rdo(p_diario uuid, p_motivo text) returns void
language plpgsql set search_path = '' as $$
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o motivo da reabertura' using errcode = '23514';
  end if;
  insert into public.rdo_reaberturas (diario_id, motivo) values (p_diario, trim(p_motivo));
  perform set_config('checkobra.reabrindo_rdo', p_diario::text, true);
  update public.rdo_diarios set status = 'rascunho' where id = p_diario and status = 'fechado';
  perform set_config('checkobra.reabrindo_rdo', '', true);
end $$;
revoke execute on function public.reabrir_rdo(uuid, text) from public, anon;
grant execute on function public.reabrir_rdo(uuid, text) to authenticated;

revoke execute on function public.numerar_rdo() from public, anon, authenticated;
revoke execute on function public.rdo_diarios_regras() from public, anon, authenticated;
revoke execute on function public.rdo_filho_em_rascunho() from public, anon, authenticated;

-- ───────────── RLS ─────────────

create function public.pode_ver_rdo(p_diario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rdo_diarios d
                  where d.id = p_diario and d.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(d.empreendimento_id))
$$;

do $$
declare t text;
begin
  foreach t in array array['rdo_diarios', 'rdo_reaberturas', 'rdo_efetivo', 'rdo_equipamentos', 'rdo_atividades', 'rdo_ocorrencias', 'rdo_materiais', 'rdo_fotos', 'rdo_assinaturas'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- filhos: quem vê o RDO vê e edita (o rascunho é garantido pelo gatilho)
  foreach t in array array['rdo_efetivo', 'rdo_equipamentos', 'rdo_atividades', 'rdo_ocorrencias', 'rdo_materiais', 'rdo_fotos', 'rdo_assinaturas'] loop
    execute format('create policy %1$s_uso on public.%1$I for all to authenticated
                      using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_rdo(diario_id))
                      with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_rdo(diario_id))', t);
  end loop;
end $$;

create policy rdo_diarios_ver on public.rdo_diarios for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy rdo_diarios_criar on public.rdo_diarios for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy rdo_diarios_editar on public.rdo_diarios for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy rdo_diarios_apagar on public.rdo_diarios for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id));
create policy rdo_reaberturas_ver on public.rdo_reaberturas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_rdo(diario_id));
create policy rdo_reaberturas_criar on public.rdo_reaberturas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and reaberto_por = (select auth.uid()) and public.pode_ver_rdo(diario_id));

-- ───────────── Storage: fotos do RDO ─────────────

create function public.pode_ver_arquivo_rdo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rdo_diarios d
     where d.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3])
       and d.empreendimento_id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
       and d.empresa_id = public.uuid_ou_nulo((storage.foldername(p_nome))[1])
       and d.empresa_id = public.minha_empresa_id()
       and public.pode_ver_empreendimento(d.empreendimento_id)
  )
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rdo-fotos', 'rdo-fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy rdo_fotos_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'rdo-fotos' and public.pode_ver_arquivo_rdo(name));
create policy rdo_fotos_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'rdo-fotos' and public.pode_ver_arquivo_rdo(name));
create policy rdo_fotos_arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'rdo-fotos' and public.pode_ver_arquivo_rdo(name)
         and (owner_id = (select auth.uid())::text or (select public.tem_papel('admin_empresa', 'engenheiro'))));
