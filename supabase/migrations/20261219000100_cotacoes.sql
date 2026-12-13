-- Cotação e Equalização (Gestão de Suprimentos): REQUISIÇÃO (sup_demandas) → PEDIDO de cotação →
-- PROPOSTAS dos fornecedores (lançadas pelo comprador ou pelo link do fornecedor) → EQUALIZAÇÃO →
-- APROVAÇÃO por alçada → ORDEM DE COMPRA (material) e/ou CONTRATO do empreiteiro (mão de obra).
--  • fornecedores: cadastro da empresa; os empreiteiros entram como fornecedores de mão de obra
--    ligados por empreiteiro_id (sem duplicar), também os cadastrados depois.
--  • Regra dos 3 fornecedores: equalização só segue com 3 propostas válidas, ou com exceção
--    (exclusivo, urgência, mercado) justificada e aprovada pelo admin.
--  • Alçadas em sup_config: até alcada_comprador aprova suprimentos; até alcada_engenheiro, o
--    engenheiro da obra; acima (e nas exceções), o admin.
--  • Link do fornecedor: token aleatório longo, com validade e revogação; sup_link_ler/salvar
--    (anon) só leem e gravam aquela proposta. Anexo no bucket "suprimentos" em propostas/<token>/.
--  • A sup_cotacoes antiga (cotação rápida da demanda) continua como está.

-- ───────────── configuração ─────────────

alter table public.sup_config
  add column alcada_comprador numeric(18, 2) not null default 5000 check (alcada_comprador >= 0),
  add column alcada_engenheiro numeric(18, 2) not null default 50000 check (alcada_engenheiro >= 0),
  add column validade_link_dias integer not null default 7 check (validade_link_dias between 1 and 90),
  add constraint sup_config_alcadas check (alcada_engenheiro >= alcada_comprador);

-- ───────────── CPF/CNPJ ─────────────

-- Dígitos verificadores de CPF (11) ou CNPJ (14). Recebe só os dígitos.
create function public.documento_valido(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  d int[];
  s int;
  r int;
  i int;
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if p is null or p !~ '^([0-9]{11}|[0-9]{14})$' or p ~ '^(.)\1*$' then
    return false;
  end if;
  d := array(select substr(p, k, 1)::int from generate_series(1, length(p)) k);
  if length(p) = 11 then
    s := 0;
    for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> d[10] then return false; end if;
    s := 0;
    for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    return r = d[11];
  end if;
  s := 0;
  for i in 1..12 loop s := s + d[i] * pesos1[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  if r <> d[13] then return false; end if;
  s := 0;
  for i in 1..13 loop s := s + d[i] * pesos2[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  return r = d[14];
end $$;

-- ───────────── fornecedores ─────────────

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  razao_social text not null check (length(trim(razao_social)) between 1 and 200),
  nome_fantasia text not null default '' check (length(nome_fantasia) <= 200),
  documento text check (documento is null or public.documento_valido(documento)), -- só dígitos
  tipo text not null default 'material' check (tipo in ('material', 'mao_de_obra', 'ambos')),
  categorias text[] not null default '{}', -- as de sup_lead_times
  contato text not null default '' check (length(contato) <= 120),
  email text not null default '' check (email = '' or email like '%@%'),
  telefone text not null default '' check (length(telefone) <= 40),
  cidade text not null default '' check (length(cidade) <= 80),
  uf text not null default '' check (uf = '' or uf ~ '^[A-Z]{2}$'),
  ativo boolean not null default true,
  observacoes text not null default '' check (length(observacoes) <= 2000),
  empreiteiro_id uuid unique references public.empreiteiros (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id)
);
create unique index fornecedores_documento on public.fornecedores (empresa_id, documento) where documento is not null;
create index fornecedores_nome on public.fornecedores (empresa_id, razao_social);
create trigger fornecedores_updated before update on public.fornecedores
  for each row execute function public.tocar_updated_at();

-- empreiteiros atuais viram fornecedores de mão de obra (CNPJ inválido fica sem documento)
insert into public.fornecedores (empresa_id, razao_social, documento, tipo, contato, email, telefone, ativo, empreiteiro_id)
select e.empresa_id, e.nome,
       case when public.documento_valido(e.cnpj)
             and not exists (select 1 from public.empreiteiros o
                              where o.empresa_id = e.empresa_id and o.cnpj = e.cnpj and o.id < e.id)
            then e.cnpj end,
       'mao_de_obra', e.contato_nome,
       case when e.email like '%@%' then e.email else '' end,
       left(e.telefone, 40), e.ativo, e.id
  from public.empreiteiros e;

-- empreiteiro novo ou alterado: liga ao fornecedor do mesmo CNPJ ou cria um; mantém os dados iguais
create function public.empreiteiros_fornecedor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_doc text := case when public.documento_valido(new.cnpj) then new.cnpj end;
  v_id uuid;
begin
  if coalesce(current_setting('checkobra.sem_sync_fornecedor', true), '') = 'sim' then
    return null;
  end if;
  select id into v_id from public.fornecedores where empreiteiro_id = new.id;
  if v_id is null and v_doc is not null then
    select id into v_id from public.fornecedores
     where empresa_id = new.empresa_id and documento = v_doc and empreiteiro_id is null;
    if v_id is not null then
      update public.fornecedores set empreiteiro_id = new.id,
             tipo = case when tipo = 'material' then 'ambos' else tipo end
       where id = v_id;
    end if;
  end if;
  if v_id is null then
    insert into public.fornecedores (empresa_id, razao_social, documento, tipo, contato, email, telefone, ativo, empreiteiro_id)
    values (new.empresa_id, new.nome,
            case when v_doc is not null and not exists (select 1 from public.fornecedores f
                                                         where f.empresa_id = new.empresa_id and f.documento = v_doc)
                 then v_doc end,
            'mao_de_obra', new.contato_nome, case when new.email like '%@%' then new.email else '' end,
            left(new.telefone, 40), new.ativo, new.id);
  elsif tg_op = 'UPDATE' then
    update public.fornecedores
       set razao_social = new.nome, contato = new.contato_nome,
           email = case when new.email like '%@%' then new.email else email end,
           telefone = left(new.telefone, 40), ativo = new.ativo
     where id = v_id;
  end if;
  return null;
end $$;
create trigger empreiteiros_fornecedor after insert or update on public.empreiteiros
  for each row execute function public.empreiteiros_fornecedor();
revoke execute on function public.empreiteiros_fornecedor() from public, anon, authenticated;

-- ───────────── pedidos de cotação ─────────────

create table public.sup_pedidos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null default 0,
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  tipo text not null default 'material' check (tipo in ('material', 'mao_de_obra', 'material_e_mao_de_obra')),
  comprador_id uuid references public.perfis (id) on delete set null,
  status text not null default 'rascunho' check (status in ('rascunho', 'em_cotacao', 'em_equalizacao',
    'aguardando_aprovacao', 'aprovado', 'emitido', 'cancelado')),
  prazo_propostas date,
  observacoes text not null default '' check (length(observacoes) <= 4000),
  motivo_cancelamento text not null default '',
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, numero)
);
create index sup_pedidos_status on public.sup_pedidos (empresa_id, status, created_at desc);
create trigger sup_pedidos_updated before update on public.sup_pedidos
  for each row execute function public.tocar_updated_at();

