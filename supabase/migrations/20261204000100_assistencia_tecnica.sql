-- AT — Assistência Técnica (atendimento pós-obra a clientes e proprietários), no lugar das OS.
--  • at_sistemas: sistemas da edificação e prazos de garantia por empresa (sugestões para revisar)
--  • at_sla: prazos de 1º atendimento e de solução por prioridade
--  • at_chamados: o chamado (unidade/área comum, solicitante, sistema, garantia, etapas, parecer,
--    execução, checklist e assinaturas). Numeração AT #1, #2... por empresa.
--  • at_eventos: linha do tempo (mudanças de status gravadas pelo banco, comentários)
--  • at_fotos: fotos antes/durante/depois no bucket "at-fotos"
--  • at_custos: custos do reparo, só admin e engenheiro
-- As OS antigas (ordens_servico) NÃO são apagadas; a cópia delas vem na migration seguinte.

-- ───────────── configuração por empresa ─────────────

create table public.at_sistemas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  prazo_anos numeric(4, 1) not null check (prazo_anos > 0 and prazo_anos <= 30),
  codigos_sequencia text[] not null default '{}',
  ordem integer not null default 0,
  ativo boolean not null default true,
  revisado boolean not null default false, -- false = ainda é a sugestão inicial
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nome)
);
create trigger at_sistemas_updated before update on public.at_sistemas
  for each row execute function public.tocar_updated_at();

create table public.at_sla (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  prioridade text not null check (prioridade in ('urgente', 'alta', 'normal', 'baixa')),
  atendimento_valor integer not null check (atendimento_valor > 0),
  atendimento_unidade text not null check (atendimento_unidade in ('horas', 'dias_uteis')),
  solucao_valor integer not null check (solucao_valor > 0),
  solucao_unidade text not null check (solucao_unidade in ('horas', 'dias_uteis')),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, prioridade)
);
create trigger at_sla_updated before update on public.at_sla
  for each row execute function public.tocar_updated_at();

-- ───────────── chamados ─────────────

create table public.at_chamados (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  local_id uuid not null,
  numero integer not null default 0,
  status text not null default 'aberto' check (status in (
    'aberto', 'triagem', 'visita_agendada', 'vistoriado', 'em_execucao', 'aguardando_aceite',
    'concluido', 'cancelado', 'improcedente')),
  prioridade text not null default 'normal' check (prioridade in ('urgente', 'alta', 'normal', 'baixa')),
  canal text not null default 'telefone' check (canal in ('telefone', 'whatsapp', 'email', 'presencial', 'app')),
  -- solicitante
  solicitante_nome text not null default '',
  solicitante_telefone text not null default '',
  solicitante_email text not null default '',
  solicitante_documento text not null default '', -- CPF/CNPJ
  solicitante_relacao text not null default 'proprietario'
    check (solicitante_relacao in ('proprietario', 'morador', 'sindico', 'administradora', 'outro')),
  descricao text not null default '',
  -- sistema e garantia
  sistema_id uuid,
  sistema_nome text not null default '', -- guardado no chamado (a lista da empresa pode mudar)
  codigo_sequencia text not null default '',
  data_entrega_unidade date,
  data_entrega_origem text check (data_entrega_origem in ('vistoria', 'manual')),
  garantia_prazo_anos numeric(4, 1),
  garantia_ate date,
  garantia text not null default 'a_verificar' check (garantia in ('dentro', 'fora', 'a_verificar')),
  -- quem atende
  responsavel_id uuid references auth.users (id) on delete set null,
  responsavel_nome text not null default '', -- texto livre (OS antigas)
  empreiteiro_id uuid,
  -- etapas
  aberto_em timestamptz not null default now(),
  triagem_em timestamptz,
  visita_agendada_para timestamptz,
  vistoriado_em timestamptz,
  execucao_inicio timestamptz,
  concluido_em timestamptz,
  aceite_em timestamptz,
  encerrado_em timestamptz, -- cancelado ou improcedente
  -- vistoria e solução
  parecer text check (parecer in ('procedente', 'improcedente', 'parcial')),
  causa text check (causa in ('execucao', 'projeto', 'material', 'mau_uso', 'falta_manutencao', 'desgaste', 'outro')),
  parecer_texto text not null default '',
  justificativa text not null default '', -- obrigatória para cancelar ou encerrar como improcedente
  execucao_por text check (execucao_por in ('propria', 'empreiteiro')),
  checklist jsonb not null default '[]',
  solucao text not null default '',
  fvs_verificacao_id uuid references public.inspecoes (id) on delete set null,
  -- assinaturas (imagens PNG pequenas, como na OS)
  abertura_assinatura text,
  abertura_nome text not null default '',
  tecnico_assinatura text,
  tecnico_nome text not null default '',
  aceite_assinatura text,
  aceite_nome text not null default '',
  -- origem (OS migrada)
  origem_os_id uuid unique,
  dados_legado jsonb,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, numero),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id, local_id)
    references public.locais (empresa_id, empreendimento_id, id) on delete restrict,
  foreign key (empresa_id, sistema_id) references public.at_sistemas (empresa_id, id) on delete set null (sistema_id),
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index at_chamados_empreendimento on public.at_chamados (empresa_id, empreendimento_id, aberto_em desc);
create index at_chamados_local on public.at_chamados (empresa_id, local_id);
create index at_chamados_visita on public.at_chamados (empresa_id, visita_agendada_para) where status = 'visita_agendada';

