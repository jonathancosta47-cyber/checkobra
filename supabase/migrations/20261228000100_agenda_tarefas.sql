-- Agenda e Tarefas: tarefas administrativas da equipe da obra (Kanban), agenda, pendências (caixa de
-- entrada), reuniões e atas, notificações no app e preferências de e-mail.
--  • Quadros de três tipos: da obra (quem vê o empreendimento), da equipe (membros da equipe e a
--    gerência) e pessoal (só o dono). Listas padrão; a de conclusão preenche concluida_em.
--  • Tarefa privada: só o responsável, os seguidores e quem criou. O responsável e os seguidores
--    sempre veem a tarefa, mesmo fora do quadro (é o "Minhas tarefas").
--  • Histórico por trigger (criação, lista, responsável, prazo) e notificações no app por trigger
--    (atribuída a mim ou à minha equipe, prazo mudou, concluída para o solicitante, @menção,
--    convite de reunião). O e-mail sai depois pela Edge Function, lendo tar_notificacoes.
--  • Agenda: eventos da obra (quem vê o empreendimento) ou pessoais (organizador e convidados).
--    Convidado externo não entra no app: responde pelo token (tar_convites_externos, sem acesso
--    direto) com as funções tar_convite_por_token / tar_responder_convite_externo.
--  • Ata ligada a uma reunião: rascunho → revisão → aprovada; cada item de ação vira tarefa.
--  • Bucket privado "tarefas": <empresa>/tarefa/<tarefa>/<arquivo>, <empresa>/ata/<ata>/<arquivo> e
--    <empresa>/pendencia/<pessoa>/<arquivo>.
-- Liberado com o módulo "tarefas" (policies restritivas plat_*).

-- ───────────── equipes ─────────────

create table public.tar_equipes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid, -- null = equipe da empresa (vale para todas as obras)
  nome text not null check (length(trim(nome)) between 1 and 80),
  cor text not null default '#173D32' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  lider_id uuid references public.perfis (id) on delete set null,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create unique index tar_equipes_nome on public.tar_equipes
  (empresa_id, coalesce(empreendimento_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(nome)));
create trigger tar_equipes_updated before update on public.tar_equipes
  for each row execute function public.tocar_updated_at();

create table public.tar_equipe_membros (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  equipe_id uuid not null,
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (equipe_id, perfil_id),
  foreign key (empresa_id, equipe_id) references public.tar_equipes (empresa_id, id) on delete cascade
);
create index tar_membros_perfil on public.tar_equipe_membros (perfil_id);

-- ───────────── quadros e listas ─────────────

create table public.tar_quadros (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tipo text not null check (tipo in ('obra', 'equipe', 'pessoal')),
  empreendimento_id uuid,
  equipe_id uuid,
  dono_id uuid references public.perfis (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  arquivado boolean not null default false,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  check (
    (tipo = 'obra' and empreendimento_id is not null and equipe_id is null and dono_id is null)
    or (tipo = 'equipe' and equipe_id is not null and dono_id is null)
    or (tipo = 'pessoal' and dono_id is not null and equipe_id is null and empreendimento_id is null)
  ),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, equipe_id) references public.tar_equipes (empresa_id, id) on delete cascade
);
create unique index tar_quadro_pessoal on public.tar_quadros (dono_id) where tipo = 'pessoal';
create index tar_quadros_emp on public.tar_quadros (empresa_id, tipo, empreendimento_id);
create trigger tar_quadros_updated before update on public.tar_quadros
  for each row execute function public.tocar_updated_at();

create table public.tar_listas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  quadro_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 80),
  ordem numeric not null default 0,
  limite_wip integer check (limite_wip is null or limite_wip > 0),
  conclusao boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, quadro_id, id),
  foreign key (empresa_id, quadro_id) references public.tar_quadros (empresa_id, id) on delete cascade
);
create index tar_listas_quadro on public.tar_listas (quadro_id, ordem);
create trigger tar_listas_updated before update on public.tar_listas
  for each row execute function public.tocar_updated_at();

-- ───────────── tarefas ─────────────

create table public.tar_tarefas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  quadro_id uuid not null,
  lista_id uuid not null,
  empreendimento_id uuid, -- obra da tarefa (a do quadro da obra; opcional nos outros)
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  descricao text not null default '' check (length(descricao) <= 10000),
  ordem numeric not null default 0,
  responsavel_id uuid references public.perfis (id) on delete set null,
  equipe_id uuid,
  seguidores uuid[] not null default '{}',
  solicitante_id uuid default auth.uid() references public.perfis (id) on delete set null,
  prioridade text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
  etiquetas text[] not null default '{}',
  inicio date,
  prazo date,
  prazo_hora time,
  estimativa_horas numeric(7, 2) check (estimativa_horas is null or estimativa_horas >= 0),
  recorrencia jsonb, -- {freq: 'diaria'|'semanal'|'mensal', intervalo, dias_semana[], dia_mes, ate}
  privada boolean not null default false,
  concluida_em timestamptz,
  origem text not null default 'manual' check (origem in ('manual', 'ata', 'pendencia', 'modulo')),
  origem_id uuid, -- item da ata ou pendência que gerou a tarefa
  vinculo_tipo text check (vinculo_tipo is null or vinculo_tipo in (
    'prazo', 'requisicao', 'cotacao', 'pedido', 'at', 'projeto', 'sst_inspecao', 'medicao', 'fvs')),
  vinculo_id uuid,
  vinculo_rotulo text not null default '' check (length(vinculo_rotulo) <= 200),
  arquivada boolean not null default false,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  check (prazo is null or inicio is null or prazo >= inicio),
  check ((vinculo_tipo is null) = (vinculo_id is null)),
  foreign key (empresa_id, quadro_id, lista_id)
    references public.tar_listas (empresa_id, quadro_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id)
    references public.empreendimentos (empresa_id, id) on delete set null (empreendimento_id),
  foreign key (empresa_id, equipe_id)
    references public.tar_equipes (empresa_id, id) on delete set null (equipe_id)
);
create index tar_tarefas_lista on public.tar_tarefas (lista_id, ordem);
create index tar_tarefas_resp on public.tar_tarefas (responsavel_id) where concluida_em is null and not arquivada;
create index tar_tarefas_seguidores on public.tar_tarefas using gin (seguidores);
create index tar_tarefas_prazo on public.tar_tarefas (empresa_id, prazo) where concluida_em is null and not arquivada;
create index tar_tarefas_vinculo on public.tar_tarefas (vinculo_tipo, vinculo_id) where vinculo_id is not null;
create trigger tar_tarefas_updated before update on public.tar_tarefas
  for each row execute function public.tocar_updated_at();

