-- Orçamento — excluir com segurança (parte 1 de Orçamento, Insumos e Sequenciamento).
--  • orcamentos.substituido: aprovado que já foi substituído por outro aprovado. O vigente passa a
--    ser o aprovado NÃO substituído; assim, apagar o vigente não faz um antigo voltar a valer.
--  • bloqueios_exclusao_orcamento(id): contratos (com medições e pagamentos) que impedem apagar.
--  • excluir_orcamento(id, confirmacao): valida tudo numa transação; aprovado vigente exige digitar o
--    nome; apaga os itens em cascata; versões ficam (origem_id vira null); se o orçamento era o peso
--    do Last Planner, devolve os pesos de antes às tarefas e desliga a opção.

-- ───────────── vigente explícito ─────────────

alter table public.orcamentos add column substituido boolean not null default false;

-- aprovado continua só leitura; a exceção é marcar "substituído" (feito pelo banco ao aprovar outro)
-- e apagar pela função excluir_orcamento
create or replace function public.orcamento_aprovado_bloqueia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'aprovado' and coalesce(current_setting('checkobra.excluindo_orcamento', true), '') <> old.id::text then
      raise exception 'Orçamento aprovado só é apagado pela opção Excluir orçamento' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.status = 'aprovado' then
    if coalesce(current_setting('checkobra.substituindo', true), '') = 'sim'
       and (to_jsonb(new) - 'substituido' - 'updated_at') = (to_jsonb(old) - 'substituido' - 'updated_at') then
      return new;
    end if;
    raise exception 'Orçamento aprovado é só leitura; crie uma nova versão para mudar' using errcode = '42501';
  end if;
  if new.status = 'aprovado' and old.status <> 'aprovado' then
    new.aprovado_em := now();
    new.substituido := false;
  end if;
  return new;
end $$;

-- os aprovados que não são o mais recente do empreendimento já estavam substituídos (a regra acima
-- libera só a coluna "substituido" com a marcação abaixo)
select set_config('checkobra.substituindo', 'sim', true);
update public.orcamentos o set substituido = true
 where o.status = 'aprovado'
   and exists (select 1 from public.orcamentos x
                where x.empreendimento_id = o.empreendimento_id and x.status = 'aprovado' and x.id <> o.id
                  and coalesce(x.aprovado_em, x.created_at) > coalesce(o.aprovado_em, o.created_at));
select set_config('checkobra.substituindo', '', true);

-- ao aprovar, os outros aprovados do empreendimento viram substituídos
create function public.orcamento_marcar_substituidos() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'aprovado' and old.status <> 'aprovado' then
    perform set_config('checkobra.substituindo', 'sim', true);
    update public.orcamentos set substituido = true
     where empreendimento_id = new.empreendimento_id and status = 'aprovado' and id <> new.id and not substituido;
    perform set_config('checkobra.substituindo', '', true);
  end if;
  return null;
end $$;
create trigger orcamentos_substituidos after update on public.orcamentos
  for each row execute function public.orcamento_marcar_substituidos();
revoke execute on function public.orcamento_marcar_substituidos() from public, anon, authenticated;

create or replace function public.orcamento_itens_aprovado_bloqueia() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_status text;
  v_orc uuid;
begin
  v_orc := coalesce(case when tg_op = 'DELETE' then old.orcamento_id else new.orcamento_id end, old.orcamento_id);
  select status into v_status from public.orcamentos where id = v_orc;
  if v_status = 'aprovado' and not (tg_op = 'DELETE'
       and coalesce(current_setting('checkobra.excluindo_orcamento', true), '') = v_orc::text) then
    raise exception 'Orçamento aprovado é só leitura; crie uma nova versão para mudar' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.orcamento_id is distinct from old.orcamento_id then
    raise exception 'O item não muda de orçamento' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ───────────── o que impede apagar ─────────────

create function public.bloqueios_exclusao_orcamento(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'contrato_id', c.id, 'numero', c.numero, 'status', c.status,
           'empreiteiro', coalesce(e.nome, ''),
           'medicoes', (select count(*) from public.medicoes m where m.contrato_id = c.id),
           'pagamentos', (select count(*) from public.pagamentos p where p.contrato_id = c.id)
         ) order by c.numero), '[]'::jsonb)
    from public.contratos c
    left join public.empreiteiros e on e.id = c.empreiteiro_id
   where c.orcamento_id = p_id
      or exists (select 1 from public.contrato_itens ci join public.orcamento_itens oi on oi.id = ci.orcamento_item_id
                  where ci.contrato_id = c.id and oi.orcamento_id = p_id)
      or exists (select 1 from public.contrato_aditivos a
                   join public.contrato_aditivo_itens ai on ai.aditivo_id = a.id
                   join public.orcamento_itens oi on oi.id = ai.orcamento_item_id
                  where a.contrato_id = c.id and oi.orcamento_id = p_id)
$$;
revoke execute on function public.bloqueios_exclusao_orcamento(uuid) from public, anon;
grant execute on function public.bloqueios_exclusao_orcamento(uuid) to authenticated;

-- ───────────── excluir ─────────────

create function public.excluir_orcamento(p_id uuid, p_confirmacao text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orcamentos;
  v_bloqueios jsonb;
  v_vigente boolean;
  v_pesos integer := 0;
  v_cfg public.lp_configuracoes;
begin
  select * into o from public.orcamentos where id = p_id for update;
  if o.id is null or o.empresa_id <> public.minha_empresa_id()
     or not public.tem_papel('admin_empresa', 'engenheiro')
     or not public.pode_ver_empreendimento(o.empreendimento_id) then
    raise exception 'Orçamento não encontrado ou sem permissão' using errcode = '42501';
  end if;

  -- security definer enxerga tudo: a lista de bloqueios é desta empresa (mesmo empreendimento)
  v_bloqueios := public.bloqueios_exclusao_orcamento(p_id);
  if jsonb_array_length(v_bloqueios) > 0 then
    raise exception 'Há contratos ligados a este orçamento: %', v_bloqueios::text using errcode = '23503';
  end if;

  v_vigente := o.status = 'aprovado' and not o.substituido;
  if v_vigente and lower(trim(coalesce(p_confirmacao, ''))) <> lower(trim(o.nome)) then
    raise exception 'Para excluir o orçamento vigente, digite o nome dele' using errcode = '22023';
  end if;

  -- Last Planner: devolve os pesos de antes se este orçamento era o peso pelo custo
  select * into v_cfg from public.lp_configuracoes where orcamento_peso_id = p_id for update;
  if v_cfg.empreendimento_id is not null then
    update public.lp_tarefas t
       set peso = case when v_cfg.pesos_anteriores ? t.id::text
                       then nullif(v_cfg.pesos_anteriores ->> t.id::text, '')::numeric end
     where t.empreendimento_id = v_cfg.empreendimento_id;
    get diagnostics v_pesos = row_count;
    update public.lp_configuracoes
       set orcamento_peso_id = null, pesos_anteriores = '{}'::jsonb, pesos_aplicados_em = null
     where empreendimento_id = v_cfg.empreendimento_id;
  end if;

  perform set_config('checkobra.excluindo_orcamento', p_id::text, true);
  delete from public.orcamentos where id = p_id; -- itens em cascata; versões: origem_id = null
  perform set_config('checkobra.excluindo_orcamento', '', true);

  return jsonb_build_object('nome', o.nome, 'versao', o.versao, 'era_vigente', v_vigente,
                            'pesos_restaurados', v_pesos);
end $$;
revoke execute on function public.excluir_orcamento(uuid, text) from public, anon;
grant execute on function public.excluir_orcamento(uuid, text) to authenticated;
