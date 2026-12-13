-- Gestão de Suprimentos no fluxo da obra: REQUISIÇÃO (sup_demandas) → COTAÇÃO/EQUALIZAÇÃO
-- (sup_pedidos) → PEDIDO DE COMPRA (sup_ordens_compra + sup_oc_itens) → RECEBIMENTO NO ESTOQUE.
--  • Módulos: suprimentos_requisicoes, suprimentos_cotacoes (era "cotacoes"), suprimentos_pedidos
--    e estoque (já existia). As regras que citavam 'cotacoes' passam a citar o novo nome.
--  • Requisição: situação própria (rascunho → aguardando a obra → enviada → recebida → em cotação
--    → em pedido → entregue parcial → entregue | recusada | cancelada), aprovação da obra acima de
--    um valor (sup_config.aprovacao_obra_acima) e tipo do item (material/mão de obra). A situação
--    de "em cotação" em diante é calculada pelo banco (sup_req_atualizar) a partir das quantidades
--    cotadas, pedidas e recebidas; a lista do quadro antigo acompanha sozinha.
--  • Cotação: um item pode juntar partes de várias requisições e uma requisição pode ir para
--    várias cotações (sup_cotacao_item_origens guarda a quantidade de cada parte).
--  • Pedido de compra: número por empresa, situação, entrega prevista, itens com pedida/recebida;
--    gerado da cotação aprovada (sup_gerar_pedidos, um por fornecedor × obra; mão de obra vira
--    contrato) ou avulso de emergência até sup_config.limite_pedido_avulso, com justificativa.
--  • Recebimento: est_receber_pedido confere item a item, registra NF, foto e divergências,
--    gera as entradas no estoque pelo custo do pedido e mantém o pedido aberto se parcial.
--  • Migração: demanda antiga vira requisição (situação pela lista); com fornecedor/OC, ganha
--    cotação e pedido. Comentários, anexos, histórico e e-mails continuam na mesma demanda.

-- ───────────── módulos ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('suprimentos_requisicoes', 'Requisições de compra', 'A obra pede material e mão de obra (com aprovação opcional)', 'Custos', 42, false, true),
  ('suprimentos_cotacoes', 'Cotação e Equalização', 'Cotações com 3 fornecedores, mapa de equalização e aprovação por alçada', 'Custos', 44, false, true),
  ('suprimentos_pedidos', 'Pedidos de compra', 'Pedido de compra/OC ao fornecedor, contratação de mão de obra e recebimento', 'Custos', 45, false, true)
on conflict (chave) do nothing;
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, x.chave from public.plano_modulos pm
   cross join (values ('suprimentos_requisicoes'), ('suprimentos_pedidos')) as x (chave)
   where pm.modulo_chave = 'suprimentos'
  on conflict do nothing;
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'suprimentos_cotacoes' from public.plano_modulos where modulo_chave = 'cotacoes'
  on conflict do nothing;
insert into public.empresa_modulos (empresa_id, modulo_chave, liberado, valido_ate, motivo)
  select empresa_id, 'suprimentos_cotacoes', liberado, valido_ate, motivo
    from public.empresa_modulos where modulo_chave = 'cotacoes'
  on conflict do nothing;

-- regras de acesso e funções que citavam o módulo 'cotacoes' passam a citar 'suprimentos_cotacoes'
do $$
declare
  r record;
  v_def text;
begin
  for r in
    select c.relname as tabela, p.polname as politica
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and p.polname like 'plat\_%'
       and (pg_get_expr(p.polqual, p.polrelid) like '%''cotacoes''%'
            or pg_get_expr(p.polwithcheck, p.polrelid) like '%''cotacoes''%')
  loop
    execute format('drop policy %I on public.%I', r.politica, r.tabela);
  end loop;
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosrc like '%''cotacoes''%'
  loop
    v_def := replace(pg_get_functiondef(r.oid), '''cotacoes''', '''suprimentos_cotacoes''');
    execute v_def;
  end loop;
end $$;
delete from public.modulos where chave = 'cotacoes';

-- ───────────── configuração ─────────────

alter table public.sup_config
  add column aprovacao_obra_acima numeric(18, 2) check (aprovacao_obra_acima is null or aprovacao_obra_acima >= 0),
  add column limite_pedido_avulso numeric(18, 2) not null default 2000 check (limite_pedido_avulso >= 0);

alter table public.sup_envios_email drop constraint sup_envios_email_tipo_check;
alter table public.sup_envios_email add constraint sup_envios_email_tipo_check
  check (tipo in ('manual', 'diario', 'pedido_emitido', 'entregue', 'em_cotacao', 'convite', 'pedido_fornecedor', 'divergencia'));

-- ───────────── requisição (sup_demandas) ─────────────

alter table public.sup_demandas
  add column status text not null default 'enviada' check (status in ('rascunho', 'aguardando_obra', 'enviada',
    'recebida', 'em_cotacao', 'em_pedido', 'entregue_parcial', 'entregue', 'recusada', 'cancelada')),
  add column motivo_recusa text not null default '',
  add column aprovado_obra_por uuid,
  add column aprovado_obra_em timestamptz,
  add column recebida_em timestamptz,
  add column origem text not null default 'manual' check (origem in ('manual', 'tarefa', 'orcamento', 'estoque', 'migracao'));
create index sup_demandas_status on public.sup_demandas (empresa_id, status);
alter table public.sup_demanda_itens
  add column tipo_linha text not null default 'material' check (tipo_linha in ('material', 'mao_de_obra'));

-- o quadro antigo só passa a acompanhar: as funções do fluxo mudam a lista com esta marca
create or replace function public.sup_demandas_regras() returns trigger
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
     and coalesce(current_setting('checkobra.sup_fluxo', true), '') <> 'sim'
     and (new.lista_id is distinct from old.lista_id
          or new.data_pedido is distinct from old.data_pedido
          or new.numero_pedido is distinct from old.numero_pedido
          or new.valor_comprado is distinct from old.valor_comprado
          or new.fornecedor is distinct from old.fornecedor
          or new.responsavel_id is distinct from old.responsavel_id
          or new.data_entrega_real is distinct from old.data_entrega_real
          or (new.status is distinct from old.status
              and not (old.status in ('rascunho', 'aguardando_obra', 'enviada') and new.status = 'cancelada')
              and not (old.status = 'rascunho' and new.status = 'enviada' and new.solicitante_id = auth.uid()))) then
    raise exception 'Só o setor de suprimentos muda a situação, o pedido e o responsável da requisição'
      using errcode = '42501';
  end if;
  -- a lista do quadro acompanha a situação da requisição
  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and coalesce(current_setting('checkobra.migrando', true), '') <> 'sim' then
    select l.id into new.lista_id from public.sup_listas l
     where l.quadro_id = new.quadro_id
       and l.etapa = case new.status
         when 'em_cotacao' then 'cotacao' when 'em_pedido' then 'pedido' when 'entregue_parcial' then 'transito'
         when 'entregue' then 'entregue' when 'recusada' then 'cancelada' when 'cancelada' then 'cancelada'
         else 'nova' end;
    new.lista_id := coalesce(new.lista_id, old.lista_id);
    if new.status = 'recebida' and new.recebida_em is null then new.recebida_em := now(); end if;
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

