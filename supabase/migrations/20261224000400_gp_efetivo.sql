-- Gestão de Pessoas: efetivo agregado para outras telas (sem nomes nem dados pessoais).
--  • gp_efetivo_do_dia(obra, data): quantos próprios (pelo ponto) e terceiros (pelo acesso) estiveram
--    na obra, por empresa e função — entra sozinho no RDO.
--  • gp_pessoas_dia(obra, inicio, fim): pessoas-dia por empresa no período — conferência da medição.
--  • As horas-homem do SST (TF/TG) passam a vir do ponto/acesso quando houver registro; sem registro,
--    continuam pelo efetivo digitado no RDO.

create function public.gp_efetivo_do_dia(p_emp uuid, p_data date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ok as (
    select exists (select 1 from public.empreendimentos e where e.id = p_emp and e.empresa_id = public.minha_empresa_id())
           and public.pode_ver_empreendimento(p_emp) and public.meu_modulo_contratado('gestao_pessoas') as v
  ),
  fuso as (select coalesce((select o.fuso from public.gp_obras o where o.empreendimento_id = p_emp), 'America/Sao_Paulo') as f),
  presentes as (
    select distinct m.pessoa_id from public.gp_marcacoes m, fuso
     where m.empreendimento_id = p_emp and (m.data_hora at time zone fuso.f)::date = p_data
    union
    select distinct a.pessoa_id from public.gp_acessos a, fuso
     where a.empreendimento_id = p_emp and a.permitido and a.tipo = 'entrada' and (a.data_hora at time zone fuso.f)::date = p_data
  )
  select case when (select v from ok) then coalesce((
    select jsonb_agg(jsonb_build_object('vinculo', x.vinculo, 'empreiteiro_id', x.empreiteiro_id, 'empresa', x.empresa,
                                        'funcao', x.funcao, 'quantidade', x.n) order by x.vinculo, x.empresa, x.funcao)
      from (select coalesce(g.vinculo, 'terceiro') as vinculo, t.empreiteiro_id,
                   coalesce(e.nome, 'Própria') as empresa, coalesce(nullif(t.funcao, ''), 'Sem função') as funcao, count(*) as n
              from presentes p
              join public.sst_trabalhadores t on t.id = p.pessoa_id
              left join public.gp_pessoas g on g.trabalhador_id = t.id
              left join public.empreiteiros e on e.id = t.empreiteiro_id
             group by 1, 2, 3, 4) x), '[]') end
$$;
revoke execute on function public.gp_efetivo_do_dia(uuid, date) from public, anon;
grant execute on function public.gp_efetivo_do_dia(uuid, date) to authenticated;

create function public.gp_pessoas_dia(p_emp uuid, p_inicio date, p_fim date)
returns table (empreiteiro_id uuid, pessoas_dia bigint)
language sql stable security definer set search_path = '' as $$
  with fuso as (select coalesce((select o.fuso from public.gp_obras o where o.empreendimento_id = p_emp), 'America/Sao_Paulo') as f),
  dias as (
    select distinct m.pessoa_id, (m.data_hora at time zone fuso.f)::date as d from public.gp_marcacoes m, fuso
     where m.empreendimento_id = p_emp and (m.data_hora at time zone fuso.f)::date between p_inicio and p_fim
    union
    select distinct a.pessoa_id, (a.data_hora at time zone fuso.f)::date from public.gp_acessos a, fuso
     where a.empreendimento_id = p_emp and a.permitido and a.tipo = 'entrada'
       and (a.data_hora at time zone fuso.f)::date between p_inicio and p_fim
  )
  select t.empreiteiro_id, count(*)
    from dias join public.sst_trabalhadores t on t.id = dias.pessoa_id
   where exists (select 1 from public.empreendimentos e where e.id = p_emp and e.empresa_id = public.minha_empresa_id())
     and public.pode_ver_empreendimento(p_emp) and public.meu_modulo_contratado('gestao_pessoas')
   group by t.empreiteiro_id
$$;
revoke execute on function public.gp_pessoas_dia(uuid, date, date) from public, anon;
grant execute on function public.gp_pessoas_dia(uuid, date, date) to authenticated;

-- horas-homem do SST: ponto/acesso (pessoas-dia × horas por dia) quando houver; senão o RDO.
-- A função antiga (pelo RDO) continua como sst_indicadores_obra_rdo; quem chama segue igual.
alter function public.sst_indicadores_obra(uuid) rename to sst_indicadores_obra_rdo;
create function public.sst_indicadores_obra(p_emp uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_r jsonb;
  v_cfg public.sst_config;
  v_pd bigint;
  v_horas numeric;
  v_acid integer;
  v_dias integer;
  v_hoje date := public.sst_hoje();
begin
  v_r := public.sst_indicadores_obra_rdo(p_emp);
  if v_r is null then return null; end if;
  select count(*) into v_pd from (
    select distinct m.pessoa_id, (m.data_hora at time zone 'America/Sao_Paulo')::date
      from public.gp_marcacoes m where m.empreendimento_id = p_emp and m.data_hora > now() - interval '365 days'
    union
    select distinct a.pessoa_id, (a.data_hora at time zone 'America/Sao_Paulo')::date
      from public.gp_acessos a where a.empreendimento_id = p_emp and a.permitido and a.tipo = 'entrada'
       and a.data_hora > now() - interval '365 days') x;
  if coalesce(v_pd, 0) = 0 then return v_r || jsonb_build_object('horas_fonte', 'rdo'); end if;
  select * into v_cfg from public.sst_config c
   where c.empresa_id = (select e.empresa_id from public.empreendimentos e where e.id = p_emp);
  v_horas := v_pd * coalesce(v_cfg.horas_por_dia, 8);
  v_acid := (v_r ->> 'acidentes_afastamento_12m')::integer;
  v_dias := (v_r ->> 'dias_perdidos_12m')::integer;
  return v_r || jsonb_build_object(
    'horas_fonte', 'ponto',
    'horas_homem_12m', v_horas,
    'tf', case when v_horas > 0 then round(v_acid * 1000000.0 / v_horas, 2) end,
    'tg', case when v_horas > 0 then round(v_dias * 1000000.0 / v_horas) end);
end $$;
revoke execute on function public.sst_indicadores_obra(uuid) from public, anon, authenticated;