create function public.numerar_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- a cópia das OS antigas mantém o número da OS
  if coalesce(current_setting('checkobra.migrando_os', true), '') = 'sim' and new.numero > 0 then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('at_chamados:' || new.empresa_id::text));
  select coalesce(max(c.numero), 0) + 1 into new.numero
    from public.at_chamados c where c.empresa_id = new.empresa_id;
  return new;
end $$;
create trigger at_chamados_numero before insert on public.at_chamados
  for each row execute function public.numerar_at();
create trigger at_chamados_updated before update on public.at_chamados
  for each row execute function public.tocar_updated_at();

-- Fluxo (igual a src/lib/assistencia.ts):
-- aberto → triagem → visita_agendada → vistoriado → em_execucao → aguardando_aceite → concluido;
-- cancelado e improcedente encerram com justificativa; aceite recusado volta para em_execucao.
create function public.at_transicao_valida(de text, para text) returns boolean
language sql immutable set search_path = '' as $$
  select (de, para) in (
    ('aberto', 'triagem'), ('aberto', 'cancelado'),
    ('triagem', 'visita_agendada'), ('triagem', 'vistoriado'), ('triagem', 'improcedente'), ('triagem', 'cancelado'),
    ('visita_agendada', 'vistoriado'), ('visita_agendada', 'cancelado'),
    ('vistoriado', 'em_execucao'), ('vistoriado', 'improcedente'), ('vistoriado', 'cancelado'),
    ('em_execucao', 'aguardando_aceite'), ('em_execucao', 'cancelado'),
    ('aguardando_aceite', 'concluido'), ('aguardando_aceite', 'em_execucao')
  )
$$;

create function public.at_chamados_regras() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'aberto' and coalesce(current_setting('checkobra.migrando_os', true), '') <> 'sim' then
      raise exception 'Chamado novo começa aberto' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.status = old.status then
    if old.status in ('concluido', 'cancelado', 'improcedente')
       and not public.tem_papel('admin_empresa') then
      raise exception 'Chamado encerrado: só o admin da empresa altera' using errcode = '42501';
    end if;
    return new;
  end if;

  if not public.at_transicao_valida(old.status, new.status) then
    raise exception 'Passo inválido: % → %', old.status, new.status using errcode = '23514';
  end if;
  if new.status = 'visita_agendada' and new.visita_agendada_para is null then
    raise exception 'Informe a data da visita' using errcode = '23514';
  end if;
  if new.status = 'vistoriado' and new.parecer is null then
    raise exception 'Registre o parecer da vistoria' using errcode = '23514';
  end if;
  if new.status = 'em_execucao' and new.parecer not in ('procedente', 'parcial') then
    raise exception 'Só chamado procedente (ou parcial) vai para execução' using errcode = '23514';
  end if;
  if new.status in ('cancelado', 'improcedente') and length(trim(new.justificativa)) < 5 then
    raise exception 'Escreva a justificativa para encerrar' using errcode = '23514';
  end if;
  if new.status = 'concluido' and coalesce(new.aceite_assinatura, '') = '' then
    raise exception 'O aceite precisa da assinatura do cliente' using errcode = '23514';
  end if;

  case new.status
    when 'triagem' then new.triagem_em := coalesce(new.triagem_em, now());
    when 'vistoriado' then new.vistoriado_em := coalesce(new.vistoriado_em, now());
    when 'em_execucao' then new.execucao_inicio := coalesce(new.execucao_inicio, now());
    when 'concluido' then
      new.concluido_em := now();
      new.aceite_em := coalesce(new.aceite_em, now());
    when 'cancelado', 'improcedente' then new.encerrado_em := now();
    else null;
  end case;

  insert into public.at_eventos (empresa_id, chamado_id, tipo, status_de, status_para, comentario)
  values (new.empresa_id, new.id, 'status', old.status, new.status,
          case when new.status in ('cancelado', 'improcedente') then new.justificativa else '' end);
  return new;
end $$;
create trigger at_chamados_regras before insert or update on public.at_chamados
  for each row execute function public.at_chamados_regras();

-- ───────────── linha do tempo, fotos e custos ─────────────