-- concluida_em: ao entrar numa lista de conclusão; limpa ao sair
create function public.tar_tarefas_conclusao() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_conclusao boolean;
begin
  if tg_op = 'INSERT' or new.lista_id is distinct from old.lista_id then
    select l.conclusao into v_conclusao from public.tar_listas l where l.id = new.lista_id;
    if coalesce(v_conclusao, false) then
      new.concluida_em := coalesce(case when tg_op = 'UPDATE' then old.concluida_em end, now());
    else
      new.concluida_em := null;
    end if;
  end if;
  return new;
end $$;
create trigger tar_tarefas_conclusao before insert or update of lista_id on public.tar_tarefas
  for each row execute function public.tar_tarefas_conclusao();
revoke execute on function public.tar_tarefas_conclusao() from public, anon, authenticated;

create function public.tar_listas_conclusao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.conclusao is distinct from old.conclusao then
    update public.tar_tarefas
       set concluida_em = case when new.conclusao then coalesce(concluida_em, now()) end
     where lista_id = new.id;
  end if;
  return new;
end $$;
create trigger tar_listas_conclusao after update of conclusao on public.tar_listas
  for each row execute function public.tar_listas_conclusao();
revoke execute on function public.tar_listas_conclusao() from public, anon, authenticated;

-- ───────────── checklist, comentários, anexos, histórico ─────────────

create table public.tar_checklist (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tarefa_id uuid not null,
  texto text not null check (length(trim(texto)) between 1 and 300),
  feito boolean not null default false,
  ordem integer not null default 0,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, tarefa_id) references public.tar_tarefas (empresa_id, id) on delete cascade
);
create index tar_checklist_tarefa on public.tar_checklist (tarefa_id, ordem);

create table public.tar_comentarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tarefa_id uuid not null,
  autor_id uuid default auth.uid() references auth.users (id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 5000),
  mencoes uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  editado_em timestamptz,
  foreign key (empresa_id, tarefa_id) references public.tar_tarefas (empresa_id, id) on delete cascade
);
create index tar_comentarios_tarefa on public.tar_comentarios (tarefa_id, created_at);

create table public.tar_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tarefa_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 200),
  caminho text not null,
  tamanho bigint not null default 0 check (tamanho >= 0),
  tipo_mime text not null default '',
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, tarefa_id) references public.tar_tarefas (empresa_id, id) on delete cascade
);
create index tar_anexos_tarefa on public.tar_anexos (tarefa_id, created_at);

create table public.tar_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tarefa_id uuid not null,
  tipo text not null check (tipo in ('criada', 'lista', 'responsavel', 'prazo', 'equipe')),
  de text not null default '',
  para text not null default '',
  usuario_id uuid references auth.users (id) on delete set null,
  em timestamptz not null default now(),
  foreign key (empresa_id, tarefa_id) references public.tar_tarefas (empresa_id, id) on delete cascade
);
create index tar_historico_tarefa on public.tar_historico (tarefa_id, em);

-- ───────────── pendências (caixa de entrada) ─────────────

create table public.tar_pendencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  dono_id uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  empreendimento_id uuid,
  texto text not null default '' check (length(texto) <= 1000),
  foto_path text,
  audio_path text,
  status text not null default 'caixa' check (status in ('caixa', 'tarefa', 'compromisso', 'reuniao', 'arquivada')),
  destino_id uuid, -- tarefa ou evento criado na triagem
  created_at timestamptz not null default now(),
  triada_em timestamptz,
  check (length(trim(texto)) > 0 or foto_path is not null or audio_path is not null),
  foreign key (empresa_id, empreendimento_id)
    references public.empreendimentos (empresa_id, id) on delete set null (empreendimento_id)
);
create index tar_pendencias_dono on public.tar_pendencias (dono_id, status, created_at desc);

-- ───────────── agenda ─────────────

create table public.tar_eventos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid, -- null = compromisso pessoal (organizador e convidados)
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  tipo text not null default 'compromisso'
    check (tipo in ('reuniao', 'compromisso', 'visita', 'vistoria', 'prazo', 'lembrete')),
  inicio timestamptz not null,
  fim timestamptz not null,
  dia_inteiro boolean not null default false,
  local text not null default '' check (length(local) <= 300),
  link text not null default '' check (length(link) <= 500),
  pauta text not null default '' check (length(pauta) <= 5000),
  modelo_reuniao text check (modelo_reuniao is null or modelo_reuniao in ('obra_semanal', 'projetistas', 'cliente', 'seguranca')),
  recorrencia jsonb,
  lembretes integer[] not null default '{1440,30}', -- minutos antes
  cancelado boolean not null default false,
  organizador_id uuid default auth.uid() references public.perfis (id) on delete set null,
  sequencia integer not null default 0, -- sobe a cada remarcação (SEQUENCE do .ics)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  check (fim >= inicio),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index tar_eventos_periodo on public.tar_eventos (empresa_id, inicio, fim) where not cancelado;
