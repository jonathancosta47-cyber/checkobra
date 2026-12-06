-- Plataforma SaaS: administrador master (dono da plataforma, acima das empresas), catálogo de
-- módulos, planos, assinaturas, exceções por assinante (módulos e limites), auditoria e a
-- liberação de módulos aplicada NO BANCO.
--  • plataforma_admins: só por SQL (sem policy de escrita para authenticated). Ver o comando no fim.
--  • modulo_contratado(empresa, módulo): está no plano ou liberado como extra válido (e não
--    bloqueado), sem olhar a situação da assinatura. Define a LEITURA.
--  • modulo_liberado(empresa, módulo): contratado E assinatura em situação válida (teste no prazo,
--    ativa, inadimplente dentro da carência). Define a ESCRITA, junto com empresa_pode_escrever.
--  • Tabelas dos módulos ganham policies RESTRITIVAS (combinadas por "E" com as atuais): ler exige
--    o módulo contratado; inserir/alterar/apagar exigem o módulo liberado e a empresa podendo
--    escrever. Suspensa/cancelada = somente leitura (vê e exporta o que era contratado).
--  • O master NÃO ganha acesso aos dados das obras (LGPD): só às tabelas da plataforma, aos nomes
--    das empresas e a contagens/usuários por funções próprias.
--  • Limites (usuários, empreendimentos, modelos BIM) por trigger; armazenamento só é mostrado.
--  • Empresas que já existem entram no plano Construtora (todos os módulos) com status "ativa";
--    empresas novas (autocadastro) ganham assinatura "teste" no plano padrão.

-- ───────────── master ─────────────

create table public.plataforma_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create function public.eh_admin_master() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plataforma_admins a where a.user_id = auth.uid() and a.ativo)
$$;

-- ───────────── configuração da plataforma ─────────────

create table public.plataforma_config (
  id boolean primary key default true check (id),
  dias_teste_padrao integer not null default 14 check (dias_teste_padrao between 0 and 365),
  carencia_dias integer not null default 7 check (carencia_dias between 0 and 90),
  email_comercial text not null default '',
  whatsapp_comercial text not null default '',
  plano_padrao_id uuid,
  updated_at timestamptz not null default now()
);
insert into public.plataforma_config (id) values (true);

-- ───────────── catálogo, planos ─────────────

create table public.modulos (
  chave text primary key check (chave ~ '^[a-z_]+$'),
  nome text not null,
  descricao text not null default '',
  grupo text not null default '',
  ordem integer not null default 0,
  essencial boolean not null default false, -- sempre liberado
  ativo_na_plataforma boolean not null default true -- o master desliga para todos (ex.: beta)
);

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('inicio', 'Início', 'Tela inicial e empreendimentos', 'Base', 1, true, true),
  ('empreendimentos', 'Empreendimentos', 'Cadastro de empreendimentos, estrutura e equipe', 'Base', 2, true, true),
  ('configuracoes', 'Configurações', 'Empresa, empreiteiros e sequenciamento executivo', 'Base', 3, true, true),
  ('relatorios', 'Relatórios', 'Indicadores e relatórios', 'Base', 4, true, true),
  ('assistencia_tecnica', 'Assistência Técnica', 'Chamados pós-obra com SLA, visitas e portal do cliente', 'Pós-obra', 10, false, true),
  ('vistorias', 'Vistorias de entrega', 'Entrega de unidades com checklist e pendências', 'Pós-obra', 11, false, true),
  ('os', 'Ordens de serviço (legado)', 'Módulo antigo, substituído pela Assistência Técnica', 'Pós-obra', 12, false, false),
  ('fvs', 'FVS', 'Fichas de verificação de serviço, NC e empreiteiros', 'Qualidade', 20, false, true),
  ('diario_obra', 'Diário de obra', 'RDO com clima, efetivo, atividades e PDF', 'Obra', 30, false, true),
  ('planejamento', 'Last Planner', 'Planejamento de curto prazo, PPC, restrições e reunião semanal', 'Obra', 31, false, true),
  ('importacoes', 'Importações', 'Importar cronograma (MS Project/planilha) e orçamento', 'Obra', 32, false, true),
  ('orcamento', 'Orçamento', 'Orçamento com SINAPI, insumos e composições', 'Custos', 40, false, true),
  ('medicoes', 'Contratos e medições', 'Contratos de empreiteiros, medições e pagamentos', 'Custos', 41, false, true),
  ('suprimentos', 'Gestão de Suprimentos', 'Demandas de compra, lead time e pedidos', 'Custos', 42, false, true),
  ('projetos', 'Gestão de Projetos', 'Quadros Kanban, compatibilização e revisões', 'Engenharia', 50, false, true),
  ('bim', 'Visualizador BIM', 'Modelos IFC, 4D e vínculos com o planejamento', 'Engenharia', 51, false, true);