create table public.at_eventos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  chamado_id uuid not null,
  autor_id uuid default auth.uid() references auth.users (id) on delete set null,
  tipo text not null default 'comentario' check (tipo in ('status', 'comentario', 'edicao')),
  status_de text,
  status_para text,
  comentario text not null default '',
  created_at timestamptz not null default now(),
  foreign key (empresa_id, chamado_id) references public.at_chamados (empresa_id, id) on delete cascade
);
create index at_eventos_chamado on public.at_eventos (chamado_id, created_at);

create table public.at_fotos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  chamado_id uuid not null,
  evento_id uuid references public.at_eventos (id) on delete set null,
  fase text not null default 'antes' check (fase in ('antes', 'durante', 'depois')),
  caminho text not null unique,
  legenda text not null default '',
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, chamado_id) references public.at_chamados (empresa_id, id) on delete cascade
);
create index at_fotos_chamado on public.at_fotos (chamado_id, created_at);

create table public.at_custos (
  chamado_id uuid primary key,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  material numeric(18, 2) not null default 0 check (material >= 0),
  mao_de_obra numeric(18, 2) not null default 0 check (mao_de_obra >= 0),
  empreiteiro numeric(18, 2) not null default 0 check (empreiteiro >= 0),
  materiais jsonb not null default '[]', -- [{descricao, quantidade, unidade, valor}]
  observacao text not null default '',
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, chamado_id) references public.at_chamados (empresa_id, id) on delete cascade
);
create trigger at_custos_updated before update on public.at_custos
  for each row execute function public.tocar_updated_at();

-- ───────────── RLS ─────────────

create function public.pode_ver_chamado(p_chamado uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.at_chamados c
     where c.id = p_chamado and c.empresa_id = public.minha_empresa_id()
       and public.pode_ver_empreendimento(c.empreendimento_id)
  )
$$;

do $$
declare t text;
begin
  foreach t in array array['at_sistemas', 'at_sla', 'at_chamados', 'at_eventos', 'at_fotos', 'at_custos'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- configuração: todos da empresa leem; admin e engenheiro editam
create policy at_sistemas_ver on public.at_sistemas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy at_sistemas_gerir on public.at_sistemas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy at_sla_ver on public.at_sla for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy at_sla_gerir on public.at_sla for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- chamados: vê e cria quem enxerga o empreendimento; edita o responsável, quem criou e
-- admin/engenheiro; apaga admin/engenheiro
create policy at_chamados_ver on public.at_chamados for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy at_chamados_criar on public.at_chamados for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy at_chamados_editar on public.at_chamados for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and ((select public.tem_papel('admin_empresa', 'engenheiro'))
              or criado_por = (select auth.uid()) or responsavel_id = (select auth.uid())))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy at_chamados_apagar on public.at_chamados for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- linha do tempo: quem vê o chamado vê e comenta (em nome próprio); só admin/engenheiro apaga
create policy at_eventos_ver on public.at_eventos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_chamado(chamado_id));
create policy at_eventos_criar on public.at_eventos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
              and public.pode_ver_chamado(chamado_id));
create policy at_eventos_apagar on public.at_eventos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- fotos: quem vê o chamado vê e envia; apaga quem enviou ou admin/engenheiro
create policy at_fotos_ver on public.at_fotos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_chamado(chamado_id));
create policy at_fotos_criar on public.at_fotos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and enviado_por = (select auth.uid())
              and public.pode_ver_chamado(chamado_id));
create policy at_fotos_editar on public.at_fotos for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_chamado(chamado_id)
         and (enviado_por = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));
create policy at_fotos_apagar on public.at_fotos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_chamado(chamado_id)
         and (enviado_por = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));

-- custos: só admin e engenheiro
create policy at_custos_gerencia on public.at_custos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_chamado(chamado_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_chamado(chamado_id));

revoke execute on function public.numerar_at() from public, anon, authenticated;
revoke execute on function public.at_chamados_regras() from public, anon, authenticated;

-- ───────────── Storage: fotos ─────────────

create function public.pode_ver_arquivo_at(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.at_chamados c
     where c.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3])
       and c.empreendimento_id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
       and c.empresa_id = public.uuid_ou_nulo((storage.foldername(p_nome))[1])
       and c.empresa_id = public.minha_empresa_id()
       and public.pode_ver_empreendimento(c.empreendimento_id)
  )
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('at-fotos', 'at-fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy at_fotos_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'at-fotos' and public.pode_ver_arquivo_at(name));
create policy at_fotos_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'at-fotos' and public.pode_ver_arquivo_at(name));
create policy at_fotos_arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'at-fotos' and public.pode_ver_arquivo_at(name)
         and (owner_id = (select auth.uid())::text or (select public.tem_papel('admin_empresa', 'engenheiro'))));