-- Enviar: com aprovação da obra configurada e valor estimado acima do limite, espera o engenheiro.
create function public.sup_req_enviar(p_demanda uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_d public.sup_demandas;
  v_lim numeric;
  v_novo text;
begin
  select * into v_d from public.sup_demandas where id = p_demanda and empresa_id = public.minha_empresa_id() for update;
  if v_d.id is null or not public.pode_editar_demanda(p_demanda) then
    raise exception 'Requisição não encontrada' using errcode = 'P0002';
  end if;
  if v_d.status <> 'rascunho' then
    raise exception 'A requisição já foi enviada' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sup_demanda_itens where demanda_id = p_demanda) then
    raise exception 'Inclua os itens antes de enviar' using errcode = '23514';
  end if;
  select aprovacao_obra_acima into v_lim from public.sup_config where empresa_id = v_d.empresa_id;
  v_novo := case when v_lim is not null and coalesce(v_d.valor_estimado, 0) > v_lim and not public.tem_papel('engenheiro', 'admin_empresa')
                 then 'aguardando_obra' else 'enviada' end;
  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_demandas set status = v_novo,
         aprovado_obra_por = case when v_novo = 'enviada' and v_lim is not null then auth.uid() end,
         aprovado_obra_em = case when v_novo = 'enviada' and v_lim is not null then now() end
   where id = p_demanda;
  perform set_config('checkobra.sup_fluxo', '', true);
  return v_novo;
end $$;
revoke execute on function public.sup_req_enviar(uuid) from public, anon;
grant execute on function public.sup_req_enviar(uuid) to authenticated;

-- Aprovação da obra (engenheiro ou admin que veem a obra)
create function public.sup_req_aprovar_obra(p_demanda uuid, p_aprovar boolean, p_motivo text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_d public.sup_demandas;
begin
  select * into v_d from public.sup_demandas where id = p_demanda and empresa_id = public.minha_empresa_id() for update;
  if v_d.id is null or not public.tem_papel('engenheiro', 'admin_empresa')
     or not public.pode_ver_empreendimento(v_d.empreendimento_id) then
    raise exception 'Só o engenheiro da obra aprova a requisição' using errcode = '42501';
  end if;
  if v_d.status <> 'aguardando_obra' then
    raise exception 'A requisição não está aguardando a obra' using errcode = '22023';
  end if;
  if not p_aprovar and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Diga o motivo da recusa' using errcode = '22023';
  end if;
  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_demandas
     set status = case when p_aprovar then 'enviada' else 'recusada' end,
         motivo_recusa = case when p_aprovar then '' else trim(p_motivo) end,
         aprovado_obra_por = auth.uid(), aprovado_obra_em = now()
   where id = p_demanda;
  perform set_config('checkobra.sup_fluxo', '', true);
end $$;
revoke execute on function public.sup_req_aprovar_obra(uuid, boolean, text) from public, anon;
grant execute on function public.sup_req_aprovar_obra(uuid, boolean, text) to authenticated;

-- Suprimentos recebe (aceita) ou recusa a requisição
create function public.sup_req_receber(p_demanda uuid, p_aceitar boolean, p_motivo text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_d public.sup_demandas;
begin
  select * into v_d from public.sup_demandas where id = p_demanda and empresa_id = public.minha_empresa_id() for update;
  if v_d.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos recebe a requisição' using errcode = '42501';
  end if;
  if v_d.status not in ('enviada', 'recebida') then
    raise exception 'A requisição não está aguardando suprimentos' using errcode = '22023';
  end if;
  if not p_aceitar and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Diga o motivo da recusa' using errcode = '22023';
  end if;
  update public.sup_demandas
     set status = case when p_aceitar then 'recebida' else 'recusada' end,
         motivo_recusa = case when p_aceitar then '' else trim(p_motivo) end,
         responsavel_id = coalesce(responsavel_id, auth.uid())
   where id = p_demanda;
end $$;
revoke execute on function public.sup_req_receber(uuid, boolean, text) from public, anon;
grant execute on function public.sup_req_receber(uuid, boolean, text) to authenticated;

-- ───────────── cotação: partes de cada requisição ─────────────

create table public.sup_cotacao_item_origens (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  item_id uuid not null references public.sup_pedido_itens (id) on delete cascade,
  demanda_item_id uuid not null references public.sup_demanda_itens (id) on delete cascade,
  quantidade numeric(18, 4) not null check (quantidade > 0),
  primary key (item_id, demanda_item_id)
);
create index sup_cot_origens_demanda on public.sup_cotacao_item_origens (demanda_item_id);

-- não cota mais do que a requisição pediu (somando as cotações não canceladas)
create function public.sup_cot_origens_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pedida numeric;
  v_soma numeric;
begin
  select quantidade into v_pedida from public.sup_demanda_itens where id = new.demanda_item_id;
  select coalesce(sum(o.quantidade), 0) into v_soma
    from public.sup_cotacao_item_origens o
    join public.sup_pedido_itens i on i.id = o.item_id
    join public.sup_pedidos p on p.id = i.pedido_id
   where o.demanda_item_id = new.demanda_item_id and p.status <> 'cancelado'
     and not (o.item_id = new.item_id);
  if v_soma + new.quantidade > v_pedida + 0.00005 then
    raise exception 'A quantidade cotada passa do que a requisição pediu (% de %)', v_soma + new.quantidade, v_pedida
      using errcode = '23514';
  end if;
  return new;
end $$;
create trigger sup_cot_origens_regras before insert or update on public.sup_cotacao_item_origens
  for each row execute function public.sup_cot_origens_regras();
revoke execute on function public.sup_cot_origens_regras() from public, anon, authenticated;

-- as origens que já existiam no array viram partes com a quantidade inteira da requisição
insert into public.sup_cotacao_item_origens (empresa_id, item_id, demanda_item_id, quantidade)
select i.empresa_id, i.id, di.id, di.quantidade
  from public.sup_pedido_itens i
  cross join lateral unnest(i.origens) as o (id)
  join public.sup_demanda_itens di on di.id = o.id
on conflict do nothing;

-- ───────────── pedidos de compra ─────────────

alter table public.sup_ordens_compra
  alter column pedido_id drop not null,
  alter column proposta_id drop not null,
  add column status text not null default 'emitido' check (status in ('emitido', 'enviado', 'confirmado', 'em_transito',
    'entregue_parcial', 'entregue', 'cancelado')),
  add column data_entrega_prevista date,
  add column local_entrega text not null default '',
  add column condicao_pagamento text not null default '',
  add column frete_tipo text not null default 'CIF' check (frete_tipo in ('CIF', 'FOB')),
  add column frete_valor numeric(18, 2) not null default 0,
  add column impostos numeric(18, 2) not null default 0,
  add column desconto numeric(18, 2) not null default 0,
  add column observacoes text not null default '',
  add column avulso boolean not null default false,
  add column justificativa_avulso text not null default '',
  add column comprador_id uuid,
  add column enviado_em timestamptz,
  add column confirmado_em timestamptz,
  add column motivo_cancelamento text not null default '',
  add constraint sup_oc_avulso check (not avulso or length(trim(justificativa_avulso)) >= 10),
  add constraint sup_oc_origem check (avulso or (pedido_id is not null and proposta_id is not null)),
  add constraint sup_oc_unica unique (empresa_id, id);
alter table public.sup_ordens_compra
  add constraint sup_oc_fornecedor foreign key (empresa_id, fornecedor_id) references public.fornecedores (empresa_id, id) on delete restrict;

create table public.sup_oc_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  oc_id uuid not null,
  cotacao_item_id uuid references public.sup_pedido_itens (id) on delete set null,
  demanda_item_id uuid references public.sup_demanda_itens (id) on delete set null, -- pedido avulso
  ordem integer not null default 0,
  descricao text not null check (length(trim(descricao)) between 1 and 300),
  unidade text not null default '',
  marca text not null default '',
  quantidade numeric(18, 4) not null check (quantidade > 0),
  valor_unitario numeric(18, 4) not null default 0 check (valor_unitario >= 0), -- já com o rateio
  quantidade_recebida numeric(18, 4) not null default 0 check (quantidade_recebida >= 0),
  est_item_id uuid references public.est_itens (id) on delete set null,
  foreign key (empresa_id, oc_id) references public.sup_ordens_compra (empresa_id, id) on delete cascade
);
create index sup_oc_itens_oc on public.sup_oc_itens (oc_id, ordem);
create index sup_oc_itens_cot on public.sup_oc_itens (cotacao_item_id) where cotacao_item_id is not null;

-- itens das OCs que já existiam (no campo jsonb)
insert into public.sup_oc_itens (empresa_id, oc_id, cotacao_item_id, ordem, descricao, unidade, marca, quantidade, valor_unitario)
select oc.empresa_id, oc.id, nullif(x ->> 'item_id', '')::uuid, row_number() over (partition by oc.id),
       coalesce(nullif(x ->> 'descricao', ''), 'Item'), coalesce(x ->> 'unidade', ''), coalesce(x ->> 'marca', ''),
       greatest(coalesce((x ->> 'quantidade')::numeric, 0), 0.0001), coalesce((x ->> 'valor_unitario')::numeric, 0)
  from public.sup_ordens_compra oc cross join lateral jsonb_array_elements(oc.itens) x;

create table public.sup_recebimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  oc_id uuid not null,
  almoxarifado_id uuid not null,
  nota_fiscal text not null default '',
  foto_nf_path text,
  data date not null,
  observacao text not null default '',
  recebido_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, oc_id) references public.sup_ordens_compra (empresa_id, id) on delete cascade
);
create index sup_receb_oc on public.sup_recebimentos (oc_id, created_at);