create table public.planos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 80),
  descricao text not null default '',
  preco_mensal numeric(12, 2) check (preco_mensal is null or preco_mensal >= 0),
  preco_anual numeric(12, 2) check (preco_anual is null or preco_anual >= 0),
  ativo boolean not null default true,
  ordem integer not null default 0,
  max_usuarios integer check (max_usuarios is null or max_usuarios >= 0), -- null = ilimitado
  max_empreendimentos integer check (max_empreendimentos is null or max_empreendimentos >= 0),
  armazenamento_gb numeric(10, 2) check (armazenamento_gb is null or armazenamento_gb >= 0),
  max_modelos_bim integer check (max_modelos_bim is null or max_modelos_bim >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger planos_updated before update on public.planos
  for each row execute function public.tocar_updated_at();

alter table public.plataforma_config
  add foreign key (plano_padrao_id) references public.planos (id) on delete set null;

create table public.plano_modulos (
  plano_id uuid not null references public.planos (id) on delete cascade,
  modulo_chave text not null references public.modulos (chave) on delete cascade,
  primary key (plano_id, modulo_chave)
);

-- ───────────── assinaturas e exceções ─────────────

create table public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null unique references public.empresas (id) on delete cascade, -- uma vigente
  plano_id uuid not null references public.planos (id),
  status text not null default 'teste' check (status in ('teste', 'ativa', 'inadimplente', 'suspensa', 'cancelada')),
  inicio date not null default current_date,
  fim_teste date,
  vence_em date,
  ciclo text not null default 'mensal' check (ciclo in ('mensal', 'anual')),
  observacoes text not null default '',
  -- reservados para a cobrança futura (sem integração por enquanto)
  gateway text not null default '',
  id_cliente_gateway text not null default '',
  id_assinatura_gateway text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger assinaturas_updated before update on public.assinaturas
  for each row execute function public.tocar_updated_at();

create table public.empresa_modulos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  modulo_chave text not null references public.modulos (chave) on delete cascade,
  liberado boolean not null, -- true = extra (add-on/cortesia/teste); false = bloqueado
  valido_ate date, -- null = sem prazo
  motivo text not null default '',
  created_at timestamptz not null default now(),
  unique (empresa_id, modulo_chave)
);

-- exceções de limite: null = herda do plano; -1 = ilimitado
create table public.empresa_limites (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  max_usuarios integer check (max_usuarios is null or max_usuarios >= -1),
  max_empreendimentos integer check (max_empreendimentos is null or max_empreendimentos >= -1),
  armazenamento_gb numeric(10, 2) check (armazenamento_gb is null or armazenamento_gb >= -1),
  max_modelos_bim integer check (max_modelos_bim is null or max_modelos_bim >= -1),
  motivo text not null default '',
  updated_at timestamptz not null default now()
);
create trigger empresa_limites_updated before update on public.empresa_limites
  for each row execute function public.tocar_updated_at();

-- ───────────── auditoria ─────────────

create table public.plataforma_auditoria (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid references auth.users (id) on delete set null,
  em timestamptz not null default now(),
  tabela text not null,
  acao text not null,
  empresa_id uuid references public.empresas (id) on delete set null,
  antes jsonb,
  depois jsonb
);
create index plataforma_auditoria_em on public.plataforma_auditoria (em desc);
create index plataforma_auditoria_empresa on public.plataforma_auditoria (empresa_id, em desc);

create function public.plataforma_auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_antes jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_empresa uuid := public.uuid_ou_nulo(coalesce(v_depois ->> 'empresa_id', v_antes ->> 'empresa_id'));
begin
  if tg_op = 'UPDATE' and v_antes - 'updated_at' = v_depois - 'updated_at' then
    return null; -- nada mudou
  end if;
  insert into public.plataforma_auditoria (usuario_id, tabela, acao, empresa_id, antes, depois)
  values (auth.uid(), tg_table_name, lower(tg_op),
          case when exists (select 1 from public.empresas e where e.id = v_empresa) then v_empresa end,
          v_antes, v_depois);
  return null;
end $$;
revoke execute on function public.plataforma_auditar() from public, anon, authenticated;

create trigger assinaturas_auditoria after insert or update or delete on public.assinaturas
  for each row execute function public.plataforma_auditar();
