-- Gestão de Suprimentos: a obra direciona demandas de compra ao setor de suprimentos (quadro Kanban
-- único da empresa), com responsável (comprador), lead time de compra, cotações, pedido, entregas,
-- anexos, comentários, histórico e registro dos e-mails enviados.
--  • sup_preparar(): no 1º acesso cria a configuração, os lead times padrão e o quadro com as listas.
--  • Triggers: data do pedido ao chegar em "Pedido emitido" (ou adiante); data de entrega e
--    conclusão em "Entregue"; histórico a cada criação/troca de lista; número SUP-0001 por empresa.
--  • RLS: a obra (quem vê o empreendimento) cria e vê as demandas dele; suprimentos e admin veem
--    todas as da empresa, movem, cotam e emitem pedido; lead times e configuração só eles alteram.
--  • lp_restricoes.sup_demanda_id: restrição "Material" automática na tarefa ligada quando o pedido
--    ou a entrega atrasam (sup_sincronizar_restricoes), fechada quando o material é entregue.
--  • Bucket privado "suprimentos": <empresa>/<empreendimento>/<demanda>/<arquivo>.

-- ───────────── acesso ─────────────

-- suprimentos e admin enxergam as demandas de todas as obras da empresa
create function public.sup_gestor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'suprimentos')
$$;

create function public.pode_ver_demandas_de(p_empreendimento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sup_gestor() or public.pode_ver_empreendimento(p_empreendimento)
$$;

-- o comprador vê a lista de empreendimentos da empresa (para filtrar as demandas por obra); os dados
-- dos outros módulos continuam pelo pode_ver_empreendimento
create policy empreendimentos_ver_suprimentos on public.empreendimentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('suprimentos')));

-- ───────────── configuração e lead times ─────────────

create table public.sup_config (
  empresa_id uuid primary key default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  dias_uteis boolean not null default false, -- data limite em dias úteis (seg–sex, sem feriados da AT)
  folga_dias integer not null default 2 check (folga_dias between 0 and 60),
  lead_time_padrao integer not null default 15 check (lead_time_padrao between 0 and 365),
  aviso_diario boolean not null default true,
  aviso_pedido_emitido boolean not null default true,
  aviso_entregue boolean not null default true,
  email_setor text not null default '' check (email_setor = '' or email_setor like '%@%'),
  updated_at timestamptz not null default now()
);
create trigger sup_config_updated before update on public.sup_config
  for each row execute function public.tocar_updated_at();

create table public.sup_lead_times (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  categoria text not null check (length(trim(categoria)) between 1 and 80),
  insumo_codigo text not null default '', -- '' = vale para a categoria; preenchido = sobrepõe para o insumo
  insumo_descricao text not null default '',
  palavras text not null default '', -- "aço|vergalhão": sugere a categoria pela descrição do insumo
  prazo_cotacao integer not null default 0 check (prazo_cotacao between 0 and 365),
  prazo_aprovacao integer not null default 0 check (prazo_aprovacao between 0 and 365),
  prazo_entrega integer not null default 0 check (prazo_entrega between 0 and 730),
  total integer generated always as (prazo_cotacao + prazo_aprovacao + prazo_entrega) stored,
  updated_at timestamptz not null default now()
);
create unique index sup_lead_times_chave on public.sup_lead_times (empresa_id, lower(trim(categoria)), insumo_codigo);
create trigger sup_lead_times_updated before update on public.sup_lead_times
  for each row execute function public.tocar_updated_at();

-- ───────────── quadro e listas ─────────────

create table public.sup_quadros (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() unique references public.empresas (id) on delete cascade,
  nome text not null default 'Suprimentos',
  created_at timestamptz not null default now(),
  unique (empresa_id, id)
);