create trigger tar_eventos_updated before update on public.tar_eventos
  for each row execute function public.tocar_updated_at();

create table public.tar_evento_participantes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  evento_id uuid not null,
  perfil_id uuid references public.perfis (id) on delete cascade,
  equipe_id uuid,
  nome text not null default '' check (length(nome) <= 120),
  email text not null default '' check (length(email) <= 200),
  resposta text not null default 'pendente' check (resposta in ('pendente', 'aceito', 'recusado', 'talvez')),
  respondido_em timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(perfil_id, equipe_id) <= 1),
  check (perfil_id is not null or equipe_id is not null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  foreign key (empresa_id, evento_id) references public.tar_eventos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, equipe_id) references public.tar_equipes (empresa_id, id) on delete cascade
);
create index tar_participantes_evento on public.tar_evento_participantes (evento_id);
create index tar_participantes_perfil on public.tar_evento_participantes (perfil_id) where perfil_id is not null;
create unique index tar_participante_unico_perfil on public.tar_evento_participantes (evento_id, perfil_id) where perfil_id is not null;

-- token do convidado externo: sem acesso pela API (só as funções abaixo leem)
create table public.tar_convites_externos (
  participante_id uuid primary key references public.tar_evento_participantes (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create function public.tar_participante_token() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.perfil_id is null and new.equipe_id is null then
    insert into public.tar_convites_externos (participante_id, empresa_id)
    values (new.id, new.empresa_id) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger tar_participante_token after insert on public.tar_evento_participantes
  for each row execute function public.tar_participante_token();
revoke execute on function public.tar_participante_token() from public, anon, authenticated;

-- ───────────── atas ─────────────

create table public.tar_atas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  evento_id uuid not null,
  modelo text check (modelo is null or modelo in ('obra_semanal', 'projetistas', 'cliente', 'seguranca')),
  presencas jsonb not null default '[]', -- [{participante_id?, perfil_id?, nome, presente}]
  assuntos jsonb not null default '[]',  -- [{titulo, anotacoes, decisoes: [texto]}]
  status text not null default 'rascunho' check (status in ('rascunho', 'revisao', 'aprovada')),
  enviada_revisao_em timestamptz,
  aprovada_por uuid references public.perfis (id) on delete set null,
  aprovada_em timestamptz,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (evento_id),
  foreign key (empresa_id, evento_id) references public.tar_eventos (empresa_id, id) on delete cascade
);
create trigger tar_atas_updated before update on public.tar_atas
  for each row execute function public.tocar_updated_at();

create table public.tar_ata_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  ata_id uuid not null,
  descricao text not null check (length(trim(descricao)) between 1 and 300),
  responsavel_id uuid references public.perfis (id) on delete set null,
  prazo date,
  ordem integer not null default 0,
  tarefa_id uuid, -- a tarefa gerada ao salvar
  created_at timestamptz not null default now(),
  foreign key (empresa_id, ata_id) references public.tar_atas (empresa_id, id) on delete cascade,
  foreign key (empresa_id, tarefa_id) references public.tar_tarefas (empresa_id, id) on delete set null (tarefa_id)
);
create index tar_ata_itens_ata on public.tar_ata_itens (ata_id, ordem);

create table public.tar_ata_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  ata_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 200),
  caminho text not null,
  tamanho bigint not null default 0 check (tamanho >= 0),
  tipo_mime text not null default '',
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, ata_id) references public.tar_atas (empresa_id, id) on delete cascade
);

-- ───────────── notificações e preferências ─────────────

create table public.tar_notificacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  tipo text not null check (tipo in ('atribuida', 'atribuida_equipe', 'prazo_amanha', 'atrasada', 'mencao',
    'prazo_alterado', 'responsavel_alterado', 'concluida', 'convite', 'evento_alterado', 'evento_cancelado',
    'lembrete', 'ata_revisao', 'ata_aprovada', 'resposta_convite')),
  titulo text not null check (length(titulo) <= 300),
  corpo text not null default '' check (length(corpo) <= 1000),
  link text not null default '',
  tarefa_id uuid references public.tar_tarefas (id) on delete cascade,
  evento_id uuid references public.tar_eventos (id) on delete cascade,
  ator_id uuid references public.perfis (id) on delete set null,
  lida_em timestamptz,
  email_enviado_em timestamptz,
  created_at timestamptz not null default now()
);
create index tar_notif_pessoa on public.tar_notificacoes (perfil_id, created_at desc);
create index tar_notif_nao_lidas on public.tar_notificacoes (perfil_id) where lida_em is null;
create index tar_notif_email on public.tar_notificacoes (created_at) where email_enviado_em is null;

create table public.tar_preferencias (
  perfil_id uuid primary key references public.perfis (id) on delete cascade,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  emails text[] not null default array['atribuida', 'atribuida_equipe', 'prazo_amanha', 'atrasada', 'mencao',
    'prazo_alterado', 'responsavel_alterado', 'concluida', 'convite', 'evento_alterado', 'evento_cancelado',
    'lembrete', 'ata_revisao', 'ata_aprovada'],
  resumo_diario boolean not null default false,
  resumo_hora smallint not null default 7 check (resumo_hora between 0 and 23),
  agenda_mostra_prazos boolean not null default true,
  ics_token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
create trigger tar_preferencias_updated before update on public.tar_preferencias
  for each row execute function public.tocar_updated_at();

-- ───────────── acesso ─────────────

create function public.tar_gestor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'engenheiro')
$$;

create function public.tar_membro_equipe(p_equipe uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tar_equipe_membros m
                  where m.equipe_id = p_equipe and m.perfil_id = auth.uid()
                    and m.empresa_id = public.minha_empresa_id())
      or exists (select 1 from public.tar_equipes e
                  where e.id = p_equipe and e.lider_id = auth.uid()
                    and e.empresa_id = public.minha_empresa_id())
