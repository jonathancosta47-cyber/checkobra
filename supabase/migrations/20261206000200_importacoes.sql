-- Orçamento — parte 2: histórico de importações e edição segura do orçamento.
--  • importacoes: registro das importações de orçamento e de insumos (o cronograma continua em
--    lp_importacoes e o SINAPI em sinapi_referencias; o Histórico junta os três).
--  • insumos_empresa.importacao_id: de qual importação veio o insumo.
--  • excluir_importacao_insumos(id): apaga os insumos daquela importação que não estão em uso.
--  • orcamentos_da_referencia / excluir_referencia_sinapi: só o super admin, e só sem uso.
--  • Item de orçamento que está em contrato não pode ser apagado nem trocar de unidade.

create table public.importacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid,
  tipo text not null check (tipo in ('orcamento', 'insumos')),
  arquivo text not null default '',
  formato text not null default 'xlsx' check (formato in ('xlsx', 'csv', 'xml')),
  totais jsonb not null default '{}'::jsonb,
  orcamento_id uuid,
  importado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  check ((tipo = 'orcamento') = (empreendimento_id is not null)),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, orcamento_id) references public.orcamentos (empresa_id, id) on delete set null (orcamento_id)
);
create index importacoes_empresa on public.importacoes (empresa_id, created_at desc);

revoke all on public.importacoes from anon, authenticated;
grant select, insert, update, delete on public.importacoes to authenticated;
grant all on public.importacoes to service_role;
alter table public.importacoes enable row level security;
create policy importacoes_gerencia on public.importacoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and (empreendimento_id is null or public.pode_ver_empreendimento(empreendimento_id)))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and (empreendimento_id is null or public.pode_ver_empreendimento(empreendimento_id)));

alter table public.insumos_empresa add column importacao_id uuid;
alter table public.insumos_empresa
  add constraint insumos_empresa_importacao_fk foreign key (empresa_id, importacao_id)
    references public.importacoes (empresa_id, id) on delete set null (importacao_id);
create index insumos_empresa_importacao on public.insumos_empresa (importacao_id) where importacao_id is not null;

-- Insumo/composição da empresa "em uso": algum item de orçamento da empresa com o mesmo código
-- (fonte própria ou cotação).
create function public.insumo_em_uso(p_empresa uuid, p_codigo text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.orcamento_itens oi
                  where oi.empresa_id = p_empresa and oi.fonte in ('PROPRIO', 'COTACAO')
                    and oi.codigo = p_codigo)
$$;

-- Apaga os insumos da importação que não estão em uso; os usados ficam (e voltam na resposta).
-- Roda com as permissões de quem chama (RLS de insumos_empresa e importacoes).
create function public.excluir_importacao_insumos(p_importacao uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v public.importacoes;
  v_mantidos jsonb;
  v_apagados integer;
begin
  select * into v from public.importacoes where id = p_importacao and tipo = 'insumos';
  if v.id is null then
    raise exception 'Importação de insumos não encontrada' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('codigo', i.codigo, 'descricao', i.descricao) order by i.codigo), '[]'::jsonb)
    into v_mantidos
    from public.insumos_empresa i
   where i.importacao_id = p_importacao and public.insumo_em_uso(i.empresa_id, i.codigo);
  delete from public.insumos_empresa i
   where i.importacao_id = p_importacao and not public.insumo_em_uso(i.empresa_id, i.codigo);
  get diagnostics v_apagados = row_count;
  delete from public.importacoes where id = p_importacao; -- os mantidos ficam sem importação
  return jsonb_build_object('apagados', v_apagados, 'mantidos', v_mantidos);
end $$;
revoke execute on function public.excluir_importacao_insumos(uuid) from public, anon;
grant execute on function public.excluir_importacao_insumos(uuid) to authenticated;

-- ───────────── SINAPI: só o super admin, e só sem uso ─────────────

create function public.orcamentos_da_referencia(p_ref uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sou_super_admin() then
    raise exception 'Só o super admin' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'empresa', e.nome, 'empreendimento', emp.nome, 'orcamento', o.nome, 'versao', o.versao)
            order by e.nome, emp.nome, o.nome), '[]'::jsonb)
            from public.orcamentos o
            join public.empresas e on e.id = o.empresa_id
            join public.empreendimentos emp on emp.id = o.empreendimento_id
           where o.referencia_sinapi_id = p_ref);
end $$;
revoke execute on function public.orcamentos_da_referencia(uuid) from public, anon;
grant execute on function public.orcamentos_da_referencia(uuid) to authenticated;

create function public.excluir_referencia_sinapi(p_ref uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sou_super_admin() then
    raise exception 'Só o super admin apaga uma referência SINAPI' using errcode = '42501';
  end if;
  if exists (select 1 from public.orcamentos where referencia_sinapi_id = p_ref) then
    raise exception 'Referência em uso por orçamentos' using errcode = '23503';
  end if;
  delete from public.sinapi_referencias where id = p_ref; -- insumos, composições e itens em cascata
end $$;
revoke execute on function public.excluir_referencia_sinapi(uuid) from public, anon;
grant execute on function public.excluir_referencia_sinapi(uuid) to authenticated;

-- ───────────── item em contrato: não apaga nem troca a unidade ─────────────

create function public.orcamento_item_em_contrato(p_item uuid) returns text
language sql stable set search_path = '' as $$
  select string_agg(distinct c.numero, ', ' order by c.numero)
    from public.contratos c
   where exists (select 1 from public.contrato_itens ci where ci.contrato_id = c.id and ci.orcamento_item_id = p_item)
      or exists (select 1 from public.contrato_aditivos a join public.contrato_aditivo_itens ai on ai.aditivo_id = a.id
                  where a.contrato_id = c.id and ai.orcamento_item_id = p_item)
$$;

create function public.orcamento_itens_em_contrato() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_contratos text;
begin
  if tg_op = 'UPDATE' and new.unidade is not distinct from old.unidade then
    return new;
  end if;
  v_contratos := public.orcamento_item_em_contrato(old.id);
  if v_contratos is not null then
    raise exception 'Item em contrato (%): não pode ser %', v_contratos,
      case when tg_op = 'DELETE' then 'excluído' else 'trocado de unidade' end using errcode = '23503';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger orcamento_itens_em_contrato before update or delete on public.orcamento_itens
  for each row execute function public.orcamento_itens_em_contrato();
revoke execute on function public.orcamento_itens_em_contrato() from public, anon, authenticated;