create table public.sup_listas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  quadro_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 80),
  ordem numeric not null default 0,
  limite_wip integer check (limite_wip is null or limite_wip > 0),
  conclusao boolean not null default false,
  etapa text check (etapa in ('nova', 'cotacao', 'aprovacao', 'pedido', 'transito', 'entregue', 'cancelada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, quadro_id, id),
  foreign key (empresa_id, quadro_id) references public.sup_quadros (empresa_id, id) on delete cascade
);
create unique index sup_listas_etapa on public.sup_listas (quadro_id, etapa) where etapa is not null;
create index sup_listas_quadro on public.sup_listas (quadro_id, ordem);
create trigger sup_listas_updated before update on public.sup_listas
  for each row execute function public.tocar_updated_at();

-- ───────────── demandas (cartões) ─────────────

create table public.sup_demandas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  quadro_id uuid not null,
  lista_id uuid not null,
  numero integer not null default 0,
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  descricao text not null default '',
  ordem numeric not null default 0,
  prioridade text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
  categoria text not null default '',
  solicitante_id uuid default auth.uid() references public.perfis (id) on delete set null,
  responsavel_id uuid references public.perfis (id) on delete set null,
  data_necessaria date,
  lead_time_dias integer check (lead_time_dias is null or lead_time_dias between 0 and 730),
  data_limite_pedido date,
  data_pedido date,
  data_prevista_entrega date,
  data_entrega_real date,
  concluido_em timestamptz,
  fornecedor text not null default '',
  valor_estimado numeric(18, 2) check (valor_estimado is null or valor_estimado >= 0),
  valor_comprado numeric(18, 2) check (valor_comprado is null or valor_comprado >= 0),
  numero_pedido text not null default '',
  local_entrega text not null default '',
  observacoes text not null default '',
  tarefa_id uuid,
  codigo_sequencia text not null default '',
  orcamento_item_id uuid references public.orcamento_itens (id) on delete set null,
  arquivado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, numero),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, quadro_id, lista_id) references public.sup_listas (empresa_id, quadro_id, id) on delete restrict,
  foreign key (empresa_id, empreendimento_id, tarefa_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete set null (tarefa_id)
);
create index sup_demandas_lista on public.sup_demandas (lista_id, ordem);
create index sup_demandas_emp on public.sup_demandas (empresa_id, empreendimento_id) where not arquivado;
create index sup_demandas_tarefa on public.sup_demandas (tarefa_id) where tarefa_id is not null;
create trigger sup_demandas_updated before update on public.sup_demandas
  for each row execute function public.tocar_updated_at();

create function public.sup_hoje() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- número por empresa; datas e conclusão conforme a etapa da lista; só suprimentos/admin movem
create function public.sup_demandas_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_etapa text;
  v_conclusao boolean;
  v_etapa_antes text;
begin
  if tg_op = 'INSERT' then
    select coalesce(max(d.numero), 0) + 1 into new.numero
      from public.sup_demandas d where d.empresa_id = new.empresa_id;
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.sup_gestor()
     and (new.lista_id is distinct from old.lista_id
          or new.data_pedido is distinct from old.data_pedido
          or new.numero_pedido is distinct from old.numero_pedido
          or new.valor_comprado is distinct from old.valor_comprado
          or new.fornecedor is distinct from old.fornecedor
          or new.responsavel_id is distinct from old.responsavel_id
          or new.data_entrega_real is distinct from old.data_entrega_real) then
    raise exception 'Só o setor de suprimentos muda a situação, o pedido e o responsável da demanda'
      using errcode = '42501';
  end if;
  if tg_op = 'INSERT' or new.lista_id is distinct from old.lista_id then
    select l.etapa, l.conclusao into v_etapa, v_conclusao from public.sup_listas l where l.id = new.lista_id;
    if tg_op = 'UPDATE' then
      select l.etapa into v_etapa_antes from public.sup_listas l where l.id = old.lista_id;
    end if;
    if v_etapa in ('pedido', 'transito', 'entregue') and new.data_pedido is null then
      new.data_pedido := public.sup_hoje();
    end if;
    if v_etapa = 'entregue' then
      new.data_entrega_real := coalesce(new.data_entrega_real, public.sup_hoje());
    elsif v_etapa_antes = 'entregue' then
      new.data_entrega_real := null;
    end if;
    if coalesce(v_conclusao, false) then
      new.concluido_em := coalesce(case when tg_op = 'UPDATE' then old.concluido_em end, now());
    else
      new.concluido_em := null;
    end if;
  end if;
  return new;