create trigger empresa_modulos_auditoria after insert or update or delete on public.empresa_modulos
  for each row execute function public.plataforma_auditar();
create trigger empresa_limites_auditoria after insert or update or delete on public.empresa_limites
  for each row execute function public.plataforma_auditar();
create trigger plano_modulos_auditoria after insert or update or delete on public.plano_modulos
  for each row execute function public.plataforma_auditar();
create trigger planos_auditoria after insert or update or delete on public.planos
  for each row execute function public.plataforma_auditar();
create trigger modulos_auditoria after insert or update or delete on public.modulos
  for each row execute function public.plataforma_auditar();
create trigger plataforma_config_auditoria after update on public.plataforma_config
  for each row execute function public.plataforma_auditar();

-- ───────────── regras de liberação ─────────────

-- assinatura em situação que permite usar os módulos: teste no prazo, ativa, inadimplente na carência
create function public.assinatura_em_dia(p_empresa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case a.status
             when 'ativa' then true
             when 'teste' then a.fim_teste is null or a.fim_teste >= public.sup_hoje()
             when 'inadimplente' then a.vence_em is null
                  or public.sup_hoje() <= a.vence_em + (select c.carencia_dias from public.plataforma_config c)
             else false
           end
      from public.assinaturas a where a.empresa_id = p_empresa), false)
$$;

-- no plano ou extra válido, e sem bloqueio válido (independe da situação da assinatura)
create function public.modulo_contratado(p_empresa uuid, p_modulo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modulos m where m.chave = p_modulo and m.ativo_na_plataforma)
     and (
       exists (select 1 from public.modulos m where m.chave = p_modulo and m.essencial)
       or (
         (exists (select 1 from public.assinaturas a
                    join public.plano_modulos pm on pm.plano_id = a.plano_id
                   where a.empresa_id = p_empresa and pm.modulo_chave = p_modulo)
          or exists (select 1 from public.empresa_modulos x
                      where x.empresa_id = p_empresa and x.modulo_chave = p_modulo and x.liberado
                        and (x.valido_ate is null or x.valido_ate >= public.sup_hoje())))
         and not exists (select 1 from public.empresa_modulos x
                          where x.empresa_id = p_empresa and x.modulo_chave = p_modulo and not x.liberado
                            and (x.valido_ate is null or x.valido_ate >= public.sup_hoje()))
       )
     )
$$;