create table public.sup_divergencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  recebimento_id uuid not null references public.sup_recebimentos (id) on delete cascade,
  oc_id uuid not null,
  oc_item_id uuid not null references public.sup_oc_itens (id) on delete cascade,
  tipo text not null check (tipo in ('falta', 'avaria', 'item_errado')),
  quantidade numeric(18, 4) not null default 0 check (quantidade >= 0),
  observacao text not null default '' check (length(observacao) <= 1000),
  resolvida boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, oc_id) references public.sup_ordens_compra (empresa_id, id) on delete cascade
);
create index sup_div_oc on public.sup_divergencias (oc_id) where not resolvida;

alter table public.est_movimentos add column oc_id uuid;
create index est_mov_oc on public.est_movimentos (oc_id) where oc_id is not null;

create or replace function public.est_inserir_movimento(
  p_almox public.est_almoxarifados, p_item uuid, p_tipo text, p_sinal smallint, p_qtd numeric,
  p_custo numeric, p_lote text, p_validade date, p_x jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.est_movimentos (
    empresa_id, almoxarifado_id, empreendimento_id, local_id, item_id, tipo, sinal, quantidade,
    custo_unitario, lote, validade, data, usuario_id, observacao, demanda_id, demanda_item_id,
    nota_fiscal, fornecedor, foto_nf_path, tarefa_id, codigo_sequencia, pavimento, local_obra_id,
    empreiteiro_id, retirado_por, assinatura_path, transferencia_id, inventario_id, requisicao_id,
    estorna_id, oc_id)
  values (
    p_almox.empresa_id, p_almox.id, p_almox.empreendimento_id, nullif(p_x ->> 'local_id', '')::uuid,
    p_item, p_tipo, p_sinal, p_qtd, round(coalesce(p_custo, 0), 4), coalesce(p_lote, ''), p_validade,
    coalesce(nullif(p_x ->> 'data', '')::date, public.sup_hoje()), auth.uid(),
    left(coalesce(p_x ->> 'observacao', ''), 1000),
    nullif(p_x ->> 'demanda_id', '')::uuid, nullif(p_x ->> 'demanda_item_id', '')::uuid,
    left(coalesce(p_x ->> 'nota_fiscal', ''), 60), left(coalesce(p_x ->> 'fornecedor', ''), 160),
    nullif(p_x ->> 'foto_nf_path', ''),
    nullif(p_x ->> 'tarefa_id', '')::uuid, coalesce(p_x ->> 'codigo_sequencia', ''),
    left(coalesce(p_x ->> 'pavimento', ''), 80), nullif(p_x ->> 'local_obra_id', '')::uuid,
    nullif(p_x ->> 'empreiteiro_id', '')::uuid, left(coalesce(p_x ->> 'retirado_por', ''), 120),
    nullif(p_x ->> 'assinatura_path', ''),
    nullif(p_x ->> 'transferencia_id', '')::uuid, nullif(p_x ->> 'inventario_id', '')::uuid,
    nullif(p_x ->> 'requisicao_id', '')::uuid, nullif(p_x ->> 'estorna_id', '')::uuid,
    nullif(p_x ->> 'oc_id', '')::uuid)
  returning id into v_id;
  return v_id;
end $$;

-- ───────────── situação da requisição pelas quantidades ─────────────

-- quantidade do item da requisição que foi pedida/recebida: as partes da cotação rateiam o item do
-- pedido pela quantidade de cada origem; o pedido avulso aponta o item direto
create function public.sup_req_quantidades(p_demanda uuid)
returns table (demanda_item_id uuid, quantidade numeric, cotada numeric, pedida numeric, recebida numeric)
language sql stable security definer set search_path = '' as $$
  with itens as (select id, quantidade from public.sup_demanda_itens where demanda_id = p_demanda),
  orig as (
    select o.item_id, o.demanda_item_id, o.quantidade,
           o.quantidade / nullif(sum(o.quantidade) over (partition by o.item_id), 0) as parte
      from public.sup_cotacao_item_origens o
      join public.sup_pedido_itens ci on ci.id = o.item_id
      join public.sup_pedidos c on c.id = ci.pedido_id
     where c.status <> 'cancelado'
       and o.item_id in (select o2.item_id from public.sup_cotacao_item_origens o2
                          where o2.demanda_item_id in (select id from itens))
  ),
  oc as (
    select coalesce(oi.demanda_item_id, orig.demanda_item_id) as demanda_item_id,
           oi.quantidade * coalesce(orig.parte, 1) as pedida,
           oi.quantidade_recebida * coalesce(orig.parte, 1) as recebida
      from public.sup_oc_itens oi
      join public.sup_ordens_compra o on o.id = oi.oc_id and o.status <> 'cancelado'
      left join orig on orig.item_id = oi.cotacao_item_id
     where oi.demanda_item_id in (select id from itens) or orig.demanda_item_id in (select id from itens)
  )
  select i.id, i.quantidade,
         coalesce((select sum(orig.quantidade) from orig where orig.demanda_item_id = i.id), 0),
         coalesce((select sum(oc.pedida) from oc where oc.demanda_item_id = i.id), 0),
         coalesce((select sum(oc.recebida) from oc where oc.demanda_item_id = i.id), 0)
    from itens i
$$;
revoke execute on function public.sup_req_quantidades(uuid) from public, anon;
grant execute on function public.sup_req_quantidades(uuid) to authenticated;

create function public.sup_req_atualizar(p_demanda uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_d public.sup_demandas;
  v_novo text;
  v_todos boolean;
  v_rec boolean;
  v_ped boolean;
  v_cot boolean;
begin
  select * into v_d from public.sup_demandas where id = p_demanda;
  if v_d.id is null or v_d.status in ('rascunho', 'aguardando_obra', 'recusada', 'cancelada') then
    return v_d.status;
  end if;
  select bool_and(recebida >= quantidade - 0.00005) and count(*) > 0, bool_or(recebida > 0),
         bool_or(pedida > 0), bool_or(cotada > 0)
    into v_todos, v_rec, v_ped, v_cot
    from public.sup_req_quantidades(p_demanda);
  v_novo := case
    when v_todos then 'entregue'
    when v_rec then 'entregue_parcial'
    when v_ped then 'em_pedido'
    when v_cot then 'em_cotacao'
    when v_d.status in ('em_cotacao', 'em_pedido', 'entregue_parcial', 'entregue') then 'recebida'
    else v_d.status end;
  -- o campo antigo de entregue acompanha
  update public.sup_demanda_itens di set quantidade_entregue = q.recebida
    from public.sup_req_quantidades(p_demanda) q
   where di.id = q.demanda_item_id and di.quantidade_entregue is distinct from q.recebida;
  if v_novo is distinct from v_d.status then
    perform set_config('checkobra.sup_fluxo', 'sim', true);
    update public.sup_demandas set status = v_novo where id = p_demanda;
    perform set_config('checkobra.sup_fluxo', '', true);
  end if;
  return v_novo;
end $$;
revoke execute on function public.sup_req_atualizar(uuid) from public, anon, authenticated;

-- partes da cotação mudaram (ou a cotação foi cancelada): recalcula as requisições
create function public.sup_cot_origens_depois() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.sup_req_atualizar(di.demanda_id)
     from public.sup_demanda_itens di
    where di.id = case when tg_op = 'DELETE' then old.demanda_item_id else new.demanda_item_id end;
  return null;
end $$;
create trigger sup_cot_origens_depois after insert or update or delete on public.sup_cotacao_item_origens
  for each row execute function public.sup_cot_origens_depois();
revoke execute on function public.sup_cot_origens_depois() from public, anon, authenticated;

create function public.sup_cotacao_cancelada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' then
    perform public.sup_req_atualizar(d.demanda_id)
       from (select distinct di.demanda_id from public.sup_cotacao_item_origens o
               join public.sup_pedido_itens i on i.id = o.item_id
               join public.sup_demanda_itens di on di.id = o.demanda_item_id
              where i.pedido_id = new.id) d;
  end if;
  return null;
end $$;
create trigger sup_cotacao_cancelada after update of status on public.sup_pedidos
  for each row execute function public.sup_cotacao_cancelada();
revoke execute on function public.sup_cotacao_cancelada() from public, anon, authenticated;

-- requisições que um pedido de compra atende
create function public.sup_oc_requisicoes(p_oc uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct di.demanda_id
    from public.sup_oc_itens oi
    left join public.sup_cotacao_item_origens o on o.item_id = oi.cotacao_item_id
    join public.sup_demanda_itens di on di.id = coalesce(oi.demanda_item_id, o.demanda_item_id)
   where oi.oc_id = p_oc
$$;
revoke execute on function public.sup_oc_requisicoes(uuid) from public, anon;
grant execute on function public.sup_oc_requisicoes(uuid) to authenticated;

-- ───────────── gerar pedidos de compra da cotação aprovada ─────────────

-- Um pedido por fornecedor × obra com os itens de material ganhos (valor unitário com o rateio
-- vindo da tela em p_unitarios); entrega prevista = hoje + prazo da proposta; requisições atendidas
-- vão para "em pedido". Mão de obra vira contrato do empreiteiro (como antes). A cotação fica
-- "pedido gerado" (status emitido).
create function public.sup_gerar_pedidos(p_cotacao uuid, p_unitarios jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.sup_pedidos;
  v_e public.sup_equalizacoes;
  v_g record;
  v_i record;
  v_pp public.sup_propostas;
  v_num integer;
  v_oc uuid;
  v_ocs jsonb := '[]';
  v_cts jsonb := '[]';
  v_orc uuid;
  v_ct uuid;
  v_ctnum text;
  v_forn public.fornecedores;
  v_total numeric;
  v_endereco text;
  v_req uuid;
begin
  if not public.posso_gravar_modulo('suprimentos_pedidos') then
    raise exception 'Módulo de pedidos de compra indisponível' using errcode = '42501';
  end if;
  select * into v_p from public.sup_pedidos where id = p_cotacao and empresa_id = public.minha_empresa_id() for update;
  if v_p.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos ou admin geram o pedido de compra' using errcode = '42501';
  end if;
  if v_p.status <> 'aprovado' then
    raise exception 'A cotação precisa estar aprovada' using errcode = '22023';
  end if;
  select * into v_e from public.sup_equalizacoes where pedido_id = p_cotacao and status = 'aprovada';

  for v_g in
    select (v.value)::uuid as proposta_id, i.empreendimento_id
      from public.sup_pedido_itens i join jsonb_each_text(v_e.vencedores) v on v.key::uuid = i.id
     where i.pedido_id = p_cotacao and i.tipo_linha = 'material'
     group by 1, 2
  loop
    select * into v_pp from public.sup_propostas where id = v_g.proposta_id;
    select coalesce(max(numero), 0) + 1 into v_num from public.sup_ordens_compra where empresa_id = v_p.empresa_id;
    select trim(both ' ' from concat_ws(', ', nullif(e.endereco, ''), nullif(e.cidade, ''))) into v_endereco
      from public.empreendimentos e where e.id = v_g.empreendimento_id;
    insert into public.sup_ordens_compra (empresa_id, numero, pedido_id, proposta_id, fornecedor_id, empreendimento_id,
      valor_total, data_entrega_prevista, local_entrega, condicao_pagamento, frete_tipo, frete_valor, comprador_id)
    values (v_p.empresa_id, v_num, p_cotacao, v_pp.id, v_pp.fornecedor_id, v_g.empreendimento_id, 0,
            case when v_pp.prazo_dias is not null then public.sup_hoje() + v_pp.prazo_dias end,
            coalesce(v_endereco, ''), v_pp.condicao_pagamento, v_pp.frete_tipo,
            case when v_pp.frete_tipo = 'FOB' then v_pp.frete_valor else 0 end, coalesce(v_p.comprador_id, auth.uid()))
    returning id into v_oc;
    insert into public.sup_oc_itens (empresa_id, oc_id, cotacao_item_id, ordem, descricao, unidade, marca, quantidade, valor_unitario)
    select v_p.empresa_id, v_oc, i.id, i.ordem, i.descricao, i.unidade, coalesce(pr.marca, ''),
           coalesce(pr.quantidade, i.quantidade),
           round(coalesce((p_unitarios ->> i.id::text)::numeric, pr.valor_unitario), 4)
      from public.sup_pedido_itens i
      join public.sup_proposta_precos pr on pr.item_id = i.id and pr.proposta_id = v_g.proposta_id
     where i.pedido_id = p_cotacao and i.tipo_linha = 'material' and i.empreendimento_id = v_g.empreendimento_id
       and v_e.vencedores ->> i.id::text = v_g.proposta_id::text;
    select coalesce(sum(round(quantidade * valor_unitario, 2)), 0) into v_total from public.sup_oc_itens where oc_id = v_oc;
    update public.sup_ordens_compra set valor_total = v_total,
           itens = (select coalesce(jsonb_agg(jsonb_build_object('item_id', cotacao_item_id, 'descricao', descricao,
                      'unidade', unidade, 'quantidade', quantidade, 'marca', marca, 'valor_unitario', valor_unitario,
                      'total', round(quantidade * valor_unitario, 2)) order by ordem), '[]')
                      from public.sup_oc_itens where oc_id = v_oc)
     where id = v_oc;
    v_ocs := v_ocs || jsonb_build_object('id', v_oc, 'numero', v_num);
    -- requisições atendidas: fornecedor, valor e número do pedido (o status vem das quantidades)
    for v_req in select * from public.sup_oc_requisicoes(v_oc) loop
      perform set_config('checkobra.sup_fluxo', 'sim', true);
      update public.sup_demandas d
         set fornecedor = (select coalesce(nullif(f.nome_fantasia, ''), f.razao_social) from public.fornecedores f where f.id = v_pp.fornecedor_id),
             valor_comprado = coalesce(d.valor_comprado, 0) + v_total,
             numero_pedido = trim(both ' ' from concat_ws(' ', nullif(d.numero_pedido, ''), 'OC-' || lpad(v_num::text, 4, '0'))),
             data_pedido = coalesce(d.data_pedido, public.sup_hoje()),
             data_prevista_entrega = coalesce(d.data_prevista_entrega,
               case when v_pp.prazo_dias is not null then public.sup_hoje() + v_pp.prazo_dias end)
       where d.id = v_req;
      perform set_config('checkobra.sup_fluxo', '', true);
      perform public.sup_req_atualizar(v_req);
    end loop;
    perform public.sup_hist(p_cotacao, 'Pedido de compra gerado', format('OC-%s · R$ %s', lpad(v_num::text, 4, '0'), v_total));
  end loop;

  -- mão de obra → contrato por proposta × obra
  for v_g in
    select (v.value)::uuid as proposta_id, i.empreendimento_id
      from public.sup_pedido_itens i join jsonb_each_text(v_e.vencedores) v on v.key::uuid = i.id
     where i.pedido_id = p_cotacao and i.tipo_linha = 'mao_de_obra'
     group by 1, 2
  loop
    select o.id into v_orc from public.orcamentos o
     where o.empreendimento_id = v_g.empreendimento_id and o.status = 'aprovado' and not o.substituido
     order by o.aprovado_em desc nulls last limit 1;
    if v_orc is null then
      raise exception 'A obra não tem orçamento aprovado (vigente) para o contrato de mão de obra' using errcode = '23514';
    end if;
    for v_i in
      select i.descricao from public.sup_pedido_itens i
       where i.pedido_id = p_cotacao and i.tipo_linha = 'mao_de_obra' and i.empreendimento_id = v_g.empreendimento_id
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
      into v_ctnum from public.contratos c where c.empreendimento_id = v_g.empreendimento_id;
    insert into public.contratos (empresa_id, empreendimento_id, empreiteiro_id, orcamento_id, numero, objeto,
                                  observacoes, sup_pedido_id)
    values (v_p.empresa_id, v_g.empreendimento_id, v_forn.empreiteiro_id, v_orc, v_ctnum,
            left(v_p.titulo, 300), format('Gerado pela cotação PC-%s (equalização aprovada).', lpad(v_p.numero::text, 4, '0')),
            p_cotacao)
    returning id into v_ct;
    insert into public.contrato_itens (empresa_id, contrato_id, orcamento_item_id, quantidade, preco_unitario)
    select v_p.empresa_id, v_ct, i.orcamento_item_id, sum(coalesce(pr.quantidade, i.quantidade)),
           round(sum(coalesce(pr.quantidade, i.quantidade) * coalesce((p_unitarios ->> i.id::text)::numeric, pr.valor_unitario))
                 / sum(coalesce(pr.quantidade, i.quantidade)), 2)
      from public.sup_pedido_itens i
      join public.sup_proposta_precos pr on pr.item_id = i.id and pr.proposta_id = v_g.proposta_id
     where i.pedido_id = p_cotacao and i.tipo_linha = 'mao_de_obra' and i.empreendimento_id = v_g.empreendimento_id
       and v_e.vencedores ->> i.id::text = v_g.proposta_id::text
     group by i.orcamento_item_id;
    v_cts := v_cts || jsonb_build_object('id', v_ct, 'numero', v_ctnum, 'empreendimento_id', v_g.empreendimento_id);
    perform public.sup_hist(p_cotacao, 'Contrato gerado', v_ctnum);
  end loop;

  perform set_config('checkobra.sup_fluxo', 'sim', true);
  update public.sup_pedidos set status = 'emitido' where id = p_cotacao;
  perform set_config('checkobra.sup_fluxo', '', true);
  return jsonb_build_object('ordens', v_ocs, 'contratos', v_cts);
end $$;
revoke execute on function public.sup_gerar_pedidos(uuid, jsonb) from public, anon;
grant execute on function public.sup_gerar_pedidos(uuid, jsonb) to authenticated;
drop function public.sup_emitir(uuid, jsonb);

-- Pedido avulso (emergência): abaixo do limite configurado, com justificativa. p: {fornecedor_id,
-- empreendimento_id, justificativa, data_entrega_prevista, condicao_pagamento, frete_tipo, frete_valor,
-- observacoes, itens: [{descricao, unidade, quantidade, valor_unitario, demanda_item_id?}]}
create function public.sup_pedido_avulso(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
  v_lim numeric;
  v_total numeric;
  v_num integer;
  v_oc uuid;
  v_req uuid;
  v_emp uuid := nullif(p ->> 'empreendimento_id', '')::uuid;
begin
  if not public.posso_gravar_modulo('suprimentos_pedidos') then
    raise exception 'Módulo de pedidos de compra indisponível' using errcode = '42501';
  end if;
  if not public.sup_gestor() then
    raise exception 'Só suprimentos ou admin emitem pedidos' using errcode = '42501';
  end if;
  if length(trim(coalesce(p ->> 'justificativa', ''))) < 10 then
    raise exception 'Pedido avulso precisa de justificativa (emergência)' using errcode = '23514';
  end if;
  if not exists (select 1 from public.empreendimentos where id = v_emp and empresa_id = v_empresa) then
    raise exception 'Escolha a obra' using errcode = '22023';
  end if;
  select coalesce(sum((x ->> 'quantidade')::numeric * (x ->> 'valor_unitario')::numeric), 0) into v_total
    from jsonb_array_elements(coalesce(p -> 'itens', '[]')) x;
  v_total := v_total + coalesce(nullif(p ->> 'frete_valor', '')::numeric, 0);
  select limite_pedido_avulso into v_lim from public.sup_config where empresa_id = v_empresa;
  if v_total <= 0 then
    raise exception 'Inclua os itens com quantidade e valor' using errcode = '23514';
  end if;
  if v_total > coalesce(v_lim, 2000) then
    raise exception 'Pedido avulso acima do limite (R$ %): faça uma cotação', coalesce(v_lim, 2000) using errcode = '23514';
  end if;
  select coalesce(max(numero), 0) + 1 into v_num from public.sup_ordens_compra where empresa_id = v_empresa;
  insert into public.sup_ordens_compra (empresa_id, numero, fornecedor_id, empreendimento_id, valor_total, avulso,
    justificativa_avulso, data_entrega_prevista, local_entrega, condicao_pagamento, frete_tipo, frete_valor, observacoes, comprador_id)
  values (v_empresa, v_num, (p ->> 'fornecedor_id')::uuid, v_emp, round(v_total, 2), true, trim(p ->> 'justificativa'),
          nullif(p ->> 'data_entrega_prevista', '')::date, coalesce(p ->> 'local_entrega', ''), coalesce(p ->> 'condicao_pagamento', ''),
          case when p ->> 'frete_tipo' = 'FOB' then 'FOB' else 'CIF' end, coalesce(nullif(p ->> 'frete_valor', '')::numeric, 0),
          coalesce(p ->> 'observacoes', ''), auth.uid())
  returning id into v_oc;
  insert into public.sup_oc_itens (empresa_id, oc_id, demanda_item_id, ordem, descricao, unidade, quantidade, valor_unitario)
  select v_empresa, v_oc, nullif(x ->> 'demanda_item_id', '')::uuid, ord, x ->> 'descricao', coalesce(x ->> 'unidade', ''),
         (x ->> 'quantidade')::numeric, (x ->> 'valor_unitario')::numeric
    from jsonb_array_elements(p -> 'itens') with ordinality as t (x, ord);
  update public.sup_ordens_compra set itens = (select coalesce(jsonb_agg(jsonb_build_object('descricao', descricao,
           'unidade', unidade, 'quantidade', quantidade, 'valor_unitario', valor_unitario,
           'total', round(quantidade * valor_unitario, 2)) order by ordem), '[]') from public.sup_oc_itens where oc_id = v_oc)
   where id = v_oc;
  for v_req in select * from public.sup_oc_requisicoes(v_oc) loop
    perform public.sup_req_atualizar(v_req);
  end loop;
  return jsonb_build_object('id', v_oc, 'numero', v_num);
end $$;
revoke execute on function public.sup_pedido_avulso(jsonb) from public, anon;
grant execute on function public.sup_pedido_avulso(jsonb) to authenticated;

-- situação do pedido pelo comprador (entregue parcial/entregue vêm do recebimento)
create function public.sup_pedido_status(p_oc uuid, p_status text, p_motivo text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_o public.sup_ordens_compra;
  v_req uuid;
begin
  select * into v_o from public.sup_ordens_compra where id = p_oc and empresa_id = public.minha_empresa_id() for update;
  if v_o.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos muda o pedido' using errcode = '42501';
  end if;
  if v_o.status in ('entregue', 'cancelado') then
    raise exception 'Pedido entregue ou cancelado não muda' using errcode = '22023';
  end if;
  if p_status not in ('enviado', 'confirmado', 'em_transito', 'cancelado') then
    raise exception 'Situação inválida' using errcode = '22023';
  end if;
  if p_status = 'cancelado' then
    if exists (select 1 from public.sup_oc_itens where oc_id = p_oc and quantidade_recebida > 0) then
      raise exception 'Pedido com recebimento não é cancelado' using errcode = '22023';
    end if;
    if length(trim(coalesce(p_motivo, ''))) = 0 then
      raise exception 'Diga o motivo do cancelamento' using errcode = '22023';
    end if;
  end if;
  update public.sup_ordens_compra
     set status = p_status,
         enviado_em = case when p_status = 'enviado' then coalesce(enviado_em, now()) else enviado_em end,
         confirmado_em = case when p_status = 'confirmado' then coalesce(confirmado_em, now()) else confirmado_em end,
         motivo_cancelamento = case when p_status = 'cancelado' then trim(p_motivo) else motivo_cancelamento end
   where id = p_oc;
  if p_status = 'cancelado' then
    for v_req in select * from public.sup_oc_requisicoes(p_oc) loop
      perform public.sup_req_atualizar(v_req);
    end loop;
  end if;
end $$;
revoke execute on function public.sup_pedido_status(uuid, text, text) from public, anon;
grant execute on function public.sup_pedido_status(uuid, text, text) to authenticated;

-- ───────────── recebimento no estoque ─────────────

-- p_itens: [{oc_item_id, quantidade, item_id (item do estoque), lote?, validade?, divergencia?
-- ('falta'|'avaria'|'item_errado'), quantidade_divergencia?, observacao?}]. Entradas pelo custo do
-- pedido; pedido parcial continua aberto. Devolve {recebimento, divergencias, status, requisicoes}.
create function public.est_receber_pedido(
  p_oc uuid, p_almox uuid, p_itens jsonb, p_nota_fiscal text default '', p_foto_nf_path text default null,
  p_data date default null, p_observacao text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_o public.sup_ordens_compra;
  v_a public.est_almoxarifados;
  v_x jsonb;
  v_it public.sup_oc_itens;
  v_rec uuid;
  v_qtd numeric;
  v_div integer := 0;
  v_status text;
  v_req uuid;
  v_reqs jsonb := '[]';
  v_forn text;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_o from public.sup_ordens_compra where id = p_oc and empresa_id = public.minha_empresa_id() for update;
  select * into v_a from public.est_almoxarifados where id = p_almox and empresa_id = public.minha_empresa_id();
  if v_o.id is null or v_a.id is null then
    raise exception 'Pedido ou almoxarifado não encontrado' using errcode = 'P0002';
  end if;
  if not public.est_pode_gerir(p_almox) then
    raise exception 'Sem permissão para receber neste almoxarifado' using errcode = '42501';
  end if;
  if v_a.empreendimento_id is not null and v_a.empreendimento_id <> v_o.empreendimento_id then
    raise exception 'O almoxarifado é de outra obra' using errcode = '22023';
  end if;
  if v_o.status in ('cancelado', 'entregue') then
    raise exception 'Pedido cancelado ou já entregue' using errcode = '22023';
  end if;
  select coalesce(nullif(f.nome_fantasia, ''), f.razao_social) into v_forn from public.fornecedores f where f.id = v_o.fornecedor_id;
  insert into public.sup_recebimentos (empresa_id, oc_id, almoxarifado_id, nota_fiscal, foto_nf_path, data, observacao)
  values (v_o.empresa_id, p_oc, p_almox, left(coalesce(p_nota_fiscal, ''), 60), p_foto_nf_path,
          coalesce(p_data, public.sup_hoje()), left(coalesce(p_observacao, ''), 1000))
  returning id into v_rec;
  for v_x in select * from jsonb_array_elements(coalesce(p_itens, '[]')) loop
    select * into v_it from public.sup_oc_itens where id = (v_x ->> 'oc_item_id')::uuid and oc_id = p_oc for update;
    if v_it.id is null then
      raise exception 'Item não é deste pedido' using errcode = '22023';
    end if;
    v_qtd := coalesce(nullif(v_x ->> 'quantidade', '')::numeric, 0);
    if v_qtd < 0 then
      raise exception 'Quantidade inválida' using errcode = '22023';
    end if;
    if v_qtd > 0 then
      if nullif(v_x ->> 'item_id', '') is null then
        raise exception 'Escolha o item do estoque de "%"', v_it.descricao using errcode = '22023';
      end if;
      perform public.est_aplicar(p_almox, (v_x ->> 'item_id')::uuid, 'entrada', v_qtd, v_it.valor_unitario,
                                 v_x ->> 'lote', nullif(v_x ->> 'validade', '')::date,
                                 jsonb_build_object('oc_id', p_oc, 'nota_fiscal', p_nota_fiscal, 'fornecedor', v_forn,
                                                    'foto_nf_path', p_foto_nf_path, 'data', p_data,
                                                    'observacao', format('Recebimento OC-%s', lpad(v_o.numero::text, 4, '0'))),
                                 false);
      update public.sup_oc_itens set quantidade_recebida = quantidade_recebida + v_qtd,
             est_item_id = coalesce(est_item_id, (v_x ->> 'item_id')::uuid)
       where id = v_it.id;
    end if;
    if nullif(v_x ->> 'divergencia', '') is not null then
      insert into public.sup_divergencias (empresa_id, recebimento_id, oc_id, oc_item_id, tipo, quantidade, observacao)
      values (v_o.empresa_id, v_rec, p_oc, v_it.id, v_x ->> 'divergencia',
              greatest(coalesce(nullif(v_x ->> 'quantidade_divergencia', '')::numeric, 0), 0),
              left(coalesce(v_x ->> 'observacao', ''), 1000));
      v_div := v_div + 1;
    end if;
  end loop;
  v_status := case when not exists (select 1 from public.sup_oc_itens where oc_id = p_oc and quantidade_recebida < quantidade - 0.00005)
                   then 'entregue'
                   when exists (select 1 from public.sup_oc_itens where oc_id = p_oc and quantidade_recebida > 0)
                   then 'entregue_parcial' else v_o.status end;
  update public.sup_ordens_compra set status = v_status where id = p_oc;
  for v_req in select * from public.sup_oc_requisicoes(p_oc) loop
    perform public.sup_req_atualizar(v_req);
    perform set_config('checkobra.sup_fluxo', 'sim', true);
    update public.sup_demandas set data_entrega_real = coalesce(data_entrega_real, coalesce(p_data, public.sup_hoje()))
     where id = v_req and status in ('entregue_parcial', 'entregue');
    perform set_config('checkobra.sup_fluxo', '', true);
    v_reqs := v_reqs || to_jsonb(v_req);
  end loop;
  if v_o.pedido_id is not null then
    perform public.sup_hist(v_o.pedido_id, 'Recebimento no estoque',
      format('OC-%s: %s%s', lpad(v_o.numero::text, 4, '0'), replace(v_status, '_', ' '),
             case when v_div > 0 then format(' · %s divergência(s)', v_div) else '' end));
  end if;
  return jsonb_build_object('recebimento', v_rec, 'divergencias', v_div, 'status', v_status, 'requisicoes', v_reqs);
end $$;
revoke execute on function public.est_receber_pedido(uuid, uuid, jsonb, text, text, date, text) from public, anon;
grant execute on function public.est_receber_pedido(uuid, uuid, jsonb, text, text, date, text) to authenticated;

-- ───────────── estoque abaixo do mínimo gera requisição (já criava a demanda: agora "enviada") ─────────────
-- (a demanda automática do estoque nasce com status padrão "enviada" e origem "estoque")
create function public.sup_demandas_origem_estoque() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.titulo like 'Reposição de estoque:%' and new.origem = 'manual' then
    new.origem := 'estoque';
  end if;
  return new;
end $$;
create trigger sup_demandas_origem_estoque before insert on public.sup_demandas
  for each row execute function public.sup_demandas_origem_estoque();
revoke execute on function public.sup_demandas_origem_estoque() from public, anon, authenticated;

-- ───────────── acesso: obra vê cotações e pedidos dela (sem preços de outras obras) ─────────────

create or replace function public.sup_pode_ver_pedido(p_pedido uuid, p_precos boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sup_pedidos p
     where p.id = p_pedido and p.empresa_id = public.minha_empresa_id()
       and (public.sup_gestor()
            or (public.tem_papel('engenheiro', 'almoxarife')
                and exists (select 1 from public.sup_pedido_itens i
                             where i.pedido_id = p.id and public.pode_ver_empreendimento(i.empreendimento_id)))
            or (not p_precos
                and exists (select 1 from public.sup_pedido_requisicoes r join public.sup_demandas d on d.id = r.demanda_id
                             where r.pedido_id = p.id and d.solicitante_id = auth.uid())))
  )
$$;

-- item da cotação: quem compra vê tudo; a obra só os itens dela
create function public.sup_pode_ver_item_cotacao(p_item uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sup_pedido_itens i
                  where i.id = p_item and i.empresa_id = public.minha_empresa_id()
                    and (public.sup_gestor() or public.pode_ver_empreendimento(i.empreendimento_id))
                    and public.sup_pode_ver_pedido(i.pedido_id, true))
$$;

drop policy sup_pedido_itens_ver on public.sup_pedido_itens;
create policy sup_pedido_itens_ver on public.sup_pedido_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_pedido(pedido_id, true)
         and ((select public.sup_gestor()) or public.pode_ver_empreendimento(empreendimento_id)));
drop policy sup_precos_ver on public.sup_proposta_precos;
create policy sup_precos_ver on public.sup_proposta_precos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_proposta(proposta_id, false)
         and public.sup_pode_ver_item_cotacao(item_id));

create function public.sup_pode_ver_oc(p_oc uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sup_ordens_compra o
                  where o.id = p_oc and o.empresa_id = public.minha_empresa_id()
                    and (public.sup_gestor()
                         or (public.tem_papel('engenheiro', 'almoxarife') and public.pode_ver_empreendimento(o.empreendimento_id))
                         or exists (select 1 from public.sup_oc_requisicoes(o.id) r join public.sup_demandas d on d.id = r
                                     where d.solicitante_id = auth.uid())))
$$;
drop policy sup_oc_ver on public.sup_ordens_compra;
create policy sup_oc_ver on public.sup_ordens_compra for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_oc(id));

revoke all on public.sup_cotacao_item_origens, public.sup_oc_itens, public.sup_recebimentos, public.sup_divergencias
  from anon, authenticated;
grant select, insert, update, delete on public.sup_cotacao_item_origens to authenticated;
grant select on public.sup_oc_itens, public.sup_recebimentos, public.sup_divergencias to authenticated;
grant update (resolvida) on public.sup_divergencias to authenticated;
grant all on public.sup_cotacao_item_origens, public.sup_oc_itens, public.sup_recebimentos, public.sup_divergencias
  to service_role;
alter table public.sup_cotacao_item_origens enable row level security;
alter table public.sup_oc_itens enable row level security;
alter table public.sup_recebimentos enable row level security;
alter table public.sup_divergencias enable row level security;

create policy sup_cot_origens_ver on public.sup_cotacao_item_origens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_item_cotacao(item_id));
create policy sup_cot_origens_gravar on public.sup_cotacao_item_origens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and public.sup_pedido_editavel((select i.pedido_id from public.sup_pedido_itens i where i.id = item_id)))
  with check (empresa_id = (select public.minha_empresa_id())
              and public.sup_pedido_editavel((select i.pedido_id from public.sup_pedido_itens i where i.id = item_id)));
create policy sup_oc_itens_ver on public.sup_oc_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_oc(oc_id));
create policy sup_receb_ver on public.sup_recebimentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_oc(oc_id));
create policy sup_div_ver on public.sup_divergencias for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sup_pode_ver_oc(oc_id));
create policy sup_div_resolver on public.sup_divergencias for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sup_gestor()));