$$;

create function public.tar_lider_equipe(p_equipe uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tar_equipes e
                  where e.id = p_equipe and e.lider_id = auth.uid()
                    and e.empresa_id = public.minha_empresa_id())
$$;

-- quem vê o quadro: obra = quem vê o empreendimento; equipe = membros e gerência; pessoal = o dono
-- (pelas colunas: a policy da própria linha não pode procurar o quadro pelo id no INSERT … RETURNING)
create function public.tar_ve_quadro(p_tipo text, p_empreendimento uuid, p_equipe uuid, p_dono uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_tipo
           when 'obra' then public.pode_ver_empreendimento(p_empreendimento)
           when 'equipe' then public.tar_gestor() or public.tar_membro_equipe(p_equipe)
           else p_dono = auth.uid()
         end
$$;

create function public.tar_pode_ver_quadro(p_quadro uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tar_quadros q
     where q.id = p_quadro and q.empresa_id = public.minha_empresa_id()
       and public.tar_ve_quadro(q.tipo, q.empreendimento_id, q.equipe_id, q.dono_id))
$$;

-- quem organiza o quadro (listas, nome): obra = gerência; equipe = gerência ou líder; pessoal = dono
create function public.tar_pode_gerir_quadro(p_quadro uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tar_quadros q
     where q.id = p_quadro and q.empresa_id = public.minha_empresa_id()
       and case q.tipo
             when 'obra' then public.tar_gestor() and public.pode_ver_empreendimento(q.empreendimento_id)
             when 'equipe' then public.tar_gestor() or public.tar_lider_equipe(q.equipe_id)
             else q.dono_id = auth.uid()
           end)
$$;

create function public.tar_pode_ver_tarefa(p_tarefa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tar_tarefas t
     where t.id = p_tarefa and t.empresa_id = public.minha_empresa_id()
       and (t.responsavel_id = auth.uid() or auth.uid() = any (t.seguidores) or t.criado_por = auth.uid()
            or (not t.privada and public.tar_pode_ver_quadro(t.quadro_id))))
$$;

-- sou convidado (eu ou a minha equipe)?
create function public.tar_convidado(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tar_evento_participantes p
                  where p.evento_id = p_evento
                    and (p.perfil_id = auth.uid()
                         or (p.equipe_id is not null and public.tar_membro_equipe(p.equipe_id))))
$$;

create function public.tar_pode_ver_evento(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tar_eventos e
     where e.id = p_evento and e.empresa_id = public.minha_empresa_id()
       and (e.organizador_id = auth.uid()
            or (e.empreendimento_id is not null and public.pode_ver_empreendimento(e.empreendimento_id))
            or public.tar_convidado(e.id)))
$$;

create function public.tar_pode_gerir_evento(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tar_eventos e
     where e.id = p_evento and e.empresa_id = public.minha_empresa_id()
       and (e.organizador_id = auth.uid()
            or (public.tar_gestor() and (e.empreendimento_id is null or public.pode_ver_empreendimento(e.empreendimento_id)))))
$$;

create function public.tar_pode_ver_ata(p_ata uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tar_atas a where a.id = p_ata and public.tar_pode_ver_evento(a.evento_id))
$$;

-- ───────────── histórico e notificações (triggers) ─────────────

create function public.tar_nome_perfil(p uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(trim(f.nome), '') from public.perfis f where f.id = p), '')
$$;