end $$;
create trigger sup_demandas_regras before insert or update on public.sup_demandas
  for each row execute function public.sup_demandas_regras();
revoke execute on function public.sup_demandas_regras() from public, anon, authenticated;

-- quem pode editar os dados da demanda (itens, descrição…): suprimentos/admin, o solicitante e o
-- engenheiro da obra
create function public.pode_editar_demanda(p_demanda uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sup_demandas d
     where d.id = p_demanda and d.empresa_id = public.minha_empresa_id()
       and (public.sup_gestor()
            or (public.pode_ver_empreendimento(d.empreendimento_id)
                and (d.solicitante_id = auth.uid() or public.tem_papel('engenheiro'))))
  )
$$;

create function public.pode_ver_demanda(p_demanda uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sup_demandas d
                  where d.id = p_demanda and d.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_demandas_de(d.empreendimento_id))
$$;

-- ───────────── itens, cotações, comentários, anexos, histórico, e-mails ─────────────

create table public.sup_demanda_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  demanda_id uuid not null,
  insumo_codigo text not null default '',
  descricao text not null check (length(trim(descricao)) between 1 and 300),
  unidade text not null default '',
  quantidade numeric(18, 4) not null check (quantidade > 0),
  especificacao text not null default '',
  quantidade_entregue numeric(18, 4) not null default 0 check (quantidade_entregue >= 0),
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_itens_demanda on public.sup_demanda_itens (demanda_id, ordem);

create table public.sup_cotacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  demanda_id uuid not null,
  fornecedor text not null check (length(trim(fornecedor)) between 1 and 160),
  valor numeric(18, 2) check (valor is null or valor >= 0),
  prazo_entrega_dias integer check (prazo_entrega_dias is null or prazo_entrega_dias between 0 and 730),
  condicao_pagamento text not null default '',
  observacao text not null default '',
  anexo_path text,
  anexo_nome text not null default '',
  escolhida boolean not null default false,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_cotacoes_demanda on public.sup_cotacoes (demanda_id, created_at);
create unique index sup_cotacoes_escolhida on public.sup_cotacoes (demanda_id) where escolhida;

-- escolher uma cotação desmarca as outras e leva fornecedor e valor para a demanda
create function public.sup_cotacoes_escolher() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.escolhida and (tg_op = 'INSERT' or not old.escolhida) then
    update public.sup_cotacoes set escolhida = false
     where demanda_id = new.demanda_id and id <> new.id and escolhida;
    update public.sup_demandas
       set fornecedor = new.fornecedor, valor_comprado = coalesce(new.valor, valor_comprado)
     where id = new.demanda_id;
  end if;
  return new;
end $$;
create trigger sup_cotacoes_escolher before insert or update of escolhida on public.sup_cotacoes
  for each row execute function public.sup_cotacoes_escolher();
revoke execute on function public.sup_cotacoes_escolher() from public, anon, authenticated;

create table public.sup_comentarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  demanda_id uuid not null,
  autor_id uuid default auth.uid() references auth.users (id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 5000),
  mencoes uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_comentarios_demanda on public.sup_comentarios (demanda_id, created_at);

create table public.sup_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  demanda_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 200),
  caminho text not null,
  tamanho bigint not null default 0 check (tamanho >= 0),
  tipo_mime text not null default '',
  categoria text not null default 'outro' check (categoria in ('nota_fiscal', 'foto_recebimento', 'cotacao', 'outro')),
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_anexos_demanda on public.sup_anexos (demanda_id, created_at);

create table public.sup_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  demanda_id uuid not null,
  de_lista_id uuid,
  para_lista_id uuid,
  de_nome text not null default '',
  para_nome text not null default '',
  usuario_id uuid references auth.users (id) on delete set null,
  em timestamptz not null default now(),
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_historico_demanda on public.sup_historico (demanda_id, em);