-- número por empresa; aguardando aprovação, aprovado e emitido só pelas funções
create function public.sup_pedidos_regras() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select coalesce(max(p.numero), 0) + 1 into new.numero from public.sup_pedidos p where p.empresa_id = new.empresa_id;
    if new.status not in ('rascunho', 'em_cotacao') then
      raise exception 'Pedido novo começa em rascunho' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status
     and coalesce(current_setting('checkobra.sup_fluxo', true), '') <> 'sim' then
    if old.status in ('emitido', 'cancelado') then
      raise exception 'Pedido emitido ou cancelado não muda' using errcode = '42501';
    end if;
    if old.status in ('aguardando_aprovacao', 'aprovado') and new.status <> 'cancelado' then
      raise exception 'Pedido em aprovação ou aprovado só muda pelo fluxo de aprovação' using errcode = '42501';
    end if;
    if new.status not in ('rascunho', 'em_cotacao', 'em_equalizacao', 'cancelado') then
      raise exception 'Mudança de situação não permitida' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger sup_pedidos_regras before insert or update on public.sup_pedidos
  for each row execute function public.sup_pedidos_regras();
revoke execute on function public.sup_pedidos_regras() from public, anon, authenticated;

create table public.sup_pedido_requisicoes (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pedido_id uuid not null,
  demanda_id uuid not null,
  primary key (pedido_id, demanda_id),
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, demanda_id) references public.sup_demandas (empresa_id, id) on delete cascade
);
create index sup_pedido_req_demanda on public.sup_pedido_requisicoes (demanda_id);

create table public.sup_pedido_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pedido_id uuid not null,
  ordem integer not null default 0,
  empreendimento_id uuid not null,
  tipo_linha text not null default 'material' check (tipo_linha in ('material', 'mao_de_obra')),
  descricao text not null check (length(trim(descricao)) between 1 and 300),
  unidade text not null default '' check (length(unidade) <= 20),
  quantidade numeric(18, 4) not null check (quantidade > 0),
  especificacao text not null default '' check (length(especificacao) <= 2000),
  codigo_sequencia text not null default '',
  insumo_codigo text not null default '',
  preco_referencia numeric(18, 4) check (preco_referencia is null or preco_referencia >= 0),
  referencia_fonte text not null default '' check (referencia_fonte in ('', 'orcamento', 'sinapi', 'manual')),
  orcamento_item_id uuid references public.orcamento_itens (id) on delete set null,
  origens uuid[] not null default '{}', -- itens das requisições (sup_demanda_itens) consolidados aqui
  data_necessaria date,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sup_pedido_itens_pedido on public.sup_pedido_itens (pedido_id, ordem);

-- ───────────── propostas ─────────────

create table public.sup_propostas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pedido_id uuid not null,
  fornecedor_id uuid not null,
  status text not null default 'convidado' check (status in ('convidado', 'recebida', 'desclassificada')),
  data_proposta date,
  validade date,
  prazo_dias integer check (prazo_dias is null or prazo_dias between 0 and 730),
  condicao_pagamento text not null default '' check (length(condicao_pagamento) <= 200),
  frete_tipo text not null default 'CIF' check (frete_tipo in ('CIF', 'FOB')),
  frete_valor numeric(18, 2) not null default 0 check (frete_valor >= 0),
  impostos_inclusos boolean not null default true,
  iss_pct numeric(6, 3) not null default 0 check (iss_pct between 0 and 100),
  icms_pct numeric(6, 3) not null default 0 check (icms_pct between 0 and 100),
  ipi_pct numeric(6, 3) not null default 0 check (ipi_pct between 0 and 100),
  desconto numeric(18, 2) not null default 0 check (desconto >= 0),
  observacoes text not null default '' check (length(observacoes) <= 4000),
  anexo_path text,
  anexo_nome text not null default '',
  motivo_desclassificacao text not null default '',
  lancado_por text not null default 'comprador' check (lancado_por in ('comprador', 'fornecedor')),
  recebida_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (pedido_id, fornecedor_id),
  check (status <> 'desclassificada' or length(trim(motivo_desclassificacao)) > 0),
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, fornecedor_id) references public.fornecedores (empresa_id, id) on delete restrict
);
create trigger sup_propostas_updated before update on public.sup_propostas
  for each row execute function public.tocar_updated_at();

create table public.sup_proposta_precos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  proposta_id uuid not null,
  item_id uuid not null,
  valor_unitario numeric(18, 4) check (valor_unitario is null or valor_unitario >= 0),
  quantidade numeric(18, 4) check (quantidade is null or quantidade > 0), -- se cotou outra quantidade
  marca text not null default '' check (length(marca) <= 120),
  nao_cotou boolean not null default false,
  observacao text not null default '' check (length(observacao) <= 1000),
  -- mão de obra
  unidade_servico text not null default '' check (length(unidade_servico) <= 20),
  escopo_incluso text not null default '' check (length(escopo_incluso) <= 1000),
  escopo_excluso text not null default '' check (length(escopo_excluso) <= 1000),
  encargos_inclusos boolean,
  equipamentos_inclusos boolean,
  material_incluso boolean,
  unique (proposta_id, item_id),
  foreign key (empresa_id, proposta_id) references public.sup_propostas (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.sup_pedido_itens (empresa_id, id) on delete cascade
);

-- ajuste manual de escopo (mão de obra): + ou −, sempre justificado
create table public.sup_proposta_ajustes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  proposta_id uuid not null,
  valor numeric(18, 2) not null check (valor <> 0),
  justificativa text not null check (length(trim(justificativa)) between 3 and 1000),
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, proposta_id) references public.sup_propostas (empresa_id, id) on delete cascade
);

-- ───────────── equalização, ordens de compra, links, histórico ─────────────