create function public.tar_notificar(
  p_empresa uuid, p_pessoa uuid, p_tipo text, p_titulo text, p_corpo text, p_link text,
  p_tarefa uuid default null, p_evento uuid default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.tar_notificacoes (empresa_id, perfil_id, tipo, titulo, corpo, link, tarefa_id, evento_id, ator_id)
  select p_empresa, p_pessoa, p_tipo, left(p_titulo, 300), left(coalesce(p_corpo, ''), 1000), p_link, p_tarefa, p_evento, auth.uid()
   where p_pessoa is not null and p_pessoa is distinct from auth.uid()
$$;
revoke execute on function public.tar_notificar(uuid, uuid, text, text, text, text, uuid, uuid) from public, anon, authenticated;

create function public.tar_tarefas_eventos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_link text := '/tarefas?tarefa=' || new.id;
  v_quem text := public.tar_nome_perfil(auth.uid());
  m record;
begin
  -- histórico
  if tg_op = 'INSERT' then
    insert into public.tar_historico (empresa_id, tarefa_id, tipo, para, usuario_id)
    values (new.empresa_id, new.id, 'criada', coalesce((select l.nome from public.tar_listas l where l.id = new.lista_id), ''), auth.uid());
  else
    if new.lista_id is distinct from old.lista_id then
      insert into public.tar_historico (empresa_id, tarefa_id, tipo, de, para, usuario_id)
      values (new.empresa_id, new.id, 'lista',
              coalesce((select l.nome from public.tar_listas l where l.id = old.lista_id), ''),
              coalesce((select l.nome from public.tar_listas l where l.id = new.lista_id), ''), auth.uid());
    end if;
    if new.responsavel_id is distinct from old.responsavel_id then
      insert into public.tar_historico (empresa_id, tarefa_id, tipo, de, para, usuario_id)
      values (new.empresa_id, new.id, 'responsavel', public.tar_nome_perfil(old.responsavel_id),
              public.tar_nome_perfil(new.responsavel_id), auth.uid());
    end if;
    if new.prazo is distinct from old.prazo or new.prazo_hora is distinct from old.prazo_hora then
      insert into public.tar_historico (empresa_id, tarefa_id, tipo, de, para, usuario_id)
      values (new.empresa_id, new.id, 'prazo', coalesce(old.prazo::text, ''), coalesce(new.prazo::text, ''), auth.uid());
    end if;
    if new.equipe_id is distinct from old.equipe_id then
      insert into public.tar_historico (empresa_id, tarefa_id, tipo, de, para, usuario_id)
      values (new.empresa_id, new.id, 'equipe',
              coalesce((select e.nome from public.tar_equipes e where e.id = old.equipe_id), ''),
              coalesce((select e.nome from public.tar_equipes e where e.id = new.equipe_id), ''), auth.uid());
    end if;
  end if;

  -- notificações (nunca para quem fez a ação)
  if new.responsavel_id is not null
     and (tg_op = 'INSERT' or new.responsavel_id is distinct from old.responsavel_id) then
    perform public.tar_notificar(new.empresa_id, new.responsavel_id,
      case when tg_op = 'INSERT' then 'atribuida' else 'responsavel_alterado' end,
      'Tarefa para você: ' || new.titulo,
      case when v_quem <> '' then 'Atribuída por ' || v_quem else '' end, v_link, new.id);
  end if;
  if new.equipe_id is not null and new.responsavel_id is null
     and (tg_op = 'INSERT' or new.equipe_id is distinct from old.equipe_id) then
    for m in select em.perfil_id from public.tar_equipe_membros em where em.equipe_id = new.equipe_id loop
      perform public.tar_notificar(new.empresa_id, m.perfil_id, 'atribuida_equipe',
        'Tarefa para a sua equipe: ' || new.titulo,
        coalesce((select e.nome from public.tar_equipes e where e.id = new.equipe_id), ''), v_link, new.id);
    end loop;
  end if;
  if tg_op = 'UPDATE' and new.prazo is distinct from old.prazo and new.prazo is not null then
    perform public.tar_notificar(new.empresa_id, new.responsavel_id, 'prazo_alterado',
      'Prazo alterado: ' || new.titulo, 'Novo prazo: ' || to_char(new.prazo, 'DD/MM/YYYY'), v_link, new.id);
  end if;
  if tg_op = 'UPDATE' and new.concluida_em is not null and old.concluida_em is null then
    perform public.tar_notificar(new.empresa_id, new.solicitante_id, 'concluida',
      'Tarefa concluída: ' || new.titulo,
      case when v_quem <> '' then 'Concluída por ' || v_quem else '' end, v_link, new.id);
  end if;
  return null;
end $$;
create trigger tar_tarefas_eventos after insert or update of lista_id, responsavel_id, prazo, prazo_hora, equipe_id, concluida_em
  on public.tar_tarefas for each row execute function public.tar_tarefas_eventos();
revoke execute on function public.tar_tarefas_eventos() from public, anon, authenticated;

create function public.tar_comentarios_mencoes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t record;
  p uuid;
begin
  select id, titulo, empresa_id into t from public.tar_tarefas where id = new.tarefa_id;
  foreach p in array new.mencoes loop
    perform public.tar_notificar(t.empresa_id, p, 'mencao',
      public.tar_nome_perfil(new.autor_id) || ' mencionou você: ' || t.titulo,
      left(new.texto, 300), '/tarefas?tarefa=' || t.id, t.id);
  end loop;
  return null;
end $$;
create trigger tar_comentarios_mencoes after insert on public.tar_comentarios
  for each row execute function public.tar_comentarios_mencoes();
revoke execute on function public.tar_comentarios_mencoes() from public, anon, authenticated;

create function public.tar_participantes_convite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  m record;
begin
  select id, empresa_id, titulo, inicio into e from public.tar_eventos where id = new.evento_id;
  if new.perfil_id is not null then
    perform public.tar_notificar(e.empresa_id, new.perfil_id, 'convite', 'Convite: ' || e.titulo,
      to_char(e.inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
      '/tarefas?aba=agenda&evento=' || e.id, null, e.id);
  elsif new.equipe_id is not null then
    for m in select em.perfil_id from public.tar_equipe_membros em where em.equipe_id = new.equipe_id loop
      perform public.tar_notificar(e.empresa_id, m.perfil_id, 'convite', 'Convite: ' || e.titulo,
        to_char(e.inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
        '/tarefas?aba=agenda&evento=' || e.id, null, e.id);
    end loop;
  end if;
  return null;
end $$;
create trigger tar_participantes_convite after insert on public.tar_evento_participantes
  for each row execute function public.tar_participantes_convite();
revoke execute on function public.tar_participantes_convite() from public, anon, authenticated;

-- remarcação (sobe a sequência do .ics) e cancelamento avisam os convidados internos
create function public.tar_eventos_alterado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.inicio is distinct from old.inicio or new.fim is distinct from old.fim
     or new.cancelado is distinct from old.cancelado then
    new.sequencia := old.sequencia + 1;
  end if;
  return new;
end $$;
create trigger tar_eventos_sequencia before update on public.tar_eventos
  for each row execute function public.tar_eventos_alterado();
revoke execute on function public.tar_eventos_alterado() from public, anon, authenticated;

create function public.tar_eventos_avisar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p record;
  v_tipo text;
begin
  if new.cancelado and not old.cancelado then v_tipo := 'evento_cancelado';
  elsif new.inicio is distinct from old.inicio or new.fim is distinct from old.fim then v_tipo := 'evento_alterado';
  else return null;
  end if;
  for p in
    select distinct coalesce(ep.perfil_id, em.perfil_id) as perfil_id
      from public.tar_evento_participantes ep
      left join public.tar_equipe_membros em on em.equipe_id = ep.equipe_id
     where ep.evento_id = new.id and coalesce(ep.perfil_id, em.perfil_id) is not null
  loop
    perform public.tar_notificar(new.empresa_id, p.perfil_id, v_tipo,
      case v_tipo when 'evento_cancelado' then 'Cancelado: ' else 'Remarcado: ' end || new.titulo,
      to_char(new.inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
      '/tarefas?aba=agenda&evento=' || new.id, null, new.id);
  end loop;
  return null;
end $$;
create trigger tar_eventos_avisar after update of inicio, fim, cancelado on public.tar_eventos
  for each row execute function public.tar_eventos_avisar();
revoke execute on function public.tar_eventos_avisar() from public, anon, authenticated;

-- ───────────── grants e RLS ─────────────

do $$
declare
  t text;
begin
  foreach t in array array['tar_equipes', 'tar_equipe_membros', 'tar_quadros', 'tar_listas', 'tar_tarefas',
    'tar_checklist', 'tar_comentarios', 'tar_anexos', 'tar_historico', 'tar_pendencias', 'tar_eventos',
    'tar_evento_participantes', 'tar_atas', 'tar_ata_itens', 'tar_ata_anexos', 'tar_notificacoes',
    'tar_preferencias'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'tarefas');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'tarefas');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'tarefas', 'tarefas');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'tarefas');
  end loop;
end $$;
revoke all on public.tar_historico from authenticated;
grant select on public.tar_historico to authenticated;
-- convites externos: ninguém lê pela API
revoke all on public.tar_convites_externos from public, anon, authenticated;
grant all on public.tar_convites_externos to service_role;
alter table public.tar_convites_externos enable row level security;

-- equipes: a empresa toda vê (para atribuir); grava a gerência; o líder mexe nos membros
create policy tar_equipes_ver on public.tar_equipes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy tar_equipes_gravar on public.tar_equipes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tar_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tar_gestor()));
create policy tar_membros_ver on public.tar_equipe_membros for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy tar_membros_gravar on public.tar_equipe_membros for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.tar_gestor()) or public.tar_lider_equipe(equipe_id)))
  with check (empresa_id = (select public.minha_empresa_id())
              and ((select public.tar_gestor()) or public.tar_lider_equipe(equipe_id)));

