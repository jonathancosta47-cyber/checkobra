-- Estoque (submódulo de Gestão de Suprimentos): almoxarifados por obra (+ um Central da empresa),
-- itens, livro razão de movimentos, saldos com custo médio e lotes (FEFO), transferências,
-- inventários, requisições e reposição automática.
--  • est_movimentos é um livro razão: ninguém edita nem apaga; correção = movimento de estorno.
--  • est_saldos e est_lotes são mantidos SÓ pelas funções abaixo (o front não tem permissão de gravar).
--  • Toda movimentação passa por est_aplicar(), que trava a linha do saldo (for update): duas saídas
--    ao mesmo tempo esperam uma pela outra e a segunda vê o saldo já baixado.
--  • Permissões: almoxarife, engenheiro e admin movimentam o estoque da obra; suprimentos vê todas as
--    obras e transfere; os demais só consultam e fazem requisições; aprovar inventário: engenheiro/admin.
--  • sup_demanda_itens.est_item_id liga o item da demanda ao item do estoque (recebimento e reposição).
--  • Bucket privado "estoque": <empresa>/<empreendimento ou "central">/<arquivo> (NF, assinatura).

-- ───────────── configuração e almoxarifados ─────────────

create table public.est_config (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  permite_saldo_negativo boolean not null default false,
  reposicao text not null default 'sugerir' check (reposicao in ('desligada', 'sugerir', 'automatica')),
  exige_aprovacao_requisicao boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (empreendimento_id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create trigger est_config_updated before update on public.est_config
  for each row execute function public.tocar_updated_at();

create table public.est_almoxarifados (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid, -- null = Central da empresa
  nome text not null check (length(trim(nome)) between 1 and 80),
  responsavel_id uuid references public.perfis (id) on delete set null,
  padrao boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create unique index est_almox_padrao on public.est_almoxarifados (empreendimento_id) where padrao;
create unique index est_almox_central on public.est_almoxarifados (empresa_id) where empreendimento_id is null;

-- ver: central = qualquer pessoa da empresa; obra = quem vê o empreendimento ou suprimentos/admin
create function public.est_pode_ver_almox(p_almox uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.est_almoxarifados a
     where a.id = p_almox and a.empresa_id = public.minha_empresa_id()
       and (a.empreendimento_id is null or public.pode_ver_demandas_de(a.empreendimento_id))
  )
$$;

-- movimentar: obra = almoxarife/engenheiro/admin que vê a obra; central = esses e suprimentos
create function public.est_pode_movimentar(p_almox uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.est_almoxarifados a
     where a.id = p_almox and a.empresa_id = public.minha_empresa_id() and a.ativo
       and case when a.empreendimento_id is null
                then public.tem_papel('admin_empresa', 'engenheiro', 'almoxarife', 'suprimentos')
                else public.tem_papel('admin_empresa', 'engenheiro', 'almoxarife')
                     and public.pode_ver_empreendimento(a.empreendimento_id) end
  )
$$;

-- cadastros do almoxarifado (locais, parâmetros) e transferências: quem movimenta ou suprimentos
create function public.est_pode_gerir(p_almox uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_pode_movimentar(p_almox)
      or (public.sup_gestor() and public.est_pode_ver_almox(p_almox))
$$;

create table public.est_locais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 120), -- "Container 1 › Prateleira B"
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade
);
create index est_locais_almox on public.est_locais (almoxarifado_id);

-- ───────────── itens ─────────────

create table public.est_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  insumo_id uuid references public.insumos_empresa (id) on delete set null,
  codigo text not null default '' check (length(codigo) <= 40),
  nome text not null check (length(trim(nome)) between 1 and 200),
  unidade text not null default '' check (length(unidade) <= 20),
  categoria text not null default '' check (length(categoria) <= 80), -- mesmas de sup_lead_times
  controla_lote boolean not null default false,
  controla_validade boolean not null default false,
  codigo_barras text not null default '' check (length(codigo_barras) <= 80),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id)
);
create unique index est_itens_codigo on public.est_itens (empresa_id, lower(codigo)) where codigo <> '';
create unique index est_itens_barras on public.est_itens (empresa_id, codigo_barras) where codigo_barras <> '';
create index est_itens_insumo on public.est_itens (insumo_id) where insumo_id is not null;

create table public.est_parametros (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  item_id uuid not null,
  almoxarifado_id uuid not null,
  estoque_minimo numeric(18, 4) not null default 0 check (estoque_minimo >= 0),
  ponto_de_pedido numeric(18, 4) not null default 0 check (ponto_de_pedido >= 0),
  local_id uuid references public.est_locais (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (item_id, almoxarifado_id),
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete cascade,
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade
);
create trigger est_parametros_updated before update on public.est_parametros
  for each row execute function public.tocar_updated_at();

-- ligação do item da demanda de compra com o item do estoque
alter table public.sup_demanda_itens add column est_item_id uuid references public.est_itens (id) on delete set null;
create index sup_itens_est_item on public.sup_demanda_itens (est_item_id) where est_item_id is not null;

-- ───────────── transferências, inventários, requisições ─────────────

create table public.est_transferencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  origem_id uuid not null,
  destino_id uuid not null,
  status text not null default 'em_transito' check (status in ('em_transito', 'recebida', 'cancelada')),
  observacao text not null default '',
  enviado_por uuid default auth.uid(),
  enviado_em timestamptz not null default now(),
  recebido_por uuid,
  recebido_em timestamptz,
  unique (empresa_id, id),
  check (origem_id <> destino_id),
  foreign key (empresa_id, origem_id) references public.est_almoxarifados (empresa_id, id) on delete cascade,
  foreign key (empresa_id, destino_id) references public.est_almoxarifados (empresa_id, id) on delete cascade
);
create index est_transf_destino on public.est_transferencias (destino_id, status);

create table public.est_inventarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  escopo text not null default 'todos' check (escopo in ('todos', 'categoria', 'local')),
  filtro text not null default '', -- a categoria ou o id do local
  status text not null default 'aberta' check (status in ('aberta', 'contada', 'aprovada', 'cancelada')),
  observacao text not null default '',
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  contado_em timestamptz,
  aprovado_por uuid,
  aprovado_em timestamptz,
  unique (empresa_id, id),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade
);
create index est_inv_almox on public.est_inventarios (almoxarifado_id, created_at desc);

create table public.est_inventario_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  inventario_id uuid not null,
  item_id uuid not null,
  lote text not null default '',
  validade date,
  quantidade_sistema numeric(18, 4) not null default 0,
  quantidade_contada numeric(18, 4) check (quantidade_contada is null or quantidade_contada >= 0),
  justificativa text not null default '' check (length(justificativa) <= 500),
  contado_por uuid,
  contado_em timestamptz,
  foreign key (empresa_id, inventario_id) references public.est_inventarios (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete cascade,
  unique nulls not distinct (inventario_id, item_id, lote, validade)
);

create table public.est_requisicoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  numero integer not null default 0,
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovada', 'atendida', 'recusada', 'cancelada')),
  solicitante_id uuid default auth.uid(),
  tarefa_id uuid,
  codigo_sequencia text not null default '',
  pavimento text not null default '',
  empreiteiro_id uuid,
  necessaria_em date,
  observacao text not null default '' check (length(observacao) <= 1000),
  decidido_por uuid,
  decidido_em timestamptz,
  motivo text not null default '',
  atendido_em timestamptz,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade
);
create index est_req_almox on public.est_requisicoes (almoxarifado_id, status, created_at desc);