create function public.sup_demandas_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.lista_id is distinct from old.lista_id then
    insert into public.sup_historico (empresa_id, demanda_id, de_lista_id, para_lista_id, de_nome, para_nome, usuario_id)
    values (
      new.empresa_id, new.id,
      case when tg_op = 'UPDATE' then old.lista_id end,
      new.lista_id,
      coalesce((select l.nome from public.sup_listas l where tg_op = 'UPDATE' and l.id = old.lista_id), ''),
      coalesce((select l.nome from public.sup_listas l where l.id = new.lista_id), ''),
      auth.uid()
    );
  end if;
  return null;
end $$;
create trigger sup_demandas_historico after insert or update of lista_id on public.sup_demandas
  for each row execute function public.sup_demandas_historico();
revoke execute on function public.sup_demandas_historico() from public, anon, authenticated;

create table public.sup_envios_email (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  demanda_id uuid,
  tipo text not null default 'manual' check (tipo in ('manual', 'diario', 'pedido_emitido', 'entregue')),
  destinatarios text[] not null default '{}',
  assunto text not null default '',
  status text not null check (status in ('enviado', 'falhou')),
  erro text not null default '',
  enviado_em timestamptz not null default now(),
  enviado_por uuid references auth.users (id) on delete set null,
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_envios_demanda on public.sup_envios_email (demanda_id, enviado_em);

-- ───────────── restrição automática no Last Planner ─────────────

alter table public.lp_restricoes add column sup_demanda_id uuid unique
  references public.sup_demandas (id) on delete cascade;

-- Abre (ou atualiza) a restrição "Material" da tarefa quando o pedido ou a entrega da demanda está
-- atrasado; conclui quando foi entregue, cancelada ou deixou de estar atrasada.
create function public.sup_sincronizar_restricoes_empresa(p_empresa uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := public.sup_hoje();
  v_n integer := 0;
  r record;
begin
  for r in
    select d.*, l.etapa,
           coalesce(nullif(trim(p.nome), ''), 'Suprimentos') as comprador,
           case
             when l.etapa in ('entregue', 'cancelada') or d.arquivado then null
             when d.data_pedido is null and d.data_limite_pedido < v_hoje then 'pedido atrasado'
             when d.data_entrega_real is null and d.data_prevista_entrega < v_hoje then 'entrega atrasada'
           end as atraso
      from public.sup_demandas d
      join public.sup_listas l on l.id = d.lista_id
      left join public.perfis p on p.id = d.responsavel_id
     where d.empresa_id = p_empresa and d.tarefa_id is not null
  loop
    if r.atraso is not null then
      insert into public.lp_restricoes (empresa_id, empreendimento_id, tarefa_id, tipo, descricao, responsavel,
                                        data_limite, sup_demanda_id, criado_por)
      values (r.empresa_id, r.empreendimento_id, r.tarefa_id, 'material',
              left(format('Suprimentos SUP-%s: %s (%s)', lpad(r.numero::text, 4, '0'), r.titulo, r.atraso), 500),
              r.comprador, coalesce(r.data_prevista_entrega, r.data_necessaria), r.id, null)
      on conflict (sup_demanda_id) do update
        set descricao = excluded.descricao, responsavel = excluded.responsavel,
            data_limite = excluded.data_limite, tarefa_id = excluded.tarefa_id, concluida_em = null;
      v_n := v_n + 1;
    else
      update public.lp_restricoes set concluida_em = v_hoje
       where sup_demanda_id = r.id and concluida_em is null;
    end if;
  end loop;
  return v_n;
end $$;
revoke execute on function public.sup_sincronizar_restricoes_empresa(uuid) from public, anon, authenticated;
grant execute on function public.sup_sincronizar_restricoes_empresa(uuid) to service_role;

-- a tela chama depois de mudar uma demanda (só a própria empresa)
create function public.sup_sincronizar_restricoes() returns integer
language sql security definer set search_path = '' as $$
  select public.sup_sincronizar_restricoes_empresa(public.minha_empresa_id())
   where public.minha_empresa_id() is not null
$$;
revoke execute on function public.sup_sincronizar_restricoes() from public, anon;
grant execute on function public.sup_sincronizar_restricoes() to authenticated;

-- ───────────── preparar o módulo (1º acesso) ─────────────

create function public.sup_preparar() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
  v_quadro uuid;
  v_listas text[][] := array[
    ['Nova demanda', 'nova'], ['Em cotação', 'cotacao'], ['Aguardando aprovação', 'aprovacao'],
    ['Pedido emitido', 'pedido'], ['Em trânsito', 'transito'], ['Entregue', 'entregue'],
    ['Cancelada', 'cancelada']];
  i integer;
begin
  if v_empresa is null then
    raise exception 'Sem empresa' using errcode = '42501';
  end if;
  insert into public.sup_config (empresa_id) values (v_empresa) on conflict do nothing;
  if not exists (select 1 from public.sup_lead_times where empresa_id = v_empresa) then
    insert into public.sup_lead_times (empresa_id, categoria, palavras, prazo_cotacao, prazo_aprovacao, prazo_entrega)
    values
      (v_empresa, 'Aço', 'aço|aco|vergalhão|vergalhao|ca-50|ca-60|tela soldada|arame recozido', 3, 2, 10),
      (v_empresa, 'Concreto usinado', 'concreto usinado|concreto|bombeamento|fck', 1, 1, 1),
      (v_empresa, 'Esquadrias de alumínio', 'esquadria|janela|caixilho|alumínio|aluminio|porta de correr', 5, 5, 35),
      (v_empresa, 'Elevador', 'elevador', 10, 10, 100),
      (v_empresa, 'Louças e metais', 'louça|louca|bacia|vaso sanitário|lavatório|cuba|torneira|registro|misturador|metais', 3, 2, 15),
      (v_empresa, 'Cerâmica', 'cerâmica|ceramica|porcelanato|revestimento|azulejo|piso cerâmico|rejunte', 3, 2, 20),
      (v_empresa, 'Elétrica', 'fio|cabo|disjuntor|eletroduto|quadro de distribuição|tomada|interruptor|luminária|condulete', 3, 2, 5),
      (v_empresa, 'Hidráulica', 'tubo|conexão|conexao|pvc|cpvc|ppr|joelho|caixa d''água|hidrômetro|esgoto', 3, 2, 5),
      (v_empresa, 'Locação de equipamentos', 'locação|locacao|aluguel|andaime|betoneira|grua|caçamba|cacamba|escora', 2, 1, 2);
  end if;
  select q.id into v_quadro from public.sup_quadros q where q.empresa_id = v_empresa;
  if v_quadro is null then
    insert into public.sup_quadros (empresa_id) values (v_empresa) returning id into v_quadro;
    for i in 1 .. array_length(v_listas, 1) loop
      insert into public.sup_listas (empresa_id, quadro_id, nome, ordem, etapa, conclusao)
      values (v_empresa, v_quadro, v_listas[i][1], i * 1024, v_listas[i][2], v_listas[i][2] = 'entregue');
    end loop;
  end if;
  return v_quadro;
end $$;
revoke execute on function public.sup_preparar() from public, anon;
grant execute on function public.sup_preparar() to authenticated;

-- ───────────── RLS ─────────────

revoke all on public.sup_config, public.sup_lead_times, public.sup_quadros, public.sup_listas,
  public.sup_demandas, public.sup_demanda_itens, public.sup_cotacoes, public.sup_comentarios,
  public.sup_anexos, public.sup_historico, public.sup_envios_email from anon, authenticated;
grant select, insert, update, delete on public.sup_config, public.sup_lead_times, public.sup_quadros,
  public.sup_listas, public.sup_demandas, public.sup_demanda_itens, public.sup_cotacoes,
  public.sup_comentarios, public.sup_anexos to authenticated;
grant select on public.sup_historico, public.sup_envios_email to authenticated;
grant all on public.sup_config, public.sup_lead_times, public.sup_quadros, public.sup_listas,
  public.sup_demandas, public.sup_demanda_itens, public.sup_cotacoes, public.sup_comentarios,
  public.sup_anexos, public.sup_historico, public.sup_envios_email to service_role;

alter table public.sup_config enable row level security;
alter table public.sup_lead_times enable row level security;
alter table public.sup_quadros enable row level security;
alter table public.sup_listas enable row level security;
alter table public.sup_demandas enable row level security;
alter table public.sup_demanda_itens enable row level security;
alter table public.sup_cotacoes enable row level security;
alter table public.sup_comentarios enable row level security;
alter table public.sup_anexos enable row level security;
alter table public.sup_historico enable row level security;
alter table public.sup_envios_email enable row level security;

-- configuração, lead times, quadro e listas: a empresa lê; suprimentos/admin alteram
create policy sup_config_ver on public.sup_config for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sup_config_gravar on public.sup_config for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_lead_times_ver on public.sup_lead_times for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sup_lead_times_gravar on public.sup_lead_times for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_quadros_ver on public.sup_quadros for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sup_quadros_gravar on public.sup_quadros for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_listas_ver on public.sup_listas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sup_listas_gravar on public.sup_listas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));