create function public.modulo_liberado(p_empresa uuid, p_modulo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.modulo_contratado(p_empresa, p_modulo)
     and (exists (select 1 from public.modulos m where m.chave = p_modulo and m.essencial)
          or public.assinatura_em_dia(p_empresa))
$$;

-- suspensa, cancelada, teste vencido ou inadimplente fora da carência = somente leitura
create function public.empresa_pode_escrever(p_empresa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.assinaturas a where a.empresa_id = p_empresa)
              then public.assinatura_em_dia(p_empresa)
              else true end
$$;

create function public.meus_modulos() returns setof text
language sql stable security definer set search_path = '' as $$
  select m.chave from public.modulos m
   where public.minha_empresa_id() is not null
     and public.modulo_liberado(public.minha_empresa_id(), m.chave)
   order by m.ordem
$$;

-- atalhos das policies (o (select …) faz o Postgres calcular uma vez por consulta)
create function public.meu_modulo_contratado(p_modulo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.modulo_contratado(public.minha_empresa_id(), p_modulo)
$$;
create function public.posso_gravar_modulo(p_modulo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.modulo_liberado(public.minha_empresa_id(), p_modulo)
     and public.empresa_pode_escrever(public.minha_empresa_id())
$$;
create function public.minha_empresa_pode_escrever() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.empresa_pode_escrever(public.minha_empresa_id())
$$;

-- ───────────── limites ─────────────

-- limite efetivo: exceção da empresa (−1 = ilimitado) senão o do plano; null = ilimitado
create function public.limite_empresa(p_empresa uuid, p_chave text) returns numeric
language sql stable security definer set search_path = '' as $$
  with ex as (
    select case p_chave
             when 'usuarios' then l.max_usuarios::numeric
             when 'empreendimentos' then l.max_empreendimentos::numeric
             when 'armazenamento_gb' then l.armazenamento_gb
             when 'modelos_bim' then l.max_modelos_bim::numeric
           end as v
      from public.empresa_limites l where l.empresa_id = p_empresa
  ), pl as (
    select case p_chave
             when 'usuarios' then p.max_usuarios::numeric
             when 'empreendimentos' then p.max_empreendimentos::numeric
             when 'armazenamento_gb' then p.armazenamento_gb
             when 'modelos_bim' then p.max_modelos_bim::numeric
           end as v
      from public.assinaturas a join public.planos p on p.id = a.plano_id where a.empresa_id = p_empresa
  )
  select case
           when (select v from ex) is not null then nullif((select v from ex), -1)
           else (select v from pl)
         end
$$;

create function public.uso_empresa(p_empresa uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'usuarios', (select count(*) from public.perfis p where p.empresa_id = p_empresa and p.ativo),
    'convites_pendentes', (select count(*) from public.convites c where c.empresa_id = p_empresa and c.aceito_em is null),
    'empreendimentos', (select count(*) from public.empreendimentos e where e.empresa_id = p_empresa),
    'modelos_bim', (select count(distinct b.grupo_id) from public.bim_modelos b where b.empresa_id = p_empresa),
    'armazenamento_bytes', coalesce((select sum(coalesce((o.metadata ->> 'size')::bigint, 0))
                                       from storage.objects o
                                      where (storage.foldername(o.name))[1] = p_empresa::text), 0)
  )
$$;
revoke execute on function public.uso_empresa(uuid) from public, anon, authenticated;

create function public.verificar_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_chave text := tg_argv[0];
  v_max numeric := public.limite_empresa(new.empresa_id, v_chave);
  v_atual bigint;
  v_rotulo text;
begin
  -- sem limite, ou empresa em somente leitura (aí quem recusa é a RLS)
  if v_max is null or not public.empresa_pode_escrever(new.empresa_id) then
    return new;
  end if;
  if v_chave = 'usuarios' then
    if tg_table_name = 'convites' then
      if new.aceito_em is not null then return new; end if;
      select (select count(*) from public.perfis p where p.empresa_id = new.empresa_id and p.ativo)
           + (select count(*) from public.convites c where c.empresa_id = new.empresa_id and c.aceito_em is null)
        into v_atual;
    else
      if not new.ativo then return new; end if;
      select count(*) into v_atual from public.perfis p where p.empresa_id = new.empresa_id and p.ativo;
    end if;
    v_rotulo := 'usuários';
  elsif v_chave = 'empreendimentos' then
    select count(*) into v_atual from public.empreendimentos e where e.empresa_id = new.empresa_id;
    v_rotulo := 'empreendimentos';
  elsif v_chave = 'modelos_bim' then
    if new.grupo_id is not null and new.grupo_id <> new.id then return new; end if; -- nova revisão
    select count(distinct b.grupo_id) into v_atual from public.bim_modelos b where b.empresa_id = new.empresa_id;
    v_rotulo := 'modelos BIM';
  end if;
  if v_atual >= v_max then
    raise exception 'Seu plano permite % %. Fale com o administrador para ampliar.', v_max::bigint, v_rotulo
      using errcode = 'P0001', hint = 'limite_plano';
  end if;
  return new;
end $$;
revoke execute on function public.verificar_limite() from public, anon, authenticated;

create trigger convites_limite before insert on public.convites
  for each row execute function public.verificar_limite('usuarios');
create trigger perfis_limite before insert on public.perfis
  for each row execute function public.verificar_limite('usuarios');
create trigger empreendimentos_limite before insert on public.empreendimentos
  for each row execute function public.verificar_limite('empreendimentos');
create trigger bim_modelos_limite before insert on public.bim_modelos
  for each row execute function public.verificar_limite('modelos_bim');

-- ───────────── seed: planos e empresas atuais ─────────────

insert into public.planos (nome, descricao, ordem, max_usuarios, max_empreendimentos, armazenamento_gb, max_modelos_bim) values
  ('Essencial', 'Qualidade e pós-obra', 1, 5, 2, 10, 0),
  ('Profissional', 'Obra, planejamento e custos', 2, 20, 10, 50, 10),
  ('Construtora', 'Todos os módulos', 3, null, null, null, null);

insert into public.plano_modulos (plano_id, modulo_chave)
select p.id, m.chave from public.planos p cross join public.modulos m
 where not m.essencial and (
   p.nome = 'Construtora'
   or (p.nome = 'Essencial' and m.chave in ('assistencia_tecnica', 'vistorias', 'fvs', 'diario_obra'))
   or (p.nome = 'Profissional' and m.chave in ('assistencia_tecnica', 'vistorias', 'fvs', 'diario_obra',
                                                'planejamento', 'importacoes', 'orcamento', 'medicoes', 'suprimentos'))
 );

update public.plataforma_config set plano_padrao_id = (select id from public.planos where nome = 'Construtora');

-- ninguém perde acesso: todas as empresas atuais no Construtora, ativas
insert into public.assinaturas (empresa_id, plano_id, status, observacoes)
select e.id, (select id from public.planos where nome = 'Construtora'), 'ativa',
       'Migração para a plataforma SaaS: mantém todos os módulos'
  from public.empresas e
on conflict (empresa_id) do nothing;

-- autocadastro: empresa nova ganha teste no plano padrão
create function public.empresas_assinatura_teste() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.plataforma_config;
begin
  select * into c from public.plataforma_config;
  insert into public.assinaturas (empresa_id, plano_id, status, fim_teste)
  values (new.id,
          coalesce(c.plano_padrao_id, (select p.id from public.planos p where p.ativo order by p.ordem desc limit 1)),
          'teste', public.sup_hoje() + coalesce(c.dias_teste_padrao, 14))
  on conflict (empresa_id) do nothing;
  return null;
end $$;
revoke execute on function public.empresas_assinatura_teste() from public, anon, authenticated;
create trigger empresas_assinatura after insert on public.empresas
  for each row execute function public.empresas_assinatura_teste();

-- ───────────── RLS das tabelas da plataforma ─────────────

revoke all on public.plataforma_admins, public.plataforma_config, public.modulos, public.planos,
  public.plano_modulos, public.assinaturas, public.empresa_modulos, public.empresa_limites,
  public.plataforma_auditoria from anon, authenticated;
grant select on public.plataforma_admins, public.plataforma_auditoria to authenticated;
grant select, update on public.plataforma_config to authenticated;
grant select, insert, update, delete on public.modulos, public.planos, public.plano_modulos,
  public.assinaturas, public.empresa_modulos, public.empresa_limites to authenticated;
grant all on public.plataforma_admins, public.plataforma_config, public.modulos, public.planos,
  public.plano_modulos, public.assinaturas, public.empresa_modulos, public.empresa_limites,
  public.plataforma_auditoria to service_role;

alter table public.plataforma_admins enable row level security;
alter table public.plataforma_config enable row level security;
alter table public.modulos enable row level security;
alter table public.planos enable row level security;
alter table public.plano_modulos enable row level security;
alter table public.assinaturas enable row level security;
alter table public.empresa_modulos enable row level security;
alter table public.empresa_limites enable row level security;
alter table public.plataforma_auditoria enable row level security;

-- plataforma_admins: só leitura para o master; ninguém se insere pelo app (sem policy de escrita)
create policy plataforma_admins_ver on public.plataforma_admins for select to authenticated
  using ((select public.eh_admin_master()));

create policy plataforma_config_ver on public.plataforma_config for select to authenticated using (true);
create policy plataforma_config_master on public.plataforma_config for update to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy modulos_ver on public.modulos for select to authenticated using (true);
create policy modulos_master on public.modulos for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy planos_ver on public.planos for select to authenticated
  using (ativo or (select public.eh_admin_master())
         or id = (select a.plano_id from public.assinaturas a where a.empresa_id = (select public.minha_empresa_id())));
create policy planos_master on public.planos for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy plano_modulos_ver on public.plano_modulos for select to authenticated using (true);
create policy plano_modulos_master on public.plano_modulos for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy assinaturas_ver on public.assinaturas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) or (select public.eh_admin_master()));
create policy assinaturas_master on public.assinaturas for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy empresa_modulos_ver on public.empresa_modulos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) or (select public.eh_admin_master()));
create policy empresa_modulos_master on public.empresa_modulos for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy empresa_limites_ver on public.empresa_limites for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) or (select public.eh_admin_master()));
create policy empresa_limites_master on public.empresa_limites for all to authenticated
  using ((select public.eh_admin_master())) with check ((select public.eh_admin_master()));