create table public.est_requisicao_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  requisicao_id uuid not null,
  item_id uuid not null,
  quantidade numeric(18, 4) not null check (quantidade > 0),
  quantidade_atendida numeric(18, 4) not null default 0 check (quantidade_atendida >= 0),
  foreign key (empresa_id, requisicao_id) references public.est_requisicoes (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete cascade
);
create index est_req_itens on public.est_requisicao_itens (requisicao_id);

create function public.est_requisicoes_numero() returns trigger
language plpgsql set search_path = '' as $$
begin
  select coalesce(max(r.numero), 0) + 1 into new.numero
    from public.est_requisicoes r where r.empresa_id = new.empresa_id;
  return new;
end $$;
create trigger est_requisicoes_numero before insert on public.est_requisicoes
  for each row execute function public.est_requisicoes_numero();
revoke execute on function public.est_requisicoes_numero() from public, anon, authenticated;

-- ───────────── livro razão, saldos e lotes ─────────────

create table public.est_movimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  empreendimento_id uuid, -- do almoxarifado (null = Central)
  local_id uuid,
  item_id uuid not null,
  tipo text not null check (tipo in ('entrada', 'saida', 'transferencia_saida', 'transferencia_entrada',
                                     'devolucao', 'ajuste_mais', 'ajuste_menos', 'estorno')),
  sinal smallint not null check (sinal in (-1, 1)), -- efeito no saldo
  quantidade numeric(18, 4) not null check (quantidade > 0),
  custo_unitario numeric(18, 4) not null default 0 check (custo_unitario >= 0),
  lote text not null default '',
  validade date,
  data date not null,
  usuario_id uuid,
  observacao text not null default '' check (length(observacao) <= 1000),
  -- entrada
  demanda_id uuid,
  demanda_item_id uuid,
  nota_fiscal text not null default '',
  fornecedor text not null default '',
  foto_nf_path text,
  -- saída (consumo)
  tarefa_id uuid,
  codigo_sequencia text not null default '',
  pavimento text not null default '',
  local_obra_id uuid,
  empreiteiro_id uuid,
  retirado_por text not null default '',
  assinatura_path text,
  -- ligações
  transferencia_id uuid references public.est_transferencias (id) on delete cascade,
  inventario_id uuid references public.est_inventarios (id) on delete cascade,
  requisicao_id uuid references public.est_requisicoes (id) on delete cascade,
  estorna_id uuid references public.est_movimentos (id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete restrict
);
create index est_mov_item on public.est_movimentos (almoxarifado_id, item_id, data, created_at);
create index est_mov_emp_data on public.est_movimentos (empresa_id, empreendimento_id, data);
create index est_mov_tarefa on public.est_movimentos (tarefa_id) where tarefa_id is not null;
create index est_mov_transf on public.est_movimentos (transferencia_id) where transferencia_id is not null;
create unique index est_mov_um_estorno on public.est_movimentos (estorna_id) where estorna_id is not null;

-- livro razão: nunca editado; apagar só em cascata (empresa/obra/almoxarifado excluídos)
create function public.est_movimentos_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Movimento de estoque não é editado: faça um estorno' using errcode = '42501';
  end if;
  if pg_trigger_depth() = 1 then
    raise exception 'Movimento de estoque não é apagado: faça um estorno' using errcode = '42501';
  end if;
  return old;
end $$;
create trigger est_movimentos_imutavel before update or delete on public.est_movimentos
  for each row execute function public.est_movimentos_imutavel();
revoke execute on function public.est_movimentos_imutavel() from public, anon, authenticated;

create table public.est_saldos (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  item_id uuid not null,
  quantidade numeric(18, 4) not null default 0,
  custo_medio numeric(18, 4) not null default 0 check (custo_medio >= 0),
  ultima_entrada date,
  ultima_saida date,
  updated_at timestamptz not null default now(),
  primary key (almoxarifado_id, item_id),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete cascade
);

create table public.est_lotes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  almoxarifado_id uuid not null,
  item_id uuid not null,
  lote text not null default '',
  validade date,
  quantidade numeric(18, 4) not null default 0 check (quantidade >= 0),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, almoxarifado_id) references public.est_almoxarifados (empresa_id, id) on delete cascade,
  foreign key (empresa_id, item_id) references public.est_itens (empresa_id, id) on delete cascade,
  unique nulls not distinct (almoxarifado_id, item_id, lote, validade)
);
create index est_lotes_fefo on public.est_lotes (almoxarifado_id, item_id, validade) where quantidade > 0;

-- ───────────── núcleo: aplicar um movimento (sem checar permissão; quem chama checa) ─────────────

create function public.est_permite_negativo(p_almox uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.permite_saldo_negativo from public.est_config c
                    join public.est_almoxarifados a on a.empreendimento_id = c.empreendimento_id
                   where a.id = p_almox), false)
$$;
revoke execute on function public.est_permite_negativo(uuid) from public, anon;

create function public.est_inserir_movimento(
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
    estorna_id)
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
    nullif(p_x ->> 'requisicao_id', '')::uuid, nullif(p_x ->> 'estorna_id', '')::uuid)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.est_inserir_movimento(public.est_almoxarifados, uuid, text, smallint, numeric, numeric, text, date, jsonb) from public, anon, authenticated;

-- Aplica uma entrada ou saída: trava o saldo, valida, recalcula o custo médio (entradas), consome
-- lotes por FEFO (saídas; lote vencido não sai pelo FEFO) e grava o(s) movimento(s).
create function public.est_aplicar(
  p_almox uuid, p_item uuid, p_tipo text, p_qtd numeric, p_custo numeric, p_lote text,
  p_validade date, p_x jsonb, p_permitir_negativo boolean
) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_a public.est_almoxarifados;
  v_i public.est_itens;
  v_s public.est_saldos;
  v_l public.est_lotes;
  v_entra boolean := p_tipo in ('entrada', 'devolucao', 'transferencia_entrada', 'ajuste_mais');
  v_custo numeric;
  v_resto numeric;
  v_tira numeric;
  v_ids uuid[] := '{}';
  v_hoje date := public.sup_hoje();
  v_data date := coalesce(nullif(p_x ->> 'data', '')::date, public.sup_hoje());
  v_com_lote boolean;
  v_lote text := coalesce(trim(p_lote), '');