create table public.sup_equalizacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pedido_id uuid not null unique,
  criterio text not null check (criterio in ('global', 'por_item')),
  vencedores jsonb not null, -- { item_id: proposta_id }
  valor_total numeric(18, 2) not null check (valor_total >= 0),
  valor_referencia numeric(18, 2),
  justificativa text not null default '' check (length(justificativa) <= 2000),
  excecao_motivo text check (excecao_motivo in ('exclusivo', 'urgencia', 'mercado')),
  excecao_justificativa text not null default '' check (length(excecao_justificativa) <= 2000),
  nivel_aprovacao text not null check (nivel_aprovacao in ('comprador', 'engenheiro', 'admin')),
  status text not null default 'aguardando_aprovacao' check (status in ('aguardando_aprovacao', 'aprovada', 'reprovada')),
  enviado_por uuid default auth.uid(),
  enviado_em timestamptz not null default now(),
  aprovado_por uuid,
  aprovado_em timestamptz,
  comentario text not null default '',
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade
);

create table public.sup_ordens_compra (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null,
  pedido_id uuid not null,
  proposta_id uuid not null,
  fornecedor_id uuid not null,
  empreendimento_id uuid not null,
  valor_total numeric(18, 2) not null default 0,
  itens jsonb not null default '[]', -- [{item_id, descricao, unidade, quantidade, valor_unitario, total}]
  emitida_por uuid default auth.uid(),
  emitida_em timestamptz not null default now(),
  unique (empresa_id, numero),
  unique (pedido_id, proposta_id, empreendimento_id),
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, proposta_id) references public.sup_propostas (empresa_id, id) on delete restrict,
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);

alter table public.contratos add column sup_pedido_id uuid references public.sup_pedidos (id) on delete set null;

create table public.sup_cotacao_links (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  proposta_id uuid not null,
  token text not null unique check (length(token) >= 48),
  expira_em timestamptz not null,
  revogado boolean not null default false,
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  ultimo_acesso timestamptz,
  foreign key (empresa_id, proposta_id) references public.sup_propostas (empresa_id, id) on delete cascade
);
create index sup_links_proposta on public.sup_cotacao_links (proposta_id);

create table public.sup_pedido_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  pedido_id uuid not null,
  evento text not null,
  detalhe text not null default '',
  usuario_id uuid,
  em timestamptz not null default now(),
  foreign key (empresa_id, pedido_id) references public.sup_pedidos (empresa_id, id) on delete cascade
);
create index sup_pedido_hist on public.sup_pedido_historico (pedido_id, em);

create function public.sup_hist(p_pedido uuid, p_evento text, p_detalhe text default '') returns void
language sql security definer set search_path = '' as $$
  insert into public.sup_pedido_historico (empresa_id, pedido_id, evento, detalhe, usuario_id)
  select p.empresa_id, p.id, p_evento, left(coalesce(p_detalhe, ''), 2000), auth.uid()
    from public.sup_pedidos p where p.id = p_pedido
$$;
revoke execute on function public.sup_hist(uuid, text, text) from public, anon, authenticated;

-- histórico automático: pedido criado/mudou de situação, convite, proposta recebida/desclassificada,
-- ajuste de escopo
create function public.sup_pedidos_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.sup_hist(new.id, 'Pedido criado', new.titulo);
  elsif new.status is distinct from old.status then
    perform public.sup_hist(new.id, 'Situação: ' || replace(new.status, '_', ' '),
                            case when new.status = 'cancelado' then new.motivo_cancelamento else '' end);
  end if;
  return null;
end $$;
create trigger sup_pedidos_historico after insert or update of status on public.sup_pedidos
  for each row execute function public.sup_pedidos_historico();
revoke execute on function public.sup_pedidos_historico() from public, anon, authenticated;

create function public.sup_propostas_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text;
begin
  select coalesce(nullif(f.nome_fantasia, ''), f.razao_social) into v_nome from public.fornecedores f where f.id = new.fornecedor_id;
  if tg_op = 'INSERT' then
    perform public.sup_hist(new.pedido_id, 'Fornecedor convidado', v_nome);
  elsif new.status is distinct from old.status then
    perform public.sup_hist(new.pedido_id,
      case new.status when 'recebida' then 'Proposta recebida' when 'desclassificada' then 'Proposta desclassificada'
           else 'Proposta reaberta' end,
      v_nome || case when new.status = 'recebida' then ' (lançada por ' || new.lancado_por || ')'
                     when new.status = 'desclassificada' then ': ' || new.motivo_desclassificacao else '' end);
  end if;
  return null;
end $$;
create trigger sup_propostas_historico after insert or update of status on public.sup_propostas
  for each row execute function public.sup_propostas_historico();
revoke execute on function public.sup_propostas_historico() from public, anon, authenticated;

create function public.sup_ajustes_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.sup_hist(p.pedido_id, 'Ajuste de escopo',
    format('%s: R$ %s — %s', coalesce(nullif(f.nome_fantasia, ''), f.razao_social), new.valor, new.justificativa))
    from public.sup_propostas p join public.fornecedores f on f.id = p.fornecedor_id where p.id = new.proposta_id;
  return null;
end $$;
create trigger sup_ajustes_historico after insert on public.sup_proposta_ajustes
  for each row execute function public.sup_ajustes_historico();
revoke execute on function public.sup_ajustes_historico() from public, anon, authenticated;

-- ───────────── acesso ─────────────

-- ver o pedido: suprimentos/admin; o engenheiro de uma obra do pedido; o solicitante de uma
-- requisição do pedido (só a situação: preços ficam com quem compra e aprova)
create function public.sup_pode_ver_pedido(p_pedido uuid, p_precos boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sup_pedidos p
     where p.id = p_pedido and p.empresa_id = public.minha_empresa_id()
       and (public.sup_gestor()
            or (public.tem_papel('engenheiro')
                and exists (select 1 from public.sup_pedido_itens i
                             where i.pedido_id = p.id and public.pode_ver_empreendimento(i.empreendimento_id)))
            or (not p_precos
                and exists (select 1 from public.sup_pedido_requisicoes r join public.sup_demandas d on d.id = r.demanda_id
                             where r.pedido_id = p.id and d.solicitante_id = auth.uid())))
  )
$$;

create function public.sup_pedido_editavel(p_pedido uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sup_gestor() and exists (
    select 1 from public.sup_pedidos p
     where p.id = p_pedido and p.empresa_id = public.minha_empresa_id()
       and p.status in ('rascunho', 'em_cotacao', 'em_equalizacao'))
$$;

-- ───────────── equalização e aprovação ─────────────

-- Subtotal dos vencedores calculado no banco (quantidade × valor unitário): a alçada usa o maior
-- entre ele e o total informado pela tela.
create function public.sup_subtotal_vencedores(p_pedido uuid, p_vencedores jsonb) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(coalesce(pr.quantidade, i.quantidade) * pr.valor_unitario), 0)
    from public.sup_pedido_itens i
    join jsonb_each_text(p_vencedores) v on v.key::uuid = i.id
    join public.sup_proposta_precos pr on pr.item_id = i.id and pr.proposta_id = v.value::uuid
   where i.pedido_id = p_pedido and not pr.nao_cotou and pr.valor_unitario is not null