-- demandas: a obra cria e vê as do empreendimento; suprimentos/admin veem todas; o trigger limita o
-- que a obra pode mudar; apagar só suprimentos/admin
create policy sup_demandas_ver on public.sup_demandas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demandas_de(empreendimento_id));
create policy sup_demandas_criar on public.sup_demandas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and solicitante_id = (select auth.uid())
              and public.pode_ver_demandas_de(empreendimento_id));
create policy sup_demandas_alterar on public.sup_demandas for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_editar_demanda(id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demandas_de(empreendimento_id));
create policy sup_demandas_apagar on public.sup_demandas for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));

-- itens: vê quem vê a demanda; edita quem pode editar a demanda
create policy sup_itens_ver on public.sup_demanda_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id));
create policy sup_itens_gravar on public.sup_demanda_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_editar_demanda(demanda_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_editar_demanda(demanda_id));

-- cotações: vê quem vê a demanda; grava suprimentos/admin
create policy sup_cotacoes_ver on public.sup_cotacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id));
create policy sup_cotacoes_gravar on public.sup_cotacoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor())
         and public.pode_ver_demanda(demanda_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor())
              and public.pode_ver_demanda(demanda_id));

-- comentários e anexos: quem vê a demanda escreve; apaga o autor ou suprimentos/admin
create policy sup_comentarios_ver on public.sup_comentarios for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id));
create policy sup_comentarios_criar on public.sup_comentarios for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
              and public.pode_ver_demanda(demanda_id));