begin
  if p_tipo not in ('entrada', 'saida', 'transferencia_saida', 'transferencia_entrada', 'devolucao',
                    'ajuste_mais', 'ajuste_menos') then
    raise exception 'Tipo de movimento inválido' using errcode = '22023';
  end if;
  if p_qtd is null or p_qtd <= 0 then
    raise exception 'A quantidade precisa ser maior que zero' using errcode = '22023';
  end if;
  if p_custo is not null and p_custo < 0 then
    raise exception 'O custo não pode ser negativo' using errcode = '22023';
  end if;
  select * into v_a from public.est_almoxarifados where id = p_almox;
  select * into v_i from public.est_itens where id = p_item;
  if v_a.id is null or v_i.id is null or v_a.empresa_id <> v_i.empresa_id then
    raise exception 'Almoxarifado ou item não encontrado' using errcode = 'P0002';
  end if;
  if not v_a.ativo then
    raise exception 'Almoxarifado inativo' using errcode = '22023';
  end if;
  v_com_lote := v_i.controla_lote or v_i.controla_validade;

  -- trava a linha do saldo (cria se ainda não existe): movimentos simultâneos fazem fila aqui
  insert into public.est_saldos (empresa_id, almoxarifado_id, item_id)
  values (v_a.empresa_id, v_a.id, v_i.id) on conflict do nothing;
  select * into v_s from public.est_saldos where almoxarifado_id = v_a.id and item_id = v_i.id for update;

  if v_entra then
    if v_i.controla_lote and v_lote = '' then
      raise exception 'Informe o lote de %', v_i.nome using errcode = '22023';
    end if;
    if v_i.controla_validade and p_validade is null then
      raise exception 'Informe a validade de %', v_i.nome using errcode = '22023';
    end if;
    v_custo := case
      when p_tipo = 'devolucao' or (p_tipo = 'ajuste_mais' and p_custo is null)
        then coalesce(nullif(v_s.custo_medio, 0), p_custo, 0)
      else coalesce(p_custo, 0) end;
    if v_com_lote then
      insert into public.est_lotes (empresa_id, almoxarifado_id, item_id, lote, validade, quantidade)
      values (v_a.empresa_id, v_a.id, v_i.id, v_lote, p_validade, p_qtd)
      on conflict (almoxarifado_id, item_id, lote, validade)
        do update set quantidade = public.est_lotes.quantidade + excluded.quantidade;
    end if;
    v_ids := v_ids || public.est_inserir_movimento(v_a, v_i.id, p_tipo, 1::smallint, p_qtd, v_custo,
                                                   v_lote, p_validade, p_x);
    update public.est_saldos
       set custo_medio = case when v_s.quantidade <= 0 then round(v_custo, 4)
                              else round((v_s.quantidade * v_s.custo_medio + p_qtd * v_custo)
                                         / (v_s.quantidade + p_qtd), 4) end,
           quantidade = v_s.quantidade + p_qtd,
           ultima_entrada = greatest(coalesce(v_s.ultima_entrada, v_data), v_data),
           updated_at = now()
     where almoxarifado_id = v_a.id and item_id = v_i.id;
    return v_ids;
  end if;

  -- saída: sai pelo custo médio
  v_custo := v_s.custo_medio;
  if v_com_lote then
    v_resto := p_qtd;
    if v_lote <> '' or p_validade is not null then
      select * into v_l from public.est_lotes
       where almoxarifado_id = v_a.id and item_id = v_i.id and lote = v_lote
         and validade is not distinct from p_validade
       for update;
      if v_l.id is null or v_l.quantidade < p_qtd then
        raise exception 'Saldo insuficiente no lote % de % (há %)', nullif(v_lote, ''), v_i.nome,
          coalesce(v_l.quantidade, 0) using errcode = '23514';
      end if;
      if v_l.validade < v_hoje and p_tipo <> 'ajuste_menos' then
        raise exception 'Lote % de % está vencido (só sai por ajuste/descarte)', v_lote, v_i.nome
          using errcode = '23514';
      end if;
      update public.est_lotes set quantidade = quantidade - p_qtd where id = v_l.id;
      v_ids := v_ids || public.est_inserir_movimento(v_a, v_i.id, p_tipo, (-1)::smallint, p_qtd, v_custo,
                                                     v_l.lote, v_l.validade, p_x);
      v_resto := 0;
    else
      -- FEFO: vence primeiro, sai primeiro; vencido fica de fora (menos no ajuste/descarte)
      for v_l in
        select * from public.est_lotes
         where almoxarifado_id = v_a.id and item_id = v_i.id and quantidade > 0
           and (p_tipo = 'ajuste_menos' or validade is null or validade >= v_hoje)
         order by validade nulls last, created_at
         for update
      loop
        exit when v_resto <= 0;
        v_tira := least(v_resto, v_l.quantidade);
        update public.est_lotes set quantidade = quantidade - v_tira where id = v_l.id;
        v_ids := v_ids || public.est_inserir_movimento(v_a, v_i.id, p_tipo, (-1)::smallint, v_tira,
                                                       v_custo, v_l.lote, v_l.validade, p_x);
        v_resto := v_resto - v_tira;
      end loop;
      if v_resto > 0 then
        raise exception 'Saldo insuficiente de % nos lotes dentro da validade (faltam %)', v_i.nome, v_resto
          using errcode = '23514';
      end if;
    end if;
  else
    if v_s.quantidade - p_qtd < 0 and not p_permitir_negativo then
      raise exception 'Saldo insuficiente de %: há % %', v_i.nome, v_s.quantidade, v_i.unidade
        using errcode = '23514';
    end if;
    v_ids := v_ids || public.est_inserir_movimento(v_a, v_i.id, p_tipo, (-1)::smallint, p_qtd, v_custo,
                                                   '', null, p_x);
  end if;
  update public.est_saldos
     set quantidade = v_s.quantidade - p_qtd,
         ultima_saida = case when p_tipo = 'saida'
                             then greatest(coalesce(v_s.ultima_saida, v_data), v_data)
                             else v_s.ultima_saida end,
         updated_at = now()
   where almoxarifado_id = v_a.id and item_id = v_i.id;
  return v_ids;
end $$;
revoke execute on function public.est_aplicar(uuid, uuid, text, numeric, numeric, text, date, jsonb, boolean) from public, anon, authenticated;

-- ───────────── reposição automática ─────────────