$$;
revoke execute on function public.sup_subtotal_vencedores(uuid, jsonb) from public, anon, authenticated;

create function public.sup_enviar_equalizacao(
  p_pedido uuid, p_criterio text, p_vencedores jsonb, p_valor_total numeric, p_valor_referencia numeric,
  p_justificativa text default '', p_excecao_motivo text default null, p_excecao_justificativa text default ''
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.sup_pedidos;
  v_validas integer;
  v_cfg public.sup_config;
  v_valor numeric;
  v_nivel text;
  v_item record;
begin
  if not public.posso_gravar_modulo('cotacoes') then
    raise exception 'Módulo de cotações indisponível' using errcode = '42501';
  end if;
  select * into v_p from public.sup_pedidos where id = p_pedido and empresa_id = public.minha_empresa_id() for update;
  if v_p.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos ou admin concluem a equalização' using errcode = '42501';
  end if;
  if v_p.status not in ('em_cotacao', 'em_equalizacao') then
    raise exception 'O pedido não está em cotação ou equalização' using errcode = '22023';
  end if;
  select count(*) into v_validas from public.sup_propostas where pedido_id = p_pedido and status = 'recebida';
  if v_validas < 3 then
    if p_excecao_motivo is null then
      raise exception 'Faltam % propostas válidas (mínimo de 3)', 3 - v_validas using errcode = '23514';
    end if;
    if length(trim(coalesce(p_excecao_justificativa, ''))) < 10 then
      raise exception 'A exceção aos 3 fornecedores precisa de justificativa escrita' using errcode = '23514';
    end if;
    if v_validas < 1 then
      raise exception 'Nenhuma proposta válida' using errcode = '23514';
    end if;
  end if;
  if p_criterio not in ('global', 'por_item') then
    raise exception 'Critério inválido' using errcode = '22023';
  end if;
  -- todo item com um vencedor válido que cotou o item
  for v_item in select i.id, i.descricao from public.sup_pedido_itens i where i.pedido_id = p_pedido loop
    if not exists (
      select 1 from public.sup_propostas pp
        join public.sup_proposta_precos pr on pr.proposta_id = pp.id and pr.item_id = v_item.id
       where pp.id = nullif(p_vencedores ->> v_item.id::text, '')::uuid and pp.pedido_id = p_pedido
         and pp.status = 'recebida' and not pr.nao_cotou and pr.valor_unitario is not null) then
      raise exception 'Escolha um vencedor que cotou "%"', v_item.descricao using errcode = '23514';
    end if;
  end loop;
  select * into v_cfg from public.sup_config where empresa_id = v_p.empresa_id;
  v_valor := greatest(coalesce(p_valor_total, 0), public.sup_subtotal_vencedores(p_pedido, p_vencedores));
  v_nivel := case
    when p_excecao_motivo is not null and v_validas < 3 then 'admin'
    when v_valor <= coalesce(v_cfg.alcada_comprador, 5000) then 'comprador'
    when v_valor <= coalesce(v_cfg.alcada_engenheiro, 50000) then 'engenheiro'
    else 'admin' end;
  insert into public.sup_equalizacoes (empresa_id, pedido_id, criterio, vencedores, valor_total, valor_referencia,
                                       justificativa, excecao_motivo, excecao_justificativa, nivel_aprovacao)
  values (v_p.empresa_id, p_pedido, p_criterio, p_vencedores, round(coalesce(p_valor_total, 0), 2),
          round(p_valor_referencia, 2), coalesce(p_justificativa, ''),
          case when v_validas < 3 then p_excecao_motivo end,
          case when v_validas < 3 then coalesce(p_excecao_justificativa, '') else '' end, v_nivel)
  on conflict (pedido_id) do update
    set criterio = excluded.criterio, vencedores = excluded.vencedores, valor_total = excluded.valor_total,
        valor_referencia = excluded.valor_referencia, justificativa = excluded.justificativa,
        excecao_motivo = excluded.excecao_motivo, excecao_justificativa = excluded.excecao_justificativa,
        nivel_aprovacao = excluded.nivel_aprovacao, status = 'aguardando_aprovacao',
        enviado_por = auth.uid(), enviado_em = now(), aprovado_por = null, aprovado_em = null, comentario = '';
  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_pedidos set status = 'aguardando_aprovacao' where id = p_pedido;
  perform set_config('checkobra.sup_fluxo', '', true);
  perform public.sup_hist(p_pedido, 'Equalização enviada para aprovação',
    format('%s · R$ %s · aprova: %s%s', case p_criterio when 'global' then 'menor preço global' else 'por item' end,
           round(coalesce(p_valor_total, 0), 2), v_nivel,
           case when v_validas < 3 then format(' · exceção (%s): %s', p_excecao_motivo, p_excecao_justificativa) else '' end));
  return v_nivel;
end $$;
revoke execute on function public.sup_enviar_equalizacao(uuid, text, jsonb, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.sup_enviar_equalizacao(uuid, text, jsonb, numeric, numeric, text, text, text) to authenticated;

-- quem pode aprovar no nível: comprador → suprimentos, engenheiro da obra ou admin;
-- engenheiro → engenheiro de todas as obras do pedido ou admin; admin → admin
create function public.sup_pode_aprovar(p_pedido uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sup_equalizacoes e
     where e.pedido_id = p_pedido and e.empresa_id = public.minha_empresa_id() and e.status = 'aguardando_aprovacao'
       and (public.tem_papel('admin_empresa')
            or (e.nivel_aprovacao = 'comprador' and public.tem_papel('suprimentos'))
            or (e.nivel_aprovacao in ('comprador', 'engenheiro') and public.tem_papel('engenheiro')
                and not exists (select 1 from public.sup_pedido_itens i
                                 where i.pedido_id = p_pedido and not public.pode_ver_empreendimento(i.empreendimento_id))))
  )
$$;

create function public.sup_decidir_equalizacao(p_pedido uuid, p_aprovar boolean, p_comentario text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.posso_gravar_modulo('cotacoes') then
    raise exception 'Módulo de cotações indisponível' using errcode = '42501';
  end if;
  if not public.sup_pode_aprovar(p_pedido) then
    raise exception 'Sem alçada para aprovar este pedido' using errcode = '42501';
  end if;
  if not p_aprovar and length(trim(coalesce(p_comentario, ''))) = 0 then
    raise exception 'Diga o motivo da reprovação' using errcode = '22023';
  end if;
  update public.sup_equalizacoes
     set status = case when p_aprovar then 'aprovada' else 'reprovada' end,
         aprovado_por = auth.uid(), aprovado_em = now(), comentario = coalesce(p_comentario, '')
   where pedido_id = p_pedido;
  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_pedidos set status = case when p_aprovar then 'aprovado' else 'em_equalizacao' end where id = p_pedido;
  perform set_config('checkobra.sup_fluxo', '', true);
  perform public.sup_hist(p_pedido, case when p_aprovar then 'Aprovado' else 'Reprovado' end, coalesce(p_comentario, ''));
end $$;
revoke execute on function public.sup_decidir_equalizacao(uuid, boolean, text) from public, anon;
grant execute on function public.sup_decidir_equalizacao(uuid, boolean, text) to authenticated;

-- ───────────── emitir: ordens de compra (material) e contratos (mão de obra) ─────────────

-- Uma OC por fornecedor × obra com os itens de material ganhos; as requisições vão para "Pedido
-- emitido" com fornecedor, valor e número da OC. Um contrato em rascunho por fornecedor × obra com
-- os itens de mão de obra (ligados ao orçamento vigente da obra; o fornecedor vira empreiteiro se
-- ainda não for). Valores unitários da proposta vencedora (com o rateio do frete FOB, impostos não
-- inclusos, desconto e ajustes vindo da tela em p_unitarios: { item_id: valor unitário equalizado }).
create function public.sup_emitir(p_pedido uuid, p_unitarios jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.sup_pedidos;
  v_e public.sup_equalizacoes;
  v_g record;
  v_i record;
  v_num integer;
  v_oc uuid;
  v_ocs jsonb := '[]';
  v_cts jsonb := '[]';
  v_orc uuid;
  v_emp uuid;
  v_ct uuid;
  v_ctnum text;
  v_lista uuid;
  v_forn public.fornecedores;
  v_itens jsonb;
  v_total numeric;
  v_unit numeric;
begin
  if not public.posso_gravar_modulo('cotacoes') then
    raise exception 'Módulo de cotações indisponível' using errcode = '42501';
  end if;
  select * into v_p from public.sup_pedidos where id = p_pedido and empresa_id = public.minha_empresa_id() for update;
  if v_p.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos ou admin emitem a OC e o contrato' using errcode = '42501';
  end if;
  if v_p.status <> 'aprovado' then
    raise exception 'O pedido precisa estar aprovado' using errcode = '22023';
  end if;
  select * into v_e from public.sup_equalizacoes where pedido_id = p_pedido and status = 'aprovada';

  -- material → OC por proposta × obra
  for v_g in
    select (v.value)::uuid as proposta_id, i.empreendimento_id
      from public.sup_pedido_itens i join jsonb_each_text(v_e.vencedores) v on v.key::uuid = i.id
     where i.pedido_id = p_pedido and i.tipo_linha = 'material'
     group by 1, 2
  loop
    select coalesce(jsonb_agg(x order by x ->> 'descricao'), '[]'), coalesce(sum((x ->> 'total')::numeric), 0)
      into v_itens, v_total
      from (
        select jsonb_build_object(
                 'item_id', i.id, 'descricao', i.descricao, 'unidade', i.unidade,
                 'quantidade', coalesce(pr.quantidade, i.quantidade), 'marca', pr.marca,
                 'valor_unitario', round(coalesce((p_unitarios ->> i.id::text)::numeric, pr.valor_unitario), 4),
                 'total', round(coalesce(pr.quantidade, i.quantidade)
                                * coalesce((p_unitarios ->> i.id::text)::numeric, pr.valor_unitario), 2)) as x
          from public.sup_pedido_itens i
          join public.sup_proposta_precos pr on pr.item_id = i.id and pr.proposta_id = v_g.proposta_id
         where i.pedido_id = p_pedido and i.tipo_linha = 'material' and i.empreendimento_id = v_g.empreendimento_id
           and v_e.vencedores ->> i.id::text = v_g.proposta_id::text
      ) t;
    select coalesce(max(numero), 0) + 1 into v_num from public.sup_ordens_compra where empresa_id = v_p.empresa_id;
    insert into public.sup_ordens_compra (empresa_id, numero, pedido_id, proposta_id, fornecedor_id, empreendimento_id, valor_total, itens)
    select v_p.empresa_id, v_num, p_pedido, v_g.proposta_id, pp.fornecedor_id, v_g.empreendimento_id, v_total, v_itens
      from public.sup_propostas pp where pp.id = v_g.proposta_id
    returning id into v_oc;
    v_ocs := v_ocs || jsonb_build_object('id', v_oc, 'numero', v_num);
    -- requisições dos itens: "Pedido emitido" com fornecedor, valor e número
    select l.id into v_lista from public.sup_listas l join public.sup_quadros q on q.id = l.quadro_id
     where q.empresa_id = v_p.empresa_id and l.etapa = 'pedido';
    update public.sup_demandas d
       set lista_id = coalesce(v_lista, d.lista_id),
           fornecedor = (select coalesce(nullif(f.nome_fantasia, ''), f.razao_social) from public.fornecedores f
                           join public.sup_propostas pp on pp.fornecedor_id = f.id where pp.id = v_g.proposta_id),
           valor_comprado = coalesce(d.valor_comprado, 0) + v_total,
           numero_pedido = trim(both ' ' from concat_ws(' ', nullif(d.numero_pedido, ''), 'OC-' || lpad(v_num::text, 4, '0'))),
           data_pedido = coalesce(d.data_pedido, public.sup_hoje())
     where d.id in (select di.demanda_id from public.sup_demanda_itens di
                     join public.sup_pedido_itens i on di.id = any (i.origens)
                    where i.pedido_id = p_pedido and i.empreendimento_id = v_g.empreendimento_id
                      and i.tipo_linha = 'material' and v_e.vencedores ->> i.id::text = v_g.proposta_id::text);
    perform public.sup_hist(p_pedido, 'Ordem de compra emitida', format('OC-%s · R$ %s', lpad(v_num::text, 4, '0'), v_total));
  end loop;

  -- mão de obra → contrato por proposta × obra
  for v_g in
    select (v.value)::uuid as proposta_id, i.empreendimento_id
      from public.sup_pedido_itens i join jsonb_each_text(v_e.vencedores) v on v.key::uuid = i.id
     where i.pedido_id = p_pedido and i.tipo_linha = 'mao_de_obra'
     group by 1, 2
  loop
    v_emp := v_g.empreendimento_id;
    select o.id into v_orc from public.orcamentos o
     where o.empreendimento_id = v_emp and o.status = 'aprovado' and not o.substituido
     order by o.aprovado_em desc nulls last limit 1;
    if v_orc is null then
      raise exception 'A obra não tem orçamento aprovado (vigente) para o contrato de mão de obra' using errcode = '23514';
    end if;
    for v_i in
      select i.descricao from public.sup_pedido_itens i
       where i.pedido_id = p_pedido and i.tipo_linha = 'mao_de_obra' and i.empreendimento_id = v_emp
         and v_e.vencedores ->> i.id::text = v_g.proposta_id::text
         and (i.orcamento_item_id is null
              or not exists (select 1 from public.orcamento_itens oi where oi.id = i.orcamento_item_id and oi.orcamento_id = v_orc))
    loop
      raise exception 'Ligue "%" a um item do orçamento vigente da obra antes de gerar o contrato', v_i.descricao
        using errcode = '23514';
    end loop;
    select f.* into v_forn from public.fornecedores f join public.sup_propostas pp on pp.fornecedor_id = f.id
     where pp.id = v_g.proposta_id;
    if v_forn.empreiteiro_id is null then
      perform set_config('checkobra.sem_sync_fornecedor', 'sim', true);
      insert into public.empreiteiros (empresa_id, nome, cnpj, contato_nome, telefone, email)
      values (v_forn.empresa_id, coalesce(nullif(v_forn.nome_fantasia, ''), v_forn.razao_social),
              case when length(v_forn.documento) = 14
                    and not exists (select 1 from public.empreiteiros x where x.empresa_id = v_forn.empresa_id and x.cnpj = v_forn.documento)
                   then v_forn.documento end,
              v_forn.contato, v_forn.telefone, v_forn.email)
      returning id into v_forn.empreiteiro_id;
      perform set_config('checkobra.sem_sync_fornecedor', '', true);
      update public.fornecedores set empreiteiro_id = v_forn.empreiteiro_id,
             tipo = case when tipo = 'material' then 'ambos' else tipo end
       where id = v_forn.id;
    end if;
    select 'CT-' || lpad((coalesce(max((regexp_match(c.numero, '^CT-(\d+)$', 'i'))[1]::int), 0) + 1)::text, 3, '0')
      into v_ctnum from public.contratos c where c.empreendimento_id = v_emp;
    insert into public.contratos (empresa_id, empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto,
                                  observacoes, sup_pedido_id)
    values (v_p.empresa_id, v_emp, v_forn.empreiteiro_id, v_orc, v_ctnum,
            left(v_p.titulo, 300), format('Gerado pela cotação PC-%s (equalização aprovada).', lpad(v_p.numero::text, 4, '0')),
            p_pedido)
    returning id into v_ct;
    insert into public.contrato_itens (empresa_id, contrato_id, orcamento_item_id, quantidade, preco_unitario)
    select v_p.empresa_id, v_ct, i.orcamento_item_id, sum(coalesce(pr.quantidade, i.quantidade)),
           round(sum(coalesce(pr.quantidade, i.quantidade) * coalesce((p_unitarios ->> i.id::text)::numeric, pr.valor_unitario))
                 / sum(coalesce(pr.quantidade, i.quantidade)), 2)
      from public.sup_pedido_itens i
      join public.sup_proposta_precos pr on pr.item_id = i.id and pr.proposta_id = v_g.proposta_id
     where i.pedido_id = p_pedido and i.tipo_linha = 'mao_de_obra' and i.empreendimento_id = v_emp
       and v_e.vencedores ->> i.id::text = v_g.proposta_id::text
     group by i.orcamento_item_id;
    v_cts := v_cts || jsonb_build_object('id', v_ct, 'numero', v_ctnum, 'empreendimento_id', v_emp);
    perform public.sup_hist(p_pedido, 'Contrato gerado', v_ctnum);
  end loop;

  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_pedidos set status = 'emitido' where id = p_pedido;
  perform set_config('checkobra.sup_fluxo', '', true);
  return jsonb_build_object('ordens', v_ocs, 'contratos', v_cts);
end $$;
revoke execute on function public.sup_emitir(uuid, jsonb) from public, anon;
grant execute on function public.sup_emitir(uuid, jsonb) to authenticated;

-- ───────────── link do fornecedor ─────────────

create function public.sup_criar_link(p_proposta uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pp public.sup_propostas;
  v_dias integer;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into v_pp from public.sup_propostas where id = p_proposta and empresa_id = public.minha_empresa_id();
  if v_pp.id is null or not public.sup_pedido_editavel(v_pp.pedido_id) then
    raise exception 'Sem permissão para convidar neste pedido' using errcode = '42501';
  end if;
  select validade_link_dias into v_dias from public.sup_config where empresa_id = v_pp.empresa_id;
  update public.sup_cotacao_links set revogado = true where proposta_id = p_proposta and not revogado;
  insert into public.sup_cotacao_links (empresa_id, proposta_id, token, expira_em)
  values (v_pp.empresa_id, p_proposta, v_token, now() + make_interval(days => coalesce(v_dias, 7)));
  perform public.sup_hist(v_pp.pedido_id, 'Link de proposta gerado',
    (select coalesce(nullif(f.nome_fantasia, ''), f.razao_social) from public.fornecedores f where f.id = v_pp.fornecedor_id));
  return v_token;
end $$;
revoke execute on function public.sup_criar_link(uuid) from public, anon;
grant execute on function public.sup_criar_link(uuid) to authenticated;

create function public.sup_revogar_link(p_proposta uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pp public.sup_propostas;
begin
  select * into v_pp from public.sup_propostas where id = p_proposta and empresa_id = public.minha_empresa_id();
  if v_pp.id is null or not public.sup_gestor() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.sup_cotacao_links set revogado = true where proposta_id = p_proposta and not revogado;
  perform public.sup_hist(v_pp.pedido_id, 'Link de proposta revogado', '');
end $$;
revoke execute on function public.sup_revogar_link(uuid) from public, anon;
grant execute on function public.sup_revogar_link(uuid) to authenticated;

-- proposta do token (válido, não vencido, não revogado, pedido aberto a propostas)
create function public.sup_link_proposta(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select pp.id
    from public.sup_cotacao_links l
    join public.sup_propostas pp on pp.id = l.proposta_id
    join public.sup_pedidos p on p.id = pp.pedido_id
   where l.token = p_token and length(coalesce(p_token, '')) >= 48 and not l.revogado and l.expira_em > now()
     and pp.status <> 'desclassificada' and p.status in ('rascunho', 'em_cotacao', 'em_equalizacao')
     and public.modulo_liberado(p.empresa_id, 'cotacoes')
$$;
revoke execute on function public.sup_link_proposta(text) from public, anon, authenticated;

create function public.sup_link_ler(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := public.sup_link_proposta(p_token);
  v_r jsonb;
begin
  if v_id is null then
    return jsonb_build_object('erro', 'Link inválido, vencido ou já encerrado. Peça um novo link ao comprador.');
  end if;
  update public.sup_cotacao_links set ultimo_acesso = now() where token = p_token;
  select jsonb_build_object(
    'empresa', (select e.nome from public.empresas e where e.id = p.empresa_id),
    'pedido', jsonb_build_object('numero', p.numero, 'titulo', p.titulo, 'prazo_propostas', p.prazo_propostas,
                                 'observacoes', p.observacoes, 'tipo', p.tipo),
    'fornecedor', coalesce(nullif(f.nome_fantasia, ''), f.razao_social),
    'expira_em', (select l.expira_em from public.sup_cotacao_links l where l.token = p_token),
    'obras', (select coalesce(jsonb_agg(distinct jsonb_build_object('nome', em.nome, 'cidade', coalesce(em.cidade, ''))), '[]')
                from public.sup_pedido_itens i join public.empreendimentos em on em.id = i.empreendimento_id
               where i.pedido_id = p.id),
    'proposta', jsonb_build_object('status', pp.status, 'data_proposta', pp.data_proposta, 'validade', pp.validade,
      'prazo_dias', pp.prazo_dias, 'condicao_pagamento', pp.condicao_pagamento, 'frete_tipo', pp.frete_tipo,
      'frete_valor', pp.frete_valor, 'impostos_inclusos', pp.impostos_inclusos, 'iss_pct', pp.iss_pct,
      'icms_pct', pp.icms_pct, 'ipi_pct', pp.ipi_pct, 'desconto', pp.desconto, 'observacoes', pp.observacoes,
      'anexo_nome', pp.anexo_nome),
    'itens', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', i.id, 'descricao', i.descricao, 'unidade', i.unidade, 'quantidade', i.quantidade,
                'especificacao', i.especificacao, 'tipo_linha', i.tipo_linha, 'data_necessaria', i.data_necessaria,
                'preco', (select to_jsonb(pr) - 'empresa_id' - 'proposta_id' - 'id'
                            from public.sup_proposta_precos pr where pr.proposta_id = pp.id and pr.item_id = i.id))
              order by i.ordem, i.descricao), '[]')
                from public.sup_pedido_itens i where i.pedido_id = p.id))
    into v_r
    from public.sup_propostas pp
    join public.sup_pedidos p on p.id = pp.pedido_id
    join public.fornecedores f on f.id = pp.fornecedor_id
   where pp.id = v_id;
  return v_r;
end $$;
revoke execute on function public.sup_link_ler(text) from public;
grant execute on function public.sup_link_ler(text) to anon, authenticated;

-- grava a proposta pelo link. p: {data_proposta, validade, prazo_dias, condicao_pagamento, frete_tipo,
-- frete_valor, impostos_inclusos, iss_pct, icms_pct, ipi_pct, desconto, observacoes, anexo_path,
-- anexo_nome, precos: [{item_id, valor_unitario, quantidade, marca, nao_cotou, observacao,
-- unidade_servico, escopo_incluso, escopo_excluso, encargos_inclusos, equipamentos_inclusos, material_incluso}]}
create function public.sup_link_salvar(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := public.sup_link_proposta(p_token);
  v_pp public.sup_propostas;
  v_x jsonb;
  v_item uuid;
begin
  if v_id is null then
    raise exception 'Link inválido, vencido ou já encerrado' using errcode = '42501';
  end if;
  select * into v_pp from public.sup_propostas where id = v_id;
  if nullif(p ->> 'anexo_path', '') is not null and (p ->> 'anexo_path') not like 'propostas/' || p_token || '/%' then
    raise exception 'Anexo inválido' using errcode = '22023';
  end if;
  update public.sup_propostas set
    data_proposta = coalesce(nullif(p ->> 'data_proposta', '')::date, public.sup_hoje()),
    validade = nullif(p ->> 'validade', '')::date,
    prazo_dias = nullif(p ->> 'prazo_dias', '')::int,
    condicao_pagamento = left(coalesce(p ->> 'condicao_pagamento', ''), 200),
    frete_tipo = case when p ->> 'frete_tipo' = 'FOB' then 'FOB' else 'CIF' end,
    frete_valor = greatest(coalesce(nullif(p ->> 'frete_valor', '')::numeric, 0), 0),
    impostos_inclusos = coalesce((p ->> 'impostos_inclusos')::boolean, true),
    iss_pct = least(greatest(coalesce(nullif(p ->> 'iss_pct', '')::numeric, 0), 0), 100),
    icms_pct = least(greatest(coalesce(nullif(p ->> 'icms_pct', '')::numeric, 0), 0), 100),
    ipi_pct = least(greatest(coalesce(nullif(p ->> 'ipi_pct', '')::numeric, 0), 0), 100),
    desconto = greatest(coalesce(nullif(p ->> 'desconto', '')::numeric, 0), 0),
    observacoes = left(coalesce(p ->> 'observacoes', ''), 4000),
    anexo_path = coalesce(nullif(p ->> 'anexo_path', ''), anexo_path),
    anexo_nome = case when nullif(p ->> 'anexo_path', '') is not null then left(coalesce(p ->> 'anexo_nome', ''), 200) else anexo_nome end,
    lancado_por = 'fornecedor', status = 'recebida', recebida_em = now()
   where id = v_id;
  for v_x in select * from jsonb_array_elements(coalesce(p -> 'precos', '[]')) loop
    v_item := nullif(v_x ->> 'item_id', '')::uuid;
    if not exists (select 1 from public.sup_pedido_itens where id = v_item and pedido_id = v_pp.pedido_id) then
      raise exception 'Item não é deste pedido' using errcode = '22023';
    end if;
    insert into public.sup_proposta_precos (empresa_id, proposta_id, item_id, valor_unitario, quantidade, marca, nao_cotou,
      observacao, unidade_servico, escopo_incluso, escopo_excluso, encargos_inclusos, equipamentos_inclusos, material_incluso)
    values (v_pp.empresa_id, v_id, v_item,
      case when coalesce((v_x ->> 'nao_cotou')::boolean, false) then null else nullif(v_x ->> 'valor_unitario', '')::numeric end,
      nullif(v_x ->> 'quantidade', '')::numeric, left(coalesce(v_x ->> 'marca', ''), 120),
      coalesce((v_x ->> 'nao_cotou')::boolean, false), left(coalesce(v_x ->> 'observacao', ''), 1000),
      left(coalesce(v_x ->> 'unidade_servico', ''), 20), left(coalesce(v_x ->> 'escopo_incluso', ''), 1000),
      left(coalesce(v_x ->> 'escopo_excluso', ''), 1000), (v_x ->> 'encargos_inclusos')::boolean,
      (v_x ->> 'equipamentos_inclusos')::boolean, (v_x ->> 'material_incluso')::boolean)
    on conflict (proposta_id, item_id) do update set
      valor_unitario = excluded.valor_unitario, quantidade = excluded.quantidade, marca = excluded.marca,
      nao_cotou = excluded.nao_cotou, observacao = excluded.observacao, unidade_servico = excluded.unidade_servico,
      escopo_incluso = excluded.escopo_incluso, escopo_excluso = excluded.escopo_excluso,
      encargos_inclusos = excluded.encargos_inclusos, equipamentos_inclusos = excluded.equipamentos_inclusos,
      material_incluso = excluded.material_incluso;
  end loop;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.sup_link_salvar(text, jsonb) from public;
grant execute on function public.sup_link_salvar(text, jsonb) to anon, authenticated;

-- ───────────── RLS ─────────────

revoke all on public.fornecedores, public.sup_pedidos, public.sup_pedido_requisicoes, public.sup_pedido_itens,
  public.sup_propostas, public.sup_proposta_precos, public.sup_proposta_ajustes, public.sup_equalizacoes,
  public.sup_ordens_compra, public.sup_cotacao_links, public.sup_pedido_historico from anon, authenticated;
grant select, insert, update, delete on public.fornecedores, public.sup_pedidos, public.sup_pedido_requisicoes,
  public.sup_pedido_itens, public.sup_propostas, public.sup_proposta_precos, public.sup_proposta_ajustes to authenticated;
grant select on public.sup_equalizacoes, public.sup_ordens_compra, public.sup_cotacao_links,
  public.sup_pedido_historico to authenticated;
grant all on public.fornecedores, public.sup_pedidos, public.sup_pedido_requisicoes, public.sup_pedido_itens,
  public.sup_propostas, public.sup_proposta_precos, public.sup_proposta_ajustes, public.sup_equalizacoes,
  public.sup_ordens_compra, public.sup_cotacao_links, public.sup_pedido_historico to service_role;

alter table public.fornecedores enable row level security;
alter table public.sup_pedidos enable row level security;
alter table public.sup_pedido_requisicoes enable row level security;
alter table public.sup_pedido_itens enable row level security;
alter table public.sup_propostas enable row level security;
alter table public.sup_proposta_precos enable row level security;
alter table public.sup_proposta_ajustes enable row level security;
alter table public.sup_equalizacoes enable row level security;
alter table public.sup_ordens_compra enable row level security;
alter table public.sup_cotacao_links enable row level security;
alter table public.sup_pedido_historico enable row level security;

-- fornecedores: a empresa consulta; suprimentos, admin e engenheiro cadastram; apagar só suprimentos/admin
create policy fornecedores_ver on public.fornecedores for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy fornecedores_criar on public.fornecedores for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'suprimentos', 'engenheiro')));
create policy fornecedores_alterar on public.fornecedores for update to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'suprimentos', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()));
create policy fornecedores_apagar on public.fornecedores for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));