-- módulo nas tabelas novas e nas da cotação (de novo, com o nome novo)
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('fornecedores', 'suprimentos_cotacoes'), ('sup_pedidos', 'suprimentos_cotacoes'),
      ('sup_pedido_requisicoes', 'suprimentos_cotacoes'), ('sup_pedido_itens', 'suprimentos_cotacoes'),
      ('sup_propostas', 'suprimentos_cotacoes'), ('sup_proposta_precos', 'suprimentos_cotacoes'),
      ('sup_proposta_ajustes', 'suprimentos_cotacoes'), ('sup_equalizacoes', 'suprimentos_cotacoes'),
      ('sup_cotacao_links', 'suprimentos_cotacoes'), ('sup_pedido_historico', 'suprimentos_cotacoes'),
      ('sup_cotacao_item_origens', 'suprimentos_cotacoes'),
      ('sup_ordens_compra', 'suprimentos_pedidos'), ('sup_oc_itens', 'suprimentos_pedidos'),
      ('sup_recebimentos', 'suprimentos_pedidos'), ('sup_divergencias', 'suprimentos_pedidos')
    ) as t (tabela, modulo)
  loop
    execute format('drop policy if exists plat_ler on public.%I', r.tabela);
    execute format('drop policy if exists plat_inserir on public.%I', r.tabela);
    execute format('drop policy if exists plat_alterar on public.%I', r.tabela);
    execute format('drop policy if exists plat_apagar on public.%I', r.tabela);
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', r.tabela, r.modulo);
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', r.tabela, r.modulo);
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', r.tabela, r.modulo, r.modulo);
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', r.tabela, r.modulo);
  end loop;