-- Depois de uma saída: se o saldo ficou no ponto de pedido (ou abaixo) e a obra está em "automática",
-- cria a demanda de compra em "Nova demanda" (uma só por item enquanto houver demanda aberta).
-- Quantidade sugerida: repor até 2 × ponto de pedido. Necessária em: hoje + lead time do item.
create function public.est_verificar_reposicao(p_almox uuid, p_item uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_a public.est_almoxarifados;
  v_i public.est_itens;
  v_p public.est_parametros;
  v_saldo numeric;
  v_modo text;
  v_lista uuid;
  v_quadro uuid;
  v_lead integer;
  v_codigo text;
  v_demanda uuid;
  v_qtd numeric;
begin
  select * into v_a from public.est_almoxarifados where id = p_almox;
  if v_a.empreendimento_id is null then return null; end if;
  select c.reposicao into v_modo from public.est_config c where c.empreendimento_id = v_a.empreendimento_id;
  if coalesce(v_modo, 'sugerir') <> 'automatica' then return null; end if;
  select * into v_p from public.est_parametros where item_id = p_item and almoxarifado_id = p_almox;
  if v_p.item_id is null or v_p.ponto_de_pedido <= 0 then return null; end if;
  select quantidade into v_saldo from public.est_saldos where almoxarifado_id = p_almox and item_id = p_item;
  if coalesce(v_saldo, 0) > v_p.ponto_de_pedido then return null; end if;
  -- já há demanda aberta para o item nesta obra?
  if exists (
    select 1 from public.sup_demanda_itens di
      join public.sup_demandas d on d.id = di.demanda_id
      join public.sup_listas l on l.id = d.lista_id
     where di.est_item_id = p_item and d.empreendimento_id = v_a.empreendimento_id
       and not d.arquivado and coalesce(l.etapa, '') not in ('entregue', 'cancelada')
  ) then return null; end if;
  select q.id into v_quadro from public.sup_quadros q where q.empresa_id = v_a.empresa_id;
  select l.id into v_lista from public.sup_listas l where l.quadro_id = v_quadro and l.etapa = 'nova';
  if v_lista is null then return null; end if;
  select * into v_i from public.est_itens where id = p_item;
  select ie.codigo into v_codigo from public.insumos_empresa ie where ie.id = v_i.insumo_id;
  select coalesce(
    (select lt.total from public.sup_lead_times lt
      where lt.empresa_id = v_a.empresa_id and v_codigo is not null and lt.insumo_codigo = v_codigo limit 1),
    (select lt.total from public.sup_lead_times lt
      where lt.empresa_id = v_a.empresa_id and lt.insumo_codigo = ''
        and lower(trim(lt.categoria)) = lower(trim(v_i.categoria)) limit 1),
    (select c.lead_time_padrao from public.sup_config c where c.empresa_id = v_a.empresa_id),
    15) into v_lead;
  v_qtd := greatest(2 * v_p.ponto_de_pedido - coalesce(v_saldo, 0), v_p.ponto_de_pedido);
  insert into public.sup_demandas (empresa_id, empreendimento_id, quadro_id, lista_id, titulo, descricao,
                                   prioridade, categoria, solicitante_id, data_necessaria, lead_time_dias,
                                   data_limite_pedido)
  values (v_a.empresa_id, v_a.empreendimento_id, v_quadro, v_lista,
          left('Reposição de estoque: ' || v_i.nome, 200),
          format('Criada automaticamente: saldo %s %s no almoxarifado %s (ponto de pedido %s, mínimo %s).',
                 coalesce(v_saldo, 0), v_i.unidade, v_a.nome, v_p.ponto_de_pedido, v_p.estoque_minimo),
          case when coalesce(v_saldo, 0) < v_p.estoque_minimo then 'alta' else 'media' end,
          v_i.categoria, auth.uid(), public.sup_hoje() + v_lead, v_lead, public.sup_hoje())
  returning id into v_demanda;
  insert into public.sup_demanda_itens (empresa_id, demanda_id, insumo_codigo, descricao, unidade, quantidade, est_item_id)
  values (v_a.empresa_id, v_demanda, coalesce(v_codigo, ''), v_i.nome, v_i.unidade, v_qtd, v_i.id);
  return v_demanda;
end $$;
revoke execute on function public.est_verificar_reposicao(uuid, uuid) from public, anon, authenticated;

-- ───────────── funções chamadas pela tela ─────────────

-- 1º acesso da obra: configuração e almoxarifado padrão
create function public.est_preparar(p_empreendimento uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
  v_id uuid;
begin
  if v_empresa is null or not exists (select 1 from public.empreendimentos e
                                       where e.id = p_empreendimento and e.empresa_id = v_empresa)
     or not public.pode_ver_demandas_de(p_empreendimento) then
    raise exception 'Sem acesso a este empreendimento' using errcode = '42501';
  end if;
  insert into public.est_config (empresa_id, empreendimento_id) values (v_empresa, p_empreendimento)
  on conflict do nothing;
  select id into v_id from public.est_almoxarifados where empreendimento_id = p_empreendimento and padrao;
  if v_id is null then
    insert into public.est_almoxarifados (empresa_id, empreendimento_id, nome, padrao)
    values (v_empresa, p_empreendimento, 'Almoxarifado da obra', true)
    on conflict do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.est_almoxarifados where empreendimento_id = p_empreendimento and padrao;
    end if;
  end if;
  return v_id;
end $$;
revoke execute on function public.est_preparar(uuid) from public, anon;
grant execute on function public.est_preparar(uuid) to authenticated;

-- Entrada, saída, devolução e ajustes. p: {tipo, almoxarifado_id, item_id, quantidade, custo_unitario,
-- lote, validade, local_id, data, observacao, nota_fiscal, fornecedor, foto_nf_path, tarefa_id,
-- codigo_sequencia, pavimento, local_obra_id, empreiteiro_id, retirado_por, assinatura_path}.
-- Devolve {ids, saldo, negativo, demanda_reposicao}.
create function public.registrar_movimento(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_almox uuid := nullif(p ->> 'almoxarifado_id', '')::uuid;
  v_item uuid := nullif(p ->> 'item_id', '')::uuid;
  v_tipo text := p ->> 'tipo';
  v_ids uuid[];
  v_saldo numeric;
  v_dem uuid;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  if v_tipo not in ('entrada', 'saida', 'devolucao', 'ajuste_mais', 'ajuste_menos') then
    raise exception 'Use a transferência ou o estorno para esse tipo' using errcode = '22023';
  end if;
  if v_almox is null or not public.est_pode_movimentar(v_almox) then
    raise exception 'Sem permissão para movimentar este almoxarifado' using errcode = '42501';
  end if;
  if v_tipo in ('ajuste_mais', 'ajuste_menos') and length(trim(coalesce(p ->> 'observacao', ''))) = 0 then
    raise exception 'Ajuste precisa de justificativa' using errcode = '22023';
  end if;
  if not exists (select 1 from public.est_itens i where i.id = v_item and i.empresa_id = public.minha_empresa_id()) then
    raise exception 'Item não encontrado' using errcode = 'P0002';
  end if;
  v_ids := public.est_aplicar(v_almox, v_item, v_tipo, nullif(p ->> 'quantidade', '')::numeric,
                              nullif(p ->> 'custo_unitario', '')::numeric, p ->> 'lote',
                              nullif(p ->> 'validade', '')::date, p - 'estorna_id' - 'transferencia_id'
                                - 'inventario_id' - 'requisicao_id',
                              public.est_permite_negativo(v_almox));
  select quantidade into v_saldo from public.est_saldos where almoxarifado_id = v_almox and item_id = v_item;
  if v_tipo in ('saida', 'ajuste_menos') then
    v_dem := public.est_verificar_reposicao(v_almox, v_item);
  end if;
  return jsonb_build_object('ids', to_jsonb(v_ids), 'saldo', v_saldo, 'negativo', v_saldo < 0,
                            'demanda_reposicao', v_dem);
end $$;
revoke execute on function public.registrar_movimento(jsonb) from public, anon;
grant execute on function public.registrar_movimento(jsonb) to authenticated;

-- Estorno: movimento contrário, com o mesmo lote e custo; cada movimento só é estornado uma vez.
create function public.est_estornar(p_movimento uuid, p_motivo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.est_movimentos;
  v_a public.est_almoxarifados;
  v_s public.est_saldos;
  v_l public.est_lotes;
  v_id uuid;
  v_com_lote boolean;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_m from public.est_movimentos where id = p_movimento and empresa_id = public.minha_empresa_id();
  if v_m.id is null then
    raise exception 'Movimento não encontrado' using errcode = 'P0002';
  end if;
  if not public.est_pode_movimentar(v_m.almoxarifado_id) then
    raise exception 'Sem permissão para movimentar este almoxarifado' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo do estorno' using errcode = '22023';
  end if;
  if v_m.tipo = 'estorno' then
    raise exception 'Um estorno não é estornado' using errcode = '22023';
  end if;
  if v_m.tipo = 'transferencia_entrada' then
    raise exception 'Transferência recebida não é estornada: faça uma transferência de volta' using errcode = '22023';
  end if;
  if exists (select 1 from public.est_movimentos where estorna_id = v_m.id) then
    raise exception 'Este movimento já foi estornado' using errcode = '23505';
  end if;
  if v_m.tipo = 'transferencia_saida'
     and exists (select 1 from public.est_transferencias t where t.id = v_m.transferencia_id and t.status <> 'em_transito') then
    raise exception 'Transferência já recebida não é estornada' using errcode = '22023';
  end if;
  select * into v_a from public.est_almoxarifados where id = v_m.almoxarifado_id;
  select (i.controla_lote or i.controla_validade) into v_com_lote from public.est_itens i where i.id = v_m.item_id;
  select * into v_s from public.est_saldos where almoxarifado_id = v_m.almoxarifado_id and item_id = v_m.item_id for update;
  if v_m.sinal = 1 then
    -- estorno de entrada: tira de novo
    if v_s.quantidade - v_m.quantidade < 0 and not public.est_permite_negativo(v_m.almoxarifado_id) then
      raise exception 'Saldo insuficiente para estornar (há %)', v_s.quantidade using errcode = '23514';
    end if;
    if v_com_lote then
      select * into v_l from public.est_lotes
       where almoxarifado_id = v_m.almoxarifado_id and item_id = v_m.item_id and lote = v_m.lote
         and validade is not distinct from v_m.validade for update;
      if v_l.id is null or v_l.quantidade < v_m.quantidade then
        raise exception 'O lote % já foi consumido; estorne as saídas antes', v_m.lote using errcode = '23514';
      end if;
      update public.est_lotes set quantidade = quantidade - v_m.quantidade where id = v_l.id;
    end if;
    update public.est_saldos
       set custo_medio = case when v_s.quantidade - v_m.quantidade > 0
                              then greatest(round((v_s.quantidade * v_s.custo_medio - v_m.quantidade * v_m.custo_unitario)
                                                  / (v_s.quantidade - v_m.quantidade), 4), 0)
                              else v_s.custo_medio end,
           quantidade = v_s.quantidade - v_m.quantidade, updated_at = now()
     where almoxarifado_id = v_m.almoxarifado_id and item_id = v_m.item_id;
  else
    -- estorno de saída: volta ao estoque pelo custo em que saiu
    if v_com_lote then
      insert into public.est_lotes (empresa_id, almoxarifado_id, item_id, lote, validade, quantidade)
      values (v_m.empresa_id, v_m.almoxarifado_id, v_m.item_id, v_m.lote, v_m.validade, v_m.quantidade)
      on conflict (almoxarifado_id, item_id, lote, validade)
        do update set quantidade = public.est_lotes.quantidade + excluded.quantidade;
    end if;
    update public.est_saldos
       set custo_medio = case when v_s.quantidade <= 0 then v_m.custo_unitario
                              else round((v_s.quantidade * v_s.custo_medio + v_m.quantidade * v_m.custo_unitario)
                                         / (v_s.quantidade + v_m.quantidade), 4) end,
           quantidade = v_s.quantidade + v_m.quantidade, updated_at = now()
     where almoxarifado_id = v_m.almoxarifado_id and item_id = v_m.item_id;
    if v_m.tipo = 'transferencia_saida' then
      -- devolveu tudo? a transferência fica cancelada
      if not exists (select 1 from public.est_movimentos t
                      where t.transferencia_id = v_m.transferencia_id and t.tipo = 'transferencia_saida'
                        and t.id <> v_m.id
                        and not exists (select 1 from public.est_movimentos e where e.estorna_id = t.id)) then
        update public.est_transferencias set status = 'cancelada' where id = v_m.transferencia_id;
      end if;
    end if;
  end if;
  v_id := public.est_inserir_movimento(v_a, v_m.item_id, 'estorno', (-v_m.sinal)::smallint, v_m.quantidade,
                                       v_m.custo_unitario, v_m.lote, v_m.validade,
                                       jsonb_build_object('observacao', 'Estorno: ' || trim(p_motivo),
                                                          'estorna_id', v_m.id, 'local_id', v_m.local_id,
                                                          'tarefa_id', v_m.tarefa_id,
                                                          'codigo_sequencia', v_m.codigo_sequencia,
                                                          'pavimento', v_m.pavimento,
                                                          'transferencia_id', v_m.transferencia_id));
  return v_id;
end $$;
revoke execute on function public.est_estornar(uuid, text) from public, anon;
grant execute on function public.est_estornar(uuid, text) to authenticated;

-- Transferência: saídas no almoxarifado de origem (em trânsito) e, ao receber, entradas no destino.
-- p_itens: [{item_id, quantidade, lote?, validade?}]
create function public.est_transferir(p_origem uuid, p_destino uuid, p_itens jsonb, p_observacao text default '')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_t uuid;
  v_x jsonb;
  v_dest public.est_almoxarifados;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  if not public.est_pode_gerir(p_origem) then
    raise exception 'Sem permissão para transferir deste almoxarifado' using errcode = '42501';
  end if;
  select * into v_dest from public.est_almoxarifados
   where id = p_destino and empresa_id = public.minha_empresa_id() and ativo;
  if v_dest.id is null or p_destino = p_origem then
    raise exception 'Escolha outro almoxarifado de destino' using errcode = '22023';
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha os itens da transferência' using errcode = '22023';
  end if;
  insert into public.est_transferencias (empresa_id, origem_id, destino_id, observacao)
  values (public.minha_empresa_id(), p_origem, p_destino, left(coalesce(p_observacao, ''), 1000))
  returning id into v_t;
  for v_x in select * from jsonb_array_elements(p_itens) loop
    perform public.est_aplicar(p_origem, (v_x ->> 'item_id')::uuid, 'transferencia_saida',
                               (v_x ->> 'quantidade')::numeric, null, v_x ->> 'lote',
                               nullif(v_x ->> 'validade', '')::date,
                               jsonb_build_object('transferencia_id', v_t,
                                                  'observacao', 'Transferência para ' || v_dest.nome),
                               false);
  end loop;
  return v_t;
end $$;
revoke execute on function public.est_transferir(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.est_transferir(uuid, uuid, jsonb, text) to authenticated;

create function public.est_receber_transferencia(p_transferencia uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.est_transferencias;
  v_m public.est_movimentos;
  v_origem text;
  v_n integer := 0;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_t from public.est_transferencias
   where id = p_transferencia and empresa_id = public.minha_empresa_id() for update;
  if v_t.id is null then
    raise exception 'Transferência não encontrada' using errcode = 'P0002';
  end if;
  if not public.est_pode_gerir(v_t.destino_id) then
    raise exception 'Sem permissão para receber neste almoxarifado' using errcode = '42501';
  end if;
  if v_t.status <> 'em_transito' then
    raise exception 'Esta transferência não está em trânsito' using errcode = '22023';
  end if;
  select nome into v_origem from public.est_almoxarifados where id = v_t.origem_id;
  for v_m in
    select * from public.est_movimentos m
     where m.transferencia_id = v_t.id and m.tipo = 'transferencia_saida'
       and not exists (select 1 from public.est_movimentos e where e.estorna_id = m.id)
     order by m.created_at
  loop
    perform public.est_aplicar(v_t.destino_id, v_m.item_id, 'transferencia_entrada', v_m.quantidade,
                               v_m.custo_unitario, v_m.lote, v_m.validade,
                               jsonb_build_object('transferencia_id', v_t.id,
                                                  'observacao', 'Transferência de ' || v_origem),
                               false);
    v_n := v_n + 1;
  end loop;
  update public.est_transferencias set status = 'recebida', recebido_por = auth.uid(), recebido_em = now()
   where id = v_t.id;
  return v_n;
end $$;
revoke execute on function public.est_receber_transferencia(uuid) from public, anon;
grant execute on function public.est_receber_transferencia(uuid) to authenticated;

-- Recebimento de uma demanda de suprimentos: entradas no almoxarifado e quantidade entregue da demanda.
-- p_itens: [{demanda_item_id?, item_id, quantidade, custo_unitario, lote?, validade?, local_id?}]
create function public.est_receber_demanda(
  p_demanda uuid, p_almox uuid, p_itens jsonb, p_nota_fiscal text default '', p_fornecedor text default '',
  p_foto_nf_path text default null, p_data date default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_d public.sup_demandas;
  v_a public.est_almoxarifados;
  v_x jsonb;
  v_n integer := 0;
  v_di uuid;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_d from public.sup_demandas where id = p_demanda and empresa_id = public.minha_empresa_id();
  select * into v_a from public.est_almoxarifados where id = p_almox and empresa_id = public.minha_empresa_id();
  if v_d.id is null or v_a.id is null then
    raise exception 'Demanda ou almoxarifado não encontrado' using errcode = 'P0002';
  end if;
  if not public.est_pode_gerir(p_almox) then
    raise exception 'Sem permissão para receber neste almoxarifado' using errcode = '42501';
  end if;
  if v_a.empreendimento_id is not null and v_a.empreendimento_id <> v_d.empreendimento_id then
    raise exception 'O almoxarifado é de outra obra' using errcode = '22023';
  end if;
  for v_x in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    if coalesce((v_x ->> 'quantidade')::numeric, 0) <= 0 then continue; end if;
    v_di := nullif(v_x ->> 'demanda_item_id', '')::uuid;
    if v_di is not null and not exists (select 1 from public.sup_demanda_itens
                                         where id = v_di and demanda_id = v_d.id) then
      raise exception 'Item não pertence à demanda' using errcode = '22023';
    end if;
    perform public.est_aplicar(p_almox, (v_x ->> 'item_id')::uuid, 'entrada', (v_x ->> 'quantidade')::numeric,
                               nullif(v_x ->> 'custo_unitario', '')::numeric, v_x ->> 'lote',
                               nullif(v_x ->> 'validade', '')::date,
                               jsonb_build_object('demanda_id', v_d.id, 'demanda_item_id', v_di,
                                                  'nota_fiscal', p_nota_fiscal,
                                                  'fornecedor', coalesce(nullif(p_fornecedor, ''), v_d.fornecedor),
                                                  'foto_nf_path', p_foto_nf_path, 'local_id', v_x ->> 'local_id',
                                                  'data', p_data,
                                                  'observacao', format('Recebimento SUP-%s', lpad(v_d.numero::text, 4, '0'))),
                               false);
    if v_di is not null then
      update public.sup_demanda_itens
         set quantidade_entregue = quantidade_entregue + (v_x ->> 'quantidade')::numeric,
             est_item_id = coalesce(est_item_id, (v_x ->> 'item_id')::uuid)
       where id = v_di;
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'Informe a quantidade recebida de pelo menos um item' using errcode = '22023';
  end if;
  return v_n;
end $$;
revoke execute on function public.est_receber_demanda(uuid, uuid, jsonb, text, text, text, date) from public, anon;
grant execute on function public.est_receber_demanda(uuid, uuid, jsonb, text, text, text, date) to authenticated;

-- ───────────── inventário ─────────────

-- Abre a contagem com a foto do saldo (por item, ou por lote nos itens com lote/validade).
create function public.est_abrir_inventario(p_almox uuid, p_escopo text default 'todos', p_filtro text default '')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_empresa uuid := public.minha_empresa_id();
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  if not public.est_pode_movimentar(p_almox) then
    raise exception 'Sem permissão para inventariar este almoxarifado' using errcode = '42501';
  end if;
  if p_escopo not in ('todos', 'categoria', 'local') then
    raise exception 'Escopo inválido' using errcode = '22023';
  end if;
  if exists (select 1 from public.est_inventarios where almoxarifado_id = p_almox and status in ('aberta', 'contada')) then
    raise exception 'Já há um inventário em andamento neste almoxarifado' using errcode = '23505';
  end if;
  insert into public.est_inventarios (empresa_id, almoxarifado_id, escopo, filtro)
  values (v_empresa, p_almox, p_escopo, coalesce(p_filtro, '')) returning id into v_id;
  insert into public.est_inventario_itens (empresa_id, inventario_id, item_id, lote, validade, quantidade_sistema)
  select v_empresa, v_id, i.id, coalesce(l.lote, ''), l.validade,
         case when i.controla_lote or i.controla_validade then coalesce(l.quantidade, 0) else s.quantidade end
    from public.est_saldos s
    join public.est_itens i on i.id = s.item_id
    left join public.est_lotes l on l.almoxarifado_id = s.almoxarifado_id and l.item_id = s.item_id
                                and (i.controla_lote or i.controla_validade) and l.quantidade > 0
    left join public.est_parametros pa on pa.item_id = s.item_id and pa.almoxarifado_id = s.almoxarifado_id
   where s.almoxarifado_id = p_almox
     and (s.quantidade <> 0 or l.id is not null)
     and (p_escopo = 'todos'
          or (p_escopo = 'categoria' and lower(trim(i.categoria)) = lower(trim(p_filtro)))
          or (p_escopo = 'local' and pa.local_id::text = p_filtro))
  on conflict do nothing;
  return v_id;
end $$;
revoke execute on function public.est_abrir_inventario(uuid, text, text) from public, anon;
grant execute on function public.est_abrir_inventario(uuid, text, text) to authenticated;

-- aberta → contada (todos os itens contados) ou cancelada
create function public.est_inventario_status(p_inventario uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.est_inventarios;
begin
  select * into v_inv from public.est_inventarios
   where id = p_inventario and empresa_id = public.minha_empresa_id() for update;
  if v_inv.id is null then
    raise exception 'Inventário não encontrado' using errcode = 'P0002';
  end if;
  if not public.est_pode_movimentar(v_inv.almoxarifado_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_status = 'contada' then
    if v_inv.status <> 'aberta' then
      raise exception 'O inventário não está aberto' using errcode = '22023';
    end if;
    if exists (select 1 from public.est_inventario_itens where inventario_id = v_inv.id and quantidade_contada is null) then
      raise exception 'Faltam itens a contar' using errcode = '22023';
    end if;
    update public.est_inventarios set status = 'contada', contado_em = now() where id = v_inv.id;
  elsif p_status = 'aberta' and v_inv.status = 'contada' then
    update public.est_inventarios set status = 'aberta', contado_em = null where id = v_inv.id;
  elsif p_status = 'cancelada' and v_inv.status in ('aberta', 'contada') then
    update public.est_inventarios set status = 'cancelada' where id = v_inv.id;
  else
    raise exception 'Mudança de situação inválida' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.est_inventario_status(uuid, text) from public, anon;
grant execute on function public.est_inventario_status(uuid, text) to authenticated;

-- Aprovar (engenheiro ou admin): gera um ajuste por diferença, com a justificativa (obrigatória).
create function public.est_aprovar_inventario(p_inventario uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.est_inventarios;
  v_r record;
  v_dif numeric;
  v_n integer := 0;
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_inv from public.est_inventarios
   where id = p_inventario and empresa_id = public.minha_empresa_id() for update;
  if v_inv.id is null then
    raise exception 'Inventário não encontrado' using errcode = 'P0002';
  end if;
  if not public.tem_papel('admin_empresa', 'engenheiro') or not public.est_pode_ver_almox(v_inv.almoxarifado_id) then
    raise exception 'Só engenheiro ou admin aprovam o inventário' using errcode = '42501';
  end if;
  if v_inv.status <> 'contada' then
    raise exception 'O inventário precisa estar contado' using errcode = '22023';
  end if;
  if exists (select 1 from public.est_inventario_itens
              where inventario_id = v_inv.id and quantidade_contada <> quantidade_sistema
                and length(trim(justificativa)) = 0) then
    raise exception 'Justifique todas as diferenças antes de aprovar' using errcode = '22023';
  end if;
  for v_r in
    select ii.*, i.nome from public.est_inventario_itens ii join public.est_itens i on i.id = ii.item_id
     where ii.inventario_id = v_inv.id and ii.quantidade_contada <> ii.quantidade_sistema
  loop
    v_dif := v_r.quantidade_contada - v_r.quantidade_sistema;
    perform public.est_aplicar(v_inv.almoxarifado_id, v_r.item_id,
                               case when v_dif > 0 then 'ajuste_mais' else 'ajuste_menos' end,
                               abs(v_dif), null, v_r.lote, v_r.validade,
                               jsonb_build_object('inventario_id', v_inv.id,
                                                  'observacao', 'Inventário: ' || trim(v_r.justificativa)),
                               true);
    v_n := v_n + 1;
  end loop;
  update public.est_inventarios set status = 'aprovada', aprovado_por = auth.uid(), aprovado_em = now()
   where id = v_inv.id;
  return v_n;
end $$;
revoke execute on function public.est_aprovar_inventario(uuid) from public, anon;
grant execute on function public.est_aprovar_inventario(uuid) to authenticated;

-- ───────────── requisições ─────────────

-- aprovar/recusar: engenheiro ou admin; cancelar: o solicitante (enquanto não atendida)
create function public.est_decidir_requisicao(p_requisicao uuid, p_decisao text, p_motivo text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.est_requisicoes;
begin
  select * into v_r from public.est_requisicoes
   where id = p_requisicao and empresa_id = public.minha_empresa_id() for update;
  if v_r.id is null or not public.est_pode_ver_almox(v_r.almoxarifado_id) then
    raise exception 'Requisição não encontrada' using errcode = 'P0002';
  end if;
  if p_decisao = 'cancelada' then
    if v_r.solicitante_id is distinct from auth.uid() and not public.est_pode_movimentar(v_r.almoxarifado_id) then
      raise exception 'Só quem pediu cancela' using errcode = '42501';
    end if;
    if v_r.status not in ('pendente', 'aprovada') then
      raise exception 'Esta requisição não pode ser cancelada' using errcode = '22023';
    end if;
  elsif p_decisao in ('aprovada', 'recusada') then
    if not public.tem_papel('admin_empresa', 'engenheiro') then
      raise exception 'Só engenheiro ou admin aprovam requisições' using errcode = '42501';
    end if;
    if v_r.status <> 'pendente' then
      raise exception 'A requisição não está pendente' using errcode = '22023';
    end if;
  else
    raise exception 'Decisão inválida' using errcode = '22023';
  end if;
  update public.est_requisicoes
     set status = p_decisao, decidido_por = auth.uid(), decidido_em = now(), motivo = left(coalesce(p_motivo, ''), 500)
   where id = v_r.id;
end $$;
revoke execute on function public.est_decidir_requisicao(uuid, text, text) from public, anon;
grant execute on function public.est_decidir_requisicao(uuid, text, text) to authenticated;

-- Atender: gera as saídas (com a tarefa, o serviço e o pavimento da requisição).
-- p_itens: [{requisicao_item_id, quantidade, lote?, validade?}]
create function public.est_atender_requisicao(
  p_requisicao uuid, p_itens jsonb, p_retirado_por text default '', p_assinatura_path text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.est_requisicoes;
  v_x jsonb;
  v_ri public.est_requisicao_itens;
  v_exige boolean;
  v_dem uuid;
  v_dems uuid[] := '{}';
begin
  if not public.posso_gravar_modulo('estoque') then
    raise exception 'Módulo de estoque indisponível' using errcode = '42501';
  end if;
  select * into v_r from public.est_requisicoes
   where id = p_requisicao and empresa_id = public.minha_empresa_id() for update;
  if v_r.id is null then
    raise exception 'Requisição não encontrada' using errcode = 'P0002';
  end if;
  if not public.est_pode_movimentar(v_r.almoxarifado_id) then
    raise exception 'Sem permissão para atender neste almoxarifado' using errcode = '42501';
  end if;
  select coalesce(c.exige_aprovacao_requisicao, false) into v_exige
    from public.est_almoxarifados a left join public.est_config c on c.empreendimento_id = a.empreendimento_id
   where a.id = v_r.almoxarifado_id;
  if v_r.status not in ('pendente', 'aprovada') or (v_exige and v_r.status = 'pendente') then
    raise exception 'A requisição precisa estar %', case when v_exige then 'aprovada' else 'pendente ou aprovada' end
      using errcode = '22023';
  end if;
  for v_x in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    if coalesce((v_x ->> 'quantidade')::numeric, 0) <= 0 then continue; end if;
    select * into v_ri from public.est_requisicao_itens
     where id = (v_x ->> 'requisicao_item_id')::uuid and requisicao_id = v_r.id for update;
    if v_ri.id is null then
      raise exception 'Item não pertence à requisição' using errcode = '22023';
    end if;
    perform public.est_aplicar(v_r.almoxarifado_id, v_ri.item_id, 'saida', (v_x ->> 'quantidade')::numeric,
                               null, v_x ->> 'lote', nullif(v_x ->> 'validade', '')::date,
                               jsonb_build_object('requisicao_id', v_r.id, 'tarefa_id', v_r.tarefa_id,
                                                  'codigo_sequencia', v_r.codigo_sequencia,
                                                  'pavimento', v_r.pavimento, 'empreiteiro_id', v_r.empreiteiro_id,
                                                  'retirado_por', p_retirado_por,
                                                  'assinatura_path', p_assinatura_path,
                                                  'observacao', format('Requisição RQ-%s', lpad(v_r.numero::text, 4, '0'))),
                               public.est_permite_negativo(v_r.almoxarifado_id));
    update public.est_requisicao_itens set quantidade_atendida = quantidade_atendida + (v_x ->> 'quantidade')::numeric
     where id = v_ri.id;
    v_dem := public.est_verificar_reposicao(v_r.almoxarifado_id, v_ri.item_id);
    if v_dem is not null then v_dems := v_dems || v_dem; end if;
  end loop;
  update public.est_requisicoes
     set status = case when not exists (select 1 from public.est_requisicao_itens
                                         where requisicao_id = v_r.id and quantidade_atendida < quantidade)
                       then 'atendida' else status end,
         atendido_em = now()
   where id = v_r.id;
  return jsonb_build_object('demandas_reposicao', to_jsonb(v_dems));
end $$;
revoke execute on function public.est_atender_requisicao(uuid, jsonb, text, text) from public, anon;
grant execute on function public.est_atender_requisicao(uuid, jsonb, text, text) to authenticated;

-- ───────────── RLS ─────────────

revoke all on public.est_config, public.est_almoxarifados, public.est_locais, public.est_itens,
  public.est_parametros, public.est_transferencias, public.est_inventarios, public.est_inventario_itens,
  public.est_requisicoes, public.est_requisicao_itens, public.est_movimentos, public.est_saldos,
  public.est_lotes from anon, authenticated;
grant select, insert, update on public.est_config, public.est_almoxarifados, public.est_locais,
  public.est_itens, public.est_parametros to authenticated;
grant delete on public.est_locais, public.est_parametros to authenticated;
grant select on public.est_transferencias, public.est_inventarios, public.est_movimentos,
  public.est_saldos, public.est_lotes to authenticated;
-- contagem: só a quantidade contada e a justificativa (a foto do sistema não muda)
grant select on public.est_inventario_itens to authenticated;
grant insert (inventario_id, item_id, lote, validade, quantidade_contada, justificativa, contado_por, contado_em)
  on public.est_inventario_itens to authenticated;
grant update (quantidade_contada, justificativa, contado_por, contado_em) on public.est_inventario_itens to authenticated;
-- requisição: a equipe pede (o status muda pelas funções)
grant select on public.est_requisicoes, public.est_requisicao_itens to authenticated;
grant insert (almoxarifado_id, tarefa_id, codigo_sequencia, pavimento, empreiteiro_id, necessaria_em, observacao)
  on public.est_requisicoes to authenticated;
grant insert (requisicao_id, item_id, quantidade), delete on public.est_requisicao_itens to authenticated;
grant all on public.est_config, public.est_almoxarifados, public.est_locais, public.est_itens,
  public.est_parametros, public.est_transferencias, public.est_inventarios, public.est_inventario_itens,
  public.est_requisicoes, public.est_requisicao_itens, public.est_movimentos, public.est_saldos,
  public.est_lotes to service_role;

alter table public.est_config enable row level security;
alter table public.est_almoxarifados enable row level security;
alter table public.est_locais enable row level security;
alter table public.est_itens enable row level security;
alter table public.est_parametros enable row level security;
alter table public.est_transferencias enable row level security;
alter table public.est_inventarios enable row level security;
alter table public.est_inventario_itens enable row level security;
alter table public.est_requisicoes enable row level security;
alter table public.est_requisicao_itens enable row level security;
alter table public.est_movimentos enable row level security;
alter table public.est_saldos enable row level security;
alter table public.est_lotes enable row level security;

create policy est_config_ver on public.est_config for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_demandas_de(empreendimento_id));
create policy est_config_gravar on public.est_config for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id)
              or (select public.sup_gestor())))
  with check (empresa_id = (select public.minha_empresa_id())
              and ((select public.tem_papel('admin_empresa', 'engenheiro')) and public.pode_ver_empreendimento(empreendimento_id)
                   or (select public.sup_gestor())));

create policy est_almox_ver on public.est_almoxarifados for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (empreendimento_id is null or public.pode_ver_demandas_de(empreendimento_id)));
-- obra: admin/engenheiro/almoxarife que veem a obra (ou suprimentos); central: admin ou suprimentos
create policy est_almox_gravar on public.est_almoxarifados for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id())
              and case when empreendimento_id is null then (select public.sup_gestor())
                       else (select public.sup_gestor())
                            or ((select public.tem_papel('engenheiro', 'almoxarife'))
                                and public.pode_ver_empreendimento(empreendimento_id)) end);
create policy est_almox_alterar on public.est_almoxarifados for update to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and case when empreendimento_id is null then (select public.sup_gestor())
                  else (select public.sup_gestor())
                       or ((select public.tem_papel('engenheiro', 'almoxarife'))
                           and public.pode_ver_empreendimento(empreendimento_id)) end)
  with check (empresa_id = (select public.minha_empresa_id())
              and case when empreendimento_id is null then (select public.sup_gestor())
                       else (select public.sup_gestor())
                            or ((select public.tem_papel('engenheiro', 'almoxarife'))
                                and public.pode_ver_empreendimento(empreendimento_id)) end);

create policy est_locais_ver on public.est_locais for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_locais_gravar on public.est_locais for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_gerir(almoxarifado_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.est_pode_gerir(almoxarifado_id));

-- itens: a empresa toda consulta; cadastram admin, engenheiro, almoxarife e suprimentos
create policy est_itens_ver on public.est_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy est_itens_criar on public.est_itens for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro', 'almoxarife', 'suprimentos')));
create policy est_itens_alterar on public.est_itens for update to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro', 'almoxarife', 'suprimentos')))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro', 'almoxarife', 'suprimentos')));

create policy est_param_ver on public.est_parametros for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_param_gravar on public.est_parametros for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_gerir(almoxarifado_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.est_pode_gerir(almoxarifado_id));

create policy est_transf_ver on public.est_transferencias for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (public.est_pode_ver_almox(origem_id) or public.est_pode_ver_almox(destino_id)));