create policy plataforma_auditoria_ver on public.plataforma_auditoria for select to authenticated
  using ((select public.eh_admin_master()));

-- o master vê o nome/CNPJ das empresas (não os dados das obras)
create policy empresas_ver_master on public.empresas for select to authenticated
  using ((select public.eh_admin_master()));

-- ───────────── policies RESTRITIVAS nas tabelas dos módulos ─────────────

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('lp_tarefas', 'planejamento'), ('lp_avancos', 'planejamento'), ('lp_restricoes', 'planejamento'),
      ('lp_causas', 'planejamento'), ('lp_reunioes', 'planejamento'), ('lp_configuracoes', 'planejamento'),
      ('lp_importacoes', 'importacoes'), ('importacoes', 'importacoes'),
      ('orcamentos', 'orcamento'), ('orcamento_itens', 'orcamento'), ('insumos_empresa', 'orcamento'),
      ('composicao_itens_empresa', 'orcamento'),
      ('contratos', 'medicoes'), ('contrato_itens', 'medicoes'), ('contrato_aditivos', 'medicoes'),
      ('contrato_aditivo_itens', 'medicoes'), ('medicoes', 'medicoes'), ('medicao_itens', 'medicoes'),
      ('medicao_anexos', 'medicoes'), ('pagamentos', 'medicoes'),
      ('rdo_diarios', 'diario_obra'), ('rdo_efetivo', 'diario_obra'), ('rdo_equipamentos', 'diario_obra'),
      ('rdo_atividades', 'diario_obra'), ('rdo_materiais', 'diario_obra'), ('rdo_ocorrencias', 'diario_obra'),
      ('rdo_fotos', 'diario_obra'), ('rdo_assinaturas', 'diario_obra'), ('rdo_reaberturas', 'diario_obra'),
      ('rdo_configuracoes', 'diario_obra'),
      ('bim_modelos', 'bim'), ('bim_pavimentos', 'bim'), ('bim_mapa_categorias', 'bim'), ('bim_vinculos', 'bim'),
      ('proj_disciplinas', 'projetos'), ('proj_quadros', 'projetos'), ('proj_listas', 'projetos'),
      ('proj_cartoes', 'projetos'), ('proj_checklist_itens', 'projetos'), ('proj_comentarios', 'projetos'),
      ('proj_anexos', 'projetos'), ('proj_historico', 'projetos'), ('proj_revisoes', 'projetos'),
      ('sup_config', 'suprimentos'), ('sup_lead_times', 'suprimentos'), ('sup_quadros', 'suprimentos'),
      ('sup_listas', 'suprimentos'), ('sup_demandas', 'suprimentos'), ('sup_demanda_itens', 'suprimentos'),
      ('sup_cotacoes', 'suprimentos'), ('sup_comentarios', 'suprimentos'), ('sup_anexos', 'suprimentos'),
      ('sup_historico', 'suprimentos'), ('sup_envios_email', 'suprimentos'),
      ('at_chamados', 'assistencia_tecnica'), ('at_eventos', 'assistencia_tecnica'),
      ('at_fotos', 'assistencia_tecnica'), ('at_custos', 'assistencia_tecnica'),
      ('at_cobrancas', 'assistencia_tecnica'), ('at_sistemas', 'assistencia_tecnica'),
      ('at_sla', 'assistencia_tecnica'), ('at_feriados', 'assistencia_tecnica'),
      ('at_prazos_empreendimento', 'assistencia_tecnica'),
      ('delivery_inspections', 'vistorias'),
      ('inspecoes', 'fvs'), ('respostas', 'fvs'), ('nao_conformidades', 'fvs'), ('fvs_fotos', 'fvs'),
      ('modelos_fvs', 'fvs'), ('modelo_itens', 'fvs')
    ) as t (tabela, modulo)
  loop
    execute format(
      'create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))',
      r.tabela, r.modulo);
    execute format(
      'create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))',
      r.tabela, r.modulo);
    execute format(
      'create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))',
      r.tabela, r.modulo, r.modulo);
    execute format(
      'create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))',
      r.tabela, r.modulo);
  end loop;

  -- tabelas comuns a vários módulos: só o modo somente leitura
  for r in
    select * from (values ('empreendimentos'), ('locais'), ('empreendimento_membros'), ('empreiteiros'),
                          ('seq_frentes'), ('seq_atividades'), ('convites'), ('perfis'), ('empresas')) as t (tabela)
  loop
    execute format(
      'create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.minha_empresa_pode_escrever()))',
      r.tabela);
    execute format(
      'create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.minha_empresa_pode_escrever())) with check ((select public.minha_empresa_pode_escrever()))',
      r.tabela);
    execute format(
      'create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.minha_empresa_pode_escrever()))',
      r.tabela);
  end loop;