-- quadros
create policy tar_quadros_ver on public.tar_quadros for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and public.tar_ve_quadro(tipo, empreendimento_id, equipe_id, dono_id));
create policy tar_quadros_criar on public.tar_quadros for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and case tipo
    when 'obra' then (select public.tar_gestor()) and public.pode_ver_empreendimento(empreendimento_id)
    when 'equipe' then (select public.tar_gestor()) or public.tar_lider_equipe(equipe_id)
    else dono_id = (select auth.uid()) end);
create policy tar_quadros_alterar on public.tar_quadros for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_quadro(id))
  with check (empresa_id = (select public.minha_empresa_id()) and case tipo
    when 'obra' then (select public.tar_gestor()) and public.pode_ver_empreendimento(empreendimento_id)
    when 'equipe' then (select public.tar_gestor()) or public.tar_lider_equipe(equipe_id)
    else dono_id = (select auth.uid()) end);
create policy tar_quadros_apagar on public.tar_quadros for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_quadro(id));

create policy tar_listas_ver on public.tar_listas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_quadro(quadro_id));
create policy tar_listas_gravar on public.tar_listas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_quadro(quadro_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_quadro(quadro_id));

-- tarefas: quem vê o quadro (privada: só responsável, seguidores e quem criou) vê e edita;
-- o responsável e os seguidores sempre veem; apaga quem criou ou quem organiza o quadro
create policy tar_tarefas_ver on public.tar_tarefas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (responsavel_id = (select auth.uid()) or (select auth.uid()) = any (seguidores)
              or criado_por = (select auth.uid())
              or (not privada and public.tar_pode_ver_quadro(quadro_id))));
create policy tar_tarefas_criar on public.tar_tarefas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.tar_pode_ver_quadro(quadro_id));
create policy tar_tarefas_alterar on public.tar_tarefas for update to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (responsavel_id = (select auth.uid()) or (select auth.uid()) = any (seguidores)
              or criado_por = (select auth.uid())
              or (not privada and public.tar_pode_ver_quadro(quadro_id))))
  with check (empresa_id = (select public.minha_empresa_id())
              and (public.tar_pode_ver_quadro(quadro_id) or responsavel_id = (select auth.uid())
                   or criado_por = (select auth.uid())));
create policy tar_tarefas_apagar on public.tar_tarefas for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (criado_por = (select auth.uid()) or public.tar_pode_gerir_quadro(quadro_id)));

-- checklist, comentários, anexos e histórico: quem vê a tarefa
create policy tar_checklist_ver on public.tar_checklist for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id));
create policy tar_checklist_gravar on public.tar_checklist for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id));

create policy tar_comentarios_ver on public.tar_comentarios for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id));
create policy tar_comentarios_criar on public.tar_comentarios for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
              and public.tar_pode_ver_tarefa(tarefa_id));
create policy tar_comentarios_alterar on public.tar_comentarios for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid()))
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid()));
create policy tar_comentarios_apagar on public.tar_comentarios for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id)
         and (autor_id = (select auth.uid()) or (select public.tar_gestor())));

create policy tar_anexos_ver on public.tar_anexos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id));
create policy tar_anexos_criar on public.tar_anexos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and enviado_por = (select auth.uid())
              and public.tar_pode_ver_tarefa(tarefa_id));
create policy tar_anexos_apagar on public.tar_anexos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id)
         and (enviado_por = (select auth.uid()) or (select public.tar_gestor())));

create policy tar_historico_ver on public.tar_historico for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_tarefa(tarefa_id));

-- pendências: só o dono (as marcadas para a reunião: quem vê a obra também)
create policy tar_pendencias_ver on public.tar_pendencias for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (dono_id = (select auth.uid())
              or (status = 'reuniao' and empreendimento_id is not null and public.pode_ver_empreendimento(empreendimento_id))));