create policy sup_pedidos_ver on public.sup_pedidos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.sup_gestor()) or public.sup_pode_ver_pedido(id, false)));
create policy sup_pedidos_criar on public.sup_pedidos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_pedidos_alterar on public.sup_pedidos for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_pedidos_apagar on public.sup_pedidos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()) and status = 'rascunho');

create policy sup_pedido_req_ver on public.sup_pedido_requisicoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, false));
create policy sup_pedido_req_gravar on public.sup_pedido_requisicoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id));

-- itens (com preço de referência): quem compra e quem aprova
create policy sup_pedido_itens_ver on public.sup_pedido_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, true));
create policy sup_pedido_itens_gravar on public.sup_pedido_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id));

create policy sup_propostas_ver on public.sup_propostas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, true));
create policy sup_propostas_gravar on public.sup_propostas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sup_pedido_editavel(pedido_id));

create function public.sup_pode_ver_proposta(p_proposta uuid, p_editar boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sup_propostas pp
                  where pp.id = p_proposta and pp.empresa_id = public.minha_empresa_id()
                    and case when p_editar then public.sup_pedido_editavel(pp.pedido_id)
                             else public.sup_pode_ver_pedido(pp.pedido_id, true) end)
$$;
create policy sup_precos_ver on public.sup_proposta_precos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, false));
create policy sup_precos_gravar on public.sup_proposta_precos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, true))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, true));
create policy sup_ajustes_ver on public.sup_proposta_ajustes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, false));
create policy sup_ajustes_gravar on public.sup_proposta_ajustes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, true))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, true)
              and criado_por = (select auth.uid()));