create policy est_mov_ver on public.est_movimentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_saldos_ver on public.est_saldos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_lotes_ver on public.est_lotes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));

create function public.est_pode_ver_inventario(p_inv uuid, p_contar boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.est_inventarios i
                  where i.id = p_inv and i.empresa_id = public.minha_empresa_id()
                    and case when p_contar then i.status = 'aberta' and public.est_pode_movimentar(i.almoxarifado_id)
                             else public.est_pode_ver_almox(i.almoxarifado_id) end)
$$;
create policy est_inv_ver on public.est_inventarios for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_inv_itens_ver on public.est_inventario_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_inventario(inventario_id, false));
create policy est_inv_itens_contar on public.est_inventario_itens for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_inventario(inventario_id, true))
  with check (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_inventario(inventario_id, true));
create policy est_inv_itens_novo on public.est_inventario_itens for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_inventario(inventario_id, true));

create function public.est_pode_ver_requisicao(p_req uuid, p_editar boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.est_requisicoes r
                  where r.id = p_req and r.empresa_id = public.minha_empresa_id()
                    and public.est_pode_ver_almox(r.almoxarifado_id)
                    and (not p_editar or (r.status = 'pendente' and r.solicitante_id = auth.uid())))
$$;
create policy est_req_ver on public.est_requisicoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_almox(almoxarifado_id));
create policy est_req_criar on public.est_requisicoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and solicitante_id = (select auth.uid())
              and status = 'pendente' and public.est_pode_ver_almox(almoxarifado_id));