create policy tar_pendencias_gravar on public.tar_pendencias for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and dono_id = (select auth.uid()))
  with check (empresa_id = (select public.minha_empresa_id()) and dono_id = (select auth.uid()));

-- agenda
create policy tar_eventos_ver on public.tar_eventos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (organizador_id = (select auth.uid())
              or (empreendimento_id is not null and public.pode_ver_empreendimento(empreendimento_id))
              or public.tar_convidado(id)));
create policy tar_eventos_criar on public.tar_eventos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and organizador_id = (select auth.uid())
              and (empreendimento_id is null or public.pode_ver_empreendimento(empreendimento_id)));
create policy tar_eventos_alterar on public.tar_eventos for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (empreendimento_id is null or public.pode_ver_empreendimento(empreendimento_id)));
create policy tar_eventos_apagar on public.tar_eventos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(id));

create policy tar_participantes_ver on public.tar_evento_participantes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_evento(evento_id));
create policy tar_participantes_gravar on public.tar_evento_participantes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(evento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(evento_id));

-- atas: quem vê a reunião vê; escreve quem organiza (ou a gerência); aprovada fica fechada
create policy tar_atas_ver on public.tar_atas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_evento(evento_id));
create policy tar_atas_gravar on public.tar_atas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(evento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_gerir_evento(evento_id));
create policy tar_ata_itens_ver on public.tar_ata_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_ata(ata_id));
create policy tar_ata_itens_gravar on public.tar_ata_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and exists (select 1 from public.tar_atas a where a.id = ata_id and public.tar_pode_gerir_evento(a.evento_id)))
  with check (empresa_id = (select public.minha_empresa_id())
              and exists (select 1 from public.tar_atas a where a.id = ata_id and public.tar_pode_gerir_evento(a.evento_id)));
create policy tar_ata_anexos_ver on public.tar_ata_anexos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.tar_pode_ver_ata(ata_id));
create policy tar_ata_anexos_gravar on public.tar_ata_anexos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and exists (select 1 from public.tar_atas a where a.id = ata_id and public.tar_pode_gerir_evento(a.evento_id)))
  with check (empresa_id = (select public.minha_empresa_id())
              and exists (select 1 from public.tar_atas a where a.id = ata_id and public.tar_pode_gerir_evento(a.evento_id)));

-- notificações: cada um vê e marca as suas (criadas só pelos triggers e pela Edge Function)
create policy tar_notif_ver on public.tar_notificacoes for select to authenticated
  using (perfil_id = (select auth.uid()));
create policy tar_notif_marcar on public.tar_notificacoes for update to authenticated
  using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
create policy tar_notif_apagar on public.tar_notificacoes for delete to authenticated
  using (perfil_id = (select auth.uid()));
revoke insert on public.tar_notificacoes from authenticated;

create policy tar_prefs_proprias on public.tar_preferencias for all to authenticated
  using (perfil_id = (select auth.uid()))
  with check (perfil_id = (select auth.uid()) and empresa_id = (select public.minha_empresa_id()));

-- ───────────── RPCs ─────────────