create policy sup_equalizacoes_ver on public.sup_equalizacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, true));
create policy sup_oc_ver on public.sup_ordens_compra for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, true));
create policy sup_links_ver on public.sup_cotacao_links for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));
create policy sup_hist_ver on public.sup_pedido_historico for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, false));

-- ───────────── Storage: anexo da proposta pelo link ─────────────

-- propostas/<token>/<arquivo>: o fornecedor envia com o token válido; quem compra e aprova lê
create function public.sup_pode_anexo_proposta(p_nome text, p_ler boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_nome))[1] = 'propostas'
     and case when p_ler
              then exists (select 1 from public.sup_cotacao_links l join public.sup_propostas pp on pp.id = l.proposta_id
                            where l.token = (storage.foldername(p_nome))[2]
                              and pp.empresa_id = public.minha_empresa_id()
                              and public.sup_pode_ver_pedido(pp.pedido_id, true))
              else public.sup_link_proposta((storage.foldername(p_nome))[2]) is not null end
$$;
grant execute on function public.sup_pode_anexo_proposta(text, boolean) to anon, authenticated;
create policy suprimentos_proposta_enviar on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'suprimentos' and public.sup_pode_anexo_proposta(name, false));
create policy suprimentos_proposta_ver on storage.objects for select to authenticated
  using (bucket_id = 'suprimentos' and public.sup_pode_anexo_proposta(name, true));

-- ───────────── módulo na plataforma ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('cotacoes', 'Cotação e Equalização', 'Pedidos de cotação, propostas de fornecedores, mapa de equalização, aprovação por alçada, OC e contrato', 'Custos', 44, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'cotacoes' from public.plano_modulos where modulo_chave = 'suprimentos'
  on conflict do nothing;

do $$
declare
  t text;
begin
  foreach t in array array['fornecedores', 'sup_pedidos', 'sup_pedido_requisicoes', 'sup_pedido_itens', 'sup_propostas',
                           'sup_proposta_precos', 'sup_proposta_ajustes', 'sup_equalizacoes', 'sup_ordens_compra',
                           'sup_cotacao_links', 'sup_pedido_historico'] loop
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'cotacoes');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'cotacoes');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'cotacoes', 'cotacoes');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'cotacoes');
  end loop;
end $$;