create policy est_req_itens_ver on public.est_requisicao_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_requisicao(requisicao_id, false));
create policy est_req_itens_gravar on public.est_requisicao_itens for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_requisicao(requisicao_id, true));
create policy est_req_itens_apagar on public.est_requisicao_itens for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.est_pode_ver_requisicao(requisicao_id, true));

-- ───────────── módulo na plataforma ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('estoque', 'Estoque', 'Almoxarifado: saldo, movimentações, inventário, requisições e reposição', 'Custos', 43, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'estoque' from public.plano_modulos where modulo_chave = 'suprimentos'
  on conflict do nothing;

do $$
declare
  t text;
begin
  foreach t in array array['est_config', 'est_almoxarifados', 'est_locais', 'est_itens', 'est_parametros',
                           'est_transferencias', 'est_inventarios', 'est_inventario_itens', 'est_requisicoes',
                           'est_requisicao_itens', 'est_movimentos', 'est_saldos', 'est_lotes'] loop
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'estoque');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'estoque');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'estoque', 'estoque');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'estoque');
  end loop;
end $$;

-- ───────────── Storage (NF e assinatura) ─────────────

create function public.pode_ver_arquivo_estoque(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.uuid_ou_nulo((storage.foldername(p_nome))[1]) = public.minha_empresa_id()
     and ((storage.foldername(p_nome))[2] = 'central'
          or exists (select 1 from public.empreendimentos e
                      where e.id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
                        and e.empresa_id = public.minha_empresa_id()
                        and public.pode_ver_demandas_de(e.id)))
$$;
insert into storage.buckets (id, name, public) values ('estoque', 'estoque', false) on conflict (id) do nothing;
create policy estoque_ver on storage.objects for select to authenticated
  using (bucket_id = 'estoque' and public.pode_ver_arquivo_estoque(name));
create policy estoque_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'estoque' and public.pode_ver_arquivo_estoque(name));
