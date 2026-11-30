-- AT — evolução (recomendações aprovadas):
--  1. Portal do cliente, só acompanhamento: token secreto por chamado e a função
--     chamado_publico(token), a única coisa liberada para quem não tem login.
--  2. Comentários públicos: at_eventos.publico (o cliente vê os status e os públicos).
--  4. Cobrança do reparo ao empreiteiro: at_cobrancas (proposta → aprovada → descontada) e
--     funções para descontar/remover numa medição em rascunho do mesmo contrato.
--  5. Feriados da empresa (os nacionais são calculados no app) para o SLA em dias úteis.
--  6. Prazo de garantia por empreendimento (opcional, sobrepõe o da empresa).
--  7. Data de entrega das áreas comuns no empreendimento.

-- ───────────── 1 e 2: portal e comentários públicos ─────────────

-- 64 caracteres hexadecimais a partir de 2 UUIDs aleatórios (~244 bits)
create function public.novo_token_publico() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

alter table public.at_chamados add column token_publico text;
update public.at_chamados set token_publico = public.novo_token_publico() where token_publico is null;
alter table public.at_chamados
  alter column token_publico set default public.novo_token_publico(),
  alter column token_publico set not null,
  add constraint at_chamados_token_unico unique (token_publico),
  add constraint at_chamados_token_tamanho check (length(token_publico) >= 32);

alter table public.at_eventos add column publico boolean not null default false;

-- Nome do local com a hierarquia (Torre A › 3º pavimento › Apto 301).
create function public.nome_do_local(p_local uuid) returns text
language sql stable security definer set search_path = '' as $$
  with recursive c as (
    select l.id, l.pai_id, l.nome, 0 as nivel from public.locais l where l.id = p_local
    union all
    select l.id, l.pai_id, l.nome, c.nivel + 1 from public.locais l join c on l.id = c.pai_id
  )
  select string_agg(nome, ' › ' order by nivel desc) from c
$$;
revoke execute on function public.nome_do_local(uuid) from public, anon;
grant execute on function public.nome_do_local(uuid) to authenticated;

-- O que o cliente vê pelo link: sem custos, sem responsável, sem comentários internos, sem
-- contatos. Token desconhecido = null.
create function public.chamado_publico(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'numero', c.numero,
    'status', c.status,
    'empresa', e.nome,
    'empreendimento', emp.nome,
    'local', public.nome_do_local(c.local_id),
    'sistema', c.sistema_nome,
    'descricao', c.descricao,
    'garantia', c.garantia,
    'garantia_ate', c.garantia_ate,
    'aberto_em', c.aberto_em,
    'triagem_em', c.triagem_em,
    'visita_agendada_para', c.visita_agendada_para,
    'vistoriado_em', c.vistoriado_em,
    'parecer', c.parecer,
    'execucao_inicio', c.execucao_inicio,
    'concluido_em', c.concluido_em,
    'encerrado_em', c.encerrado_em,
    'justificativa', case when c.status in ('cancelado', 'improcedente') then c.justificativa else '' end,
    'solucao', case when c.status in ('aguardando_aceite', 'concluido') then c.solucao else '' end,
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'tipo', ev.tipo, 'status_de', ev.status_de, 'status_para', ev.status_para,
               'comentario', case when ev.tipo = 'status' then '' else ev.comentario end,
               'em', ev.created_at) order by ev.created_at)
        from public.at_eventos ev
       where ev.chamado_id = c.id and (ev.tipo = 'status' or ev.publico)), '[]'::jsonb)
  )
  from public.at_chamados c
  join public.empresas e on e.id = c.empresa_id
  join public.empreendimentos emp on emp.id = c.empreendimento_id
  where length(coalesce(p_token, '')) >= 32 and c.token_publico = p_token
$$;
revoke execute on function public.chamado_publico(text) from public;
grant execute on function public.chamado_publico(text) to anon, authenticated;

-- ───────────── 5, 6 e 7: feriados, prazo por empreendimento, entrega das áreas comuns ─────────────

create table public.at_feriados (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  data date not null,
  nome text not null check (length(trim(nome)) > 0),
  primary key (empresa_id, data)
);

create table public.at_prazos_empreendimento (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  sistema_id uuid not null,
  prazo_anos numeric(4, 1) not null check (prazo_anos > 0 and prazo_anos <= 30),
  primary key (empreendimento_id, sistema_id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, sistema_id) references public.at_sistemas (empresa_id, id) on delete cascade
);

alter table public.empreendimentos add column entrega_areas_comuns date;

-- ───────────── 4: cobrança do reparo ao empreiteiro ─────────────

create table public.at_cobrancas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  chamado_id uuid not null unique,
  contrato_id uuid not null,
  valor numeric(18, 2) not null check (valor > 0),
  descricao text not null default '',
  status text not null default 'proposta' check (status in ('proposta', 'aprovada', 'descontada', 'cancelada')),
  medicao_id uuid,
  aprovada_por uuid references auth.users (id) on delete set null,
  aprovada_em timestamptz,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'descontada') = (medicao_id is not null)),
  foreign key (empresa_id, chamado_id) references public.at_chamados (empresa_id, id) on delete cascade,
  foreign key (empresa_id, contrato_id) references public.contratos (empresa_id, id) on delete restrict,
  foreign key (empresa_id, medicao_id) references public.medicoes (empresa_id, id) on delete restrict,
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index at_cobrancas_contrato on public.at_cobrancas (contrato_id, status);
create trigger at_cobrancas_updated before update on public.at_cobrancas
  for each row execute function public.tocar_updated_at();

create function public.at_cobrancas_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_chamado public.at_chamados;
  v_contrato public.contratos;
