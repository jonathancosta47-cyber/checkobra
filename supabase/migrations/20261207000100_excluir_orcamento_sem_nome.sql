-- Excluir orçamento sem precisar digitar o nome (também o vigente). As outras regras continuam:
-- contratos ligados impedem, itens em cascata, versões ficam e os pesos do Last Planner voltam.
-- O parâmetro p_confirmacao fica na assinatura (ignorado) para não quebrar quem já chama assim.

create or replace function public.excluir_orcamento(p_id uuid, p_confirmacao text default null) returns jsonb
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