end $$;

-- ───────────── migração das demandas antigas ─────────────


-- com fornecedor ou OC: cotação (já emitida), proposta do fornecedor e pedido de compra com os itens
do $$
declare
  v_d record;
  v_f uuid;
  v_c uuid;
  v_pp uuid;
  v_oc uuid;
  v_num integer;
  v_cnum integer;
  v_qtd numeric;
  v_unit numeric;
begin
  perform set_config('checkobra.migrando', 'sim', true);
  perform set_config('checkobra.sup_fluxo', 'sim', true);
  for v_d in
    select d.*, l.etapa from public.sup_demandas d join public.sup_listas l on l.id = d.lista_id
     where (trim(d.fornecedor) <> '' or trim(d.numero_pedido) <> '')
       and l.etapa in ('pedido', 'transito', 'entregue')
       and exists (select 1 from public.sup_demanda_itens di where di.demanda_id = d.id)
     order by d.empresa_id, d.numero
  loop
    select id into v_f from public.fornecedores
     where empresa_id = v_d.empresa_id and lower(razao_social) = lower(coalesce(nullif(trim(v_d.fornecedor), ''), 'Fornecedor não informado'))
     limit 1;
    if v_f is null then
      insert into public.fornecedores (empresa_id, razao_social, observacoes)
      values (v_d.empresa_id, coalesce(nullif(trim(v_d.fornecedor), ''), 'Fornecedor não informado'), 'Criado na migração das demandas antigas')
      returning id into v_f;
    end if;
    select coalesce(max(numero), 0) + 1 into v_cnum from public.sup_pedidos where empresa_id = v_d.empresa_id;
    insert into public.sup_pedidos (empresa_id, numero, titulo, status, observacoes, criado_por, comprador_id)
    values (v_d.empresa_id, v_cnum, left(v_d.titulo, 200), 'rascunho',
            format('Migrada da demanda SUP-%s (antes do fluxo de cotação).', lpad(v_d.numero::text, 4, '0')),
            v_d.solicitante_id, v_d.responsavel_id)
    returning id into v_c;
    insert into public.sup_pedido_requisicoes (empresa_id, pedido_id, demanda_id) values (v_d.empresa_id, v_c, v_d.id);
    insert into public.sup_pedido_itens (empresa_id, pedido_id, ordem, empreendimento_id, tipo_linha, descricao, unidade,
                                         quantidade, especificacao, insumo_codigo, origens, data_necessaria)
    select v_d.empresa_id, v_c, di.ordem, v_d.empreendimento_id, di.tipo_linha, di.descricao, di.unidade, di.quantidade,
           di.especificacao, di.insumo_codigo, array[di.id], v_d.data_necessaria
      from public.sup_demanda_itens di where di.demanda_id = v_d.id;
    insert into public.sup_propostas (empresa_id, pedido_id, fornecedor_id, status, recebida_em, observacoes)
    values (v_d.empresa_id, v_c, v_f, 'recebida', now(), 'Migrada da demanda antiga')
    returning id into v_pp;
    select sum(quantidade) into v_qtd from public.sup_pedido_itens where pedido_id = v_c;
    v_unit := case when v_d.valor_comprado is not null and v_qtd > 0 then round(v_d.valor_comprado / v_qtd, 4) else 0 end;
    insert into public.sup_proposta_precos (empresa_id, proposta_id, item_id, valor_unitario)
    select v_d.empresa_id, v_pp, i.id, v_unit from public.sup_pedido_itens i where i.pedido_id = v_c;
    insert into public.sup_equalizacoes (empresa_id, pedido_id, criterio, vencedores, valor_total, nivel_aprovacao, status,
                                         justificativa, aprovado_em)
    select v_d.empresa_id, v_c, 'global', jsonb_object_agg(i.id, v_pp), coalesce(v_d.valor_comprado, 0), 'comprador', 'aprovada',
           'Compra feita antes do fluxo de cotação (migração).', now()
      from public.sup_pedido_itens i where i.pedido_id = v_c;
    select coalesce(max(numero), 0) + 1 into v_num from public.sup_ordens_compra where empresa_id = v_d.empresa_id;
    insert into public.sup_ordens_compra (empresa_id, numero, pedido_id, proposta_id, fornecedor_id, empreendimento_id, valor_total,
      status, data_entrega_prevista, observacoes, comprador_id)
    values (v_d.empresa_id, v_num, v_c, v_pp, v_f, v_d.empreendimento_id, coalesce(v_d.valor_comprado, 0),
            case v_d.etapa when 'entregue' then 'entregue' when 'transito' then 'em_transito' else 'enviado' end,
            v_d.data_prevista_entrega,
            trim(both ' ' from concat_ws(' ', 'Migrado da demanda antiga.', nullif('Nº informado: ' || nullif(trim(v_d.numero_pedido), ''), ''))),
            v_d.responsavel_id)
    returning id into v_oc;
    insert into public.sup_oc_itens (empresa_id, oc_id, cotacao_item_id, ordem, descricao, unidade, quantidade, valor_unitario, quantidade_recebida)
    select v_d.empresa_id, v_oc, i.id, i.ordem, i.descricao, i.unidade, i.quantidade, v_unit,
           case when v_d.etapa = 'entregue' then i.quantidade
                else least(i.quantidade, coalesce((select di.quantidade_entregue from public.sup_demanda_itens di where di.id = i.origens[1]), 0)) end
      from public.sup_pedido_itens i where i.pedido_id = v_c;
    -- as partes da requisição por último (o gatilho recalcula a situação com o que já chegou)
    insert into public.sup_cotacao_item_origens (empresa_id, item_id, demanda_item_id, quantidade)
    select v_d.empresa_id, i.id, i.origens[1], i.quantidade from public.sup_pedido_itens i where i.pedido_id = v_c;
    perform set_config('checkobra.sup_fluxo', 'sim', true);
    update public.sup_pedidos set status = 'emitido' where id = v_c;
    update public.sup_demandas set origem = 'migracao', status = 'em_pedido' where id = v_d.id;
    perform public.sup_req_atualizar(v_d.id);
    perform set_config('checkobra.sup_fluxo', 'sim', true);
  end loop;
  -- as outras: situação pela lista em que estavam (a lista não muda)
  update public.sup_demandas d
     set status = case l.etapa
         when 'cotacao' then 'em_cotacao' when 'aprovacao' then 'em_cotacao'
         when 'pedido' then 'em_pedido' when 'transito' then 'em_pedido'
         when 'entregue' then 'entregue' when 'cancelada' then 'cancelada'
         else 'recebida' end,
         origem = 'migracao'
    from public.sup_listas l
   where l.id = d.lista_id and d.origem <> 'migracao';
  perform set_config('checkobra.migrando', '', true);
  perform set_config('checkobra.sup_fluxo', '', true);
end $$;