create policy sup_comentarios_apagar on public.sup_comentarios for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id)
         and (autor_id = (select auth.uid()) or (select public.sup_gestor())));
create policy sup_anexos_ver on public.sup_anexos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id));
create policy sup_anexos_criar on public.sup_anexos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and enviado_por = (select auth.uid())
              and public.pode_ver_demanda(demanda_id));
create policy sup_anexos_apagar on public.sup_anexos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id)
         and (enviado_por = (select auth.uid()) or (select public.sup_gestor())));

-- histórico e e-mails: só leitura (gravados pelo trigger e pela Edge Function)
create policy sup_historico_ver on public.sup_historico for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demanda(demanda_id));
create policy sup_envios_ver on public.sup_envios_email for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (demanda_id is null and (select public.sup_gestor()) or public.pode_ver_demanda(demanda_id)));

-- ───────────── Storage ─────────────

create function public.pode_ver_arquivo_suprimentos(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.uuid_ou_nulo((storage.foldername(p_nome))[1]) = public.minha_empresa_id()
     and exists (select 1 from public.empreendimentos e
                  where e.id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
                    and e.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_demandas_de(e.id))
$$;

insert into storage.buckets (id, name, public)
values ('suprimentos', 'suprimentos', false)
on conflict (id) do nothing;

create policy suprimentos_ver on storage.objects for select to authenticated
  using (bucket_id = 'suprimentos' and public.pode_ver_arquivo_suprimentos(name));
create policy suprimentos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'suprimentos' and public.pode_ver_arquivo_suprimentos(name));
create policy suprimentos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'suprimentos' and public.pode_ver_arquivo_suprimentos(name)
         and (owner_id = (select auth.uid())::text or (select public.sup_gestor())));