-- Cria o quadro com as listas padrão (direitos de quem chama: a RLS decide quem pode).
create function public.tar_criar_quadro(
  p_tipo text, p_nome text, p_empreendimento uuid default null, p_equipe uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_quadro uuid;
  v_listas text[] := array['A fazer', 'Em andamento', 'Aguardando terceiros', 'Em revisão', 'Concluído'];
  i integer;
begin
  insert into public.tar_quadros (tipo, nome, empreendimento_id, equipe_id, dono_id)
  values (p_tipo, trim(p_nome), p_empreendimento, p_equipe, case when p_tipo = 'pessoal' then auth.uid() end)
  returning id into v_quadro;
  for i in 1 .. array_length(v_listas, 1) loop
    insert into public.tar_listas (quadro_id, nome, ordem, conclusao)
    values (v_quadro, v_listas[i], i * 1024, i = array_length(v_listas, 1));
  end loop;
  return v_quadro;
end $$;
revoke execute on function public.tar_criar_quadro(text, text, uuid, uuid) from public, anon;
grant execute on function public.tar_criar_quadro(text, text, uuid, uuid) to authenticated;

-- O quadro pessoal ("Minhas tarefas"): devolve o existente ou cria.
create function public.tar_meu_quadro() returns uuid
language plpgsql set search_path = '' as $$
declare
  v uuid;
begin
  select q.id into v from public.tar_quadros q where q.tipo = 'pessoal' and q.dono_id = auth.uid();
  if v is null then
    v := public.tar_criar_quadro('pessoal', 'Minhas tarefas');
  end if;
  return v;
end $$;
revoke execute on function public.tar_meu_quadro() from public, anon;
grant execute on function public.tar_meu_quadro() to authenticated;

create function public.tar_rebalancear(p_lista uuid) returns void
language sql set search_path = '' as $$
  update public.tar_tarefas t set ordem = n.pos * 1024
    from (select id, row_number() over (order by ordem, created_at) as pos
            from public.tar_tarefas where lista_id = p_lista) n
   where t.id = n.id and t.ordem is distinct from n.pos * 1024
$$;
revoke execute on function public.tar_rebalancear(uuid) from public, anon;
grant execute on function public.tar_rebalancear(uuid) to authenticated;

-- Resposta ao convite: o próprio convidado interno (só a coluna resposta).
create function public.tar_responder_convite(p_evento uuid, p_resposta text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
begin
  if p_resposta not in ('aceito', 'recusado', 'talvez') then
    raise exception 'Resposta inválida' using errcode = '22023';
  end if;
  update public.tar_evento_participantes
     set resposta = p_resposta, respondido_em = now()
   where evento_id = p_evento and perfil_id = auth.uid() and empresa_id = public.minha_empresa_id();
  if not found then
    raise exception 'Você não é convidado desta reunião' using errcode = '42501';
  end if;
  select id, empresa_id, titulo, organizador_id into e from public.tar_eventos where id = p_evento;
  perform public.tar_notificar(e.empresa_id, e.organizador_id, 'resposta_convite',
    public.tar_nome_perfil(auth.uid()) || ' ' || case p_resposta when 'aceito' then 'aceitou' when 'recusado' then 'recusou' else 'talvez vá' end || ': ' || e.titulo,
    '', '/tarefas?aba=agenda&evento=' || e.id, null, e.id);
end $$;
revoke execute on function public.tar_responder_convite(uuid, text) from public, anon;
grant execute on function public.tar_responder_convite(uuid, text) to authenticated;

-- Convidado externo (sem login): vê o convite e responde só com o token do e-mail.
create function public.tar_convite_por_token(p_token uuid)
returns table (titulo text, inicio timestamptz, fim timestamptz, dia_inteiro boolean, local text, link text,
               organizador text, empresa text, nome text, resposta text, cancelado boolean)
language sql stable security definer set search_path = '' as $$
  select e.titulo, e.inicio, e.fim, e.dia_inteiro, e.local, e.link,
         public.tar_nome_perfil(e.organizador_id), coalesce(emp.nome, ''), p.nome, p.resposta, e.cancelado
    from public.tar_convites_externos c
    join public.tar_evento_participantes p on p.id = c.participante_id
    join public.tar_eventos e on e.id = p.evento_id
    left join public.empresas emp on emp.id = e.empresa_id
   where c.token = p_token
$$;
revoke execute on function public.tar_convite_por_token(uuid) from public;
grant execute on function public.tar_convite_por_token(uuid) to anon, authenticated;

create function public.tar_responder_convite_externo(p_token uuid, p_resposta text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_part uuid;
  e record;
  v_nome text;
begin
  if p_resposta not in ('aceito', 'recusado', 'talvez') then
    raise exception 'Resposta inválida' using errcode = '22023';
  end if;
  select c.participante_id into v_part from public.tar_convites_externos c where c.token = p_token;
  if v_part is null then return false; end if;
  update public.tar_evento_participantes set resposta = p_resposta, respondido_em = now()
   where id = v_part returning nullif(trim(nome), '') into v_nome;
  select ev.id, ev.empresa_id, ev.titulo, ev.organizador_id into e
    from public.tar_eventos ev join public.tar_evento_participantes p on p.evento_id = ev.id where p.id = v_part;
  insert into public.tar_notificacoes (empresa_id, perfil_id, tipo, titulo, link, evento_id)
  select e.empresa_id, e.organizador_id, 'resposta_convite',
         coalesce(v_nome, 'Convidado') || ' ' || case p_resposta when 'aceito' then 'aceitou' when 'recusado' then 'recusou' else 'talvez vá' end || ': ' || e.titulo,
         '/tarefas?aba=agenda&evento=' || e.id, e.id
   where e.organizador_id is not null;
  return true;
end $$;
revoke execute on function public.tar_responder_convite_externo(uuid, text) from public;
grant execute on function public.tar_responder_convite_externo(uuid, text) to anon, authenticated;

-- Disponibilidade dos convidados internos: eventos que se sobrepõem ao horário (sem revelar títulos
-- de eventos que a pessoa não vê).
create function public.tar_ocupados(p_pessoas uuid[], p_inicio timestamptz, p_fim timestamptz)
returns table (perfil_id uuid, inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct pe.pid, e.inicio, e.fim
    from unnest(p_pessoas) as pe (pid)
    join public.tar_eventos e on e.empresa_id = public.minha_empresa_id() and not e.cancelado
     and e.inicio < p_fim and e.fim > p_inicio
   where e.organizador_id = pe.pid
      or exists (select 1 from public.tar_evento_participantes p
                  left join public.tar_equipe_membros m on m.equipe_id = p.equipe_id
                  where p.evento_id = e.id and coalesce(p.perfil_id, m.perfil_id) = pe.pid
                    and p.resposta <> 'recusado')
$$;
revoke execute on function public.tar_ocupados(uuid[], timestamptz, timestamptz) from public, anon;
grant execute on function public.tar_ocupados(uuid[], timestamptz, timestamptz) to authenticated;

-- ───────────── Storage ─────────────

create function public.tar_pode_arquivo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.uuid_ou_nulo((storage.foldername(p_nome))[1]) = public.minha_empresa_id()
     and case (storage.foldername(p_nome))[2]
           when 'tarefa' then public.tar_pode_ver_tarefa(public.uuid_ou_nulo((storage.foldername(p_nome))[3]))
           when 'ata' then public.tar_pode_ver_ata(public.uuid_ou_nulo((storage.foldername(p_nome))[3]))
           when 'pendencia' then public.uuid_ou_nulo((storage.foldername(p_nome))[3]) = auth.uid()
           else false
         end
$$;

insert into storage.buckets (id, name, public)
values ('tarefas', 'tarefas', false)
on conflict (id) do nothing;

create policy tarefas_ver on storage.objects for select to authenticated
  using (bucket_id = 'tarefas' and public.tar_pode_arquivo(name));
create policy tarefas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'tarefas' and public.tar_pode_arquivo(name));
create policy tarefas_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'tarefas' and public.tar_pode_arquivo(name)
         and (owner_id = (select auth.uid())::text or (select public.tar_gestor())));

-- ───────────── módulo ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('tarefas', 'Agenda e Tarefas', 'Kanban da equipe, agenda, pendências, reuniões, atas e PDF da semana', 'Gestão', 55, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'tarefas' from public.plano_modulos where modulo_chave = 'projetos'
  on conflict do nothing;