end $$;

-- Storage: bucket → módulo (a 1ª pasta de todos os buckets é a empresa)
create function public.bucket_permitido(p_bucket text, p_escrita boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  with m as (
    select case p_bucket
             when 'at-fotos' then 'assistencia_tecnica'
             when 'fvs-fotos' then 'fvs'
             when 'fvs-pdfs' then 'fvs'
             when 'medicoes' then 'medicoes'
             when 'pagamentos' then 'medicoes'
             when 'modelos-bim' then 'bim'
             when 'projetos' then 'projetos'
             when 'rdo-fotos' then 'diario_obra'
             when 'suprimentos' then 'suprimentos'
           end as chave
  )
  select case
           when (select chave from m) is null then not p_escrita or public.minha_empresa_pode_escrever()
           when p_escrita then public.posso_gravar_modulo((select chave from m))
           else public.meu_modulo_contratado((select chave from m))
         end
$$;

create policy plat_ler on storage.objects as restrictive for select to authenticated
  using (public.bucket_permitido(bucket_id, false));
create policy plat_inserir on storage.objects as restrictive for insert to authenticated
  with check (public.bucket_permitido(bucket_id, true));
create policy plat_alterar on storage.objects as restrictive for update to authenticated
  using (public.bucket_permitido(bucket_id, true)) with check (public.bucket_permitido(bucket_id, true));
create policy plat_apagar on storage.objects as restrictive for delete to authenticated
  using (public.bucket_permitido(bucket_id, true));

-- ───────────── funções do assinante ─────────────

-- Tudo o que a tela precisa da assinatura (o banco continua sendo a palavra final).
create function public.minha_assinatura() returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (select public.minha_empresa_id() as id)
  select case when (select id from e) is null then null else jsonb_build_object(
    'assinatura', (select to_jsonb(a) - 'gateway' - 'id_cliente_gateway' - 'id_assinatura_gateway'
                     from public.assinaturas a where a.empresa_id = (select id from e)),
    'plano', (select to_jsonb(p) from public.planos p
               join public.assinaturas a on a.plano_id = p.id where a.empresa_id = (select id from e)),
    'plano_modulos', coalesce((select jsonb_agg(pm.modulo_chave) from public.plano_modulos pm
                                 join public.assinaturas a on a.plano_id = pm.plano_id
                                where a.empresa_id = (select id from e)), '[]'::jsonb),
    'excecoes', coalesce((select jsonb_agg(to_jsonb(x)) from public.empresa_modulos x
                           where x.empresa_id = (select id from e)), '[]'::jsonb),
    'catalogo', (select jsonb_agg(to_jsonb(m) order by m.ordem) from public.modulos m),
    'limites', jsonb_build_object(
      'usuarios', public.limite_empresa((select id from e), 'usuarios'),
      'empreendimentos', public.limite_empresa((select id from e), 'empreendimentos'),
      'armazenamento_gb', public.limite_empresa((select id from e), 'armazenamento_gb'),
      'modelos_bim', public.limite_empresa((select id from e), 'modelos_bim')),
    'uso', public.uso_empresa((select id from e)),
    'config', (select jsonb_build_object('carencia_dias', c.carencia_dias, 'email_comercial', c.email_comercial,
                                         'whatsapp_comercial', c.whatsapp_comercial, 'hoje', public.sup_hoje())
                 from public.plataforma_config c),
    'liberados', coalesce((select jsonb_agg(x) from public.meus_modulos() x), '[]'::jsonb),
    'pode_escrever', public.empresa_pode_escrever((select id from e))
  ) end
$$;

-- ───────────── funções do painel master ─────────────

create function public.admin_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_admin_master() then
    raise exception 'Acesso restrito ao administrador da plataforma' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'por_status', coalesce((select jsonb_object_agg(status, n) from (
                    select a.status, count(*) n from public.assinaturas a group by a.status) s), '{}'::jsonb),
    'testes_vencendo', (select count(*) from public.assinaturas a
                         where a.status = 'teste' and a.fim_teste between public.sup_hoje() and public.sup_hoje() + 7),
    'inadimplentes', (select count(*) from public.assinaturas a where a.status = 'inadimplente'),
    'mrr', coalesce((select sum(case when a.ciclo = 'anual' then coalesce(p.preco_anual, 0) / 12
                                     else coalesce(p.preco_mensal, 0) end)
                       from public.assinaturas a join public.planos p on p.id = a.plano_id
                      where a.status in ('ativa', 'inadimplente')), 0),
    'empresas', (select count(*) from public.empresas)
  );