begin
  if tg_op = 'DELETE' then
    if old.status = 'descontada' then
      raise exception 'Cobrança já descontada: remova da medição antes' using errcode = '42501';
    end if;
    return old;
  end if;
  select * into v_chamado from public.at_chamados where id = new.chamado_id;
  select * into v_contrato from public.contratos where id = new.contrato_id;
  if tg_op = 'INSERT' then
    if new.status <> 'proposta' then
      raise exception 'Cobrança nova começa como proposta' using errcode = '23514';
    end if;
    if v_chamado.parecer not in ('procedente', 'parcial') or v_chamado.causa is distinct from 'execucao' then
      raise exception 'Só chamado procedente por falha de execução gera cobrança' using errcode = '23514';
    end if;
  elsif (new.chamado_id, new.contrato_id) is distinct from (old.chamado_id, old.contrato_id) then
    raise exception 'A cobrança não muda de chamado nem de contrato' using errcode = '42501';
  end if;
  if v_contrato.empreendimento_id is distinct from v_chamado.empreendimento_id
     or new.empreendimento_id is distinct from v_chamado.empreendimento_id then
    raise exception 'O contrato precisa ser do empreendimento do chamado' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- descontar/remover só pelas funções (que mexem na medição junto)
    if (old.status = 'descontada' or new.status = 'descontada')
       and coalesce(current_setting('checkobra.aplicando_cobranca', true), '') <> 'sim' then
      raise exception 'Use Descontar na medição / Remover da medição' using errcode = '42501';
    end if;
    if old.status = 'cancelada' then
      raise exception 'Cobrança cancelada não muda' using errcode = '42501';
    end if;
    if new.status = 'aprovada' and old.status = 'proposta' then
      new.aprovada_por := auth.uid();
      new.aprovada_em := now();
    end if;
  end if;
  if tg_op = 'UPDATE' and old.status in ('aprovada', 'descontada') and new.valor <> old.valor then
    raise exception 'Valor de cobrança aprovada não muda (volte para proposta)' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger at_cobrancas_regras before insert or update or delete on public.at_cobrancas
  for each row execute function public.at_cobrancas_regras();
revoke execute on function public.at_cobrancas_regras() from public, anon, authenticated;

-- Desconta a cobrança aprovada numa medição em rascunho do mesmo contrato (soma aos descontos e
-- acrescenta a descrição). Roda com as permissões de quem chama (RLS da medição vale).
create function public.descontar_cobranca(p_cobranca uuid, p_medicao uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v public.at_cobrancas;
  m public.medicoes;
  v_numero integer;
begin
  select * into v from public.at_cobrancas where id = p_cobranca for update;
  select * into m from public.medicoes where id = p_medicao for update;
  if v.id is null or m.id is null then
    raise exception 'Cobrança ou medição não encontrada' using errcode = '42501';
  end if;
  if v.status <> 'aprovada' then
    raise exception 'Só cobrança aprovada é descontada' using errcode = '23514';
  end if;
  if m.contrato_id <> v.contrato_id or m.status <> 'rascunho' then
    raise exception 'A medição precisa ser do mesmo contrato e estar em rascunho' using errcode = '23514';
  end if;
  select numero into v_numero from public.at_chamados where id = v.chamado_id;
  update public.medicoes
     set descontos = descontos + v.valor,
         descricao_descontos = concat_ws('; ', nullif(trim(descricao_descontos), ''),
                                         'AT #' || v_numero || ': ' || coalesce(nullif(trim(v.descricao), ''), 'reparo'))
   where id = p_medicao;
  perform set_config('checkobra.aplicando_cobranca', 'sim', true);
  update public.at_cobrancas set status = 'descontada', medicao_id = p_medicao where id = p_cobranca;
  perform set_config('checkobra.aplicando_cobranca', '', true);
end $$;

create function public.remover_cobranca_da_medicao(p_cobranca uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v public.at_cobrancas;
  m public.medicoes;
  v_numero integer;
begin
  select * into v from public.at_cobrancas where id = p_cobranca for update;
  if v.id is null or v.status <> 'descontada' then
    raise exception 'A cobrança não está descontada' using errcode = '23514';
  end if;
  select * into m from public.medicoes where id = v.medicao_id for update;
  if m.status <> 'rascunho' then
    raise exception 'Só dá para remover de medição em rascunho' using errcode = '23514';
  end if;
  select numero into v_numero from public.at_chamados where id = v.chamado_id;
  update public.medicoes
     set descontos = greatest(0, descontos - v.valor),
         descricao_descontos = trim(both '; ' from replace(descricao_descontos,
           'AT #' || v_numero || ': ' || coalesce(nullif(trim(v.descricao), ''), 'reparo'), ''))
   where id = m.id;
  perform set_config('checkobra.aplicando_cobranca', 'sim', true);
  update public.at_cobrancas set status = 'aprovada', medicao_id = null where id = p_cobranca;
  perform set_config('checkobra.aplicando_cobranca', '', true);
end $$;
revoke execute on function public.descontar_cobranca(uuid, uuid) from public, anon;
revoke execute on function public.remover_cobranca_da_medicao(uuid) from public, anon;
grant execute on function public.descontar_cobranca(uuid, uuid) to authenticated;
grant execute on function public.remover_cobranca_da_medicao(uuid) to authenticated;

-- ───────────── RLS ─────────────

do $$
declare t text;
begin
  foreach t in array array['at_feriados', 'at_prazos_empreendimento', 'at_cobrancas'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy at_feriados_ver on public.at_feriados for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy at_feriados_gerir on public.at_feriados for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

create policy at_prazos_emp_ver on public.at_prazos_empreendimento for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy at_prazos_emp_gerir on public.at_prazos_empreendimento for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- cobrança: dinheiro, só admin e engenheiro (como contratos e medições)
create policy at_cobrancas_gerencia on public.at_cobrancas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));