end $$;

create function public.admin_empresas()
returns table (id uuid, nome text, cnpj text, created_at timestamptz, plano_id uuid, plano text,
               status text, fim_teste date, vence_em date, ciclo text, usuarios bigint, empreendimentos bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_admin_master() then
    raise exception 'Acesso restrito ao administrador da plataforma' using errcode = '42501';
  end if;
  return query
    select e.id, e.nome, coalesce(e.cnpj, ''), e.created_at, a.plano_id, p.nome, a.status, a.fim_teste,
           a.vence_em, a.ciclo,
           (select count(*) from public.perfis pf where pf.empresa_id = e.id and pf.ativo),
           (select count(*) from public.empreendimentos em where em.empresa_id = e.id)
      from public.empresas e
      left join public.assinaturas a on a.empresa_id = e.id
      left join public.planos p on p.id = a.plano_id
     order by e.nome;
end $$;

create function public.admin_uso(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_admin_master() then
    raise exception 'Acesso restrito ao administrador da plataforma' using errcode = '42501';
  end if;
  return public.uso_empresa(p_empresa) || jsonb_build_object(
    'limites', jsonb_build_object(
      'usuarios', public.limite_empresa(p_empresa, 'usuarios'),
      'empreendimentos', public.limite_empresa(p_empresa, 'empreendimentos'),
      'armazenamento_gb', public.limite_empresa(p_empresa, 'armazenamento_gb'),
      'modelos_bim', public.limite_empresa(p_empresa, 'modelos_bim')));
end $$;

-- usuários da empresa: só nome, e-mail, papel e último acesso
create function public.admin_usuarios(p_empresa uuid)
returns table (nome text, email text, papel text, ativo boolean, ultimo_acesso timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_admin_master() then
    raise exception 'Acesso restrito ao administrador da plataforma' using errcode = '42501';
  end if;
  return query
    select p.nome, u.email::text, p.papel::text, p.ativo, u.last_sign_in_at
      from public.perfis p join auth.users u on u.id = p.id
     where p.empresa_id = p_empresa
     order by p.nome;
end $$;

-- Nova empresa pelo master: empresa, assinatura e convite para o admin da empresa (o convite é
-- aceito no 1º login, pelo fluxo que já existe).
create function public.admin_criar_empresa(
  p_nome text, p_cnpj text, p_email_admin text, p_plano uuid, p_dias_teste integer
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_email text := lower(trim(p_email_admin));
begin
  if not public.eh_admin_master() then
    raise exception 'Acesso restrito ao administrador da plataforma' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_nome, ''))) = 0 then
    raise exception 'Informe o nome da empresa' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail do admin inválido' using errcode = '22023';
  end if;
  if exists (select 1 from public.convites c where c.email = v_email and c.aceito_em is null) then
    raise exception 'Já existe um convite pendente para esse e-mail' using errcode = '23505';
  end if;
  insert into public.empresas (nome, cnpj) values (trim(p_nome), nullif(trim(coalesce(p_cnpj, '')), ''))
  returning id into v_empresa;
  update public.assinaturas
     set plano_id = p_plano,
         status = case when coalesce(p_dias_teste, 0) > 0 then 'teste' else 'ativa' end,
         fim_teste = case when coalesce(p_dias_teste, 0) > 0 then public.sup_hoje() + p_dias_teste end
   where empresa_id = v_empresa;
  insert into public.convites (empresa_id, email, papel, criado_por)
  values (v_empresa, v_email, 'admin_empresa', auth.uid());
  return v_empresa;
end $$;

-- as funções com p_empresa ficam internas (não revelam a situação de outra empresa); o app usa
-- meus_modulos(), minha_assinatura() e os atalhos meu_*/posso_* (sempre a empresa de quem chama)
revoke execute on function public.assinatura_em_dia(uuid), public.modulo_contratado(uuid, text),
  public.modulo_liberado(uuid, text), public.empresa_pode_escrever(uuid), public.limite_empresa(uuid, text)
  from public, anon, authenticated;
revoke execute on function public.eh_admin_master(), public.meus_modulos(), public.meu_modulo_contratado(text),
  public.posso_gravar_modulo(text), public.minha_empresa_pode_escrever(), public.bucket_permitido(text, boolean),
  public.minha_assinatura(), public.admin_resumo(), public.admin_empresas(), public.admin_uso(uuid),
  public.admin_usuarios(uuid), public.admin_criar_empresa(text, text, text, uuid, integer) from public, anon;
grant execute on function public.eh_admin_master(), public.meus_modulos(), public.meu_modulo_contratado(text),
  public.posso_gravar_modulo(text), public.minha_empresa_pode_escrever(), public.bucket_permitido(text, boolean),
  public.minha_assinatura(), public.admin_resumo(), public.admin_empresas(), public.admin_uso(uuid),
  public.admin_usuarios(uuid), public.admin_criar_empresa(text, text, text, uuid, integer) to authenticated;
grant execute on function public.modulo_liberado(uuid, text), public.modulo_contratado(uuid, text),
  public.empresa_pode_escrever(uuid) to service_role;

-- ───────────── primeiro master (rodar à mão no SQL Editor, trocando o e-mail) ─────────────
-- insert into public.plataforma_admins (user_id) select id from auth.users where email = 'voce@exemplo.com';
